import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { accounts } from '../accounts.mjs'
import { testDatabase } from './database.mjs'

test('Continue with Google goes through Supabase PKCE and signs in a verified email', async context => {
  const DB = await testDatabase()
  const app = 'https://app.example'
  const supabase = { url: 'https://proj.supabase.co', key: 'anon-key' }
  const auth = accounts(DB, { publicOrigin: app, supabase })
  const get = (path, cookie = '') => auth.handle(new Request('https://backend.example/account/' + path, { headers: cookie ? { cookie } : {} }),
    path.split('?')[0], { client: '1.1.1.1', edge: '2.2.2.2' })
  try {
    // The sign-in page offers the button.
    assert.match(await (await get('sign-in')).text(), /Continue with Google/)

    // Step 1: redirect to Supabase with a PKCE challenge and the app callback.
    const start = await get('google')
    assert.equal(start.status, 302)
    const location = new URL(start.headers.get('location'))
    assert.equal(location.origin + location.pathname, 'https://proj.supabase.co/auth/v1/authorize')
    assert.equal(location.searchParams.get('provider'), 'google')
    assert.equal(location.searchParams.get('redirect_to'), app + '/account/google/callback')
    const verifier = /__Host-campus_oauth=([^;]+)/.exec(start.headers.get('set-cookie'))[1]
    assert.equal(location.searchParams.get('code_challenge'), createHash('sha256').update(verifier).digest('base64url'))

    // Missing verifier cookie (e.g. a forged link) is refused without calling Supabase.
    const calls = context.mock.method(globalThis, 'fetch', async (url, options) => {
      assert.equal(String(url), 'https://proj.supabase.co/auth/v1/token?grant_type=pkce')
      assert.equal(options.headers.apikey, 'anon-key')
      assert.deepEqual(JSON.parse(options.body), { auth_code: 'good-code-123', code_verifier: verifier })
      return Response.json({ access_token: 'x', user: { email: 'Student@Example.org', email_confirmed_at: '2026-01-01T00:00:00Z' } })
    })
    assert.equal((await get('google/callback?code=good-code-123')).status, 400)
    assert.equal(calls.mock.callCount(), 0)

    // Step 2: callback exchanges the code and creates a session for a new account.
    const done = await get('google/callback?code=good-code-123', `__Host-campus_oauth=${verifier}`)
    assert.equal(done.status, 303)
    const session = done.headers.getSetCookie().find(value => value.startsWith('__Host-campus_session='))
    const student = await auth.identity(session)
    assert.ok(student)
    assert.equal((await DB.prepare('SELECT email FROM accounts WHERE id=?').bind(student).first()).email, 'student@example.org')

    // Signing in again links to the same account.
    const again = await get('google/callback?code=good-code-123', `__Host-campus_oauth=${verifier}`)
    assert.equal(await auth.identity(again.headers.getSetCookie().find(value => value.startsWith('__Host-campus_session='))), student)

    // Google-only accounts cannot be entered with a guessed password.
    const password = await auth.handle(new Request('https://backend.example/account/sign-in', {
      method: 'POST', headers: { origin: 'https://backend.example', 'content-type': 'application/x-www-form-urlencoded' },
      body: 'email=student%40example.org&password=google%24whatever12', duplex: 'half' }), 'sign-in', '3.3.3.3')
    assert.equal(password.status, 401)

    // Unconfirmed emails are rejected.
    calls.mock.mockImplementation(async () => Response.json({ user: { email: 'x@example.org', email_confirmed_at: null } }))
    assert.equal((await get('google/callback?code=other-code-1', `__Host-campus_oauth=${verifier}`)).status, 400)
  } finally { await DB.close() }
})

test('Google sign-in respects paused sign-ups and is hidden when Supabase is not configured', async context => {
  const DB = await testDatabase()
  try {
    const closed = accounts(DB, { signupOpen: false, publicOrigin: 'https://app.example', supabase: { url: 'https://proj.supabase.co', key: 'k' } })
    context.mock.method(globalThis, 'fetch', async () => Response.json({ user: { email: 'new@example.org', email_confirmed_at: '2026-01-01' } }))
    const response = await closed.handle(new Request('https://b.example/account/google/callback?code=abcdefgh123', { headers: { cookie: '__Host-campus_oauth=' + 'a'.repeat(43) } }),
      'google/callback', '1.1.1.1')
    assert.equal(response.status, 400)
    assert.match(await response.text(), /paused/)
    const off = accounts(DB)
    assert.equal((await off.handle(new Request('https://b.example/account/google'), 'google', '1.1.1.1')).status, 404)
    assert.doesNotMatch(await (await off.handle(new Request('https://b.example/account/sign-in'), 'sign-in', '1.1.1.1')).text(), /Continue with Google/)
  } finally { await DB.close() }
})

test('Google sign-in locks out whoever registered the email first without proving it', async context => {
  const DB = await testDatabase()
  const origin = 'https://app.example'
  const cred = { email: 'victim@example.org', password: 'attacker password' }
  context.mock.method(globalThis, 'fetch', async () => Response.json({ user: { email: cred.email, email_confirmed_at: '2026-01-01' } }))
  const sessionOf = response => response.headers.getSetCookie().find(value => value.startsWith('__Host-campus_session='))
  try {
    for (const mailer of [null, async () => {}]) {
      await DB.prepare('DELETE FROM account_sessions').bind().run()
      await DB.prepare('DELETE FROM email_codes').bind().run()
      await DB.prepare('DELETE FROM accounts').bind().run()
      const auth = accounts(DB, { publicOrigin: origin, supabase: { url: 'https://proj.supabase.co', key: 'k' }, mailer })
      const post = (action, fields) => auth.handle(new Request(`${origin}/account/${action}`, { method: 'POST', duplex: 'half',
        headers: { origin, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(fields).toString() }), action, '1.1.1.1')
      const google = () => auth.handle(new Request(origin + '/account/google/callback?code=abcdefgh123', { headers: { cookie: '__Host-campus_oauth=' + 'a'.repeat(43) } }), 'google/callback', '2.2.2.2')
      const signup = await post('sign-up', cred)
      const attacker = sessionOf(signup)
      const oldRecovery = /recovery-code"><strong>([^<]+)/.exec(await signup.text())?.[1]
      if (!mailer) assert.ok(await auth.identity(attacker))

      const linked = await google()
      assert.equal(linked.status, 200)
      const victim = await auth.identity(sessionOf(linked))
      assert.ok(victim)
      assert.equal(await auth.identity(attacker), null, 'the first session is ended')
      assert.equal((await post('sign-in', cred)).status, 401, 'the first password stops working')
      if (oldRecovery) assert.equal((await post('recover', { ...cred, recovery: oldRecovery })).status, 401, 'the first recovery code stops working')

      // The owner can set a password with the new code, and Google then signs in without changing it.
      const recovery = /recovery-code"><strong>([^<]+)/.exec(await linked.text())[1]
      const own = { email: cred.email, password: 'the real owner password' }
      assert.equal((await post('recover', { ...own, recovery })).status, 200)
      const again = await google()
      assert.equal(again.status, 303)
      assert.equal(await auth.identity(sessionOf(again)), victim)
      assert.equal((await post('sign-in', own)).status, 303)
    }
  } finally { await DB.close() }
})
