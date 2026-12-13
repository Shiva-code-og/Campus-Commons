import test from 'node:test'
import assert from 'node:assert/strict'
import { Circuit, readCommand, paletteFor, tokenize } from '../../frontend/gitcraft/circuit.js'
import { gitQuest } from '../../frontend/git-lab-client.js'

const { run, freshRepo, LEVELS, levelDone, script } = gitQuest

// The lab layout: the platform's output, two wires, a one-cell gap, then the station's input.
function lab() {
  const c = new Circuit(6, 4)
  c.set(2, 3, { type: 'source', fixed: true })
  c.set(3, 0, { type: 'target', fixed: true })
  c.set(2, 2, { type: 'wire' })
  c.set(3, 1, { type: 'wire' })
  return c
}

// Puts a command line on the platform the way a player would: one block per word, values as value blocks.
function blocks(line) {
  return tokenize(line).map(token => {
    const item = paletteFor([line]).find(entry => typeof token === 'object' ? entry.id === 'value' : entry.token === token)
    return typeof token === 'object' ? { ...item, value: token.value } : { ...item }
  })
}

test('a circuit with a gap never reaches the station', () => {
  const c = lab()
  assert.equal(c.route(), null)
  assert.equal(c.connected(), false)
  const { powered } = c.power()
  assert.ok(powered.has('2,2'), 'power reaches the wire before the gap')
  assert.ok(!powered.has('3,1') && !powered.has('3,0'), 'and stops there')
})

test('filling the gap routes power from the platform to the station', () => {
  const c = lab()
  c.set(2, 1, { type: 'wire' })
  assert.deepEqual(c.route(), [[2, 3], [2, 2], [2, 1], [3, 1], [3, 0]])
  assert.equal(c.shape(2, 1), 'corner')
})

test('an incomplete command (unarmed platform) powers nothing', () => {
  const c = lab()
  c.set(2, 1, { type: 'wire' })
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
  c.set(5, 1, { type: 'wire' })
  assert.deepEqual(c.route().at(-1), [5, 0])
  assert.equal(c.route().length, 9) // (0,3) up, along row 2 to (5,2), then up to (5,0)
})

test('palettes give each word one block, one pre-filled value block, and a wire last', () => {
  const palette = paletteFor(['git config --global user.name "Your Name"'])
  assert.deepEqual(palette.map(item => item.label), ['git', 'config', '--global', 'user.name', '"value"', 'wire'])
  assert.equal(palette.find(item => item.id === 'value').value, 'Your Name')
  assert.deepEqual(palette.map(item => item.kind), ['git', 'sub', 'flag', 'key', 'value', 'wire'])
  assert.equal(paletteFor(['echo "x" > about.html']).find(item => item.label === 'about.html').kind, 'file')
  for (const level of LEVELS.filter(level => level.type === 'challenge')) assert.ok(paletteFor(level.solution).length <= 18, level.id + ' hotbar fits')
})

test('the platform reads blocks left to right into a command line', () => {
  assert.deepEqual(readCommand([null, ...blocks('git config --global user.name "Riya Sharma"')]), { ok: true, text: 'git config --global user.name "Riya Sharma"' })
  assert.equal(readCommand([null, null, null]).ok, false)
  const [git, config] = blocks('git config')
  const gap = readCommand([git, null, config])
  assert.equal(gap.ok, false); assert.match(gap.error, /gap/); assert.equal(gap.text, 'git ▢ config')
  assert.match(readCommand(blocks('config --global')).error, /Start with git/)
  const empty = blocks('git commit -m "x"'); empty[3].value = '  '
  assert.match(readCommand(empty).error, /value block is empty/)
})

test('every command in every Git Quest level can be built from its own blocks', () => {
  for (const level of LEVELS) {
    const lines = level.type === 'lesson' ? level.steps.map(step => step.try) : level.solution
    for (const line of lines) {
      const palette = paletteFor(level.type === 'lesson' ? [line] : level.solution)
      const words = tokenize(line)
      for (const word of words) {
        const found = typeof word === 'object' ? palette.some(item => item.id === 'value') : palette.some(item => item.token === word)
        assert.ok(found, `${level.id}: no block for ${JSON.stringify(word)} in "${line}"`)
      }
      if (words.length > 6) assert.fail(`${level.id}: "${line}" needs ${words.length} sockets, the platform has 6`)
    }
  }
})

test('block-built commands run on the same Git engine as Git Quest and finish its levels', () => {
  const state = freshRepo()
  run(state, readCommand(blocks('git config --global user.name "Riya Sharma"')).text)
  run(state, readCommand(blocks('git config --global user.email "riya@college.edu"')).text)
  assert.deepEqual(state.config, { name: 'Riya Sharma', email: 'riya@college.edu' })
  assert.match(run(state, readCommand(blocks('git config --global')).text), /Try: git config/)
  // A challenge solved entirely through platform-read commands matches its goal tree.
  const challenge = LEVELS.find(level => level.id === 'c-three')
  const played = challenge.start()
  for (const line of challenge.solution) run(played, readCommand(blocks(line)).text)
  assert.ok(levelDone(challenge, played, 0))
  assert.ok(script)
})
