// Exercise the real Jobs.notify HTTP transport with an isolated loopback receiver.
// No real identity, provider credentials, message delivery or database required.
const { createServer } = require('node:http')
const { randomUUID } = require('node:crypto')
const { once } = require('node:events')
const assert = require('node:assert/strict')
const { Jobs } = require('../dist/src/tasks')
const flow = require('../automation/paani-notifications.json')
const transform = new Function(
  '$input',
  flow.nodes.find((n) => n.name === 'Prepare deliveries').parameters.jsCode,
)
async function run() {
  for(const key of ['RESEND_API_KEY','PAANI_EMAIL_FROM','VAPID_PUBLIC_KEY','VAPID_PRIVATE_KEY'])delete process.env[key]
  const id = randomUUID(),
    recipient = randomUUID(),
    ticketId = randomUUID()
  const alert = { id, recipient, ticketId, kind: 'resolved', reply: null }
  const assigned = new Date()
  const ticket = { id: ticketId, status: 'verified', assigned, round: 3 }
  let verified = false
  let payload = { round: 3, assignment: assigned.toISOString() }
  const db = {
    alert: { findUniqueOrThrow: async () => alert },
    ticket: { findUniqueOrThrow: async () => ticket },
    member: { findUnique: async () => ({ active: true, role: 'citizen' }) },
    task: {
      findUnique: async () => ({ payload, lease: 'demo' }),
      updateMany: async ({ data }) => {
        payload = data.payload
        return { count: 1 }
      },
    },
    device: { findMany: async () => [{ token: 'synthetic-fcm-token' }] },
    evidence: {
      findMany: async ({ where }) => {
        assert.deepEqual(where, { ticketId, kind: 'after', round: 3 })
        return [{ path: 'final-proof.webp' }]
      },
    },
    cloud: {
      auth: {
        admin: {
          getUserById: async (uid) => {
            assert.equal(uid, recipient)
            return {
              data: {
                user: {
                  email: 'resident@example.invalid',
                  email_confirmed_at: verified ? assigned : null,
                },
              },
            }
          },
        },
      },
      storage: {
        from: () => ({
          createSignedUrl: async (path, ttl) => {
            assert.equal(path, 'final-proof.webp')
            assert.equal(ttl, 3600)
            return { data: { signedUrl: 'https://storage.invalid/temporary' } }
          },
        }),
      },
    },
  }
  const deliveries = []
  let status = 200
  const server = createServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const body = JSON.parse(Buffer.concat(chunks).toString())
    deliveries.push({
      body,
      headers: req.headers,
      items: transform({ first: () => ({ json: { body } }) }),
    })
    res.writeHead(status).end()
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    process.env.N8N_WEBHOOK =
      'http://127.0.0.1:' + server.address().port + '/webhook/private'
    process.env.N8N_SECRET = randomUUID()
    const jobs = new Jobs(db, {})
    await jobs.notify(id)
    assert.equal(deliveries[0].items.length, 1)
    assert(!deliveries[0].body.email && !deliveries[0].body.evidence)
    verified = true
    status = 503
    await assert.rejects(jobs.notify(id), /503/)
    status = 200
    await jobs.notify(id)
    for (const [index, d] of deliveries.entries()) {
      assert.equal(d.headers.authorization, 'Bearer ' + process.env.N8N_SECRET)
      assert.equal(
        d.headers['idempotency-key'],
        id + (index === 0 ? '-push' : '-email'),
      )
      assert(!d.body.phone && !d.body.lat && !d.body.lng)
      assert.equal(d.items.length, 1)
      assert.equal(d.items[0].json.channel, index === 0 ? 'push' : 'email')
    }
    assert(
      deliveries[2].items[0].json.body.includes(
        'https://storage.invalid/temporary',
      ),
    )
    assert.equal(payload.pushDelivered, true)
    assert.equal(payload.emailDelivered, true)
    assert(!JSON.stringify(payload).includes('storage.invalid'))
    await jobs.notify(id)
    assert.equal(deliveries.length, 3)
    payload = { round: 3, assignment: assigned.toISOString() }
    ticket.status = 'ready'
    await jobs.notify(id)
    assert.equal(deliveries.length, 3)
    console.log(
      'PASS HTTP webhook, retry key, confirmed recipient, scoped evidence and reopened ticket suppression',
    )
    // Exercise the optional direct provider without contacting any real mailbox.
    const originalFetch=global.fetch
    delete process.env.N8N_WEBHOOK
    process.env.RESEND_API_KEY=randomUUID()
    process.env.PAANI_EMAIL_FROM='repairs@example.invalid'
    let sent=0
    global.fetch=async (endpoint,init)=>{
      assert.equal(endpoint.href,'https://api.resend.com/emails')
      assert.equal(init.headers['Idempotency-Key'],id+'-email')
      assert.equal(init.headers.Authorization,'Bearer '+process.env.RESEND_API_KEY)
      const outgoing=JSON.parse(init.body)
      assert.deepEqual(outgoing.to,['resident@example.invalid'])
      assert.equal(outgoing.from,process.env.PAANI_EMAIL_FROM)
      assert(outgoing.text.includes('https://storage.invalid/temporary'))
      assert(!outgoing.text.includes(recipient))
      return new Response('{}',{status:++sent===1?503:200})
    }
    try{
      ticket.status='verified'
      verified=false
      await jobs.notify(id)
      assert.equal(sent,0)
      verified=true
      await assert.rejects(jobs.notify(id), /503/)
      await jobs.notify(id)
      await jobs.notify(id)
      assert.equal(sent,2)
      assert(payload.emailDelivered)
      assert(!JSON.stringify(payload).includes('storage.invalid'))
      console.log('PASS mocked direct mail, scope, transient errors and idempotent retry')
    }finally{global.fetch=originalFetch}
  } finally {
    server.close()
  }
}
run().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
