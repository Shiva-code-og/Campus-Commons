// Furniture, machines and characters placed in the Identity Lab.
// Hero props come from Blender as GLB files; each has a simple fallback so the lab still works offline.
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import * as tex from './textures.js'
import { liveScreen } from './world.js'

const loader = new GLTFLoader()

// Load a GLB and give its named materials the lab's pixel textures. Resolves to null if missing.
export async function loadModel(url, mat, screens = {}) {
  let gltf
  try { gltf = await loader.loadAsync(url) } catch { return null }
  const root = gltf.scene
  root.traverse(object => {
    if (!object.isMesh) return
    object.castShadow = true
    object.receiveShadow = true
    const m = object.material
    const name = (m.name || '').toLowerCase()
    const swap = (source, tint) => {
      const next = source.clone()
      if (tint) next.color.copy(m.color).multiplyScalar(1.6)
      object.material = next
    }
    if (name === 'stone') swap(mat.brick)
    else if (name === 'stonedark') swap(mat.brickDark)
    else if (name === 'wood') swap(mat.wood)
    else if (name === 'wooddark') swap(mat.woodDark)
    else if (name === 'darkmetal') swap(mat.metal)
    else if (name.startsWith('glow')) { m.emissiveIntensity = Math.max(m.emissiveIntensity || 1, 2.4); object.castShadow = false }
    else if (name === 'glass') { m.transparent = true; m.depthWrite = false }
    const screen = Object.keys(screens).find(key => object.name.toLowerCase().startsWith(key.toLowerCase()))
    if (screen) {
      object.material = new THREE.MeshStandardMaterial({ map: screens[screen], emissive: 0xffffff, emissiveMap: screens[screen], emissiveIntensity: 1.1, roughness: .4 })
      object.castShadow = false
    }
  })
  return root
}

// Gitto: a hovering helper robot with a visor face and an antenna light.
export function createGitto() {
  const white = new THREE.MeshStandardMaterial({ color: 0xc9d0da, roughness: .5, metalness: .1 })
  const grey = new THREE.MeshStandardMaterial({ color: 0x8b95a3, roughness: .4, metalness: .6 })
  const visor = new THREE.MeshStandardMaterial({ color: 0x0b1020, roughness: .15, metalness: .2 })
  const eye = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0x00c8ff, emissiveIntensity: 4 })
  const tip = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xff8a1a, emissiveIntensity: 2.2 })
  const root = new THREE.Group(), body = new THREE.Group()
  root.add(body)
  // Boxes are merged per material: one draw call per material instead of one per box.
  const parts = new Map()
  const box = (w, h, d, m, x, y, z) => {
    const geometry = new THREE.BoxGeometry(w, h, d).translate(x, y, z)
    if (!parts.has(m)) parts.set(m, [])
    parts.get(m).push(geometry)
  }
  box(.5, .42, .42, white, 0, .55, 0)              // torso
  box(.52, .08, .44, grey, 0, .38, 0)               // waist ring
  box(.3, .14, .3, grey, 0, .26, 0)                 // thruster
  box(.7, .52, .58, white, 0, 1.0, 0)               // head
  box(.58, .3, .04, visor, 0, 1.0, .3)              // visor
  box(.1, .1, .02, eye, -.13, 1.02, .325); box(.1, .1, .02, eye, .13, 1.02, .325)
  box(.04, .26, .04, grey, 0, 1.39, 0)              // antenna
  box(.11, .11, .11, tip, 0, 1.55, 0)
  for (const side of [-1, 1]) { box(.08, .16, .16, grey, side * .38, 1.0, 0); box(.12, .3, .14, white, side * .33, .52, 0) }
  let eyes = null
  for (const [material, geometries] of parts) {
    const mesh = new THREE.Mesh(mergeGeometries(geometries), material)
    mesh.castShadow = material !== eye && material !== tip
    body.add(mesh)
    if (material === eye) eyes = mesh
    geometries.forEach(g => g.dispose())
  }
  // Blinking squashes the eye mesh around the eyes' height.
  eyes.geometry.translate(0, -1.02, 0); eyes.position.y = 1.02
  const jet = new THREE.PointLight(0x00c8ff, 1.2, 3, 2)
  jet.position.set(0, .1, 0)
  root.add(jet)
  return { root, body, eyes: [eyes] }
}

// The repository core: a glowing block that hovers over the dais and slowly turns.
export function createCore(mark) {
  const group = new THREE.Group()
  const faceMat = new THREE.MeshStandardMaterial({ map: mark, emissive: 0xffffff, emissiveMap: mark, emissiveIntensity: 1.4, roughness: .45, metalness: .2 })
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xff8a1a, emissiveIntensity: 3.5 })
  const core = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), faceMat)
  core.castShadow = true
  group.add(core)
  // Glowing edges.
  const edgeParts = []
  for (const [x, y, z, w, h, d] of [
    [0, .5, .5, 1.06, .06, .06], [0, -.5, .5, 1.06, .06, .06], [0, .5, -.5, 1.06, .06, .06], [0, -.5, -.5, 1.06, .06, .06],
    [.5, .5, 0, .06, .06, 1.06], [-.5, .5, 0, .06, .06, 1.06], [.5, -.5, 0, .06, .06, 1.06], [-.5, -.5, 0, .06, .06, 1.06],
    [.5, 0, .5, .06, 1.06, .06], [-.5, 0, .5, .06, 1.06, .06], [.5, 0, -.5, .06, 1.06, .06], [-.5, 0, -.5, .06, 1.06, .06],
  ]) {
    edgeParts.push(new THREE.BoxGeometry(w, h, d).translate(x, y, z))
  }
  group.add(new THREE.Mesh(mergeGeometries(edgeParts), frameMat))
  const light = new THREE.PointLight(0xff9a3c, 6, 9, 2)
  group.add(light)
  return { group, core, light, frameMat }
}

// Energy circuits: glowing strips on the floor with pulses that travel along them.
export function createCircuits(paths, mat) {
  const group = new THREE.Group(), pulses = []
  const strip = mat.glowRed, base = mat.metal
  const housings = [], glows = []
  const pulseMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffc070, emissiveIntensity: 6 })
  for (const points of paths) {
    const curve = new THREE.CurvePath()
    for (let i = 0; i < points.length - 1; i++) {
      const a = new THREE.Vector3(points[i][0], .03, points[i][1]), b = new THREE.Vector3(points[i + 1][0], .03, points[i + 1][1])
      curve.add(new THREE.LineCurve3(a, b))
      const length = a.distanceTo(b), mid = a.clone().add(b).multiplyScalar(.5)
      const angle = Math.atan2(b.x - a.x, b.z - a.z)
      housings.push(new THREE.BoxGeometry(.22, .04, length + .22).rotateY(angle).translate(mid.x, mid.y, mid.z))
      glows.push(new THREE.BoxGeometry(.09, .05, length + .09).rotateY(angle).translate(mid.x, mid.y + .006, mid.z))
    }
    for (let k = 0; k < 2; k++) {
      const pulse = new THREE.Mesh(new THREE.BoxGeometry(.16, .08, .16), pulseMat)
      group.add(pulse)
      pulses.push({ mesh: pulse, curve, t: k / 2 })
    }
  }
  for (const [geometries, material] of [[housings, base], [glows, strip]]) {
    const mesh = new THREE.Mesh(mergeGeometries(geometries), material)
    mesh.receiveShadow = true
    group.add(mesh)
  }
  return {
    group,
    update(dt) {
      for (const pulse of pulses) {
        pulse.t = (pulse.t + dt * .22) % 1
        pulse.mesh.position.copy(pulse.curve.getPointAt(pulse.t)).setY(.06)
      }
    },
  }
}

// Leafy blocks for plants and hanging vines, all in one instanced mesh.
export function createGreenery(mat, spots) {
  const blocks = []
  const rand = (s => () => (s = s * 16807 % 2147483647) / 2147483647)(9)
  for (const spot of spots) {
    if (spot.type === 'plant') {
      for (let k = 0; k < 14; k++) blocks.push([spot.x + (rand() - .5) * .55, spot.y + .1 + rand() * .7, spot.z + (rand() - .5) * .55, .22 + rand() * .12])
    } else {
      // A vine hanging from (x, y, z) down by `length`, drifting slightly.
      let x = spot.x, z = spot.z
      for (let y = spot.y; y > spot.y - spot.length; y -= .2) {
        x += (rand() - .5) * .06; z += (rand() - .5) * .06
        blocks.push([x, y, z, .16 + rand() * .1])
        if (rand() < .35) blocks.push([x + (rand() - .5) * .3, y, z + (rand() - .5) * .3, .12])
      }
    }
  }
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat.leaves, blocks.length)
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), color = new THREE.Color()
  blocks.forEach(([x, y, z, s], i) => {
    q.setFromEuler(new THREE.Euler(0, rand() * Math.PI, 0))
    m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(s, s, s))
    mesh.setMatrixAt(i, m)
    mesh.setColorAt(i, color.setHSL(.26 + rand() * .07, .5, .5 + rand() * .2))
  })
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

// Simple stand-ins used when a GLB is not available.
export const fallback = {
  lamp(mat) {
    const g = new THREE.Group()
    const chain = new THREE.Mesh(new THREE.BoxGeometry(.05, 1.4, .05), mat.metal); chain.position.y = -.7
    const frame = new THREE.Mesh(new THREE.BoxGeometry(.6, .5, .6), mat.woodDark); frame.position.y = -1.65
    const glow = new THREE.Mesh(new THREE.BoxGeometry(.5, .4, .62), mat.glowOrange); glow.position.y = -1.65
    const glow2 = glow.clone(); glow2.rotation.y = Math.PI / 2
    g.add(chain, frame, glow, glow2)
    return g
  },
  pots(mat, spots) {
    const geometries = spots.map(([x, z]) => new THREE.BoxGeometry(.55, .5, .55).translate(x, .25, z))
    geometries.push(...spots.map(([x, z]) => new THREE.BoxGeometry(.45, .04, .45).translate(x, .5, z)))
    const mesh = new THREE.Mesh(mergeGeometries(geometries), mat.wood)
    mesh.castShadow = mesh.receiveShadow = true
    return mesh
  },
  box(material, w, h, d) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material)
    mesh.position.y = h / 2; mesh.castShadow = true; mesh.receiveShadow = true
    const g = new THREE.Group(); g.add(mesh); return g
  },
}

// Screens that change with the story: the identity station and the desk monitor.
export function identityScreen() {
  return liveScreen(512, 320, (ctx, w, h, info = {}) => {
    ctx.fillStyle = '#0b1020'; ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#ff8a1a'; ctx.lineWidth = 6; ctx.strokeRect(6, 6, w - 12, h - 12)
    ctx.fillStyle = '#ffaa33'; ctx.font = '800 32px Manrope, system-ui, sans-serif'; ctx.fillText('GIT STATION', 28, 52)
    ctx.font = '500 24px ui-monospace, Consolas, monospace'
    const row = (label, value, y, good = Boolean(value)) => {
      ctx.fillStyle = '#8fa3bf'; ctx.fillText(label, 28, y)
      ctx.fillStyle = good ? '#39e875' : '#ff6b5e'; ctx.fillText(String(value ?? 'not set').slice(0, 20), 190, y)
    }
    row('user.name', info.name, 100)
    row('user.email', info.email, 140)
    if (info.branch) {
      row('branch', info.branch, 190, true)
      row('HEAD', info.commit ? info.commit.slice(0, 7) : 'no commits', 230, Boolean(info.commit))
      ctx.fillStyle = '#7fe3ff'; ctx.fillText(`staged ${info.staged}  ·  changed ${info.changed}`, 28, 280)
    } else { ctx.fillStyle = '#5c6b80'; ctx.font = '500 22px Inter, system-ui, sans-serif'; ctx.fillText('No repository yet. git init creates one.', 28, 210) }
  })
}

export function monitorScreen() {
  return liveScreen(256, 160, (ctx, w, h) => {
    ctx.fillStyle = '#0a0f1a'; ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#39e875'; ctx.font = '600 22px ui-monospace, Consolas, monospace'
    ctx.fillText('> git status', 14, 40)
    ctx.fillStyle = '#7fe3ff'; ctx.fillText('> _', 14, 76)
  })
}

// Gitto 2.0: the Blender robot (gitto.glb) with an animated face drawn on his visor screen.
// Returns { root, setFace(expression), play(name), update(dt) } or null if the model can't load.
export async function loadGitto(url) {
  let gltf
  try { gltf = await loader.loadAsync(url) } catch { return null }
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')
  const faceTexture = new THREE.CanvasTexture(canvas); faceTexture.colorSpace = THREE.SRGBColorSpace
  const faceMaterial = new THREE.MeshBasicMaterial({ map: faceTexture, toneMapped: false })
  let blink = 0, expression = 'happy'
  const draw = () => {
    ctx.fillStyle = '#0b1020'; ctx.fillRect(0, 0, 128, 128)
    ctx.fillStyle = ctx.strokeStyle = expression === 'worried' ? '#ffb347' : '#5fe0ff'
    ctx.lineWidth = 9; ctx.lineCap = 'round'
    const eye = x => {
      if (blink > 0) { ctx.beginPath(); ctx.moveTo(x - 13, 58); ctx.lineTo(x + 13, 58); ctx.stroke(); return }
      if (expression === 'happy' || expression === 'proud') { ctx.beginPath(); ctx.arc(x, 66, 14, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke() }
      else if (expression === 'thinking') { ctx.fillRect(x - 11, x < 64 ? 50 : 56, 22, x < 64 ? 8 : 20) }
      else { ctx.beginPath(); ctx.arc(x, 58, 12, 0, Math.PI * 2); ctx.fill() }
    }
    eye(40); eye(88)
    if (expression === 'proud') { ctx.fillStyle = '#ffd36b'; for (const x of [40, 88]) { ctx.beginPath(); ctx.arc(x, 36, 5, 0, Math.PI * 2); ctx.fill() } }
    if (expression === 'worried') { ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(26, 36); ctx.lineTo(52, 42); ctx.moveTo(102, 36); ctx.lineTo(76, 42); ctx.stroke() }
    ctx.lineWidth = 6
    ctx.beginPath()
    if (expression === 'worried') { ctx.moveTo(48, 100); ctx.quadraticCurveTo(64, 90, 80, 100) }
    else if (expression === 'thinking') { ctx.moveTo(52, 98); ctx.lineTo(76, 98) }
    else { ctx.moveTo(46, 92); ctx.quadraticCurveTo(64, 108, 82, 92) }
    ctx.stroke()
    faceTexture.needsUpdate = true
  }
  draw()
  const root = gltf.scene
  root.traverse(o => {
    if (!o.isMesh) return
    o.castShadow = false
    if (o.name === 'Screen' || o.material?.name === 'Screen') o.material = faceMaterial
    if (/glow|thruster/i.test(o.material?.name || '')) o.material.emissiveIntensity = Math.max(2.5, o.material.emissiveIntensity || 0)
  })
  const mixer = new THREE.AnimationMixer(root)
  const actions = Object.fromEntries(gltf.animations.map(clip => [clip.name, mixer.clipAction(clip)]))
  for (const name of ['Wave', 'Point', 'Happy']) if (actions[name]) { actions[name].setLoop(THREE.LoopOnce, 1); actions[name].clampWhenFinished = true }
  let current = null, oneShot = 0, blinkClock = 2
  const play = (name, fade = .25) => {
    if (!actions[name] || current === name) return
    actions[name].reset().fadeIn(fade).play()
    if (current) actions[current].fadeOut(fade)
    current = name
    if (['Wave', 'Point', 'Happy'].includes(name)) oneShot = actions[name].getClip().duration + .2
  }
  play(actions.Hover ? 'Hover' : Object.keys(actions)[0], 0)
  return {
    root, play,
    setFace(next) { if (next !== expression) { expression = next; draw() } },
    update(dt) {
      mixer.update(dt)
      if (oneShot > 0 && (oneShot -= dt) <= 0) play(expression === 'thinking' && actions.Think ? 'Think' : 'Hover')
      blinkClock -= dt
      if (blinkClock <= 0) { blink = .12; blinkClock = 2.5 + Math.random() * 3; draw() }
      if (blink > 0 && (blink -= dt) <= 0) draw()
    },
  }
}
