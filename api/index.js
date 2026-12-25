const {timingSafeEqual}=require('node:crypto')
process.env.PAANI_FUNCTION='1'
const {hostedApp}=require('../dist/src/main.js')
let current
function auth(req){
 const token=process.env.PAANI_JOBS_SECRET
 if(!token||token.length<32)return false
 const a=Buffer.from('Bearer '+token),b=Buffer.from(req.headers.authorization||'')
 return a.length===b.length&&timingSafeEqual(a,b)
}
module.exports=async function api(req,res){
 res.setHeader('Cache-Control','private, no-store')
 try{
  const path=req.url.split('?')[0]
  if(path==='/internal/tick' && (req.method!=='POST'||!auth(req))){res.statusCode=404;res.end();return}
  current ||= hostedApp().catch(e=>{current=null;throw e})
  const {handler,jobs}=await current
  if(path==='/internal/tick'){
   await jobs.tick()
   await jobs.drain()
   await jobs.tick()
   await jobs.drain()
   res.statusCode=204;res.end();return
  }
  if(path==='/owner/call-pass'){res.statusCode=503;res.end();return}
  return handler(req,res)
 }catch{
  if(!res.headersSent)res.statusCode=503
  res.end()
 }
}
