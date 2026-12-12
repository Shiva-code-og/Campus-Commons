import test from 'node:test'
import assert from 'node:assert/strict'
import { api } from '../worker.js'
import { testDatabase } from './database.mjs'

test('direct messages support photos, GIFs, replies, reactions, edits, deletes and read receipts', async context => {
  const DB = await testDatabase()
  const origin = 'https://campus.example'
  async function call(path, student, method = 'GET', input, expected = 200, env = {}) {
    const response = await api(new Request(origin + '/api/' + path, {
      method, headers: { origin, 'x-campus-account-id': student },
      body: input === undefined ? undefined : JSON.stringify(input),
    }), DB, env)
    const result = response.headers.get('content-type')?.includes('json') ? await response.json() : null
    assert.equal(response.status, expected, JSON.stringify(result))
    return result ?? response
  }
  try {
    for (const id of ['a', 'b', 'c']) {
      await call('profile', id, 'PUT', { name: id.toUpperCase(), college: 'Campus', branch: 'CSE', year: '2nd year' })
    }
    await call('connections/b', 'a', 'POST', { decision: 'request' })
    await call('connections/a', 'b', 'POST', { decision: 'accepted' })
    const chat = (who, action = '') => `messages/${who === 'a' ? 'b' : 'a'}${action ? '/' + action : ''}?kind=direct`
    const thread = () => call(chat('a'), 'a')

    // Text, then a reply to it.
    await call(chat('a'), 'a', 'POST', { body: 'Hello there' })
    let { messages } = await thread()
    const first = messages[0]
    await call(chat('b'), 'b', 'POST', { body: 'Hi!', replyTo: first.id })
    await call(chat('b'), 'b', 'POST', { body: 'x', replyTo: 999999 }, 400)
    ;({ messages } = await call(chat('b'), 'b'))
    assert.equal(messages[1].reply_name, 'A')
    assert.equal(messages[1].reply_body, 'Hello there')

    // Read receipt: B has opened the thread, so A sees the first message as seen.
    ;({ messages } = await thread())
    assert.equal(messages[0].seen, true)

    // Photo: only the owner's "message" image can be attached, and only participants can open it.
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
    const { path } = await call('images', 'a', 'POST', { content: png, purpose: 'message' }, 201)
    await call(chat('b'), 'b', 'POST', { attachment: { kind: 'image', path } }, 400)
    await call(chat('a'), 'a', 'POST', { attachment: { kind: 'image', path } })
    const imageId = path.split('/').at(-1)
    await call('images/' + imageId, 'b')
    await call('images/' + imageId, 'c', 'GET', undefined, 404)

    // GIF: only GIPHY media URLs are accepted.
    await call(chat('a'), 'a', 'POST', { attachment: { kind: 'gif', path: 'https://evil.example/x.gif' } }, 400)
    await call(chat('a'), 'a', 'POST', { attachment: { kind: 'gif', path: 'https://media1.giphy.com/media/abc/200.gif' } })
    await call('messages/gifs', 'a', 'GET', undefined, 503)
    const giphy = context.mock.method(globalThis, 'fetch', async url => {
      assert.match(String(url), /api\.giphy\.com\/v1\/gifs\/search.*q=hello/)
      return Response.json({ data: [
        { id: '1', title: 'wave', images: { fixed_height: { url: 'https://media2.giphy.com/media/1/200.gif' } } },
        { id: '2', title: 'bad', images: { fixed_height: { url: 'https://evil.example/2.gif' } } },
      ] })
    })
    try {
      const { gifs } = await call('messages/gifs?q=hello', 'a', 'GET', undefined, 200, { GIPHY_API_KEY: 'test-key' })
      assert.deepEqual(gifs.map(gif => gif.id), ['1'])
    } finally { giphy.mock.restore() }

    // Reactions: one per person, replaceable and removable.
    await call(chat('b', 'react'), 'b', 'POST', { message: first.id, emoji: '❤️' })
    await call(chat('a', 'react'), 'a', 'POST', { message: first.id, emoji: '❤️' })
    await call(chat('b', 'react'), 'b', 'POST', { message: first.id, emoji: '💀' }, 400)
    ;({ messages } = await thread())
    assert.deepEqual(messages[0].reactions, [{ emoji: '❤️', count: 2, mine: true }])
    await call(chat('a', 'react'), 'a', 'POST', { message: first.id, emoji: null })
    ;({ messages } = await thread())
    assert.deepEqual(messages[0].reactions, [{ emoji: '❤️', count: 1, mine: false }])

    // Edit: sender only, within 15 minutes.
    await call(chat('b', 'edit'), 'b', 'POST', { message: first.id, body: 'Hijacked' }, 409)
    await call(chat('a', 'edit'), 'a', 'POST', { message: first.id, body: 'Hello there, edited' })
    await DB.prepare("UPDATE messages SET sent='2000-01-01 00:00:00' WHERE id=?").bind(first.id).run()
    await call(chat('a', 'edit'), 'a', 'POST', { message: first.id, body: 'Too late' }, 409)
    ;({ messages } = await thread())
    assert.equal(messages[0].body, 'Hello there, edited')
    assert.equal(messages[0].edited, true)

    // Delete for everyone: body, attachment and reactions disappear; the photo is no longer shared.
    const photo = messages.find(message => message.attachment === path)
    await call(chat('b', 'delete'), 'b', 'POST', { message: photo.id }, 404)
    await call(chat('a', 'delete'), 'a', 'POST', { message: photo.id })
    await call(chat('a', 'delete'), 'a', 'POST', { message: first.id })
    ;({ messages } = await call(chat('b'), 'b'))
    const deleted = messages.find(message => message.id === first.id)
    assert.equal(deleted.deleted, true)
    assert.equal(deleted.body, '')
    assert.deepEqual(deleted.reactions, [])
    assert.equal(messages.find(message => message.id === photo.id).attachment, null)
    assert.equal(messages[1].reply_body, 'Deleted message')
    await call('images/' + imageId, 'b', 'GET', undefined, 404)
  } finally { await DB.close() }
})
