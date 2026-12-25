// A disposable technician session exercises authentication on the deployed WebSocket relay.
const {randomUUID,randomBytes}=require('node:crypto')
const {createClient}=require('@supabase/supabase-js')
const {PrismaClient}=require('@prisma/client')
const {WebSocket}=require('ws')
const assert=require('node:assert/strict')
const db=new PrismaClient()
const admin=createClient(process.env.SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}}).auth.admin
const base='https://paani-alert-api-karachi.vercel.app'
const tag=randomUUID(),email='voice-'+tag+'@example.com',password=randomBytes(28).toString('hex')
let id
async function run(){
 const response=await fetch(base+'/calls')
 console.log('Relay check',response.status)
 assert.equal(response.status,204)
 const result=await admin.createUser({email,password,email_confirm:true,user_metadata:{pilotTest:tag}})
 assert(!result.error)
 id=result.data.user.id
 await db.member.create({data:{id,name:'Voice QA',role:'tech',worker:false}})
 const auth=await fetch(base+'/auth/v1/token?grant_type=password',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password})})
 assert(auth.ok)
 const token=(await auth.json()).access_token
 for(const valid of [false,true]){
  const ws=new WebSocket(base.replace('https://','wss://')+'/calls',{handshakeTimeout:14000})
  try{
    await new Promise((resolve,reject)=>{
      const t=setTimeout(()=>reject(Error('WS timed out')),16000)
      ws.once('error',reject)
      ws.once('open',()=>ws.send(JSON.stringify({type:'auth',token:valid?token:'not-a-token'})))
      ws.once('message',m=>{clearTimeout(t);if(valid&&JSON.parse(m.toString()).type==='ready')resolve();else reject(Error('Unexpected event'))})
      ws.once('close',code=>{clearTimeout(t); if(!valid&&code===1008)resolve();else reject(Error('Unexpected close '+code))})
    })
    console.log(valid?'PASS hosted staff socket':'PASS invalid token denied')
  }finally{ws.terminate()}
 }
}
run().catch(e=>{console.error('Voice check failed',String(e.message).slice(0,85));process.exitCode=1}).finally(async()=>{
 try{if(id){
 const check=await admin.getUserById(id)
 assert(id!==process.env.SUPABASE_ADMIN_ID&&check.data.user.user_metadata.pilotTest===tag)
 await db.member.deleteMany({where:{id,role:'tech'}})
 assert(!(await admin.deleteUser(id)).error)
 console.log('PASS test staff cleanup')
 }}finally{await db.$disconnect()}
})
