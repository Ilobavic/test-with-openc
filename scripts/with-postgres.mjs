/**
 * Runs a command against a temporary local PostgreSQL instance (no Docker
 * required). Used for local verification of the Postgres setup.
 *
 * Usage:
 *   node scripts/with-postgres.mjs -- <command> [args...]
 *
 * Example:
 *   node scripts/with-postgres.mjs -- npx vitest run --config vitest.server.config.js
 *
 * The database URL is exposed to the child process as DATABASE_URL.
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import EmbeddedPostgres from 'embedded-postgres'

const sep = process.argv.indexOf('--')
const cmd = sep >= 0 ? process.argv.slice(sep + 1) : []
if (!cmd.length) {
  console.error('Usage: node scripts/with-postgres.mjs -- <command> [args...]')
  process.exit(1)
}

const PORT = Number(process.env.PG_PORT || 54329)
const DB = 'nexus_test'
const USER = 'postgres'
const PASSWORD = 'postgres'
const dataDir = path.resolve('.pgdata')
const quiet = !process.env.PG_VERBOSE

if (fs.existsSync(dataDir)) fs.rmSync(dataDir, { recursive: true, force: true })

const pg = new EmbeddedPostgres({
  databaseDir: dataDir,
  user: USER,
  password: PASSWORD,
  port: PORT,
  persistent: false,
  autoRehydrateSymlinks: true,
  initdbFlags: ['--encoding=UTF8', '--locale=C'],
  onLog: quiet ? () => {} : (m) => console.log(m),
  onError: quiet ? () => {} : (m) => console.error(m),
})

const isWin = process.platform === 'win32'
let child
let stopping = false

async function cleanup(code) {
  if (stopping) return
  stopping = true
  try { if (child && child.exitCode === null) child.kill() } catch { /* ignore */ }
  // pg.stop() can hang on Windows waiting for the process exit event; never
  // let that block the wrapper (taskkill has already been issued internally).
  await Promise.race([pg.stop().catch(() => {}), new Promise((r) => setTimeout(r, 8000))])
  try { fs.rmSync(dataDir, { recursive: true, force: true }) } catch { /* ignore */ }
  process.exitCode = code ?? 0
  // If a handle is still keeping the loop alive, force the exit. If not, the
  // process exits naturally first and this timer never fires.
  setTimeout(() => process.exit(code ?? 0), 500).unref()
}

await pg.initialise()
await pg.start()
try {
  await pg.createDatabase(DB)
} catch (err) {
  if (!/already exists/i.test(String(err?.message))) throw err
}

const url = `postgresql://${USER}:${PASSWORD}@localhost:${PORT}/${DB}?schema=public`
console.log(`[with-postgres] ready on port ${PORT} (database ${DB})`)

// On Windows the executables are .cmd shims, so a shell is required; quote
// arguments that contain spaces to survive cmd.exe.
const args = isWin ? cmd.slice(1).map((a) => (/\s/.test(a) ? JSON.stringify(a) : a)) : cmd.slice(1)
child = spawn(cmd[0], args, {
  stdio: 'inherit',
  shell: isWin,
  env: { ...process.env, DATABASE_URL: url },
})

child.on('exit', (code) => { void cleanup(code ?? 0) })
process.on('SIGINT', () => { void cleanup(130) })
process.on('SIGTERM', () => { void cleanup(143) })
