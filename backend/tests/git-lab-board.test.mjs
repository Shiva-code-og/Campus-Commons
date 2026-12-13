import test from 'node:test'
import assert from 'node:assert/strict'
import { api } from '../worker.js'
import { testDatabase } from './database.mjs'
import { verifyLevel } from '../git-lab-verify.mjs'
import { gitQuestLevels, badgesOf } from '../git-lab.mjs'
import { gitQuest } from '../../frontend/git-lab-client.js'

const linesOf = level => level.type === 'lesson' ? level.steps.map(step => step.try) : level.solution

test('the server replay accepts every level played correctly, and refuses unfinished or fake ones', () => {
  for (const level of gitQuest.LEVELS) assert.ok(verifyLevel(level.id, linesOf(level)), level.id)
  assert.equal(verifyLevel('l-init', []), false, 'no commands')
  assert.equal(verifyLevel('l-init', ['git status']), false, 'wrong command')
  assert.equal(verifyLevel('c-three', ['git add .', 'git commit -m "only one"']), false, 'challenge not matched')
  assert.equal(verifyLevel('l-config', ['git config --global user.name "A"']), false, 'half a lesson')
  assert.equal(verifyLevel('l-init', 'git init'), false, 'not a list')
  assert.equal(verifyLevel('l-init', [{ evil: true }]), false, 'not strings')
  assert.equal(verifyLevel('l-init', Array(201).fill('git init')), false, 'too many commands')
  assert.equal(verifyLevel('nope', ['git init']), false, 'unknown level')
  // Extra exploring commands around the real ones are fine.
  assert.ok(verifyLevel('l-init', ['ls', 'git status', 'git init', 'git status']))
})

test('badges come from verified levels', () => {
  assert.deepEqual(badgesOf([]), [])
  assert.deepEqual(badgesOf(['l-commit']).map(b => b.id), ['first-commit'])
  assert.deepEqual(badgesOf(gitQuestLevels, true).map(b => b.id), ['first-commit', 'history', 'branches', 'merge', 'remote', 'conflict', 'graduate', 'github'])
})

test('progress is verified, XP is computed by the server, and the leaderboard respects campus and opt-outs', async () => {
  const DB = await testDatabase()
  const origin = 'https://campus.example'
  const call = async (user, path, method = 'GET', body, expected = 200) => {
    const response = await api(new Request(origin + '/api/' + path, { method, headers: { origin, 'x-campus-account-id': user }, body: body && JSON.stringify(body) }), DB, {})
    const result = await response.json()
    assert.equal(response.status, expected, `${user} ${path} ${JSON.stringify(result)}`)
    return result
  }
  const level = id => gitQuest.LEVELS.find(item => item.id === id)
  const play = (user, id) => call(user, 'git-lab/level', 'PUT', { level: id, commands: linesOf(level(id)) })
  try {
    for (const [user, name, college] of [['a', 'Asha', 'VIT'], ['b', 'Bala', 'VIT'], ['c', 'Chitra', 'IIIT Hyderabad'], ['d', 'Dev', 'VIT']]) {
      await call(user, 'profile', 'PUT', { name, college, branch: 'CSE', year: '2nd year' })
    }
    // A client claiming a level without the commands that finish it gets nothing.
    await call('a', 'git-lab/level', 'PUT', { level: 'c-two' }, 422)
    await call('a', 'git-lab/level', 'PUT', { level: 'c-two', commands: ['git status'] }, 422)
    assert.equal((await call('a', 'git-lab')).xp, 0)
    // Asha: 3 lessons + 1 challenge = 250 XP. Bala: 1 lesson. Chitra (other college): 2 lessons. Dev: nothing.
    for (const id of ['l-config', 'l-init', 'l-add', 'l-commit', 'c-three']) await play('a', id)
    await play('a', 'l-commit')
    const asha = await call('a', 'git-lab')
    assert.equal(asha.xp, 4 * 50 + 100)
    assert.deepEqual(asha.badges.map(b => b.id), ['first-commit'])
    await play('b', 'l-config')
    for (const id of ['l-config', 'l-init']) await play('c', id)
    const campus = await call('a', 'git-lab/leaderboard')
    assert.equal(campus.scope, 'campus')
    assert.deepEqual(campus.top.map(row => [row.name, row.xp, row.rank]), [['Asha', 300, 1], ['Bala', 50, 2]])
    assert.ok(campus.top[0].you && campus.top[0].badges.includes('🌱'))
    assert.deepEqual(campus.me, { xp: 300, rank: 1, onBoard: true })
    const all = await call('b', 'git-lab/leaderboard?scope=all')
    assert.deepEqual(all.top.map(row => row.name), ['Asha', 'Chitra', 'Bala'])
    assert.equal(all.me.rank, 3)
    assert.ok(!JSON.stringify(all).includes('@'), 'no email addresses on the board')
    // Leaving the board hides the student and their profile badges from others.
    await call('a', 'git-lab/settings', 'PUT', { leaderboard: false })
    assert.deepEqual((await call('b', 'git-lab/leaderboard')).top.map(row => row.name), ['Bala'])
    assert.equal((await call('a', 'git-lab/leaderboard')).me.rank, null)
    assert.deepEqual((await call('b', 'git-lab/badges/a')).badges, [])
    assert.equal((await call('a', 'git-lab/badges/a')).badges.length, 1, 'still visible to herself')
    await call('a', 'git-lab/settings', 'PUT', { leaderboard: true })
    assert.deepEqual((await call('b', 'git-lab/badges/a')).badges.map(b => b.title), ['First Commit'])
    await call('a', 'git-lab/settings', 'PUT', { leaderboard: 'yes' }, 400)
  } finally {
    await DB.close?.()
  }
})
