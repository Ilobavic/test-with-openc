/**
 * Starts a persistent local PostgreSQL for development (no Docker needed).
 *
 *   npm run dev:db
 *
 * Data is kept in .pgdata-dev/ and the server listens on localhost:5432 with
 * user/password postgres/postgres and database "nexus". Press Ctrl+C to stop.
 */
import fs from 'node:fs'
import EmbeddedPostgres from 'embedded-postgres'

const PORT = Number(process.env.PG_PORT || 5432)
const dataDir = '.pgdata-dev'

const pg = new EmbeddedPostgres({
  databaseDir: dataDir,
  user: 'postgres',
  password: 'postgres',
  port: PORT,
  persistent: true,
  autoRehydrateSymlinks: true,
  initdbFlags: ['--encoding=UTF8', '--locale=C'],
})

if (!fs.existsSync(dataDir)) await pg.initialise()
await pg.start()
try {
  await pg.createDatabase('nexus')
} catch (err) {
  if (!/already exists/i.test(String(err?.message))) throw err
}

console.log(`\n  Dev PostgreSQL ready → postgresql://postgres:postgres@localhost:${PORT}/nexus\n  Press Ctrl+C to stop.\n`)

let stopping = false
async function stop() {
  if (stopping) return
  stopping = true
  await Promise.race([pg.stop().catch(() => {}), new Promise((r) => setTimeout(r, 8000))])
  process.exit(0)
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
