import 'reflect-metadata'
import { NestFactory, APP_GUARD } from '@nestjs/core'
import {
  Module,
  Controller,
  Get,
  Post,
  Param,
  Body,
  Req,
  Query,
  HttpException,
  UseGuards,
  Injectable,
  CanActivate,
  ExecutionContext,
  StreamableFile,
  ForbiddenException,
  NotFoundException,
  BadRequestException,
  UnauthorizedException,
} from '@nestjs/common'
import { ThrottlerModule, ThrottlerGuard, Throttle } from '@nestjs/throttler'
import { ScheduleModule } from '@nestjs/schedule'
import { Server } from 'socket.io'
import type { Ticket } from '@prisma/client'
import { json } from 'express'
import qr from 'qrcode'
import { z } from 'zod'
import { Store, allow, scope, local } from './store'
import { Flow, find, requireState, currentPrompt } from './flow'
import { Jobs } from './tasks'
import * as push from './push'
import { calls,callPass } from './calls'
import { attention, readiness, reasons } from './operations'
import * as c from './contracts'
import {exchangeCode,endSession,onSessionEnd} from './owner'
import {workerRoster, toggleWorker} from './workers'

type Input = { actor: c.Actor }
const parse = <T extends z.ZodType>(schema: T, data: unknown): z.output<T> => {
  const p = schema.safeParse(data)
  if (!p.success)
    throw new BadRequestException(
      p.error.issues.map((e) => e.path.join('.') + ' ' + e.message),
    )
  return p.data
}
function visible(t: Ticket, a: c.Actor) {
  if (a.role !== 'citizen') {
    const tracking = t.status === 'assigned' || t.status === 'on_site'
    const fix =
      tracking && !t.gpsOff && t.lastGps && t.gpsLat !== null && t.gpsLng !== null
        ? { lat: t.gpsLat, lng: t.gpsLng, captured: t.lastGps }
        : null
    const locationState = !tracking ? 'inactive'
      : t.gpsOff ? 'disabled'
      : !fix ? 'waiting'
      : Date.now() - +fix.captured > 60000 ? 'stale' : 'recent'
    return {
      ...t,
      // Older rows may have retained a coordinate pair after an OFF signal.
      gpsLat: fix?.lat ?? null,
      gpsLng: fix?.lng ?? null,
      lastLocation: fix,
      locationState,
      escalated: reasons(t).some((reason) => reason.endsWith('_escalated')),
    }
  }
  const {
    gpsLat,
    gpsLng,
    lastGps,
    gpsOff,
    gpsCheck,
    gpsWarnings,
    tech,
    misses,
    ...safe
  } = t
  return safe
}
@Injectable()
class Auth implements CanActivate {
  constructor(private db: Store) {}
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest()
    const auth = req.headers.authorization || ''
    if (!auth.startsWith('Bearer ')) throw new UnauthorizedException()
    req.actor = await this.db.auth(auth.slice(7))
    return true
  }
}
@Controller()
class Health {
  constructor(private readonly db:Store){}
  @Get('push/key') publicKey(){
    if(!push.available())throw new NotFoundException()
    return {key:process.env.VAPID_PUBLIC_KEY}
  }
  @Post('push/subscribe') subscribe(@Body() body:unknown){return push.pair(this.db,body)}
  @Post('push/unsubscribe') unsubscribe(@Body() body:unknown){return push.unpair(this.db,body)}
  // Narrow public Auth API for the pilot APK. Never accept client-supplied upstream URLs or admin actions.
  @Throttle({default:{limit:24,ttl:60000}})
  @Post('auth/v1/:op') async mobileAuth(@Param('op') op:string,@Query('grant_type') grant:string|undefined,@Body() body:unknown,@Req() req:{headers:{authorization?:string}}){
    if(local||!['token','signup','recover','logout'].includes(op))throw new NotFoundException()
    const url=new URL('/auth/v1/'+op,process.env.SUPABASE_URL)
    const headers:Record<string,string>={'Content-Type':'application/json',apikey:process.env.SUPABASE_SERVICE_ROLE_KEY!}
    const email=z.email().max(254),password=z.string().min(1).max(512)
    let input:unknown
    if(op==='token'){
      if(grant!=='password'&&grant!=='refresh_token')throw new BadRequestException('Invalid grant')
      url.searchParams.set('grant_type',grant)
      input=grant==='password'?parse(z.object({email,password}).strict(),body):parse(z.object({refresh_token:z.string().min(1).max(2048)}).strict(),body)
    }else if(op==='signup'){
      input=parse(z.object({email,password,data:z.object({name:z.string().trim().max(80)}).strict().optional()}).strict(),body)
    }else if(op==='recover')input=parse(z.object({email}).strict(),body)
    else{
      const bearer=req.headers.authorization
      if(!bearer||!/^Bearer [a-zA-Z0-9_.-]{30,6000}$/.test(bearer))throw new UnauthorizedException()
      headers.Authorization=bearer
      url.searchParams.set('scope','local')
      input={}
    }
    const response=await fetch(url,{method:'POST',headers,body:JSON.stringify(input),redirect:'error',signal:AbortSignal.timeout(15000)})
    if(!response.ok){
      if(response.status===429)throw new HttpException('Try again later',429)
      if(response.status>=500)throw new HttpException('Auth unavailable',503)
      if(op==='signup'||op==='recover')throw new BadRequestException('Check signup or recovery details')
      throw new UnauthorizedException()
    }
    if(op==='logout'||op==='recover')return {ok:true}
    const d=await response.json()
    if(!d.access_token||!d.user)return {confirmation_required:true}
    return {access_token:d.access_token,refresh_token:d.refresh_token,expires_in:d.expires_in,user:{id:d.user.id,user_metadata:{name:d.user.user_metadata?.name}}}
  }
  @Throttle({default:{limit:6,ttl:60000}})
  @Post('owner/login') async login(@Body() body:unknown){
    if(local)throw new NotFoundException()
    const input=parse(z.object({email:z.email().max(254),password:z.string().min(1).max(512)}).strict(),body)
    const response=await fetch(new URL('/auth/v1/token?grant_type=password',process.env.SUPABASE_URL),{
      method:'POST',headers:{apikey:process.env.SUPABASE_SERVICE_ROLE_KEY!,'Content-Type':'application/json'},
      body:JSON.stringify(input),redirect:'error',signal:AbortSignal.timeout(10000)
    })
    if(!response.ok)throw new UnauthorizedException()
    const data=await response.json()
    if(!data.user?.email_confirmed_at||data.user.id!==process.env.SUPABASE_ADMIN_ID||!data.access_token)
      throw new UnauthorizedException()
    return {token:data.access_token,ttl:data.expires_in}
  }
  @Throttle({default:{limit:10,ttl:60000}})
  @Post('owner/exchange') exchange(@Body() body:unknown){
    if(!local)throw new NotFoundException()
    return exchangeCode(parse(z.object({code:z.string()}).strict(),body).code)
  }
  @Get('health') health() {
    return { service: 'paani-alert', mode: local ? 'local' : 'supabase' }
  }
}
@Controller()
@UseGuards(Auth)
class Api {
  constructor(
    private db: Store,
    private flow: Flow,
  ) {}
  @Get('me') me(@Req() r: Input) {
    return r.actor
  }
  @Post('owner/call-pass') pass(@Req() r:Input & {headers:{authorization:string}}){
    allow(r.actor,'admin')
    return callPass(r.headers.authorization.slice(7))
  }
  @Get('owner/overview') async overview(@Req() r:Input){
    allow(r.actor,'admin')
    const [tickets,members,stats,alerts,focus,roster,health]=await Promise.all([
      this.list(r),this.members(r),this.metrics(r),this.alerts(r),this.attention(r),this.workers(r),this.readiness(r)])
    return {tickets,members,stats,alerts,focus,roster,health,points:this.points(),owner:r.actor.id}
  }
  @Post('owner/logout') logout(@Req() r:Input & {headers:{authorization:string}}) {
    allow(r.actor,'admin')
    if(local)endSession(r.headers.authorization.slice(7))
    return {ok:true}
  }
  @Get('operations/attention') attention(@Req() r: Input) {
    allow(r.actor, 'admin')
    return attention(this.db)
  }
  @Get('workers') workers(@Req() r:Input){
    allow(r.actor,'admin')
    return workerRoster(this.db)
  }
  @Post('workers/:id') setWorker(@Req() r:Input,@Param('id') id:string,@Body() body:unknown) {
    allow(r.actor,'admin')
    const {enabled}=parse(z.object({enabled:z.boolean()}).strict(),body)
    return toggleWorker(this.db,parse(c.id,id),enabled)
  }
  @Get('operations/status') readiness(@Req() r: Input) {
    allow(r.actor, 'admin')
    return readiness(this.db)
  }
  @Throttle({default:{limit:6,ttl:60000}})
  @Post('push/link') link(@Req() r: Input){return push.issuePair(this.db,r.actor.id)}
  @Post('devices') async device(@Req() r: Input, @Body() b: unknown) {
    const { token, enabled } = parse(
      z.object({ token: z.string().min(20).max(4096), enabled: z.boolean() }),
      b,
    )
    if(/^(wp|pair):/.test(token))throw new BadRequestException()
    const owner = r.actor.id
    if (enabled)
      await this.db.device.upsert({
        where: { token },
        update: { owner },
        create: { owner, token },
      })
    else await this.db.device.deleteMany({ where: { owner, token } })
    return { enabled }
  }
  @Get('points') points() {
    return c.points.map((point) => ({ ...point, code: point.id }))
  }
  @Get('points/:code/qr') async qr(@Param('code') code: string) {
    if (!c.points.some((x) => x.id === code)) throw new NotFoundException()
    return new StreamableFile(
      await qr.toBuffer('paani://point/' + code, { width: 400 }),
      { type: 'image/png' },
    )
  }
  @Get('members') async members(@Req() r: Input) {
    allow(r.actor, 'admin')
    const [people, taken] = await this.db.$transaction([
      this.db.member.findMany({ orderBy: { name: 'asc' } }),
      this.db.ticket.findMany({
        where: { status: { in: c.active } },
        select: { tech: true },
      }),
    ], { isolationLevel: 'RepeatableRead' })
    const busy = new Set(taken.map((row) => row.tech))
    return people.map((person) => ({
      ...person,
      available: person.role === 'tech' && person.active && !busy.has(person.id),
    }))
  }
  @Post('members') async member(@Req() r: Input, @Body() body: unknown) {
    allow(r.actor, 'admin')
    const data = parse(c.profile, body)
    if (
      data.id === r.actor.id ||
      data.role === 'admin' ||
      (data.worker && (!data.active || data.role !== 'tech'))
    )
      throw new ForbiddenException()
    if (this.db.cloud) {
      const { data: user, error } = await this.db.cloud.auth.admin.getUserById(
        data.id,
      )
      if (error || !user.user)
        throw new NotFoundException('Register this email first')
    }
    return this.db.change(async (tx) => {
      const m = await tx.member.findUnique({ where: { id: data.id } })
      if (m?.role === 'admin' || (!m && local)) throw new ForbiddenException()
      if (!data.active || data.role !== 'tech')
        requireState(
          !(await tx.ticket.count({
            where: { tech: data.id, status: { in: c.active } },
          })),
          'Finish active repairs before disabling this member',
        )
      return tx.member.upsert({
        where: { id: data.id },
        create: data,
        update: data,
      })
    })
  }
  @Get('reports') async list(@Req() r: Input) {
    return (
      await this.db.ticket.findMany({
        where: scope(r.actor),
        orderBy: { created: 'desc' },
      })
    ).map((t) => visible(t, r.actor))
  }
  @Get('reports/:id/contact') async contact(
    @Req() r: Input,
    @Param('id') id: string,
  ) {
    allow(r.actor, 'admin')
    const t = await find(this.db, r.actor, id)
    return t.tech
      ? this.db.member.findUnique({
          where: { id: t.tech },
          select: { id: true, name: true, phone: true },
        })
      : {}
  }
  @Get('reports/:id') async detail(@Req() r: Input, @Param('id') id: string) {
    // Review a single version of the assignment, history and evidence together.
    const { t, evidence, history } = await this.db.$transaction(async (tx) => {
      const t = await find(tx, r.actor, id)
      const evidence = await tx.evidence.findMany({
        where: { ticketId: id },
        select: { id: true, kind: true, round: true, created: true },
        orderBy: [{ round: 'asc' }, { created: 'asc' }],
      })
      const history = await tx.event.findMany({
        where: { ticketId: id },
        orderBy: { created: 'asc' },
      })
      return { t, evidence, history }
    }, { isolationLevel: 'RepeatableRead' })
    const reasonFor = t.status === 'retake' || t.status === 'rejected'
      ? t.status
      : t.status === 'on_site' && r.actor.role !== 'citizen' ? 'more_proof' : null
    const last = history.slice().reverse().find(
      (e) => ['more_proof', 'arrived', 'reassigned', 'reopened', 'retake', 'rejected'].includes(e.action),
    )
    const reason = reasonFor && last?.action === reasonFor
      ? (last.detail as { reason?: string } | null)?.reason : undefined
    return {
      ...visible(t, r.actor),
      reason,
      evidence,
      history:
        r.actor.role === 'citizen'
          ? history
              .filter((e) =>
                [
                  'submitted',
                  'retake',
                  'review',
                  'rejected',
                  'ready',
                  'resubmitted',
                  'assigned',
                  'reassigned',
                  'arrived',
                  'proof_submitted',
                  'more_proof',
                  'verified',
                  'reopened',
                ].includes(e.action),
              )
              .map(({ action, created, detail }) => ({
                action,
                created,
                detail:
                  action === 'retake' || action === 'rejected' ? detail : {},
              }))
          : history.map((e) => {
              if (
                !e.detail ||
                typeof e.detail !== 'object' ||
                Array.isArray(e.detail)
              )
                return e
              const { submissionHash, submissionId, ...detail } = e.detail
              return { ...e, detail }
            }),
    }
  }
  @Get('media/:id') async media(@Req() r: Input, @Param('id') id: string) {
    const file = await this.db.evidence.findUnique({ where: { id } })
    if (!file) throw new NotFoundException()
    await find(this.db, r.actor, file.ticketId)
    return new StreamableFile(await this.db.bytes(file.path), {
      type: file.type,
    })
  }
  @Post('reports') async submit(@Req() r: Input, @Body() b: unknown) {
    return visible(await this.flow.submit(r.actor, parse(c.report, b)), r.actor)
  }
  @Post('reports/:id/retake') async retake(
    @Req() r: Input,
    @Param('id') id: string,
    @Body() b: unknown,
  ) {
    return visible(
      (await this.flow.collect(r.actor, id, 'before', parse(c.evidence, b)))!,
      r.actor,
    )
  }
  @Post('reports/:id/triage') triage(
    @Req() r: Input,
    @Param('id') id: string,
    @Body() b: unknown,
  ) {
    return this.flow.classify(r.actor, id, parse(c.triage, b))
  }
  @Post('reports/:id/assign') assign(
    @Req() r: Input,
    @Param('id') id: string,
    @Body() b: unknown,
  ) {
    const d = parse(c.assignment, b)
    return this.db.change(async (tx) =>
      this.flow.assign(
        tx,
        await find(tx, r.actor, id),
        r.actor,
        d.tech,
        d.minutes,
      ),
    )
  }
  @Post('reports/:id/reassign') reassign(
    @Req() r: Input,
    @Param('id') id: string,
    @Body() b: unknown,
  ) {
    return this.flow.reassign(r.actor, id, parse(c.reassign, b))
  }
  @Post('reports/:id/confirm-arrival') confirmArrival(
    @Req() r: Input,
    @Param('id') id: string,
    @Body() b: unknown,
  ) {
    return this.flow.confirmArrival(r.actor, id, parse(c.confirmArrival, b))
  }
  @Post('reports/:id/extend-deadline') extendDeadline(
    @Req() r: Input,
    @Param('id') id: string,
    @Body() b: unknown,
  ) {
    return this.flow.extendDeadline(r.actor, id, parse(c.extendDeadline, b))
  }
  @Post('reports/:id/location') location(
    @Req() r: Input,
    @Param('id') id: string,
    @Body() b: unknown,
  ) {
    return this.flow.ping(r.actor, id, parse(c.ping, b))
  }
  @Post('reports/:id/proof') proof(
    @Req() r: Input,
    @Param('id') id: string,
    @Body() b: unknown,
  ) {
    return this.flow.collect(r.actor, id, 'after', parse(c.evidence, b))
  }
  @Post('reports/:id/verify') verify(
    @Req() r: Input,
    @Param('id') id: string,
    @Body() b: unknown,
  ) {
    return this.flow.verify(r.actor, id, parse(c.review, b))
  }
  @Post('reports/:id/reopen') async reopen(
    @Req() r: Input,
    @Param('id') id: string,
  ) {
    return visible(await this.flow.reopen(r.actor, id), r.actor)
  }
  @Get('alerts') async alerts(@Req() r: Input) {
    const alerts = await this.db.alert.findMany({
      where: { recipient: r.actor.id },
      orderBy: { created: 'desc' },
    })
    return alerts.map((a) => ({ ...a, reportId: a.ticketId, acknowledged: a.reply !== null }))
  }
  @Get('alerts/:id/prompt') async prompt(
    @Req() r: Input,
    @Param('id') id: string,
  ) {
    const a = await this.db.alert.findFirst({
      where: { id, recipient: r.actor.id },
    })
    if (!a) throw new NotFoundException('Alert unavailable')
    const t = await find(this.db, r.actor, a.ticketId)
    if (!(await currentPrompt(this.db, t, a, r.actor.role)))
      return { active: false }
    const point =
      c.points.find((p) => p.id === t.point)?.name ?? 'street report'
    const name =
      r.actor.role === 'admin' && t.tech
        ? (
            await this.db.member.findUnique({
              where: { id: t.tech },
              select: { name: true },
            })
          )?.name
        : null
    const label = name ? 'Technician ' + name + '. ' : ''
    return {
      active: true,
      id,
      ticketId: t.id,
      kind: a.kind,
      text:
        'Paani Alert. ' +
        point +
        '. ' +
        t.fault.replaceAll('_', ' ') +
        '. ' +
        label +
          a.text + (a.kind==='assignment' ? ' Estimated repair time is '+t.minutes+' minutes. Open the ticket to start location sharing.' : ''),
      canRequestTime: a.kind === 'deadline_warning',
      deadline: t.deadline,
    }
  }
  @Post('alerts/:id/reply') reply(
    @Req() r: Input,
    @Param('id') id: string,
    @Body() b: unknown,
  ) {
    return this.flow.respond(r.actor, id, parse(c.reply, b))
  }
  @Get('insights') async metrics(@Req() r: Input) {
    allow(r.actor, 'admin')
    const tickets = await this.db.ticket.findMany()
    const done = tickets.filter((t) => t.status === 'verified' && t.repaired)
    const durations = done.map((t) =>
      Math.max(0, (+t.repaired! - +t.created) / 60000),
    )
    const count = (key: 'fault' | 'status', ts = tickets) =>
      ts.reduce<Record<string, number>>((x, t) => {
        x[t[key]] = (x[t[key]] || 0) + 1
        return x
      }, {})
    const valid = tickets.filter(
      (t) => !['rejected', 'retake', 'review'].includes(t.status),
    )
    const byFault = Object.entries(count('fault', valid))
      .sort((a, b) => b[1] - a[1])
      .map(([fault, count]) => ({
        fault,
        count,
        sampleCount: done.filter((t) => t.fault === fault).length,
        medianMinutes: c.median(
          done
            .filter((t) => t.fault === fault)
            .map((t) => (+t.repaired! - +t.created) / 60000),
        ),
      }))
    return {
      total: tickets.length,
      open: tickets.filter((t) => !['verified', 'rejected'].includes(t.status))
        .length,
      byStatus: count('status'),
      byFault,
      verified: done.length,
      sampleCount: durations.length,
      medianMinutes: c.median(durations),
      averageMinutes: done.length
        ? Math.round(durations.reduce((a, b) => a + b, 0) / done.length)
        : null,
      reopened: await this.db.event.count({ where: { action: 'reopened' } }),
      failedTasks: await this.db.task.count({
        where: { done: { not: null }, failure: { not: null } },
      }),
    }
  }
}
@Module({
  imports: [
    ScheduleModule.forRoot({intervals:process.env.PAANI_FUNCTION!=='1'}),
    ThrottlerModule.forRoot([{ ttl: 60000, limit: 150 }]),
  ],
  controllers: [Health, Api],
  providers: [
    Store,
    Auth,
    Flow,
    Jobs,
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
class App {}
// HTTP-only entry point for the hosted function. The long-running relay owns the live sockets.
export async function hostedApp(){
  if(local||process.env.PAANI_FUNCTION!=='1'||!process.env.SUPABASE_ADMIN_ID)throw Error('Missing hosted configuration')
  const app=await NestFactory.create(App,{bodyParser:false,logger:['error','warn']})
  app.enableCors({origin:process.env.DASHBOARD_ORIGIN})
  app.use(json({limit:'4400kb'}))
  app.getHttpAdapter().getInstance().set('trust proxy',1)
  await app.init()
  const jobs=app.get(Jobs)
  return {handler:app.getHttpAdapter().getInstance(),jobs}
}
export async function boot(port = Number(process.env.PORT || 3100)) {
  const app = await NestFactory.create(App, {
    bodyParser: false,
    logger: ['error', 'warn'],
  })
  const origin = process.env.DASHBOARD_ORIGIN || 'http://localhost:3000'
  app.enableCors({ origin })
  app.use(json({ limit: '17mb' }))
  const io = new Server(app.getHttpServer(), {
    cors: { origin },
    destroyUpgrade: false,
    maxHttpBufferSize: 8192,
  })
  const db = app.get(Store)
  const voice = calls(app.getHttpServer(), db, origin)
  app.get(Jobs).ring = voice.prompt
  app.get(Jobs).listeners = voice.listeners
  io.use(async (socket, next) => {
    try {
      const a = await db.auth(socket.handshake.auth.token)
      socket.data.actor = a
      next()
    } catch {
      next(new Error('Unauthorized'))
    }
  })
  io.on('connection', (socket) => {
    const a = socket.data.actor as c.Actor
    if(local && a.role==='admin'){
      const cleanup=onSessionEnd(socket.handshake.auth.token,()=>socket.disconnect(true))
      if(cleanup)socket.once('disconnect',cleanup)
    }
    socket.join('user:' + a.id)
    if (a.role === 'admin') socket.join('admins')
  })
  app.get(Jobs).invalidate = (uid) =>
    io
      .to('admins')
      .to('user:' + uid)
      .emit('changed')
  app.use((req: any, res: any, next: any) => {
    res.setHeader('Cache-Control', 'private, no-store')
    res.once('finish', () => {
      if (req.method === 'POST' && res.statusCode < 300 && req.actor) {
        voice.check()
        io.to('admins')
          .to('user:' + req.actor.id)
          .emit('changed')
      }
    })
    next()
  })
  await app.listen(port, local ? '127.0.0.1' : process.env.HOST || '127.0.0.1')
  app.enableShutdownHooks()
  console.log(
    'Paani Alert API ready on port',
    app.getHttpServer().address().port,
  )
  return { app, io, db }
}
if (!process.env.TEST_BOOT && process.env.PAANI_FUNCTION!=='1') void boot()
