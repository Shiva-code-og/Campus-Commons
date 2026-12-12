import test from 'node:test'
import assert from 'node:assert/strict'
import { createAiSettings } from '../ai-settings.mjs'
import { api } from '../worker.js'

test('personal Gemini credentials are validated, session-scoped, limited and never returned', async context => {
  let now = 1000
  const store = createAiSettings('test-model', () => now)
  const first = store.forSession('session-one', 'student')
  const other = store.forSession('session-two', 'another-student')
  const credential = 'example-gemini-credential-123'
  const modelUrl = 'https://generativelanguage.googleapis.com/v1beta/models/test-model'
  context.mock.method(globalThis,'fetch',async (url,options) => {
    assert.ok(String(url).startsWith(modelUrl))
    if (options.headers['x-goog-api-key'] !== credential) return Response.json({}, {status:403})
    return Response.json({supportedGenerationMethods:['generateContent']})
  })
  const request = (method, data, authenticated = true, origin = 'https://campus.example') =>
    api(new Request('https://campus.example/api/ai-settings', {
      method, headers:{ origin, ...(authenticated ? { 'x-campus-account-id':'student' } : {}) },
      body:data ? JSON.stringify(data) : undefined,
    }), {}, { AI_SETTINGS:first })
  try {
    assert.equal((await request('PUT', {key:credential},false)).status,401)
    assert.equal((await request('PUT', {key:credential},true,'https://untrusted.example')).status,403)
    assert.equal((await request('PUT', {key:'invalid-credential-12345'})).status,400)
    const connected=await request('PUT', {key:credential})
    assert.equal(connected.status,200)
    assert.deepEqual(await connected.json(),{connected:true,provider:'Gemini',model:'test-model'})
    assert.equal(other.status().connected,false)
    assert.deepEqual(other.environment(),{})
    const env=first.environment()
    for(let index=0;index<30;index++)await env.GEMINI_FETCH(modelUrl+':generateContent',{headers:{'x-goog-api-key':env.GEMINI_API_KEY}})
    assert.throws(()=>env.GEMINI_FETCH(modelUrl+':generateContent'),/quota/)
    assert.equal((await request('DELETE')).status,200)
    assert.throws(()=>env.GEMINI_FETCH(modelUrl+':generateContent'),/session/)
    assert.equal((await first.connect(credential)).status,200)
    assert.equal((await other.connect(credential)).status,200)
    store.clearStudent('student')
    assert.equal(first.status().connected,false)
    assert.equal(other.status().connected,true)
    assert.equal((await first.connect(credential)).status,200)
    now+=12*60*60*1000
    assert.deepEqual(first.environment(),{})
  } finally { store.close() }
})
