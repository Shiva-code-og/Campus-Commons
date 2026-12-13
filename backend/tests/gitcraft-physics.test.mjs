import test from 'node:test'
import assert from 'node:assert/strict'
import { Body, HEIGHT, RADIUS } from '../../frontend/gitcraft/physics.js'

const box = (x0, y0, z0, x1, y1, z1) => ({ min: { x: x0, y: y0, z: z0 }, max: { x: x1, y: y1, z: z1 } })
const block = (x, y, z) => box(x, y, z, x + 1, y + 1, z + 1)
const embedded = body => body.colliders.some(b => body.overlaps(b))
let seed = 7
const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647

// A room like the lab: floor, four walls, a stepped dais, a platform, a narrow gap, pots and a shelf.
function room() {
  return [
    box(-11, -1, -9, 11, 0, 9),
    box(-11, 0, -9, -10, 7, 9), box(10, 0, -9, 11, 7, 9), box(-11, 0, -9, 11, 7, -8), box(-11, 0, 8, 11, 7, 9),
    box(-1.5, 0, -4, 1.5, .3, -1), box(-1.1, .3, -3.6, 1.1, .6, -1.4), box(-.7, .6, -3.2, .7, .9, -1.8),
    box(-3.7, 0, -.3, 3.7, .45, .7),
    box(5, 0, 2, 5.5, 2, 3), box(5.9, 0, 2, 6.4, 2, 3),             // a 0.4 m gap: too narrow to pass
    box(-8, 0, 5, -7.45, .5, 5.55), box(-9.4, 0, 1, -8.8, 2.6, 3),
  ]
}

test('the body slides along walls instead of stopping dead', () => {
  const body = new Body({ x: 0, y: 0, z: 7 }, room())
  for (let i = 0; i < 120; i++) body.step(1 / 60, { x: 3, z: 3 }, false)   // diagonally into the front wall
  assert.ok(body.position.x > 4, 'kept moving along the wall')
  assert.ok(body.position.z <= 8 - RADIUS + 1e-3)
  assert.ok(!embedded(body))
})

test('steps onto the dais, and onto a ledge mid-jump', () => {
  const body = new Body({ x: 0, y: 0, z: 1.5 }, room())
  for (let i = 0; i < 90; i++) body.step(1 / 60, { x: 0, z: -3 }, false)
  assert.ok(body.position.y > .5, 'climbed the tiers: ' + body.position.y)
  const ledge = new Body({ x: 0, y: 0, z: 2.4 }, [box(-5, -1, -5, 5, 0, 5), box(-5, 0, -5, 5, 1, 1)])
  let top = 0
  for (let i = 0; i < 90; i++) { ledge.step(1 / 60, { x: 0, z: -3 }, i === 8); top = Math.max(top, ledge.position.y) }
  assert.ok(ledge.position.y >= 1 - 1e-3 && ledge.position.z < 1, 'jumped up onto the 1 m ledge')
})

test('a block growing inside the player pushes the player out, never traps them', () => {
  const walls = room()
  const body = new Body({ x: 3, y: 0, z: 4 }, walls)
  body.step(1 / 60, { x: 0, z: 0 }, false)
  body.colliders = [...walls, block(2, 0, 3), block(3, 0, 3), block(2, 1, 3), block(3, 1, 3)]   // a 2-high wall appears through the body
  body.step(1 / 60, { x: 0, z: 0 }, false)
  assert.ok(!embedded(body), 'pushed out')
  body.colliders = [...walls, block(2, 0, 3), block(3, 0, 3), block(2, 0, 4), block(3, 0, 4)]   // a 1-high floor appears under it
  body.step(1 / 60, { x: 0, z: 0 }, false)
  assert.ok(!embedded(body))
})

test('jump buffering and coyote time make jumps forgiving', () => {
  const ground = [box(-5, -1, -5, 5, 0, 0)]
  const body = new Body({ x: 0, y: 0, z: -.5 }, ground)
  for (let i = 0; i < 120 && body.onGround; i++) body.step(1 / 60, { x: 0, z: 3 }, false)   // walk off the edge
  assert.equal(body.onGround, false)
  body.step(1 / 60, { x: 0, z: 3 }, true)                                  // late jump still counts
  assert.ok(body.velocity.y > 5, 'coyote jump')
})

test('teleports never land inside things', () => {
  const body = new Body({ x: 0, y: 0, z: 5 }, room())
  body.teleport({ x: 0, y: 0, z: 0 })   // the middle of the platform
  assert.ok(!embedded(body))
})

test('a bot playing for 10 simulated minutes in a changing voxel world never ends a frame stuck inside anything', () => {
  const walls = room()
  const body = new Body({ x: 0, y: 0, z: 5 }, walls)
  const cells = new Map()
  let wish = { x: 0, z: 0 }, frames = 0, worst = 0, visited = new Set()
  for (let t = 0; t < 60 * 60 * 10; t++) {
    if (t % 90 === 0) { const a = rand() * Math.PI * 2, s = rand() < .3 ? 6.2 : 3.4; wish = { x: Math.cos(a) * s, z: Math.sin(a) * s } }
    // Every half second, the world "switches": random blocks appear and vanish, sometimes on the player.
    if (t % 30 === 0) {
      for (let k = 0; k < 6; k++) {
        const near = rand() < .4
        const x = near ? Math.floor(body.position.x + rand() * 2 - 1) : Math.floor(rand() * 18 - 9)
        const z = near ? Math.floor(body.position.z + rand() * 2 - 1) : Math.floor(rand() * 14 - 7)
        const y = Math.floor(rand() * 3), key = x + ',' + y + ',' + z
        if (cells.has(key)) cells.delete(key); else cells.set(key, block(x, y, z))
      }
      body.colliders = [...walls, ...cells.values()]
    }
    body.step(1 / 60, wish, rand() < .02)
    frames++
    if (embedded(body)) worst++
    assert.ok(body.position.y > -8 && Number.isFinite(body.position.x), 'stays in the world')
    visited.add(Math.floor(body.position.x / 2) + ',' + Math.floor(body.position.z / 2))
  }
  assert.equal(worst, 0, `stuck inside a collider in ${worst} of ${frames} frames`)
  assert.ok(visited.size > 25, 'explored the room: ' + visited.size + ' areas')
  assert.ok(body.unstuck > 0, 'the push-out was exercised')
  assert.ok(HEIGHT === 1.8)
})
