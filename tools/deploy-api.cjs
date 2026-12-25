// Explicit, allow-listed staging. Never stage local keys, builds, drafts or credentials.
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process')
const {randomBytes}=require('node:crypto'),{parseEnv}=require('node:util')
const stage=path.resolve('.local/paani-alert-api-karachi')
const cli=path.join(process.env.APPDATA,'npm/node_modules/vercel/dist/vc.js')
const keys=path.resolve('.local/jobs-token')
fs.mkdirSync(stage,{recursive:true})
if(!fs.existsSync(keys))fs.writeFileSync(keys,randomBytes(36).toString('hex'),{mode:0o600,flag:'wx'})
const values={...parseEnv(fs.readFileSync('.env','utf8')),...parseEnv(fs.readFileSync('.env.local','utf8'))}
const file=path.resolve('.local/push-keys')
if(!fs.existsSync(file))fs.writeFileSync(file,JSON.stringify(require('web-push').generateVAPIDKeys()),{mode:0o600,flag:'wx'})
const vapid=JSON.parse(fs.readFileSync(file,'utf8'))
const config={PAANI_JOBS_SECRET:fs.readFileSync(keys,'utf8').trim(),DASHBOARD_ORIGIN:'https://paani-alert-karachi.vercel.app',AUTO_VERIFY:'false',PGMQ:'false',PAANI_FUNCTION:'1'}
for(const key of ['DATABASE_URL','SUPABASE_URL','SUPABASE_ADMIN_ID','SUPABASE_SERVICE_ROLE_KEY','STORAGE_BUCKET','GEMINI_API_KEY','GEMINI_MODEL','VISION_ENABLED']){
 if(!values[key])throw Error('Missing '+key)
 config[key]=values[key]
}
const db=new URL(config.DATABASE_URL)
config.VAPID_PUBLIC_KEY=vapid.publicKey
config.VAPID_PRIVATE_KEY=vapid.privateKey
if(values.PAANI_EMAIL_FROM&&values.RESEND_API_KEY){
 config.RESEND_API_KEY=values.RESEND_API_KEY
 config.PAANI_EMAIL_FROM=values.PAANI_EMAIL_FROM
}
db.searchParams.set('connection_limit','3')
db.searchParams.set('pool_timeout','18')
config.DATABASE_URL=db.toString()
for(const name of ['api/index.js','api/voice.js','vercel.json','static/robots.txt','package.json','package-lock.json','tsconfig.json','prisma/schema.prisma','ai/approved.json',...fs.readdirSync('src').filter(f=>f.endsWith('.ts')).map(f=>'src/'+f)]){
 const out=path.join(stage,name)
 fs.mkdirSync(path.dirname(out),{recursive:true})
 fs.copyFileSync(name,out)
}
fs.writeFileSync(path.join(stage,'.vercelignore'),'.env*\nnode_modules\n.git*\n.local\n')
const linked=path.join(stage,'.vercel/project.json')
if(fs.existsSync(linked)&&JSON.parse(fs.readFileSync(linked)).projectName!=='paani-alert-api-karachi')throw Error('Unexpected project')
const args=['deploy','--prod','--yes','--scope','muhammadwaizimran2009','--no-color',...Object.keys(config).flatMap(k=>['--env',k])]
const r=spawnSync(process.execPath,[cli,...args],{cwd:stage,env:{...process.env,...config,VERCEL_TELEMETRY_DISABLED:'1',NO_UPDATE_NOTIFIER:'1'},encoding:'utf8',timeout:290000,windowsHide:true})
let log=(r.stdout||'')+'\n'+(r.stderr||'')
for(const value of Object.values(config))if(value.length>10)log=log.replaceAll(value,'[private]')
fs.writeFileSync('.local/api-log.txt',log)
console.log(log.split('\n').filter(s=>/Error|failed|Aliased|https:\/\/paani-alert-api-karachi\.vercel\.app|error TS/.test(s)).slice(-6).map(s=>s.slice(0,160)).join('\n'))
process.exitCode=r.status??1
