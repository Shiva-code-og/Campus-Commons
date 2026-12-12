import test from 'node:test'
import assert from 'node:assert/strict'
import { accounts } from '../accounts.mjs'
import { testDatabase } from './database.mjs'

test('hosted migrations, account sessions and single-use recovery work together', async () => {
  const db = await testDatabase()
  try {
    const auth = accounts(db)
    const origin = 'https://campus.example'
    const credentials = { email: 'student@example.edu', password: 'a test password 123' }
    async function post(action, fields, from = origin, cookie = '') {
      const request = new Request(origin + '/account/' + action, {
        method: 'POST', headers: { origin: from, cookie }, body: new URLSearchParams(fields),
      })
      return auth.handle(request, action, 'test-ip')
    }
    assert.equal((await post('sign-up', credentials, 'https://other.example')).status, 403)
    const signup = await post('sign-up', credentials)
    assert.equal(signup.status, 200)
    const initial = signup.headers.get('set-cookie')
    assert.match(initial, /Secure; HttpOnly; SameSite=Lax/)
    const student = await auth.identity(initial)
    assert.ok(student)
    const recovery = (await signup.text()).match(/<strong>([\w-]{43})<\/strong>/)?.[1]
    assert.ok(recovery)
    assert.equal((await post('sign-up', credentials)).status, 409)
    const login = await post('sign-in', credentials)
    assert.equal(await auth.identity(login.headers.get('set-cookie')), student)
    const replacement = { ...credentials, password: 'a new test password', recovery }
    const recovered = await post('recover', replacement)
    assert.equal(recovered.status, 200)
    assert.equal(await auth.identity(initial), null)
    assert.equal(await auth.identity(login.headers.get('set-cookie')), null)
    assert.equal(await auth.identity(recovered.headers.get('set-cookie')), student)
    assert.equal((await post('recover', replacement)).status, 401)
    assert.equal((await post('sign-in', credentials)).status, 401)
    const active = recovered.headers.get('set-cookie').split(';')[0]
    assert.equal((await post('sign-out', {}, origin, active)).status, 303)
    assert.equal(await auth.identity(active), null)
  } finally { await db.close() }
})
