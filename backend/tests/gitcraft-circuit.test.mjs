import test from 'node:test'
import assert from 'node:assert/strict'
import { Circuit, readCommand } from '../../frontend/gitcraft/circuit.js'
import { gitQuest } from '../../frontend/git-lab-client.js'

// The Identity Lab layout: source under the platform, a lever, a gap, then the station's input.
function lab() {
  const c = new Circuit(6, 4)
  c.set(2, 3, { type: 'source', fixed: true })
  c.set(3, 0, { type: 'target', fixed: true })
  c.set(2, 2, { type: 'switch', on: false })
  c.set(3, 1, { type: 'wire' })
  return c
}

test('a circuit with a gap never reaches the machine, even with the lever on', () => {
  const c = lab()
  c.toggle(2, 2)
  assert.equal(c.route(), null)
  const { powered } = c.power()
  assert.ok(powered.has('2,2'), 'power reaches the lever')
  assert.ok(!powered.has('3,1') && !powered.has('3,0'), 'power stops at the gap')
})

test('filling the gap and pulling the lever routes power from the platform to the machine', () => {
  const c = lab()
  c.set(2, 1, { type: 'wire' })
  assert.equal(c.route(), null, 'the lever is still off')
  assert.ok(c.power().powered.has('2,2'), 'an off lever receives power at its input')
  assert.ok(!c.power().powered.has('2,1'), 'but does not pass it on')
  c.toggle(2, 2)
  assert.deepEqual(c.route(), [[2, 3], [2, 2], [2, 1], [3, 1], [3, 0]])
})

test('an unarmed platform (no valid command) powers nothing', () => {
  const c = lab()
  c.set(2, 1, { type: 'wire' }); c.toggle(2, 2)
  assert.equal(c.route(false), null)
  assert.equal(c.power(false).powered.size, 0)
})

test('wires take the shape of their neighbours: straight, corner, T, cross', () => {
  const c = new Circuit(5, 5)
  for (const [i, j] of [[2, 1], [2, 2], [2, 3], [1, 2], [3, 2]]) c.set(i, j, { type: 'wire' })
  assert.equal(c.shape(2, 2), 'cross')
  c.remove(1, 2)
  assert.equal(c.shape(2, 2), 't')
  c.remove(3, 2)
  assert.equal(c.shape(2, 2), 'straight')
  c.remove(2, 1); c.set(3, 2, { type: 'wire' })
  assert.equal(c.shape(2, 2), 'corner')
  assert.equal(c.shape(3, 2), 'end')
})

test('fixed ports cannot be removed or replaced, and pieces stay inside the grid', () => {
  const c = lab()
  assert.equal(c.remove(2, 3), false)
  assert.equal(c.set(3, 0, { type: 'wire' }), false)
  assert.equal(c.set(9, 9, { type: 'wire' }), false)
  assert.equal(c.get(3, 0).type, 'target')
})

test('a route may take any path the student builds, and picks the shortest one', () => {
  const c = new Circuit(6, 4)
  c.set(0, 3, { type: 'source', fixed: true }); c.set(5, 0, { type: 'target', fixed: true })
  for (let i = 0; i <= 5; i++) c.set(i, 2, { type: 'wire' })
  c.set(0, 2, { type: 'wire' }); c.set(5, 1, { type: 'wire' })
  assert.deepEqual(c.route().at(-1), [5, 0])
  assert.equal(c.route().length, 9) // (0,3) up, along row 2 to (5,2), then up to (5,0)
})

test('the platform reads blocks left to right into a command line', () => {
  const slot = (item, value) => ({ item, value })
  assert.deepEqual(readCommand([null, slot('git'), slot('config'), slot('global'), slot('name'), slot('value', 'Riya Sharma')]),
    { ok: true, text: 'git config --global user.name "Riya Sharma"' })
  assert.equal(readCommand([null, null, null]).ok, false)
  const gap = readCommand([slot('git'), null, slot('config')])
  assert.equal(gap.ok, false); assert.match(gap.error, /gap/); assert.equal(gap.text, 'git ▢ config')
  assert.match(readCommand([slot('config'), slot('global')]).error, /starts with the word git/)
  assert.match(readCommand([slot('git'), slot('config'), slot('global'), slot('name'), slot('value', '  ')]).error, /value block is empty/)
})

test('commands built from blocks run on the same Git engine as Git Quest', () => {
  const { run, freshRepo } = gitQuest
  const state = freshRepo()
  const slot = (item, value) => ({ item, value })
  run(state, readCommand([slot('git'), slot('config'), slot('global'), slot('name'), slot('value', 'Riya Sharma')]).text)
  run(state, readCommand([slot('git'), slot('config'), slot('global'), slot('email'), slot('value', 'riya@college.edu')]).text)
  assert.deepEqual(state.config, { name: 'Riya Sharma', email: 'riya@college.edu' })
  // A command missing its key is rejected by the engine with a hint, and changes nothing.
  assert.match(run(state, readCommand([slot('git'), slot('config'), slot('global')]).text), /Try: git config/)
  assert.deepEqual(state.config, { name: 'Riya Sharma', email: 'riya@college.edu' })
})
