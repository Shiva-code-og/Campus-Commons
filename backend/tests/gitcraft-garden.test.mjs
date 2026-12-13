import test from 'node:test'
import assert from 'node:assert/strict'
import { fileOf, coordOf, starterFiles } from '../../frontend/gitcraft/garden.js'
import { GARDEN_QUESTS, explainLine, labBook } from '../../frontend/gitcraft/book.js'
import { gitQuest } from '../../frontend/git-lab-client.js'

const { run, freshRepo, LEVELS } = gitQuest
const clone = value => JSON.parse(JSON.stringify(value))

function garden() {
  const state = freshRepo()
  state.config = { name: 'You', email: 'you@college.edu' }
  state.files = starterFiles()
  for (const line of ['git init', 'git add .', 'git commit -m "The garden as you found it"']) run(state, line)
  return state
}
// Applies a command or a build, then reports which experiments it completed.
function step(state, action) {
  const prev = clone(state)
  let line = ''
  if (typeof action === 'string') { line = action; run(state, line) } else action(state.files)
  return GARDEN_QUESTS.filter(q => q.check(state, prev, line)).map(q => q.id)
}

test('blocks are files named by their position', () => {
  assert.equal(fileOf(-3, 0, 22), '-3_0_22.blk')
  assert.deepEqual(coordOf('-3_0_22.blk'), [-3, 0, 22])
  assert.equal(coordOf('README.md'), null)
  assert.ok(Object.keys(starterFiles()).every(name => coordOf(name)))
})

test('the five garden experiments complete in order, and only when they should', () => {
  const s = garden()
  assert.deepEqual(step(s, files => { files[fileOf(0, 0, 25)] = 'stone' }), [], 'building alone saves nothing')
  step(s, 'git add .')
  assert.ok(step(s, 'git commit -m "Wall"').includes('build'))
  const created = step(s, 'git switch -c winter')
  assert.ok(!created.includes('shift'), 'creating a branch is not shifting between realities')
  step(s, files => { files[fileOf(1, 0, 25)] = 'snow' })
  step(s, 'git add .')
  assert.ok(step(s, 'git commit -m "Winter"').includes('branch'))
  assert.ok(step(s, 'git switch main').includes('shift'))
  assert.equal(s.files[fileOf(1, 0, 25)], undefined, 'switching to main removes winter\'s snow from the world')
  step(s, files => { files[fileOf(2, 0, 25)] = 'lamp' }); step(s, 'git add .'); step(s, 'git commit -m "Lamp"')
  assert.ok(step(s, 'git merge winter').includes('merge'))
  assert.equal(s.files[fileOf(1, 0, 25)], 'snow', 'the merge brings winter\'s snow into main')
  step(s, files => { delete files[fileOf(0, 0, 25)] })
  assert.ok(step(s, 'git restore .').includes('undo'))
  assert.equal(s.files[fileOf(0, 0, 25)], 'stone')
})

test('the same block changed on two branches becomes a conflict until resolved', () => {
  const s = garden()
  run(s, 'git switch -c storm'); s.files[fileOf(0, 0, 20)] = 'glass'; run(s, 'git add .'); run(s, 'git commit -m "Glass"')
  run(s, 'git switch main'); s.files[fileOf(0, 0, 20)] = 'wood'; run(s, 'git add .'); run(s, 'git commit -m "Wood"')
  assert.match(run(s, 'git merge storm'), /CONFLICT/)
  assert.match(s.files[fileOf(0, 0, 20)], /<<<<<<</)
  s.files[fileOf(0, 0, 20)] = 'glass'; run(s, 'git add .'); run(s, 'git commit -m "Keep the glass"')
  assert.equal(s.merging, null)
  assert.equal(Object.values(s.commits).filter(c => c.parents.length > 1).length, 1)
})

test('git restore . leaves new untracked blocks alone, as real Git does', () => {
  const s = garden()
  s.files[fileOf(5, 0, 25)] = 'flower'
  run(s, 'git restore .')
  assert.equal(s.files[fileOf(5, 0, 25)], 'flower')
})

test('the guide book explains every word of every command in every level', () => {
  for (const level of LEVELS) {
    const lines = level.type === 'lesson' ? level.steps.map(s => s.try) : level.solution
    for (const line of lines) for (const { word, meaning } of explainLine(line)) assert.ok(meaning.length > 8, `${level.id}: ${word}`)
    const book = labBook(level, 0, false, 0)
    assert.equal(book.solution.length, lines.length)
    assert.equal(Boolean(book.current), level.type === 'lesson')
  }
})
