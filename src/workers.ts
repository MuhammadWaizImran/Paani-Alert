import {ConflictException,NotFoundException} from '@nestjs/common'
import {active} from './contracts'
import {Store} from './store'
import {reasons} from './operations'

export async function workerRoster(db:Store){
  return db.$transaction(async tx=>{
    const staff=await tx.member.findMany({where:{role:'tech',active:true},select:{id:true,name:true,worker:true},orderBy:{id:'asc'}})
    const tasks=await tx.ticket.findMany({where:{status:{in:active}}})
    const waiting=await tx.ticket.count({where:{status:'ready'}})
    const byTech=new Map(tasks.map(t=>[t.tech,t]))
    const workers=staff.filter(m=>m.worker).map(m=>{
      const t=byTech.get(m.id)
      const state=!t?'idle':reasons(t).some(r=>r.endsWith('_escalated'))?'escalated':
        t.status==='assigned'?'travelling':t.status==='on_site'?'repairing':'awaiting_review'
      return {techId:m.id,name:m.name,state,ticketId:t?.id??null,deadline:t?.deadline??null}
    })
    return {workers,waiting,enabled:workers.length,
      eligible:staff.filter(m=>!m.worker).map(m=>({techId:m.id,name:m.name}))}
  },{isolationLevel:'RepeatableRead'})
}

export function toggleWorker(db:Store,id:string,enabled:boolean){
  return db.change(async tx=>{
    const person=await tx.member.findUnique({where:{id}})
    if(!person || person.role!=='tech')throw new NotFoundException('Technician unavailable')
    if(!person.active)throw new ConflictException('Technician is inactive')
    if(person.worker!==enabled)await tx.member.update({where:{id},data:{worker:enabled}})
    return {techId:id,enabled}
  })
}
