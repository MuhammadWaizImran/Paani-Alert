// Keep the local demo on 3100. Bind only to the host PC for development.
const env = process.env
if (!env.SUPABASE_ADMIN_ID || !env.SUPABASE_SERVICE_ROLE_KEY ||
    !env.SUPABASE_URL || !env.DATABASE_URL || env.PAANI_LOCAL === '1') {
  throw Error('Check cloud settings with npm run cloud:check before starting.')
}
env.HOST = '127.0.0.1'
env.PORT = env.CLOUD_PORT || '3110'
require('../dist/src/main.js')
