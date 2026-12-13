import test from 'node:test'
import assert from 'node:assert/strict'
import { gitQuest } from '../../frontend/git-lab-client.js'

const { run, LEVELS } = gitQuest
const play = (level, commands) => {
  const state = level.start()
  const outputs = commands.map(command => run(state, command))
  return { state, outputs }
}

test('every Git Quest level can be finished with its own hints', () => {
  for (const level of LEVELS) {
    const { state, outputs } = play(level, level.hints)
    assert.equal(level.done(state), true, `${level.id} not complete after hints:\n${outputs.join('\n---\n')}`)
  }
})

test('Git Quest behaves like real git for common mistakes', () => {
  const [identity, init, firstCommit, , , , remote, , rejected, conflict] = LEVELS
  assert.equal(identity.done(play(identity, ['git status']).state), false)
  assert.match(play(identity, ['git status']).outputs[0], /not a git repository/)

  // Committing without telling git who you are.
  const anon = play(init, [])
  anon.state.config = {}
  run(anon.state, 'git init'); run(anon.state, 'git add .')
  assert.match(run(anon.state, 'git commit -m "x"'), /Author identity unknown/)

  // status explains staged / untracked; nothing to commit before add.
  const first = play(firstCommit, ['git status', 'git commit -m "too early"'])
  assert.match(first.outputs[0], /Untracked files/)
  assert.match(first.outputs[1], /nothing to commit/)
  assert.equal(firstCommit.done(first.state), false)

  // Push needs a remote.
  assert.match(play(remote, ['git push']).outputs[0], /No configured push destination/)

  // Rejected push until you pull.
  const reject = play(rejected, ['git push'])
  assert.match(reject.outputs[0], /rejected/)
  assert.equal(rejected.done(reject.state), false)

  // Conflict markers block the commit until resolved.
  const conflicted = play(conflict, ['git merge priya', 'git add index.html', 'git commit -m "oops"'])
  assert.match(conflicted.outputs[0], /CONFLICT/)
  assert.match(conflicted.outputs[2], /unmerged files/)
  assert.equal(conflict.done(conflicted.state), false)
  assert.match(run(conflicted.state, 'cat index.html'), /<<<<<<< HEAD/)
})
