import test from 'node:test'
import assert from 'node:assert/strict'
import { api } from '../worker.js'
import { accounts } from '../accounts.mjs'
import { testDatabase } from './database.mjs'

test('reported posts and messages reach moderators, who can dismiss, remove and suspend', async () => {
  const DB = await testDatabase()
  const origin = 'https://campus.example'
  const env = { COMMUNITY_ADMIN_IDS: 'mod' }
  const call = async (path, who, method = 'GET', body, expected = 200) => {
    const response = await api(new Request(origin + '/api/' + path, { method, headers: { origin, 'x-campus-account-id': who }, body: body && JSON.stringify(body) }), DB, env)
    const result = await response.json()
    assert.equal(response.status, expected, path + ' ' + JSON.stringify(result))
    return result
  }
  try {
    const auth = accounts(DB)
    for (const id of ['mod', 'troll', 'kind']) {
      await DB.prepare('INSERT INTO accounts VALUES (?,?,?,?,?)').bind(id, id + '@example.org', 'x', 'x', 'v').run()
      await call('profile', id, 'PUT', { name: id, college: 'C', branch: 'B', year: '1st year' })
    }
    assert.equal((await call('session', 'mod')).moderator, true)
    assert.equal((await call('session', 'kind')).moderator, false)
    await call('moderation', 'kind', 'GET', undefined, 403)

    await call('posts', 'troll', 'POST', { category: 'General', body: 'spam spam spam' }, 201)
    await call('posts', 'kind', 'POST', { category: 'General', body: 'a nice post' }, 201)
    const posts = (await call('posts', 'mod')).posts
    const spam = posts.find(post => post.author === 'troll'), nice = posts.find(post => post.author === 'kind')
    await call(`posts/${spam.id}/report`, 'troll', 'POST', { reason: 'self' }, 400)
    await call(`posts/${spam.id}/report`, 'kind', 'POST', { reason: 'Spam' })
    await call(`posts/${spam.id}/report`, 'mod', 'POST', { reason: 'Spam too' })
    await call(`posts/${nice.id}/report`, 'troll', 'POST', { reason: 'I dislike it' })

    await call('connections/kind', 'troll', 'POST', { decision: 'request' })
    await call('connections/troll', 'kind', 'POST', { decision: 'accepted' })
    await call('messages/kind?kind=direct', 'troll', 'POST', { body: 'rude message' })
    const [message] = (await call('messages/troll?kind=direct', 'kind')).messages
    await call('messages/troll/report?kind=direct', 'kind', 'POST', { message: message.id, reason: 'Harassment' })

    let { reports } = await call('moderation', 'mod')
    assert.deepEqual(reports.map(report => [report.kind, report.author, report.reports]), [['post', 'troll', 2], ['message', 'troll', 1], ['post', 'kind', 1]])
    assert.deepEqual(reports[0].reasons, ['Spam', 'Spam too'])

    await call(`moderation/post/${nice.id}`, 'mod', 'POST', { action: 'dismiss' })
    await call(`moderation/message/${message.id}`, 'mod', 'POST', { action: 'remove' })
    assert.equal((await call('messages/troll?kind=direct', 'kind')).messages[0].deleted, true)

    const session = await (async () => { const token = 'a'.repeat(43); return token })()
    await call(`moderation/post/${spam.id}`, 'mod', 'POST', { action: 'suspend', reason: 'Repeated spam' })
    assert.equal((await call('posts', 'kind')).posts.some(post => post.id === spam.id), false)
    ;({ reports } = await call('moderation', 'mod'))
    assert.deepEqual(reports, [])
    const { suspended } = await call('moderation', 'mod')
    assert.deepEqual(suspended.map(row => [row.id, row.suspension_reason]), [['troll', 'Repeated spam']])
    assert.equal((await DB.prepare('SELECT COUNT(*)::int AS n FROM account_sessions WHERE account=?').bind('troll').first()).n, 0)
    assert.equal(await auth.activeSession('0'.repeat(64)), null, session)

    await call('moderation/users/troll', 'mod', 'POST', { action: 'unsuspend' })
    assert.deepEqual((await call('moderation', 'mod')).suspended, [])
  } finally { await DB.close() }
})
