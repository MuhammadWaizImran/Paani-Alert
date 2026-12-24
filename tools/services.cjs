// Optional provider checks. Only contact an explicitly configured service when --live is set.
const {parseEnv}=require('node:util')
const fs=require('node:fs')
const {z}=require('zod')
const {PrismaClient}=require('@prisma/client')
const {createClient}=require('@supabase/supabase-js')
const read=file=>fs.existsSync(file)?parseEnv(fs.readFileSync(file,'utf8')):{}
const env={...read('.env'),...read('.env.local'),...process.env}
const live=process.argv.includes('--live')
const groups={
  Supabase:['DATABASE_URL','SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY','SUPABASE_ADMIN_ID'],
  Gemini:['GEMINI_API_KEY','GEMINI_MODEL'],
  Qwen:['QWEN_URL','QWEN_TOKEN','QWEN_MODEL'],
  n8n:['N8N_WEBHOOK','N8N_SECRET']
}
function configured(name){
  const missing=groups[name].filter(key=>!env[key]?.trim())
  console.log(name,missing.length?'missing '+missing.join(', '):'settings present')
  return !missing.length
}
async function verifyCloud(){
  const origin=new URL(env.SUPABASE_URL)
  if(origin.protocol!=='https:'||origin.username||origin.password||origin.pathname!=='/'||
     !z.string().uuid().safeParse(env.SUPABASE_ADMIN_ID).success)throw Error()
  const db=new PrismaClient({datasourceUrl:env.DATABASE_URL})
  try {
    const supa=createClient(origin.origin,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false},
      global:{fetch:(url,opts)=>fetch(url,{...opts,signal:AbortSignal.timeout(12000),redirect:'error'})}})
    const {data,error}=await supa.auth.admin.getUserById(env.SUPABASE_ADMIN_ID)
    if(error||!data.user?.email_confirmed_at||data.user.id!==env.SUPABASE_ADMIN_ID)throw Error()
    console.log('PASS verified owner in Supabase Auth')
    const bucket=await supa.storage.getBucket(env.STORAGE_BUCKET||'paani-evidence')
    if(bucket.error||bucket.data?.public!==false)throw Error()
    console.log('PASS private evidence bucket')
    const members=await db.member.findMany({where:{role:'admin'},select:{id:true,active:true}})
    if(members.length!==1||!members[0].active||members[0].id!==env.SUPABASE_ADMIN_ID)throw Error()
    const [row]=await db.$queryRawUnsafe(`SELECT count(*)::int AS n FROM pg_class WHERE
      relnamespace = current_schema()::regnamespace AND relrowsecurity AND relname IN
      ('Member','Task','Ticket','Event','Evidence','Device','Alert')`)
    if(row.n!==7)throw Error()
    console.log('PASS sole owner and database row security')
  }finally{await db.$disconnect()}
}
async function verifyGemini(){
  const model=encodeURIComponent(env.GEMINI_MODEL)
  const response=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+model,{
    headers:{'x-goog-api-key':env.GEMINI_API_KEY},redirect:'error',signal:AbortSignal.timeout(10000)})
  if(!response.ok || !(await response.json()).supportedGenerationMethods?.includes('generateContent'))throw Error()
  console.log('PASS Gemini model metadata. No photos submitted.')
}
async function run(){
  for(const name of Object.keys(groups)){
    if(!configured(name)||!live)continue
    try{
      if(name==='Supabase')await verifyCloud()
      if(name==='Gemini')await verifyGemini()
    }catch{
      console.error(name+' validation failed. Check the last completed step and provider settings.')
      process.exitCode=1
    }
  }
  console.log('n8n and Qwen are configuration checks only. No messages or inference requests sent.')
}
run().catch(()=>{console.error('Provider check failed');process.exitCode=1})
