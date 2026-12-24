// Explicit one-time bootstrap for an empty, migrated Supabase project.
const {PrismaClient}=require('@prisma/client')
const {createClient}=require('@supabase/supabase-js')
const {z}=require('zod')
const env=process.env
async function run(){
  if(env.PAANI_LOCAL==='1'||!env.DATABASE_URL||!env.SUPABASE_SERVICE_ROLE_KEY ||
     !env.SUPABASE_URL?.startsWith('https://') || !z.string().uuid().safeParse(env.SUPABASE_ADMIN_ID).success)
    throw Error('Missing cloud configuration')
  const id=env.SUPABASE_ADMIN_ID
  const client=createClient(env.SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}})
  const {data,error}=await client.auth.admin.getUserById(id)
  if(error||data.user?.id!==id||!data.user.email_confirmed_at)throw Error('Unverified owner')
  const db=new PrismaClient()
  try{
    await db.$transaction(async tx=>{
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(402407)`
      const existing=await tx.member.findFirst({where:{role:'admin'}})
      if(existing && existing.id!==id)throw Error('Another owner exists')
      const matching=await tx.$queryRaw`SELECT id FROM auth.users WHERE id=${id}::uuid AND email_confirmed_at IS NOT NULL`
      if(matching.length!==1)throw Error('Auth project mismatch')
      const member=await tx.member.findUnique({where:{id}})
      if(member && (!member.active || member.role==='tech'))throw Error('Member cannot become owner')
      await tx.member.upsert({where:{id},create:{id,role:'admin',name:'Owner'},update:{role:'admin'}})
    })
    console.log('Verified the single configured owner.')
  }finally{await db.$disconnect()}
}
run().catch(()=>{console.error('Could not provision the configured owner. Check project, verified UUID, database rights and existing owner.');process.exitCode=1})
