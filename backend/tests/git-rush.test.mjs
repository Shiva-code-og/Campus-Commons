import test from 'node:test'
import assert from 'node:assert/strict'
import { LEVELS, MODES, createRun, replayRun, judge, optionsFor, allowedLines } from '../../frontend/rush/levels.js'

const perfect = level => level.steps.map(step => step.cmd)

test('every Git Rush wall has exactly one right passage among those it can show', () => {
  for (const level of LEVELS) {
    const runner = createRun(level.id, 'training')
    for (const step of level.steps) {
      assert.equal(runner.step, step)
      for (const line of [...step.wrong, ...(step.tricky || [])]) {
        assert.equal(judge(runner.state, step, line).ok, false, `${level.id}: "${line}" must be wrong for "${step.cmd}"`)
      }
      const before = JSON.stringify(runner.state)
      runner.pick(step.wrong[0])
      assert.equal(JSON.stringify(runner.state), before, 'a wrong pick never changes the repository')
      assert.ok(runner.pick(step.cmd).ok, `${level.id}: "${step.cmd}" must be right`)
    }
    assert.ok(runner.stats.done)
    assert.ok(level.steps.every(step => step.wrong.length >= 3), level.id + ' needs three wrong options per wall')
  }
})

test('other valid commands are accepted, because the repository is judged, not the text', () => {
  const branching = createRun('branching', 'easy')
  branching.pick('git branch feature')
  assert.ok(judge(branching.state, branching.step, 'git checkout feature').ok)
  const remote = createRun('remote', 'easy')
  for (const line of perfect(LEVELS.find(l => l.id === 'remote')).slice(0, 3)) remote.pick(line)
  assert.ok(judge(remote.state, remote.step, 'git merge origin/main').ok, 'merge origin/main does what pull does here')
  const recovery = createRun('recovery', 'easy')
  recovery.pick('git restore index.html'); recovery.pick('git revert HEAD')
  assert.ok(judge(recovery.state, recovery.step, 'git reset --soft HEAD~1').ok)
})

test('scores are replayed on the server; unfinished, impossible or tampered runs are refused', () => {
  for (const level of LEVELS) {
    const result = replayRun(level.id, 'easy', perfect(level))
    assert.ok(result, level.id)
    assert.equal(result.stars, 3)
    assert.equal(result.mistakes, 0)
  }
  const first = LEVELS[0]
  const clean = replayRun(first.id, 'medium', perfect(first))
  const sloppy = replayRun(first.id, 'medium', [first.steps[0].wrong[0], ...perfect(first)])
  assert.ok(sloppy.score < clean.score && sloppy.stars === 2)
  assert.equal(replayRun(first.id, 'easy', perfect(first).slice(0, 2)), null, 'unfinished')
  assert.equal(replayRun(first.id, 'easy', ['rm -rf /', ...perfect(first)]), null, 'not a passage')
  assert.equal(replayRun(first.id, 'easy', [...perfect(first), 'git init']), null, 'picks after the end')
  assert.equal(replayRun(first.id, 'training', perfect(first)), null, 'training is not scored')
  assert.equal(replayRun(first.id, 'endless', perfect(first)), null, 'endless is its own level')
  assert.equal(replayRun('nope', 'easy', ['git init']), null)
  const w = first.steps[0].wrong
  assert.equal(replayRun(first.id, 'easy', [w[0], w[1], w[2], ...perfect(first)]), null, 'three lives, then the run is over')
  // Endless: levels back to back until the last life goes.
  const next = LEVELS[1].steps[0].wrong
  const endless = [...LEVELS.flatMap(perfect), ...perfect(LEVELS[0]), next[0], next[1], next[2]]
  const result = replayRun('endless', 'endless', endless)
  assert.ok(result && result.walls === LEVELS.reduce((n, l) => n + l.steps.length, 0) + 3)
  assert.equal(replayRun('endless', 'endless', LEVELS.flatMap(perfect)), null, 'endless ends only when the lives run out')
})

test('passages: one right answer in a random place, as many as the mode asks for', () => {
  const step = LEVELS[2].steps[0]
  const seen = new Set()
  for (let i = 0; i < 60; i++) {
    const options = optionsFor(step, 'medium')
    assert.equal(options.length, MODES.medium.choices)
    assert.equal(options.filter(line => line === step.cmd).length, 1)
    assert.ok(options.every(line => allowedLines(step).has(line)))
    seen.add(options.indexOf(step.cmd))
  }
  assert.ok(seen.size >= 3, 'the right passage moves around')
  assert.ok(optionsFor(step, 'hard').some(line => step.tricky.includes(line)), 'hard shows look-alike commands')
  assert.equal(optionsFor(step, 'easy').length, 3)
})

test('Git Rush runs are saved only after the server replays them; bests, stars and the board', async () => {
  const { api } = await import('../worker.js')
  const { testDatabase } = await import('./database.mjs')
  const DB = await testDatabase()
  const origin = 'https://campus.example'
  const call = async (user, path, method = 'GET', body, expected = 200) => {
    const response = await api(new Request(origin + '/api/' + path, { method, headers: { origin, 'x-campus-account-id': user }, body: body && JSON.stringify(body) }), DB, {})
    const result = await response.json()
    assert.equal(response.status, expected, `${user} ${path} ${JSON.stringify(result)}`)
    return result
  }
  try {
    for (const [user, name, college] of [['a', 'Asha', 'VIT'], ['b', 'Bala', 'VIT'], ['c', 'Chitra', 'IIIT Hyderabad']]) {
      await call(user, 'profile', 'PUT', { name, college, branch: 'CSE', year: '2nd year' })
    }
    const first = LEVELS[0]
    await call('a', 'git-rush/run', 'PUT', { level: first.id, mode: 'easy', score: 999999, picks: ['git init'] }, 422)
    await call('a', 'git-rush/run', 'PUT', { level: first.id, mode: 'training', picks: perfect(first) }, 400)
    await call('a', 'git-rush/run', 'PUT', { level: 'secret', mode: 'easy', picks: perfect(first) }, 400)
    const sloppy = await call('a', 'git-rush/run', 'PUT', { level: first.id, mode: 'easy', picks: [first.steps[0].wrong[0], ...perfect(first)] })
    assert.equal(sloppy.result.stars, 2)
    assert.ok(sloppy.best)
    const clean = await call('a', 'git-rush/run', 'PUT', { level: first.id, mode: 'hard', picks: perfect(first) })
    assert.ok(clean.best && clean.progress.levels[first.id].stars === 3)
    const again = await call('a', 'git-rush/run', 'PUT', { level: first.id, mode: 'easy', picks: perfect(first) })
    assert.equal(again.best, false, 'a lower score does not replace the best')
    assert.equal(again.progress.levels[first.id].best, clean.result.score)
    assert.equal(again.progress.mastery.config.miss, 0)
    assert.equal(again.progress.mastery.init.miss, 1)
    assert.equal(again.progress.runs, 3)
    await call('b', 'git-rush/run', 'PUT', { level: first.id, mode: 'easy', picks: perfect(first) })
    await call('c', 'git-rush/run', 'PUT', { level: first.id, mode: 'easy', picks: perfect(first) })
    const board = await call('b', 'git-rush/leaderboard')
    assert.deepEqual(board.top.map(row => row.name), ['Asha', 'Bala'])
    assert.equal((await call('b', 'git-rush/leaderboard?scope=all')).top.length, 3)
    await call('a', 'git-lab/settings', 'PUT', { leaderboard: false })
    assert.deepEqual((await call('b', 'git-rush/leaderboard')).top.map(row => row.name), ['Bala'], 'the Git Lab opt-out hides Git Rush scores too')
  } finally {
    await DB.close?.()
  }
})

test('command pieces: words in order with a role, decoys never include the answer, build scoring is replayed', async () => {
  const { piecesOf, pieceOptions, scorePieces } = await import('../../frontend/rush/levels.js')
  assert.deepEqual(piecesOf('git config --global user.name "Asha"').map(p => [p.text, p.role]),
    [['git', 'program'], ['config', 'command'], ['--global', 'option'], ['user.name', 'setting'], ['"Asha"', 'message']])
  assert.deepEqual(piecesOf('git remote add origin https://github.com/asha/site.git').map(p => p.role), ['program', 'command', 'command', 'remote', 'address'])
  assert.deepEqual(piecesOf('git switch -c login').map(p => p.role), ['program', 'command', 'option', 'branch'])
  for (const level of LEVELS) for (const step of level.steps) for (const piece of piecesOf(step.cmd)) for (const mode of ['easy', 'hard']) {
    const options = pieceOptions(piece, mode)
    assert.equal(options.filter(text => text === piece.text).length, 1, `${piece.text} appears once`)
    assert.equal(options.length, MODES[mode].choices)
  }
  const first = LEVELS[0], words = first.steps.flatMap(step => piecesOf(step.cmd).map(p => p.text))
  const clean = scorePieces(first.id, 'easy', words)
  const sloppy = scorePieces(first.id, 'easy', ['npm', ...words])
  assert.ok(clean.bonus > sloppy.bonus && sloppy.misses === 1)
  assert.equal(scorePieces(first.id, 'easy', words.slice(1)), null, 'out of order never finishes')
  assert.equal(scorePieces(first.id, 'easy', words.slice(0, -1)), null, 'unfinished')
  assert.equal(scorePieces(first.id, 'training', words).bonus, 0)
  const withBuild = replayRun(first.id, 'easy', perfect(first), words), without = replayRun(first.id, 'easy', perfect(first))
  assert.equal(withBuild.score, without.score + clean.bonus)
  assert.equal(replayRun(first.id, 'easy', perfect(first), ['git']), null, 'a half build is refused')
})

test('daily challenge: same three levels for everyone, verified scores, best per day, streaks and a daily board', async () => {
  const { dailyLevels, todayIST, DAILY } = await import('../../frontend/rush/levels.js')
  const day = todayIST(), levels = dailyLevels(day)
  assert.equal(levels.length, 3)
  assert.deepEqual(dailyLevels(day).map(l => l.id), levels.map(l => l.id), 'deterministic')
  assert.ok(levels.every((l, i) => i === 0 || l.n > levels[i - 1].n), 'in learning order')
  assert.ok(DAILY.test('daily:' + day))
  const all = levels.flatMap(perfect)
  const run = replayRun('daily:' + day, 'medium', all)
  assert.ok(run && run.done && run.walls === all.length)
  assert.equal(replayRun('daily:' + day, 'easy', all), null, 'daily is always Medium')
  const lives = levels[0].steps[0].wrong
  const short = replayRun('daily:' + day, 'medium', [lives[0], lives[1], lives[2]])
  assert.ok(short && !short.done && short.score === 0, 'running out of lives still counts as a played day')

  const { api } = await import('../worker.js')
  const { testDatabase } = await import('./database.mjs')
  const DB = await testDatabase()
  const origin = 'https://campus.example'
  const call = async (user, path, method = 'GET', body, expected = 200) => {
    const response = await api(new Request(origin + '/api/' + path, { method, headers: { origin, 'x-campus-account-id': user }, body: body && JSON.stringify(body) }), DB, {})
    const result = await response.json()
    assert.equal(response.status, expected, `${user} ${path} ${JSON.stringify(result)}`)
    return result
  }
  try {
    for (const [user, name] of [['a', 'Asha'], ['b', 'Ravi']]) await call(user, 'profile', 'PUT', { name, college: 'VIT', branch: 'CSE', year: '2nd year' })
    const empty = await call('a', 'git-rush/daily')
    assert.equal(empty.day, day); assert.equal(empty.streak, 0); assert.equal(empty.levels.length, 3); assert.equal(empty.played, false)
    await call('a', 'git-rush/run', 'PUT', { level: 'daily:2020-01-01', mode: 'medium', picks: all }, 400)
    await call('a', 'git-rush/run', 'PUT', { level: 'daily:' + day, mode: 'medium', picks: ['git init'] }, 422)
    const first = await call('a', 'git-rush/run', 'PUT', { level: 'daily:' + day, mode: 'medium', picks: [lives[0], lives[1], lives[2]] })
    assert.equal(first.daily.streak, 1)
    const better = await call('a', 'git-rush/run', 'PUT', { level: 'daily:' + day, mode: 'medium', picks: all })
    assert.ok(better.best && better.daily.best === run.score)
    const worse = await call('a', 'git-rush/run', 'PUT', { level: 'daily:' + day, mode: 'medium', picks: [lives[0], lives[1], lives[2]] })
    assert.equal(worse.best, false); assert.equal(worse.daily.best, run.score, 'the best score of the day is kept')
    // A streak counts consecutive days.
    const yesterday = todayIST(Date.now() - 864e5), before = todayIST(Date.now() - 2 * 864e5)
    for (const d of [yesterday, before]) await DB.prepare('INSERT INTO git_rush_daily(student, day, score) VALUES (?, ?, 10)').bind('a', d).run()
    assert.equal((await call('a', 'git-rush/daily')).streak, 3)
    await call('b', 'git-rush/run', 'PUT', { level: 'daily:' + day, mode: 'medium', picks: [...levels[0].steps.map(s => s.cmd), ...levels[1].steps[0].wrong.slice(0, 3)] })
    const top = (await call('b', 'git-rush/daily')).top
    assert.deepEqual(top.map(row => row.name), ['Asha', 'Ravi'])
    assert.ok(top[1].you)
    assert.equal((await call('a', 'git-rush')).total, 0, 'daily scores do not change level totals')
  } finally { await DB.close?.() }
})
