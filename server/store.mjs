import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import postgres from 'postgres'

const schema = [
  'CREATE TABLE IF NOT EXISTS autoshare_places (account TEXT PRIMARY KEY, home TEXT, office TEXT)',
  `CREATE TABLE IF NOT EXISTS autoshare_departures (
    id TEXT PRIMARY KEY, driver TEXT UNIQUE NOT NULL, pickup TEXT NOT NULL,
    destination TEXT NOT NULL, stand TEXT NOT NULL, leaves_at BIGINT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS autoshare_profiles (
    account TEXT PRIMARY KEY,
    name TEXT NOT NULL DEFAULT 'Alex',
    driver_name TEXT NOT NULL DEFAULT '',
    plate TEXT NOT NULL DEFAULT '',
    online INTEGER NOT NULL DEFAULT 0,
    lat DOUBLE PRECISION, lng DOUBLE PRECISION, located_at BIGINT
  )`,
  `CREATE TABLE IF NOT EXISTS autoshare_rides (
    id TEXT PRIMARY KEY,
    rider TEXT NOT NULL REFERENCES autoshare_profiles(account),
    driver TEXT REFERENCES autoshare_profiles(account),
    rider_name TEXT NOT NULL, driver_name TEXT, plate TEXT,
    pickup TEXT NOT NULL, destination TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('shared','private')),
    seats INTEGER NOT NULL CHECK (seats BETWEEN 1 AND 3),
    fare INTEGER NOT NULL, km DOUBLE PRECISION NOT NULL, minutes INTEGER NOT NULL,
    tip INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL,
    created_at BIGINT NOT NULL, accepted_at BIGINT, started_at BIGINT,
    completed_at BIGINT, cancelled_at BIGINT
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS autoshare_active_rider ON autoshare_rides(rider)
    WHERE status IN ('requested','accepted','started')`,
  'CREATE INDEX IF NOT EXISTS autoshare_rider_trips ON autoshare_rides(rider, created_at DESC)',
  'CREATE INDEX IF NOT EXISTS autoshare_driver_trips ON autoshare_rides(driver, created_at DESC)',
  'CREATE INDEX IF NOT EXISTS autoshare_dispatch_queue ON autoshare_rides(status, created_at)',
]

// Keep SQL portable. All values use bound parameters, including IDs and coordinates.
async function postgresStore(url) {
  const pool = postgres(url, { prepare: false, max: 4, idle_timeout: 15, connect_timeout: 8, onnotice() {} })
  const transaction = (write, run) =>
    pool.begin(write ? 'read write' : 'isolation level repeatable read read only', async tx => {
      // A dispatch changes multiple bookings atomically. Serialize dispatch writers
      // across function instances so two drivers never claim the same request.
      if (write) await tx`SELECT pg_advisory_xact_lock(240716183)`
      return run((statement, values = []) => {
        let n = 0
        return tx.unsafe(statement.replaceAll('?', () => '$' + ++n), values)
      })
    })
  try {
    await transaction(true, async query => {
      for (const statement of schema) await query(statement)
    })
  } catch (error) {
    await pool.end({ timeout: 1 })
    throw error
  }
  return { storage: 'postgres', transaction, close: () => pool.end() }
}

async function sqliteStore(filename) {
  const { DatabaseSync } = await import('node:sqlite')
  if (filename !== ':memory:') mkdirSync(dirname(filename), { recursive: true })
  const db = new DatabaseSync(filename)
  db.exec('PRAGMA busy_timeout = 4000')
  for (const statement of schema) db.exec(statement)
  const query = (statement, values = []) => db.prepare(statement).all(...values)
  let previous = Promise.resolve()
  const transaction = (write, run) => {
    const task = previous.then(async () => {
      db.exec(write ? 'BEGIN IMMEDIATE' : 'BEGIN')
      try {
        const result = await run(query)
        db.exec('COMMIT')
        return result
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    })
    previous = task.catch(() => {})
    return task
  }
  return { storage: filename === ':memory:' ? 'preview' : 'local', transaction, close: () => db.close() }
}

export function openStore({ url, filename = ':memory:' } = {}) {
  return url ? postgresStore(url) : sqliteStore(filename)
}

let pending
export function getStore() {
  // Prefer the pooled connection string for serverless runtimes.
  const url = process.env.DATABASE_URL_POOLED || process.env.DATABASE_URL
  if (process.env.VERCEL && !url) throw new Error('PostgreSQL required')
  pending ??= openStore({
    url,
    filename: process.env.VERCEL ? ':memory:' : join(process.cwd(), '.data', 'autoshare.sqlite'),
  }).catch(error => {
    pending = undefined
    throw error
  })
  return pending
}
