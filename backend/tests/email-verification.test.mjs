import test from 'node:test'
import assert from 'node:assert/strict'
import { accounts } from '../accounts.mjs'
import { testDatabase } from './database.mjs'

test('password sign-ups verify their email with a 6-digit code before getting a session', async () => {
  const DB = await testDatabase()
  const inbox = []
  const auth = accounts(DB, { mailer: async (email, code) => { inbox.push({ email, code }) } })
  const origin = 'https://app.example'
  const post = (action, fields, ip = '9.9.9.9') => auth.handle(new Request(`${origin}/account/${action}`, {
    method: 'POST', headers: { origin, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(fields).toString(), duplex: 'half' }), action, ip)
  try {
    const signup = await post('sign-up', { email: 'New@Example.org', password: 'correct horse battery' })
    assert.equal(signup.status, 200)
    assert.equal(signup.headers.get('set-cookie'), null, 'no session before verification')
    assert.match(await signup.text(), /Check your email/)
    assert.equal(inbox.length, 1)
    assert.match(inbox[0].code, /^\d{6}$/)
    assert.equal(inbox[0].email, 'new@example.org')

    // Signing in before verifying sends the student back to the code page (no new email within a minute).
    const early = await post('sign-in', { email: 'new@example.org', password: 'correct horse battery' })
    assert.equal(early.headers.get('set-cookie'), null)
    assert.match(await early.text(), /6-digit code/)
    assert.equal(inbox.length, 1)

    const wrong = await post('verify', { email: 'new@example.org', code: inbox[0].code === '000000' ? '111111' : '000000' })
    assert.equal(wrong.status, 400)
    assert.match(await wrong.text(), /4 attempts left/)
    // Unknown emails get the same answer (no account discovery).
    assert.match(await (await post('verify', { email: 'nobody@example.org', code: '123456' })).text(), /not valid/)

    const ok = await post('verify', { email: 'new@example.org', code: inbox[0].code })
    assert.equal(ok.status, 200)
    assert.match(ok.headers.get('set-cookie'), /__Host-campus_session=/)
    assert.match(await ok.text(), /Save your recovery code/)
    assert.ok((await DB.prepare('SELECT email_verified_at FROM accounts WHERE email=?').bind('new@example.org').first()).email_verified_at)

    // Verified accounts sign in normally; codes cannot be reused.
    assert.equal((await post('sign-in', { email: 'new@example.org', password: 'correct horse battery' })).status, 303)
    assert.equal((await post('verify', { email: 'new@example.org', code: inbox[0].code })).status, 400)

    // Too many wrong guesses burn the code.
    await post('sign-up', { email: 'guess@example.org', password: 'correct horse battery' })
    for (let i = 0; i < 5; i++) await post('verify', { email: 'guess@example.org', code: '999999' })
    const code = inbox.at(-1).code
    assert.match(await (await post('verify', { email: 'guess@example.org', code })).text(), /expired/)

    // Without a mailer, sign-up works at once, but the email is not marked verified because nobody proved it.
    const plain = accounts(DB)
    const direct = await plain.handle(new Request(`${origin}/account/sign-up`, { method: 'POST', headers: { origin, 'content-type': 'application/x-www-form-urlencoded' },
      body: 'email=plain%40example.org&password=correct+horse+battery', duplex: 'half' }), 'sign-up', '8.8.8.8')
    assert.match(direct.headers.get('set-cookie'), /__Host-campus_session=/)
    assert.equal((await DB.prepare('SELECT email_verified_at FROM accounts WHERE email=?').bind('plain@example.org').first()).email_verified_at, null)
  } finally { await DB.close() }
})
