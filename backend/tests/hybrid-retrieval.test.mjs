import assert from 'node:assert/strict'
import test from 'node:test'
import { citedAnswer, hybridRank } from '../hybrid-retrieval.mjs'

test('hybrid retrieval combines keyword and semantic positions within authorized candidates', () => {
  const candidates = [
    { kind: 'post', id: 'keyword', rank: .8 },
    { kind: 'entry', id: 'both', rank: .04 },
    { kind: 'post', id: 'semantic', rank: 0 },
    { kind: 'team', id: 'low', rank: 0 },
  ]
  const vectors = { 'entry:both': .72, 'post:semantic': .86, 'team:low': .15, 'person:private': .99 }
  assert.deepEqual(hybridRank(candidates, vectors).map(row => row.id), ['both', 'keyword', 'semantic'])
  assert.deepEqual(hybridRank(candidates, null).map(row => row.id), ['keyword', 'both'])
})

test('generated answers require valid citations for all paragraphs', () => {
  assert.equal(citedAnswer('From the source [1].\n\nAlso see [2].', 2), 'From the source [1].\n\nAlso see [2].')
  for (const value of ['General advice.', 'Wrong source [9].', 'Wrong [1].\n\nNo citation.', 'Wrong [0].']) {
    assert.equal(citedAnswer(value, 2), '')
  }
})
