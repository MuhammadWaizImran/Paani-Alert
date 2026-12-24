// Isolated import. Optionally exercise the real code and switch nodes with no external nodes.
const {spawnSync}=require('node:child_process')
const fs=require('node:fs')
const path=require('node:path')
const {randomUUID}=require('node:crypto')
const assert=require('node:assert/strict')
const cli=path.resolve('.local/automation-v2/node_modules/n8n/bin/n8n')
const workflow=require('../automation/paani-notifications.json')
assert.equal(workflow.active,false)
assert(workflow.nodes.every(n=>!n.credentials))
assert(fs.existsSync(cli),'Install the isolated n8n runtime first')
const dir=fs.mkdtempSync(path.resolve('.local/n8n-check-'))
const env={
  ...Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(path|systemroot|comspec|appdata|temp|tmp|userprofile|localappdata|windir|pathext|programdata)$/i.test(k))),
  DB_TYPE:'sqlite',N8N_USER_FOLDER:dir,N8N_LISTEN_ADDRESS:'127.0.0.1',
  N8N_DIAGNOSTICS_ENABLED:'false',N8N_VERSION_NOTIFICATIONS_ENABLED:'false',
  N8N_TEMPLATES_ENABLED:'false',N8N_COMMUNITY_PACKAGES_ENABLED:'false',
  N8N_PERSONALIZATION_ENABLED:'false',N8N_LOG_LEVEL:'error'
}
const file=path.join(dir,'workflow.json')
fs.writeFileSync(file,JSON.stringify({...workflow,id:'PaaniLocalAlerts',versionId:randomUUID()}))
function command(...args){
 const result=spawnSync(process.execPath,['--max-old-space-size=380',cli,...args],{
  windowsHide:true,env,cwd:dir,encoding:'utf8',timeout:150000,maxBuffer:4*1024*1024
 })
 if(result.error)throw result.error
 if(result.status!==0){
  const output=(result.stderr+'\n'+result.stdout)
  fs.writeFileSync(path.join(dir,'check.log'),output)
  throw Error('n8n CLI failed. Local diagnostic '+dir+'\\check.log')
 }
 return result.stdout
}
const version=command('--version').trim()
command('import:workflow','--input='+file)
const out=path.join(dir,'export.json')
command('export:workflow','--all','--output='+out)
const [copy]=JSON.parse(fs.readFileSync(out,'utf8'))
assert.equal(copy.active,false)
assert.equal(copy.name,workflow.name)
assert.deepEqual(copy.nodes.map(n=>n.name),workflow.nodes.map(n=>n.name))
assert.deepEqual(copy.connections,workflow.connections)
console.log('PASS n8n',version,'inactive notification workflow import and export. No delivery attempted.')
if(process.argv.includes('--exercise')){
 const id='PaaniTestRouting'
 const fixture={id:'alert-demo',ticketId:'sample',kind:'resolved',devices:['synthetic-device'],
   email:'demo@example.invalid',evidence:['https://example.invalid/proof']}
 const nodes=structuredClone(workflow.nodes)
 const script=(n,jsCode)=>Object.assign(nodes[n],{type:'n8n-nodes-base.code',typeVersion:2,parameters:{jsCode}})
 Object.assign(nodes[0],{type:'n8n-nodes-base.manualTrigger',typeVersion:1,parameters:{}})
 nodes[1].parameters.jsCode='const fixture='+JSON.stringify(fixture)+';\n'+
    nodes[1].parameters.jsCode.replace('$input.first().json.body','fixture')
 script(3,"if($input.first().json.channel!=='push') throw Error('routing');return [{json:{passed:'LOCAL_PUSH_PASS'}}]")
 script(4,"if($input.first().json.channel!=='email') throw Error('routing');return [{json:{passed:'LOCAL_EMAIL_PASS'}}]")
 assert(nodes.every(n=>['manualTrigger','code','switch'].includes(n.type.split('.').pop())))
 fs.writeFileSync(file,JSON.stringify({...workflow,nodes,name:'Local routing exercise',id,versionId:randomUUID()}))
 command('import:workflow','--input='+file)
 env.N8N_LOG_LEVEL='info'
 const raw=command('execute','--id='+id,'--rawOutput')
 fs.writeFileSync(path.join(dir,'result.log'),raw)
 const data=JSON.parse(raw.slice(raw.search(/^\{\s*$/m),raw.lastIndexOf('}')+1))
 const actual=data.data.resultData.runData
 assert.equal(actual['Send FCM'][0].data.main[0][0].json.passed,'LOCAL_PUSH_PASS')
 assert.equal(actual['Send repair email'][0].data.main[0][0].json.passed,'LOCAL_EMAIL_PASS')
 console.log('PASS n8n executed both routing branches against isolated sinks.')
}
