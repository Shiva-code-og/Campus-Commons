import { createHash, randomBytes, randomInt, randomUUID, scrypt, timingSafeEqual } from 'node:crypto'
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
    <button class="primary account-submit">${button}</button></form>
    ${googleEnabled && action !== 'recover' ? `<div class="account-divider"><span>or</span></div><a class="button account-google" href="/account/google">${googleIcon}Continue with Google</a>` : ''}
    ${switchLink[action]}`, status, {}, subtitle)
}
function recoveryPage(recovery, token) {
  return page('Save your recovery code', `<p>This is the only way to reset your password. Store it in your password manager now. It won’t be shown again.</p>
    <p class="recovery-code"><strong>${html(recovery)}</strong></p><a class="button primary account-submit" href="/">I’ve saved it, continue</a>`,
  200, { 'Set-Cookie': cookie(token) })
}
function redirect(token) {
  return new Response(null, { status: 303, headers: { Location: '/', 'Cache-Control': 'no-store', 'Set-Cookie': cookie(token, token ? sessionTtl : 0) } })
}

let googleEnabled = false
const verifierCookie = '__Host-campus_oauth'
const googleIcon = '<svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>'

// options.supabase: { url, key } enables "Continue with Google" through Supabase Auth (PKCE). Supabase only proves the
// student's Google email; the student then gets an ordinary Campus Commons account and session.
function verifyPage(email, message = '', status = 200) {
  return page('Check your email', `<p class="account-subtitle">We sent a 6-digit code to <b>${html(email)}</b>. It expires in 15 minutes.</p>
    <form method="post" action="/account/verify" class="stack account-form">${message ? `<p class="error" role="alert">${html(message)}</p>` : ''}
      <input type="hidden" name="email" value="${html(email)}">
      <label>Verification code<input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required autofocus class="code-input"></label>
      <button class="primary account-submit">Verify email</button></form>
    <form method="post" action="/account/verify" class="account-resend"><input type="hidden" name="email" value="${html(email)}"><input type="hidden" name="resend" value="1">
      <span class="muted">Didn't get it? Check spam, or</span> <button class="link-button">send a new code</button></form>`, status)
}

// options.mailer(email, code) enables email verification for password accounts (e.g. via Brevo). Without it,
// password accounts work but stay unverified; Google accounts are always verified because Google confirmed the address.
export function accounts(db, { signupOpen = true, publicOrigin = '', supabase = null, mailer = null } = {}) {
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
      WHERE s.token_hash=? AND s.expires>? AND a.suspended_at IS NULL AND a.deleted_at IS NULL`, fingerprint, now()).first()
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
  googleEnabled = Boolean(supabase?.url && supabase?.key)
  const base64url = buffer => Buffer.from(buffer).toString('base64url')
  async function google(request, clientIp) {
    if (!googleEnabled) return new Response('Not found', { status: 404 })
    const returnTo = (publicOrigin || new URL(request.url).origin) + '/account/google/callback'
    const url = new URL(request.url)
    if (!url.searchParams.has('code') && !url.searchParams.has('error')) {
      const verifier = random()
      const authorize = new URL('/auth/v1/authorize', supabase.url)
      authorize.search = new URLSearchParams({ provider: 'google', redirect_to: returnTo,
        code_challenge: base64url(createHash('sha256').update(verifier).digest()), code_challenge_method: 's256' })
      return new Response(null, { status: 302, headers: { Location: authorize.href, 'Cache-Control': 'no-store',
        'Set-Cookie': `${verifierCookie}=${verifier}; Path=/; Max-Age=600; Secure; HttpOnly; SameSite=Lax` } })
    }
    const fail = message => page('Google sign-in', `<p class="error" role="alert">${html(message)}</p><a class="button primary account-submit" href="/account/sign-in">Back to sign in</a>`,
      400, { 'Set-Cookie': `${verifierCookie}=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax` })
    const verifier = String(request.headers.get('cookie') || '').split(';').map(part => part.trim()).find(part => part.startsWith(verifierCookie + '='))?.slice(verifierCookie.length + 1)
    const code = url.searchParams.get('code') || ''
    if (url.searchParams.has('error') || !verifier || !tokenPattern.test(verifier) || !/^[A-Za-z0-9._~-]{8,512}$/.test(code)) {
      return fail('Google sign-in was cancelled or expired. Please try again.')
    }
    if (!await attempt('ip:' + (typeof clientIp === 'string' ? clientIp : clientIp?.client), 35)) return fail('Too many attempts. Try again in 15 minutes.')
    const response = await fetch(new URL('/auth/v1/token?grant_type=pkce', supabase.url), {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
      headers: { apikey: supabase.key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ auth_code: code, code_verifier: verifier }),
    }).catch(() => null)
    const result = response?.ok ? await response.json().catch(() => null) : null
    const email = String(result?.user?.email || '').trim().toLowerCase()
    if (!email || !result.user.email_confirmed_at || email.length > 254) return fail('Google did not confirm an email address for this account.')
    let account = await query('SELECT id, version, suspended_at FROM accounts WHERE email=?', email).first()
    if (account?.suspended_at) return fail('This account is suspended. Contact a campus administrator.')
    if (!account) {
      if (!signupOpen) return fail('New accounts are paused during the pilot. Ask an administrator for access.')
      const id = randomUUID(), version = randomUUID()
      // No password: Google-only accounts sign in with Google, or set a password later through recovery.
      await query(`INSERT INTO accounts(id,email,password,recovery_hash,version,email_verified_at) VALUES (?,?,?,?,?,now())
        ON CONFLICT(email) DO NOTHING`, id, email, 'google$' + random(), digest(random()), version).run()
      account = await query('SELECT id, version FROM accounts WHERE email=?', email).first()
    }
    // Nobody has proved this email until now, so the existing password may belong to someone who signed up with
    // another person's address. Google proves the owner: replace the password and recovery code, and end old sessions.
    const recovery = random()
    const claimed = await query(`UPDATE accounts SET email_verified_at=now(), password=?, recovery_hash=?, version=?
      WHERE id=? AND email_verified_at IS NULL RETURNING version`, 'google$' + random(), digest(recovery), randomUUID(), account.id).first()
    if (claimed) {
      await query('DELETE FROM account_sessions WHERE account=?', account.id).run()
      await query('DELETE FROM email_codes WHERE account=?', account.id).run()
      evictStudent(account.id)
      const response = page('Your Google account is linked', `<p>An account with this email already existed. Its old password no longer works, so only you can get in. From now on, use “Continue with Google”.</p>
        <p>To set a new password later, choose “Forgot password?” and use this recovery code. It won’t be shown again.</p>
        <p class="recovery-code"><strong>${html(recovery)}</strong></p><a class="button primary account-submit" href="/">Continue</a>`)
      response.headers.append('Set-Cookie', cookie(await session(account.id, claimed.version)))
      response.headers.append('Set-Cookie', `${verifierCookie}=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax`)
      return response
    }
    const token = await session(account.id, account.version)
    const headers = new Headers({ Location: '/', 'Cache-Control': 'no-store' })
    headers.append('Set-Cookie', cookie(token))
    headers.append('Set-Cookie', `${verifierCookie}=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax`)
    return new Response(null, { status: 303, headers })
  }
  const codeHash = (account, code) => digest(account + ':' + code)
  async function sendCode(account, email) {
    const recent = await query("SELECT 1 FROM email_codes WHERE account=? AND sent_at > now() - interval '60 seconds'", account).first()
    if (!recent) {
      const code = String(randomInt(0, 1_000_000)).padStart(6, '0')
      await query(`INSERT INTO email_codes(account,code_hash,expires_at) VALUES (?,?,now() + interval '15 minutes')
        ON CONFLICT(account) DO UPDATE SET code_hash=excluded.code_hash, expires_at=excluded.expires_at, attempts=0, sent_at=now()`, account, codeHash(account, code)).run()
      try { await mailer(email, code) }
      catch { return verifyPage(email, 'We could not send the email right now. Try "send a new code" in a minute.', 502) }
    }
    return verifyPage(email)
  }
  async function verifyEmail(request, clientIp) {
    if (!mailer) return new Response('Not found', { status: 404 })
    if (request.method !== 'POST' || request.headers.get('origin') !== new URL(request.url).origin) return new Response('Forbidden', { status: 403 })
    const submitted = new URLSearchParams((await request.text()).slice(0, 1000))
    const email = (submitted.get('email') || '').trim().toLowerCase()
    const { client } = typeof clientIp === 'string' ? { client: clientIp } : clientIp
    if (!await attempt('verify-ip:' + client, 40)) return verifyPage(email, 'Too many attempts. Try again in 15 minutes.', 429)
    const account = await query('SELECT id, version, email_verified_at FROM accounts WHERE email=? AND deleted_at IS NULL', email).first()
    // Same response whether or not the account exists, so this page cannot be used to discover emails.
    if (!account || account.email_verified_at) return verifyPage(email, 'That code is not valid. Request a new one.', 400)
    if (submitted.get('resend')) {
      await query('DELETE FROM email_codes WHERE account=? AND sent_at <= now() - interval \'60 seconds\'', account.id).run()
      return sendCode(account.id, email)
    }
    const code = (submitted.get('code') || '').trim()
    const stored = await query("UPDATE email_codes SET attempts=attempts+1 WHERE account=? AND expires_at>now() RETURNING code_hash, attempts", account.id).first()
    if (!stored || stored.attempts > 5) return verifyPage(email, 'This code has expired. Request a new one.', 400)
    if (!/^\d{6}$/.test(code) || !timingSafeEqual(Buffer.from(codeHash(account.id, code)), Buffer.from(stored.code_hash))) {
      return verifyPage(email, `That code is not right. ${Math.max(0, 5 - stored.attempts)} attempts left.`, 400)
    }
    const nextRecovery = random()
    await query('UPDATE accounts SET email_verified_at=now(), recovery_hash=? WHERE id=?', digest(nextRecovery), account.id).run()
    await query('DELETE FROM email_codes WHERE account=?', account.id).run()
    return recoveryPage(nextRecovery, await session(account.id, account.version))
  }
  async function handle(request, action, clientIp) {
    if (action === 'google' || action === 'google/callback') return request.method === 'GET' ? google(request, clientIp) : new Response('Method not allowed', { status: 405 })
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
    if (action === 'verify') return verifyEmail(request, clientIp)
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
        if (account.suspended_at) return retry('This account is suspended. Contact a campus administrator.', 403)
        if (hashVersion(account.password) !== 's2') {
          await query('UPDATE accounts SET password=? WHERE id=? AND password=?', await makeHash(password), account.id, account.password).run()
        }
        if (mailer && !account.email_verified_at) return await sendCode(account.id, email)
        return redirect(await session(account.id, account.version))
      }
      const nextRecovery = random()
      const version = randomUUID()
      if (action === 'sign-up') {
        const id = randomUUID()
        const hash = await makeHash(password)
        const saved = await query(`INSERT INTO accounts (id,email,password,recovery_hash,version,email_verified_at) VALUES (?,?,?,?,?,NULL)
          ON CONFLICT(email) DO NOTHING`, id, email, hash, digest(nextRecovery), version).run()
        if (!saved.meta.changes) return retry('An account with that email already exists. Sign in or recover it.', 409)
        if (mailer) return await sendCode(id, email)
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
