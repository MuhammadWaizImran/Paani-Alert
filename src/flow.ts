import {
  ConflictException,
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common'
import { Ticket, Prisma } from '@prisma/client'
import { createHash, randomUUID } from 'node:crypto'
import { z } from 'zod'
import { Store, Tx, allow, scope } from './store'
import * as c from './contracts'

export const system: c.Actor = { id: 'system', role: 'admin' }
// A receipt must refer to the exact capture, including ordered photos.
function fingerprint(fields: unknown, photos: string[]) {
  const hash = createHash('sha256').update(JSON.stringify(fields))
  for (const photo of photos) hash.update(':').update(photo)
  return hash.digest('hex')
}
async function repeatedUpload(
  tx: Tx,
  t: Ticket,
  actor: string,
  action: string,
  submissionId: string,
  digest: string,
) {
  const e = await tx.event.findFirst({
    where: {
      ticketId: t.id,
      actor,
      action,
      detail: { path: ['submissionId'], equals: submissionId },
    },
  })
  if (!e) return false
  requireState(
    (e.detail as Prisma.JsonObject).submissionHash === digest,
    'This upload ID already belongs to different evidence',
  )
  return true
}
export function requireState(
  ok: unknown,
  msg = 'Ticket no longer in expected state',
): asserts ok {
  if (!ok) throw new ConflictException(msg)
}
export async function find(tx: Tx, a: c.Actor, id: string) {
  const t = await tx.ticket.findFirst({ where: { id, ...scope(a) } })
  if (!t) throw new NotFoundException('Ticket unavailable')
  return t
}
async function task(
  tx: Tx,
  kind: string,
  payload: Prisma.InputJsonObject,
  id = randomUUID() as string,
) {
  await tx.task.create({ data: { id, kind, payload } })
  if (process.env.PGMQ === 'true')
    await tx.$queryRaw`SELECT pgmq.send('paani_jobs',jsonb_build_object('id',${id}::text))`
}
const after = (t: Date, minutes: number) => new Date(+t + minutes * 60000)
const files = (paths: string[], kind: string, round: number) =>
  paths.map((path) => ({
    id: randomUUID(),
    path,
    kind,
    round,
    type: 'image/webp',
  }))
export async function alert(
  tx: Tx,
  t: Ticket,
  recipient: string,
  kind: string,
  text: string,
) {
  const ids =
    recipient === 'admin'
      ? (
          await tx.member.findMany({ where: { role: 'admin', active: true } })
        ).map((m) => m.id)
      : [recipient]
  for (const id of ids) {
    const a = await tx.alert.create({
      data: { id: randomUUID(), ticketId: t.id, recipient: id, kind, text },
    })
    await task(
      tx,
      'notify',
      {
        alertId: a.id,
        round: t.round,
        assignment: t.assigned?.toISOString() ?? null,
        attempt: kind.startsWith('gps_') ? t.gpsWarnings + 1 : t.misses + 1,
      },
      a.id,
    )
  }
}
async function log(
  tx: Tx,
  t: Ticket,
  a: c.Actor,
  action: string,
  detail: Prisma.InputJsonObject = {},
) {
  await tx.event.create({
    data: { ticketId: t.id, actor: a.id, action, detail },
  })
}
async function move(
  tx: Tx,
  t: Ticket,
  a: c.Actor,
  action: string,
  data: Prisma.TicketUpdateInput,
  detail: Prisma.InputJsonObject = {},
) {
  const updated = await tx.ticket.update({
    where: { id: t.id },
    data: { ...data, version: { increment: 1 } },
  })
  await log(tx, updated, a, action, detail)
  return updated
}
@Injectable()
export class Flow {
  constructor(readonly db: Store) {}
  async submit(a: c.Actor, d: z.infer<typeof c.report>) {
    allow(a, 'citizen')
    if (d.point && !c.points.some((p) => p.id === d.point))
      throw new NotFoundException('Unknown point')
    const { photos, ...fields } = d
    const digest = fingerprint(fields, photos)
    const receipt = async () => {
      const t = await find(this.db, a, d.id)
      const matches = await repeatedUpload(
        this.db,
        t,
        a.id,
        'submitted',
        d.id,
        digest,
      )
      requireState(
        matches,
        'Existing report has no matching receipt. Review it before removing local evidence.',
      )
      return t
    }
    const existing = await this.db.ticket.findUnique({ where: { id: d.id } })
    if (existing) return receipt()
    const saved = await this.db.savePhotos(d.id, photos, (paths) =>
      this.db.change(async (tx) => {
        if (await tx.ticket.count({ where: { id: d.id } })) return
        const t = await tx.ticket.create({
          data: {
            ...fields,
            owner: a.id,
            evidence: { create: files(paths, 'before', 0) },
          },
        })
        await log(tx, t, a, 'submitted', {
          submissionId: d.id,
          submissionHash: digest,
        })
        await task(tx, 'vision', { id: t.id, version: t.version })
        return t
      }),
    )
    return saved || receipt()
  }
  async classify(
    a: c.Actor,
    id: string,
    d: z.infer<typeof c.triage>,
    expected?: number,
    model?: string,
  ) {
    allow(a, 'admin')
    return this.db.change(async (tx) => {
      const t = await find(tx, a, id)
      if (
        expected !== undefined &&
        (expected !== t.version || t.status !== 'review')
      )
        return t
      requireState(t.status === 'review')
      const detail = model && a.id === system.id
        ? {source:'gemini',model,round:t.round,decision:d.decision,fault:d.fault,
            priority:d.priority,reason:d.reason}
        : {reason:d.reason}
      if (d.decision === 'uncertain') {
        const u = await move(
          tx,
          t,
          a,
          'manual_review',
          {},
          detail,
        )
        await alert(tx, u, 'admin', 'review', 'Evidence needs manual review.')
        return u
      }
      const status =
        d.decision === 'accept' ? 'ready' : t.retakes ? 'rejected' : 'retake'
      const u = await move(
        tx,
        t,
        a,
        status,
        { status, fault: d.fault, priority: d.priority, minutes: d.minutes },
        detail,
      )
      if (status !== 'ready') {
        await alert(
          tx,
          t,
          t.owner,
          status,
          status === 'retake'
            ? 'Please retake the photos.'
            : 'Second submission declined.',
        )
        return u
      }
      if (!(await tx.member.count({ where: { worker: true, active: true, role: 'tech' } })))
        await alert(
          tx,
          u,
          'admin',
          'dispatch',
          'New report requires assignment.',
        )
      return u
    })
  }
  private async available(tx: Tx, tech: string) {
    const m = await tx.member.findFirst({
      where: { id: tech, role: 'tech', active: true },
    })
    requireState(m, 'Technician unavailable')
    requireState(
      !(await tx.ticket.count({ where: { tech, status: { in: c.active } } })),
      'Technician already has an active repair',
    )
  }
  async assign(tx: Tx, t: Ticket, a: c.Actor, tech: string, minutes?: number) {
    allow(a, 'admin')
    requireState(t.status === 'ready')
    await this.available(tx, tech)
    const now = new Date()
    const assigned = await move(
      tx,
      t,
      a,
      'assigned',
      {
        status: 'assigned',
        tech,
        assigned: now,
        minutes: minutes ?? t.minutes,
      },
      { tech },
    )
    await tx.member.update({ where: { id: tech }, data: { lastJob: now } })
    await alert(
      tx,
      assigned,
      tech,
      'assignment',
      'You have a new repair assignment.',
    )
    await alert(
      tx,
      assigned,
      t.owner,
      'assigned',
      'A technician has been assigned.',
    )
    return assigned
  }
  async reassign(a: c.Actor, id: string, d: z.infer<typeof c.reassign>) {
    allow(a, 'admin')
    return this.db.change(async (tx) => {
      const t = await find(tx, a, id)
      requireState(
        t.version === d.expectedVersion &&
          t.tech === d.expectedTech &&
          ['assigned', 'on_site'].includes(t.status),
        'Assignment changed. Refresh this ticket.',
      )
      requireState(d.tech !== t.tech, 'Select a different technician')
      await this.available(tx, d.tech)
      const now = new Date()
      const u = await move(
        tx,
        t,
        a,
        'reassigned',
        {
          tech: d.tech,
          status: 'assigned',
          minutes: d.minutes ?? t.minutes,
          assigned: now,
          arrived: null,
          deadline: null,
          misses: 0,
          lastGps: null,
          gpsLat: null,
          gpsLng: null,
          gpsOff: false,
          gpsCheck: null,
          gpsWarnings: 0,
        },
        {
          reason: d.reason,
          previousTech: t.tech,
          tech: d.tech,
          previousMisses: t.misses,
          previousGpsWarnings: t.gpsWarnings,
          previousDeadline: t.deadline?.toISOString() ?? null,
        },
      )
      await tx.member.update({ where: { id: d.tech }, data: { lastJob: now } })
      await alert(
        tx,
        u,
        d.expectedTech,
        'released',
        'An administrator transferred your assignment. Stop location sharing.',
      )
      await alert(
        tx,
        u,
        d.tech,
        'assignment',
        'You have a new repair assignment.',
      )
      await alert(
        tx,
        u,
        t.owner,
        'assigned',
        'A different technician has been assigned.',
      )
      return u
    })
  }
  async confirmArrival(
    a: c.Actor,
    id: string,
    d: z.infer<typeof c.confirmArrival>,
  ) {
    allow(a, 'admin')
    return this.db.change(async (tx) => {
      const t = await find(tx, a, id)
      requireState(
        t.status === 'assigned' &&
          t.tech === d.expectedTech &&
          t.version === d.expectedVersion,
        'Assignment changed. Refresh this ticket.',
      )
      const now = new Date()
      requireState(
        !t.gpsOff &&
          t.lastGps &&
          t.gpsLat !== null &&
          t.gpsLng !== null &&
          +now - +t.lastGps <= 60000 &&
          +t.lastGps <= +now + 5000,
        'A current technician location is required',
      )
      const metres = c.distance(t, { lat: t.gpsLat, lng: t.gpsLng })
      requireState(
        metres <= Math.min(500, 100 + t.accuracy),
        'Technician is too far from the report',
      )
      const u = await move(
        tx,
        t,
        a,
        'arrived',
        { status: 'on_site', arrived: now, deadline: after(now, t.minutes) },
        { metres, manual: true, reason: d.reason },
      )
      await alert(
        tx,
        u,
        d.expectedTech,
        'arrival',
        'Administrator confirmed arrival. Repair timer started.',
      )
      return u
    })
  }
  async extendDeadline(
    a: c.Actor,
    id: string,
    d: z.infer<typeof c.extendDeadline>,
  ) {
    allow(a, 'admin')
    return this.db.change(async (tx) => {
      const t = await find(tx, a, id)
      requireState(
        t.version === d.expectedVersion && t.tech === d.expectedTech,
        'Assignment changed. Refresh this ticket.',
      )
      requireState(
        t.status === 'on_site' && t.misses >= 3 && t.deadline === null,
        'No unresolved deadline escalation on this job.',
      )
      // Keep the miss count. A missed admin extension escalates directly.
      // An independent GPS escalation is unaffected by the time decision.
      const deadline = after(new Date(), d.extraMinutes)
      const u = await move(
        tx,
        t,
        a,
        'deadline_extended',
        { deadline },
        {
          reason: d.reason,
          extraMinutes: d.extraMinutes,
          deadline: deadline.toISOString(),
          misses: t.misses,
        },
      )
      await alert(
        tx,
        u,
        d.expectedTech,
        'deadline_extended',
        'An administrator granted ' + d.extraMinutes + ' more minutes. Check the updated deadline.',
      )
      return u
    })
  }
  async dispatch() {
    if (!(await this.db.ticket.findFirst({where:{status:'ready'},select:{id:true}}))) return
    await this.db.change(async (tx) => {
      const agents = await tx.member.findMany({
        where: { worker: true, active: true, role: 'tech' },
        orderBy: [{ lastJob: { sort: 'asc', nulls: 'first' } }, { id: 'asc' }],
      })
      if (!agents.length) return
      const taken = new Set(
        (
          await tx.ticket.findMany({
            where: { status: { in: c.active } },
            select: { tech: true },
          })
        ).map((x) => x.tech),
      )
      const free = agents.filter((x) => !taken.has(x.id)).slice(0, 20)
      if (!free.length) return
      const list = await tx.ticket.findMany({
        where: { status: 'ready' },
        take: free.length,
        orderBy: [{ priority: 'desc' }, { created: 'asc' }, { id: 'asc' }],
      })
      for (const [i, t] of list.entries())
        await this.assign(tx, t, system, free[i].id)
    })
  }
  async collect(
    a: c.Actor,
    id: string,
    kind: 'before' | 'after',
    input: z.infer<typeof c.evidence>,
  ) {
    allow(a, kind === 'before' ? 'citizen' : 'tech')
    const current = await find(this.db, a, id)
    const action = kind === 'before' ? 'resubmitted' : 'proof_submitted'
    const digest = input.submissionId
      ? fingerprint({ kind, note: input.note }, input.photos)
      : ''
    const duplicate = (tx: Tx, t: Ticket) =>
      input.submissionId
        ? repeatedUpload(tx, t, a.id, action, input.submissionId, digest)
        : false
    if (await duplicate(this.db, current)) return current
    requireState(
      input.expectedVersion === undefined ||
        input.expectedVersion === current.version,
    )
    requireState(current.status === (kind === 'before' ? 'retake' : 'on_site'))
    const saved = await this.db.savePhotos(id, input.photos, (paths) =>
      this.db.change(async (tx) => {
        const t = await find(tx, a, id)
        if (await duplicate(tx, t)) return
        requireState(t.version === current.version)
        const round = t.round + 1,
          retake = kind === 'before'
        const u = await move(
          tx,
          t,
          a,
          retake ? 'resubmitted' : 'proof_submitted',
          {
            status: retake ? 'review' : 'proof_review',
            round,
            retakes: retake ? 1 : t.retakes,
            repaired: retake ? null : new Date(),
            deadline: null,
            gpsCheck: null,
            gpsOff: false,
            lastGps: null,
            gpsWarnings: 0,
            gpsLat: null,
            gpsLng: null,
            evidence: { create: files(paths, kind, round) },
          },
          input.submissionId
            ? {
                note: input.note,
                submissionId: input.submissionId,
                submissionHash: digest,
              }
            : { note: input.note },
        )
        if (!retake)
          await alert(
            tx,
            u,
            'admin',
            'proof_review',
            'Review the repair evidence.',
          )
        await task(tx, 'vision', { id: t.id, version: u.version })
        return u
      }),
    )
    return saved || find(this.db, a, id)
  }
  async verify(
    a: c.Actor,
    id: string,
    d: z.infer<typeof c.review>,
    expected?: number,
  ) {
    allow(a, 'admin')
    return this.db.change(async (tx) => {
      const t = await find(tx, a, id)
      if (
        expected !== undefined &&
        (t.version !== expected || t.status !== 'proof_review')
      )
        return t
      requireState(t.status === 'proof_review')
      requireState(
        d.expectedVersion === undefined || d.expectedVersion === t.version,
        'Newer evidence available. Review the latest photos.',
      )
      const now = new Date()
      const updated = await move(
        tx,
        t,
        a,
        d.approved ? 'verified' : 'more_proof',
        {
          status: d.approved ? 'verified' : 'on_site',
          verified: d.approved ? now : null,
          repaired: d.approved ? t.repaired : null,
          deadline: d.approved ? null : after(now, 30),
          misses: d.approved ? t.misses : 0,
        },
        { reason: d.reason },
      )
      await alert(
        tx,
        t,
        t.tech!,
        updated.status,
        d.approved ? 'Repair verified.' : 'More repair evidence requested.',
      )
      if (d.approved) {
        await alert(
          tx,
          t,
          t.owner,
          'resolved',
          'Repair verified. View the repair photos.',
        )
        await alert(tx, t, 'admin', 'closed', 'Repair completed and verified.')
      }
      return updated
    })
  }
  async reopen(a: c.Actor, id: string) {
    allow(a, 'citizen')
    return this.db.change(async (tx) => {
      const t = await find(tx, a, id)
      requireState(t.status === 'verified')
      const u = await move(
        tx,
        t,
        a,
        'reopened',
        {
          status: 'ready',
          tech: null,
          assigned: null,
          arrived: null,
          repaired: null,
          verified: null,
          lastGps: null,
          misses: 0,
          gpsWarnings: 0,
        },
        { previousTech: t.tech },
      )
      await alert(
        tx,
        u,
        'admin',
        'reopened',
        'Resident disputed a repair. Reassign this ticket.',
      )
      return u
    })
  }
  async ping(a: c.Actor, id: string, d: z.infer<typeof c.ping>) {
    allow(a, 'tech')
    return this.db.change(async (tx) => {
      const t = await find(tx, a, id)
      requireState(['on_site', 'assigned'].includes(t.status))
      const now = new Date()
      requireState(
        +now - +d.captured <= 60000 &&
          +d.captured <= +now + 5000 &&
          t.assigned &&
          +d.captured >= +t.assigned - 5000 &&
          (!t.lastGps || d.captured > t.lastGps),
        'Stale GPS update',
      )
      if (!d.enabled) {
        if (!t.gpsOff) await log(tx, t, a, 'location_disabled')
        return tx.ticket.update({
          where: { id },
          data: {
            lastGps: d.captured,
            gpsOff: true,
            gpsLat: null,
            gpsLng: null,
            gpsCheck: t.gpsOff ? t.gpsCheck : now,
          },
        })
      }
      const metres = c.distance(t, d)
      const arrive =
        t.status === 'assigned' &&
        d.accuracy <= 50 &&
        t.accuracy <= 100 &&
        metres <= 100
      const position = {
        lastGps: d.captured,
        gpsLat: d.lat,
        gpsLng: d.lng,
        gpsOff: false,
        gpsCheck: null,
        gpsWarnings: 0,
      }
      if (t.gpsOff) await log(tx, t, a, 'location_restored')
      if (!arrive) return tx.ticket.update({ where: { id }, data: position })
      const u = await move(
        tx,
        t,
        a,
        'arrived',
        {
          ...position,
          status: 'on_site',
          arrived: now,
          deadline: after(now, t.minutes),
        },
        { metres },
      )
      await alert(
        tx,
        t,
        a.id,
        'arrival',
        'You are near the assigned point. Repair timer started.',
      )
      return u
    })
  }
  async check(now = new Date()) {
    const where:Prisma.TicketWhereInput={
      status: { in: ['assigned', 'on_site'] },
      OR: [
        { gpsOff: true, gpsCheck: { lte: now } },
        { deadline: { lte: now } },
      ],
    }
    // Skip idle transactions. Always recheck under the dispatch lock before updating.
    if(!(await this.db.ticket.findFirst({where,select:{id:true}})))return
    await this.db.change(async (tx) => {
      const list = await tx.ticket.findMany({
        where,
        take: 50,
      })
      for (const t of list) {
        if (t.gpsOff && t.gpsCheck && t.gpsCheck <= now) {
          const escalate = t.gpsWarnings >= 3
          await move(
            tx,
            t,
            system,
            escalate ? 'location_escalated' : 'location_warning',
            {
              gpsWarnings: escalate ? 3 : t.gpsWarnings + 1,
              gpsCheck: escalate ? null : after(now, 5),
            },
            { attempt: Math.min(3, t.gpsWarnings + 1) },
          )
          await alert(
            tx,
            t,
            escalate ? 'admin' : t.tech!,
            escalate ? 'gps_escalation' : 'gps_warning',
            escalate
              ? 'No location restored after three reminders. Contact the technician.'
              : 'Please enable location for this job.',
          )
        }
        if (t.deadline && t.deadline <= now) {
          const misses = t.misses + 1,
            escalate = misses >= 3
          await move(
            tx,
            t,
            system,
            escalate ? 'deadline_escalated' : 'deadline_missed',
            {
              misses,
              deadline: escalate ? null : after(now, misses === 1 ? 30 : 40),
            },
            { misses },
          )
          await alert(
            tx,
            t,
            escalate ? 'admin' : t.tech!,
            escalate ? 'deadline_escalation' : 'deadline_warning',
            escalate
              ? misses === 3
                ? 'Third missed deadline. Check technician details and responses.'
                : 'The administrator extension expired. Review the repair again.'
              : 'Repair overdue. Please give a reason for the delay.',
          )
        }
      }
    })
  }
  async respond(a: c.Actor, id: string, d: z.infer<typeof c.reply>) {
    return this.db.change(async (tx) => {
      const x = await tx.alert.findUnique({ where: { id } })
      if (!x || x.recipient !== a.id) throw new ForbiddenException()
      requireState(!x.reply, 'Already acknowledged')
      const t = await find(tx, a, x.ticketId)
      if (isPrompt(x.kind))
        requireState(
          await currentPrompt(tx, t, x, a.role),
          'Reminder no longer active',
        )
      if (d.extraMinutes) {
        const latest = await tx.alert.findFirst({
          where: { ticketId: t.id, recipient: a.id, kind: 'deadline_warning' },
          orderBy: { created: 'desc' },
        })
        requireState(
          x.kind === 'deadline_warning' &&
            latest?.id === id &&
            t.status === 'on_site' &&
            t.deadline &&
            t.deadline > new Date(),
        )
        const extended = after(x.created, d.extraMinutes)
        requireState(
          extended > new Date(),
          'Requested extension has already expired',
        )
        await tx.ticket.update({
          where: { id: t.id },
          data: { deadline: extended, version: { increment: 1 } },
        })
      }
      await log(tx, t, a, 'reply', { alert: id, ...d })
      return tx.alert.update({ where: { id }, data: { reply: d.text } })
    })
  }
}

export function isPrompt(kind: string) {
  return [
    'assignment',
    'gps_warning',
    'gps_escalation',
    'deadline_warning',
    'deadline_escalation',
  ].includes(kind)
}

/** Recheck a queued or tapped notification against the current repair, including rework. */
export async function currentPrompt(
  tx: Tx,
  t: Ticket,
  x: { id: string; recipient: string; kind: string; reply: string | null },
  role: string,
) {
  if (!isPrompt(x.kind) || x.reply !== null || !t.tech || !t.assigned)
    return false
  const admin = x.kind.endsWith('_escalation')
  if (admin ? role !== 'admin' : role !== 'tech' || t.tech !== x.recipient)
    return false
  const task = await tx.task.findUnique({ where: { id: x.id } })
  const meta = task?.payload as
    { round?: number; assignment?: string; attempt?: number } | undefined
  if (meta?.round !== t.round || meta.assignment !== t.assigned.toISOString())
    return false
  if (x.kind === 'assignment') {
    if(t.status!=='assigned'||t.gpsOff||t.gpsWarnings>0)return false
  } else if (x.kind.startsWith('gps_')) {
    if (!t.gpsOff || !['assigned', 'on_site'].includes(t.status)) return false
    if (admin ? t.gpsCheck !== null : !t.gpsCheck || t.gpsCheck <= new Date())
      return false
    if (meta.attempt !== (admin ? 4 : t.gpsWarnings)) return false
  } else {
    if (t.status !== 'on_site' || meta.attempt !== t.misses) return false
    if (admin ? t.deadline !== null : !t.deadline || t.deadline <= new Date())
      return false
  }
  const latest = await tx.alert.findFirst({
    where: { ticketId: t.id, recipient: x.recipient, kind: x.kind },
    orderBy: { created: 'desc' },
  })
  return latest?.id === x.id
}
