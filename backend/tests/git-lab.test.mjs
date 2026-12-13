import test from 'node:test'
import assert from 'node:assert/strict'
import { api } from '../worker.js'
import { testDatabase } from './database.mjs'

test('Git Lab saves quest progress and verifies a real GitHub setup', async () => {
  const DB = await testDatabase()
  const origin = 'https://campus.example'
  const seen = []
  const github = { users: { asha: true }, repos: { 'asha/git-quest': [{ commit: { message: 'My first commit' } }] } }
  const env = { GITHUB_FETCH: async url => {
    const path = new URL(url).pathname
    seen.push(path)
    let match
    if ((match = /^\/users\/([^/]+)$/.exec(path))) return new Response('{}', { status: github.users[match[1]] ? 200 : 404 })
    if ((match = /^\/repos\/([^/]+\/[^/]+)$/.exec(path))) return new Response('{}', { status: github.repos[match[1]] ? 200 : 404 })
    if ((match = /^\/repos\/([^/]+\/[^/]+)\/commits$/.exec(path))) return Response.json(github.repos[match[1]] || [], { status: github.repos[match[1]] ? 200 : 409 })
    return new Response('{}', { status: 404 })
  } }
  const call = async (path, method = 'GET', body, expected = 200) => {
    const response = await api(new Request(origin + '/api/' + path, { method, headers: { origin, 'x-campus-account-id': 'a' }, body: body && JSON.stringify(body) }), DB, env)
    const result = await response.json()
    assert.equal(response.status, expected, path + ' ' + JSON.stringify(result))
    return result
  }
  try {
    await call('profile', 'PUT', { name: 'Asha', college: 'VIT', branch: 'CSE', year: '2nd year' })
    assert.deepEqual((await call('git-lab')).levels, [])
    await call('git-lab/level', 'PUT', { level: 'l-config', commands: ['git config --global user.name "Asha"', 'git config --global user.email "asha@vit.ac.in"'] })
    await call('git-lab/level', 'PUT', { level: 'l-init', commands: ['git init'] })
    await call('git-lab/level', 'PUT', { level: 'l-init', commands: ['git init'] })
    await call('git-lab/level', 'PUT', { level: 'hack-the-planet' }, 400)
    assert.deepEqual((await call('git-lab')).levels.sort(), ['l-config', 'l-init'])

    await call('git-lab/verify', 'POST', { username: 'not a name!' }, 400)
    const missingRepo = await call('git-lab/verify', 'POST', { username: 'nobody' })
    assert.deepEqual([missingRepo.account, missingRepo.repository, missingRepo.verified], [false, false, false])
    const ok = await call('git-lab/verify', 'POST', { username: '@asha' })
    assert.deepEqual([ok.account, ok.repository, ok.commit, ok.verified, ok.message], [true, true, true, true, 'My first commit'])
    assert.equal(ok.progress.github_username, 'asha')
    assert.ok(ok.progress.github_verified_at)
    const profile = await DB.prepare('SELECT details FROM profiles WHERE id=?').bind('a').first()
    assert.equal(JSON.parse(profile.details).github, 'https://github.com/asha')

    // Rate limit: 10 checks per hour.
    for (let i = 0; i < 8; i++) await call('git-lab/verify', 'POST', { username: 'asha' })
    await call('git-lab/verify', 'POST', { username: 'asha' }, 429)
  } finally { await DB.close() }
})
