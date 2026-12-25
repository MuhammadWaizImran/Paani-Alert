// No outbound push or email. Use an ephemeral subscription with an isolated test account.
const assert=require('node:assert/strict')
const {randomBytes,randomUUID}=require('node:crypto')
const {PrismaClient}=require('@prisma/client')
const {createClient}=require('@supabase/supabase-js')
const db=new PrismaClient(),admin=createClient(process.env.SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}}).auth.admin
const base='https://paani-alert-api-karachi.vercel.app'
const marker=randomUUID(),email='pa-'+marker+'@example.com',password=randomBytes(30).toString('hex')
let uid
async function req(path,body,status=201,token){
 const response=await fetch(base+path,{method:body?'POST':'GET',headers:{Origin:'https://paani-alert-karachi.vercel.app','Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined,redirect:'error',signal:AbortSignal.timeout(20000)})
 assert.equal(response.status,status,path+' returned '+response.status)
 assert.equal(response.headers.get('access-control-allow-origin'),'https://paani-alert-karachi.vercel.app')
 return response.json()
}
async function run(){
 const {key}=await req('/push/key',null,200)
 assert.equal(key.length,87)
 await req('/push/link',{},401)
 const u=await admin.createUser({email,password,email_confirm:true,user_metadata:{pilotTest:marker}})
 assert(!u.error)
 uid=u.data.user.id
 const {access_token}=await req('/auth/v1/token?grant_type=password',{email,password})
 const {code}=await req('/push/link',{},201,access_token)
 const subscription={endpoint:'https://fcm.googleapis.com/fcm/send/'+marker,keys:{auth:randomBytes(16).toString('base64url'),p256dh:key}}
 await req('/push/subscribe',{code,subscription:{...subscription,endpoint:'https://example.org/unapproved'}},400)
 await req('/push/subscribe',{code,subscription})
 await req('/push/subscribe',{code,subscription},403)
 assert.equal(await db.device.count({where:{owner:uid}}),1)
 await req('/push/unsubscribe',subscription)
 assert.equal(await db.device.count({where:{owner:uid}}),0)
 console.log('PASS one-time web push pairing, replay denial, destination checks, unsubscribe and allowed origin')
}
run().catch(e=>{console.error('Push setup test failed',e.name,e.message.split('\n')[0].slice(0,85));process.exitCode=1}).finally(async()=>{
 try{if(uid){
 const result=await admin.getUserById(uid)
 assert(result.data.user.user_metadata.pilotTest===marker&&uid!==process.env.SUPABASE_ADMIN_ID)
 await db.device.deleteMany({where:{owner:uid}})
 await db.member.deleteMany({where:{id:uid,role:'citizen'}})
 assert(!(await admin.deleteUser(uid)).error)
 console.log('PASS removed temporary user and subscriptions')
 }}finally{await db.$disconnect()}
})
