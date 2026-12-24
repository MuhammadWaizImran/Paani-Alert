const assert=require('node:assert/strict')
const {randomUUID}=require('node:crypto')
module.exports=async function exerciseDispatch(db,flow){
  const techs=Array.from({length:5},(_,i)=>({id:randomUUID(),name:'Dispatcher test '+i,role:'tech',worker:true}))
  const reports=Array.from({length:10},(_,i)=>({
    id:randomUUID(),owner:randomUUID(),lat:24.92,lng:67.04,accuracy:10,
    captured:new Date(),created:new Date(Date.now()-100000+i*1000),status:'ready',priority:i%3+1
  }))
  await db.member.createMany({data:techs})
  await db.ticket.createMany({data:reports})
  const ids=reports.map(r=>r.id)
  await Promise.all([flow.dispatch(),flow.dispatch()])
  const claimed=await db.ticket.findMany({where:{id:{in:ids},status:'assigned'}})
  assert.equal(claimed.length,5)
  assert.equal(new Set(claimed.map(t=>t.tech)).size,5)
  assert.equal(await db.ticket.count({where:{id:{in:ids},status:'ready'}}),5)
  assert.deepEqual(claimed.map(t=>t.id).sort(),[2,5,8,1,4].map(i=>ids[i]).sort())
  console.log('PASS ten reports, five workers, simultaneous dispatch, priority then oldest, five left pending')
}
