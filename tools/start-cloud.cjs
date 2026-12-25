// Keep the local demo on 3100. Bind only to the host PC for development.
const env = process.env
if (!env.SUPABASE_ADMIN_ID || !env.SUPABASE_SERVICE_ROLE_KEY ||
    !env.SUPABASE_URL || !env.DATABASE_URL || env.PAANI_LOCAL === '1') {
  throw Error('Check cloud settings with npm run cloud:check before starting.')
}
env.HOST = '127.0.0.1'
env.PORT = env.CLOUD_PORT || '3110'
const fs=require('node:fs')
const ringKey='.local/worker-automation/header'
if(fs.existsSync(ringKey))env.PAANI_RING_SECRET=fs.readFileSync(ringKey,'utf8').trim()
if(fs.existsSync('.local/push-keys')){
 const vapid=JSON.parse(fs.readFileSync('.local/push-keys','utf8'))
 env.VAPID_PUBLIC_KEY=vapid.publicKey
 env.VAPID_PRIVATE_KEY=vapid.privateKey
}
require('../dist/src/main.js')
