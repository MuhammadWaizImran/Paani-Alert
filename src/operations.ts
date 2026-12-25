import { Ticket } from '@prisma/client'
import { Store } from './store'
import { batchEstimates } from './estimates'

type Reason =
  | 'gps_escalated'
  | 'deadline_escalated'
  | 'proof_review'
  | 'review'
  | 'dispatch'
export function reasons(t: Ticket): Reason[] {
  if (t.status === 'review') return ['review']
  if (t.status === 'ready') return ['dispatch']
  if (t.status === 'proof_review') return ['proof_review']
  if (!['assigned', 'on_site'].includes(t.status)) return []
  const result: Reason[] = []
  if (t.gpsOff && t.gpsWarnings === 3 && !t.gpsCheck)
    result.push('gps_escalated')
  if (t.status === 'on_site' && t.misses >= 3 && !t.deadline)
    result.push('deadline_escalated')
  return result
}

export async function attention(db: Store) {
  // Take one consistent snapshot. An old alert is history, not a second open job.
  return db.$transaction(
    async (tx) => {
      const rows = await tx.ticket.findMany({
        where: {
          OR: [
            { status: { in: ['review', 'ready', 'proof_review'] } },
            {
              status: { in: ['assigned', 'on_site'] },
              gpsOff: true,
              gpsCheck: null,
              gpsWarnings: 3,
            },
            { status: 'on_site', misses: { gte: 3 }, deadline: null },
          ],
        },
        orderBy: [{ priority: 'desc' }, { created: 'asc' }, { id: 'asc' }],
      })
      const waiting = rows
        .map((t) => ({ t, reasons: reasons(t) }))
        .filter((item) => item.reasons.length)
      const escalated = waiting.filter((item) =>
        item.reasons.some((r) => r.endsWith('_escalated')),
      )
      const techIds = Array.from(
        new Set(escalated.flatMap(({ t }) => (t.tech ? [t.tech] : []))),
      )
      const contacts = await tx.member.findMany({
        where: { id: { in: techIds }, role: 'tech' },
        select: { id: true, name: true, phone: true },
      })
      const people = new Map(contacts.map((m) => [m.id, m]))
      const replies = await tx.event.findMany({
        where: {
          action: 'reply',
          ticketId: { in: escalated.map(({ t }) => t.id) },
          actor: { in: techIds },
        },
        select: { ticketId: true, actor: true, created: true, detail: true },
        orderBy: { created: 'desc' },
      })
      const latest = new Map<string, (typeof replies)[number]>()
      for (const r of replies) {
        const key = r.ticketId + ':' + r.actor
        if (!latest.has(key)) latest.set(key, r)
      }
      const ordered = [
        ...escalated,
        ...waiting.filter(
          (item) => !item.reasons.some((r) => r.endsWith('_escalated')),
        ),
      ]
      const items = ordered.map(({ t, reasons }) => {
        const urgent = reasons.some((r) => r.endsWith('_escalated'))
        const last = urgent ? latest.get(t.id + ':' + t.tech) : undefined
        const reply =
          last && t.assigned && last.created >= t.assigned ? last : null
        return {
          ticketId: t.id,
          version: t.version,
          point: t.point,
          status: t.status,
          priority: t.priority,
          created: t.created,
          fault: t.fault,
          reasons,
          tech: t.tech,
          contact: urgent && t.tech ? (people.get(t.tech) ?? null) : null,
          misses: t.misses,
          gpsWarnings: t.gpsWarnings,
          lastReply: reply
            ? {
                created: reply.created,
                text: (reply.detail as { text: string }).text,
              }
            : null,
        }
      })
      return { total: items.length, escalated: escalated.length, items }
    },
    { isolationLevel: 'RepeatableRead' },
  )
}

export async function readiness(db: Store) {
  const env = process.env
  const [pending, failed, oldest] = await db.$transaction([
    db.task.count({ where: { done: null } }),
    db.task.count({ where: { done: { not: null }, failure: { not: null } } }),
    db.task.findFirst({
      where: { done: null },
      orderBy: { due: 'asc' },
      select: { due: true },
    }),
  ])
  return {
    mode: db.cloud ? 'supabase' : 'local',
    jobs: {
      paused: env.PAUSE_JOBS === '1',
      pending,
      failed,
      nextDue: oldest?.due ?? null,
    },
    configuration: {
      vision:
        env.VISION_ENABLED !== 'true'
          ? 'disabled'
          : env.GEMINI_API_KEY
            ? 'configured'
            : 'missing_key',
      automaticVerification:
        env.AUTO_VERIFY === 'true' &&
        env.VISION_ENABLED === 'true' &&
        !!env.GEMINI_API_KEY,
      estimateBatch: batchEstimates().status,
      browserPush:!!(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY),
      repairEmail:!!(env.RESEND_API_KEY && env.PAANI_EMAIL_FROM),
      staffCalls: 'foreground',
      qwen: !!(env.QWEN_URL && env.QWEN_TOKEN && env.QWEN_MODEL),
      notifications:
        env.N8N_WEBHOOK && env.N8N_SECRET ? 'configured' : 'inbox_only',
      queue: env.PGMQ === 'true' ? 'pgmq' : 'postgres',
    },
  }
}
