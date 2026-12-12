import { pathToFileURL } from 'node:url'
import { Queue, Worker } from 'bullmq'
import { connectDatabase } from './database.mjs'
import { ingestOpportunities } from './opportunity-ingestion.mjs'
import { maintainOpportunityAlerts } from './opportunities.js'
import { indexProfile } from './collaboration.js'
import { redisConnection } from './redis.mjs'
import { drainMessageOutbox, outboxChannel } from './message-outbox.mjs'
import { deliverDigests } from './notification-delivery.mjs'

const minute = 60_000
const queueName = 'campus-maintenance'

function scheduledMinutes(raw, fallback) {
  const minutes = Number(raw)
  return Number.isSafeInteger(minutes) && minutes >= 5 && minutes <= 10_080 ? minutes : fallback
}

export function backgroundQueue(connection, env) {
  return new Queue(queueName, { connection, prefix: env.REDIS_QUEUE_PREFIX || 'campus' })
}

export async function runBackgroundJob(db, env, name, data = {}, publishDigest) {
  switch (name) {
    case 'opportunity-import': {
      const reuseWindow = Math.floor(scheduledMinutes(env.OPPORTUNITY_IMPORT_MINUTES, 360) * .9)
      const results = await ingestOpportunities(db, env, { successWithinMinutes: reuseWindow })
      if (results.some(result => result.status === 'failed')) throw new Error('One or more configured opportunity sources failed.')
      return { sourcesProcessed: results.length }
    }
    case 'opportunity-reminders':
      await maintainOpportunityAlerts(db)
      if (publishDigest) await deliverDigests(db, publishDigest)
      return
    case 'cleanup-expired': {
      const now = Math.floor(Date.now() / 1000)
      await db.prepare('DELETE FROM account_sessions WHERE expires<=?').bind(now).run()
      await db.prepare('DELETE FROM auth_limits WHERE expires<=?').bind(now).run()
      return
    }
    case 'profile-index': {
      if (!env.MATCHING_SERVICE_URL || !env.MATCHING_SERVICE_TOKEN) return
      const profile = await db.prepare("SELECT details FROM profiles WHERE id=? AND details::jsonb ->> 'matching'='yes'").bind(data.student).first()
      if (profile) await indexProfile(env, JSON.parse(profile.details))
      return
    }
    default:
      throw new Error('Unknown background job.')
  }
}

export function startBackgroundWorker(db, env) {
  const producer = redisConnection(env.REDIS_URL, { worker: true })
  const consumer = redisConnection(env.REDIS_URL, { worker: true })
  const delivery = redisConnection(env.REDIS_URL)
  const prefix = env.REDIS_QUEUE_PREFIX || 'campus'
  const queue = backgroundQueue(producer, env)
  async function publish(recipients, type) {
    if (!await delivery.publish(outboxChannel(prefix), JSON.stringify({ recipients, type }))) throw new Error('No web instance is listening.')
  }
  const worker = new Worker(queueName, job => runBackgroundJob(db, env, job.name, job.data, publish), { connection: consumer, prefix, concurrency: 2 })
  worker.on('error', () => console.warn('Background worker connection interrupted.'))
  worker.on('failed', job => console.warn('Background job failed:', job?.name ?? 'unknown'))
  const schedules = [
    ['opportunity-import', scheduledMinutes(env.OPPORTUNITY_IMPORT_MINUTES, 360), 5],
    ['opportunity-reminders', scheduledMinutes(env.OPPORTUNITY_REMINDER_MINUTES, 15), 1],
    ['cleanup-expired', scheduledMinutes(env.MAINTENANCE_CLEANUP_MINUTES, 1440), 10],
  ]
  const register = () => Promise.all(schedules.map(([name, minutes, priority]) => queue.upsertJobScheduler(name, { every: minutes * minute }, {
    name,
    data: {},
    opts: {
      priority, attempts: 4, backoff: { type: 'exponential', delay: 30_000 },
      removeOnComplete: { count: 100 }, removeOnFail: { age: 7 * 24 * 3600, count: 250 },
    },
  })))
  const ready = register()
  // Free Redis plans keep data only in memory and may restart, which erases the schedules.
  // Re-registering is idempotent, so restore them every 30 minutes.
  const restoreTimer = setInterval(() => register().catch(() => console.warn('Background schedules could not be restored.')), 30 * minute)
  restoreTimer.unref()
  let dispatch = null
  const outboxTimer = setInterval(() => {
    if (dispatch || delivery.status !== 'ready') return
    dispatch = drainMessageOutbox(db, recipients => publish(recipients, 'messages'))
      .catch(() => console.warn('Message outbox delivery deferred.'))
      .finally(() => { dispatch = null })
  }, 1000)
  outboxTimer.unref()
  return {
    ready,
    queue,
    async close() {
      clearInterval(outboxTimer)
      clearInterval(restoreTimer)
      await dispatch
      delivery.disconnect()
      try { await worker.close() }
      finally {
        try { await queue.close() }
        finally {
          producer.disconnect()
          consumer.disconnect()
        }
      }
    },
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.env.REDIS_URL) throw new Error('Set REDIS_URL to run the background worker.')
  const db = await connectDatabase(process.env.DATABASE_URL)
  const worker = startBackgroundWorker(db, process.env)
  let stopping = false
  async function stop() {
    if (stopping) return
    stopping = true
    try { await worker.close() }
    finally { await db.close() }
  }
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => {
    const deadline = setTimeout(() => process.exit(1), 60_000)
    deadline.unref()
    stop().catch(() => { process.exitCode = 1 }).finally(() => clearTimeout(deadline))
  })
  try {
    await worker.ready
    if (!stopping) console.log('Campus Commons background schedules registered.')
  } catch {
    if (!stopping) {
      console.error('Could not register background schedules.')
      process.exitCode = 1
      await stop()
    }
  }
}
