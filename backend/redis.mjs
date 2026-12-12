import Redis from 'ioredis'
import { createHash, randomUUID } from 'node:crypto'

export function redisConnection(url, { worker = false } = {}) {
  const connection = new Redis(url, worker ? { maxRetriesPerRequest: null } : {
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
    commandTimeout: 1000,
  })
  connection.on('error', () => {
    // Status and operation failures are reported without logging the connection URL.
  })
  return connection
}

export async function redisHealth(connection) {
  if (!connection) return 'disabled'
  try {
    return await connection.ping() === 'PONG' ? 'ready' : 'unavailable'
  } catch {
    return 'unavailable'
  }
}

export function realtimePresence(connection) {
  const key = student => 'campus:presence:' + student
  return {
    async touch(student, socket) {
      if (!connection) return
      const now = Date.now()
      await connection.multi().zremrangebyscore(key(student), '-inf', now)
        .zadd(key(student), now + 60_000, socket).expire(key(student), 60).exec().catch(() => {})
    },
    async remove(student, socket) {
      if (connection) await connection.zrem(key(student), socket).catch(() => {})
    },
    async online(student) {
      if (!connection) return false
      return await connection.zcount(key(student), '(' + Date.now(), '+inf').then(count => count > 0, () => false)
    },
  }
}

export function profileCache(connection) {
  const key = id => 'campus:profile:' + createHash('sha256').update(id).digest('hex')
  return {
    async read(id, load) {
      const base = key(id)
      let version
      try {
        version = await connection.get(base + ':version') || '0'
        const cached = await connection.get(base + ':' + version)
        if (cached) return JSON.parse(cached)
      } catch { return load() }
      const value = await load()
      if (value) await connection.set(base + ':' + version, JSON.stringify(value), 'EX', 60).catch(() => {})
      return value
    },
    async invalidate(id) {
      await connection.set(key(id) + ':version', randomUUID(), 'EX', 120).catch(() => {})
    },
  }
}

const increment = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
return {count, redis.call('PTTL', KEYS[1])}
`

export async function writeRateLimit(connection, student, pathname, method) {
  if (!connection || method !== 'POST') return 0
  const rule = pathname === '/api/posts' ? ['posts', 10, 60]
    : /^\/api\/messages\/[^/]+$/.test(pathname) ? ['messages', 60, 60]
    : /^\/api\/messages\/[^/]+\/typing$/.test(pathname) ? ['typing', 30, 60]
    : pathname === '/api/opportunities' ? ['opportunities', 10, 3600] : null
  if (!rule) return 0
  const [scope, limit, seconds] = rule
  try {
    const [count, remaining] = await connection.eval(increment, 1, `campus:rate:${scope}:${student}`, seconds * 1000)
    return count > limit ? Math.max(1, Math.ceil(remaining / 1000)) : 0
  } catch {
    // Redis is optional. Existing account and AI limits are independent.
    return 0
  }
}
