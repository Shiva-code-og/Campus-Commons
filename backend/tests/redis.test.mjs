import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { createAdapter } from '@socket.io/redis-adapter'
import { QueueEvents } from 'bullmq'
import { io } from 'socket.io-client'
import { startBackgroundWorker } from '../background-worker.mjs'
import { campusRealtime } from '../realtime.mjs'
import { outboxChannel } from '../message-outbox.mjs'
import { profileCache, redisConnection, redisHealth, realtimePresence, writeRateLimit } from '../redis.mjs'
import { testDatabase } from './database.mjs'

const url = process.env.CAMPUS_TEST_REDIS_URL

test('Redis runs recurring jobs, retries imports and shares realtime events across instances', { skip: !url, timeout: 35_000 }, async context => {
  const namespace = 'campus-test-' + crypto.randomUUID()
  const db = await testDatabase()
  let calls = 0
  context.mock.method(globalThis, 'fetch', async address => {
    assert.equal(new URL(address).hostname, 'boards-api.greenhouse.io')
    return ++calls === 1 ? new Response(null, { status: 503 }) : Response.json({
      jobs: [{ title: 'Research intern', absolute_url: 'https://example.org/intern', location: { name: 'Remote' } }],
    })
  })
  const env = { REDIS_URL: url, REDIS_QUEUE_PREFIX: namespace, OPPORTUNITY_GREENHOUSE_BOARDS: 'demo=Demo employer' }
  const background = startBackgroundWorker(db, env)
  const listener = redisConnection(url, { worker: true })
  const events = new QueueEvents(background.queue.name, { connection: listener, prefix: namespace })
  const limiter = redisConnection(url, { worker: true })
  const subscriber = redisConnection(url, { worker: true })
  const nodes = []
  let client
  try {
    await background.ready
    await events.waitUntilReady()
    assert.equal(await background.queue.getJobSchedulersCount(), 3)
    const submitted = await background.queue.add('opportunity-import', {}, {
      jobId: 'import-test', attempts: 3, backoff: { type: 'exponential', delay: 100 },
    })
    await submitted.waitUntilFinished(events, 12_000)
    const counts = await db.prepare('SELECT COUNT(*)::int AS total FROM opportunities').bind().first()
    assert.equal(counts.total, 1)
    assert.ok(calls >= 2)

    const [studentA, studentB] = [namespace + '-a', namespace + '-b']
    const channel = outboxChannel(namespace)
    await subscriber.subscribe(channel)
    await db.prepare('INSERT INTO profiles VALUES (?,?,?,?,?,?)').bind(studentA, 'Student', 'College', 'CS', '2nd year', '{}').run()
    const message = await db.prepare('INSERT INTO messages(thread,sender,body) VALUES (?,?,?) RETURNING id')
      .bind(`direct:${studentA}:${studentB}`, studentA, 'Queued message').first()
    const outboxDelivery = once(subscriber, 'message', { signal: AbortSignal.timeout(5000) })
    await db.prepare('INSERT INTO message_outbox(message) VALUES (?)').bind(message.id).run()
    const [receivedChannel, packet] = await outboxDelivery
    assert.equal(receivedChannel, channel)
    assert.deepEqual(JSON.parse(packet), { recipients: [studentA, studentB], type: 'messages' })
    const writes = await Promise.all(Array.from({ length: 11 }, () => writeRateLimit(limiter, studentA, '/api/posts', 'POST')))
    assert.equal(writes.filter(Boolean).length, 1)
    assert.equal(await writeRateLimit(limiter, studentB, '/api/posts', 'POST'), 0)
    assert.equal(await redisHealth(limiter), 'ready')
    const presence = realtimePresence(limiter)
    await presence.touch(studentA, 'first-tab')
    await presence.touch(studentA, 'second-tab')
    await presence.remove(studentA, 'first-tab')
    assert.equal(await presence.online(studentA), true)
    await presence.remove(studentA, 'second-tab')
    assert.equal(await presence.online(studentA), false)
    const cache = profileCache(limiter)
    assert.deepEqual(await cache.read(studentA, () => ({ name: 'Original' })), { name: 'Original' })
    assert.deepEqual(await cache.read(studentA, () => assert.fail('cache miss')), { name: 'Original' })
    await cache.invalidate(studentA)
    assert.deepEqual(await cache.read(studentA, () => ({ name: 'Updated' })), { name: 'Updated' })

    for (let i = 0; i < 2; i++) {
      const pub = redisConnection(url, { worker: true })
      const sub = redisConnection(url, { worker: true })
      await Promise.all([pub.ping(), sub.ping()])
      const server = createServer()
      const origins = new Set()
      const realtime = campusRealtime(server, {
        origins,
        account: { activeSession: async () => ({ id: studentA, expires: Math.floor(Date.now() / 1000) + 30 }) },
        hasProfile: async () => true,
        adapter: createAdapter(pub, sub, { key: namespace }),
        ticketSecret: namespace,
      })
      nodes.push({ realtime, pub, sub })
      server.listen(0, '127.0.0.1')
      await once(server, 'listening')
      const origin = 'http://127.0.0.1:' + server.address().port
      origins.add(origin)
      nodes[i].origin = origin
    }
    const fingerprint = 'a'.repeat(64)
    client = io(nodes[1].origin, {
      transports: ['websocket'], reconnection: false, autoConnect: false,
      auth: { ticket: nodes[0].realtime.ticket(fingerprint) }, extraHeaders: { Origin: nodes[1].origin },
    })
    const connected = once(client, 'connect', { signal: AbortSignal.timeout(4000) })
    client.connect()
    await connected
    const delivery = once(client, 'workspace-update', { signal: AbortSignal.timeout(4000) })
    nodes[0].realtime.emitUpdate([studentA], 'messages')
    assert.deepEqual(await delivery, ['messages'])
    const revoked = once(client, 'disconnect', { signal: AbortSignal.timeout(4000) })
    nodes[0].realtime.disconnectSession(fingerprint)
    await revoked
    limiter.disconnect()
    assert.equal(await redisHealth(limiter), 'unavailable')
    assert.equal(await writeRateLimit(limiter, studentA, '/api/posts', 'POST'), 0)
  } finally {
    client?.close()
    for (const node of nodes) {
      await node.realtime.close()
      node.pub.disconnect()
      node.sub.disconnect()
    }
    await events.close()
    listener.disconnect()
    subscriber.disconnect()
    await background.close()
    // The fixture uses a unique namespace, so it can remove only its own test jobs.
    const cleanup = redisConnection(url, { worker: true })
    try {
      const keys = await cleanup.keys(namespace + ':*')
      if (keys.length) await cleanup.unlink(...keys)
      await cleanup.unlink('campus:rate:posts:' + namespace + '-a', 'campus:rate:posts:' + namespace + '-b')
    } finally { cleanup.disconnect() }
    limiter.disconnect()
    await db.close()
  }
})
