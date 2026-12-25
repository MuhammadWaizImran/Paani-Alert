// Secondary, time-limited staff relay for a small pilot. No packet storage.
const http=require('node:http')
require('reflect-metadata')
const {Store}=require('../dist/src/store')
const {calls,callPass}=require('../dist/src/calls')
const {Jobs}=require('../dist/src/tasks')
const {Flow}=require('../dist/src/flow')
const db=new Store()
const server=http.createServer(async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store')
  const path=req.url.split('?')[0]
  if(req.method==='GET'&&path==='/calls'){res.statusCode=204;res.end();return}
  if(req.method!=='POST'||path!=='/owner/call-pass'){res.statusCode=404;res.end();return}
  try{
    const auth=req.headers.authorization||''
    if(!auth.startsWith('Bearer ')||auth.length>6100)throw Error()
    const token=auth.slice(7)
    const user=await db.auth(token)
    if(user.role!=='admin')throw Error()
    res.setHeader('Content-Type','application/json')
    res.end(JSON.stringify(callPass(token)))
  }catch{res.statusCode=401;res.end()}
})
const voice=calls(server,db,process.env.DASHBOARD_ORIGIN)
const jobs=new Jobs(db,new Flow(db))
jobs.listeners=voice.listeners
jobs.ring=voice.prompt
const timer=setInterval(()=>void jobs.relay(true).catch(()=>{}),10000)
timer.unref()
server.once('close',()=>clearInterval(timer))
module.exports=server
