// The world: the lab (a stone-and-timber workshop with a real doorway, a stepped roof and windows) standing in
// one continuous voxel landscape: the garden plain in front, hills around, a pond, a gravel path and trees.
// Static geometry is baked in world space and merged per material; terrain is meshed with only its visible
// faces. Every solid thing is also a collider, stored in a grid so physics only looks at what's nearby.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import * as tex from './textures.js'

export const PALETTE = { gunmetal: 0x202833, stone: 0x56616b, red: 0xff3b30, blue: 0x00c8ff, orange: 0xffaa33, green: 0x39e875 }
export const ROOM = { minX: -10, maxX: 10, minZ: -8, maxZ: 8, height: 7 }
export const DOOR = { x0: -1.4, x1: 1.4, height: 3.6 }
export const GARDEN = { x0: -19, x1: 19, z0: 9, z1: 45 }

// ----- Colliders in a grid -------------------------------------------------------------------------------------------
export class ColliderGrid {
  constructor(cell = 4) { this.cell = cell; this.cells = new Map(); this.dynamic = [] }
  key(i, k) { return i + ',' + k }
  add(box) {
    const c = this.cell
    for (let i = Math.floor(box.min.x / c); i <= Math.floor(box.max.x / c); i++) for (let k = Math.floor(box.min.z / c); k <= Math.floor(box.max.z / c); k++) {
      const key = this.key(i, k)
      if (!this.cells.has(key)) this.cells.set(key, [])
      this.cells.get(key).push(box)
    }
    return box
  }
  remove(box) { for (const list of this.cells.values()) { const i = list.indexOf(box); if (i >= 0) list.splice(i, 1) } }
  // Every box within r metres (horizontally) of p, plus the dynamic list (garden blocks, doors).
  near(p, r = 4) {
    const c = this.cell, found = new Set()
    for (let i = Math.floor((p.x - r) / c); i <= Math.floor((p.x + r) / c); i++) for (let k = Math.floor((p.z - r) / c); k <= Math.floor((p.z + r) / c); k++) {
      for (const box of this.cells.get(this.key(i, k)) || []) found.add(box)
    }
    for (const box of this.dynamic) if (box.max.x > p.x - r && box.min.x < p.x + r && box.max.z > p.z - r && box.min.z < p.z + r) found.add(box)
    return [...found]
  }
}

// World-aligned UVs: each face takes its two in-plane world axes, so textures line up across boxes.
function worldUV(geometry) {
  const pos = geometry.attributes.position, normal = geometry.attributes.normal, uv = geometry.attributes.uv
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(normal.getX(i)), ny = Math.abs(normal.getY(i))
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
    if (nx > .5) uv.setXY(i, z, y); else if (ny > .5) uv.setXY(i, x, z); else uv.setXY(i, x, y)
  }
  return geometry
}

export class Builder {
  constructor(grid) { this.parts = new Map(); this.grid = grid; this.colliders = [] }
  box(material, cx, y0, cz, w, h, d, { collide = true, rotY = 0 } = {}) {
    const geometry = new THREE.BoxGeometry(w, h, d)
    if (rotY) geometry.rotateY(rotY)
    geometry.translate(cx, y0 + h / 2, cz)
    worldUV(geometry)
    if (!this.parts.has(material)) this.parts.set(material, [])
    this.parts.get(material).push(geometry)
    if (collide) { const box = new THREE.Box3().setFromBufferAttribute(geometry.attributes.position); this.colliders.push(box); this.grid?.add(box) }
  }
  meshes() {
    return [...this.parts].map(([material, geometries]) => {
      const mesh = new THREE.Mesh(mergeGeometries(geometries), material)
      mesh.castShadow = !material.userData.noShadow
      mesh.receiveShadow = true
      geometries.forEach(g => g.dispose())
      return mesh
    })
  }
}

// ----- Materials: the texture pack when present, the built-in textures otherwise --------------------------------------
export function materials(pack) {
  const std = o => new THREE.MeshStandardMaterial(o)
  const tile = (name, fallback, extra = {}) => {
    const t = pack?.get(name)
    if (t) return std({ map: t.map, normalMap: t.normalMap, normalScale: new THREE.Vector2(.45, .45), roughness: .9, color: 0xffffff, transparent: false, alphaTest: t.transparent ? .5 : 0, ...extra })
    return std({ ...fallback(), color: 0xffffff, ...extra })
  }
  const glow = (color, intensity = 3) => { const m = std({ color: 0x111111, emissive: color, emissiveIntensity: intensity, roughness: .5 }); m.userData.noShadow = true; return m }
  const grassSide = tile('grass_side', () => tex.grassSide()), grassTop = tile('grass_top', () => tex.grassTop()), dirt = tile('dirt', () => ({ map: tex.grassSide().map }), pack ? {} : { color: 0x7a5536 })
  const m = {
    brick: tile('lab_brick', () => tex.stoneBrick(7), { normalScale: new THREE.Vector2(1.2, 1.2) }),
    brickDark: tile('lab_brick_dark', () => tex.stoneBrick(29, '#55524f')),
    floor: tile('lab_floor', () => tex.floorTile(3), { roughness: .45, metalness: .05, envMapIntensity: 1.3 }),
    wood: tile('oak_planks', () => tex.woodPlank(11)),
    woodDark: tile('dark_planks', () => tex.woodPlank(31, '#4b3020')),
    metal: tile('metal_panel', () => tex.metalPanel(5), { metalness: .6, roughness: .45 }),
    roof: tile('roof_shingles', () => tex.woodPlank(51, '#6b2e22')),
    stone: tile('stone', () => tex.stoneBrick(61, '#7d8288')),
    cobble: tile('cobble', () => tex.stoneBrick(67, '#6d7177')),
    log: tile('log_side', () => tex.woodPlank(31, '#4b3020')),
    logTop: tile('log_top', () => tex.woodPlank(33, '#8a5a33')),
    sand: tile('sand', () => ({ map: tex.grassTop().map }), pack ? {} : { color: 0xe8d39a }),
    snow: tile('snow', () => ({}), pack ? {} : { color: 0xf3f7fb }),
    gravel: tile('gravel_path', () => tex.stoneBrick(71, '#8a8178')),
    lamp: tile('lamp', () => ({}), { emissive: 0xffb050, emissiveIntensity: pack ? .9 : 2.2, emissiveMap: pack?.get('lamp')?.map || null }),
    leaves: tile('leaves', () => tex.leaves(), { roughness: .8 }),
    grassTop, grassSide, dirt,
    grass: [grassSide, grassSide, grassTop, dirt, grassSide, grassSide],
    glass: new THREE.MeshPhysicalMaterial({ color: 0xcfe8ff, roughness: .05, metalness: 0, transparent: true, opacity: .14, envMapIntensity: 1.5, depthWrite: false }),
    water: std({ color: 0x2f7fd8, roughness: .08, metalness: .1, transparent: true, opacity: .78, map: pack?.get('water')?.map || null }),
    glowOrange: glow(0xff8a1a, 3.2), glowRed: glow(0xff3b30, 3), glowBlue: glow(0x00c8ff, 2.6),
  }
  m.leaves.side = THREE.DoubleSide
  return m
}

// ----- The lab -----------------------------------------------------------------------------------------------------
// Returns { group, door } with door = { mesh, collider, x0, x1 } for the sliding front door.
export function buildRoom(mat, grid) {
  const b = new Builder(grid)
  const { minX, maxX, minZ, maxZ, height: H } = ROOM
  const T = 1
  b.box(mat.floor, 0, -.5, 0, maxX - minX + 2 * T, .5, maxZ - minZ + 2 * T)
  b.box(mat.wood, 0, H, 0, maxX - minX + 2 * T, .4, maxZ - minZ + 2 * T)
  b.box(mat.brick, 0, 0, minZ - T / 2, maxX - minX + 2 * T, H, T)                       // back
  b.box(mat.brick, minX - T / 2, 0, 0, T, H, maxZ - minZ)                                // left
  // Front wall with a doorway in the middle.
  const fz = maxZ + T / 2, leftW = DOOR.x0 - (minX - T), rightW = (maxX + T) - DOOR.x1
  b.box(mat.brick, minX - T + leftW / 2, 0, fz, leftW, H, T)
  b.box(mat.brick, DOOR.x1 + rightW / 2, 0, fz, rightW, H, T)
  b.box(mat.brick, 0, DOOR.height, fz, DOOR.x1 - DOOR.x0, H - DOOR.height, T)
  b.box(mat.woodDark, DOOR.x0 - .15, 0, fz, .3, DOOR.height + .3, T + .2, { collide: false })
  b.box(mat.woodDark, DOOR.x1 + .15, 0, fz, .3, DOOR.height + .3, T + .2, { collide: false })
  b.box(mat.woodDark, 0, DOOR.height, fz, DOOR.x1 - DOOR.x0 + .6, .3, T + .2, { collide: false })
  b.box(mat.cobble, 0, -.5, maxZ + T + .6, 3.4, .62, 1.2)                                 // doorstep
  // Right wall with two windows onto the hills.
  const windows = [[-6, -2, 1.4, 5.2], [1, 5, 1.4, 5.2]]
  const x = maxX + T / 2
  b.box(mat.brick, x, 0, 0, T, 1.4, maxZ - minZ)
  b.box(mat.brick, x, 5.2, 0, T, H - 5.2, maxZ - minZ)
  for (const [z0, z1] of [[minZ, -6], [-2, 1], [5, maxZ]]) b.box(mat.brick, x, 1.4, (z0 + z1) / 2, T, 3.8, z1 - z0)
  const glass = []
  for (const [z0, z1, y0, y1] of windows) {
    const zc = (z0 + z1) / 2, w = z1 - z0, h = y1 - y0
    b.box(mat.woodDark, maxX + .1, y0 - .15, zc, .35, .2, w + .3)
    b.box(mat.woodDark, maxX + .1, y1 - .05, zc, .3, .2, w + .3, { collide: false })
    b.box(mat.woodDark, maxX + .15, y0, zc, .14, h, .14, { collide: false })
    b.box(mat.woodDark, maxX + .15, y0 + h * .55, zc, .14, .14, w, { collide: false })
    b.box(mat.woodDark, maxX + T - .05, y0 - .2, zc, .3, .25, w + .5, { collide: false })   // outside sill
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat.glass)
    pane.position.set(maxX + .2, y0 + h / 2, zc); pane.rotation.y = -Math.PI / 2
    glass.push(pane)
  }
  // Inside: darker pillars and skirting, ceiling beams.
  for (const pz of [-7.6, -4, 0, 4, 7.6]) b.box(mat.brickDark, minX + .3, 0, pz, .6, H, .8)
  for (const px of [-9.6, -5, 5, 9.6]) b.box(mat.brickDark, px, 0, minZ + .3, .8, H, .6)
  b.box(mat.brickDark, 0, 0, minZ + .15, maxX - minX, .35, .3)
  b.box(mat.brickDark, minX + .15, 0, 0, .3, .35, maxZ - minZ)
  for (const bz of [-6, -2, 2, 6]) b.box(mat.woodDark, 0, H - .55, bz, maxX - minX, .55, .5, { collide: false })
  for (const bx of [-7, 0, 7]) b.box(mat.woodDark, bx, H - .35, 0, .4, .35, maxZ - minZ, { collide: false })
  // Outside: corner pillars, an eave band, a stepped gable roof, gable ends and a chimney.
  for (const [cx, cz] of [[minX - .6, minZ - .6], [maxX + .6, minZ - .6], [minX - .6, maxZ + .6], [maxX + .6, maxZ + .6]]) b.box(mat.brickDark, cx, 0, cz, 1.4, H + .4, 1.4)
  b.box(mat.woodDark, 0, H - .2, minZ - 1.05, maxX - minX + 3, .4, .3, { collide: false })
  b.box(mat.woodDark, 0, H - .2, maxZ + 1.05, maxX - minX + 3, .4, .3, { collide: false })
  const half = (maxZ - minZ) / 2 + 1.6
  for (let i = 0; i < 12; i++) {
    const zHalf = half - i * .82
    if (zHalf <= .3) break
    const y = H + .4 + i * .5
    for (const side of [-1, 1]) b.box(mat.roof, 0, y, side * (zHalf - .45), maxX - minX + 3.2, .5, .9, { collide: false })
    // Gable ends fill in under each roof step.
    for (const gx of [minX - .55, maxX + .55]) b.box(mat.brick, gx, y, 0, .9, .5, Math.max(.2, 2 * zHalf - 1.4), { collide: false })
  }
  b.box(mat.roof, 0, H + .4 + 10 * .5, 0, maxX - minX + 3.4, .45, 1.2, { collide: false })   // ridge
  b.box(mat.brick, -6, H + .4, -3, 1.2, 6.2, 1.2, { collide: false })                     // chimney
  b.box(mat.brickDark, -6, H + 6.6, -3, 1.5, .4, 1.5, { collide: false })
  const group = new THREE.Group()
  for (const mesh of b.meshes()) group.add(mesh)
  for (const pane of glass) group.add(pane)
  // The sliding front door: its own mesh and collider, so it can open.
  const doorMesh = new THREE.Mesh(new THREE.BoxGeometry(DOOR.x1 - DOOR.x0 - .1, DOOR.height - .05, .22), mat.woodDark)
  doorMesh.position.set(0, DOOR.height / 2, maxZ + .35); doorMesh.castShadow = doorMesh.receiveShadow = true
  const handle = new THREE.Mesh(new THREE.BoxGeometry(.12, .35, .1), mat.metal); handle.position.set(.95, -.1, .15); doorMesh.add(handle)
  const window1 = new THREE.Mesh(new THREE.PlaneGeometry(.9, .7), mat.glowOrange); window1.position.set(0, .8, .115); doorMesh.add(window1)
  group.add(doorMesh)
  const doorCollider = new THREE.Box3(new THREE.Vector3(DOOR.x0, 0, maxZ + .2), new THREE.Vector3(DOOR.x1, DOOR.height, maxZ + .5))
  return { group, door: { mesh: doorMesh, collider: doorCollider } }
}

// ----- The landscape -------------------------------------------------------------------------------------------------
const flatRects = [[-15, -13, 15, 9], [GARDEN.x0, GARDEN.z0, GARDEN.x1, GARDEN.z1]]
const pond = { x: 27, z: 27, r: 4.6 }
const hash = (x, z) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s) }
export function heightAt(x, z) {
  if (x >= -11 && x < 11 && z >= -9 && z < 9) return null                 // under the lab (its floor slab)
  if (Math.hypot(x + .5 - pond.x, z + .5 - pond.z) < pond.r) return -1
  let d = Infinity
  for (const [x0, z0, x1, z1] of flatRects) d = Math.min(d, Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1)))
  if (d === 0) return 0
  const wave = Math.sin(x * .19) * 1.1 + Math.cos(z * .23 + x * .07) * 1.2 + Math.sin((x + z) * .11) * .8
  return Math.max(0, Math.min(9, Math.round(d * .32 + wave * Math.min(1, d / 6))))
}
function surface(x, z, h) {
  if (x >= -2 && x < 1 && z >= 9 && z < 14) return 'gravel'
  if (h <= 0 && Math.hypot(x + .5 - pond.x, z + .5 - pond.z) < pond.r + 1.6) return 'sand'
  if (h >= 6) return h >= 8 ? 'snow' : 'stone'
  return 'grass'
}

// Builds the terrain mesh (visible faces only), trees, the pond, distant mountains and drifting clouds.
export function buildOutside(mat, grid) {
  const group = new THREE.Group()
  const X0 = -48, X1 = 48, Z0 = -46, Z1 = 64
  const H = new Map()
  for (let x = X0; x < X1; x++) for (let z = Z0; z < Z1; z++) H.set(x + ',' + z, heightAt(x, z))
  const h = (x, z) => H.has(x + ',' + z) ? H.get(x + ',' + z) : -4
  const faces = new Map()   // material key -> { positions, uvs, normals, indices }
  const add = (key, quad, normal) => {
    if (!faces.has(key)) faces.set(key, { positions: [], uvs: [], normals: [], indices: [] })
    const f = faces.get(key), base = f.positions.length / 3
    for (const v of quad) f.positions.push(...v)
    f.uvs.push(0, 0, 1, 0, 1, 1, 0, 1)
    for (let i = 0; i < 4; i++) f.normals.push(...normal)
    f.indices.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }
  const sideKey = (type, top) => type === 'grass' ? (top ? 'grassSide' : 'dirt') : type === 'gravel' ? 'dirt' : type === 'snow' ? (top ? 'snow' : 'stone') : type
  const topKey = type => ({ grass: 'grassTop', gravel: 'gravel', sand: 'sand', stone: 'stone', snow: 'snow' }[type])
  for (let x = X0; x < X1; x++) for (let z = Z0; z < Z1; z++) {
    const top = h(x, z)
    if (top === null) continue
    const type = surface(x, z, top)
    add(topKey(type), [[x, top, z + 1], [x + 1, top, z + 1], [x + 1, top, z], [x, top, z]], [0, 1, 0])
    // Sides facing lower neighbours, one block at a time so the top block gets the grass edge.
    for (const [dx, dz, normal, quad] of [
      [1, 0, [1, 0, 0], y => [[x + 1, y, z + 1], [x + 1, y, z], [x + 1, y + 1, z], [x + 1, y + 1, z + 1]]],
      [-1, 0, [-1, 0, 0], y => [[x, y, z], [x, y, z + 1], [x, y + 1, z + 1], [x, y + 1, z]]],
      [0, 1, [0, 0, 1], y => [[x, y, z + 1], [x + 1, y, z + 1], [x + 1, y + 1, z + 1], [x, y + 1, z + 1]]],
      [0, -1, [0, 0, -1], y => [[x + 1, y, z], [x, y, z], [x, y + 1, z], [x + 1, y + 1, z]]],
    ]) {
      const n = h(x + dx, z + dz)
      if (n === null) continue
      for (let y = Math.max(n, -4); y < top; y++) add(sideKey(type, y === top - 1), quad(y), normal)
    }
    // Colliders: one column per block, from deep below up to the surface.
    if (top > -1 || Math.abs(x) < 40) grid?.add(new THREE.Box3(new THREE.Vector3(x, -6, z), new THREE.Vector3(x + 1, top, z + 1)))
  }
  const keyMat = { grassTop: mat.grassTop, grassSide: mat.grassSide, dirt: mat.dirt, gravel: mat.gravel, sand: mat.sand, stone: mat.stone, snow: mat.snow }
  for (const [key, f] of faces) {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(f.positions, 3))
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(f.normals, 3))
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(f.uvs, 2))
    geometry.setIndex(f.indices)
    const mesh = new THREE.Mesh(geometry, keyMat[key])
    mesh.receiveShadow = true
    group.add(mesh)
  }
  // The pond's water surface.
  const water = new THREE.Mesh(new THREE.CircleGeometry(pond.r + .2, 32).rotateX(-Math.PI / 2), mat.water)
  water.position.set(pond.x, -.25, pond.z)
  group.add(water)
  // Trees on the hills (not on the plain, the path or the pond).
  const rand = (s => () => (s = s * 16807 % 2147483647) / 2147483647)(42)
  const trunks = [], leaves = []
  for (let t = 0; t < 70; t++) {
    const x = Math.floor(X0 + 4 + rand() * (X1 - X0 - 8)), z = Math.floor(Z0 + 4 + rand() * (Z1 - Z0 - 8))
    const top = h(x, z)
    if (top === null || top < 1 || surface(x, z, top) !== 'grass') continue
    const tall = 3 + Math.floor(rand() * 3)
    for (let k = 0; k < tall; k++) trunks.push([x, top + k, z])
    grid?.add(new THREE.Box3(new THREE.Vector3(x, top, z), new THREE.Vector3(x + 1, top + tall, z + 1)))
    for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) for (let dy = 0; dy < 3; dy++) {
      if (Math.abs(dx) + Math.abs(dz) + dy > 4 || (Math.abs(dx) === 2 && Math.abs(dz) === 2) || hash(x + dx * 7, z + dz * 3 + dy) < .12) continue
      leaves.push([x + dx, top + tall - 1 + dy, z + dz])
    }
  }
  const cube = new THREE.BoxGeometry(1, 1, 1), m4 = new THREE.Matrix4()
  const trunkMesh = new THREE.InstancedMesh(cube, [mat.log, mat.log, mat.logTop, mat.logTop, mat.log, mat.log], trunks.length)
  trunks.forEach(([x, y, z], i) => { m4.makeTranslation(x + .5, y + .5, z + .5); trunkMesh.setMatrixAt(i, m4) })
  const leafMesh = new THREE.InstancedMesh(cube, mat.leaves, leaves.length)
  const color = new THREE.Color()
  leaves.forEach(([x, y, z], i) => { m4.makeTranslation(x + .5, y + .5, z + .5); leafMesh.setMatrixAt(i, m4); leafMesh.setColorAt(i, color.setHSL(.27 + hash(x, z) * .05, .35, .78 + hash(z, x) * .2)) })
  trunkMesh.castShadow = leafMesh.castShadow = true
  group.add(trunkMesh, leafMesh)
  // Distant mountains, softened by fog.
  const far = new THREE.MeshStandardMaterial({ color: 0x7d8f9c, roughness: 1 }), snowCap = new THREE.MeshStandardMaterial({ color: 0xe8eef2, roughness: 1 })
  for (let k = 0; k < 14; k++) {
    const angle = k / 14 * Math.PI * 2, dist = 92 + (k * 37 % 23), hgt = 16 + (k * 13 % 15), w = 16 + (k * 11 % 9)
    const peak = new THREE.Mesh(new THREE.BoxGeometry(w, hgt, w * .9), far); peak.position.set(Math.cos(angle) * dist, hgt / 2 - 3, 10 + Math.sin(angle) * dist)
    const cap = new THREE.Mesh(new THREE.BoxGeometry(w * .5, 3, w * .45), snowCap); cap.position.set(peak.position.x, hgt - 3 + 1.5, peak.position.z)
    group.add(peak, cap)
  }
  // Blocky clouds that drift slowly.
  const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, transparent: true, opacity: .92 })
  const clouds = new THREE.Group()
  for (let k = 0; k < 16; k++) {
    const cloud = new THREE.Group()
    for (let j = 0; j < 4; j++) { const c = new THREE.Mesh(new THREE.BoxGeometry(6 + hash(k, j) * 8, 1.6, 4 + hash(j, k) * 5), cloudMat); c.position.set(j * 4 - 6, hash(k + j, 3) * .6, hash(k, j + 5) * 4 - 2); cloud.add(c) }
    cloud.position.set(-120 + hash(k, 1) * 240, 38 + hash(k, 2) * 10, -100 + hash(k, 3) * 220)
    clouds.add(cloud)
  }
  group.add(clouds)
  return { group, update: dt => { for (const cloud of clouds.children) { cloud.position.x += dt * 1.2; if (cloud.position.x > 130) cloud.position.x = -130 } } }
}

// ----- Signs and screens ---------------------------------------------------------------------------------------------
export function signs() {
  const gitcraft = tex.panel(1024, 384, (ctx, w, h) => {
    ctx.fillStyle = '#181a22'; ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#ff8a1a'; ctx.lineWidth = 14; ctx.strokeRect(14, 14, w - 28, h - 28)
    tex.drawBranchMark(ctx, 190, h / 2, 190)
    ctx.fillStyle = '#ffffff'; ctx.font = '800 150px Manrope, system-ui, sans-serif'; ctx.textBaseline = 'middle'
    ctx.fillText('Git', 330, h / 2 - 30)
    ctx.fillStyle = '#ffaa33'; ctx.fillText('Craft', 330 + ctx.measureText('Git').width, h / 2 - 30)
    ctx.fillStyle = '#ffe2bf'; ctx.font = '600 54px Inter, system-ui, sans-serif'; ctx.fillText('Learn Git by Building', 336, h / 2 + 95)
  })
  const holo = tex.panel(512, 320, (ctx, w, h) => {
    ctx.fillStyle = 'rgba(0, 40, 70, .55)'; ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#00c8ff'; ctx.lineWidth = 8; ctx.strokeRect(8, 8, w - 16, h - 16)
    ctx.strokeStyle = '#7fe3ff'; ctx.lineWidth = 10; ctx.lineJoin = 'round'
    ctx.strokeRect(70, 100, 130, 95); ctx.beginPath(); ctx.moveTo(70, 100); ctx.lineTo(70, 80); ctx.lineTo(125, 80); ctx.lineTo(140, 100); ctx.stroke()
    ctx.beginPath(); ctx.moveTo(230, 148); ctx.lineTo(290, 148); ctx.moveTo(270, 128); ctx.lineTo(292, 148); ctx.lineTo(270, 168); ctx.stroke()
    tex.drawBranchMark(ctx, 390, 148, 110, '#00c8ff', '#002033')
    ctx.fillStyle = '#bdf3ff'; ctx.font = '600 34px Inter, system-ui, sans-serif'; ctx.textAlign = 'center'
    ctx.fillText('Folder', 135, 262); ctx.fillText('→', 262, 262); ctx.fillText('Repository', 390, 262)
  })
  const branchMark = tex.panel(256, 256, (ctx, w, h) => { ctx.fillStyle = '#2a1608'; ctx.fillRect(0, 0, w, h); tex.drawBranchMark(ctx, w / 2, h / 2, 150) })
  return { gitcraft, holo, branchMark }
}

export function liveScreen(width, height, draw) {
  const canvas = document.createElement('canvas')
  canvas.width = width; canvas.height = height
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  const update = (...args) => { draw(canvas.getContext('2d'), width, height, ...args); texture.needsUpdate = true }
  update()
  return { texture, update }
}
