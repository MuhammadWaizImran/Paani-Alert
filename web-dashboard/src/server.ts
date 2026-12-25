import {cookies} from 'next/headers'
export const cookie='pa_owner'
export const voice=process.env.PAANI_API_URL||'http://127.0.0.1:3100'
export const base=process.env.PAANI_HTTP_URL||voice
export async function voiceOrigin(){
 if(voice===base)return voice
 try{
  const r=await fetch(voice+'/health',{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(3500)})
  if(r.ok&&(await r.json()).service==='paani-alert')return voice
 }catch{}
 return base
}
export const local=process.env.PAANI_DASHBOARD_CLOUD!=='1'
export const development=['localhost','127.0.0.1'].includes(new URL(base).hostname)
export async function api(path:string,token='',body?:string) {
 const url=new URL(path==='owner/call-pass'?await voiceOrigin():base)
 if(url.protocol!=='https:'&&!['localhost','127.0.0.1'].includes(url.hostname))throw Error('Unsafe API origin')
 const result=await fetch(url.origin+'/'+path,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000),
  method:body===undefined?'GET':'POST',body,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})}})
 if(path==='owner/call-pass'&&result.ok)return Response.json({...(await result.json()),origin:url.origin})
 return result
}
export async function isOwner(token:string){
 if(!token)return false
 const r=await api('me',token)
 if(!r.ok)return false
 const user=await r.json()
 return user.role==='admin' && (local?user.id==='00000000-0000-4000-8000-000000000002':user.id===process.env.SUPABASE_ADMIN_ID)
}
export async function session(){return (await cookies()).get(cookie)?.value||''}
