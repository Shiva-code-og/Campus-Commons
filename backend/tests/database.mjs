import { PGlite } from '@electric-sql/pglite'
import { databaseAdapter, readMigrations } from '../database.mjs'

export async function testDatabase() {
  const database = new PGlite()
  await database.exec('CREATE SCHEMA campus; SET search_path TO campus, public')
  for (const [, sql] of await readMigrations()) await database.exec(sql)
  const adapt = (connection, close) => databaseAdapter(async (sql, parameters) => {
    const { rows, affectedRows } = await connection.query(sql, parameters)
    return { rows, rowCount: affectedRows }
  }, close)
  const adapter = adapt(database, () => database.close())
  adapter.transaction = work => database.transaction(transaction => work(adapt(transaction)))
  return adapter
}
