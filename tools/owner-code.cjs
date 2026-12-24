// Run in the project root, on the computer hosting the loopback API.
const fs = require('node:fs')
const {randomBytes,createHash} = require('node:crypto')
function issue(file='.local/owner-code.json'){
  fs.mkdirSync('.local',{recursive:true})
  const code=randomBytes(10).toString('hex')
  fs.writeFileSync(file,JSON.stringify({
    digest:createHash('sha256').update(code).digest('hex'),expires:Date.now()+600000
  }),{mode:0o600})
  return code
}
if(require.main===module){
  console.log('One-time Paani Alert code for http://127.0.0.1:3010/login')
  console.log(issue())
  console.log('Valid for ten minutes. Keep this code private.')
}
module.exports={issue}
