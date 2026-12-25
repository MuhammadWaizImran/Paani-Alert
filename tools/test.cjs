const { start, config, prisma } = require('./local.cjs')
const { randomUUID } = require('node:crypto'),
  assert = require('node:assert/strict'),
  sharp = require('sharp')
const { mkdtempSync } = require('node:fs')
const { join } = require('node:path')
const { tmpdir } = require('node:os')
async function test() {
  const { inspectEstimates,durationFromHistory } = require('../dist/src/estimates')
  const sample=n=>({arrived:new Date(0),repaired:new Date(n*60000)})
  assert.equal(durationFromHistory([sample(10),sample(45),sample(900)]),45)
  assert.equal(durationFromHistory([sample(-10),sample(900),sample(3),sample(50)]),null)
  const batch = {
    model: 'Qwen3-1.7B',
    mode: 'kaggle-batch',
    minutes: {
      leak: 45,
      no_flow: 45,
      drainage: 45,
      broken_fixture: 45,
      low_flow: 45,
    },
  }
  assert.equal(inspectEstimates(batch).status, 'uniform_output')
  batch.minutes.drainage = 90
  assert.equal(inspectEstimates(batch).minutes.drainage, 90)
  assert.equal(inspectEstimates({...batch,method:'scope_allowance',classes:{leak:'clearance'}}).status,'mismatched_scope')
  delete batch.minutes.leak
  assert.equal(inspectEstimates(batch).status, 'missing_or_invalid')
  start()
  const { tokens } = config()
  const schema = 'it_' + randomUUID().replaceAll('-', '')
  const env = process.env
  env.DATABASE_URL = env.DATABASE_URL.replace(
    'schema=public',
    'schema=' + schema,
  )
  env.MEDIA_DIR = mkdtempSync(join(tmpdir(), 'paani-test-'))
  env.PAUSE_JOBS = '1'
  env.PGMQ = 'false'
  env.TEST_BOOT = '1'
  env.VISION_ENABLED = 'false'
  env.N8N_WEBHOOK = ''
  env.QWEN_URL = ''
  prisma('migrate', 'deploy')
  const { boot } = require('../dist/src/main')
  const { Flow } = require('../dist/src/flow')
  const { Jobs } = require('../dist/src/tasks')
  const { app, io, db } = await boot(0)
  const flow = app.get(Flow),
    jobs = app.get(Jobs)
  const base = 'http://127.0.0.1:' + app.getHttpServer().address().port
  const req = async (role, path, b, expected = b ? 201 : 200) => {
    const r = await fetch(base + path, {
      headers: {
        Authorization: 'Bearer ' + tokens[role],
        'Content-Type': 'application/json',
      },
      method: b ? 'POST' : 'GET',
      body: b ? JSON.stringify(b) : undefined,
    })
    if (r.status !== expected)
      throw Error(
        role +
          ' ' +
          path +
          ' expected ' +
          expected +
          ' got ' +
          r.status +
          ' ' +
          (await r.text()).slice(0, 300),
      )
    return r.headers.get('content-type')?.includes('image')
      ? Buffer.from(await r.arrayBuffer())
      : r.json()
  }
  let socket
  try {
    if(process.env.LIVE_VISION_TEST==='1'){
      await require('./test-vision.cjs')(req,jobs)
      return
    }
    if(process.env.DISPATCH_TEST==='1'){
      await require('./test-dispatch.cjs')(db,flow)
      return
    }
    const tech = (await req('tech', '/me')).id,
      admin = (await req('admin', '/me')).id
    const jpeg = await sharp({
      create: { width: 128, height: 90, channels: 3, background: '#1985bb' },
    })
      .jpeg()
      .toBuffer()
    const photos = [jpeg.toString('base64')],
      loc = { lat: 24.9241, lng: 67.0941, accuracy: 8 },
      uid = randomUUID()
    const draft = {
      id: uid,
      point: 'WP-001',
      ...loc,
      captured: new Date(Date.now() - 3600000).toISOString(),
      photos,
    }
    const url = '/reports/' + uid
    const ok = { decision: 'accept', priority: 3, minutes: 60, fault: 'leak' }
    socket = require('socket.io-client').io(base, {
      auth: { token: tokens.admin },
      reconnection: false,
      timeout: 3000,
    })
    await new Promise((resolve, reject) =>
      socket.once('connect', resolve).once('connect_error', reject),
    )
    let changes = 0
    socket.on('changed', () => changes++)
    await req('bad', '/reports', null, 401)
    const {issue}=require('./owner-code.cjs')
    const login=async()=>{
      const code=issue(join(env.MEDIA_DIR,'test-owner.json'))
      const session=await req('bad','/owner/exchange',{code})
      await req('bad','/owner/exchange',{code},401)
      return session.token
    }
    tokens.first=await login()
    assert.equal((await req('first','/me')).id,admin)
    tokens.second=await login()
    await req('first','/me',null,401)
    await req('second','/owner/logout',{})
    await req('second','/me',null,401)
    await req('tech','/owner/logout',{},403)
    await req('admin','/members',{id:tech,role:'admin',name:'Other administrator'},403)
    await assert.rejects(db.member.create({data:{id:randomUUID(),role:'admin',name:'Extra'}}),{code:'P2002'})
    assert.equal(await db.member.count({where:{role:'admin'}}),1)
    await req('citizen','/workers',null,403)
    await req('tech','/workers/'+tech,{enabled:true},403)
    await req('admin','/workers/'+admin,{enabled:true},404)
    await req('admin','/workers/'+tech,{enabled:true,role:'admin'},400)
    for(let i=0;i<2;i++)await req('admin','/workers/'+tech,{enabled:true})
    const rosterBefore=await req('admin','/workers')
    assert.equal(rosterBefore.enabled,1)
    assert.equal(rosterBefore.workers[0].state,'idle')
    assert(!('phone' in rosterBefore.workers[0]))
    await req('admin','/workers/'+tech,{enabled:false})
    console.log('PASS single owner, one-time code, session rotation, logout and worker access')
    await req('citizen', '/members', null, 403)
    await req('citizen', '/operations/attention', null, 403)
    await req('tech', '/operations/status', null, 403)
    const health = await req('admin', '/operations/status')
    assert.equal(health.configuration.notifications, 'inbox_only')
    assert.equal(health.configuration.vision, 'disabled')
    assert(!JSON.stringify(health).includes(tokens.admin))
    const device = randomUUID()
    await req('citizen', '/devices', { token: device, enabled: true })
    await req('citizen2', '/devices', { token: device, enabled: false })
    assert.equal(await db.device.count(), 1)
    await req('citizen', '/devices', { token: device, enabled: false })
    assert.equal(await db.device.count(), 0)
    assert((await req('admin', '/points/WP-001/qr')).length > 200)
    const [point] = await req('citizen', '/points')
    assert.equal(point.code, point.id)
    assert.equal(point.code, 'WP-001')
    await req(
      'citizen',
      '/reports',
      { ...draft, photos: ['ZmFrZSBwaWN0dXJl'] },
      400,
    )
    await req('citizen', '/reports', { ...draft, lat: 101 }, 400)
    await Promise.all([1, 2].map(() => req('citizen', '/reports', draft)))
    await req('citizen', '/reports', { ...draft, lat: draft.lat + 0.5 }, 409)
    await req(
      'citizen',
      '/reports',
      { ...draft, photos: [...photos, ...photos] },
      409,
    )
    await req('citizen2', '/reports', draft, 404)
    assert(!JSON.stringify(await req('admin', url)).includes('submissionHash'))
    assert.equal((await req('admin', '/reports')).length, 1)
    let t = await req('citizen', url)
    assert.equal(t.evidence.length, 1)
    assert.equal(t.captured, draft.captured)
    const media = '/media/' + t.evidence[0].id
    assert.equal(
      (await req('citizen', media)).subarray(8, 12).toString(),
      'WEBP',
    )
    await req('citizen2', media, null, 404)
    await req('citizen2', url, null, 404)
    await req('citizen', url + '/triage', ok, 403)
    await jobs.consume()
    assert.equal((await req('admin', url)).status, 'review')
    console.log(
      'PASS QR, upload validation, offline retry, private media, manual fallback and RBAC',
    )
    await req('admin', url + '/triage', ok)
    await req('admin', url + '/assign', { tech })
    const newJobAlert=await db.alert.findFirstOrThrow({where:{ticketId:uid,recipient:tech,kind:'assignment'}})
    const newJobUrl='/alerts/'+newJobAlert.id+'/prompt'
    const firstPrompt=await req('tech',newJobUrl)
    assert.equal(firstPrompt.active,true)
    assert.match(firstPrompt.text,/Estimated repair time/)
    assert.equal(firstPrompt.canRequestTime,false)
    await req('tech2',newJobUrl,undefined,404)
    await req('citizen',newJobUrl,undefined,404)
    console.log('PASS new assignment prompt limited to assigned technician')
    const roster = await req('admin', '/members')
    assert.equal(roster.find(m => m.id === tech).available, false)
    assert.equal((await req('admin', url)).locationState, 'waiting')
    const second = randomUUID(),
      s = '/reports/' + second
    await req('citizen', '/reports', { ...draft, id: second })
    await req('admin', s + '/triage', ok)
    await req('admin', s + '/assign', { tech }, 409)
    const tech2 = (await req('tech2', '/me')).id
    const temporary = await req('admin', s + '/assign', { tech: tech2 })
    const handover = {
      expectedTech: tech2,
      expectedVersion: temporary.version,
      tech,
      reason: 'Another team is closer',
    }
    await req('tech2', s + '/reassign', handover, 403)
    await req('admin', s + '/reassign', handover, 409)
    await req('admin', s + '/reassign', { ...handover, tech: tech2 }, 409)
    assert.equal((await req('admin', s)).tech, tech2)
    await req(
      'admin',
      s + '/confirm-arrival',
      {
        expectedTech: tech2,
        expectedVersion: temporary.version,
        reason: 'Call',
      },
      409,
    )
    await req('tech2', url + '/proof', { photos }, 404)
    await req('tech', url + '/proof', { photos }, 409)
    await flow.check(new Date(Date.now() + 360000))
    assert.equal((await req('admin', url)).gpsWarnings, 0)
    await req('tech', url + '/location', {
      enabled: false,
      captured: new Date().toISOString(),
    })
    let now = Date.now() + 500
    assert.equal((await req('tech',newJobUrl)).active,false)
    for (let i = 0; i < 5; i++) await flow.check(new Date(now + 310000 * i))
    assert.equal(await db.alert.count({ where: { kind: 'gps_warning' } }), 3)
    assert.equal(await db.alert.count({ where: { kind: 'gps_escalation' } }), 1)
    const gps = await db.alert.findFirstOrThrow({
      where: { kind: 'gps_escalation', recipient: admin },
    })
    const gpsUrl = '/alerts/' + gps.id + '/prompt'
    await require('./test-calls.cjs')(base,tokens,uid,jobs,gps.id)
    assert.equal((await req('admin', gpsUrl)).active, true)
    await req('tech', gpsUrl, null, 404)
    await req('citizen', gpsUrl, null, 404)
    const oldGps = await db.alert.findFirstOrThrow({
      where: { kind: 'gps_warning' },
    })
    assert.equal(
      (await req('tech', '/alerts/' + oldGps.id + '/prompt')).active,
      false,
    )
    const ping = async (lat) =>
      req('tech', url + '/location', {
        ...loc,
        lat,
        enabled: true,
        captured: new Date().toISOString(),
      })
    assert.equal((await ping(24.952)).status, 'assigned')
    assert.deepEqual(await req('admin', gpsUrl), { active: false })
    await req(
      'admin',
      '/alerts/' + gps.id + '/reply',
      { text: 'Resolved elsewhere' },
      409,
    )
    t = await ping(loc.lat)
    assert.equal(t.status, 'on_site')
    assert.equal(+new Date(t.deadline) - new Date(t.arrived), 3600000)
    const residentView = await req('citizen', url)
    for (const field of ['gpsLat','gpsLng','locationState','lastLocation','escalated','tech'])
      assert(!(field in residentView))
    const live = await req('admin', url)
    assert.equal(live.locationState, 'recent')
    assert.equal(live.lastLocation.lat, loc.lat)
    const stamp = new Date(live.lastGps)
    await db.ticket.update({where:{id:uid},data:{lastGps:new Date(Date.now()-61000)}})
    const staleFix = await req('admin', url)
    assert.equal(staleFix.locationState, 'stale')
    assert.equal(staleFix.gpsOff, false)
    await db.ticket.update({where:{id:uid},data:{lastGps:stamp}})
    console.log(
      'PASS one job per technician, GPS OFF vs silence, arrival and 3 GPS reminders',
    )
    await Promise.all(
      [1, 2].map(() => flow.check(new Date(+new Date(t.deadline) + 1))),
    )
    const warn = (await req('tech', '/alerts')).find(
      (a) => a.kind === 'deadline_warning',
    )
    const promptUrl = '/alerts/' + warn.id + '/prompt'
    const voice = await req('tech', promptUrl)
    assert(
      voice.active && voice.canRequestTime && voice.text.includes('Gulshan'),
    )
    await req('tech', '/alerts/' + warn.id + '/reply', {
      text: 'Need spare part',
      extraMinutes: 30,
    })
    await req('tech', '/alerts/' + warn.id + '/reply', { text: 'Repeat' }, 409)
    assert.deepEqual(await req('tech', promptUrl), { active: false })
    for (let i = 1; i <= 3; i++)
      await flow.check(new Date(Date.now() + 7200000 * i))
    assert.equal(
      await db.alert.count({ where: { kind: 'deadline_warning' } }),
      2,
    )
    assert.equal(
      await db.alert.count({
        where: { recipient: admin, kind: 'deadline_escalation' },
      }),
      1,
    )
    assert.equal((await req('admin', url + '/contact')).id, tech)
    const overdue = await db.alert.findFirstOrThrow({
      where: { recipient: admin, kind: 'deadline_escalation' },
    })
    const overdueUrl = '/alerts/' + overdue.id + '/prompt'
    assert.equal((await req('admin', overdueUrl)).active, true)
    const attention = await req('admin', '/operations/attention')
    assert.equal(attention.escalated, 1)
    assert.equal(attention.items[0].contact.id, tech)
    assert.equal(attention.items[0].lastReply.text, 'Need spare part')
    await req('tech', url + '/location', {
      enabled: false,
      captured: new Date().toISOString(),
    })
    for (let i = 0; i < 4; i++)
      await flow.check(new Date(Date.now() + 500 + i * 310000))
    const combined = await req('admin', '/operations/attention')
    const disabled = await req('admin', url)
    assert.equal(disabled.locationState, 'disabled')
    assert.equal(disabled.gpsLat, null)
    assert.equal(disabled.gpsLng, null)
    assert.equal(disabled.lastLocation, null)
    assert.equal(disabled.escalated, true)
    assert.equal(combined.total, 1)
    assert.deepEqual(combined.items[0].reasons, [
      'gps_escalated',
      'deadline_escalated',
    ])
    console.log(
      'PASS concurrent deadline processing, extension, third-miss escalation and contact',
    )
    const extension = {
      expectedVersion: disabled.version,
      expectedTech: tech,
      reason: 'Valve replacement confirmed by field supervisor',
      extraMinutes: 25,
    }
    const extend = url + '/extend-deadline'
    await req('tech', extend, extension, 403)
    await req('citizen', extend, extension, 403)
    await req('admin', extend, { ...extension, expectedTech: tech2 }, 409)
    await req('admin', extend, { ...extension, reason: ' ' }, 400)
    for (const extraMinutes of [4,91]) await req('admin', extend, {...extension,extraMinutes}, 400)
    const startTime = Date.now()
    const decisions = await Promise.allSettled([
      req('admin', extend, extension),
      req('admin', extend, extension),
    ])
    const winners = decisions.filter(x=>x.status==='fulfilled')
    assert.equal(winners.length,1)
    assert.match(decisions.find(x=>x.status==='rejected').reason.message, /got 409/)
    const granted = winners[0].value
    assert.equal(granted.misses,3)
    assert.equal(granted.version,extension.expectedVersion+1)
    assert(+new Date(granted.deadline)>=startTime+25*60000)
    assert(+new Date(granted.deadline)<=Date.now()+25*60000)
    await req('admin',extend,{...extension,expectedVersion:granted.version},409)
    assert.deepEqual(await req('admin',overdueUrl),{active:false})
    assert.deepEqual((await req('admin','/operations/attention')).items[0].reasons,['gps_escalated'])
    const updates = (await req('tech','/alerts')).filter(a=>a.kind==='deadline_extended')
    assert.equal(updates.length,1)
    assert.equal(updates[0].reportId,uid)
    assert.equal(updates[0].acknowledged,false)
    const changed = await req('tech',url)
    assert.equal(changed.deadline,granted.deadline)
    assert.equal(changed.history.filter(e=>e.action==='deadline_extended').length,1)
    assert(!JSON.stringify(await req('citizen',url)).includes(extension.reason))
    await flow.check(new Date(+new Date(granted.deadline)+1))
    assert.equal((await req('admin',url)).misses,4)
    assert.equal(await db.alert.count({where:{ticketId:uid,kind:'deadline_warning'}}),2)
    assert.equal(await db.alert.count({where:{ticketId:uid,kind:'deadline_escalation'}}),2)
    assert.deepEqual(await req('admin',overdueUrl),{active:false})
    console.log('PASS GPS freshness and privacy, concurrent admin extensions, re-escalation and independent GPS warnings')
    const proof = {
      photos,
      submissionId: randomUUID(),
      expectedVersion: (await req('tech', url)).version,
    }
    const firstProof = await req('tech', url + '/proof', proof)
    assert.equal((await req('admin','/members')).find(m=>m.id===tech).available,false)
    await req('admin',extend,{...extension,expectedVersion:firstProof.version},409)
    const pending = await req('admin', '/operations/attention')
    assert.equal(pending.escalated, 0)
    assert.deepEqual(pending.items[0].reasons, ['proof_review'])
    assert.equal(pending.items[0].contact, null)
    console.log(
      'PASS admin-only triage, one incident per escalation and contact privacy',
    )
    assert.equal(
      (await req('tech', url + '/proof', proof)).round,
      firstProof.round,
    )
    await req(
      'tech',
      url + '/proof',
      { ...proof, note: 'Different evidence' },
      409,
    )
    assert.deepEqual(await req('admin', overdueUrl), { active: false })
    console.log(
      'PASS private worker prompts, stale reminders and completed job suppression',
    )
    await req('admin', url + '/verify', {
      approved: false,
      reason: 'Need another angle',
    })
    assert.equal((await req('tech',url)).reason,'Need another angle')
    assert(!('reason' in (await req('citizen',url))))
    assert.equal((await req('tech', url + '/proof', proof)).status, 'on_site')
    await req(
      'tech',
      url + '/proof',
      { ...proof, submissionId: randomUUID() },
      409,
    )
    await req('tech', url + '/proof', { photos, submissionId: randomUUID() })
    await req(
      'admin',
      url + '/verify',
      {
        approved: true,
        reason: 'Old proof',
        expectedVersion: firstProof.version,
      },
      409,
    )
    await req('admin', url + '/verify', { approved: true, reason: 'Fixed' })
    const stats = await req('admin', '/insights')
    assert.equal(stats.verified, 1)
    assert.equal(stats.sampleCount,1)
    assert.equal(stats.byFault[0].sampleCount,1)
    assert.equal((await req('admin','/members')).find(m=>m.id===tech).available,true)
    assert.equal(stats.byFault[0].count, 2)
    assert.equal(stats.open, 1)
    assert.equal((await req('citizen', url)).evidence.length, 3)
    const onSite = await req('tech2', s + '/location', {
      enabled: true,
      ...loc,
      captured: new Date().toISOString(),
    })
    assert.equal(onSite.status, 'on_site')
    await req('admin', s + '/reassign', handover, 409)
    const moved = await req('admin', s + '/reassign', {
      ...handover,
      expectedVersion: onSite.version,
    })
    assert.equal(moved.tech, tech)
    assert.equal(moved.status, 'assigned')
    for (const key of ['arrived', 'lastGps', 'gpsLat', 'gpsLng', 'deadline'])
      assert.equal(moved[key], null)
    await req('tech2', s, null, 404)
    await req(
      'tech2',
      s + '/location',
      { enabled: true, ...loc, captured: new Date().toISOString() },
      404,
    )
    await req(
      'admin',
      s + '/reassign',
      { ...handover, expectedVersion: onSite.version },
      409,
    )
    const confirm = {
      expectedTech: tech,
      expectedVersion: moved.version,
      reason: 'Verified the asset with technician',
    }
    await req('tech', s + '/location', {
      enabled: true,
      ...loc,
      lat: 25.1,
      captured: new Date().toISOString(),
    })
    await req('admin', s + '/confirm-arrival', confirm, 409)
    await req('tech', s + '/location', {
      enabled: true,
      ...loc,
      accuracy: 85,
      captured: new Date().toISOString(),
    })
    await req('tech', s + '/confirm-arrival', confirm, 403)
    const arrived = await req('admin', s + '/confirm-arrival', confirm)
    assert.equal(arrived.status, 'on_site')
    await req('admin', s + '/confirm-arrival', confirm, 409)
    assert(
      (await req('admin', s)).history.some(
        (e) => e.action === 'reassigned' && e.detail.reason === handover.reason,
      ),
    )
    assert(
      !JSON.stringify((await req('citizen', s)).history).includes(
        handover.reason,
      ),
    )
    await req('tech', s + '/proof', { photos })
    await req('admin', s + '/verify', {
      approved: true,
      reason: 'Test verified',
    })
    console.log(
      'PASS reassignment, manual arrival, private history, evidence retries and stale review protection',
    )
    await req('citizen', url + '/reopen', {})
    assert.equal((await req('admin', '/insights')).verified, 1)
    await req('admin', '/members', {
      id: tech,
      role: 'tech',
      name: 'Test technician',
      worker: true,
    })
    await flow.dispatch()
    const automated=await req('admin','/workers')
    assert.equal(automated.workers[0].state,'travelling')
    assert.equal(automated.workers[0].ticketId,uid)
    await req('admin','/workers/'+tech,{enabled:false})
    assert.equal((await req('admin','/workers')).enabled,0)
    assert.equal((await req('tech',url)).tech,tech)
    assert.equal(
      (await req('tech', '/reports')).filter((t) => t.status === 'assigned')
        .length,
      1,
    )
    console.log(
      'PASS proof, rework, analytics, resident dispute and automated assignment',
    )
    const third = randomUUID(),
      v = '/reports/' + third
    await req('citizen', '/reports', { ...draft, id: third })
    const invalid = { ...ok, decision: 'invalid' }
    assert.equal((await req('admin', v + '/triage', invalid)).status, 'retake')
    const retake = { photos, submissionId: randomUUID() }
    await req('citizen', v + '/retake', retake)
    await req('citizen', v + '/retake', retake)
    assert.equal((await req('citizen', v)).evidence.length, 2)
    assert.equal(
      (await req('admin', v + '/triage', invalid)).status,
      'rejected',
    )
    assert(changes > 0)
    while (await jobs.consume()) {}
    assert.equal(await db.task.count({ where: { failure: { not: null } } }), 0)
    console.log(
      'PASS retake limit, authenticated realtime events and durable queue',
    )
    const sample = randomUUID()
    await req('citizen', '/reports', { ...draft, id: sample })
    const realFetch = global.fetch
    const calls = []
    try {
      global.fetch = async (target, opts) => {
        const url = String(target),
          body = JSON.parse(opts.body)
        calls.push(url)
        assert(!opts.body.includes('24.9241'))
        if (url.startsWith('https://generativelanguage.googleapis.com/')) {
          assert.equal(
            body.contents[0].parts.at(-1).inlineData.mimeType,
            'image/webp',
          )
          return Response.json({
            candidates: [
              {
                content: {
                  parts: [
                    { text: JSON.stringify({ ...ok, reason: 'Sample leak' }) },
                  ],
                },
              },
            ],
          })
        }
        if (url === 'https://mock.invalid/qwen')
          return Response.json({
            choices: [{ message: { content: '{"minutes":85}' } }],
          })
        if (url === 'https://mock.invalid/hook') {
          assert.equal(opts.headers['Idempotency-Key'], body.id+'-push')
          assert(!body.phone && !body.text)
          return Response.json({ ok: true })
        }
        throw Error('Unexpected external URL')
      }
      Object.assign(env, {
        GEMINI_API_KEY: 'mock',
        VISION_ENABLED: 'true',
        QWEN_URL: 'https://mock.invalid/qwen',
        QWEN_TOKEN: 'mock',
        N8N_WEBHOOK: 'https://mock.invalid/hook',
        N8N_SECRET: 'mock',
      })
      await jobs.vision(sample, 0)
      const item = await db.ticket.findUniqueOrThrow({ where: { id: sample } })
      assert.equal(item.minutes, 85)
      assert.equal(item.status, 'ready')
      assert.equal(item.fault, 'leak')
      const stale = await db.alert.findFirstOrThrow({
        where: { kind: 'assignment', ticketId: second, recipient: tech2 },
      })
      await jobs.notify(stale.id)
      await jobs.notify(updates[0].id)
      assert.equal(calls.length, 2)
      const assignment = await db.alert.findFirstOrThrow({
        where: { kind: 'assignment', ticketId: uid, recipient: tech },
        orderBy: { created: 'desc' },
      })
      await db.device.create({data:{owner:tech,token:randomUUID()}})
      await jobs.notify(assignment.id)
      await jobs.notify(assignment.id)
      const sent=await db.task.findUniqueOrThrow({where:{id:assignment.id}})
      assert.equal(sent.payload.pushDelivered,true)
      assert.equal(calls.length, 3)
    } finally {
      global.fetch = realFetch
    }
    console.log(
      'PASS Gemini, Qwen and n8n adapter contracts (mocked network only)',
    )
    env.N8N_WEBHOOK = ''
    const outage = randomUUID()
    await req('citizen', '/reports', { ...draft, id: outage })
    const analysis = await db.task.findFirstOrThrow({
      where: {
        kind: 'vision',
        payload: { path: ['id'], equals: outage },
      },
    })
    await db.task.update({
      where: { id: analysis.id },
      data: { attempts: 2, due: new Date(0) },
    })
    global.fetch = async () => new Response(null, { status: 503 })
    try {
      await jobs.consume()
    } finally {
      global.fetch = realFetch
    }
    const fallback = await req('admin', '/reports/' + outage)
    assert.equal(fallback.status, 'review')
    assert.equal(fallback.retakes, 0)
    assert(fallback.history.some((e) => e.action === 'manual_review'))
    assert.equal(
      await db.alert.count({ where: { ticketId: outage, kind: 'review' } }),
      1,
    )
    assert.equal((await req('admin', '/operations/status')).jobs.failed, 1)
    env.VISION_ENABLED = 'false'
    console.log(
      'PASS model failure escalates to staff without rejecting resident evidence',
    )
    if (process.env.TEST_MOBILE === '1')
      await require('./mobile.cjs').exercise(base, tokens, photos[0])
  } finally {
    socket?.close()
    io.close()
    if (/^it_[a-f0-9]{32}$/.test(schema))
      await db.$executeRawUnsafe('DROP SCHEMA "' + schema + '" CASCADE')
    await app.close()
    const fs = require('node:fs')
    for (const name of fs.readdirSync(env.MEDIA_DIR))
      if (name.endsWith('.webp')) fs.unlinkSync(join(env.MEDIA_DIR, name))
    fs.rmdirSync(env.MEDIA_DIR)
  }
}
test().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
