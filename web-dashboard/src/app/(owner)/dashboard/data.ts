import type {Alert, Detail, Insights, Member, Ticket} from '@/lib/owner-client'
export type Job=Ticket & {version:number;round:number;locationState:string;escalated:boolean}
export type Site={id:string;name:string;lat:number;lng:number}
export type Person=Member & {available:boolean}
export type Data={
 tickets:Job[]; members:Person[];stats:Insights;alerts:Alert[];points:Site[];owner:string;
 focus:{total:number;escalated:number;items:{ticketId:string;reasons:string[];lastReply?:{text:string}}[]};
 roster:{workers:{techId:string;name:string;state:string;ticketId:string|null}[];waiting:number;enabled:number}
 health:{mode:string;jobs:{pending:number;failed:number;paused:boolean};configuration:Record<string,boolean|string>}
}
export type RecordDetail=Detail&Job
export const statuses:Record<string,string>={review:'Needs review',ready:'Unassigned',assigned:'En route',on_site:'On site',proof_review:'Verify repair',verified:'Verified',retake:'Retake needed',rejected:'Declined'}
export const faults:Record<string,string>={leak:'Water leak',drainage:'Blocked drain',no_flow:'No water',low_flow:'Low flow',broken_fixture:'Broken fixture',other:'Other issue',unknown:'Unclassified'}
export const title=(s:string)=>s.replaceAll('_',' ').replace(/^./,x=>x.toUpperCase())
export const short=(s:string)=>'#'+s.slice(0,6).toUpperCase()
export const date=(s?:string|null)=>s?new Date(s).toLocaleString('en-GB',{timeZone:'Asia/Karachi',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'—'
export const duration=(m:number|null)=>m===null?'—':m<60?m+'m':Math.floor(m/60)+'h '+m%60+'m'
export const age=(s:string)=>{const mins=Math.max(0,Math.floor((Date.now()-Date.parse(s))/60000));return mins<1?'Just now':mins<60?mins+'m ago':mins<1440?Math.floor(mins/60)+'h ago':Math.floor(mins/1440)+'d ago'}
export const place=(d:Data,t:Job)=>d.points.find(x=>x.id===t.point)?.name||'Street incident'
export const tech=(d:Data,t:Job)=>d.members.find(m=>m.id===t.tech)
export const badge=(t:Job)=>t.escalated?'escalated':t.status
export async function api<T>(route:string,body?:unknown):Promise<T>{
 const response=await fetch('/api/'+route,{cache:'no-store',...(body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})})
 if(response.status===401||response.status===403&&route==='owner/overview'){location.replace('/login');throw Error('Sign in again')}
 const data=await response.json()
 if(!response.ok)throw Error(data.message||'Request failed')
 return data
}
export type Change=(route:string,body:object,message:string)=>Promise<boolean>
