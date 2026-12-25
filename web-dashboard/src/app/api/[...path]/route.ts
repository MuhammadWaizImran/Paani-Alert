import {NextRequest,NextResponse} from 'next/server'
import {api,cookie,local,isOwner,session,development} from '@/server'
export const dynamic='force-dynamic'
type Context={params:Promise<{path:string[]}>}
const reads=/^(owner\/overview|workers|operations\/(attention|status)|reports(\/[\da-f-]{36}(\/contact)?)?|members|points(\/[\w-]+\/qr)?|media\/[\da-f-]{36}|insights|alerts(\/[\da-f-]{36}\/prompt)?)$/
const writes=/^(owner\/call-pass|push\/link|workers\/[\da-f-]{36}|members|reports\/[\da-f-]{36}\/(triage|verify|assign|reassign|confirm-arrival|extend-deadline)|alerts\/[\da-f-]{36}\/reply)$/
function data(message:string,status:number){return NextResponse.json({message},{status,headers:{'Cache-Control':'private, no-store'}})}
async function handle(req:NextRequest,ctx:Context){
 const path=(await ctx.params).path.join('/')
 const write=req.method==='POST'
 const host=req.headers.get('host')||''
 if((local||development) && !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host))return data('Local access only',403)
 if(write){
  const expected=development?'http://'+host:process.env.PAANI_SITE_ORIGIN||('https://'+process.env.VERCEL_PROJECT_PRODUCTION_URL)
  if(req.headers.get('origin')!==expected)return data('Invalid origin',403)
  if(!req.headers.get('content-type')?.startsWith('application/json'))return data('JSON required',415)
 }
 try{
  const token=await session()
  const body=write?await req.text():undefined
  if(body && body.length>5000)return data('Too large',413)
  if(path==='session'&&write){
    let value=''
    let ttl=8*3600
    const input=JSON.parse(body||'{}')
    if(local){
      const result=await api('owner/exchange','',JSON.stringify({code:input.code}))
      if(result.ok)value=(await result.json()).token
    }else{
      const result=await api('owner/login','',JSON.stringify({email:input.email,password:input.password}))
      if(result.status===429)return data('Too many attempts. Try again in a minute.',429)
      if(result.ok){ const auth=await result.json();value=auth.token;ttl=auth.ttl||3600 }
    }
    if(!await isOwner(value))return data('Access denied. Check your owner credentials.',401)
    const response=data('Signed in',200)
    response.cookies.set(cookie,value,{httpOnly:true,secure:!development,sameSite:'strict',path:'/',maxAge:ttl})
    return response
  }
  if(path==='logout'&&write){
    const response=data('Signed out',200)
    response.cookies.set(cookie,'',{httpOnly:true,sameSite:'strict',secure:!development,path:'/',maxAge:0})
    if(token)await api('owner/logout',token,'{}').catch(()=>undefined)
    return response
  }
  if(!(write?writes:reads).test(path))return data('Unknown route',404)
  if(!token|| (path!=='owner/overview' && !await isOwner(token)))return data('Sign in again',401)
  const result=await api(path,token,body)
  return new Response(result.body,{status:result.status,headers:{'Content-Type':result.headers.get('content-type')||'application/json','Cache-Control':'private, no-store'}})
 }catch{return data('The operations service is unavailable. Try again shortly.',503)}
}
export {handle as GET,handle as POST}
