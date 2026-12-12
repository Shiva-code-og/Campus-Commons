import test from 'node:test'
import assert from 'node:assert/strict'
import { testDatabase } from './database.mjs'

// Every new table must be created with RLS on (add "ALTER TABLE … ENABLE ROW LEVEL SECURITY" to its migration),
// so Supabase's Data API can never read it even if schema grants change.
test('every app table has row level security enabled after migrations', async () => {
  const DB = await testDatabase()
  try {
    const { results } = await DB.prepare("SELECT tablename FROM pg_tables WHERE schemaname='campus' AND NOT rowsecurity ORDER BY 1").bind().all()
    assert.deepEqual(results.map(row => row.tablename), [])
    const { total } = await DB.prepare("SELECT COUNT(*)::int AS total FROM pg_tables WHERE schemaname='campus'").bind().first()
    assert.ok(total > 50)
  } finally { await DB.close() }
})
