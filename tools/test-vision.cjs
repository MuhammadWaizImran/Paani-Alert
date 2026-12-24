// Opt-in integration check. Only the two synthetic fixture images go to Gemini.
const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const {parseEnv}=require('node:util')
const {randomUUID}=require('node:crypto')
const sharp=require('sharp')

module.exports=async function check(req,jobs){
  const config=parseEnv(readFileSync('.env.local','utf8'))
  assert(config.GEMINI_API_KEY && config.VISION_ENABLED==='true','Configure vision first')
  Object.assign(process.env,{
    GEMINI_API_KEY:config.GEMINI_API_KEY,GEMINI_MODEL:config.GEMINI_MODEL,
    VISION_ENABLED:'true',AUTO_VERIFY:'false',QWEN_URL:'',N8N_WEBHOOK:''
  })
  const image=readFileSync('tools/fixtures/pipe-pair.webp')
  const {width,height}=await sharp(image).metadata()
  assert.equal(width,2*height)
  const photo=async left=>(await sharp(image).extract({left,top:0,width:height,height})
    .webp({quality:90}).toBuffer()).toString('base64')
  const id=randomUUID(),path='/reports/'+id
  const point={lat:24.9241,lng:67.0941,accuracy:8}
  const ticket=await req('citizen','/reports',{...point,id,point:'WP-001',
    captured:new Date().toISOString(),photos:[await photo(0)]})
  const checkModel=async version=>{
    try{await jobs.vision(id,version)}
    catch(e){
      throw Error(/^Provider HTTP \d+$/.test(e.message)?e.message:'Vision request failed or returned invalid structure')
    }
    return req('admin',path)
  }
  const result=await checkModel(ticket.version)
  const assessment=result.history.find(e=>e.detail?.source==='gemini')?.detail
  assert(assessment,'No persisted model assessment')
  console.log('Live classification:',assessment.model,assessment.decision,assessment.fault,'priority',assessment.priority)
  assert.equal(assessment.fault,'leak')
  assert.equal(result.status,'ready')
  const tech=(await req('tech','/me')).id
  await req('admin',path+'/assign',{tech})
  const arrival=await req('tech',path+'/location',{...point,enabled:true,captured:new Date().toISOString()})
  assert.equal(arrival.status,'on_site')
  const proof=await req('tech',path+'/proof',{photos:[await photo(height)],submissionId:randomUUID(),expectedVersion:arrival.version})
  const checked=await checkModel(proof.version)
  const suggestion=checked.history.find(e=>e.action==='proof_suggestion')?.detail
  assert(suggestion && suggestion.source==='gemini')
  assert.equal(suggestion.round,proof.round)
  assert.equal(checked.status,'proof_review')
  assert.equal(checked.verified,null)
  console.log('Live comparison:',suggestion.decision,'| final approval still pending')
  console.log('PASS live image classification, comparison, saved history and manual proof gate')
}
