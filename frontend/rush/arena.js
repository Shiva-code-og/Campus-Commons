// The volcanic arena: a long stone causeway hanging over a lava sea, with torches, arches and chains,
// rock spires in the haze and embers drifting up. The runner stays near z = 0 and the world scrolls toward
// the camera (+z), so the causeway, torches and arches are built as repeating strips that wrap around.
import * as THREE from 'three'
import { flagstones, bricks, rock, lava, glow, skyMaterial } from './textures.js'
import { ENVS } from './levels.js'

export const LANE = 2.6
export const HALF_WIDTH = 6.2 // platform half width (fits four lanes)
const FRONT = -160, BACK = 18

function boxUV(w, h, d, unit) {
  const g = new THREE.BoxGeometry(w, h, d)
  const uv = g.attributes.uv, n = g.attributes.normal
  for (let i = 0; i < uv.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i))
    const [a, b] = ax > .5 ? [d, h] : ay > .5 ? [w, d] : [w, h]
    uv.setXY(i, uv.getX(i) * a / unit, uv.getY(i) * b / unit)
  }
  return g
}

export function createArena(scene, { quality = 'medium', props = null } = {}) {
  const disposables = []
  const keep = (...items) => { disposables.push(...items); return items[0] }
  const strips = [] // { group, period }

  // Textures (drawn once).
  const floorTex = flagstones(quality === 'low' ? 256 : 512), brickTex = bricks(quality === 'low' ? 256 : 512), rockTex = rock(256)
  const mapOf = (canvas, repeat = [1, 1], color = true) => {
    const t = new THREE.CanvasTexture(canvas); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); t.anisotropy = 4
    if (color) t.colorSpace = THREE.SRGBColorSpace
    return keep(t)
  }
  const floorMap = mapOf(floorTex.color, [HALF_WIDTH * 2 / 4.2, (BACK - FRONT) / 4.2]), floorBump = mapOf(floorTex.bump, [HALF_WIDTH * 2 / 4.2, (BACK - FRONT) / 4.2], false)
  const brickMap = mapOf(brickTex.color), brickBump = mapOf(brickTex.bump, [1, 1], false)
  const rockMap = mapOf(rockTex.color)
  const stone = keep(new THREE.MeshStandardMaterial({ map: brickMap, bumpMap: brickBump, bumpScale: 2.5, roughness: .92 }))
  const darkRock = keep(new THREE.MeshStandardMaterial({ map: rockMap, color: '#8a7466', roughness: 1, flatShading: true }))
  const iron = keep(new THREE.MeshStandardMaterial({ color: '#463d36', roughness: .45, metalness: .85 }))
  const wood = keep(new THREE.MeshStandardMaterial({ color: '#5a3a22', roughness: .9 }))

  // Sky and fog.
  const skyMat = keep(skyMaterial('#33304a', '#c8683a'))
  const sky = new THREE.Mesh(keep(new THREE.SphereGeometry(400, 24, 12)), skyMat)
  scene.add(sky)
  scene.fog = new THREE.Fog('#6a4236', 30, 175)

  // Lava sea far below, glowing.
  const lavaTex = new THREE.CanvasTexture(lava(quality === 'low' ? 256 : 512)); lavaTex.wrapS = lavaTex.wrapT = THREE.RepeatWrapping; lavaTex.repeat.set(14, 14); lavaTex.colorSpace = THREE.SRGBColorSpace
  keep(lavaTex)
  const lavaMat = keep(new THREE.MeshStandardMaterial({ map: lavaTex, emissiveMap: lavaTex, emissive: '#ff5a1a', emissiveIntensity: 1.6, roughness: .9 }))
  const lavaSea = new THREE.Mesh(keep(new THREE.PlaneGeometry(900, 900)), lavaMat)
  lavaSea.rotation.x = -Math.PI / 2; lavaSea.position.y = -34
  scene.add(lavaSea)

  // The causeway.
  const floorMat = keep(new THREE.MeshStandardMaterial({ map: floorMap, bumpMap: floorBump, bumpScale: 3, roughness: .95, color: '#ffffff' }))
  const platform = new THREE.Mesh(keep(new THREE.BoxGeometry(HALF_WIDTH * 2, 1.6, BACK - FRONT)), [stone, stone, floorMat, stone, stone, stone])
  platform.position.set(0, -.8, (BACK + FRONT) / 2)
  platform.receiveShadow = true
  scene.add(platform)
  // Lane grooves, rebuilt when the number of lanes changes.
  const grooveMat = keep(new THREE.MeshBasicMaterial({ color: '#2a1a10', transparent: true, opacity: .55, depthWrite: false }))
  const grooveGeo = keep(new THREE.PlaneGeometry(.09, BACK - FRONT))
  const grooves = new THREE.Group(); scene.add(grooves)
  const setLanes = count => {
    grooves.clear()
    for (let i = 1; i < count; i++) {
      const g = new THREE.Mesh(grooveGeo, grooveMat); g.rotation.x = -Math.PI / 2
      g.position.set((i - count / 2) * LANE, .012, (BACK + FRONT) / 2); grooves.add(g)
    }
  }
  setLanes(3)

  const strip = period => { const group = new THREE.Group(); scene.add(group); strips.push({ group, period }); return group }
  // Repeated props are batched: one instanced draw per prop part per strip, instead of one per copy.
  const placeProp = (group, name, pos, rotY = 0, scale = [1, 1, 1], opts = {}) => {
    const batch = group.userData.batch ||= new Map()
    if (!batch.has(name)) batch.set(name, { opts, list: [] })
    batch.get(name).list.push(new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotY, 0)), new THREE.Vector3(...scale)))
  }
  const flush = group => {
    for (const [name, { opts, list }] of group.userData.batch || []) for (const part of props.parts(name)) {
      const mesh = new THREE.InstancedMesh(part.geometry, part.material, list.length)
      list.forEach((m, i) => mesh.setMatrixAt(i, m))
      mesh.castShadow = opts.shadow ?? true; mesh.receiveShadow = opts.receive ?? true
      mesh.computeBoundingSphere(); group.add(mesh); disposables.push({ dispose: () => mesh.dispose() })
    }
    delete group.userData.batch
  }
  const every = (period, fn) => { for (let z = FRONT - period; z < BACK + period; z += period) fn(z) }

  // Curb stones along both edges, with a few chips missing.
  const curbs = strip(8)
  const curbGeo = keep(boxUV(.7, .55, 1.95, 2.2))
  every(2, z => { for (const side of [-1, 1]) {
    if (Math.abs((z * 7.3 + side * 3) % 11) < 1.2) continue
    if (props) {
      placeProp(curbs, ['CurbA', 'CurbB', 'CurbC'][Math.abs(Math.round(z * 3 + side)) % 3], [side * (HALF_WIDTH - .35), 0, z], Math.sin(z * 7 + side) * .04); continue
    }
    const c = new THREE.Mesh(curbGeo, stone); c.position.set(side * (HALF_WIDTH - .35), .22 + ((z * 13 + side) % 3) * .03, z); c.castShadow = c.receiveShadow = true; curbs.add(c)
  } })

  // Rocky underside hanging below the causeway, so it reads as floating.
  const under = strip(12)
  const spikeGeo = keep(new THREE.ConeGeometry(1, 1, 6, 1).rotateX(Math.PI))
  every(6, z => { for (const x of [-4, 0, 4]) {
    if (props) {
      const h = 3 + Math.abs(Math.sin(z * .7 + x)) * 5
      placeProp(under, 'Underside', [x + Math.sin(z) * .8, -1.5, z], z + x, [1.7, h / 3.2, 1.7], { shadow: false }); continue
    }
    const s = new THREE.Mesh(spikeGeo, darkRock); const h = 3 + Math.abs(Math.sin(z * .7 + x)) * 5
    s.scale.set(2.2, h, 2.2); s.position.set(x + Math.sin(z) * .8, -1.6 - h / 2, z); under.add(s)
  } })

  // Torches on iron posts.
  const torches = strip(16)
  const glowTex = keep(glow())
  const flameMat = keep(new THREE.SpriteMaterial({ map: glowTex, color: '#ffb35a', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }))
  const postGeo = keep(new THREE.CylinderGeometry(.06, .09, 2.2, 6)), bowlGeo = keep(new THREE.CylinderGeometry(.22, .1, .22, 8))
  const flames = []
  every(16, z => { for (const side of [-1, 1]) {
    if (props) {
      placeProp(torches, 'Brazier', [side * (HALF_WIDTH - .3), 0, z])
      const flame = new THREE.Sprite(flameMat); flame.position.set(side * (HALF_WIDTH - .3), 2.75, z); flame.scale.setScalar(1.2); torches.add(flame)
      flames.push({ flame, seed: z * .37 + side }); continue
    }
    const post = new THREE.Mesh(postGeo, iron); post.position.set(side * (HALF_WIDTH - .3), 1.3, z); post.castShadow = true; torches.add(post)
    const bowl = new THREE.Mesh(bowlGeo, iron); bowl.position.set(side * (HALF_WIDTH - .3), 2.45, z); torches.add(bowl)
    const flame = new THREE.Sprite(flameMat); flame.position.set(side * (HALF_WIDTH - .3), 2.85, z); flame.scale.setScalar(1.1); torches.add(flame)
    flames.push({ flame, seed: z * .37 + side })
  } })

  // Stone arches over the causeway with chains hanging from the beam.
  const arches = strip(48)
  const pillarGeo = keep(boxUV(1.1, 9, 1.1, 2.2)), beamGeo = keep(boxUV(HALF_WIDTH * 2 + 3.4, 1, 1.2, 2.2))
  const linkGeo = keep(new THREE.TorusGeometry(.09, .025, 4, 8))
  const hanging = []
  every(48, z => {
    if (props) {
      placeProp(arches, 'Arch', [0, 0, z])
      for (const t of [-.75, -.5, -.25, .25, .5, .75]) {
        const x = 7.35 * t * .95, top = 7.4 + Math.sqrt(Math.max(0, 1 - (x / 7.2) ** 2)) * 7.2 * .32 - .12
        hanging.push({ x, z, top, length: 8 + Math.round(Math.abs(Math.sin(x * 3.1 + z)) * 14) })
      }
      return
    }
    for (const side of [-1, 1]) { const p = new THREE.Mesh(pillarGeo, stone); p.position.set(side * (HALF_WIDTH + 1.15), 3.6, z); p.castShadow = true; arches.add(p) }
    const beam = new THREE.Mesh(beamGeo, stone); beam.position.set(0, 8.6, z); beam.castShadow = true; arches.add(beam)
    for (const x of [-5, -1.5, 2, 5.2]) hanging.push({ x, z, top: 8.05, length: 6 + Math.round(Math.abs(Math.sin(x * z)) * 8) })
  })
  const linkCount = hanging.reduce((n, h) => n + h.length, 0)
  const linkStep = props ? .17 : .16
  const links = new THREE.InstancedMesh(props?.geometryOf('ChainLink') || linkGeo, props ? props.materials.IronP : iron, linkCount)
  { let i = 0; const m = new THREE.Matrix4(), q = new THREE.Quaternion()
    for (const h of hanging) for (let k = 0; k < h.length; k++) {
      q.setFromEuler(new THREE.Euler(0, k % 2 ? Math.PI / 2 : 0, Math.PI / 2))
      m.compose(new THREE.Vector3(h.x, h.top - k * linkStep, h.z), q, new THREE.Vector3(1, 1, 1)); links.setMatrixAt(i++, m)
    } }
  arches.add(links)

  // Rock spires rising from the lava: a near ring that scrolls, a far ring that stays.
  const spireGeo = keep(new THREE.CylinderGeometry(.6, 1.4, 1, 7, 4))
  { const pos = spireGeo.attributes.position; for (let i = 0; i < pos.count; i++) { const y = pos.getY(i); pos.setX(i, pos.getX(i) * (1 + Math.sin(y * 9 + i) * .12)); pos.setZ(i, pos.getZ(i) * (1 + Math.cos(y * 7 + i) * .12)) } spireGeo.computeVertexNormals() }
  const near = strip(90)
  every(30, z => { for (const side of [-1, 1]) {
    const h = 40 + Math.abs(Math.sin(z * 1.3 + side)) * 22
    if (props) {
      placeProp(near, ['SpireA', 'SpireB', 'SpireC'][Math.abs(Math.round(z / 30 + side)) % 3], [side * (26 + Math.abs(Math.sin(z * .4)) * 16), -40, z], z, [4 + Math.abs(Math.cos(z)) * 3, h / 10, 4], { shadow: false }); continue
    }
    const s = new THREE.Mesh(spireGeo, darkRock)
    s.scale.set(5 + Math.abs(Math.cos(z)) * 4, h, 5); s.position.set(side * (26 + Math.abs(Math.sin(z * .4)) * 16), -34 + h / 2 - 6, z); near.add(s)
  } })
  const far = new THREE.Group(); scene.add(far)
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2, r = 140 + (i % 4) * 30, h = 50 + (i * 37 % 60)
    if (props) {
      placeProp(far, ['SpireA', 'SpireB', 'SpireC'][i % 3], [Math.cos(a) * r, -42, Math.sin(a) * r - 40], i, [11, h / 9, 10], { shadow: false, receive: false }); continue
    }
    const s = new THREE.Mesh(spireGeo, darkRock); s.scale.set(14, h, 12); s.position.set(Math.cos(a) * r, -34 + h / 2 - 8, Math.sin(a) * r - 40); far.add(s)
  }
  // Floating islands with a wooden bridge here and there, far away.
  const islandGeo = keep(new THREE.ConeGeometry(1, 1.6, 7).rotateX(Math.PI))
  for (let i = 0; i < 7; i++) {
    const g = new THREE.Group(), side = i % 2 ? 1 : -1
    const top = new THREE.Mesh(keep(boxUV(8, 1.2, 8, 3)), stone); g.add(top)
    if (props) { const rocky = props.make('Underside', { shadow: false }); rocky.scale.set(3.4, 3.2, 3.4); rocky.position.y = -.6; g.add(rocky) }
    else { const rocky = new THREE.Mesh(islandGeo, darkRock); rocky.scale.set(5, 7, 5); rocky.position.y = -6.2; g.add(rocky) }
    if (i % 3 === 0) { const plank = new THREE.Mesh(keep(new THREE.BoxGeometry(1.6, .15, 14)), wood); plank.position.set(0, .4, 10); g.add(plank) }
    g.position.set(side * (60 + i * 9), 2 + (i % 3) * 6, -40 - i * 28); g.rotation.y = i
    far.add(g)
  }

  // World-specific dressing, shown only in its own world (setEnv).
  const themed = { fortress: [], factory: [] }, gears = [], stackTops = []
  if (props) {
    // Stone Fortress: war banners on the arch pillars, ruined towers on rock spires.
    const banners = strip(48); themed.fortress.push(banners)
    every(48, z => { for (const s of [-1, 1]) placeProp(banners, 'Banner', [s * 6.75, 7.1, z + .62], 0, [1, 1, 1], { shadow: false }) })
    const towers = strip(90); themed.fortress.push(towers)
    every(45, z => { const s = Math.round(z / 45) % 2 ? 1 : -1, x = s * (30 + Math.abs(Math.sin(z)) * 8)
      placeProp(towers, 'SpireB', [x, -41, z], z, [5, 5.2, 5], { shadow: false }); placeProp(towers, 'Tower', [x, -.5, z], z, [1.2, 1.2, 1.2], { shadow: false }) })
    // Iron Works: copper pipes along the edges, big turning gears, smokestacks in the haze.
    const pipes = strip(8); themed.factory.push(pipes)
    every(8, z => { for (const s of [-1, 1]) placeProp(pipes, 'Pipe', [s * 6.55, -.75, z], Math.PI / 2, [1, 1, 1], { shadow: false }) })
    const gearStrip = strip(24); themed.factory.push(gearStrip)
    every(24, z => { for (const s of [-1, 1]) {
      const holder = new THREE.Group(); holder.position.set(s * 7.4, .2, z + (s > 0 ? 9 : 0)); holder.rotation.y = Math.PI / 2
      const spinner = props.make('Gear', { shadow: false }); spinner.scale.setScalar(1.15); holder.add(spinner); gearStrip.add(holder); gears.push({ spinner, dir: s })
    } })
    const stacks = new THREE.Group(); scene.add(stacks); themed.factory.push(stacks)
    for (const [x, z] of [[-48, -60], [56, -90], [-70, -130], [40, -150], [80, -40]]) {
      placeProp(stacks, 'Smokestack', [x, -34, z], 0, [2.2, 2.4, 2.2], { shadow: false, receive: false }); stackTops.push(new THREE.Vector3(x, -34 + 18 * 2.4, z))
    }
    for (const group of [...themed.fortress, ...themed.factory]) { flush(group); group.visible = false }
  }
  if (props) for (const group of [curbs, under, torches, arches, near, far]) flush(group)

  // Embers rising from below.
  const emberCount = { low: 70, medium: 200, high: 380 }[quality] || 200
  const emberGeo = keep(new THREE.BufferGeometry())
  const emberPos = new Float32Array(emberCount * 3), emberVel = new Float32Array(emberCount)
  const resetEmber = (i, anywhere) => {
    emberPos[i * 3] = (Math.random() - .5) * 40; emberPos[i * 3 + 1] = anywhere ? Math.random() * 14 - 4 : -6; emberPos[i * 3 + 2] = -Math.random() * 60 + 8
    emberVel[i] = .6 + Math.random() * 1.6
  }
  for (let i = 0; i < emberCount; i++) resetEmber(i, true)
  emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3))
  const emberMat = keep(new THREE.PointsMaterial({ map: glowTex, color: '#ff9a40', size: .22, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))
  const embers = new THREE.Points(emberGeo, emberMat); embers.frustumCulled = false
  scene.add(embers)

  // Lights: hazy sky above, lava glow below, a warm low sun, and two flickering torch lights near the runner.
  const hemi = new THREE.HemisphereLight('#8fb0c0', '#ff6a2a', 1.15)
  const sun = new THREE.DirectionalLight('#ffd2a0', 2.3)
  sun.position.set(-8, 16, -10)
  sun.castShadow = quality !== 'low'
  sun.shadow.mapSize.setScalar(quality === 'high' ? 2048 : 1024)
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 50 })
  sun.shadow.bias = -.0006; sun.shadow.normalBias = .03
  sun.target.position.set(0, 0, -4)
  const torchLights = [-1, 1].map(side => { const l = new THREE.PointLight('#ff9a40', 14, 14, 1.6); l.position.set(side * 5.6, 2.8, -2); return l })
  scene.add(hemi, sun, sun.target, ...torchLights)

  let scroll = 0, time = 0
  return {
    textures: { brickMap, brickBump, glow: glowTex },
    setLanes,
    env: 'lava',
    stackTops,
    setEnv(id) {
      const env = ENVS[id] || ENVS.lava
      this.env = ENVS[id] ? id : 'lava'
      for (const [name, groups] of Object.entries(themed)) for (const group of groups) group.visible = name === this.env
      skyMat.uniforms.top.value.set(env.sky[0]); skyMat.uniforms.bottom.value.set(env.sky[1])
      scene.fog.color.set(env.fog)
      lavaMat.emissive.set(env.lava)
      sun.color.set(env.light)
      hemi.groundColor.set(env.lava)
    },
    // speed: how fast the floor moves toward the camera (m/s).
    update(dt, speed) {
      time += dt; scroll += speed * dt
      floorMap.offset.y = floorBump.offset.y = scroll / 4.2
      for (const { group, period } of strips) group.position.z = scroll % period
      for (const { spinner, dir } of gears) spinner.rotation.z += dt * (.25 + speed * .12) * dir
      lavaTex.offset.set(time * .004, time * .01 - scroll * .0006)
      lavaMat.emissiveIntensity = 1.5 + Math.sin(time * .8) * .25
      for (const { flame, seed } of flames) flame.scale.setScalar(1 + Math.sin(time * 13 + seed) * .12 + Math.sin(time * 7.3 + seed * 2) * .08)
      torchLights.forEach((l, i) => { l.intensity = 13 + Math.sin(time * 11 + i * 3) * 2 + Math.sin(time * 23 + i) * 1.2 })
      for (let i = 0; i < emberCount; i++) {
        emberPos[i * 3 + 1] += emberVel[i] * dt; emberPos[i * 3] += Math.sin(time + i) * dt * .3; emberPos[i * 3 + 2] += speed * dt * .6
        if (emberPos[i * 3 + 1] > 12 || emberPos[i * 3 + 2] > 12) resetEmber(i, false)
      }
      emberGeo.attributes.position.needsUpdate = true
      far.rotation.y = Math.sin(time * .01) * .01
    },
    follow(x) { sun.position.set(x - 8, 16, -10); sun.target.position.set(x, 0, -4) },
    dispose() {
      scene.traverse(o => { if (o.isInstancedMesh) o.dispose() })
      for (const d of disposables) d.dispose?.()
      scene.clear(); scene.fog = null
    },
  }
}
