// For a private container behind a TLS reverse proxy. No dotenv, local demo or migration fallback.
const { spawnSync } = require('node:child_process')
function validate(env) {
  for (const key of [
    'DATABASE_URL',
    'SUPABASE_URL',
    'SUPABASE_SERVICE_ROLE_KEY',
    'SUPABASE_ADMIN_ID',
    'DASHBOARD_ORIGIN',
  ])
    if (!env[key]?.trim())
      throw Error('Required server setting missing: ' + key)
  const db = new URL(env.DATABASE_URL)
  const project = new URL(env.SUPABASE_URL)
  const origin = new URL(env.DASHBOARD_ORIGIN)
  if (
    !/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(env.SUPABASE_URL) ||
    db.protocol !== 'postgresql:' ||
    !/^aws-\d+-[a-z0-9-]+\.pooler\.supabase\.com$/.test(db.hostname) ||
    db.username !== 'postgres.' + project.hostname.split('.')[0] ||
    db.pathname !== '/postgres' ||
    db.port !== '5432' ||
    !db.password ||
    db.searchParams.get('sslmode') !== 'require'
  )
    throw Error('Check Supabase project and session pooler')
  if (
    origin.protocol !== 'https:' ||
    origin.origin !== env.DASHBOARD_ORIGIN ||
    env.PAANI_LOCAL === '1' ||
    env.TEST_BOOT ||
    env.PAUSE_JOBS === '1'
  )
    throw Error('Check public client origin and runtime settings')
  if (
    env.N8N_WEBHOOK &&
    (!env.N8N_SECRET || !env.N8N_WEBHOOK.startsWith('https://'))
  )
    throw Error('Check notification settings')
  if (env.VISION_ENABLED === 'true' && !env.GEMINI_API_KEY)
    throw Error('Missing vision key')
}
if (require.main === module) {
  try {
    validate(process.env)
  } catch {
    console.error('Invalid production settings. See docs/DEPLOY.md.')
    process.exit(1)
  }
  const check = spawnSync(process.execPath, ['tools/check-cloud.cjs'], {
    stdio: 'inherit',
    timeout: 90000,
  })
  if (check.status !== 0) process.exit(1)
  process.env.HOST = '0.0.0.0'
  process.env.PAANI_LOCAL = '0'
  require('../dist/src/main.js')
}
module.exports = { validate }
