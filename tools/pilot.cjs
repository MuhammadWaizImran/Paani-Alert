// Restart the hackathon pilot on the original Windows host. Run from the project root.
const path=require('node:path'),fs=require('node:fs')
const {spawn}=require('node:child_process')
const {parseEnv}=require('node:util')
const {createHash}=require('node:crypto')
const site='https://paani-alert-karachi.vercel.app'
const hosted='https://paani-alert-api-karachi.vercel.app'
const source=path.resolve('.local/paani-alert-karachi')
const binary=path.resolve('.local/cloudflared.exe')
const cli=path.join(process.env.APPDATA,'npm/node_modules/vercel/dist/vc.js')
const admin=parseEnv(fs.readFileSync('.env','utf8')).SUPABASE_ADMIN_ID
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))
const current=path.resolve('.local/pilot-origin.txt')
const children=[]
function child(file,args,settings={}){
 const proc=spawn(file,args,{windowsHide:true,stdio:'ignore',...settings})
 children.push(proc)
 return proc
}
async function healthy(base){
 try{
  const r=await fetch(base+'/health',{signal:AbortSignal.timeout(6500),redirect:'error'})
  const h=await r.json()
  return h.mode==='supabase'&&h.service==='paani-alert'&&
   (await fetch(base+'/owner/overview',{signal:AbortSignal.timeout(6000),redirect:'error'})).status===401
 }catch{return false}
}
function preflight(){
 if(!fs.existsSync(cli)||!admin||JSON.parse(fs.readFileSync(path.join(source,'.vercel/project.json'),'utf8')).projectName!=='paani-alert-karachi')throw Error('Check linked pilot release and Vercel CLI')
 if(createHash('sha256').update(fs.readFileSync(binary)).digest('hex')!=='6957105acaf646bd45a85f651057bde93738a7124dc41d6324f8abfe530a7264')throw Error('Check Cloudflare release')
 if(!fs.readFileSync(path.join(source,'.vercelignore'),'utf8').includes('.env*'))throw Error('Release ignore rules missing')
}
function stop(){for(const proc of children)if(proc.exitCode===null)proc.kill()}
process.on('SIGINT',()=>{stop();process.exit(0)})
process.on('SIGTERM',()=>{stop();process.exit(0)})
async function run(){
 preflight()
 const original=fs.existsSync(current)?fs.readFileSync(current,'utf8').trim():''
 const running=/^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/.test(original)&&await healthy(original)
 const automationOnline=async()=>fetch('http://127.0.0.1:5687/healthz',{signal:AbortSignal.timeout(3000)}).then(r=>r.ok).catch(()=>false)
 if(process.argv.includes('--check')){
  if(!await healthy(hosted))throw Error('Check hosted API deployment and Supabase')
  if(!running||!await automationOnline())throw Error('Hosted API online. Run npm.cmd run pilot:restore for the local n8n voice relay')
  const discovery=await fetch(site+'/mobile-origin',{redirect:'error',signal:AbortSignal.timeout(15000)})
  if(!discovery.ok||![original,hosted].includes((await discovery.text()).trim()))throw Error('Mobile voice discovery failed')
  const [apk,guard]=await Promise.all([
   fetch(site+'/Paani-Alert.apk',{method:'HEAD',signal:AbortSignal.timeout(15000)}),
   fetch(site+'/api/owner/overview',{redirect:'manual',signal:AbortSignal.timeout(15000)})])
  if(!apk.ok||!apk.headers.get('content-type')?.startsWith('application/vnd.android.package-archive')||guard.status!==401)throw Error('Check deployed APK and dashboard guard')
  console.log('PASS APK, mobile discovery, verified tunnel binary, public API and restricted dashboard')
  return
 }
 if(!await automationOnline()){
  const automation=child(process.execPath,['tools/worker-automation.cjs'])
  for(let i=0;i<100;i++){
   if(automation.exitCode!==null||await automationOnline())break
   await delay(1000)
  }
  if(!await automationOnline())console.warn('n8n is unavailable. Direct reminders remain active.')
 }
 if(running){console.log('Pilot already online.');return}
 if(!await healthy('http://127.0.0.1:3110')){
  const api=child(process.execPath,['--env-file=.env','--env-file-if-exists=.env.local','tools/start-cloud.cjs'],{env:{...process.env,DASHBOARD_ORIGIN:site}})
  for(let i=0;i<40;i++){
   if(api.exitCode!==null)throw Error('Cloud API did not start')
   if(await healthy('http://127.0.0.1:3110'))break
   await delay(1000)
  }
 }
 if(!await healthy('http://127.0.0.1:3110'))throw Error('Port 3110 must be the Supabase backend')
 const cf=child(binary,['tunnel','--no-autoupdate','--protocol','http2','--url','http://127.0.0.1:3110'],{stdio:['ignore','pipe','pipe']})
 let origin='',log=''
 const read=d=>{log=(log+d).slice(-12000);origin=origin||log.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/)?.[0]}
 cf.stdout.on('data',read);cf.stderr.on('data',read)
 for(let n=0;n<45;n++){if(origin&&await healthy(origin))break;await delay(1500)}
 if(!origin||!await healthy(origin))throw Error('No working tunnel')
 console.log('Publishing the last tested website with the new API address.')
 const deploy=child(process.execPath,[cli,'deploy','--prod','--yes','--scope','muhammadwaizimran2009','--no-color','--env','PAANI_API_URL','--env','PAANI_HTTP_URL','--env','SUPABASE_ADMIN_ID','--env','PAANI_DASHBOARD_CLOUD'],{cwd:source,env:{...process.env,VERCEL_TELEMETRY_DISABLED:'1',PAANI_DASHBOARD_CLOUD:'1',SUPABASE_ADMIN_ID:admin,PAANI_HTTP_URL:hosted,PAANI_API_URL:origin}})
 const code=await new Promise(resolve=>deploy.once('exit',resolve))
 if(code!==0)throw Error('Check Vercel sign-in and build status')
 fs.writeFileSync(current,origin)
 console.log('Ready',site,'API',origin,'Keep this terminal running. Reopen the connected app to refresh its backend address.')
}
run().catch(e=>{stop();console.error(e.message);process.exitCode=1})
