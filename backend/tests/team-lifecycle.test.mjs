import test from 'node:test'
import assert from 'node:assert/strict'
import { api } from '../worker.js'
import { testDatabase } from './database.mjs'

test('members leave teams, leads hand over and delete teams, and declined connections can be retried', async () => {
  const DB = await testDatabase()
  const origin = 'https://campus.example'
  async function call(path, student, method = 'GET', input, expected = 200) {
    const response = await api(new Request(origin + '/api/' + path, {
      method, headers: { origin, 'x-campus-account-id': student },
      body: input === undefined ? undefined : JSON.stringify(input),
    }), DB, {})
    const result = await response.json()
    assert.equal(response.status, expected, JSON.stringify(result))
    return result
  }
  try {
    for (const id of ['a', 'b', 'c']) await call('profile', id, 'PUT', { name: id.toUpperCase(), college: 'Campus', branch: 'CSE', year: '2nd year' })

    // Connections: the sender cannot re-request after a decline, the decliner can; either side can remove.
    await call('connections/b', 'a', 'POST', { decision: 'request' })
    await call('connections/a', 'b', 'POST', { decision: 'declined' })
    await call('connections/b', 'a', 'POST', { decision: 'request' })
    assert.equal((await call('connections', 'a')).connections[0].status, 'declined')
    await call('connections/a', 'b', 'POST', { decision: 'request' })
    await call('connections/b', 'a', 'POST', { decision: 'accepted' })
    assert.equal((await call('connections', 'a')).connections[0].status, 'accepted')
    await call('connections/a', 'b', 'DELETE')
    assert.deepEqual((await call('connections', 'a')).connections, [])
    await call('connections/a', 'b', 'DELETE', undefined, 404)

    // Team with members b and c.
    const { id } = await call('teams', 'a', 'POST', { title: 'Rocket', description: 'Build it', capacity: 4 }, 201)
    for (const student of ['b', 'c']) {
      await call(`teams/${id}/requests`, 'a', 'POST', { decision: 'invite', student })
      await call(`teams/${id}/requests`, student, 'POST', { decision: 'accepted' })
    }
    await call(`messages/${id}?kind=team`, 'b', 'POST', { body: 'hello team' })

    // Leaving: members can, the lead cannot until they hand over.
    await call(`teams/${id}/members`, 'c', 'DELETE', { student: 'c' })
    await call(`teams/${id}`, 'c', 'GET', undefined, 200)
    await call(`messages/${id}?kind=team`, 'c', 'GET', undefined, 403)
    await call(`teams/${id}/members`, 'a', 'DELETE', { student: 'a' }, 400)

    // Hand over leadership.
    await call(`teams/${id}/owner`, 'b', 'PUT', { student: 'b' }, 403)
    await call(`teams/${id}/owner`, 'a', 'PUT', { student: 'c' }, 404)
    await call(`teams/${id}/owner`, 'a', 'PUT', { student: 'b' })
    const view = await call(`teams/${id}`, 'b')
    assert.equal(view.owner, true)
    assert.deepEqual(view.members.map(member => [member.id, member.role]).sort(), [['a', 'Member'], ['b', 'Lead']])

    // Deleting: only the lead, only once alone.
    await call(`teams/${id}`, 'a', 'DELETE', {}, 403)
    await call(`teams/${id}`, 'b', 'DELETE', {}, 409)
    await call(`teams/${id}/members`, 'a', 'DELETE', { student: 'a' })
    await call(`teams/${id}`, 'b', 'DELETE', {})
    await call(`teams/${id}`, 'b', 'GET', undefined, 404)
    assert.equal((await DB.prepare("SELECT COUNT(*)::int AS n FROM messages WHERE thread=?").bind('team:' + id).first()).n, 0)
  } finally { await DB.close() }
})
