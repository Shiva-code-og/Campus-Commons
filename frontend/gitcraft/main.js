// GitCraft engine. createGitCraft(container, options) builds the lab and the world around it, runs the game
// loop and returns the game API. The page shell (gitcraft-client.js) owns the HUD and talks to it with events.
//
// Layout of the lab, facing the back wall from the door:
//   back wall: the BIG SCREEN (live commit graph)
//   stage row:  1 · YOUR FOLDER  →  2 · STAGING AREA  →  3 · REPOSITORY (the vault and its core)
//   front:      the WORKBENCH (six sockets + RUN lever), wired to the GIT STATION on the right
//   door:       out to the Reality Garden, where the land itself is a repository
import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { materials, buildRoom, buildOutside, signs, ROOM, ColliderGrid } from './world.js'
import { Player } from './player.js'
import { loadModel, createGitto, loadGitto, createCore, createCircuits, createGreenery, fallback, identityScreen, monitorScreen } from './props.js'
import { createWorkbench, labelledBox } from './workbench.js'
import { paletteFor, tokenize, blockFor } from './circuit.js'
import { createRepoView } from './repoview.js'
import { createScreen, areasOf } from './screen.js'
import { createSound } from './sound.js'
import { createGarden, BLOCKS, fileOf, starterFiles } from './garden.js'
import { labBook, gardenBook, GARDEN_QUESTS } from './book.js'
import { createEffects } from './effects.js'
import { loadPack } from './textures.js'
import { gitQuest, WORLDS } from '../git-lab-client.js'

export const PRESETS = {
  low: { pixelRatio: 1, shadow: 1024, ao: false, msaa: 0, bloom: .5, lamps: 2 },
  medium: { pixelRatio: 1.25, shadow: 2048, ao: false, msaa: 4, bloom: 1, lamps: 4 },
  high: { pixelRatio: 2, shadow: 2048, ao: true, msaa: 4, bloom: 1, lamps: 4 },
}
export function supported() { try { return !!document.createElement('canvas').getContext('webgl2') } catch { return false } }
function guessPreset(renderer) {
  const gl = renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info')
  const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : ''
  if (/RTX|GTX|Radeon RX|Radeon Pro|Apple M\d (Pro|Max)|Arc A/i.test(name)) return 'high'
  if (/Intel|Mali|Adreno|PowerVR|SwiftShader|llvmpipe/i.test(name)) return 'low'
  return 'medium'
}
const V = (x, y, z) => new THREE.Vector3(x, y, z)
const LAYOUT = {
  spawn: V(0, 0, 5.6), screen: V(0, 4.7, -7.85), vault: V(6, 0, -4.7), bench: { x: -.5, z: .6 },
  station: V(8.3, 0, .6), stationInput: V(7.3, 0, .6), gittoHome: V(-3.2, 0, 4), ring: V(0, 0, 2.5),
}
const TUTORIAL = [
  { id: 'move', text: 'Walk with W A S D to the glowing ring in front of the workbench.' },
  { id: 'look', text: 'Move the mouse to look around. (Click the game first if the mouse doesn\'t turn the camera.)' },
  { id: 'pick', text: 'Each block is one word of a Git command. Press 1 to pick the first block.' },
  { id: 'place', text: 'Aim at the faint block on the workbench and click to place it there.' },
  { id: 'build', text: 'Place the rest the same way: the pulsing ghost shows the next block, and the hotbar glows on it.' },
  { id: 'run', text: 'Walk to the RUN lever at the right end of the workbench and press E. That sends your command to Git.' },
  { id: 'screen', text: 'Look at the big screen: it shows what Git just did. Press G to see it full size.' },
]

export async function createGitCraft(container, options = {}) {
  const { onEvent = () => {}, assets = '/gitcraft/assets/', preset: wanted, level: startLevel, done: progressDone = [], outfit, settings: initialSettings = {} } = options
  const emit = (type, data = {}) => onEvent({ type, ...data })
  const settings = { ghosts: true, reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches, tutorial: localStorage.getItem('gitcraft-tutorial') !== 'done', ...initialSettings }
  emit('progress', { value: .05, label: 'Starting the renderer' })

  // ----- Renderer ----------------------------------------------------------------------------------------------------
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' })
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  renderer.info.autoReset = false
  const dirtyShadows = () => { renderer.shadowMap.needsUpdate = true }
  const canvas = renderer.domElement
  canvas.className = 'gc-canvas'; canvas.tabIndex = 0
  canvas.setAttribute('aria-label', 'GitCraft 3D view. Click to play, WASD to move, mouse to look, E to interact.')
  container.prepend(canvas)
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(62, 16 / 9, .08, 500)
  const pmrem = new THREE.PMREMGenerator(renderer)
  const envMap = pmrem.fromScene(new RoomEnvironment(), .04).texture
  scene.environment = envMap; scene.environmentIntensity = .32
  pmrem.dispose()
  const skyCanvas = document.createElement('canvas'); skyCanvas.width = 4; skyCanvas.height = 256
  const sky = skyCanvas.getContext('2d'), gradient = sky.createLinearGradient(0, 0, 0, 256)
  gradient.addColorStop(0, '#3f7fd0'); gradient.addColorStop(.42, '#9fd0f5'); gradient.addColorStop(.5, '#f6e0c4'); gradient.addColorStop(1, '#c9b49c')
  sky.fillStyle = gradient; sky.fillRect(0, 0, 4, 256)
  const skyTexture = new THREE.CanvasTexture(skyCanvas)
  skyTexture.mapping = THREE.EquirectangularReflectionMapping; skyTexture.colorSpace = THREE.SRGBColorSpace
  scene.background = skyTexture
  scene.fog = new THREE.Fog(0xcfe3f2, 55, 170)

  // ----- World -------------------------------------------------------------------------------------------------------
  emit('progress', { value: .15, label: 'Loading textures' })
  const pack = await loadPack(assets + 'textures/')
  const mat = materials(pack)
  const grid = new ColliderGrid(4)
  emit('progress', { value: .25, label: 'Building the world' })
  const room = buildRoom(mat, grid)
  const outside = buildOutside(mat, grid)
  scene.add(room.group, outside.group)
  const sun = new THREE.DirectionalLight(0xffe2b8, 4.2)
  sun.position.set(30, 22, -10); sun.target.position.set(0, 0, -1)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 90 })
  sun.shadow.bias = -.0004; sun.shadow.normalBias = .03
  scene.add(sun, sun.target)
  scene.add(new THREE.HemisphereLight(0xffd9a8, 0x2a2018, .55))
  const sign = signs()
  const signMesh = new THREE.Mesh(new THREE.PlaneGeometry(6, 2.25), new THREE.MeshStandardMaterial({ map: sign.gitcraft, emissive: 0xffffff, emissiveMap: sign.gitcraft, emissiveIntensity: .9, roughness: .5 }))
  signMesh.position.set(0, 5.1, ROOM.maxZ - .17); signMesh.rotation.y = Math.PI; signMesh.scale.setScalar(.68)
  scene.add(signMesh)
  const holo = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.5), new THREE.MeshBasicMaterial({ map: sign.holo, transparent: true, opacity: .92, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }))
  holo.position.set(ROOM.minX + .75, 3.4, 2.6); holo.rotation.y = Math.PI / 2
  scene.add(holo)

  emit('progress', { value: .4, label: 'Loading machines and characters' })
  const identity = identityScreen(), monitor = monitorScreen()
  const place = (object, x, y, z, rotY = 0, collide = true) => {
    object.position.set(x, y, z); object.rotation.y = rotY
    scene.add(object); object.updateMatrixWorld(true)
    if (collide) grid.add(new THREE.Box3().setFromObject(object))
    return object
  }
  const player = new Player([])
  const [station, lampModel, chest, pedestal, desk, shelf, , gittoModel] = await Promise.all([
    loadModel(assets + 'identity_station.glb', mat, { Screen: identity.texture }),
    loadModel(assets + 'hanging_lamp.glb', mat),
    loadModel(assets + 'chest.glb', mat, { Screen_emblem: sign.branchMark }),
    loadModel(assets + 'core_pedestal.glb', mat),
    loadModel(assets + 'desk_set.glb', mat, { Screen: monitor.texture }),
    loadModel(assets + 'bookshelf.glb', mat),
    player.loadModel(assets + 'player.glb'),
    loadGitto(assets + 'gitto.glb'),
  ])
  emit('progress', { value: .7, label: 'Placing the lab' })
  place(station || fallback.box(mat.metal, 2.4, 2.6, 1.2), LAYOUT.station.x, 0, LAYOUT.station.z, -Math.PI / 2)
  place(chest || fallback.box(mat.wood, 1, .8, .8), 8.8, 0, 5.4, -Math.PI / 2)
  place(desk || fallback.box(mat.wood, 2, .8, .9), -8.9, 0, 2.6, Math.PI / 2)
  place(shelf || fallback.box(mat.woodDark, 2, 2.6, .5), -9.1, 0, 5.8, Math.PI / 2)
  const vault = LAYOUT.vault
  place(pedestal || fallback.box(mat.brickDark, 3, .9, 3), vault.x, 0, vault.z, 0, false)
  for (const [size, y0] of [[3, 0], [2.2, .3], [1.4, .6]]) grid.add(new THREE.Box3(V(vault.x - size / 2, y0, vault.z - size / 2), V(vault.x + size / 2, y0 + .3, vault.z + size / 2)))
  const lampLights = []
  for (const [x, z] of [[-6.5, -2], [6.5, -2], [-6, 2], [6, 2]]) {
    place(lampModel ? lampModel.clone() : fallback.lamp(mat), x, ROOM.height - .55, z, 0, false)
    const light = new THREE.PointLight(0xffa552, 16, 15, 2); light.position.set(x, ROOM.height - 2.35, z)
    scene.add(light); lampLights.push(light)
  }
  const core = createCore(sign.branchMark)
  core.group.position.set(vault.x, 1.6, vault.z)
  scene.add(core.group)
  const cable = createCircuits([[[3.4, LAYOUT.bench.z], [LAYOUT.stationInput.x, LAYOUT.stationInput.z]]], mat)
  scene.add(cable.group)
  const potSpots = [[-8.8, -7.2], [8.8, -7.2], [-8.8, 7.2], [8.8, 7.2]]
  scene.add(fallback.pots(mat, potSpots))
  for (const [x, z] of potSpots) grid.add(new THREE.Box3(V(x - .28, 0, z - .28), V(x + .28, .5, z + .28)))
  scene.add(createGreenery(mat, [
    ...potSpots.map(([x, z]) => ({ type: 'plant', x, y: .5, z })),
    ...[[-9.6, -6.5, 3], [-9.6, -1, 2.2], [-9.6, 5.8, 2.6], [-7, -7.6, 2.4], [7.8, -7.6, 2.8], [9.6, -7, 2.2], [9.6, 6.5, 2], [-6.6, -6, 1.8], [6.4, 2, 1.6], [-3, 6, 1.4]]
      .map(([x, z, length]) => ({ type: 'vine', x, y: ROOM.height - .6, z, length })),
  ]))
  let doorOpen = false, doorSlide = 0
  const gitto = gittoModel || (() => { const g = createGitto(); return { root: g.root, body: g.body, play() {}, setFace() {}, update() {} } })()
  gitto.root.position.copy(LAYOUT.gittoHome)
  scene.add(gitto.root)
  const gittoTarget = LAYOUT.gittoHome.clone()
  const blobTexture = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const r = g.createRadialGradient(32, 32, 4, 32, 32, 32); r.addColorStop(0, 'rgba(0,0,0,.55)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c) })()
  const blob = size => { const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blobTexture, transparent: true, depthWrite: false })); m.renderOrder = 1; scene.add(m); return m }
  const gittoBlob = blob(1.1), playerBlob = blob(1.0)
  scene.add(player.root)
  player.root.traverse(o => { o.castShadow = false })
  if (outfit) player.applyOutfit(outfit)
  const marker = new THREE.Mesh(new THREE.OctahedronGeometry(.18), new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffaa33, emissiveIntensity: 5 }))
  scene.add(marker)
  const ring = new THREE.Mesh(new THREE.RingGeometry(.55, .75, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffaa33, transparent: true, opacity: .8, toneMapped: false, depthWrite: false }))
  ring.position.copy(LAYOUT.ring).setY(.04); ring.visible = false
  scene.add(ring)

  // ----- Systems -----------------------------------------------------------------------------------------------------
  const { run, LEVELS, Git, targetOf, levelDone, shape } = gitQuest
  const clone = value => JSON.parse(JSON.stringify(value))
  const sound = createSound()
  const settingsRef = settings
  const effects = createEffects(scene, { reducedMotion: () => settingsRef.reducedMotion })
  const beltIn = effects.belt(V(-3.7, 0, -4.2), V(-1.75, 0, -4.2))
  const beltOut = effects.belt(V(1.75, 0, -4.2), V(4.25, 0, -4.2))
  const repo = createRepoView(scene, mat, { Git, coreAt: V(vault.x, 1.6, vault.z) })
  const screen = createScreen(scene, { at: LAYOUT.screen, width: 8.2, height: 3.4 })
  const garden = createGarden(scene, mat, pack)
  const stationLight = new THREE.PointLight(0x39e875, 0, 6, 2)
  stationLight.position.set(LAYOUT.stationInput.x - .6, 2.2, LAYOUT.stationInput.z)
  scene.add(stationLight)
  let flash = 0
  const flashStation = color => { stationLight.color.setHex(color); flash = 1 }
  const bench = createWorkbench(scene, mat, grid, {
    at: LAYOUT.bench, stationInput: LAYOUT.stationInput,
    onToast: text => emit('toast', { text }),
    onEdit: (index, value) => { if (document.pointerLockElement === canvas) document.exitPointerLock(); emit('edit', { index, value }) },
    onCommand: result => {
      if (result.ok) return execute(result.text)
      flashStation(0xff3b30); sound.play('error'); gitto.setFace('thinking')
      speak(['The workbench won\'t send that yet. ' + result.message])
    },
  })

  // ----- State: the current level, the garden repository, and where the player is -------------------------------------
  let level = null, state = null, step = 0, finished = false, transcript = [], hintsUsed = 0, hintTier = 0
  let dialogue = null, greeted = false, location = 'lab', selected = 0, goalState = null, lastNext
  let tutorial = settings.tutorial ? 0 : -1, tutorialClock = 0, lookStart = 0, pickedOnce = false
  let yaw = 0, pitch = -.16, firstPerson = false, nearest = null, aimed = null
  const done = new Set(progressDone)
  const gardenState = gitQuest.freshRepo()
  gardenState.config = { name: 'You', email: 'you@college.edu' }
  gardenState.files = starterFiles()
  for (const line of ['git init', 'git add .', 'git commit -m "The garden as you found it"']) run(gardenState, line)
  garden.setFiles(gardenState.files, false)
  const gardenDone = new Set(JSON.parse(localStorage.getItem('gitcraft-garden') || '[]'))
  const commitIndex = LEVELS.findIndex(item => item.id === 'l-commit')
  const gardenOpen = () => done.has('l-commit') || LEVELS.indexOf(level) > commitIndex || done.size >= 4
  const syncGardenColliders = () => { grid.dynamic = [...(doorOpen ? [] : [room.door.collider]), ...garden.colliders()] }
  syncGardenColliders()
  player.teleport(LAYOUT.spawn)

  const speak = (lines, face) => { dialogue = { lines, index: 0, time: 0 }; if (face) gitto.setFace(face); emit('say', { who: 'Gitto', text: lines[0], more: lines.length > 1 }) }
  const failedOutput = text => /^(Try:|fatal|error|usage|Author identity unknown|Aborting|bash:|Nothing specified|Automatic merge failed|! \[rejected\])/im.test(text) || /command not found|did not match any/.test(text)
  const stationSummary = () => {
    const git = new Git(state), status = state.initialized ? git.status() : null
    identity.update({ name: state.config.name, email: state.config.email, branch: state.initialized ? state.head : null,
      commit: state.initialized ? git.headId() : null, staged: status?.staged.length ?? 0, changed: (status?.unstaged.length ?? 0) + (status?.untracked.length ?? 0) })
    core.frameMat.emissiveIntensity = state.initialized ? 3.5 : .4
    core.light.visible = state.initialized
  }
  const showScreen = message => location === 'garden'
    ? screen.show({ state: gardenState, goal: null, title: 'Reality Garden', areas: areasOf(gardenState, Git), matches: false }, message)
    : screen.show({ state, goal: goalState, title: level.title, areas: areasOf(state, Git), matches: Boolean(goalState) && shape(state) === shape(goalState) }, message)
  function headline(prev, s) {
    const fresh = Object.keys(s.commits).filter(id => !(id in prev.commits))
    const index = id => 'C' + Object.keys(s.commits).indexOf(id)
    if (!prev.initialized && s.initialized) return 'Repository created: .git is ready'
    if (fresh.length) return `${s.commits[fresh[0]].parents.length > 1 ? 'Merge commit' : 'New commit'} ${index(fresh[0])} on ${s.head}`
    const newBranch = Object.keys(s.branches).find(name => !(name in prev.branches))
    if (newBranch) return `New branch ${newBranch}`
    if (prev.head !== s.head) return `HEAD moved to ${s.head}`
    if (prev.branches[s.head] !== s.branches[s.head]) return `${s.head} moved forward (fast-forward)`
    if (prev.remote.branches.main !== s.remote.branches.main) return 'origin/main updated'
    return null
  }

  // ----- Hotbar: the step's blocks in order (lab) or building blocks (garden), with the guide book last ----------------
  const BOOK = { id: 'book', label: '📖 guide', kind: 'book' }
  const hotbar = () => location === 'garden' ? [...BLOCKS.map(block => ({ id: 'blk:' + block.id, label: block.label, kind: 'block-' + block.id })), BOOK] : [...bench.palette, BOOK]
  const currentLine = () => level.type === 'lesson' && step < level.steps.length ? level.steps[step].try : null
  function expectedFor(line, palette) {
    return tokenize(line).map(token => { const block = blockFor(token); const item = palette.find(entry => entry.id === block.id); return item && (typeof token === 'object' ? { ...item, value: token.value } : item) }).filter(Boolean)
  }
  function refreshPalette() {
    if (location === 'lab') {
      const line = currentLine()
      // Lessons: only this step's words, in command order. Challenges: every word the solution uses.
      const palette = (line ? paletteFor([line]) : paletteFor(level.solution)).filter(item => item.id !== 'wire')
      bench.setPalette(palette, line && settings.ghosts !== false ? expectedFor(line, palette) : line ? [] : null)
      if (line) bench.ghosts = settings.ghosts !== false
    }
    selected = 0; lastNext = undefined
    emit('items', { items: hotbar().map(({ id, label, kind }) => ({ id, label, kind })), selected })
  }
  function openBook() {
    if (document.pointerLockElement === canvas) document.exitPointerLock()
    emit('book', location === 'garden' ? gardenBook(gardenDone) : labBook(level, step, finished, WORLDS.indexOf(level.world)))
  }
  function sendObjective() {
    if (location === 'garden') return sendGardenObjective()
    emit('objective', {
      world: `World ${WORLDS.indexOf(level.world) + 1} · ${level.world.title}`, title: level.title, kind: level.type, index: LEVELS.indexOf(level), total: LEVELS.length,
      steps: level.type === 'lesson' ? level.steps.map((s, i) => ({ text: s.try, done: i < step, current: i === step })) : [{ text: level.story, done: finished, current: !finished }],
      detail: level.type === 'lesson' ? level.what : 'Make your tree match the GOAL on the big screen (G). Any route works.',
    })
  }
  function sendGardenObjective() {
    const next = GARDEN_QUESTS.findIndex(q => !gardenDone.has(q.id))
    emit('objective', { world: 'Reality Garden', title: next < 0 ? 'Free build: change reality as you like' : GARDEN_QUESTS[next].title, kind: 'garden', index: Math.max(0, next), total: GARDEN_QUESTS.length,
      steps: GARDEN_QUESTS.map((q, i) => ({ text: q.title, done: gardenDone.has(q.id), current: i === next })), detail: 'Blocks are files. Git commands change the world. 📖 (B) explains each experiment.' })
  }

  // ----- Levels -----------------------------------------------------------------------------------------------------
  function loadLevel(id) {
    level = LEVELS.find(item => item.id === id) || LEVELS[0]
    state = level.start(); step = 0; finished = false; transcript = []; hintsUsed = 0; hintTier = 0
    repo.render(state, null)
    goalState = level.type === 'challenge' ? targetOf(level) : null
    if (location === 'lab') { showScreen(); refreshPalette(); sendObjective() }
    stationSummary(); dirtyShadows()
    if (gardenOpen()) openDoor(true)
    emit('level', { id: level.id })
    if (tutorial >= 0) return
    const intro = level.type === 'lesson'
      ? [level.what, `Build it on the workbench (the faint blocks show where), or press T and type it: ${level.steps[0].try}`]
      : [level.story, 'The big screen shows your tree next to the goal. Press G to see it full size.']
    speak(greeted ? intro : ['Hey, I\'m Gitto! Everything here runs on a safe practice copy of Git.', ...intro], 'happy')
    greeted = true
  }
  function completeLevel() {
    finished = true
    const index = LEVELS.indexOf(level), next = LEVELS[index + 1]
    const first = !done.has(level.id), wasLocked = !gardenOpen()
    done.add(level.id)
    setTimeout(() => sound.play('level'), 300)
    effects.confetti(player.position.clone().setY(2.2))
    player.gesture('Celebrate'); gitto.play('Happy'); gitto.setFace('proud')
    sendObjective()
    emit('level-done', { id: level.id, title: level.title, xp: level.type === 'lesson' ? 50 : 100, first, next: next?.id || null, nextTitle: next?.title || null, commands: [...transcript], star: hintsUsed === 0 })
    if (wasLocked && gardenOpen()) setTimeout(() => { openDoor(); emit('toast', { text: 'The lab door is open: walk outside into the Reality Garden.' }) }, 2200)
  }
  function openDoor(instant = false) {
    if (doorOpen) return
    doorOpen = true; doorSlide = instant ? 1 : 0
    if (instant) room.door.mesh.position.x = -2.7
    else sound.play('open')
    syncGardenColliders(); dirtyShadows()
  }

  // Reactions to what a command did, so every change is visible and audible.
  function react(prev, s, failed, text) {
    if (failed) { gitto.setFace(/CONFLICT|conflict/.test(text) ? 'worried' : 'thinking'); return }
    gitto.setFace('happy')
    const before = Object.keys(prev.commits).length, after = Object.keys(s.commits).length
    const stagedBefore = prev.initialized ? new Git(prev).status().staged.length : 0, stagedAfter = s.initialized ? new Git(s).status().staged.length : 0
    if (!prev.initialized && s.initialized) { effects.burst(V(vault.x, 1.8, vault.z), { count: 40, colors: ['#ffaa33', '#ffd9a8'], speed: 4, up: 4 }); gitto.play('Happy'); gittoTarget.set(vault.x - 2.2, 0, -2.4) }
    if (stagedAfter > stagedBefore) { beltIn.boost(); gittoTarget.set(1.8, 0, -2.3) }
    if (after > before) {
      beltOut.boost()
      setTimeout(() => { effects.burst(V(vault.x, 1.8, vault.z), { count: 30, colors: ['#ffaa33', '#ffffff'], speed: 3, up: 3 }); core.group.scale.setScalar(1.35) }, 900)
      gittoTarget.set(vault.x - 2.2, 0, -2.4)
      if (Object.entries(s.commits).some(([id, c]) => c.parents.length > 1 && !(id in prev.commits))) effects.burst(V(vault.x, 2.2, vault.z), { count: 40, colors: ['#00c8ff', '#ffaa33'], speed: 3.5, up: 3 })
    }
    if (prev.remote.branches.main !== s.remote.branches.main && s.remote.branches.main) {
      const pushed = prev.branches[s.head] === s.branches[s.head]
      effects.beam(V(vault.x, .9, vault.z), { color: pushed ? '#a46ad8' : '#00c8ff' })
    }
    if (s.merging && !prev.merging) { effects.burst(V(-6, 1, -4.2), { count: 30, colors: ['#ff3b30', '#ffaa33'], speed: 3 }); gitto.setFace('worried') }
    if (prev.head !== s.head) gitto.play('Point')
  }

  // Every command, from the RUN lever or the terminal, goes through here.
  function execute(line) {
    line = String(line || '').trim()
    if (!line) return
    if (location === 'garden') return executeGarden(line)
    const prev = clone(state)
    if (!finished && transcript.length < 200) transcript.push(line)
    const output = run(state, line)
    const text = typeof output === 'string' ? output : ''
    const failed = failedOutput(text)
    emit('command', { text: line, output: text, ok: !failed })
    repo.render(state, prev); stationSummary()
    showScreen(failed ? null : headline(prev, state))
    setTimeout(dirtyShadows, 1300)
    flashStation(failed ? 0xff3b30 : 0x39e875)
    sound.play(failed ? 'error' : 'ok')
    react(prev, state, failed, text)
    if (tutorial === 5) advanceTutorial()
    if (finished) return
    if (level.type === 'lesson') {
      const current = level.steps[step]
      if (current && current.check(state, line)) {
        step++; hintTier = 0
        sound.play('step')
        sendObjective()
        if (step < level.steps.length) { speak([current.explain, 'Next: ' + level.steps[step].try], 'happy'); refreshPalette() }
        else speak([current.explain], 'happy')
      } else if (current) {
        const readOnly = /^git config( --global)? user\.(name|email)$/.test(line)
        speak([failed ? 'Git answered: ' + text.split('\n')[0] : readOnly ? `That asks Git for your ${line.split('.').pop()}, and it has none yet, so it printed nothing. To SET it, put the value block after it.`
          : `Git ran it${text ? ': ' + text.split('\n')[0] : ''}. This step wants: ${current.try}`], 'thinking')
      }
    } else if (failed) speak(['Git answered: ' + text.split('\n')[0]], 'thinking')
    if (levelDone(level, state, step)) completeLevel()
  }

  // Hints in three steps: what the step is for, then the next block, then the whole command.
  function hint() {
    if (location === 'garden') return openBook()
    hintsUsed++; hintTier = Math.min(3, hintTier + 1)
    const line = currentLine()
    if (!line) { speak([level.type === 'challenge' ? 'Compare your tree with the GOAL on the big screen (G). The book (B) has the full solution if you\'re stuck.' : 'This level is done!'], 'thinking'); return }
    const next = bench.nextExpected
    if (hintTier === 1) speak([`This step: ${level.steps[step].explain.split('.')[0]}.`, 'Press H again for the next block.'], 'thinking')
    else if (hintTier === 2) speak([next ? `Next block: "${next.id === 'value' ? next.value : next.label}". It's glowing in the hotbar (key ${hotbar().findIndex(item => item.id === next.id) + 1}).` : 'All the blocks are in place: pull the RUN lever!', 'Press H again to see the whole command.'], 'thinking')
    else { speak([`The whole command is: ${line}`, 'You can also press T and type it.'], 'thinking'); emit('fill', { text: line }) }
  }

  // ----- The Reality Garden ------------------------------------------------------------------------------------------
  function checkGarden(prev, line) {
    for (const quest of GARDEN_QUESTS) {
      if (gardenDone.has(quest.id) || !quest.check(gardenState, prev, line)) continue
      gardenDone.add(quest.id)
      localStorage.setItem('gitcraft-garden', JSON.stringify([...gardenDone]))
      sound.play('step'); effects.confetti(player.position.clone().setY(2))
      emit('toast', { text: '✓ Experiment done: ' + quest.title })
      sendGardenObjective()
    }
  }
  function gardenEdit(change) {
    const prev = clone(gardenState)
    change()
    garden.setFiles(gardenState.files); syncGardenColliders()
    showScreen(); dirtyShadows()
    checkGarden(prev, '')
  }
  function executeGarden(line) {
    const prev = clone(gardenState)
    const output = run(gardenState, line)
    const text = typeof output === 'string' ? output : ''
    const failed = failedOutput(text)
    emit('command', { text: line, output: text, ok: !failed })
    const shifted = JSON.stringify(prev.files) !== JSON.stringify(gardenState.files)
    garden.setFiles(gardenState.files); syncGardenColliders()
    showScreen(failed ? null : shifted ? 'Reality shifted: ' + (headline(prev, gardenState) || 'the world changed') : headline(prev, gardenState))
    dirtyShadows(); setTimeout(dirtyShadows, 900)
    sound.play(failed ? 'error' : shifted ? 'shift' : 'ok')
    if (shifted) { if (!settings.reducedMotion) emit('flash'); effects.burst(player.position.clone().setY(1), { count: 50, colors: ['#7fe3ff', '#ffffff'], speed: 6, up: 3, life: 1 }) }
    if (failed) emit('toast', { text: 'Git: ' + text.replace(/<\/?[gry]>/g, '').split('\n')[0] })
    checkGarden(prev, line)
  }

  // ----- Interactables -----------------------------------------------------------------------------------------------
  const interactables = [
    { id: 'gitto', label: 'Talk to Gitto', at: () => gitto.root.position, radius: 2.4, where: 'any', use() {
      gitto.play('Wave')
      if (location === 'garden') return speak(['Out here, every block is a file. Build, then git add . and git commit to save the world.', 'Try git switch -c winter, change things, and switch back. Watch reality shift!'], 'happy')
      speak(level.type === 'lesson' ? [level.what, level.under, step < level.steps.length ? 'Next: ' + level.steps[step].try : 'This level is done. Pick the next one from ☰ Levels.']
        : [level.story, 'Compare your tree with the goal on the big screen (G). Press H for a hint.'], 'happy')
    } },
    { id: 'lever', label: 'Pull the RUN lever', at: () => bench.leverAt, radius: 1.7, use() { sound.play('run'); player.gesture('Pull'); bench.pull() } },
    { id: 'station', label: 'Read the Git station', at: () => LAYOUT.stationInput, radius: 2.2, use() {
      const status = state.initialized ? run(clone(state), 'git status') : 'Not a repository yet. Run git init to create one.'
      speak(['The station shows what Git knows right now:', String(status).replace(/<\/?[gry]>/g, '').split('\n').slice(0, 4).join(' · ')])
    } },
    { id: 'core', label: 'Look at the repository vault', at: () => vault, radius: 2.6, use() {
      speak([state.initialized ? 'The vault is lit: this folder is a Git repository. Every commit is stored here, and the big screen draws them.' : 'The vault is dark: this folder is not a repository yet. git init lights it up.'])
    } },
    { id: 'stage', label: 'Look at the staging area', at: () => repo.stageAt, radius: 2, use() { speak(['This pad is the staging area. git add puts a copy of a file here; git commit saves everything on the pad as one snapshot.']) } },
    { id: 'folder', label: 'Look at your folder', at: () => repo.folderAt, radius: 2.4, use() { speak(['These are the files in your project folder. Red means untracked, orange modified, blue staged, green saved in a commit.']) } },
    { id: 'desk', label: 'Use the terminal', at: () => V(-8.2, 0, 2.6), radius: 2.2, use() { emit('terminal') } },
    { id: 'chest', label: 'Open the wardrobe', at: () => V(8.6, 0, 5.4), radius: 2, use() { emit('style') } },
    { id: 'door', get label() { return doorOpen ? null : 'Locked door' }, at: () => V(0, 0, ROOM.maxZ - .4), radius: 1.8, use() {
      if (!doorOpen) speak(['This door opens once you finish lesson 4, "Save a snapshot". Outside is the Reality Garden.'])
    } },
  ]

  // ----- Tutorial ----------------------------------------------------------------------------------------------------
  function sendTutorial() {
    if (tutorial < 0) return emit('tutorial', { done: true })
    emit('tutorial', { step: tutorial, total: TUTORIAL.length, id: TUTORIAL[tutorial].id, text: TUTORIAL[tutorial].text })
  }
  function advanceTutorial() {
    if (tutorial < 0) return
    tutorial++; tutorialClock = 0; lookStart = yaw
    sound.play('step')
    if (tutorial >= TUTORIAL.length) {
      tutorial = -1; settings.tutorial = false
      localStorage.setItem('gitcraft-tutorial', 'done')
      ring.visible = false
      speak(['You\'ve got it! Now finish the lesson: the objective (top left) says what\'s next. Press H any time for a hint, and B for the guide book.'], 'proud')
    }
    sendTutorial()
  }
  function updateTutorial(dt) {
    if (tutorial < 0) return
    tutorialClock += dt
    const id = TUTORIAL[tutorial].id
    ring.visible = id === 'move'
    if (id === 'move') { gittoTarget.set(LAYOUT.ring.x + 1.6, 0, LAYOUT.ring.z); if (Math.hypot(player.position.x - LAYOUT.ring.x, player.position.z - LAYOUT.ring.z) < 1) advanceTutorial() }
    else if (id === 'look') { if (Math.abs(yaw - lookStart) > .6 || tutorialClock > 7) advanceTutorial() }
    else if (id === 'pick') { gittoTarget.set(-4.6, 0, 1.6); if (pickedOnce && hotbar()[selected]?.id === bench.palette[0]?.id) advanceTutorial() }
    else if (id === 'place') { if (bench.slots[0]) advanceTutorial() }
    else if (id === 'build') { if (bench.nextExpected === null && bench.slots.some(Boolean)) advanceTutorial() }
    else if (id === 'run') gittoTarget.set(bench.leverAt.x + 1.2, 0, 2)
    else if (id === 'screen') { gittoTarget.set(1.4, 0, -2.2); if (tutorialClock > 7) advanceTutorial() }
  }

  // ----- Moving between the lab and the outdoors -----------------------------------------------------------------------
  const insideLab = p => p.x > ROOM.minX - .2 && p.x < ROOM.maxX + .2 && p.z > ROOM.minZ - .2 && p.z < ROOM.maxZ + .5
  function setLocation(where) {
    if (where === location) return
    location = where
    const out = where === 'garden'
    screen.group.position.copy(out ? garden.screenAt : LAYOUT.screen)
    screen.group.rotation.y = out ? Math.PI : 0
    sound.outdoors = out
    refreshPalette(); showScreen(); sendObjective()
    if (out && !gardenDone.size) speak(['Welcome to the Reality Garden! Out here the land itself is a Git repository.', 'Build inside the stone border (pick blocks with 1–9), then git add . and git commit (press T). Press B for the experiments.'], 'happy')
    emit('location', { where })
  }

  // ----- Input -------------------------------------------------------------------------------------------------------
  const input = { forward: false, back: false, left: false, right: false, run: false, jump: false, locked: false }
  const select = (index, open = false) => {
    const items = hotbar(), n = items.length || 1
    selected = (index + n) % n
    emit('hotbar', { slot: selected })
    if (items[selected]?.id === 'book' && open) openBook()
    if (tutorial === 2) pickedOnce = true
  }
  const keys = { KeyW: 'forward', ArrowUp: 'forward', KeyS: 'back', ArrowDown: 'back', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', ShiftLeft: 'run', ShiftRight: 'run' }
  const playing = () => document.pointerLockElement === canvas || document.activeElement === canvas
  const advanceDialogue = () => {
    if (!dialogue) return false
    dialogue.index++
    if (dialogue.index >= dialogue.lines.length) { dialogue = null; emit('say', { text: null }); return true }
    dialogue.time = 0
    emit('say', { who: 'Gitto', text: dialogue.lines[dialogue.index], more: dialogue.index < dialogue.lines.length - 1 })
    return true
  }
  const slotKeys = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0', 'Minus', 'Equal']
  const onKeyDown = event => {
    if (!playing()) return
    sound.unlock()
    if (keys[event.code]) { input[keys[event.code]] = true; event.preventDefault() }
    if (event.code === 'Space') { if (!event.repeat) input.jump = true; event.preventDefault() }
    if (event.code === 'KeyE' && !event.repeat) {
      if (!advanceDialogue()) {
        if (location === 'lab' && bench.use()) { if (bench.target?.kind === 'lever') { sound.play('run'); player.gesture('Pull') } }
        else if (nearest) nearest.use()
      }
    }
    if (event.code === 'KeyV' && !event.repeat) { firstPerson = !firstPerson; emit('camera', { firstPerson }) }
    if (event.code === 'KeyB' && !event.repeat) openBook()
    if (event.code === 'KeyH' && !event.repeat) hint()
    if (event.code === 'KeyG' && !event.repeat) { if (document.pointerLockElement === canvas) document.exitPointerLock(); emit('screen'); if (tutorial === 6) advanceTutorial() }
    if (event.code === 'KeyT' && !event.repeat) { event.preventDefault(); if (document.pointerLockElement === canvas) document.exitPointerLock(); emit('terminal') }
    if (slotKeys.includes(event.code)) select(slotKeys.indexOf(event.code), true)
    if (event.code === 'Tab') event.preventDefault()
  }
  const onKeyUp = event => { if (keys[event.code]) input[keys[event.code]] = false }
  const clearKeys = () => { for (const k of Object.values(keys)) input[k] = false }
  let dragging = false
  const onMouseMove = event => {
    if (document.pointerLockElement === canvas || dragging) {
      yaw -= event.movementX * .0024
      pitch = Math.max(-1.1, Math.min(.6, pitch - event.movementY * .0022))
    }
  }
  const onPointerDown = event => {
    canvas.focus({ preventScroll: true })
    sound.unlock()
    if (document.pointerLockElement === canvas) {
      const item = hotbar()[selected]
      if (event.button === 0 && item?.id === 'book') { openBook(); return }
      if (location === 'garden') {
        const target = garden.aimed
        if (event.button === 0 && target?.place && item?.id.startsWith('blk:')) {
          const [x, y, z] = target.place
          if (player.overlaps(new THREE.Box3(V(x, y, z), V(x + 1, y + 1, z + 1)))) return
          gardenEdit(() => { gardenState.files[fileOf(x, y, z)] = item.id.slice(4) })
          player.gesture('Place'); sound.play('place'); effects.burst(V(x + .5, y + .6, z + .5), { count: 10, colors: ['#ffffff', '#ffd9a8'], speed: 2, size: .07 })
        }
        if (event.button === 2 && target?.block) {
          const [x, y, z] = target.block
          gardenEdit(() => { delete gardenState.files[fileOf(x, y, z)] })
          player.gesture('Place'); sound.play('remove'); effects.burst(V(x + .5, y + .5, z + .5), { count: 16, colors: ['#8a6a48', '#5f9a3a', '#9aa0a8'], speed: 2.5, size: .1 })
        }
        return
      }
      if (event.button === 0 && bench.target?.kind === 'lever') { sound.play('run'); player.gesture('Pull'); bench.pull(); return }
      if (event.button === 0 && bench.place(item?.id)) { player.gesture('Place'); sound.play('place'); dirtyShadows(); effects.burst(bench.blockPosition(bench.target.index), { count: 10, colors: ['#ffaa33', '#ffffff'], speed: 1.8, size: .06 }) }
      if (event.button === 2 && bench.remove()) { player.gesture('Place'); sound.play('remove'); dirtyShadows() }
      return
    }
    if (canvas.requestPointerLock && event.pointerType === 'mouse') canvas.requestPointerLock()?.catch?.(() => {})
    dragging = true
  }
  const onPointerUp = () => { dragging = false }
  const onWheel = event => { if (document.pointerLockElement === canvas) { event.preventDefault(); select(selected + Math.sign(event.deltaY)) } }
  const onContextMenu = event => event.preventDefault()
  const onLockChange = () => emit('lock', { locked: document.pointerLockElement === canvas })
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('blur', clearKeys)
  document.addEventListener('mousemove', onMouseMove)
  document.addEventListener('pointerlockchange', onLockChange)
  canvas.addEventListener('pointerdown', onPointerDown)
  window.addEventListener('pointerup', onPointerUp)
  canvas.addEventListener('wheel', onWheel, { passive: false })
  canvas.addEventListener('contextmenu', onContextMenu)

  // ----- Rendering pipeline and presets ------------------------------------------------------------------------------
  let composer = null, presetName = null, resolution = 1
  const size = () => ({ width: Math.max(1, container.clientWidth), height: Math.max(1, container.clientHeight) })
  function applyPreset(name) {
    const p = PRESETS[name] || PRESETS.medium
    presetName = name in PRESETS ? name : 'medium'
    resolution = 1
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, p.pixelRatio))
    sun.shadow.mapSize.set(p.shadow, p.shadow); sun.shadow.map?.dispose(); sun.shadow.map = null
    lampLights.forEach((light, i) => { light.visible = i < p.lamps })
    composer?.dispose()
    const { width, height } = size()
    composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, samples: p.msaa }))
    composer.addPass(new RenderPass(scene, camera))
    if (p.ao) { const ao = new GTAOPass(scene, camera, width, height); ao.updateGtaoMaterial({ radius: .5, distanceExponent: 1.5, thickness: 1, scale: 1 }); ao.blendIntensity = .7; composer.addPass(ao) }
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(width * p.bloom, height * p.bloom), .45, .4, .85))
    composer.addPass(new OutputPass())
    resize(); dirtyShadows()
    emit('preset', { name: presetName })
  }
  function resize() {
    const { width, height } = size()
    renderer.setSize(width, height, false); composer?.setSize(width, height)
    camera.aspect = width / height; camera.updateProjectionMatrix()
  }
  const observer = new ResizeObserver(resize)
  observer.observe(container)

  // Third-person camera over the right shoulder, pulled in when something is in the way.
  const ray = new THREE.Ray(), hit = new THREE.Vector3()
  let cameraDistance = 4.4
  function updateCamera(dt) {
    const head = player.position.clone().add(V(0, 1.6, 0))
    const look = V(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch))
    player.model.head.visible = !firstPerson
    if (firstPerson) { camera.position.copy(head).add(look.clone().multiplyScalar(.15)); camera.lookAt(head.clone().add(look)); return }
    const right = V(Math.cos(yaw), 0, -Math.sin(yaw))
    const pivot = head.clone().add(right.multiplyScalar(.7)).add(V(0, .2, 0))
    const back = look.clone().negate()
    let allowed = 4.6
    ray.set(pivot, back)
    for (const box of grid.near(pivot, 6)) {
      if (box.containsPoint(pivot)) continue
      if (ray.intersectBox(box, hit)) allowed = Math.min(allowed, hit.distanceTo(pivot) - .3)
    }
    allowed = Math.max(.7, allowed)
    cameraDistance = allowed < cameraDistance ? allowed : cameraDistance + (allowed - cameraDistance) * Math.min(1, dt * 3)
    camera.position.copy(pivot).add(back.multiplyScalar(cameraDistance))
    camera.lookAt(pivot.clone().add(look))
  }

  // ----- Loop --------------------------------------------------------------------------------------------------------
  const timer = new THREE.Timer()
  timer.connect?.(document)
  const frameTimes = []
  let elapsed = 0, autoChecked = false, fps = 0, lastPrompt, resolutionClock = 0, exposure = 1.05, slowChecks = 0
  const shadowAnchor = V(0, 0, -1)
  function frame() {
    timer.update()
    const dt = Math.min(timer.getDelta(), .05)
    elapsed += dt
    player.colliders = grid.near(player.position, 3)
    player.update(dt, input, yaw)
    if (dialogue) { dialogue.time += dt; if (dialogue.time > 3.2 + dialogue.lines[dialogue.index].length * .045) advanceDialogue() }
    updateCamera(dt)
    setLocation(insideLab(player.position) ? 'lab' : 'garden')
    updateTutorial(dt)
    // Gitto glides to where the action is (or follows the player outdoors) and turns to face the player.
    if (location === 'garden') gittoTarget.copy(player.position).add(V(Math.cos(yaw) * 1.6, 0, -Math.sin(yaw) * 1.6 + 1.2))
    const toTarget = gittoTarget.clone().sub(gitto.root.position).setY(0)
    if (toTarget.length() > .15) gitto.root.position.addScaledVector(toTarget.normalize(), Math.min(toTarget.length(), dt * (location === 'garden' ? 4.5 : 2.6)))
    gitto.root.position.y += ((location === 'garden' ? player.position.y : 0) - gitto.root.position.y) * Math.min(1, dt * 4)
    const toPlayer = player.position.clone().sub(gitto.root.position)
    const facing = Math.atan2(toPlayer.x, toPlayer.z)
    gitto.root.rotation.y += Math.atan2(Math.sin(facing - gitto.root.rotation.y), Math.cos(facing - gitto.root.rotation.y)) * Math.min(1, dt * 3)
    if (gitto.body) gitto.body.position.y = .35 + Math.sin(elapsed * 2.2) * .07
    gitto.update(dt)
    core.group.rotation.y += dt * .45
    core.group.position.y = 1.6 + Math.sin(elapsed * 1.4) * .08
    core.group.scale.setScalar(1 + (core.group.scale.x - 1) * Math.max(0, 1 - dt * 4))
    core.light.intensity = 6 + Math.sin(elapsed * 2.4) * 1.2
    cable.update(dt); bench.update(dt); repo.update(dt); screen.update(dt); effects.update(dt); outside.update(dt); garden.update(dt)
    aimed = location === 'lab' ? bench.aim(camera, player.position) : (garden.aim(camera, player.position) ? 'Click to build · Right-click to break' : null)
    flash = Math.max(0, flash - dt * .8); stationLight.intensity = flash * 18
    if (doorOpen && doorSlide < 1) { doorSlide = Math.min(1, doorSlide + dt * .8); room.door.mesh.position.x = -doorSlide * 2.7; if (doorSlide >= 1) dirtyShadows() }
    // Light follows the player between the warm lab and the bright outdoors.
    const outdoors = location === 'garden'
    exposure += ((outdoors ? .74 : 1.05) - exposure) * Math.min(1, dt * 2)
    renderer.toneMappingExposure = exposure
    sun.intensity = outdoors ? 3.3 : 4.2
    const anchor = outdoors ? V(Math.round(player.position.x / 8) * 8, 0, Math.round(player.position.z / 8) * 8) : V(0, 0, -1)
    if (anchor.distanceTo(shadowAnchor) > .5) { shadowAnchor.copy(anchor); sun.target.position.copy(anchor); sun.position.copy(anchor).add(V(30, 22, -9)); dirtyShadows() }
    playerBlob.position.set(player.position.x, player.position.y + .03, player.position.z)
    gittoBlob.position.set(gitto.root.position.x, gitto.root.position.y + .03, gitto.root.position.z)
    const tid = tutorial >= 0 ? TUTORIAL[tutorial].id : null
    const markAt = tid ? (tid === 'run' ? bench.leverAt : tid === 'move' ? LAYOUT.ring : bench.platformAt) : (!finished && location === 'lab' ? (bench.nextExpected ? bench.platformAt : bench.leverAt) : null)
    marker.visible = Boolean(markAt)
    if (markAt) { marker.position.set(markAt.x, (markAt === bench.leverAt ? 1.7 : 2.9) + Math.sin(elapsed * 3) * .12, markAt.z); marker.rotation.y += dt * 2 }
    ring.material.opacity = .55 + Math.sin(elapsed * 4) * .25
    const nextId = location === 'lab' ? bench.nextExpected?.id : null
    const nextSlot = nextId ? hotbar().findIndex(item => item.id === nextId) : -1
    if (nextSlot !== lastNext) { lastNext = nextSlot; emit('next', { slot: nextSlot }) }
    let best = null, bestDistance = Infinity
    for (const item of interactables) {
      if (item.where !== 'any' && (item.where || 'lab') !== location) continue
      if (!item.label) continue
      const at = item.at(), d = Math.hypot(at.x - player.position.x, at.z - player.position.z)
      if (d < item.radius && d < bestDistance) { best = item; bestDistance = d }
    }
    nearest = best
    const prompt = aimed || (best ? best.label : null)
    if (prompt !== lastPrompt) { lastPrompt = prompt; emit('prompt', { text: prompt }) }
    renderer.info.reset()
    composer.render(dt)
    frameTimes.push(dt); if (frameTimes.length > 120) frameTimes.shift()
    fps = frameTimes.length / frameTimes.reduce((a, b) => a + b, 0)
    if (!autoChecked && !wanted && elapsed > 5 && frameTimes.length >= 90) { autoChecked = true; if (fps < 38 && presetName !== 'low') applyPreset(presetName === 'high' ? 'medium' : 'low') }
    resolutionClock += dt
    if (resolutionClock > 1.5 && frameTimes.length >= 60) {
      resolutionClock = 0
      const base = Math.min(window.devicePixelRatio || 1, PRESETS[presetName].pixelRatio)
      // Only react to slowness that lasts (two checks in a row), so a short dip doesn't trigger a costly resize.
      slowChecks = fps < 45 ? slowChecks + 1 : 0
      const next = slowChecks >= 2 ? Math.max(.6, resolution - .1) : fps > 58 && resolution < 1 ? Math.min(1, resolution + .05) : resolution
      if (next !== resolution) { resolution = next; renderer.setPixelRatio(base * resolution); resize() }
    }
  }

  applyPreset(wanted || guessPreset(renderer))
  emit('levels', { levels: LEVELS.map(item => ({ id: item.id, title: item.title, type: item.type, world: item.world.title })) })
  loadLevel(startLevel && LEVELS.some(item => item.id === startLevel) ? startLevel : (LEVELS.find(item => !done.has(item.id)) || LEVELS[0]).id)
  if (tutorial >= 0) { sendTutorial(); speak(['Hey, I\'m Gitto! Let me show you around. Follow the steps at the top of the screen.'], 'happy') }
  else emit('tutorial', { done: true })
  // Warm up: compile every shader now (blocks, ghosts, particles, beams, shadows, post-processing) so the first
  // block placed or command run doesn't freeze the game while the browser compiles them.
  emit('progress', { value: .92, label: 'Preparing effects' })
  const warm = labelledBox('git', 'git'), warmGhost = labelledBox('git', 'git', .74, .5, true)
  warm.position.set(0, .5, 3); warmGhost.position.set(0, .5, 3.5)
  scene.add(warm, warmGhost)
  effects.burst(V(0, .5, 3), { count: 4 }); effects.beam(V(0, 0, 3)); effects.update(.016)
  try { await renderer.compileAsync(scene, camera) } catch { renderer.compile(scene, camera) }
  dirtyShadows(); composer.render(.016)
  scene.remove(warm, warmGhost)
  emit('progress', { value: 1, label: 'Ready' })
  renderer.setAnimationLoop(frame)
  emit('ready', { preset: presetName })

  return {
    setPreset: name => applyPreset(name),
    setValue: (index, value) => bench.setValue(index, value),
    select: index => select(index, true),
    run: line => execute(line),
    loadLevel: id => loadLevel(id),
    hint: () => hint(),
    openBook: () => openBook(),
    skipTutorial() { tutorial = TUTORIAL.length - 1; advanceTutorial() },
    restartTutorial() { tutorial = 0; settings.tutorial = true; localStorage.removeItem('gitcraft-tutorial'); player.teleport(LAYOUT.spawn); yaw = 0; sendTutorial() },
    setOutfit: next => player.applyOutfit(next),
    get outfit() { return player.outfit },
    setSettings(next) { Object.assign(settings, next); refreshPalette() },
    get settings() { return { ...settings } },
    get volume() { return sound.volume },
    setVolume: next => sound.setVolume(next),
    get muted() { return sound.muted }, set muted(value) { sound.muted = value },
    enterGarden() { player.teleport(V(.5, 0, 13)); yaw = Math.PI },
    enterLab() { player.teleport(LAYOUT.spawn); yaw = 0 },
    get location() { return location },
    get level() { return level.id },
    get preset() { return presetName },
    get screenCanvas() { return screen.canvas },
    stats: () => ({ fps: Math.round(fps), calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, preset: presetName,
      textures: renderer.info.memory.textures, geometries: renderer.info.memory.geometries, player: player.position.toArray().map(v => +v.toFixed(2)),
      pack: Boolean(pack), character: Boolean(player.gltf), gitto: Boolean(gittoModel) }),
    debug: {
      input, player, bench, garden, gardenState, camera, select, openDoor,
      get location() { return location }, get state() { return state }, get step() { return step }, get tutorial() { return tutorial },
      get yaw() { return yaw }, set yaw(v) { yaw = v }, get pitch() { return pitch }, set pitch(v) { pitch = v },
      interact: () => nearest?.use(), get nearest() { return nearest?.id },
      build: (x, y, z, type) => gardenEdit(() => { gardenState.files[fileOf(x, y, z)] = type }), breakAt: (x, y, z) => gardenEdit(() => { delete gardenState.files[fileOf(x, y, z)] }),
      // Runs the player with random input for `seconds` of game time (no rendering) and reports whether it ever got stuck.
      simulate(seconds = 60, seed = 3) {
        let s = seed
        const rand = () => (s = s * 16807 % 2147483647) / 2147483647
        const fake = { forward: false, back: false, left: false, right: false, run: false, jump: false, locked: false }
        let embedded = 0, frames = 0, yawSim = 0
        const cells = new Set()
        for (let t = 0; t < seconds * 60; t++) {
          if (t % 80 === 0) { yawSim = rand() * Math.PI * 2; fake.forward = rand() < .85; fake.run = rand() < .3 }
          fake.jump = rand() < .02
          player.colliders = grid.near(player.position, 3)
          player.update(1 / 60, fake, yawSim)
          frames++
          if (player.colliders.some(box => player.overlaps(box))) embedded++
          cells.add(Math.floor(player.position.x / 3) + ',' + Math.floor(player.position.z / 3))
        }
        return { frames, embedded, unstuck: player.body.unstuck, areas: cells.size, position: player.position.toArray().map(v => +v.toFixed(2)) }
      },
    },
    destroy() {
      renderer.setAnimationLoop(null); timer.dispose?.(); observer.disconnect(); sound.stop()
      window.removeEventListener('keydown', onKeyDown); window.removeEventListener('keyup', onKeyUp); window.removeEventListener('blur', clearKeys)
      document.removeEventListener('mousemove', onMouseMove); document.removeEventListener('pointerlockchange', onLockChange)
      canvas.removeEventListener('pointerdown', onPointerDown); window.removeEventListener('pointerup', onPointerUp)
      canvas.removeEventListener('wheel', onWheel); canvas.removeEventListener('contextmenu', onContextMenu)
      if (document.pointerLockElement === canvas) document.exitPointerLock()
      const disposed = new Set()
      scene.traverse(object => {
        for (const resource of [object.geometry, ...[object.material].flat()]) {
          if (!resource || disposed.has(resource)) continue
          disposed.add(resource)
          if (resource.isMaterial) for (const value of Object.values(resource)) if (value?.isTexture) value.dispose()
          resource.dispose?.()
        }
      })
      skyTexture.dispose(); envMap.dispose(); composer?.dispose(); renderer.dispose(); renderer.forceContextLoss(); canvas.remove()
    },
  }
}
