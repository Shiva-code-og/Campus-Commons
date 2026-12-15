// Online Git Rush races between two students. The server only matches players with a short code, starts both
// at the same moment with the same random seed (so both see the same passages), and relays live progress.
// Each player's own score is still checked and saved through PUT /api/git-rush/run, never through here.
let rules
try { rules = await import('../frontend/rush/levels.js') }
catch { rules = await import('../frontend/dist/rush/levels.js') }
const { LEVELS, MODES } = rules

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const CODE = /^[A-HJ-NP-Z2-9]{5}$/
const RACE_MODES = new Set(['easy', 'medium', 'hard'])
const int = (value, max) => Number.isInteger(value) && value >= 0 && value <= max ? value : 0

export function attachRushRooms(io, { nameOf = async () => 'Student' } = {}) {
  const rooms = new Map()
  const roomOf = socket => socket.data.rushRoom && rooms.get(socket.data.rushRoom)
  const channel = code => 'rush:' + code
  const view = room => ({ code: room.code, level: room.level, mode: room.mode, host: room.host, started: room.started,
    players: [...room.players].map(([id, player]) => ({ id, name: player.name })) })
  const newCode = () => {
    let code
    do code = Array.from({ length: 5 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join('')
    while (rooms.has(code))
    return code
  }
  function leave(socket) {
    const room = roomOf(socket)
    const code = socket.data.rushRoom
    socket.data.rushRoom = null
    if (!code) return
    socket.leave(channel(code))
    if (!room) return
    room.players.delete(socket.data.student)
    if (!room.players.size) { rooms.delete(code); return }
    if (room.host === socket.data.student) room.host = [...room.players.keys()][0]
    io.to(channel(code)).emit('rush:left', { id: socket.data.student })
    io.to(channel(code)).emit('rush:room', view(room))
  }

  io.on('connection', socket => {
    let lastProgress = 0
    const reply = (ack, value) => { if (typeof ack === 'function') ack(value) }
    socket.on('rush:create', async (input, ack) => {
      const level = input?.level, mode = input?.mode
      if (!LEVELS.some(item => item.id === level) || !RACE_MODES.has(mode) || !MODES[mode]) return reply(ack, { error: 'Choose a level and a difficulty.' })
      leave(socket)
      const code = newCode()
      const room = { code, host: socket.data.student, level, mode, seed: Math.floor(Math.random() * 2 ** 31), started: false, created: Date.now(), players: new Map() }
      room.players.set(socket.data.student, { name: await nameOf(socket.data.student) })
      rooms.set(code, room)
      socket.join(channel(code)); socket.data.rushRoom = code
      reply(ack, { room: view(room) })
    })
    socket.on('rush:join', async (input, ack) => {
      const code = String(input?.code || '').trim().toUpperCase()
      const room = CODE.test(code) && rooms.get(code)
      if (!room) return reply(ack, { error: 'No race with that code. Check it and try again.' })
      if (room.started) return reply(ack, { error: 'That race has already started.' })
      if (room.players.size >= 2 && !room.players.has(socket.data.student)) return reply(ack, { error: 'That race already has two players.' })
      if (socket.data.rushRoom !== code) leave(socket)
      room.players.set(socket.data.student, { name: await nameOf(socket.data.student) })
      socket.join(channel(code)); socket.data.rushRoom = code
      reply(ack, { room: view(room) })
      io.to(channel(code)).emit('rush:room', view(room))
    })
    socket.on('rush:start', (input, ack) => {
      const room = roomOf(socket)
      if (!room || room.host !== socket.data.student) return reply(ack, { error: 'Only the player who made the race can start it.' })
      if (room.players.size < 2) return reply(ack, { error: 'Wait for your friend to join.' })
      room.started = true
      io.to(channel(room.code)).emit('rush:start', { level: room.level, mode: room.mode, seed: room.seed, delay: 1500 })
      reply(ack, { ok: true })
    })
    socket.on('rush:progress', input => {
      const room = roomOf(socket), now = Date.now()
      if (!room?.started || now - lastProgress < 90) return
      lastProgress = now
      socket.to(channel(room.code)).volatile.emit('rush:progress', {
        id: socket.data.student, phase: input?.phase === 'walls' ? 'walls' : 'build', at: int(input?.at, 500), walls: int(input?.walls, 500),
        score: int(input?.score, 1e6), lane: int(input?.lane, 3), lives: int(input?.lives, 9), stumble: input?.stumble === true,
      })
    })
    socket.on('rush:finish', input => {
      const room = roomOf(socket)
      if (!room?.started) return
      socket.to(channel(room.code)).emit('rush:finish', { id: socket.data.student, score: int(input?.score, 1e6), done: input?.done === true, walls: int(input?.walls, 500) })
    })
    socket.on('rush:leave', () => leave(socket))
    socket.on('disconnect', () => leave(socket))
  })
  const sweep = setInterval(() => { for (const [code, room] of rooms) if (Date.now() - room.created > 3 * 3600_000) rooms.delete(code) }, 600_000)
  sweep.unref?.()
  return { rooms, close: () => clearInterval(sweep) }
}
