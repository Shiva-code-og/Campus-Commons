// npm run dev:local — run Campus Commons on this computer with an embedded database (no Supabase, no Redis).
// Data is kept in .local/dev-db, separate from production. Sign up at http://127.0.0.1:4173 to create local accounts.
import { fileURLToPath } from 'node:url'
import { mkdirSync } from 'node:fs'
const directory = fileURLToPath(new URL('../.local/dev-db', import.meta.url))
mkdirSync(directory, { recursive: true })
process.env.DATABASE_URL = 'pglite:' + directory
for (const name of ['REDIS_URL', 'REALTIME_TICKET_SECRET', 'RENDER_EXTERNAL_URL', 'BACKEND_ORIGIN', 'SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_ANON_KEY', 'BREVO_API_KEY']) delete process.env[name]
process.env.PUBLIC_SIGNUP = 'true'
console.log('Local mode: embedded database in .local/dev-db (production data is untouched).')
await import('./server.mjs')
