import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { io } from 'socket.io-client'
import { accounts } from '../accounts.mjs'
import { campusRealtime } from '../realtime.mjs'
import { testDatabase } from './database.mjs'

test('realtime delivers only to recipients and disconnects revoked or expired sessions', async () => {
  const db = await testDatabase()
  const account = accounts(db)
  const server = createServer()
  const origins = new Set()
  const clients = []
  const realtime = campusRealtime(server, {
    origins,
    account,
    hasProfile: student => db.prepare('SELECT id FROM profiles WHERE id=?').bind(student).first(),
  })

  try {
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const origin = 'http://127.0.0.1:' + server.address().port
    origins.add(origin)
    const sign = (action, name, cookie) => account.handle(new Request(origin + '/account/' + action, {
      method: 'POST',
      headers: { origin, cookie: cookie || '' },
      body: action === 'sign-out' ? undefined : new URLSearchParams({
        email: name + '@campus.example', password: 'temporary test password',
      }),
    }), action, 'fixture')
    async function createStudent(name) {
      const response = await sign('sign-up', name)
      assert.equal(response.status, 200)
      const cookie = response.headers.get('set-cookie')
      const id = await account.identity(cookie)
      await db.prepare('INSERT INTO profiles VALUES (?,?,?,?,?,?)').bind(id, name, 'College', 'Engineering', '2nd year', '{}').run()
      return { id, cookie, session: account.sessionFingerprint(cookie) }
    }
    function connect(ticket, from = origin) {
      const client = io(origin, {
        transports: ['websocket'], auth: { ticket }, extraHeaders: { Origin: from },
        reconnection: false, autoConnect: false, timeout: 3000,
      })
      clients.push(client)
      const connected = new Promise((resolve, reject) => {
        client.once('connect', () => resolve(client))
        client.once('connect_error', reject)
      })
      client.connect()
      return connected
    }
    const alice = await createStudent('alice')
    const ben = await createStudent('ben')
    const secondCookie = (await sign('sign-in', 'alice')).headers.get('set-cookie')
    const second = account.sessionFingerprint(secondCookie)
    const expiredTicket = realtime.ticket(alice.session)
    const firstClient = await connect(expiredTicket)
    const secondClient = await connect(realtime.ticket(second))
    const benClient = await connect(realtime.ticket(ben.session))
    await assert.rejects(connect(expiredTicket, 'https://other.example'), /Sign in/)

    const firstUpdate = once(firstClient, 'workspace-update', { signal: AbortSignal.timeout(3000) })
    const secondUpdate = once(secondClient, 'workspace-update', { signal: AbortSignal.timeout(3000) })
    const receivedByBen = []
    benClient.on('workspace-update', type => receivedByBen.push(type))
    realtime.emitUpdate([alice.id], 'messages')
    assert.deepEqual(await firstUpdate, ['messages'])
    assert.deepEqual(await secondUpdate, ['messages'])
    const benUpdate = once(benClient, 'workspace-update', { signal: AbortSignal.timeout(3000) })
    realtime.emitUpdate([ben.id], 'notifications')
    assert.deepEqual(await benUpdate, ['notifications'])
    assert.deepEqual(receivedByBen, ['notifications'])

    const signedOut = once(firstClient, 'disconnect', { signal: AbortSignal.timeout(3000) })
    assert.equal((await sign('sign-out', 'alice', alice.cookie)).status, 303)
    realtime.disconnectSession(alice.session)
    await signedOut
    assert.equal(secondClient.connected, true)
    await assert.rejects(connect(expiredTicket), /Sign in/)

    const shortCookie = (await sign('sign-in', 'alice')).headers.get('set-cookie')
    const shortSession = account.sessionFingerprint(shortCookie)
    await db.prepare('UPDATE account_sessions SET expires=? WHERE token_hash=?')
      .bind(Math.floor(Date.now() / 1000) + 2, shortSession).run()
    const shortClient = await connect(realtime.ticket(shortSession))
    await once(shortClient, 'disconnect', { signal: AbortSignal.timeout(3500) })
    assert.equal(await account.identity(shortCookie), null)
  } finally {
    for (const client of clients) client.close()
    await realtime.close()
    await db.close()
  }
})
