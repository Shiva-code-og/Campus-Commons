import test from 'node:test'
import assert from 'node:assert/strict'
import { api } from '../worker.js'
import { testDatabase } from './database.mjs'

test('badges count unread notifications and messages in one request', async () => {
  const DB = await testDatabase()
  const origin = 'https://campus.example'
  const call = async (path, who, method = 'GET', body) => {
    const response = await api(new Request(origin + '/api/' + path, { method, headers: { origin, 'x-campus-account-id': who }, body: body && JSON.stringify(body) }), DB, {})
    assert.ok(response.ok, path + ' ' + response.status)
    return response.json()
  }
  try {
    for (const id of ['a', 'b']) await call('profile', id, 'PUT', { name: id, college: 'C', branch: 'B', year: '1st year' })
    await call('connections/b', 'a', 'POST', { decision: 'request' })
    assert.deepEqual(await call('badges', 'b'), { notifications: 1, messages: 0 })
    await call('connections/a', 'b', 'POST', { decision: 'accepted' })
    await call('messages/b?kind=direct', 'a', 'POST', { body: 'one' })
    await call('messages/b?kind=direct', 'a', 'POST', { body: 'two' })
    assert.equal((await call('badges', 'b')).messages, 2)
    assert.equal((await call('badges', 'a')).messages, 0)
    await call('messages/a?kind=direct', 'b')
    assert.equal((await call('badges', 'b')).messages, 0)
  } finally { await DB.close() }
})
