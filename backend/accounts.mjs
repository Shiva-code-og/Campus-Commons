import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

const derive = promisify(scrypt)
const random = () => randomBytes(32).toString('base64url')
const digest = value => createHash('sha256').update(value).digest('hex')
const now = () => Math.floor(Date.now() / 1000)
const sessionTtl = 60 * 60 * 24 * 14
const cookieName = '__Host-campus_session'
const dummy = 's2$00000000000000000000000000000000:' + '00'.repeat(64)
const html = value => String(value).replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]))
const cookie = (token, max = sessionTtl) => `${cookieName}=${token}; Path=/; Max-Age=${max}; Secure; HttpOnly; SameSite=Lax`
const findToken = cookies => String(cookies || '').split(';').map(part => part.trim()).find(part => part.startsWith(cookieName + '='))?.slice(cookieName.length + 1)
const tokenPattern = /^[A-Za-z0-9_-]{43}$/
const intro = {
  'sign-in': ['Welcome back', 'Sign in to pick up where your team left off.'],
  'sign-up': ['Join your campus', 'Create an account to find teammates, share projects and join hackathons.'],
  recover: ['Reset your password', 'Use the recovery code you saved when you created your account.'],
}
const switchLink = {
  'sign-in': '<p class="account-switch">New to Campus Commons? <a href="/account/sign-up">Create an account</a></p>',
  'sign-up': '<p class="account-switch">Already have an account? <a href="/account/sign-in">Sign in</a></p>',
  recover: '<p class="account-switch">Remembered it? <a href="/account/sign-in">Back to sign in</a></p>',
}
const showcase = `<aside class="account-showcase" aria-hidden="true">
  <div class="account-art"><span class="art-orbit art-orbit-a"><i></i></span><span class="art-orbit art-orbit-b"><i></i></span><span class="art-core art-logo"><svg viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="16" fill="#3D4FD1"/><path d="M43.5 21.3A15.5 15.5 0 1 0 43.5 42.7" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round"/><circle cx="43.5" cy="21.3" r="5" fill="#E77F5D"/><circle cx="43.5" cy="42.7" r="5" fill="#fff"/><circle cx="31" cy="32" r="4.2" fill="#fff"/></svg></span></div>
  <h2>Build something with the people around you.</h2>
  <ul><li>Find teammates by skills and interests</li><li>Private workspaces with chat, tasks and files</li><li>Hackathons and opportunities from your campus</li></ul>
</aside>`
const controls = {
  'sign-in': ['Sign in', 'current-password'],
  'sign-up': ['Create an account', 'new-password'],
  recover: ['Recover your account', 'new-password'],
}

// v2 hashes are prefixed "s2$" and use p=1 (a third of the CPU of the original p=3), which keeps
// sign-in fast on small hosted instances. Unprefixed hashes are the original parameters and still verify.
const params = { s1: { N: 32768, r: 8, p: 3, maxmem: 48 * 1024 * 1024 }, s2: { N: 32768, r: 8, p: 1, maxmem: 48 * 1024 * 1024 } }
async function makeHash(password, salt = randomBytes(16).toString('hex'), version = 's2') {
  const key = await derive(password, salt, 64, params[version])
  return (version === 's2' ? 's2$' : '') + salt + ':' + key.toString('hex')
}
const hashVersion = hash => hash.startsWith('s2$') ? 's2' : 's1'
async function verify(password, hash) {
  const version = hashVersion(hash)
  const computed = await makeHash(password, hash.replace(/^s2\$/, '').split(':')[0], version)
  return computed.length === hash.length && timingSafeEqual(Buffer.from(computed), Buffer.from(hash))
}
function page(title, content, status = 200, headers = {}, subtitle = '') {
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${html(title)} · Campus Commons</title><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="/styles.css"></head>
    <body class="public-theme account-page"><main class="account-layout">
    <section class="account-form-side"><a class="brand" href="/"><span class="brand-mark" aria-hidden="true"><svg viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="16" fill="#3D4FD1"/><path d="M43.5 21.3A15.5 15.5 0 1 0 43.5 42.7" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round"/><circle cx="43.5" cy="21.3" r="5" fill="#E77F5D"/><circle cx="43.5" cy="42.7" r="5" fill="#fff"/><circle cx="31" cy="32" r="4.2" fill="#fff"/></svg></span>Campus Commons</a>
    <div class="account-card"><h1>${html(title)}</h1>${subtitle ? `<p class="account-subtitle">${html(subtitle)}</p>` : ''}${content}</div></section>
    ${showcase}</main></body></html>`,
  { status, headers: {
    'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
    'Content-Security-Policy': "default-src 'none'; style-src 'self'; font-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
    ...headers,
  } })
}
function form(action, message = '', status = 200, email = '') {
  const [, autocomplete] = controls[action]
  const [title, subtitle] = intro[action]
  const button = controls[action][0]
  return page(title, `<form method="post" class="stack account-form">
    ${message ? `<p class="error" role="alert">${html(message)}</p>` : ''}
    <label>Email<input name="email" type="email" autocomplete="username" maxlength="254" placeholder="you@college.edu" value="${html(email)}" required ${email ? '' : 'autofocus'}></label>
    ${action === 'recover' ? '<label>Recovery code<input name="recovery" autocomplete="off" maxlength="43" spellcheck="false" required></label>' : ''}
    <label><span class="label-row">${action === 'recover' ? 'New password' : 'Password'}${action === 'sign-in' ? '<a href="/account/recover">Forgot password?</a>' : ''}</span>
      <input name="password" type="password" autocomplete="${autocomplete}" maxlength="128" minlength="12" required ${email ? 'autofocus' : ''}></label>
    ${action !== 'sign-in' ? '<p class="field-hint">At least 12 characters. A short phrase is easier to remember.</p>' : ''}
    <button class="primary account-submit">${button}</button></form>${switchLink[action]}`, status, {}, subtitle)
}
function recoveryPage(recovery, token) {
  return page('Save your recovery code', `<p>This is the only way to reset your password. Store it in your password manager now. It won’t be shown again.</p>
    <p class="recovery-code"><strong>${html(recovery)}</strong></p><a class="button primary account-submit" href="/">I’ve saved it, continue</a>`,
  200, { 'Set-Cookie': cookie(token) })
}
function redirect(token) {
  return new Response(null, { status: 303, headers: { Location: '/', 'Cache-Control': 'no-store', 'Set-Cookie': cookie(token, token ? sessionTtl : 0) } })
}

export function accounts(db) {
  const query = (sql, ...args) => db.prepare(sql).bind(...args)
  let hashing = 0
  // Short-lived per-process cache of validated sessions: saves one database round trip per request.
  // Sign-out and recovery on this process evict immediately; anything else is re-checked within 30 seconds.
  const cached = new Map()
  const evictStudent = id => { for (const [key, entry] of cached) if (entry.id === id) cached.delete(key) }
  async function identity(cookies) {
    const token = findToken(cookies)
    if (!token || !tokenPattern.test(token)) return null
    const fingerprint = digest(token)
    const hit = cached.get(fingerprint)
    const clock = Date.now()
    if (hit && hit.until > clock && hit.expires * 1000 > clock) return hit.id
    cached.delete(fingerprint)
    const session = await activeSession(fingerprint)
    if (!session) return null
    if (cached.size >= 5000) cached.delete(cached.keys().next().value)
    cached.set(fingerprint, { id: session.id, expires: Number(session.expires), until: clock + 30_000 })
    return session.id
  }
  async function activeSession(fingerprint) {
    if (!/^[a-f0-9]{64}$/.test(fingerprint)) return null
    return query(`SELECT a.id,s.expires FROM account_sessions s JOIN accounts a ON a.id=s.account AND a.version=s.version
      WHERE s.token_hash=? AND s.expires>?`, fingerprint, now()).first()
  }
  async function session(id, version) {
    const token = random()
    await query('DELETE FROM account_sessions WHERE expires<=?', now()).run()
    await query('INSERT INTO account_sessions VALUES (?,?,?,?)', digest(token), id, version, now() + sessionTtl).run()
    return token
  }
  async function attempt(scope, max) {
    const expiration = now() + 900
    const row = await query(`INSERT INTO auth_limits VALUES (?,1,?) ON CONFLICT(scope) DO UPDATE SET
      hits=CASE WHEN auth_limits.expires<=? THEN 1 ELSE auth_limits.hits+1 END,
      expires=CASE WHEN auth_limits.expires<=? THEN excluded.expires ELSE auth_limits.expires END RETURNING hits`,
      digest(scope), expiration, now(), now()).first()
    return row.hits <= max
  }
  async function handle(request, action, clientIp) {
    if (action === 'sign-out') {
      if (request.method === 'GET') return page('Sign out', '<form method="post"><button class="primary">Sign out</button></form>')
      if (request.method !== 'POST' || request.headers.get('origin') !== new URL(request.url).origin) return new Response('Forbidden', { status: 403 })
      const token = findToken(request.headers.get('cookie'))
      if (token && tokenPattern.test(token)) {
        cached.delete(digest(token))
        await query('DELETE FROM account_sessions WHERE token_hash=?', digest(token)).run()
      }
      return redirect('')
    }
    if (!Object.hasOwn(controls, action)) return new Response('Not found', { status: 404 })
    if (request.method === 'GET') return form(action)
    if (request.method !== 'POST' || request.headers.get('origin') !== new URL(request.url).origin) return new Response('Forbidden', { status: 403 })
    if (!request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded') || !request.body) return form(action, 'Submit the account form.', 400)
    const reader = request.body.getReader()
    let raw = ''
    const decoder = new TextDecoder()
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      raw += decoder.decode(value, { stream: true })
      if (raw.length > 2500) {
        await reader.cancel()
        return form(action, 'This submission is too long.', 413)
      }
    }
    const submitted = new URLSearchParams(raw + decoder.decode())
    const email = (submitted.get('email') || '').trim().toLowerCase()
    const password = submitted.get('password') || ''
    const recovery = (submitted.get('recovery') || '').trim()
    const retry = (message, status) => form(action, message, status, email)
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 12 || password.length > 128) {
      return retry('Enter an email and a password between 12 and 128 characters.', 400)
    }
    if (hashing >= 3) return retry('Try again in a moment.', 429)
    hashing++
    try {
      await query('DELETE FROM auth_limits WHERE expires<=?', now()).run()
      // client: the student's address (spoofable only when Render is called directly);
      // edge: the connecting proxy or caller, which cannot be spoofed, with a cap sized for all students sharing Vercel.
      const { client, edge } = typeof clientIp === 'string' ? { client: clientIp, edge: clientIp } : clientIp
      if (!await attempt('ip:' + client, 35) || (edge !== client && !await attempt('edge:' + edge, 600)) ||
        !await attempt('account:' + email, 9)) return retry('Too many attempts. Try again in 15 minutes.', 429)
      const account = await query('SELECT * FROM accounts WHERE email=?', email).first()
      if (action === 'sign-in') {
        const valid = await verify(password, account?.password || dummy)
        if (!valid || !account) return retry('Email or password is incorrect.', 401)
        if (hashVersion(account.password) !== 's2') {
          await query('UPDATE accounts SET password=? WHERE id=? AND password=?', await makeHash(password), account.id, account.password).run()
        }
        return redirect(await session(account.id, account.version))
      }
      const nextRecovery = random()
      const version = randomUUID()
      if (action === 'sign-up') {
        const id = randomUUID()
        const hash = await makeHash(password)
        const saved = await query('INSERT INTO accounts (id,email,password,recovery_hash,version) VALUES (?,?,?,?,?) ON CONFLICT(email) DO NOTHING', id, email, hash, digest(nextRecovery), version).run()
        if (!saved.meta.changes) return retry('An account with that email already exists. Sign in or recover it.', 409)
        return recoveryPage(nextRecovery, await session(id, version))
      }
      if (!account || !tokenPattern.test(recovery) || !timingSafeEqual(Buffer.from(digest(recovery)), Buffer.from(account.recovery_hash))) {
        return retry('Email or recovery code is incorrect.', 401)
      }
      const saved = await query('UPDATE accounts SET password=?, recovery_hash=?, version=? WHERE id=? AND recovery_hash=?',
        await makeHash(password), digest(nextRecovery), version, account.id, account.recovery_hash).run()
      if (!saved.meta.changes) return retry('This recovery code has already been used.', 409)
      evictStudent(account.id)
      return recoveryPage(nextRecovery, await session(account.id, version))
    } finally { hashing-- }
  }
  return { identity, activeSession, handle, sessionFingerprint: cookies => {
    const token = findToken(cookies)
    return token && tokenPattern.test(token) ? digest(token) : null
  } }
}
