// The Reality Garden: the land outside the lab is a Git repository.
// Every block in the build zone is a file (name "x_y_z.blk", content = block type), so building is editing,
// git commit saves the world, git switch swaps in a parallel world, and git merge combines two of them.
// Blocks changed differently on two branches become glowing conflict blocks until the player decides.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
const mergeCross = () => mergeGeometries([new THREE.PlaneGeometry(.9, .9).rotateY(Math.PI / 4), new THREE.PlaneGeometry(.9, .9).rotateY(-Math.PI / 4)]).translate(0, -.05, 0)

export const ZONE = { x0: -8, x1: 7, z0: 14, z1: 29, top: 9 }
export const BLOCKS = [
  { id: 'grass', label: 'grass' }, { id: 'stone', label: 'stone' }, { id: 'wood', label: 'wood' }, { id: 'planks', label: 'planks' },
  { id: 'glass', label: 'glass' }, { id: 'leaves', label: 'leaves' }, { id: 'snow', label: 'snow' }, { id: 'water', label: 'water' },
  { id: 'lamp', label: 'lamp' }, { id: 'flower', label: 'flower' },
]
export const fileOf = (x, y, z) => `${x}_${y}_${z}.blk`
export const coordOf = name => { const m = /^(-?\d+)_(-?\d+)_(-?\d+)\.blk$/.exec(name); return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null }

// The starting land: a stone path, a small tree and a bench, committed as the first snapshot.
export function starterFiles() {
  const files = {}
  for (let z = ZONE.z0; z <= ZONE.z0 + 6; z++) files[fileOf(-1, 0, z)] = 'stone'
  for (let y = 0; y < 3; y++) files[fileOf(3, y, 20)] = 'wood'
  for (const [dx, dy, dz] of [[0, 3, 0], [1, 2, 0], [-1, 2, 0], [0, 2, 1], [0, 2, -1], [1, 3, 0], [-1, 3, 0], [0, 3, 1], [0, 3, -1], [0, 4, 0]]) files[fileOf(3 + dx, dy, 20 + dz)] = 'leaves'
  files[fileOf(-4, 0, 18)] = 'planks'; files[fileOf(-5, 0, 18)] = 'planks'; files[fileOf(-3, 0, 22)] = 'flower'; files[fileOf(1, 0, 23)] = 'flower'
  return files
}

export function createGarden(scene, mat, pack) {
  const group = new THREE.Group()
  scene.add(group)
  const cube = new THREE.BoxGeometry(1, 1, 1)
  const m4 = new THREE.Matrix4()

  // The ground is the world's terrain (world.js); the garden adds a stone border around the build zone.
  const border = []
  for (let x = ZONE.x0 - 1; x <= ZONE.x1 + 1; x++) for (const z of [ZONE.z0 - 1, ZONE.z1 + 1]) border.push([x, z])
  for (let z = ZONE.z0; z <= ZONE.z1; z++) for (const x of [ZONE.x0 - 1, ZONE.x1 + 1]) border.push([x, z])
  const edge = new THREE.InstancedMesh(cube, mat.brickDark, border.length)
  border.forEach(([x, z], i) => { m4.compose(new THREE.Vector3(x + .5, .06, z + .5), new THREE.Quaternion(), new THREE.Vector3(1, .14, 1)); edge.setMatrixAt(i, m4) })
  edge.receiveShadow = true
  group.add(edge)
  // An invisible plane over the zone, for aiming at empty ground.
  const zonePlane = new THREE.Mesh(new THREE.PlaneGeometry(ZONE.x1 - ZONE.x0 + 1, ZONE.z1 - ZONE.z0 + 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ visible: false }))
  zonePlane.position.set((ZONE.x0 + ZONE.x1 + 1) / 2, .001, (ZONE.z0 + ZONE.z1 + 1) / 2)
  group.add(zonePlane)
  // Block materials.
  const std = o => new THREE.MeshStandardMaterial(o)
  const materials = {
    grass: mat.grass, stone: mat.cobble, wood: [mat.log, mat.log, mat.logTop, mat.logTop, mat.log, mat.log], planks: mat.wood, leaves: mat.leaves,
    glass: pack?.get('glass') ? std({ map: pack.get('glass').map, transparent: true, alphaTest: .02, roughness: .1, depthWrite: false })
      : new THREE.MeshPhysicalMaterial({ color: 0xcfe8ff, roughness: .05, transparent: true, opacity: .35, envMapIntensity: 1.5 }),
    snow: mat.snow, water: mat.water, lamp: mat.lamp,
    flower: pack?.get('flower') ? std({ map: pack.get('flower').map, alphaTest: .5, side: THREE.DoubleSide, roughness: .7 })
      : std({ color: 0xff4f6d, roughness: .6, emissive: 0x401018, emissiveIntensity: .4 }),
    conflict: std({ color: 0x220000, emissive: 0xff2a1a, emissiveIntensity: 2.5, transparent: true, opacity: .9 }),
  }
  const meshes = {}
  for (const [type, material] of Object.entries(materials)) {
    // Flowers are two crossed sprites (or a small block without a texture pack); everything else is a cube.
    const flowerGeometry = pack?.get('flower') ? mergeCross() : new THREE.BoxGeometry(.4, .6, .4).translate(0, -.2, 0)
    const mesh = new THREE.InstancedMesh(type === 'flower' ? flowerGeometry : cube, material, 700)
    mesh.count = 0; mesh.castShadow = type !== 'glass' && type !== 'water'; mesh.receiveShadow = true
    mesh.userData.type = type; mesh.userData.coords = []
    group.add(mesh); meshes[type] = mesh
  }

  // Shown blocks ease in and out, so a branch switch looks like reality shifting.
  let shown = new Map()   // name -> { type, scale, target }
  let animating = false
  const typeOf = content => /<<<<<<</.test(content) ? 'conflict' : materials[content] ? content : 'stone'
  function setFiles(files, animate = true) {
    const next = new Map(Object.entries(files).filter(([name]) => coordOf(name)).map(([name, content]) => [name, typeOf(content)]))
    for (const [name, entry] of shown) if (!next.has(name) || next.get(name) !== entry.type) entry.target = 0
    for (const [name, type] of next) {
      const entry = shown.get(name)
      if (entry && entry.type === type) entry.target = 1
      else if (entry) shown.set(name + '#' + type, { name, type, scale: animate ? 0 : 1, target: 1, delay: animate ? .25 : 0 })
      else shown.set(name, { name, type, scale: animate ? 0 : 1, target: 1, delay: 0 })
    }
    animating = true
    rebuild()
  }
  function rebuild() {
    for (const mesh of Object.values(meshes)) { mesh.count = 0; mesh.userData.coords = [] }
    for (const entry of shown.values()) {
      if (entry.scale <= .01) continue
      const [x, y, z] = coordOf(entry.name)
      const mesh = meshes[entry.type]
      const s = entry.scale
      m4.compose(new THREE.Vector3(x + .5, y + .5 - (1 - s) * .5, z + .5), new THREE.Quaternion(), new THREE.Vector3(s, s, s))
      mesh.setMatrixAt(mesh.count, m4)
      mesh.userData.coords.push([x, y, z])
      mesh.count++
    }
    for (const mesh of Object.values(meshes)) { mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere() }
  }

  // Colliders: one box per solid block, for walking on builds.
  function colliders() {
    const list = []
    for (const [key, entry] of shown) {
      if (entry.target < 1 || entry.type === 'flower' || entry.type === 'water') continue
      const c = coordOf(entry.name); if (!c) continue
      list.push(new THREE.Box3(new THREE.Vector3(c[0], c[1], c[2]), new THREE.Vector3(c[0] + 1, c[1] + 1, c[2] + 1)))
    }
    return list
  }

  // Aiming: the block under the crosshair (to break) and the empty cell next to it (to build).
  const raycaster = new THREE.Raycaster(); raycaster.far = 10
  const highlight = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.02, 1.02, 1.02)), new THREE.LineBasicMaterial({ color: 0xffffff, toneMapped: false }))
  highlight.visible = false; scene.add(highlight)
  const inZone = (x, y, z) => x >= ZONE.x0 && x <= ZONE.x1 && z >= ZONE.z0 && z <= ZONE.z1 && y >= 0 && y < ZONE.top
  let aimed = null
  function aim(camera, playerPosition) {
    raycaster.setFromCamera({ x: 0, y: 0 }, camera)
    const hits = raycaster.intersectObjects([zonePlane, ...Object.values(meshes)], false)
    aimed = null
    for (const hit of hits) {
      if (hit.point.distanceTo(playerPosition) > 6.5) break
      if (hit.object === zonePlane) {
        const x = Math.floor(hit.point.x), z = Math.floor(hit.point.z)
        if (inZone(x, 0, z)) aimed = { place: [x, 0, z], block: null }
      } else {
        const block = hit.object.userData.coords[hit.instanceId]
        const n = hit.face.normal
        const place = [block[0] + Math.round(n.x), block[1] + Math.round(n.y), block[2] + Math.round(n.z)]
        aimed = { place: inZone(...place) ? place : null, block }
      }
      if (aimed) break
    }
    highlight.visible = Boolean(aimed)
    if (aimed) { const c = aimed.block || aimed.place; highlight.position.set(c[0] + .5, c[1] + .5, c[2] + .5) }
    return aimed
  }

  function update(dt) {
    const t = performance.now()
    materials.conflict.emissiveIntensity = 2 + Math.sin(t / 120)
    if (!animating) return
    let moving = false
    for (const [key, entry] of shown) {
      if (entry.delay > 0) { entry.delay -= dt; moving = true; continue }
      const before = entry.scale
      entry.scale += (entry.target - entry.scale) * Math.min(1, dt * 9)
      if (Math.abs(entry.target - entry.scale) < .01) entry.scale = entry.target
      if (entry.scale !== before) moving = true
      if (entry.target === 0 && entry.scale === 0) shown.delete(key)
    }
    // Replacement entries ("name#type") take over the plain name once the old block is gone.
    for (const [key, entry] of [...shown]) if (key.includes('#') && !shown.has(entry.name)) { shown.delete(key); shown.set(entry.name, entry) }
    rebuild()
    animating = moving
  }

  return {
    group, setFiles, aim, update, colliders, meshes,
    get aimed() { return aimed },
    hideHighlight() { highlight.visible = false },
    screenAt: new THREE.Vector3(0, 5.6, 32.5),
  }
}
