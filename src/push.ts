import { BadRequestException, ForbiddenException, ServiceUnavailableException } from '@nestjs/common'
import { randomUUID, createHash } from 'node:crypto'
import webpush from 'web-push'
import { z } from 'zod'
import { Store } from './store'

const env=process.env
export const available=()=>!!(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY)
const pairing=(code:string)=>'pair:'+createHash('sha256').update(code).digest('hex')
const subscription=z.object({
  endpoint:z.string().max(1200).refine(value=>{
    try{
      const u=new URL(value)
      if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash||u.search||u.href!==value)return false
      if(u.hostname==='fcm.googleapis.com')return /^\/(fcm\/send|wp)\/[a-zA-Z0-9_:-]+$/.test(u.pathname)
      return ['updates.push.services.mozilla.com','web.push.apple.com'].includes(u.hostname) &&
              /^\/[\w/:.-]+$/.test(u.pathname)
    }catch{return false}
  }),
  keys:z.object({auth:z.string().regex(/^[a-zA-Z0-9_-]{22}$/),p256dh:z.string().regex(/^[a-zA-Z0-9_-]{87}$/)})
})
const digest=(value:string)=>createHash('sha256').update(value).digest('hex')
const prefix=(endpoint:string)=>'wp:'+digest(endpoint)+':'

export async function issuePair(db:Store,owner:string){
  if(!available())throw new ServiceUnavailableException()
  const code=randomUUID()
  await db.device.deleteMany({where:{token:{startsWith:'pair:'},updated:{lt:new Date(Date.now()-180000)}}})
  await db.device.create({data:{owner,token:pairing(code)}})
  return {code,expiresIn:180}
}

export async function pair(db:Store,body:unknown){
  if(!available())throw new ServiceUnavailableException()
  const p=z.object({code:z.uuid(),subscription}).safeParse(body)
  if(!p.success)throw new BadRequestException()
  const token=pairing(p.data.code),sub=p.data.subscription
  await db.$transaction(async tx=>{
    const pending=await tx.device.findUnique({where:{token}})
    if(!pending)throw new ForbiddenException()
    const used=await tx.device.deleteMany({where:{token,updated:{gt:new Date(Date.now()-180000)}}})
    if(!used.count)throw new ForbiddenException()
    const owner=pending.owner
    const m=await tx.member.findUnique({where:{id:owner}})
    if(!m?.active)throw new ForbiddenException()
    const start=prefix(sub.endpoint)
    await tx.device.deleteMany({where:{token:{startsWith:start}}})
    await tx.device.create({data:{owner,token:start+JSON.stringify(sub)}})
  })
  return {enabled:true}
}
export async function unpair(db:Store,body:unknown){
  const p=subscription.safeParse(body)
  if(!p.success)throw new BadRequestException()
  await db.device.deleteMany({where:{token:prefix(p.data.endpoint)+JSON.stringify(p.data)}})
  return {enabled:false}
}
export async function deliverPush(db:Store,owner:string,id:string,kind:string){
  if(!available())return
  const endpoints=await db.device.findMany({where:{owner,token:{startsWith:'wp:'}},orderBy:{updated:'desc'},take:10})
  const title=kind.endsWith('_escalation')?'A job needs your attention':
      kind.endsWith('_warning')?'Your worker needs a reply':
      kind==='assignment'?'New assignment':kind==='resolved'?'Repair verified':'New report update'
  const results=await Promise.allSettled(endpoints.map(async d=>{
    const parsed=subscription.parse(JSON.parse(d.token.slice(68)))
    try{
      await webpush.sendNotification(parsed,JSON.stringify({title,tag:digest(id).slice(0,20)}),{
        TTL:kind.endsWith('_warning')?120:1800,urgency:'high',timeout:8500,
        vapidDetails:{subject:'https://paani-alert-karachi.vercel.app',publicKey:env.VAPID_PUBLIC_KEY!,privateKey:env.VAPID_PRIVATE_KEY!}
      })
    }catch(e){
      if([404,410].includes((e as {statusCode?:number}).statusCode||0)){
        await db.device.deleteMany({where:{owner,token:d.token}})
      }else throw Error('Push delivery failed')
    }
  }))
  if(results.some(r=>r.status==='rejected'))throw Error('One or more browser deliveries failed')
}
