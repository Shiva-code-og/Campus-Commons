import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { nodeHeaders } from '../http-headers.mjs'

test('every Set-Cookie reaches the browser, including the session after Google sign-in', async () => {
  const response = new Response(null, { status: 303, headers: [['Location', '/'], ['Cache-Control', 'no-store'],
    ['Set-Cookie', '__Host-campus_session=abc; Path=/; Secure; HttpOnly'], ['Set-Cookie', '__Host-campus_oauth=; Path=/; Max-Age=0']] })
  const server = createServer((req, res) => { res.writeHead(response.status, nodeHeaders(response.headers)); res.end() })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  try {
    const received = await fetch(`http://127.0.0.1:${server.address().port}/`, { redirect: 'manual' })
    assert.equal(received.status, 303)
    assert.equal(received.headers.get('location'), '/')
    assert.deepEqual(received.headers.getSetCookie(), ['__Host-campus_session=abc; Path=/; Secure; HttpOnly', '__Host-campus_oauth=; Path=/; Max-Age=0'])
  } finally { server.close() }
})
