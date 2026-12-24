// Key entry is via standard input only. Never accept credentials on the command line.
const fs=require('node:fs')
const {parseEnv}=require('node:util')
const path=require('node:path')
const {randomUUID}=require('node:crypto')
const target=path.resolve(__dirname,'../.env.local')
function readSecret(){
  const input=process.stdin
  if(input.isTTY)input.setRawMode(true)
  process.stdout.write('Enter a Gemini key (hidden), then press Enter.\n')
  input.setEncoding('utf8')
  return new Promise(resolve=>{
    let value=''
    function finish(){
      input.removeListener('data',onData)
      if(input.isTTY)input.setRawMode(false)
      input.pause()
      resolve(value.trim())
    }
    function onData(chunk){
      for(const c of chunk){
        if(c==='\r'||c==='\n'){finish();return}
        if(c==='\u0003'||c==='\u001b'){value='';finish();return}
        if(c==='\b'||c==='\u007f')value=value.slice(0,-1)
        else value+=c
      }
    }
    input.once('end',finish)
    input.on('data',onData)
  })
}
async function main(){
  const old=fs.existsSync(target)?fs.readFileSync(target,'utf8'):''
  const model=parseEnv(old).GEMINI_MODEL||'gemini-3.5-flash-lite'
  const key=await readSecret()
  if(!/^[a-zA-Z0-9._-]{20,200}$/.test(key))throw Error('input')
  const res=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(model),{
    headers:{'x-goog-api-key':key},signal:AbortSignal.timeout(18000),redirect:'error'
  })
  const data=await res.json().catch(()=>({}))
  if(!res.ok || !data.supportedGenerationMethods?.includes('generateContent')){
    const reason=data.error?.details?.find(d=>d.reason)?.reason
    console.error('Model check failed. HTTP',res.status,/^[A-Z_]{3,65}$/.test(reason)?reason:'')
    process.exitCode=1
    return
  }
  if((fs.existsSync(target)?fs.readFileSync(target,'utf8'):'')!==old)throw Error('modified')
  const settings={GEMINI_API_KEY:key,GEMINI_MODEL:model,VISION_ENABLED:'true',AUTO_VERIFY:'false'}
  const lines=old.split(/\r?\n/).filter(l=>!/^\s*(?:export\s+)?(GEMINI_API_KEY|GEMINI_MODEL|VISION_ENABLED|AUTO_VERIFY)\s*=/.test(l))
  const next=lines.join('\n').trimEnd()+'\n'+Object.entries(settings).map(([k,v])=>k+'='+v).join('\n')+'\n'
  const tmp=target+'.'+randomUUID()
  try{
    fs.writeFileSync(tmp,next,{mode:0o600,flag:'wx'})
    fs.renameSync(tmp,target)
  }finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp)}
  console.log('Model access verified. Updated .env.local. Human proof review retained.')
}
main().catch(e=>{
  const code=e.cause?.code
  console.error('Configuration failed. Existing file unchanged.',/^[A-Z0-9_]{2,50}$/.test(code)?code:'')
  process.exitCode=1
})
