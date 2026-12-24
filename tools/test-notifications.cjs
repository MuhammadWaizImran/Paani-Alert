const assert = require('node:assert/strict')
const workflow = require('../automation/paani-notifications.json')
const node = name => workflow.nodes.find(n => n.name === name).parameters
const prepare = new Function('$input', node('Prepare deliveries').jsCode)
const push = new Function('$json','return '+node('Send FCM').jsonBody.slice(3,-2))
const run = body => prepare({first:()=>({json:{body}})}).map(n=>n.json)
const event = {id:'a', ticketId:'private-id', devices:['one','two','one'],email:'example@example.invalid',
  evidence:['https://example.invalid/temporary','http://wrong.invalid'], kind:'gps_escalation'}
assert.equal(workflow.active,false)
assert.equal(node('Private alert').authentication,'headerAuth')
for (const kind of ['gps_warning','deadline_warning','gps_escalation','deadline_escalation']){
 const deliveries=run({...event,kind})
 assert.equal(deliveries.length,2)
 for(const d of deliveries){
   const {message}=JSON.parse(push(d))
   assert.deepEqual(message.data,{alertId:'a',action:'prompt'})
   assert.equal(message.android.ttl,'300s')
   assert(!JSON.stringify(message).includes('private-id'))
   assert(!JSON.stringify(message).includes('example.invalid'))
 }
}
const completed=run({...event,kind:'resolved'})
assert.equal(completed.length,3)
assert.equal(JSON.parse(push(completed[0])).message.data.action,'inbox')
assert.equal(completed[2].channel,'email')
assert(completed[2].body.includes(event.evidence[0]))
assert(!completed[2].body.includes(event.evidence[1]))
assert.equal(run({...event,kind:'resolved',devices:[],email:undefined}).length,0)
assert.throws(()=>run({}))
console.log('PASS local n8n payload tests for prompt, inbox and private email. No external requests.')
