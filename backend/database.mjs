import { readdir, readFile } from 'node:fs/promises'
import pg from 'pg'

const directory = new URL('./migrations/', import.meta.url)
const schema = 'SET search_path TO campus, public'

export async function readMigrations() {
  const names = (await readdir(directory)).filter(name => name.endsWith('.sql')).sort()
  return Promise.all(names.map(async name => [name, await readFile(new URL(name, directory), 'utf8')]))
}

export function databaseAdapter(execute, close) {
  return {
    close,
    prepare(sql) {
      let count = 0
      // Application statements reserve question marks for parameter placeholders.
      const statement = sql.replace(/\?/g, () => '$' + ++count)
      const bind = args => execute(statement, args)
      return { bind: (...args) => ({
        first: async () => (await bind(args)).rows[0] ?? null,
        all: async () => ({ results: (await bind(args)).rows }),
        run: async () => ({ meta: { changes: (await bind(args)).rowCount } }),
      }) }
    },
  }
}

export async function connectDatabase(connectionString) {
  if (!connectionString) throw new Error('Set DATABASE_URL to the Supabase Postgres session pooler connection string.')
  if (connectionString.startsWith('pglite:')) return localDatabase(connectionString.slice('pglite:'.length))
  const pool = new pg.Pool({ connectionString, max: 6, connectionTimeoutMillis: 10000 })
  pool.on('connect', client => {
    client.on('error', error => console.error('Database client disconnected:', error.code || error.name))
  })
  pool.on('error', error => console.error('Database connection failed:', error.code || error.name))
  const initialized = new WeakSet()
  try {
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      await client.query('SELECT pg_advisory_xact_lock(76152894)')
      await client.query('CREATE SCHEMA IF NOT EXISTS campus')
      await client.query(schema)
      await client.query('CREATE TABLE IF NOT EXISTS campus_migrations(name text PRIMARY KEY)')
      const applied = new Set((await client.query('SELECT name FROM campus_migrations')).rows.map(row => row.name))
      for (const [name, sql] of await readMigrations()) {
        if (applied.has(name)) continue
        await client.query(sql)
        await client.query('INSERT INTO campus_migrations(name) VALUES ($1)', [name])
      }
      await client.query('COMMIT')
      initialized.add(client)
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    } finally { client.release() }
  } catch (error) {
    await pool.end()
    throw error
  }
  async function useClient(work) {
    const client = await pool.connect()
    try {
      if (!initialized.has(client)) {
        await client.query(schema)
        initialized.add(client)
      }
      return await work(client)
    } finally { client.release() }
  }
  const adapter = databaseAdapter((sql, args) => useClient(client => client.query(sql, args)), () => pool.end())
  adapter.transaction = work => useClient(async client => {
    await client.query('BEGIN')
    try {
      const result = await work(databaseAdapter((sql, args) => client.query(sql, args)))
      await client.query('COMMIT')
      return result
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    }
  })
  return adapter
}

// Local development without Supabase: an embedded Postgres (PGlite) stored on disk, e.g. DATABASE_URL=pglite:../.local/dev-db.
// Useful on networks that block outbound database ports (many college Wi-Fi networks block 5432/6543).
async function localDatabase(directory) {
  const { PGlite } = await import('@electric-sql/pglite')
  const database = new PGlite(directory || undefined)
  await database.exec('CREATE SCHEMA IF NOT EXISTS campus; SET search_path TO campus, public')
  await database.exec('CREATE TABLE IF NOT EXISTS campus_migrations(name text PRIMARY KEY)')
  const applied = new Set((await database.query('SELECT name FROM campus_migrations')).rows.map(row => row.name))
  for (const [name, sql] of await readMigrations()) {
    if (applied.has(name)) continue
    await database.transaction(async tx => { await tx.exec(sql); await tx.query('INSERT INTO campus_migrations(name) VALUES ($1)', [name]) })
  }
  const adapt = connection => databaseAdapter(async (sql, parameters) => {
    const { rows, affectedRows } = await connection.query(sql, parameters)
    return { rows, rowCount: affectedRows }
  }, () => database.close())
  const adapter = adapt(database)
  adapter.transaction = work => database.transaction(tx => work(adapt(tx)))
  return adapter
}

const networkCodes = new Set(['ETIMEDOUT', 'ECONNREFUSED', 'ENOTFOUND', 'EHOSTUNREACH', 'ENETUNREACH', 'ECONNRESET', 'EAI_AGAIN'])
// Turn "cannot reach the database" into an explanation instead of a bare stack trace.
export function explainConnectionError(error) {
  const code = error?.code || (/timeout/i.test(error?.message || '') ? 'ETIMEDOUT' : '')
  if (!networkCodes.has(code)) return null
  return [
    `Could not reach the database (${code}).`,
    'If you are on a college or office Wi-Fi, it probably blocks database ports (5432/6543). Options:',
    '  • switch to a mobile hotspot, or',
    '  • run with a local database instead:  npm run dev:local  (no Supabase needed)',
    'The live site on Render is not affected: only this computer cannot reach Supabase.',
  ].join('\n')
}
