// Start the built Next.js dashboard on the same PC. Never pass server credentials to Next.
const fs=require('node:fs'),path=require('node:path')
const {parseEnv}=require('node:util')
const {spawn}=require('node:child_process')
function launch(port,origin,cloud){
 const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>/^(path|systemroot|comspec|appdata|temp|tmp|userprofile|localappdata|windir|pathext|programdata|homedrive|homepath)$/i.test(key)))
 Object.assign(env,{NODE_ENV:'production',NEXT_TELEMETRY_DISABLED:'1',PAANI_API_URL:origin})
 if(cloud){
   const id=parseEnv(fs.readFileSync('.env','utf8')).SUPABASE_ADMIN_ID
   if(!id)throw Error('Configure the Supabase owner first')
   env.SUPABASE_ADMIN_ID=id
   env.PAANI_DASHBOARD_CLOUD='1'
 }
 const cwd=path.resolve(process.env.PAANI_WEB_DIR||'web-dashboard')
 const dir=process.env.PAANI_BUILD_DIR||'.next'
 env.PAANI_BUILD_DIR=dir
 if(!fs.existsSync(path.join(cwd,dir,'BUILD_ID')))throw Error('Build the integrated website first')
 return spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',String(port)],{env,cwd,windowsHide:true,stdio:'inherit'})
}
module.exports={launch}
if(require.main===module){
 const local=process.argv.includes('--local')
 const app=launch(3010,'http://127.0.0.1:'+(local?'3100':'3110'),!local)
 app.once('exit',code=>{process.exitCode=code??1})
}
