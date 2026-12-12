import test from 'node:test'
import assert from 'node:assert/strict'
import { api } from '../worker.js'
import { pushService, notificationSummary } from '../push.mjs'
import { testDatabase } from './database.mjs'

test('students subscribe devices, messages and updates are pushed, dead devices are pruned', async () => {
  const DB = await testDatabase()
  const origin = 'https://campus.example'
  const delivered = []
  const push = pushService(DB, { sender: async (subscription, payload, options) => {
    delivered.push({ endpoint: subscription.endpoint, payload: JSON.parse(payload), subject: options.vapidDetails.subject })
    if (subscription.endpoint.endsWith('gone')) throw Object.assign(new Error('Gone'), { statusCode: 410 })
  } })
  const sent = []
  const env = { PUSH: push, sendPush: (students, payload) => sent.push({ students, payload }) }
  const call = async (path, who, method = 'GET', body, expected = 200) => {
    const response = await api(new Request(origin + '/api/' + path, { method, headers: { origin, 'x-campus-account-id': who }, body: body && JSON.stringify(body) }), DB, env)
    const result = await response.json()
    assert.equal(response.status, expected, path + ' ' + JSON.stringify(result))
    return result
  }
  try {
    for (const [id, name] of [['a', 'Asha'], ['b', 'Dev']]) await call('profile', id, 'PUT', { name, college: 'C', branch: 'B', year: '1st year' })
    const { publicKey } = await call('push/key', 'a')
    assert.equal(publicKey, (await call('push/key', 'b')).publicKey, 'one stable key pair')
    assert.equal(publicKey, await pushService(DB).publicKey(), 'key survives restarts')

    await call('push/subscription', 'b', 'POST', { endpoint: 'http://insecure.example/x', keys: { p256dh: 'p', auth: 'a' } }, 400)
    const device = { endpoint: 'https://push.example/device-1', keys: { p256dh: 'BPkey', auth: 'authsecret' } }
    await call('push/subscription', 'b', 'POST', device)

    // Connection request -> readable summary for the push.
    await call('connections/b', 'a', 'POST', { decision: 'request' })
    assert.deepEqual(await notificationSummary(DB, 'b'), { title: 'Campus Commons', body: 'Asha wants to connect with you', url: '/?page=notifications', tag: 'updates' })
    await call('connections/a', 'b', 'POST', { decision: 'accepted' })

    // Direct message -> push to the recipient only, linking to the conversation.
    await call('messages/b?kind=direct', 'a', 'POST', { body: 'Kickoff at 6?' })
    assert.deepEqual(sent.at(-1), { students: ['b'], payload: { title: 'Asha', body: 'Kickoff at 6?', url: '/?page=messages&id=a&kind=direct', tag: 'direct:a:b' } })

    // Delivery goes to every device; gone devices (410) are removed.
    await call('push/subscription', 'b', 'POST', { endpoint: 'https://push.example/gone', keys: { p256dh: 'x', auth: 'y' } })
    assert.equal(await push.send(['b', 'b'], { title: 'Hi', body: 'There', url: 'https://evil.example' }), 1)
    assert.deepEqual(delivered.map(item => item.endpoint).sort(), ['https://push.example/device-1', 'https://push.example/gone'])
    assert.equal(delivered[0].payload.url, '/', 'external links are never pushed')
    assert.equal((await DB.prepare('SELECT COUNT(*)::int AS n FROM push_subscriptions WHERE student=?').bind('b').first()).n, 1)

    await call('push/subscription', 'b', 'DELETE', { endpoint: device.endpoint })
    assert.equal(await push.send(['b'], { title: 'x' }), 0)
  } finally { await DB.close() }
})
