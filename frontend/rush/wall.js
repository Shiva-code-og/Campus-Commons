// An approaching stone wall with one passage per lane. Each passage has an iron door and a plate above it
// with the command's symbol and full text, all styled the same. A glowing line on the floor in front of the
// wall marks the moment choices lock. Doors open (slide up) for the right passage only.
import * as THREE from 'three'
import { signTexture } from './textures.js'
import { iconOf } from './levels.js'
import { LANE } from './arena.js'

export const WALL_HALF = 6.55, GATE_W = 1.8, GATE_H = 2.75, WALL_H = 5.6, DEPTH = 1

let materials = null
function sharedMaterials(brickMap, brickBump, doorTex, glowTex) {
  if (materials) return materials
  materials = {
    stone: new THREE.MeshStandardMaterial({ map: brickMap, bumpMap: brickBump, bumpScale: 2.5, roughness: .9, color: '#cbb8a6' }),
    frame: new THREE.MeshStandardMaterial({ map: brickMap, roughness: .9, color: '#6e5a4c' }),
    door: new THREE.MeshStandardMaterial({ map: doorTex.color, bumpMap: doorTex.bump, bumpScale: 3, roughness: .5, metalness: .7 }),
    line: new THREE.MeshBasicMaterial({ color: '#ffb347', transparent: true, opacity: .55, blending: THREE.AdditiveBlending, depthWrite: false }),
    flame: new THREE.SpriteMaterial({ map: glowTex, color: '#ffb35a', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }),
  }
  return materials
}

function uvBox(w, h, d, unit = 2.2) {
  const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, n = g.attributes.normal
  for (let i = 0; i < uv.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i))
    const [a, b] = ax > .5 ? [d, h] : ay > .5 ? [w, d] : [w, h]
    uv.setXY(i, uv.getX(i) * a / unit, uv.getY(i) * b / unit)
  }
  return g
}

export const laneX = (lane, count) => (lane - (count - 1) / 2) * LANE

// options: commands left to right. textures: { brickMap, brickBump, door, glow }. lock: distance of the lock line.
export function createWall(scene, options, textures, { lock = 4 } = {}) {
  const m = sharedMaterials(textures.brickMap, textures.brickBump, textures.door, textures.glow)
  const group = new THREE.Group()
  const geometries = [], signs = []
  const add = (geometry, material, x, y, z, shadow = true) => {
    geometries.push(geometry)
    const mesh = new THREE.Mesh(geometry, material); mesh.position.set(x, y, z); mesh.castShadow = shadow; mesh.receiveShadow = true; group.add(mesh); return mesh
  }
  const count = options.length, xs = options.map((_, i) => laneX(i, count))
  const props = textures.props
  let doors
  const plates = []
  const sign = (x, i, y, z, w, h) => {
    const texture = signTexture(iconOf(options[i]), options[i], { key: String(i + 1) })
    const material = new THREE.MeshStandardMaterial({ map: texture, emissiveMap: texture, emissive: '#ffffff', emissiveIntensity: .45, roughness: .7 })
    signs.push(texture, material); plates[i] = material
    add(new THREE.PlaneGeometry(w, h), material, x, y, z, false)
  }
  if (props) {
    // Modelled wall: one gate section per lane, end sections out to the edges, portcullis doors, framed plates.
    doors = xs.map((x, i) => {
      const gate = props.make('Gate'); gate.position.set(x, 0, 0); group.add(gate)
      const frame = props.make('PlateFrame', { shadow: false }); frame.position.set(x, 3.85, .58); group.add(frame)
      sign(x, i, 3.85, .567, 2.34, 1.4)
      const door = props.make('Door'); door.position.set(x, 0, .05); group.add(door)
      return door
    })
    const edge = count * LANE / 2, rest = WALL_HALF - edge, pieces = Math.max(1, Math.round(rest / 1.4)), w = rest / pieces
    for (let k = 0; k < pieces; k++) for (const s of [-1, 1]) {
      const end = props.make('WallEnd'); end.scale.x = w / 1.4; end.position.set(s * (edge + w * (k + .5)), 0, 0); group.add(end)
    }
    for (let i = 0; i <= count; i++) {
      const x = (i - count / 2) * LANE
      const torch = props.make('WallTorch', { shadow: false }); torch.position.set(x, 2.15, .5); group.add(torch)
      const flame = new THREE.Sprite(m.flame); flame.position.set(x, 2.5, .78); flame.scale.setScalar(.75); group.add(flame)
    }
  } else {
  // Solid stone between the openings.
  let from = -WALL_HALF
  for (const x of [...xs, null]) {
    const to = x === null ? WALL_HALF : x - GATE_W / 2
    if (to - from > .01) add(uvBox(to - from, GATE_H, DEPTH), m.stone, (from + to) / 2, GATE_H / 2, 0)
    if (x !== null) from = x + GATE_W / 2
  }
  add(uvBox(WALL_HALF * 2, WALL_H - GATE_H, DEPTH), m.stone, 0, (GATE_H + WALL_H) / 2, 0)
  for (let x = -WALL_HALF + .4; x < WALL_HALF; x += 1.35) add(uvBox(.75, .6, DEPTH + .1), m.stone, x, WALL_H + .3, 0)
  // Frames, doors and plates.
  doors = xs.map((x, i) => {
    add(uvBox(.18, GATE_H + .2, DEPTH + .14), m.frame, x - GATE_W / 2 - .02, GATE_H / 2, 0)
    add(uvBox(.18, GATE_H + .2, DEPTH + .14), m.frame, x + GATE_W / 2 + .02, GATE_H / 2, 0)
    add(uvBox(GATE_W + .4, .24, DEPTH + .16), m.frame, x, GATE_H + .08, 0)
    const door = add(new THREE.BoxGeometry(GATE_W, GATE_H, .14), m.door, x, GATE_H / 2, .05)
    const plateW = Math.min(LANE - .1, 2.5), plateH = plateW * 620 / 1024
    sign(x, i, GATE_H + .32 + plateH / 2, DEPTH / 2 + .02, plateW, plateH)
    return door
  })
  // Small torches between the openings.
  for (let i = 0; i <= count; i++) {
    const x = i === 0 ? xs[0] - LANE / 2 : i === count ? xs[count - 1] + LANE / 2 : (xs[i - 1] + xs[i]) / 2
    const flame = new THREE.Sprite(m.flame); flame.position.set(x, 2.3, DEPTH / 2 + .25); flame.scale.setScalar(.7); group.add(flame)
  }
  }
  const line = add(new THREE.PlaneGeometry(WALL_HALF * 2 - .8, .22), m.line, 0, .03, DEPTH / 2 + lock, false)
  line.rotation.x = -Math.PI / 2

  scene.add(group)
  const opening = new Set()
  let shake = 0, sink = 0, time = 0
  return {
    group, options, xs,
    doorPosition(i) { return new THREE.Vector3(xs[i], 1.4, group.position.z + .6) },
    get z() { return group.position.z },
    set z(value) { group.position.z = value },
    open(index) { opening.add(index) },
    shake() { shake = .45 },
    sink() { sink = .001 },
    get sunk() { return sink >= 1 },
    hideLine() { line.visible = false },
    // The plate over the runner's lane glows brighter (it shows where you are, not what is right).
    highlight(lane) { plates.forEach((m, i) => { if (m) m.emissiveIntensity = i === lane ? .95 : .4 }) },
    update(dt) {
      time += dt
      for (const i of opening) doors[i].position.y = Math.min(props ? GATE_H + .1 : GATE_H * 1.5 + .05, doors[i].position.y + dt * 9)
      shake = Math.max(0, shake - dt)
      group.position.x = shake ? Math.sin(time * 60) * shake * .12 : 0
      if (sink) { sink = Math.min(1, sink + dt * 1.4); group.position.y = -sink * sink * (WALL_H + 1.5) }
      line.material.opacity = .4 + Math.sin(time * 6) * .15
    },
    dispose() {
      scene.remove(group)
      for (const g of geometries) g.dispose()
      for (const s of signs) s.dispose()
    },
  }
}
