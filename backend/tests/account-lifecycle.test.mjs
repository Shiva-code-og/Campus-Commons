import test from 'node:test'
import assert from 'node:assert/strict'
import { api } from '../worker.js'
import { accounts } from '../accounts.mjs'
import { testDatabase } from './database.mjs'

test('students can export their data and delete their account; shared spaces keep working', async () => {
  const DB = await testDatabase()
  const origin = 'https://campus.example'
  const env = { OPPORTUNITY_ADMIN_IDS: 'b' }
  const call = async (path, who, method = 'GET', body, expected = 200) => {
    const response = await api(new Request(origin + '/api/' + path, { method, headers: { origin, 'x-campus-account-id': who }, body: body && JSON.stringify(body) }), DB, env)
    assert.equal(response.status, expected, path + ' ' + response.status)
    return response
  }
  const json = async (...args) => (await call(...args)).json()
  try {
    for (const [id, name] of [['a', 'Asha'], ['b', 'Dev']]) {
      await DB.prepare('INSERT INTO accounts(id,email,password,recovery_hash,version) VALUES (?,?,?,?,?)').bind(id, id + '@example.org', 'x', 'x', 'v').run()
      await call('profile', id, 'PUT', { name, college: 'VIT', branch: 'CSE', year: '2nd year', bio: 'private bio', skills: 'React' })
    }
    await DB.prepare("INSERT INTO account_sessions VALUES (?,?,?,?)").bind('f'.repeat(64), 'a', 'v', Math.floor(Date.now() / 1000) + 999).run()
    // Asha uses many features.
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
    const { path } = await json('images', 'a', 'POST', { content: png }, 201)
    await call('posts', 'a', 'POST', { category: 'General', body: 'Asha secret post', attachment: path }, 201)
    await call('posts', 'b', 'POST', { category: 'General', body: 'Dev post' }, 201)
    const devPost = (await json('posts', 'a')).posts.find(post => post.author === 'b')
    await call(`posts/${devPost.id}/comments`, 'a', 'POST', { body: 'Asha comment' }, 201)
    await call(`posts/${devPost.id}/like`, 'a', 'PUT')
    await call('connections/b', 'a', 'POST', { decision: 'request' })
    await call('connections/a', 'b', 'POST', { decision: 'accepted' })
    await call('messages/b?kind=direct', 'a', 'POST', { body: 'Asha private message' })
    await call('messages/a?kind=direct', 'b', 'POST', { body: 'Dev reply' })
    const team = await json('teams', 'b', 'POST', { title: 'Rocket', description: 'Build', capacity: 4 }, 201)
    await call(`teams/${team.id}/requests`, 'b', 'POST', { decision: 'invite', student: 'a' })
    await call(`teams/${team.id}/requests`, 'a', 'POST', { decision: 'accepted' })
    await call(`teams/${team.id}/tasks`, 'a', 'POST', { title: 'Asha task' }, 201)
    const own = await json('teams', 'a', 'POST', { title: 'Asha team', description: 'Mine', capacity: 3 }, 201)
    await call(`teams/${own.id}/requests`, 'a', 'POST', { decision: 'invite', student: 'b' })
    await call(`teams/${own.id}/requests`, 'b', 'POST', { decision: 'accepted' })
    await call('growth/entries', 'a', 'POST', { kind: 'idea', category: 'Research ideas', title: 'Asha idea', body: 'secret idea', visibility: 'campus', tags: 'x' }, 201)

    // Export contains her data.
    const exported = await call('account/export', 'a')
    assert.match(exported.headers.get('content-disposition'), /attachment; filename="campus-commons-data-/)
    const data = await exported.json()
    assert.equal(data.account.email, 'a@example.org')
    assert.equal(data.profile.bio, 'private bio')
    assert.deepEqual(data.posts.map(post => post.body), ['Asha secret post'])
    assert.deepEqual(data.messagesSent.map(message => message.body), ['Asha private message'])
    assert.equal(data.teams.length, 2)

    // Deletion: must confirm, and must hand over a team that still has other members.
    await call('account/delete', 'a', 'POST', { confirm: 'yes' }, 400)
    await call('account/delete', 'a', 'POST', { confirm: 'DELETE' }, 409)
    await call(`teams/${own.id}/owner`, 'a', 'PUT', { student: 'b' })
    const deleted = await call('account/delete', 'a', 'POST', { confirm: 'DELETE' })
    assert.match(deleted.headers.get('set-cookie'), /__Host-campus_session=; Path=\/; Max-Age=0/)

    // Personal data is gone.
    const left = async sql => (await DB.prepare(sql).bind('a').first()).n
    assert.equal(await left("SELECT COUNT(*)::int n FROM comments WHERE author=?"), 0)
    assert.equal(await left("SELECT COUNT(*)::int n FROM images WHERE owner=?"), 0)
    assert.equal(await left("SELECT COUNT(*)::int n FROM connections WHERE first=? OR second=?".replace('second=?', "second='a'")), 0)
    assert.equal(await left("SELECT COUNT(*)::int n FROM team_members WHERE student=?"), 0)
    assert.equal(await left("SELECT COUNT(*)::int n FROM account_sessions WHERE account=?"), 0)
    assert.equal(await left("SELECT COUNT(*)::int n FROM messages WHERE sender=? AND body<>''"), 0)
    assert.equal(await left("SELECT COUNT(*)::int n FROM posts WHERE author=? AND (body<>'' OR deleted_at IS NULL)"), 0)
    assert.equal(await left("SELECT COUNT(*)::int n FROM growth_entries WHERE author=? AND body<>''"), 0)
    const profile = await DB.prepare('SELECT name, details FROM profiles WHERE id=?').bind('a').first()
    assert.deepEqual(profile, { name: 'Deleted student', details: '{}' })
    const account = await DB.prepare('SELECT email, deleted_at FROM accounts WHERE id=?').bind('a').first()
    assert.equal(account.email, 'deleted+a@deleted.invalid')
    assert.ok(account.deleted_at)
    assert.equal(await accounts(DB).activeSession('f'.repeat(64)), null)

    // Nobody is pointed at a "Deleted student": no stale connection notifications, not listed in discovery.
    assert.ok(!(await json('notifications', 'b')).notifications.some(item => item.kind.startsWith('connection') && item.subject === 'a'))
    assert.ok(!(await json('people', 'b')).people.some(person => person.id === 'a'), 'deleted accounts are not discoverable')

    // Dev's world still works: his post, the shared team, its task, his messages.
    assert.ok((await json('posts', 'b')).posts.some(post => post.body === 'Dev post'))
    const view = await json(`teams/${team.id}`, 'b')
    assert.deepEqual(view.members.map(member => member.id), ['b'])
    assert.ok(view.tasks.some(task => task.title === 'Asha task'))
    assert.equal((await json(`teams/${own.id}`, 'b')).owner, true)
    // The email can be used again for a fresh account.
    await DB.prepare('INSERT INTO accounts(id,email,password,recovery_hash,version) VALUES (?,?,?,?,?)').bind('a2', 'a@example.org', 'x', 'x', 'v').run()
  } finally { await DB.close() }
})
