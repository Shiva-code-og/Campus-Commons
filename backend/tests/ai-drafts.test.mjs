import test from 'node:test'
import assert from 'node:assert/strict'
import { aiDrafts } from '../ai-drafts.mjs'

test('asynchronous drafts are session-scoped and recovery clears outstanding results', async () => {
  const drafts = aiDrafts()
  const first = drafts.forSession('session-a', 'student-a')
  const otherTab = drafts.forSession('session-b', 'student-a')
  const stranger = drafts.forSession('session-c', 'student-b')
  const firstJob = first.start(async () => ({ title: 'Internship draft' }))
  assert.equal(first.get(firstJob).state, 'processing')
  assert.equal(first.start(() => {}), null)
  assert.equal(otherTab.get(firstJob), null)
  assert.equal(stranger.get(firstJob), null)
  const otherJob = otherTab.start(async () => ({ title: 'Second draft' }))
  const strangerJob = stranger.start(async () => ({ title: 'Other student' }))
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(first.get(firstJob), { state: 'completed', draft: { title: 'Internship draft' } })
  drafts.clearStudent('student-a')
  assert.equal(first.get(firstJob), null)
  assert.equal(otherTab.get(otherJob), null)
  assert.equal(stranger.get(strangerJob).state, 'completed')
})
