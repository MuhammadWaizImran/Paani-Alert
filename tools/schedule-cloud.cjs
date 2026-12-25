// Explicit install on the configured Supabase project. Keep a dedicated secret in Vault.
// Never return the token from SQL or embed credentials in the cron command.
const {PrismaClient}=require('@prisma/client'),fs=require('node:fs')
const db=new PrismaClient()
const job='paani-alert-due-work'
const host='https://paani-alert-api-karachi.vercel.app'
async function run(){
 const token=fs.readFileSync('.local/jobs-token','utf8').trim()
 if(!/^[0-9a-f]{72}$/.test(token)||process.env.PAANI_LOCAL==='1')throw Error('Check pilot settings')
 const auth=await fetch(host+'/internal/tick',{method:'POST',headers:{Authorization:'Bearer '+token},redirect:'error'})
 if(auth.status!==204)throw Error('Check worker authentication')
 if(process.argv.includes('--install')){
   await db.$executeRawUnsafe('CREATE EXTENSION IF NOT EXISTS pg_cron')
   await db.$executeRawUnsafe('CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions')
   await db.$transaction(async tx=>{
    const exists=await tx.$queryRaw`select id::text from vault.secrets where name='paani_tasks_v1'`
    if(!exists.length)await tx.$queryRaw`select vault.create_secret(${token},'paani_tasks_v1','Paani Alert task trigger only')::text as id`
    const valid=await tx.$queryRaw`select decrypted_secret=${token} as ok from vault.decrypted_secrets where name='paani_tasks_v1'`
    if(!valid[0]?.ok)throw Error('Existing trigger secret differs')
    const sql=`select net.http_post(
      url := '${host}/internal/tick',
      body := '{}'::jsonb,
      headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||
        (select decrypted_secret from vault.decrypted_secrets where name='paani_tasks_v1')),
      timeout_milliseconds := 110000
    ) where exists (select 1 from public."Task" where done is null and due<=now())
      or exists (select 1 from public."Ticket" where status in ('assigned','on_site')
        and (( "gpsOff" and "gpsCheck"<=now()) or deadline<=now()))
      or (exists(select 1 from public."Ticket" where status='ready') and exists(
        select 1 from public."Member" m where m.role='tech' and m.active and m.worker
        and not exists(select 1 from public."Ticket" t where t.tech=m.id and t.status in ('assigned','on_site','proof_review'))
      ));`
    await tx.$queryRaw`select cron.schedule(${job},'* * * * *',${sql})::text as id`
   },{timeout:30000})
 }
 if(process.argv.includes('--probe')){
   const rows=await db.$queryRaw`select net.http_post(url:=${host+'/internal/tick'},body:='{}'::jsonb,
    headers:=jsonb_build_object('Authorization','Bearer '||(select decrypted_secret from vault.decrypted_secrets where name='paani_tasks_v1')),
    timeout_milliseconds:=30000)::text as id`
   for(let i=0;i<16;i++){
    await new Promise(r=>setTimeout(r,1500))
    const res=await db.$queryRaw`select status_code from net._http_response where id=${BigInt(rows[0].id)}`
    if(res.length){console.log('Scheduled task endpoint status',res[0].status_code);if(res[0].status_code!==204)throw Error('Worker probe');break}
    if(i===15)throw Error('Probe timed out')
   }
 }
 const status=await db.$queryRaw`select jobname,active,schedule,(select status from cron.job_run_details where jobid=j.jobid order by start_time desc limit 1) as latest from cron.job j where jobname=${job}`
 console.log(status)
 if(!status[0]?.active||status[0].latest==='failed')throw Error('Check scheduler')
}
run().catch(e=>{console.error(e.code||'Job setup failed',e.meta?.code||'',e.meta?.message?.split('\n')[0]?.slice(0,110)||'');process.exitCode=1}).finally(()=>db.$disconnect())
