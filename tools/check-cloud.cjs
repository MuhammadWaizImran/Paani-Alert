// Read-only test of the compiled cloud API. No user password, messages or sample tickets.
const assert = require('node:assert/strict')
Object.assign(process.env, {
  PAANI_LOCAL: '0', TEST_BOOT: '1', PAUSE_JOBS: '1', HOST: '127.0.0.1'
})
let stage = 'API boot'
async function run() {
  const { boot } = require('../dist/src/main.js')
  const { app, db } = await boot(0)
  try {
    const base = 'http://127.0.0.1:' + app.getHttpServer().address().port
    stage = 'Supabase mode'
    const response = await fetch(base + '/health')
    assert.equal((await response.json()).mode, 'supabase')
    for (const route of ['/reports', '/members', '/operations/attention', '/workers']) {
      stage = 'anonymous access to ' + route
      assert.equal((await fetch(base + route)).status, 401)
    }
    stage = 'local admin code disabled'
    assert.equal((await fetch(base + '/owner/exchange', {method:'POST'})).status, 404)
    console.log('PASS private routes require login. Local owner exchange unavailable.')
    stage = 'owner identity'
    const owners = await db.member.findMany({ where: {role:'admin'}, select:{id:true,active:true} })
    assert.equal(owners.length,1)
    assert.equal(owners[0].active,true)
    assert.equal(owners[0].id,process.env.SUPABASE_ADMIN_ID)
    const {data,error} = await db.cloud.auth.admin.getUserById(owners[0].id)
    assert.ok(!error && data.user?.id === owners[0].id && data.user.email_confirmed_at)
    console.log('PASS single active owner matches verified Auth account.')
    stage = 'table privileges'
    const rows = await db.$queryRawUnsafe(`
      SELECT relname, relrowsecurity,
        has_table_privilege('anon', oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') OR
        has_table_privilege('authenticated', oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') AS exposed
      FROM pg_class WHERE relnamespace = 'public'::regnamespace
      AND relname IN ('Member','Ticket','Evidence','Event','Alert','Task','Device','_prisma_migrations')`)
    assert.equal(rows.length,8)
    for (const item of rows) {
      stage = 'client privileges on ' + item.relname
      if (item.relname !== '_prisma_migrations') assert.ok(item.relrowsecurity)
      assert.equal(item.exposed, false)
    }
    console.log('PASS app tables use row security. No direct client table access.')
    stage = 'evidence storage'
    const bucket = await db.cloud.storage.getBucket(process.env.STORAGE_BUCKET || 'paani-evidence')
    assert.equal(bucket.data?.public, false)
    console.log('PASS evidence bucket private.')
  } finally {
    await app.close()
  }
}
run().catch(() => {
  console.error('Cloud check failed at ' + stage + '.')
  process.exitCode = 1
})
