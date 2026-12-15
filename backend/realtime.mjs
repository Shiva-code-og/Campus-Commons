import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { Server } from 'socket.io'
import { attachRushRooms } from './rush-rooms.mjs'

export function campusRealtime(server, { origins, account, hasProfile, adapter, ticketSecret, presence, nameOf }) {
  const key = ticketSecret || randomBytes(32)
  const sign = text => createHmac('sha256', key).update(text).digest('base64url')
  const io = new Server(server, { serveClient: false, transports: ['websocket'] })
  if (adapter) io.adapter(adapter)
  const sessionRoom = fingerprint => 'session:' + fingerprint

  function ticket(fingerprint) {
    const text = Buffer.from(JSON.stringify({ session: fingerprint, expires: Date.now() + 35_000 })).toString('base64url')
    return text + '.' + sign(text)
  }
  function readTicket(value) {
    if (typeof value !== 'string' || value.length >= 384) return null
    const [text, signature, extra] = value.split('.')
    if (!text || extra !== undefined || !/^[A-Za-z0-9_-]{43}$/.test(signature)) return null
    if (!timingSafeEqual(Buffer.from(signature), Buffer.from(sign(text)))) return null
    const { session, expires } = JSON.parse(Buffer.from(text, 'base64url').toString())
    return Date.now() < expires ? session : null
  }

  io.use(async (socket, next) => {
    try {
      const fingerprint = origins.has(socket.request.headers.origin) && readTicket(socket.handshake.auth?.ticket)
      const session = fingerprint && await account.activeSession(fingerprint)
      if (session && await hasProfile(session.id)) {
        const current = await account.activeSession(fingerprint)
        if (current) {
          socket.data = { student: current.id, fingerprint, expires: Number(current.expires) * 1000 }
          return next()
        }
      }
    } catch (error) {
      console.warn('Realtime authentication failed:', error.name)
    }
    next(new Error('Sign in to the workspace.'))
  })
  io.on('connection', socket => {
    socket.join([socket.data.student, sessionRoom(socket.data.fingerprint)])
    const touch = () => presence?.touch(socket.data.student, socket.id)
    touch()
    const heartbeat = setInterval(touch, 20_000)
    heartbeat.unref()
    const expiry = setTimeout(() => socket.disconnect(true), Math.max(0, socket.data.expires - Date.now()))
    expiry.unref()
    socket.once('disconnect', () => {
      clearTimeout(expiry)
      clearInterval(heartbeat)
      presence?.remove(socket.data.student, socket.id)
    })
  })
  const races = attachRushRooms(io, { nameOf })
  return {
    ticket,
    disconnectSession: fingerprint => io.in(sessionRoom(fingerprint)).disconnectSockets(true),
    disconnectStudent: student => io.in(student).disconnectSockets(true),
    emitUpdate: (students, type) => io.to(students).emit('workspace-update', type),
    emitLocalUpdate: (students, type) => io.local.to(students).emit('workspace-update', type),
    emitTyping: (students, detail) => io.to(students).volatile.emit('conversation-typing', detail),
    close: () => { races.close(); io.close() },
  }
}
