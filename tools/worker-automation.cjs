// Runs an isolated, loopback-only n8n instance. No real contact info, reports or audio enter this flow.
const fs=require('node:fs'),path=require('node:path'),{spawnSync,spawn}=require('node:child_process')
const {randomBytes,randomUUID,createHash}=require('node:crypto')
const cli=path.resolve('.local/automation-v2/node_modules/n8n/bin/n8n')
const dir=path.resolve('.local/worker-automation')
const source=fs.readFileSync('automation/worker-calls.json','utf8')
const hash=createHash('sha256').update(source).digest('hex')
const key=path.join(dir,'header')
fs.mkdirSync(dir,{recursive:true})
if(!fs.existsSync(key))fs.writeFileSync(key,randomBytes(32).toString('hex'),{flag:'wx',mode:0o600})
const secret=fs.readFileSync(key,'utf8').trim()
const port=5687
const id='PaaniWorkerRings'
const args=['--max-old-space-size=390',cli]
const env={
 ...Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(path|systemroot|comspec|appdata|temp|tmp|userprofile|localappdata|windir|pathext|programdata)$/i.test(k))),
 N8N_PORT:String(port),N8N_USER_FOLDER:dir,N8N_HOST:'127.0.0.1',N8N_LISTEN_ADDRESS:'127.0.0.1',
 N8N_DIAGNOSTICS_ENABLED:'false',N8N_VERSION_NOTIFICATIONS_ENABLED:'false',N8N_TEMPLATES_ENABLED:'false',
 N8N_COMMUNITY_PACKAGES_ENABLED:'false',N8N_PERSONALIZATION_ENABLED:'false',N8N_LOG_LEVEL:'warn',N8N_PUBLIC_API_DISABLED:'true',
 N8N_DISABLE_UI:'true',N8N_RUNNERS_BROKER_PORT:'5688',N8N_RUNNERS_BROKER_LISTEN_ADDRESS:'127.0.0.1',
 EXECUTIONS_DATA_SAVE_ON_ERROR:'none',EXECUTIONS_DATA_SAVE_ON_SUCCESS:'none',DB_TYPE:'sqlite'
}
function invoke(...a){
 const r=spawnSync(process.execPath,[...args,...a],{cwd:dir,env,timeout:165000,encoding:'utf8',windowsHide:true})
 if(r.status!==0){
  fs.writeFileSync(path.join(dir,'setup.log'),(r.stdout+r.stderr).replaceAll(secret,'[secret]'))
  throw Error('n8n '+a[0]+' failed')
 }
 console.log('PASS',a[0])
}
const authId='PaaniWorkerAuth'
const headerName='Paani private relay'
const tokenFile=path.join(dir,'auth.json'),file=path.join(dir,'rings.json'),stamp=path.join(dir,'published')
const url='http://127.0.0.1:'+port+'/webhook/PaaniWorkerRings/worker%2520event/paani-local-rings'
async function test(){
 for(const [kind,role] of [['gps_warning','tech'],['deadline_warning','tech'],['gps_escalation','admin'],['deadline_escalation','admin']]){
   const id=randomUUID()
   const r=await fetch(url,{method:'POST',headers:{authorization:'Bearer '+secret,'Content-Type':'application/json'},body:JSON.stringify({id,role,kind}),signal:AbortSignal.timeout(20000)})
   if(!r.ok)throw Error('n8n status '+r.status)
   const out=await r.json()
   if(out.alertId!==id || out.type!=='prompt'||out.role!==role)throw Error('unexpected routing')
   console.log('PASS',kind,role)
 }
 const denied=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})
 if(denied.ok)throw Error('missing webhook authentication')
 console.log('PASS anonymous refusal')
}
async function run(){
 if(process.argv.includes('--probe'))return test()
 if(!fs.existsSync(stamp)||fs.readFileSync(stamp,'utf8')!==hash){
  const wf={...JSON.parse(source),id,versionId:randomUUID()}
  wf.nodes[0].credentials={httpHeaderAuth:{id:authId,name:headerName}}
  try {
   fs.writeFileSync(tokenFile,JSON.stringify([{id:authId,name:headerName,type:'httpHeaderAuth',data:{name:'Authorization',value:'Bearer '+secret}}]),{mode:0o600})
   invoke('import:credentials','--input='+tokenFile)
  }finally{fs.rmSync(tokenFile,{force:true})}
  fs.writeFileSync(file,JSON.stringify(wf))
  invoke('import:workflow','--input='+file)
  invoke('publish:workflow','--id='+id)
  fs.writeFileSync(stamp,hash)
 }
 if(process.argv.includes('--setup'))return
 const log=fs.openSync(path.join(dir,'runtime.log'),'a')
 const child=spawn(process.execPath,[...args,'start'],{cwd:dir,env,windowsHide:true,stdio:['ignore',log,log]})
 process.on('SIGINT',()=>child.kill())
 process.on('SIGTERM',()=>child.kill())
 child.once('exit',code=>{process.exitCode=code??1})
 console.log('Starting private n8n call workflow on loopback')
}
run().catch(e=>{console.error(e.message);process.exitCode=1})
