// Explicit pilot test. Only creates synthetic staff/resident accounts and one ticket.
// Authenticate the configured owner through the deployed website. Never log tokens, PII or API bodies.
const {readFileSync}=require('node:fs')
const {randomUUID,randomBytes}=require('node:crypto')
const {createInterface}=require('node:readline/promises')
const {Writable}=require('node:stream')
const {createClient}=require('@supabase/supabase-js')
const {PrismaClient}=require('@prisma/client')
const sharp=require('sharp')
const assert=require('node:assert/strict')
const db=new PrismaClient(),env=process.env
const supa=createClient(env.SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}})
const site='https://paani-alert-karachi.vercel.app'
const base='https://paani-alert-api-karachi.vercel.app'
const ticket=randomUUID(),route='/reports/'+ticket,actors=[],wait=ms=>new Promise(r=>setTimeout(r,ms))
let stage='start',cookie='',created=false
async function request(actor,path,body,expected){
 const web=actor==='admin'
 const root=web?site+'/api':base
 const r=await fetch(root+path,{method:body?'POST':'GET',headers:{...(web?{origin:site,cookie}:actor?{Authorization:'Bearer '+actor}:{}),...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(27000),redirect:'error'})
 if(expected){assert.equal(r.status,expected);await r.body?.cancel();return}
 if(!r.ok)throw Error('HTTP '+r.status)
 if(path==='/session')cookie=(r.headers.get('set-cookie')||'').split(';')[0]
 if(r.headers.get('content-type')?.startsWith('image/'))return (await r.arrayBuffer()).byteLength
 return r.json()
}
async function identity(role){
 const email='pa-pilot-'+randomUUID()+'@example.com',password=randomBytes(32).toString('hex')
 const u=await supa.auth.admin.createUser({email,password,email_confirm:true,user_metadata:{pilotTest:ticket}})
 if(u.error||!u.data.user)throw Error('Provisioning failed')
 const id=u.data.user.id
 actors.push(id)
 const login=await request(null,'/auth/v1/token?grant_type=password',{email,password})
 assert.equal(login.user.id,id)
 const refresh=await request(null,'/auth/v1/token?grant_type=refresh_token',{refresh_token:login.refresh_token})
 const token=refresh.access_token
 assert.equal((await request(token,'/me')).role,'citizen')
 if(role==='tech'){
   await request('admin','/members',{id,name:'Pilot QA technician',role:'tech',active:true,worker:false})
   assert.equal((await request(token,'/me')).role,'tech')
 }
 return {id,token}
}
async function run(){
 if(process.argv.includes('--resident-only')){
  stage='hosted authentication'
  const resident=await identity('citizen')
  await request(resident.token,'/owner/overview',undefined,403)
  console.log('PASS hosted app sign-in, refresh and owner restriction')
  stage='hosted report'
  const image=readFileSync('tools/fixtures/pipe-pair.webp')
  const {height}=await sharp(image).metadata()
  const photo=(await sharp(image).extract({left:0,top:0,width:height,height}).webp().toBuffer()).toString('base64')
  const body={id:ticket,lat:24.9241,lng:67.0941,accuracy:9,captured:new Date(Date.now()-90000).toISOString(),photos:[photo]}
  created=true
  for(let attempt=0;attempt<2;attempt++)assert.equal((await request(resident.token,'/reports',body)).id,ticket)
  stage='hosted AI check'
  for(let n=0;n<48;n++){
   const t=await request(resident.token,route)
   if(t.status!=='review'){
    assert.equal(t.evidence.length,1)
    assert.equal(t.fault,'leak')
    assert.equal(t.captured,body.captured)
    assert(await request(resident.token,'/media/'+t.evidence[0].id)>100)
    console.log('PASS hosted duplicate retry, private image and Gemini diagnosis. Estimate',t.minutes)
    return
   }
   await wait(2400)
  }
  throw Error('Vision timeout')
 }
 stage='verified owner'
 const u=await supa.auth.admin.getUserById(env.SUPABASE_ADMIN_ID)
 if(!u.data.user?.email_confirmed_at)throw Error()
 assert(process.stdin.isTTY)
 const rl=createInterface({input:process.stdin,terminal:true,historySize:0,output:new Writable({write(c,e,cb){cb()}})})
 process.stdout.write('Paani Alert app owner password (hidden) > ')
 let password=await rl.question('')
 rl.close()
 console.log()
 stage='owner sign-in'
 await request('admin','/session',{email:u.data.user.email,password})
 password=''
 assert(cookie.startsWith('pa_owner='))
 const initial=await request('admin','/owner/overview')
 assert.equal(initial.owner,env.SUPABASE_ADMIN_ID)
 assert.equal(initial.roster.enabled,0)
 assert.equal(initial.health.configuration.notifications,'inbox_only')
 assert.equal(initial.health.mode,'supabase')
 console.log('PASS real Vercel owner sign-in, private API and Supabase session')
 stage='mobile authentication'
 const resident=await identity('citizen')
 const staff=await identity('tech')
 await request(resident.token,'/owner/overview',undefined,403)
 await request(staff.token,'/owner/overview',undefined,403)
 console.log('PASS synthetic accounts, mobile sign-in, refresh, technician role and access checks')
 stage='capture and retry'
 const image=readFileSync('tools/fixtures/pipe-pair.webp')
 const {height}=await sharp(image).metadata()
 const photo=async left=>(await sharp(image).extract({left,top:0,width:height,height}).webp().toBuffer()).toString('base64')
 const point={lat:24.9241,lng:67.0941,accuracy:8}
 const body={...point,id:ticket,point:'WP-001',captured:new Date(Date.now()-1800000).toISOString(),photos:[await photo(0)]}
 created=true
 assert.equal((await request(resident.token,'/reports',body)).id,ticket)
 assert.equal((await request(resident.token,'/reports',body)).id,ticket)
 const detail=await request('admin',route)
 assert.equal(detail.captured,body.captured)
 assert.equal(detail.lat,point.lat)
 assert.equal(detail.evidence.length,1)
 assert(await request('admin','/media/'+detail.evidence[0].id)>100)
 await request(null,'/media/'+detail.evidence[0].id,undefined,401)
 console.log('PASS duplicate submission, original GPS/time, one ticket and private photo')
 stage='AI triage'
 let job
 for(let n=0;n<18;n++){
  job=await request(resident.token,route)
  if(job.status!=='review')break
  await wait(2200)
 }
 const full=await request('admin',route)
 if(full.status==='review'){
  console.log('Review fallback used. No automatic diagnosis yet.')
  await request('admin',route+'/triage',{fault:'leak',decision:'accept',priority:2,minutes:45,reason:'QA synthetic leak'})
 }else{
  assert.equal(full.status,'ready')
  assert.equal(full.fault,'leak')
  assert(full.history.some(x=>x.detail?.source==='gemini'))
  console.log('PASS live Gemini leak identification')
 }
 stage='assignment and GPS'
 await request('admin',route+'/assign',{tech:staff.id,minutes:45})
 const arrived=await request(staff.token,route+'/location',{...point,enabled:true,captured:new Date().toISOString()})
 assert.equal(arrived.status,'on_site')
 assert(!('gpsLat' in await request(resident.token,route)))
 console.log('PASS assignment, arrival, timer and resident location privacy')
 stage='repair and verification'
 const proof={photos:[await photo(height)],expectedVersion:arrived.version,submissionId:randomUUID()}
 await request(staff.token,route+'/proof',proof)
 await request(staff.token,route+'/proof',proof)
 let before
 for(let i=0;i<15;i++){
   before=await request('admin',route)
   if(before.history.some(x=>x.action==='proof_suggestion'))break
   await wait(2000)
 }
 assert.equal(before.status,'proof_review')
 assert.equal(before.evidence.length,2)
 console.log('Live Gemini comparison',before.history.some(x=>x.action==='proof_suggestion')?'received':'pending')
 await request('admin',route+'/verify',{approved:true,expectedVersion:before.version,reason:'Synthetic comparison verified for QA'})
 const done=await request(resident.token,route)
 assert.equal(done.status,'verified')
 assert(await request(resident.token,'/media/'+done.evidence.find(x=>x.kind==='after').id)>100)
 assert((await request(resident.token,'/alerts')).some(a=>a.kind==='resolved'&&a.ticketId===ticket))
 const view=await request('admin','/owner/overview')
 assert(view.stats.verified>=1)
 assert.equal(view.tickets.filter(t=>t.id===ticket).length,1)
 console.log('PASS proof retry, before/after, manual approval, inbox and dashboard analytics')
 stage='resident reopen'
 assert.equal((await request(resident.token,route+'/reopen',{})).status,'ready')
 const reopened=await request('admin',route)
 assert.equal(reopened.id,ticket)
 assert.equal(reopened.evidence.length,2)
 assert(reopened.history.some(x=>x.action==='reopened'))
 console.log('PASS resident dispute and full history on same case')
}
async function cleanup(){
 if(created){
  const own=await db.ticket.findFirst({where:{id:ticket,owner:actors[0]}})
  if(own){
   const files=await db.evidence.findMany({where:{ticketId:ticket}})
   const paths=files.map(f=>f.path)
   assert(paths.every(path=>path.startsWith(ticket+'-')))
   if(paths.length){
    const del=await supa.storage.from(env.STORAGE_BUCKET||'paani-evidence').remove(paths)
    if(del.error)throw Error()
   }
   await db.$transaction(async tx=>{
    const ids=(await tx.alert.findMany({where:{ticketId:ticket}})).map(a=>a.id)
    await tx.task.deleteMany({where:{OR:[{id:{in:ids}},{kind:'vision',payload:{path:['id'],equals:ticket}}]}})
    await tx.alert.deleteMany({where:{ticketId:ticket}})
    await tx.event.deleteMany({where:{ticketId:ticket}})
    await tx.evidence.deleteMany({where:{ticketId:ticket}})
    await tx.ticket.deleteMany({where:{id:ticket,owner:actors[0]}})
   },{timeout:25000})
  }
 }
 for(const id of actors){
  const check=await supa.auth.admin.getUserById(id)
  assert(check.data.user?.user_metadata?.pilotTest===ticket && id!==env.SUPABASE_ADMIN_ID)
  await db.member.deleteMany({where:{id,role:{not:'admin'}}})
  const removed=await supa.auth.admin.deleteUser(id)
  if(removed.error)throw Error()
 }
 if(cookie)await request('admin','/logout',{}).catch(()=>{})
 if(actors.length)console.log('PASS removed only generated test accounts, ticket and evidence')
}
run().catch(e=>{console.error('CHECK FAILED',stage,/^HTTP \d{3}$/.test(e.message)?e.message:e.name);process.exitCode=1})
.finally(async()=>{try{await cleanup()}catch{console.error('Cleanup needs review',ticket);process.exitCode=1}finally{await db.$disconnect()}})
