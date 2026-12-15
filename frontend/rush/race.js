// Online races: connects to Campus Commons' realtime server (the same signed-in connection the site uses for
// messages) and wraps the race events. The game decides what to show; this only talks to the server.
export function createRace({ api, session, on }) {
  let socket = null, connecting = null
  const connect = () => connecting ||= (async () => {
    const { io } = await import('/vendor/socket.io.js')
    socket = io(session?.socketOrigin || undefined, {
      transports: ['websocket'], forceNew: true, reconnectionAttempts: 3,
      auth: callback => api('socket-ticket').then(callback).catch(() => callback({})),
    })
    for (const event of ['room', 'start', 'progress', 'finish', 'left']) socket.on('rush:' + event, data => on[event]?.(data))
    socket.on('disconnect', () => on.disconnect?.())
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Could not reach the race server. Check your connection and try again.')), 8000)
      socket.once('connect', () => { clearTimeout(timer); resolve() })
      socket.once('connect_error', () => { clearTimeout(timer); reject(new Error('Sign in again to race online.')) })
    })
    return socket
  })().catch(error => { connecting = null; socket?.close(); socket = null; throw error })
  const ask = async (event, data) => {
    await connect()
    const reply = await new Promise(resolve => socket.emit(event, data, resolve))
    if (reply?.error) throw new Error(reply.error)
    return reply
  }
  return {
    get me() { return socket?.id },
    create: (level, mode) => ask('rush:create', { level, mode }).then(r => r.room),
    join: code => ask('rush:join', { code }).then(r => r.room),
    start: () => ask('rush:start'),
    progress: data => socket?.emit('rush:progress', data),
    finish: data => socket?.emit('rush:finish', data),
    leave: () => socket?.emit('rush:leave'),
    close: () => { socket?.close(); socket = null; connecting = null },
  }
}

// Same seed + same keys = same random numbers, so both racers see identical passages and pieces.
export function seededRandom(seed, ...keys) {
  let h = seed >>> 0
  for (const key of keys.join('|')) h = Math.imul(h ^ key.charCodeAt(0), 2654435761) >>> 0
  return () => {
    h = (h + 0x6D2B79F5) >>> 0
    let t = h
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
