const fs = require('node:fs'),
  p = require('node:path'),
  crypto = require('node:crypto'),
  { execFileSync } = require('node:child_process')
const root = p.resolve('.local'),
  db = p.join(root, 'data'),
  bin = p.join(
    root,
    'pg/node_modules/@embedded-postgres/windows-x64/native/bin',
  )
const port = '55487',
  dataFile = p.join(root, 'local.json')
function run(exe, args, opts = {}) {
  return execFileSync(exe, args, {
    windowsHide: true,
    stdio: 'inherit',
    ...opts,
  })
}
function pg(name, ...args) {
  return run(p.join(bin, name + '.exe'), args)
}
function prisma(...args) {
  run(process.execPath, ['node_modules/prisma/build/index.js', ...args])
}
function config() {
  if (!fs.existsSync(dataFile)) {
    fs.mkdirSync(root, { recursive: true })
    const key = () => crypto.randomBytes(32).toString('hex')
    fs.writeFileSync(
      dataFile,
      JSON.stringify(
        {
          password: key(),
          tokens: {
            citizen: key(),
            admin: key(),
            tech: key(),
            tech2: key(),
            citizen2: key(),
          },
        },
        null,
        2,
      ),
      { flag: 'wx' },
    )
  }
  const cfg = JSON.parse(fs.readFileSync(dataFile))
  process.env.DATABASE_URL =
    'postgresql://paani:' +
    cfg.password +
    '@127.0.0.1:' +
    port +
    '/postgres?schema=public'
  process.env.PAANI_LOCAL = '1'
  process.env.PGMQ = 'false'
  process.env.HOST = '127.0.0.1'
  return cfg
}
function start() {
  const cfg = config()
  if (!fs.existsSync(p.join(bin, 'initdb.exe')))
    throw Error('Run npm run local:setup first (Windows x64)')
  if (!fs.existsSync(p.join(db, 'PG_VERSION'))) {
    const tmp = p.join(root, 'password.tmp')
    fs.writeFileSync(tmp, cfg.password + '\n')
    try {
      pg(
        'initdb',
        '-D',
        db,
        '-U',
        'paani',
        '-A',
        'scram-sha-256',
        '--pwfile=' + tmp,
        '--locale=C',
        '-E',
        'UTF8',
      )
    } finally {
      fs.unlinkSync(tmp)
    }
  }
  if (!fs.existsSync(p.join(db, 'postmaster.pid')))
    pg(
      'pg_ctl',
      '-D',
      db,
      '-l',
      p.join(root, 'postgres.log'),
      '-o',
      '-h 127.0.0.1 -p ' + port,
      '-w',
      'start',
    )
  prisma('migrate', 'deploy')
}
if (require.main === module) {
  if (process.argv[2] === 'stop')
    pg('pg_ctl', '-D', db, '-m', 'fast', '-w', 'stop')
  else {
    if (process.argv[2] !== 'db' && fs.existsSync('.env.local'))
      process.loadEnvFile('.env.local')
    start()
    if (process.argv[2] !== 'db') {
      console.log(
        'Local development credentials in .local/local.json. Keep private.',
      )
      require('../dist/src/main.js')
    }
  }
}
module.exports = { config, start, run, prisma }
