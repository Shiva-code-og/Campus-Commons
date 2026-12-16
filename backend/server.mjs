import { createServer } from 'node:http'
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { Readable } from 'node:stream'
import { campusRealtime } from './realtime.mjs'
import { createAdapter } from '@socket.io/redis-adapter'
import { profileCache, redisConnection, redisHealth, realtimePresence, writeRateLimit } from './redis.mjs'
import { backgroundQueue, startBackgroundWorker } from './background-worker.mjs'
import { outboxChannel } from './message-outbox.mjs'
import { deliverDigests, deliverInstant } from './notification-delivery.mjs'
import { dashboardPath, queueDashboard } from './queue-dashboard.mjs'
import { workspaceStorage } from './workspace-files.mjs'
import { connectDatabase, explainConnectionError } from './database.mjs'
import { accounts } from './accounts.mjs'
import { nodeHeaders } from './http-headers.mjs'
import { pushService, notificationSummary } from './push.mjs'
import { createAiSettings } from './ai-settings.mjs'
import { aiDrafts } from './ai-drafts.mjs'
import { api } from './worker.js'
import { scheduleOpportunityIngestion } from './opportunity-ingestion.mjs'
import { maintainOpportunityAlerts } from './opportunities.js'

const hosted = Boolean(process.env.RENDER_EXTERNAL_URL || process.env.BACKEND_ORIGIN)
const port = Number(process.env.PORT || 4173)
const host = hosted ? '0.0.0.0' : process.env.HOST || '127.0.0.1'
const revision = process.env.RENDER_GIT_COMMIT
const origin = hosted ? httpsOrigin(process.env.RENDER_EXTERNAL_URL || process.env.BACKEND_ORIGIN) : `http://127.0.0.1:${port}`
const deployedFrontend = origin === 'https://campus-commons-1.onrender.com' ? 'https://campus-commons-frontend-nfn4.vercel.app' : ''
const configuredFrontend = process.env.APP_ORIGIN || deployedFrontend
const appOrigin = hosted && configuredFrontend ? httpsOrigin(configuredFrontend) : null
const signupOpen = process.env.PUBLIC_SIGNUP !== 'false'
const origins = new Set(appOrigin ? [origin, appOrigin] : [origin])
const serveFrontend = process.env.SERVE_FRONTEND !== 'false'
function httpsOrigin(value) {
  const url = new URL(value)
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Expected a public HTTPS origin without a path.')
  }
  return url.origin
}
const DB = await connectDatabase(process.env.DATABASE_URL).catch(error => {
  const explanation = explainConnectionError(error)
  if (!explanation) throw error
  console.error(explanation)
  process.exit(1)
})
const storage = workspaceStorage(process.env)
const { REDIS_URL, REALTIME_TICKET_SECRET } = process.env
if (REALTIME_TICKET_SECRET && (!REDIS_URL || REALTIME_TICKET_SECRET.length < 32)) {
  throw new Error('Distributed realtime requires REDIS_URL and a shared ticket secret of at least 32 characters.')
}
const redis = REDIS_URL ? redisConnection(REDIS_URL) : null
const presence = redis ? realtimePresence(redis) : null
const profiles = redis ? profileCache(redis) : null
const jobs = redis ? backgroundQueue(redis, process.env) : null
jobs?.on('error', () => {})
const dashboard = jobs ? queueDashboard(jobs) : null
const isOperator = student => Boolean(student) &&
  String(process.env.PLATFORM_ADMIN_IDS || '').split(',').some(id => id.trim() === student)
// Supabase's publishable key (sb_publishable_…) replaced the legacy anon key; either works. Never use the secret key here.
const supabaseKey = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY
if (supabaseKey?.startsWith('sb_secret_')) throw new Error('Use the Supabase publishable key for Google sign-in, not the secret key.')
const supabaseAuth = process.env.SUPABASE_URL && supabaseKey ? { url: httpsOrigin(process.env.SUPABASE_URL), key: supabaseKey } : null
const push = pushService(DB, { subject: process.env.PUSH_CONTACT || 'mailto:admin@campus-commons.invalid' })
const sendPush = (students, payload) => push.send(students, payload).catch(() => console.warn('Push delivery failed.'))
// Email verification codes via Brevo's free transactional API (300 emails/day). Off unless both settings exist.
const mailer = process.env.BREVO_API_KEY && process.env.EMAIL_FROM ? async (to, code) => {
  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
    headers: { 'api-key': process.env.BREVO_API_KEY, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      sender: { email: process.env.EMAIL_FROM, name: process.env.EMAIL_FROM_NAME || 'Campus Commons' }, to: [{ email: to }],
      subject: `${code} is your Campus Commons code`,
      textContent: `Your Campus Commons verification code is ${code}. It expires in 15 minutes. If you didn't sign up, ignore this email.`,
      htmlContent: `<div style="font-family:Arial,sans-serif;max-width:420px;margin:auto;padding:24px;color:#161a27">
        <h2 style="margin:0 0 12px">Verify your email</h2><p>Enter this code in Campus Commons:</p>
        <p style="font-size:32px;font-weight:700;letter-spacing:8px;background:#eceffd;color:#3d4fd1;padding:14px;text-align:center;border-radius:12px">${code}</p>
        <p style="color:#5a6072;font-size:13px">It expires in 15 minutes. If you didn't create an account, you can ignore this email.</p></div>`,
    }),
  })
  if (!response.ok) throw new Error('Email delivery failed: ' + response.status)
} : null
const account = accounts(DB, { signupOpen, publicOrigin: appOrigin || origin, supabase: supabaseAuth, mailer })
const aiSettings = createAiSettings(process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite')
const drafts = aiDrafts()
const contentTypes = new Map([
  ['/', 'text/html'], ['/styles.css', 'text/css'], ['/favicon.svg', 'image/svg+xml'], ['/privacy.html', 'text/html'], ['/manifest.webmanifest', 'application/manifest+json'], ['/sw.js', 'text/javascript'],
  ...['icon-192.png', 'icon-512.png', 'maskable-512.png', 'apple-touch-icon.png'].map(icon => ['/icons/' + icon, 'image/png']),
  ['/vendor/inter-latin.woff2', 'font/woff2'],
  ['/landing/rush-build.webp', 'image/webp'], ['/landing/rush-wall.webp', 'image/webp'], ['/landing/og.jpg', 'image/jpeg'],
  ['/rush/assets/runner.glb', 'model/gltf-binary'], ['/rush/assets/props.glb', 'model/gltf-binary'],
  ['/vendor/manrope-latin.woff2', 'font/woff2'],
  ...['client.js', 'collaboration-client.js', 'opportunities-client.js', 'growth-client.js', 'pilot-client.js', 'campuses-client.js', 'git-lab-client.js', 'learn-client.js', 'git-view.js', 'git-words.js', 'icons.js', 'rush-client.js', 'rush/rush.js', 'rush/levels.js', 'landing.js', 'motion.js', 'resume.js', 'vendor/pdf.js', 'vendor/pdf.worker.js', 'vendor/gsap.js', 'vendor/socket.io.js'].map(file => ['/' + file, 'text/javascript']),
])
const staticAssets = new Map()
for (const [path, type] of serveFrontend ? contentTypes : []) {
  const file = new URL('../frontend/dist' + (path === '/' ? '/index.html' : path), import.meta.url)
  staticAssets.set(path, [await readFile(file), type])
}
let stopping = false
const metricsToken = process.env.METRICS_TOKEN
const durationBuckets = [.05,.1,.25,.5,1,2,5,10]
const durations = durationBuckets.map(() => 0)
const requests = new Map()
let requestsTotal = 0
let durationTotal = 0

function reportMetrics(header) {
  const supplied = createHash('sha256').update(header || '').digest()
  const expected = createHash('sha256').update('Bearer ' + (metricsToken || '')).digest()
  if (!metricsToken || !timingSafeEqual(supplied, expected)) return new Response('Not found', { status: 404 })
  const lines = [
    '# TYPE campus_http_requests_total counter',
    ...[...requests].map(([status, count]) => `campus_http_requests_total{status_class="${status}"} ${count}`),
    '# TYPE campus_http_request_duration_seconds histogram',
    ...durationBuckets.map((bound, index) => `campus_http_request_duration_seconds_bucket{le="${bound}"} ${durations[index]}`),
    `campus_http_request_duration_seconds_bucket{le="+Inf"} ${requestsTotal}`,
    `campus_http_request_duration_seconds_count ${requestsTotal}`,
    `campus_http_request_duration_seconds_sum ${durationTotal}`,
  ]
  return new Response(lines.join('\n') + '\n', { headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; version=0.0.4; charset=utf-8' } })
}
async function handle(req) {
  if (!req.url.startsWith('/') || req.url.startsWith('//')) return new Response('Bad request', { status: 400 })
  const requestOrigin = req.headers.origin
  if (!['GET', 'HEAD'].includes(req.method) && !origins.has(requestOrigin)) return new Response('Forbidden', { status: 403 })
  const url = new URL((origins.has(requestOrigin) ? requestOrigin : origin) + req.url)
  if (url.pathname === '/metrics' && req.method === 'GET') return reportMetrics(req.headers.authorization)
  if (url.pathname === '/healthz') {
    if (stopping) return Response.json({ ok: false }, { status: 503, headers: { 'Cache-Control': 'no-store' } })
    try {
      await DB.prepare('SELECT 1 AS ok').bind().first()
      return Response.json({ ok: true, redis: await redisHealth(redis), revision }, { headers: { 'Cache-Control': 'no-store' } })
    } catch {
      return Response.json({ ok: false }, { status: 503, headers: { 'Cache-Control': 'no-store' } })
    }
  }
  if (staticAssets.has(url.pathname) && ['GET', 'HEAD'].includes(req.method)) {
    const [content, type, etag] = staticAssets.get(url.pathname)
    if (req.headers['if-none-match'] === etag) return new Response(null, { status: 304, headers: { ETag: etag, 'Cache-Control': 'no-cache' } })
    return new Response(content, { headers: {
      ETag: etag,
      'Content-Type': /^(text\/|application\/manifest)|svg/.test(type) ? type + '; charset=utf-8' : type,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'self'; img-src 'self' data: https://*.giphy.com; style-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; connect-src 'self'" +
        (hosted ? ' ' + origin.replace(/^https:/, 'wss:') : ' ' + origin.replace(/^http:/, 'ws:')),
    } })
  }
  if (!serveFrontend && url.pathname === '/' && ['GET', 'HEAD'].includes(req.method)) {
    const headers = { 'Cache-Control': 'no-store' }
    if (appOrigin) return new Response(null, { status: 302, headers: { ...headers, Location: appOrigin + '/' } })
    return Response.json({ service: 'Campus Commons API' }, { headers })
  }
  const headers = new Headers(req.headers)
  headers.delete('x-campus-account-id')
  const student = await account.identity(headers.get('cookie'))
  if (student) headers.set('x-campus-account-id', student)
  const options = { method: req.method, headers }
  if (!['GET', 'HEAD'].includes(req.method)) Object.assign(options, { body: Readable.toWeb(req), duplex: 'half' })
  const { MATCHING_SERVICE_URL, MATCHING_SERVICE_TOKEN } = process.env
  const fingerprint = student ? account.sessionFingerprint(headers.get('cookie')) : null
  const personalAi = fingerprint ? aiSettings.forSession(fingerprint, student) : null
  const personalDrafts = fingerprint ? drafts.forSession(fingerprint, student) : null
  const request = new Request(url, options)
  if (url.pathname.startsWith('/account/')) {
    if (url.pathname === '/account/sign-up' && !signupOpen) {
      return new Response('New sign-ups are paused for this pilot.', { status: 403, headers: { 'Cache-Control': 'no-store' } })
    }
    // Behind Vercel the chain is "student, Vercel edge": Vercel overwrites the first entry with the real client,
    // and Render appends the address it received the request from. Rate-limit on both (see accounts.mjs).
    const chain = hosted ? String(req.headers['x-forwarded-for'] || '').split(',').map(part => part.trim()).filter(Boolean) : []
    const ip = { client: chain[0] || req.socket.remoteAddress, edge: chain.at(-1) || req.socket.remoteAddress }
    const response = await account.handle(request, url.pathname.slice('/account/'.length), ip)
    if (student && url.pathname === '/account/sign-out' && response.status === 303) {
      personalAi.clear()
      personalDrafts.clear()
      realtime.disconnectSession(fingerprint)
    }
    // A password reset, or Google taking over an unverified account (it answers 200 only then), ends everything older.
    if ((url.pathname === '/account/recover' && req.method === 'POST' || url.pathname === '/account/google/callback') && response.status === 200) {
      const recovered = await account.identity(response.headers.getSetCookie().find(value => value.startsWith('__Host-campus_session=')))
      if (recovered) {
        aiSettings.clearStudent(recovered)
        drafts.clearStudent(recovered)
        realtime.disconnectStudent(recovered)
      }
    }
    return response
  }
  if (url.pathname === '/api/socket-ticket' && req.method === 'GET') {
    const profile = student && await DB.prepare('SELECT id FROM profiles WHERE id=?').bind(student).first()
    if (!profile) return new Response('Sign in to the workspace.', { status: 401 })
    return Response.json({ ticket: realtime.ticket(fingerprint) }, { headers: { 'Cache-Control': 'no-store' } })
  }
  if (!url.pathname.startsWith('/api/')) return new Response('Not found', { status: 404 })
  if (url.pathname === '/api/operations/jobs' && req.method === 'GET') {
    const headers = { 'Cache-Control': 'no-store' }
    if (!student) return Response.json({ error: 'Sign in to continue.' }, { status: 401, headers })
    if (!isOperator(student)) {
      return Response.json({ error: 'Platform operator access required.' }, { status: 403, headers })
    }
    const status = await redisHealth(redis)
    if (status !== 'ready') return Response.json({ redis: status }, { headers, status: status === 'disabled' ? 200 : 503 })
    try {
      const counts = await jobs.getJobCounts('waiting', 'active', 'delayed', 'completed', 'failed')
      return Response.json({ redis: status, counts }, { headers })
    } catch {
      return Response.json({ redis: 'unavailable' }, { status: 503, headers })
    }
  }
  const retryAfter = student && await writeRateLimit(redis, student, url.pathname, req.method)
  if (retryAfter) return Response.json({ error: 'Too many requests. Try again shortly.' }, {
    status: 429, headers: { 'Retry-After': String(retryAfter), 'Cache-Control': 'no-store' },
  })
  return api(request, DB, {
    ...personalAi?.environment(), AI_SETTINGS: personalAi, AI_DRAFTS: personalDrafts, MATCHING_SERVICE_URL, MATCHING_SERVICE_TOKEN,
    OPPORTUNITY_ADMIN_IDS: process.env.OPPORTUNITY_ADMIN_IDS,
    COMMUNITY_ADMIN_IDS: process.env.COMMUNITY_ADMIN_IDS,
    GIPHY_API_KEY: process.env.GIPHY_API_KEY,
    OPPORTUNITY_GITHUB_TOKEN: process.env.GITHUB_TOKEN || process.env.OPPORTUNITY_GITHUB_TOKEN,
    PLATFORM_ADMIN_IDS: process.env.PLATFORM_ADMIN_IDS,
    signupOpen,
    WORKSPACE_STORAGE: storage,
    LOCAL_REALTIME: true,
    SOCKET_ORIGIN: hosted ? origin : '',
    emitUpdate: (students, type) => {
      // Instant-mode students (outside quiet hours) get the live badge update and a push to their devices.
      if (type === 'notifications') deliverInstant(DB, students, (ids, kind) => {
        realtime.emitUpdate(ids, kind)
        for (const id of ids) notificationSummary(DB, id).then(summary => summary && sendPush([id], summary)).catch(() => {})
      }).catch(() => console.warn('Notification dispatch deferred.'))
      else realtime.emitUpdate(students, type)
    },
    emitTyping: redis ? realtime.emitTyping : undefined,
    PUSH: push,
    sendPush,
    studentOnline: presence?.online,
    profiles,
    enqueueProfileIndex: jobs ? (student, details) => jobs.add('profile-index', { student }, {
      jobId: 'profile-' + createHash('sha256').update(JSON.stringify([student, details])).digest('hex'),
      attempts: 3, backoff: { type: 'exponential', delay: 20_000 },
      removeOnComplete: { age: 60, count: 100 }, removeOnFail: { age: 604800, count: 250 },
    }) : undefined,
    messageOutbox: Boolean(REDIS_URL),
  })
}
const server = createServer(async (req, res) => {
  const requestId = randomUUID()
  const started = performance.now()
  res.setHeader('X-Request-Id', requestId)
  res.once('finish', () => {
    const seconds = (performance.now() - started) / 1000
    const status = Math.floor(res.statusCode / 100) + 'xx'
    requests.set(status, (requests.get(status) || 0) + 1)
    requestsTotal++
    durationTotal += seconds
    durationBuckets.forEach((bound, index) => { if (seconds <= bound) durations[index]++ })
    if (res.statusCode >= 500) console.warn(JSON.stringify({ event: 'http_error', requestId, status: res.statusCode, durationMs: Math.round(seconds * 1000) }))
  })
  try {
    const path = req.url?.split('?')[0]
    if (path === dashboardPath || path?.startsWith(dashboardPath + '/')) {
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Content-Security-Policy', "frame-ancestors 'none'; base-uri 'self'; object-src 'none'")
      const student = await account.identity(req.headers.cookie)
      if (!student || !isOperator(student)) {
        res.writeHead(student ? 403 : 401).end('Platform operator access required.')
        return
      }
      if (!['GET', 'HEAD'].includes(req.method)) {
        res.writeHead(405, { Allow: 'GET, HEAD' }).end('Read-only dashboard.')
        return
      }
      if (!dashboard) {
        res.writeHead(503).end('Queue monitoring requires Redis.')
        return
      }
      dashboard(req, res)
      return
    }
    const response = await handle(req)
    res.writeHead(response.status, nodeHeaders(response.headers))
    if (response.body && req.method !== 'HEAD') Readable.fromWeb(response.body).on('error', () => res.destroy()).pipe(res)
    else res.end()
  } catch (error) {
    console.error(JSON.stringify({ event: 'request_failed', requestId, error: error.name }))
    if (!res.headersSent) res.writeHead(500, { 'Cache-Control': 'no-store' })
    res.end('Campus Commons could not complete this request.')
  }
})
const pub = REALTIME_TICKET_SECRET ? redisConnection(REDIS_URL, { worker: true }) : null
const sub = REALTIME_TICKET_SECRET ? redisConnection(REDIS_URL, { worker: true }) : null
const realtime = campusRealtime(server, {
  origins,
  account,
  hasProfile: id => DB.prepare('SELECT id FROM profiles WHERE id=?').bind(id).first(),
  nameOf: async id => (await DB.prepare('SELECT name FROM profiles WHERE id=?').bind(id).first())?.name || 'Student',
  adapter: pub && createAdapter(pub, sub),
  ticketSecret: REALTIME_TICKET_SECRET,
  presence,
})
const outboxSubscriber = REDIS_URL ? redisConnection(REDIS_URL, { worker: true }) : null
if (outboxSubscriber) {
  const channel = outboxChannel(process.env.REDIS_QUEUE_PREFIX)
  outboxSubscriber.on('message', (received, value) => {
    if (received !== channel) return
    try {
      const { recipients, type } = JSON.parse(value)
      if (['messages', 'notification-digest'].includes(type) && Array.isArray(recipients) && recipients.every(id => typeof id === 'string')) {
        realtime.emitLocalUpdate(recipients, type)
      }
    } catch {
      console.warn('Invalid message outbox event.')
    }
  })
  outboxSubscriber.subscribe(channel).catch(() => console.warn('Message outbox subscription interrupted.'))
}
let stopImports
let alertsTimer
// With Redis, scheduled jobs and the message outbox move to the BullMQ worker. Hosts without a separate
// worker service (such as Render's free plan) run it inside the web process; set EMBEDDED_WORKER=false
// when a dedicated `npm run worker` service is deployed.
const embeddedWorker = REDIS_URL && process.env.EMBEDDED_WORKER !== 'false' ? startBackgroundWorker(DB, process.env) : null
embeddedWorker?.ready.catch(() => console.error('Could not register background schedules.'))
server.listen(port, host, () => {
  console.log(`Campus Commons: ${origin}`)
  // Imports run from the web process in every mode. The BullMQ schedule in Redis can be lost when the free Redis
  // restarts; ingestion_logs already limits each source to one run per 12 hours, so the two paths never double-import.
  stopImports = scheduleOpportunityIngestion(DB,process.env)
  if (!REDIS_URL) {
    const refreshAlerts = () => Promise.all([maintainOpportunityAlerts(DB), deliverDigests(DB, realtime.emitUpdate)])
      .catch(() => console.error('Scheduled alerts could not be refreshed.'))
    refreshAlerts()
    alertsTimer = setInterval(refreshAlerts,15 * 60 * 1000).unref()
  }
})
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, async () => {
  if (stopping) return
  stopping = true
  const deadline = setTimeout(() => process.exit(1), 25_000).unref()
  stopImports?.()
  clearInterval(alertsTimer)
  try {
    await realtime.close()
    await embeddedWorker?.close()
    await jobs?.close()
    await DB.close()
  } catch (error) {
    console.error('Server shutdown failed:', error.name)
    process.exitCode = 1
  } finally {
    aiSettings.close()
    outboxSubscriber?.disconnect()
    pub?.disconnect()
    sub?.disconnect()
    redis?.disconnect()
    clearTimeout(deadline)
  }
})
