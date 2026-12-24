// Read-only checks against the local API. Never print credentials or ticket data.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const port = Number(process.argv[2] ?? 3100)
assert(Number.isInteger(port) && port > 0 && port <= 65535, 'Invalid local port')
const base = 'http://127.0.0.1:' + port
async function check() {
  const {tokens} = JSON.parse(fs.readFileSync('.local/local.json','utf8'))
  async function read(route,role,status=200){
    const response=await fetch(base+route,{
      redirect:'error',
      signal:AbortSignal.timeout(15000),
      headers:role?{Authorization:'Bearer '+tokens[role]}:{}
    })
    assert.equal(response.status,status,route+' HTTP '+response.status)
    return response.json()
  }
  const health=await read('/health')
  assert.equal(health.service,'paani-alert')
  assert.equal(health.mode,'local')
  for(const role of ['citizen','admin','tech']){
    assert.equal((await read('/me',role)).role,role)
  }
  const points=await read('/points','citizen')
  assert(points.length && points.every(p=>p.code===p.id))
  const members=await read('/members','admin')
  assert(members.every(m=>typeof m.available==='boolean'))
  const stats=await read('/insights','admin')
  assert.equal(stats.sampleCount,stats.verified)
  assert(stats.byFault.every(row=>row.sampleCount<=row.count))
  const privateFields=['lastLocation','locationState','gpsLat','gpsLng','tech','escalated']
  assert((await read('/reports','citizen')).every(t=>privateFields.every(k=>!(k in t))))
  await read('/operations/attention','citizen',403)
  const queue=await read('/operations/attention','admin')
  assert.equal(queue.items.length,queue.total)
  const status=await read('/operations/status','admin')
  assert.equal(status.mode,'local')
  console.log('PASS local API, database, three roles, availability, sample counts, location privacy and attention queue')
  console.log('Configuration only',status.configuration)
  console.log('Background jobs',status.jobs)
}
check().catch(e=>{
  console.error('Local check failed',e.message)
  process.exitCode=1
})
