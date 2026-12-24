// Only the host operator enters credentials. No secrets in command arguments or console output.
const fs = require('node:fs')
const path = require('node:path')
const { parseEnv } = require('node:util')
const { randomUUID } = require('node:crypto')
const { spawnSync } = require('node:child_process')
const { PrismaClient } = require('@prisma/client')
const { createClient } = require('@supabase/supabase-js')
const { createInterface } = require('node:readline/promises')
const { Writable } = require('node:stream')

function connection(uri, password) {
  const url = new URL(uri.trim())
  const user = /^postgres\.([a-z0-9]{20})$/.exec(url.username)
  if (
    !user ||
    !/^aws-[0-9]+-[a-z0-9-]+\.pooler\.supabase\.com$/.test(url.hostname) ||
    !['postgresql:', 'postgres:'].includes(url.protocol) ||
    url.port !== '5432' ||
    url.pathname !== '/postgres' ||
    !password
  )
    throw Error()
  // Rebuild from the allowlisted address. Never forward URI options from pasted strings.
  const db =
    'postgresql://' +
    url.username +
    ':' +
    encodeURIComponent(password) +
    '@' +
    url.host +
    '/postgres?sslmode=require&connection_limit=3&connect_timeout=15'
  return {
    DATABASE_URL: db,
    SUPABASE_URL: 'https://' + user[1] + '.supabase.co',
  }
}
function merged(old, values) {
  const lines = old
    .split(/\r?\n/)
    .filter(
      (l) =>
        !Object.hasOwn(
          values,
          l.match(/^\s*(?:export\s+)?(\w+)\s*=/)?.[1] || '',
        ),
    )
  return (
    lines.join('\n').trimEnd() +
    '\n' +
    Object.entries(values)
      .map(([k, v]) => k + '=' + v)
      .join('\n') +
    '\n'
  )
}
let stage = 'input'
async function run() {
  if (!process.stdin.isTTY) throw Error()
  const localFile = path.resolve(__dirname, '../.env')
  const old = fs.existsSync(localFile) ? fs.readFileSync(localFile, 'utf8') : ''
  const before = parseEnv(old)
  const rotate = process.argv.includes('--rotate')
  if (rotate && (!before.DATABASE_URL || !before.SUPABASE_URL || !before.SUPABASE_ADMIN_ID)) throw Error()
  const rl = createInterface({
    input: process.stdin,
    output: new Writable({
      write(chunk, encoding, cb) {
        cb()
      },
    }),
    terminal: true,
    historySize: 0,
  })
  async function ask(label) {
    process.stdout.write(label + ' (hidden) > ')
    const s = await rl.question('')
    process.stdout.write('\n')
    return s
  }
  let cfg, email
  try {
    console.log(
      rotate
        ? 'Paani Alert | Save replacement credentials after changing them in Supabase. Existing project and owner only.'
        : 'Paani Alert | Dedicated Supabase project. This installs migrations, a private bucket and one owner.',
    )
    stage = 'Session pooler URI and database password'
    const uri = rotate ? before.DATABASE_URL : await ask('Connect > Session pooler URI, port 5432')
    cfg = connection(
      uri,
      await ask('Database password, not your Supabase sign-in password'),
    )
    if (before.SUPABASE_URL && before.SUPABASE_URL !== cfg.SUPABASE_URL)
      throw Error()
    stage = 'server key'
    cfg.SUPABASE_SERVICE_ROLE_KEY = (
      await ask('Project Settings > API Keys > Secret key')
    ).trim()
    if (
      !/^(sb_secret_[a-zA-Z0-9_-]{15,}|eyJ[a-zA-Z0-9_.-]{60,})$/.test(
        cfg.SUPABASE_SERVICE_ROLE_KEY,
      )
    )
      throw Error()
    if (!rotate) {
      stage = 'confirmed admin email'
      email = (await ask('Email of the confirmed user in Authentication > Users'))
        .trim()
        .toLowerCase()
      if (!email.includes('@')) throw Error()
    }
  } finally {
    rl.close()
  }
  stage = 'database connection or verified owner lookup'
  const db = new PrismaClient({ datasourceUrl: cfg.DATABASE_URL })
  const client = createClient(cfg.SUPABASE_URL, cfg.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (url, options) =>
        fetch(url, {
          ...options,
          signal: AbortSignal.timeout(20000),
          redirect: 'error',
        }),
    },
  })
  try {
    if (rotate) {
      stage = 'existing project and owner'
      const owner = await client.auth.admin.getUserById(before.SUPABASE_ADMIN_ID)
      if (owner.error || owner.data.user?.id !== before.SUPABASE_ADMIN_ID ||
          !owner.data.user.email_confirmed_at || !owner.data.user.email) throw Error()
      email = owner.data.user.email.toLowerCase()
    }
    const rows =
      await db.$queryRaw`SELECT id FROM auth.users WHERE lower(email)=${email} AND email_confirmed_at IS NOT NULL AND deleted_at IS NULL`
    if (rows.length !== 1) throw Error()
    cfg.SUPABASE_ADMIN_ID = rows[0].id
    if (rotate) {
      if (cfg.SUPABASE_ADMIN_ID !== before.SUPABASE_ADMIN_ID) throw Error()
      const admins = await db.member.findMany({ where: { role: 'admin' }, select: { id:true, active:true } })
      if (admins.length !== 1 || admins[0].id !== before.SUPABASE_ADMIN_ID || !admins[0].active) throw Error()
      saveSettings(localFile, old, cfg)
      console.log('Replacement credentials verified and saved locally. Restart the Supabase API.')
      return
    }
    stage = 'matching Auth project and owner'
    const auth = await client.auth.admin.getUserById(cfg.SUPABASE_ADMIN_ID)
    if (
      auth.error ||
      !auth.data.user?.email_confirmed_at ||
      auth.data.user.email?.toLowerCase() !== email
    )
      throw Error()
    stage = 'checking for an existing unrelated schema'
    const tables =
      await db.$queryRaw`SELECT tablename AS name FROM pg_tables WHERE schemaname='public'`
    const allowed = [
      '_prisma_migrations',
      'Ticket',
      'Task',
      'Alert',
      'Event',
      'Device',
      'Member',
      'Evidence',
    ]
    if (tables.some((x) => !allowed.includes(x.name))) throw Error()
    if (tables.length) {
      const applied =
        await db.$queryRaw`SELECT migration_name FROM public._prisma_migrations WHERE finished_at IS NOT NULL`
      if (!applied.some((x) => x.migration_name === '0001_core')) throw Error()
      const owners = await db.member.findMany({
        where: { role: 'admin' },
        select: { id: true },
      })
      if (owners.some((m) => m.id !== cfg.SUPABASE_ADMIN_ID)) throw Error()
    }
    console.log('Verified matching project and confirmed email.')
  } finally {
    await db.$disconnect()
  }
  cfg.STORAGE_BUCKET = 'paani-evidence'
  cfg.PGMQ = 'false'
  function job(args) {
    const r = spawnSync(process.execPath, args, {
      cwd: path.resolve(__dirname, '..'),
      env: { ...process.env, ...cfg, PAANI_LOCAL: '0' },
      windowsHide: true,
      stdio: 'pipe',
      timeout: 150000,
    })
    if (r.status !== 0) throw Error()
  }
  stage = 'database migrations'
  job(['node_modules/prisma/build/index.js', 'migrate', 'deploy'])
  stage = 'database privileges'
  try {
    await db.$executeRawUnsafe(
      'REVOKE ALL ON public."Ticket",public."Task",public."Alert",public."Event",public."Device",public."Member",public."Evidence",public."_prisma_migrations" FROM anon, authenticated',
    )
  } finally {
    await db.$disconnect()
  }
  stage = 'private evidence bucket'
  const list = await client.storage.listBuckets()
  if (list.error) throw Error()
  if (!list.data.some((b) => b.id === cfg.STORAGE_BUCKET)) {
    const created = await client.storage.createBucket(cfg.STORAGE_BUCKET, {
      public: false,
      fileSizeLimit: 4000000,
      allowedMimeTypes: ['image/webp'],
    })
    if (created.error) throw Error()
  }
  const bucket = await client.storage.getBucket(cfg.STORAGE_BUCKET)
  if (bucket.error || bucket.data?.public !== false) throw Error()
  stage = 'single owner bootstrap'
  job(['tools/bootstrap-owner.cjs'])
  saveSettings(localFile, old, cfg)
  console.log(
    'Supabase configured. The local API still uses local data. No records copied.',
  )
}
function saveSettings(localFile, old, cfg) {
  stage = 'saving server settings'
  if (
    (fs.existsSync(localFile) ? fs.readFileSync(localFile, 'utf8') : '') !== old
  )
    throw Error()
  const tmp = localFile + '.' + randomUUID()
  try {
    fs.writeFileSync(tmp, merged(old, cfg), { flag: 'wx', mode: 0o600 })
    fs.renameSync(tmp, localFile)
  } finally {
    if (fs.existsSync(tmp)) fs.unlinkSync(tmp)
  }
}
if (require.main === module)
  run().catch(() => {
    console.error(
      'Setup stopped at ' +
        stage +
        '. No secrets printed. Earlier cloud steps may already be applied.',
    )
    process.exitCode = 1
  })
module.exports = { connection, merged }
