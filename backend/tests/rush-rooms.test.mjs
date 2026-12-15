import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { Server } from 'socket.io'
import { io as connect } from 'socket.io-client'
import { attachRushRooms } from '../rush-rooms.mjs'

// Students are identified by the realtime server's own authentication; here a stand-in sets socket.data.student.
async function setup() {
  const server = createServer(), sockets = new Server(server, { transports: ['websocket'] })
  sockets.use((socket, next) => { socket.data.student = socket.handshake.auth.student; next() })
  const races = attachRushRooms(sockets, { nameOf: async id => ({ a: 'Asha', b: 'Ravi', c: 'Chitra' })[id] })
  server.listen(0, '127.0.0.1'); await once(server, 'listening')
  const url = 'http://127.0.0.1:' + server.address().port
  const clients = []
  const client = async student => { const c = connect(url, { transports: ['websocket'], auth: { student } }); clients.push(c); await once(c, 'connect'); return c }
  const ask = (c, event, data) => new Promise(resolve => c.emit(event, data, resolve))
  return { client, ask, races, close: () => { for (const c of clients) c.close(); races.close(); sockets.close(); server.close() } }
}

test('two students race with a shared code; progress is relayed and cleaned; strangers and late joiners are refused', async () => {
  const { client, ask, races, close } = await setup()
  try {
    const asha = await client('a'), ravi = await client('b'), chitra = await client('c')
    assert.match((await ask(asha, 'rush:create', { level: 'nope', mode: 'easy' })).error, /level/)
    assert.match((await ask(asha, 'rush:create', { level: 'identity', mode: 'training' })).error, /level/)
    const { room } = await ask(asha, 'rush:create', { level: 'identity', mode: 'medium' })
    assert.match(room.code, /^[A-Z2-9]{5}$/)
    assert.deepEqual(room.players.map(p => p.name), ['Asha'])
    assert.match((await ask(ravi, 'rush:join', { code: 'ZZZZZ' })).error, /No race/)
    assert.match((await ask(asha, 'rush:start')).error, /Wait/)
    const lobby = once(asha, 'rush:room')
    const joined = await ask(ravi, 'rush:join', { code: room.code.toLowerCase() })
    assert.deepEqual(joined.room.players.map(p => p.name), ['Asha', 'Ravi'])
    assert.equal((await lobby)[0].players.length, 2)
    assert.match((await ask(chitra, 'rush:join', { code: room.code })).error, /two players/)
    assert.match((await ask(ravi, 'rush:start')).error, /Only/)
    const started = [once(asha, 'rush:start'), once(ravi, 'rush:start')]
    assert.ok((await ask(asha, 'rush:start')).ok)
    const [[a], [b]] = await Promise.all(started)
    assert.deepEqual(a, b, 'both get the same level, mode and seed')
    assert.equal(a.level, 'identity')
    assert.match((await ask(chitra, 'rush:join', { code: room.code })).error, /already started|two players/)
    const progress = once(ravi, 'rush:progress')
    asha.emit('rush:progress', { phase: 'walls', at: 13, walls: 2, score: 520, lane: 7, lives: 2, evil: '<script>' })
    const [p] = await progress
    assert.deepEqual(p, { id: 'a', phase: 'walls', at: 13, walls: 2, score: 520, lane: 0, lives: 2, stumble: false })
    const finish = once(asha, 'rush:finish')
    ravi.emit('rush:finish', { score: 900, done: true, walls: 3 })
    assert.deepEqual((await finish)[0], { id: 'b', score: 900, done: true, walls: 3 })
    const left = once(asha, 'rush:left')
    ravi.close()
    assert.equal((await left)[0].id, 'b')
    asha.emit('rush:leave')
    await new Promise(r => setTimeout(r, 50))
    assert.equal(races.rooms.size, 0, 'empty rooms are removed')
  } finally { close() }
})
