import test from 'node:test'
import assert from 'node:assert/strict'
import { gitQuest } from '../../frontend/git-lab-client.js'
import { gitQuestLevels } from '../git-lab.mjs'

const { run, LEVELS, shape, targetOf, levelDone, graphSvg, stageView, script } = gitQuest

test('server and game agree on level ids', () => {
  assert.deepEqual(LEVELS.map(level => level.id), gitQuestLevels)
})

test('every lesson can be finished by following its steps, and each step is detected', () => {
  for (const level of LEVELS.filter(item => item.type === 'lesson')) {
    const state = level.start()
    let step = 0
    for (const item of level.steps) {
      run(state, item.try)
      assert.equal(item.check(state, item.try), true, `${level.id}: step "${item.try}" not detected`)
      step++
    }
    assert.equal(levelDone(level, state, step), true, level.id)
  }
})

test('every challenge starts unsolved and its solution reaches the goal tree', () => {
  for (const level of LEVELS.filter(item => item.type === 'challenge')) {
    const start = level.start()
    assert.equal(levelDone(level, start, 0), false, `${level.id} is already solved at the start`)
    const solved = script(level.start(), level.solution)
    assert.equal(levelDone(level, solved, 0), true, `${level.id} solution does not reach the goal`)
    assert.match(graphSvg(solved), /<svg class="gv-graph"/)
    assert.match(stageView(solved), /Repository/)
  }
})

test('challenges accept any correct commands, not just the listed ones', () => {
  const feature = LEVELS.find(level => level.id === 'c-feature')
  const state = script(feature.start(), ['git branch login', 'git switch login', 'touch a.txt', 'git add a.txt', 'git commit -m "anything"', 'echo x > b.txt', 'git add .', 'git commit -m "whatever"'])
  assert.equal(levelDone(feature, state, 0), true)
  // Wrong branch name does not match.
  const wrong = script(feature.start(), ['git switch -c signin', 'touch a', 'git add .', 'git commit -m a', 'touch b', 'git add .', 'git commit -m b'])
  assert.equal(levelDone(feature, wrong, 0), false)
  // Dirty tree fails requireClean challenges.
  const three = LEVELS.find(level => level.id === 'c-three')
  const dirty = script(three.start(), [...three.solution, 'echo oops > extra.txt'])
  assert.equal(levelDone(three, dirty, 0), false)
  assert.notEqual(shape(targetOf(three)), shape(three.start()))
})

test('the simulated git explains common mistakes', () => {
  const state = LEVELS[0].start()
  assert.match(run(state, 'git status'), /not a git repository/)
  run(state, 'git init'); run(state, 'git add .')
  assert.match(run(state, 'git commit -m "x"'), /Author identity unknown/)
  const sync = LEVELS.find(level => level.id === 'c-sync').start()
  assert.match(run(sync, 'git push'), /rejected/)
  const conflict = LEVELS.find(level => level.id === 'l-conflict').start()
  assert.match(run(conflict, 'git merge priya'), /CONFLICT/)
  run(conflict, 'git add index.html')
  assert.match(run(conflict, 'git commit -m "oops"'), /unmerged files/)
})
