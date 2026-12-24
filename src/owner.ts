import {UnauthorizedException} from '@nestjs/common'
import {readFileSync,unlinkSync} from 'node:fs'
import {createHash,randomBytes,timingSafeEqual} from 'node:crypto'

// Local development only. No endpoint can create a code. The host operator runs the CLI.
const sessions=new Map<string,number>()
const listeners=new Map<string,Set<()=>void>>()
export function onSessionEnd(token:string,close:()=>void){
  const expiry=sessions.get(token)
  if(expiry===undefined)return
  const callbacks=listeners.get(token)??new Set()
  callbacks.add(close)
  listeners.set(token,callbacks)
  const timer=setTimeout(()=>endSession(token),Math.max(0,expiry-Date.now()))
  timer.unref()
  return ()=>{clearTimeout(timer);callbacks.delete(close);if(!callbacks.size)listeners.delete(token)}
}
export function exchangeCode(input:unknown) {
  if (process.env.PAANI_LOCAL !== '1' || typeof input!=='string' || !/^[a-f0-9]{20}$/.test(input))
    throw new UnauthorizedException()
  const path=process.env.TEST_BOOT==='1' ? process.env.MEDIA_DIR+'/test-owner.json' : '.local/owner-code.json'
  try {
    const saved=JSON.parse(readFileSync(path,'utf8'))
    const actual=createHash('sha256').update(input).digest()
    if(!Number.isFinite(saved.expires) || saved.expires<=Date.now() ||
       !timingSafeEqual(actual,Buffer.from(saved.digest,'hex'))) throw Error()
    unlinkSync(path)
  }catch {throw new UnauthorizedException()}
  const token=randomBytes(32).toString('base64url')
  for(const previous of sessions.keys())endSession(previous)
  sessions.set(token,Date.now()+8*60*60*1000)
  return {token}
}
export function ownerSession(token:string) {
  return (sessions.get(token)??0)>Date.now()
}
export function endSession(token:string) {
  sessions.delete(token)
  for(const close of listeners.get(token)??[])close()
  listeners.delete(token)
}
