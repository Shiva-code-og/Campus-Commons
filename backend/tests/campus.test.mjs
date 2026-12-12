import test from 'node:test'
import assert from 'node:assert/strict'
import { api } from '../worker.js'
import { testDatabase } from './database.mjs'

test('two students from different colleges can onboard, connect and use the shared feed', async () => {
  const DB = await testDatabase()
  const origin = 'https://campus.example'
  async function call(path, student, method = 'GET', input, expected = 200, from = origin) {
    const headers = { origin: from }
    if (student) headers['x-campus-account-id'] = student
    const body = input === undefined ? undefined : JSON.stringify(input)
    const response = await api(new Request(origin + '/api/' + path, { method, headers, body }), DB)
    const result = await response.json()
    assert.equal(response.status, expected, JSON.stringify(result))
    return result
  }
  try {
    await call('posts', null, 'GET', undefined, 401)
    await call('posts', 'a', 'GET', undefined, 403)
    const base = { branch: 'Computer Science', year: '2nd year' }
    await call('profile', 'a', 'PUT', { ...base, name: 'Ada', college: 'College A', github: 'javascript:alert(1)' }, 400)
    await call('profile', 'a', 'PUT', { ...base, name: 'Ada', college: 'College A' }, 403, 'https://other.example')
    await call('profile', 'a', 'PUT', { ...base, name: 'Ada', college: 'College A' })
    await call('profile', 'b', 'PUT', { ...base, name: 'Bea', college: 'College B', skills: 'Python', availability: 'Open to collaboration' })
    assert.equal((await call('people?skill=Python&availability=collaboration', 'a')).people[0].name, 'Bea')
    assert.equal((await call('people?skill=%25', 'a')).people.length, 0)
    const { path } = await call('images', 'a', 'POST', {
      content: 'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
    }, 201)
    const message = { body: 'Looking for a teammate', category: 'Looking for team', attachment: path }
    await call('profile', 'b', 'PUT', { ...base, name: 'Bea', college: 'College B', cover: path }, 400)
    await call('profile', 'a', 'PUT', { ...base, name: 'Ada', college: 'College A', cover: path })
    await call('profile', 'a', 'PUT', { ...base, name: 'Ada', college: 'College A' })
    assert.equal((await call('people/a', 'b')).student.cover, path)
    await call('posts', 'b', 'POST', message, 400)
    await call('posts', 'a', 'POST', message, 201)
    const { posts } = await call('posts?category=Looking+for+team', 'b')
    assert.equal(posts.length, 1)
    const post = posts[0].id
    await Promise.all([
      call(`posts/${post}/like`, 'b', 'PUT'),
      call(`posts/${post}/like`, 'b', 'PUT'),
      call(`posts/${post}/save`, 'b', 'PUT'),
      call(`posts/${post}/save`, 'b', 'PUT'),
    ])
    await call(`posts/${post}/comments`, 'b', 'POST', { body: 'I am interested.' }, 201)
    const saved = (await call('posts?saved=1', 'b')).posts[0]
    assert.equal(saved.likes, 1)
    assert.equal(saved.comments, 1)
    assert.equal((await call('posts?saved=1', 'a')).posts.length, 0)
    const today = new Date().toISOString().slice(0, 10)
    assert.deepEqual((await call('people/a/activity?year=' + today.slice(0, 4), 'b')).days, [{day: today, posts:1, comments:0}])
    assert.deepEqual((await call('people/b/activity', 'a')).days, [{day: today, posts:0, comments:1}])
    await call('people/a/activity?year=wrong', 'b', 'GET', undefined, 400)
    await call('posts/' + post, 'a', 'DELETE')
    assert.deepEqual((await call('people/b/activity', 'a')).days, [])
    await Promise.all([
      call('connections/b', 'a', 'POST', { decision: 'request' }),
      call('connections/a', 'b', 'POST', { decision: 'request' }),
    ])
    const [connection] = (await call('connections', 'a')).connections
    const receiver = connection.sender === 'a' ? 'b' : 'a'
    await call('connections/' + receiver, connection.sender, 'POST', { decision: 'accepted' }, 409)
    await call('connections/' + connection.sender, receiver, 'POST', { decision: 'accepted' })
    const notifications = await DB.prepare("SELECT COUNT(*)::int AS total FROM notifications WHERE kind='connection_request'").bind().first()
    assert.equal(notifications.total, 1)
    assert.equal((await call('connections', 'a')).connections[0].status, 'accepted')
  } finally { await DB.close() }
})
