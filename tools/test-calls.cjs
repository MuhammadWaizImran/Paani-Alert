const assert = require('node:assert/strict')
const { WebSocket } = require('ws')
const { once } = require('node:events')
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

module.exports = async function testCalls(
  base,
  tokens,
  ticketId,
  jobs,
  alertId,
) {
  const opened = []
  async function open(role) {
    const ws = new WebSocket(base.replace('http:', 'ws:') + '/calls')
    opened.push(ws)
    const messages = []
    ws.on('message', (data, bin) =>
      messages.push(bin ? data : JSON.parse(data.toString())),
    )
    await once(ws, 'open')
    const send = (type, args = {}) => ws.send(JSON.stringify({ type, ...args }))
    const next = async (type) => {
      for (let i = 0; i < 800 && !messages.length; i++) await delay(10)
      const msg = messages.shift()
      assert.equal(Buffer.isBuffer(msg) ? 'binary' : msg?.type, type)
      return msg
    }
    const closed = once(ws, 'close')
    send('auth', { token: tokens[role] })
    if (role === 'citizen') {
      assert.equal((await closed)[0], 1008)
      return
    }
    await next('ready')
    return { ws, send, next, messages }
  }
  try {
    await open('citizen')
    const admin = await open('admin'),
      tech = await open('tech'),
      other = await open('tech2')
    const useRouting=process.env.TEST_RING_FLOW==='1'
    if(useRouting){
      process.env.PAANI_RING_SECRET=require('fs').readFileSync('.local/worker-automation/header','utf8').trim()
      await jobs.notify(alertId)
      await jobs.notify(alertId)
      assert.deepEqual(await admin.next('prompt'), {type:'prompt',alertId})
      assert.equal(tech.messages.length,0)
      console.log('PASS authenticated n8n escalation to idle owner')
    }
    other.send('dial', { ticketId })
    await other.next('unavailable')
    admin.send('dial', { ticketId })
    const { id } = await admin.next('ringing')
    assert.equal((await tech.next('incoming')).id, id)
    const packet = Buffer.alloc(640, 0)
    admin.ws.send(packet)
    await delay(60)
    assert.equal(tech.messages.length, 0)
    other.send('accept', { id })
    await other.next('unavailable')
    tech.send('accept', { id })
    await staffConnected()
    async function staffConnected() {
      await admin.next('connected')
      await tech.next('connected')
    }
    admin.ws.send(packet)
    assert.deepEqual(await tech.next('binary'), packet)
    tech.ws.send(packet)
    assert.deepEqual(await admin.next('binary'), packet)
    if(!useRouting){
      await jobs.notify(alertId)
      await jobs.notify(alertId)
      assert.deepEqual(await admin.next('prompt'), { type: 'prompt', alertId })
    }
    tech.send('end', { id })
    await admin.next('ended')
    await tech.next('ended')
    tech.ws.send(packet)
    await delay(50)
    assert.equal(
      admin.messages.length + other.messages.length + tech.messages.length,
      0,
    )
    tech.send('dial', { ticketId })
    await tech.next('ringing')
    await admin.next('incoming')
    tech.ws.terminate()
    assert.equal((await admin.next('ended')).reason, 'disconnected')
    const replacement = await open('tech')
    replacement.send('dial', { ticketId })
    await replacement.next('ringing')
    const inbound = await admin.next('incoming')
    admin.send('accept', { id: inbound.id })
    await admin.next('connected')
    await replacement.next('connected')
    const where = { id: ticketId }
    const { assigned } = await jobs.db.ticket.findUniqueOrThrow({ where })
    try {
      await jobs.db.ticket.update({
        where,
        data: { assigned: new Date(+assigned + 1000) },
      })
      assert.equal((await admin.next('ended')).reason, 'assignment_changed')
      await replacement.next('ended')
    } finally {
      await jobs.db.ticket.update({ where, data: { assigned } })
    }
    console.log(
      'PASS private staff calls, consent gate, two-way packets, recipient-only worker ring and disconnect',
    )
  } finally {
    if(process.env.TEST_RING_FLOW==='1')delete process.env.PAANI_RING_SECRET
    for (const ws of opened) ws.terminate()
  }
}
