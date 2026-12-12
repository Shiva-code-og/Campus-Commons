import assert from 'node:assert/strict'

const args = process.argv.slice(2)
const backendOnly = args.includes('--backend-only')
const [destination, commit] = args.filter(arg => arg !== '--backend-only')
if (!destination) throw new Error('Usage: node scripts/release-smoke.mjs <origin> [commit] [--backend-only]')
const origin = new URL(destination)
if (origin.username || origin.password || origin.search || origin.hash || origin.pathname !== '/' ||
  (origin.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(origin.hostname))) {
  throw new Error('Provide the HTTPS site origin or a loopback test origin.')
}

async function get(path) {
  return fetch(new URL(path, origin), { redirect: 'error', signal: AbortSignal.timeout(12_000), cache: 'no-store' })
}

const deadline = Date.now() + 6 * 60_000
let failure
do {
  try {
    const health = await get('/healthz')
    assert.equal(health.status, 200, 'Database readiness')
    const status = await health.json()
    assert.equal(status.ok, true, 'Health response')
    if (commit) assert.equal(status.revision, commit, 'Running revision')
    const [session, ticket] = await Promise.all([get('/api/session'), get('/api/socket-ticket')])
    if (!backendOnly) {
      const [site, stylesheet] = await Promise.all([get('/'), get('/styles.css')])
      assert.equal(site.status, 200, 'Frontend')
      assert.match(await site.text(), /<title>Campus Commons<\/title>/, 'Frontend title')
      assert.equal(stylesheet.status, 200, 'Frontend stylesheet')
    }
    assert.equal(session.status, 200, 'Anonymous session')
    assert.equal((await session.json()).signedIn, false, 'Anonymous access boundary')
    assert.equal(ticket.status, 401, 'Realtime authentication boundary')
    console.log('Release smoke checks passed.')
    failure = null
    break
  } catch (error) {
    failure = error
    if (!commit) break
    await new Promise(resolve => setTimeout(resolve, 5000))
  }
} while (Date.now() < deadline)
if (failure) throw failure
