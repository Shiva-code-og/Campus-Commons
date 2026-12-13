// GitCraft engine entry. createGitCraft(container, { onEvent, assets }) builds the Identity Lab,
// runs the game loop and returns { setPreset, stats, destroy }. The page shell owns the HUD.
import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { materials, buildRoom, buildOutside, signs, ROOM } from './world.js'
import { Player } from './player.js'
import { createWorkbench } from './workbench.js'
import { paletteFor } from './circuit.js'
import { createRepoView } from './repoview.js'
import { createScreen, areasOf } from './screen.js'
import { createSound } from './sound.js'
import { createGarden, BLOCKS, fileOf, starterFiles } from './garden.js'
import { labBook, gardenBook, GARDEN_QUESTS } from './book.js'
import { gitQuest, WORLDS } from '../git-lab-client.js'
import { loadModel, createGitto, createCore, createCircuits, createGreenery, fallback, identityScreen, monitorScreen } from './props.js'

export const PRESETS = {
  low: { pixelRatio: 1, shadow: 1024, ao: false, msaa: 0, bloom: .5, lamps: 2 },
  medium: { pixelRatio: 1.25, shadow: 2048, ao: false, msaa: 4, bloom: 1, lamps: 5 },
  high: { pixelRatio: 2, shadow: 2048, ao: true, msaa: 4, bloom: 1, lamps: 5 },
}

export function supported() {
  try { return !!document.createElement('canvas').getContext('webgl2') } catch { return false }
}

// A first guess from the GPU name; the frame-time check below corrects it.
function guessPreset(renderer) {
  const gl = renderer.getContext()
  const info = gl.getExtension('WEBGL_debug_renderer_info')
  const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : ''
  if (/RTX|GTX|Radeon RX|Radeon Pro|Apple M\d (Pro|Max)|Arc A/i.test(name)) return 'high'
  if (/Intel|Mali|Adreno|PowerVR|SwiftShader|llvmpipe/i.test(name)) return 'low'
  return 'medium'
}

export async function createGitCraft(container, { onEvent = () => {}, assets = '/gitcraft/assets/', preset: wanted, level: startLevel, done: progressDone = [] } = {}) {
  const emit = (type, data = {}) => onEvent({ type, ...data })
  emit('progress', { value: .05, label: 'Starting the renderer' })

  // Renderer: ACES tone mapping, sRGB output, soft shadows.
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' })
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.shadowMap.enabled = true
  renderer.shadowMap.autoUpdate = false
  const dirtyShadows = () => { renderer.shadowMap.needsUpdate = true }
  dirtyShadows()
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.info.autoReset = false
  const canvas = renderer.domElement
  canvas.className = 'gc-canvas'
  canvas.tabIndex = 0
  canvas.setAttribute('aria-label', 'GitCraft 3D view. Click to play, WASD to move, mouse to look, E to interact.')
  container.prepend(canvas)

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(62, 16 / 9, .08, 400)
  const pmrem = new THREE.PMREMGenerator(renderer)
  const envMap = pmrem.fromScene(new RoomEnvironment(), .04).texture
  scene.environment = envMap
  scene.environmentIntensity = .32
  pmrem.dispose()

  // Sky gradient behind the windows, and fog that softens the far hills (it starts beyond the room).
  const skyCanvas = document.createElement('canvas'); skyCanvas.width = 4; skyCanvas.height = 256
  const sky = skyCanvas.getContext('2d'), gradient = sky.createLinearGradient(0, 0, 0, 256)
  gradient.addColorStop(0, '#4f8fd8'); gradient.addColorStop(.45, '#a9d3f5'); gradient.addColorStop(.52, '#f4dcc0'); gradient.addColorStop(1, '#c9b49c')
  sky.fillStyle = gradient; sky.fillRect(0, 0, 4, 256)
  const skyTexture = new THREE.CanvasTexture(skyCanvas)
  skyTexture.mapping = THREE.EquirectangularReflectionMapping
  skyTexture.colorSpace = THREE.SRGBColorSpace
  scene.background = skyTexture
  scene.fog = new THREE.Fog(0xcfe3f2, 45, 150)

  emit('progress', { value: .2, label: 'Building the lab' })
  const mat = materials()
  const room = buildRoom(mat)
  scene.add(room.group, buildOutside(mat))
  const colliders = room.colliders

  // Light: late-afternoon sun through the windows, warm sky fill, lamps and machine glow.
  const sun = new THREE.DirectionalLight(0xffe2b8, 4.2)
  sun.position.set(30, 22, -10)
  sun.target.position.set(0, 0, -1)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 1, far: 80 })
  sun.shadow.bias = -.0004
  sun.shadow.normalBias = .03
  scene.add(sun, sun.target)
  scene.add(new THREE.HemisphereLight(0xffd9a8, 0x2a2018, .55))

  const sign = signs()
  // GitCraft sign over the door on the front wall; the back wall holds the big screen.
  const signMesh = new THREE.Mesh(new THREE.PlaneGeometry(6, 2.25), new THREE.MeshStandardMaterial({ map: sign.gitcraft, emissive: 0xffffff, emissiveMap: sign.gitcraft, emissiveIntensity: .9, roughness: .5 }))
  signMesh.position.set(0, 4.9, ROOM.maxZ - .17); signMesh.rotation.y = Math.PI; signMesh.scale.setScalar(.68)
  const backing = new THREE.Mesh(new THREE.BoxGeometry(6.3, 2.5, .12), mat.metal)
  backing.position.set(0, 4.9, ROOM.maxZ - .08); backing.scale.setScalar(.68)
  scene.add(backing, signMesh)
  for (const x of [-2.4, 2.4]) {
    const chain = new THREE.Mesh(new THREE.BoxGeometry(.05, 1.2, .05), mat.metal)
    chain.scale.y = .9; chain.position.set(x * .68, 6.4, ROOM.maxZ - .05); scene.add(chain)
  }
  // Holographic "Folder → Repository" screen on the left wall.
  const holo = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.62), new THREE.MeshBasicMaterial({ map: sign.holo, transparent: true, opacity: .92, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }))
  holo.position.set(ROOM.minX + .75, 3.5, -2.2); holo.rotation.y = Math.PI / 2
  scene.add(holo)

  emit('progress', { value: .35, label: 'Loading machines' })
  const identity = identityScreen(), monitor = monitorScreen()
  const place = (object, x, y, z, rotY = 0, collide = true) => {
    object.position.set(x, y, z); object.rotation.y = rotY
    scene.add(object)
    object.updateMatrixWorld(true)
    if (collide) colliders.push(new THREE.Box3().setFromObject(object))
    return object
  }
  const [station, lampModel, chest, pedestal, desk, shelf] = await Promise.all([
    loadModel(assets + 'identity_station.glb', mat, { Screen: identity.texture }),
    loadModel(assets + 'hanging_lamp.glb', mat),
    loadModel(assets + 'chest.glb', mat, { Screen_emblem: sign.branchMark }),
    loadModel(assets + 'core_pedestal.glb', mat),
    loadModel(assets + 'desk_set.glb', mat, { Screen: monitor.texture }),
    loadModel(assets + 'bookshelf.glb', mat),
  ])
  emit('progress', { value: .7, label: 'Placing the lab' })
  const stationPos = new THREE.Vector3(6, 0, -6.4)
  place(station || fallback.box(mat.metal, 2.4, 2.6, 1.2), stationPos.x, 0, stationPos.z)
  place(chest || fallback.box(mat.wood, 1, .8, .8), 8.85, 0, 2.2, -Math.PI / 2)
  place(desk || fallback.box(mat.wood, 2, .8, .9), -8.9, 0, -2.2, Math.PI / 2)
  place(shelf || fallback.box(mat.woodDark, 2, 2.6, .5), -9.1, 0, 2.2, Math.PI / 2)
  // The dais is stepped: one collider per tier so the player can climb it.
  const daisAt = new THREE.Vector3(0, 0, -2.6)
  place(pedestal || fallback.box(mat.brickDark, 3, .9, 3), daisAt.x, 0, daisAt.z, 0, false)
  for (const [size, y0] of [[3, 0], [2.2, .3], [1.4, .6]]) {
    colliders.push(new THREE.Box3(new THREE.Vector3(daisAt.x - size / 2, y0, daisAt.z - size / 2), new THREE.Vector3(daisAt.x + size / 2, y0 + .3, daisAt.z + size / 2)))
  }
  // Hanging lamps under the beams, each with a warm point light (count depends on the preset).
  const lampSpots = [[-5, -6], [5, -6], [0, -2], [-5, 2], [5, 2]]
  const lampLights = []
  for (const [x, z] of lampSpots) {
    const lamp = lampModel ? lampModel.clone() : fallback.lamp(mat)
    place(lamp, x, ROOM.height - .55, z, 0, false)
    const light = new THREE.PointLight(0xffa552, 14, 14, 2)
    light.position.set(x, ROOM.height - .55 - 1.8, z)
    scene.add(light)
    lampLights.push(light)
  }
  // The repository core above the dais.
  const core = createCore(sign.branchMark)
  core.group.position.set(daisAt.x, 1.6, daisAt.z)
  scene.add(core.group)
  // Circuits from the dais ports to the machines.
  // A decorative line from the dais to the desk terminal (the working circuit is on the right, by the station).
  const circuits = createCircuits([[[-1.85, -3.4], [-7.6, -3.4]]], mat)
  scene.add(circuits.group)
  // Plants in pots and vines hanging from the beams and wall tops.
  const potSpots = [[-7.6, -7.2], [8.9, -7.2], [8.9, 6.8], [-8.9, 6.6], [3.4, -7.3]]
  scene.add(fallback.pots(mat, potSpots))
  for (const [x, z] of potSpots) colliders.push(new THREE.Box3(new THREE.Vector3(x - .28, 0, z - .28), new THREE.Vector3(x + .28, .5, z + .28)))
  const greenery = createGreenery(mat, [
    ...potSpots.map(([x, z]) => ({ type: 'plant', x, y: .5, z })),
    { type: 'plant', x: -8.75, y: .82, z: -1.4 },
    ...[[-9.6, -6.5, 3], [-9.6, -1, 2.2], [-9.6, 5.8, 2.6], [-7, -7.6, 2.4], [-1.5, -7.6, 1.6], [7.8, -7.6, 2.8], [9.6, -7, 2.2], [9.6, 6.5, 2], [-6.6, -6, 1.8], [6.4, 2, 1.6], [-3, 6, 1.4]]
      .map(([x, z, length]) => ({ type: 'vine', x, y: ROOM.height - .6, z, length })),
  ])
  scene.add(greenery)

  // Gitto, the mentor robot.
  const gitto = createGitto()
  gitto.root.position.set(3.1, 0, 3.0)
  gitto.root.rotation.y = -.5
  scene.add(gitto.root)
  const blobTexture = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const r = g.createRadialGradient(32, 32, 4, 32, 32, 32); r.addColorStop(0, 'rgba(0,0,0,.55)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c) })()
  const blob = size => { const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blobTexture, transparent: true, depthWrite: false })); m.renderOrder = 1; scene.add(m); return m }
  const gittoBlob = blob(1.1), playerBlob = blob(1.0)
  gitto.root.traverse(o => { o.castShadow = false })

  // Objective marker: a small glowing diamond that floats over the current target.
  const marker = new THREE.Mesh(new THREE.OctahedronGeometry(.18), new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffaa33, emissiveIntensity: 5 }))
  scene.add(marker)

  // The player.
  const player = new Player(colliders)
  scene.add(player.model.root)
  player.model.root.traverse(o => { o.castShadow = false })

  // ----- Missions: every Git Quest level, played in the lab ---------------------------------------------------------
  // The station runs commands on the same simulated Git as Git Quest (one engine, one source of truth), and each
  // level's own steps and goal trees decide when it is done.
  const { run, LEVELS, Git, targetOf, levelDone } = gitQuest
  const clone = value => JSON.parse(JSON.stringify(value))
  const stationLight = new THREE.PointLight(0x39e875, 0, 6, 2)
  stationLight.position.set(stationPos.x, 2.2, stationPos.z + 1.2)
  scene.add(stationLight)
  let flash = 0
  const flashStation = color => { stationLight.color.setHex(color); flash = 1 }
  const repo = createRepoView(scene, mat, { Git, coreAt: new THREE.Vector3(daisAt.x, 1.6, daisAt.z) })
  const screen = createScreen(scene)
  const sound = createSound()
  const { shape } = gitQuest
  let goalState = null
  const showScreen = message => location === 'garden'
    ? screen.show({ state: gardenState, goal: null, title: 'Reality Garden', areas: areasOf(gardenState, Git), matches: false }, message)
    : screen.show({ state, goal: goalState, title: level.title, areas: areasOf(state, Git), matches: Boolean(goalState) && shape(state) === shape(goalState) }, message)
  // A one-line headline for what a command just did, shown on the big screen.
  function headline(prev, state) {
    const fresh = Object.keys(state.commits).filter(id => !(id in prev.commits))
    const index = id => 'C' + Object.keys(state.commits).indexOf(id)
    if (!prev.initialized && state.initialized) return 'Repository created: .git is ready'
    if (fresh.length) return `${state.commits[fresh[0]].parents.length > 1 ? 'Merge commit' : 'New commit'} ${index(fresh[0])} on ${state.head}`
    const newBranch = Object.keys(state.branches).find(name => !(name in prev.branches))
    if (newBranch) return `New branch ${newBranch}`
    if (prev.head !== state.head) return `HEAD moved to ${state.head}`
    if (prev.branches[state.head] !== state.branches[state.head]) return `${state.head} moved forward (fast-forward)`
    if (prev.remote.branches.main !== state.remote.branches.main) return 'origin/main updated'
    return null
  }
  let level = null, state = null, step = 0, finished = false, dialogue = null, greeted = false
  const done = new Set(progressDone)
  const speak = lines => { dialogue = { lines, index: 0, time: 0 }; emit('say', { who: 'Gitto', text: lines[0], more: lines.length > 1 }) }
  const failedOutput = text => /^(Try:|fatal|error|usage|Author identity unknown|Aborting|bash:|Nothing specified|CONFLICT|Automatic merge failed|! \[rejected\])/im.test(text) || /command not found|did not match any/.test(text)
  const stationSummary = () => {
    const git = new Git(state)
    const status = state.initialized ? git.status() : null
    identity.update({ name: state.config.name, email: state.config.email, branch: state.initialized ? state.head : null,
      commit: state.initialized ? git.headId() : null, staged: status?.staged.length ?? 0, changed: (status?.unstaged.length ?? 0) + (status?.untracked.length ?? 0) })
    core.frameMat.emissiveIntensity = state.initialized ? 3.5 : .4
    core.light.visible = state.initialized
  }
  function paletteNow() {
    if (level.type === 'lesson') return paletteFor([level.steps[Math.min(step, level.steps.length - 1)].try])
    return paletteFor(level.solution)
  }
  // The hotbar: the guide book first, then the level's blocks (lab) or building blocks (garden).
  const BOOK = { id: 'book', label: '📖 guide', kind: 'book' }
  const hotbar = () => location === 'garden' ? [BOOK, ...BLOCKS.map(block => ({ id: 'blk:' + block.id, label: block.label, kind: 'block-' + block.id }))] : [BOOK, ...bench.palette]
  function refreshPalette() {
    if (location === 'lab') bench.setPalette(paletteNow())
    selected = 1
    emit('items', { items: hotbar().map(({ id, label, kind }) => ({ id, label, kind })), selected })
  }
  function openBook() {
    if (document.pointerLockElement === canvas) document.exitPointerLock()
    emit('book', location === 'garden' ? gardenBook(gardenDone) : labBook(level, step, finished, WORLDS.indexOf(level.world)))
  }
  function sendObjective() {
    const index = LEVELS.indexOf(level)
    emit('objective', {
      world: `World ${WORLDS.indexOf(level.world) + 1} · ${level.world.title}`, title: level.title, kind: level.type, index, total: LEVELS.length,
      steps: level.type === 'lesson' ? level.steps.map((s, i) => ({ text: s.try, done: i < step, current: i === step })) : [{ text: level.story, done: finished, current: !finished }],
      detail: level.type === 'lesson' ? level.what : 'Make your tree match the GOAL on the big screen (G). Blocks or terminal (T), any route works.',
    })
  }
  function loadLevel(id) {
    level = LEVELS.find(item => item.id === id) || LEVELS[0]
    state = level.start(); step = 0; finished = false
    repo.render(state, null)
    goalState = level.type === 'challenge' ? targetOf(level) : null
    showScreen()
    dirtyShadows()
    stationSummary()
    refreshPalette()
    sendObjective()
    emit('level', { id: level.id })
    const intro = level.type === 'lesson'
      ? [level.what, level.under, `Build it with blocks, or press T and type it: ${level.steps[0].try}`]
      : [level.story, 'The big screen on the back wall shows your tree next to the goal. Press G to see it full size.']
    speak(greeted ? intro : ['Hey, welcome to GitCraft! I\'m Gitto. Everything here runs on a safe practice copy of Git.', ...intro])
    greeted = true
  }
  function completeLevel() {
    finished = true
    setTimeout(() => sound.play('level'), 300)
    const index = LEVELS.indexOf(level), next = LEVELS[index + 1]
    const first = !done.has(level.id)
    const wasLocked = !gardenOpen()
    done.add(level.id)
    if (wasLocked && gardenOpen()) setTimeout(() => emit('toast', { text: 'The lab door is open: step outside into the Reality Garden.' }), 2200)
    sendObjective()
    emit('level-done', { id: level.id, title: level.title, xp: level.type === 'lesson' ? 50 : 100, first, next: next?.id || null, nextTitle: next?.title || null })
  }
  // Every command, from the RUN lever or the terminal, goes through here.
  function execute(line) {
    line = String(line || '').trim()
    if (!line) return
    if (location === 'garden') return executeGarden(line)
    const prev = clone(state)
    const output = run(state, line)
    const text = typeof output === 'string' ? output : ''
    const failed = failedOutput(text)
    emit('command', { text: line, output: text, ok: !failed })
    repo.render(state, prev)
    stationSummary()
    showScreen(failed ? null : headline(prev, state))
    dirtyShadows(); setTimeout(dirtyShadows, 1300)
    flashStation(failed ? 0xff3b30 : 0x39e875)
    sound.play(failed ? 'error' : 'ok')
    if (finished) return
    if (level.type === 'lesson') {
      const current = level.steps[step]
      if (current && current.check(state, line)) {
        step++
        sound.play('step')
        sendObjective()
        if (step < level.steps.length) { speak([current.explain, 'Next: ' + level.steps[step].try]); refreshPalette() }
        else speak([current.explain])
      } else if (current) {
        const readOnly = /^git config( --global)? user\.(name|email)$/.test(line)
        speak([failed ? 'Git answered: ' + text.split('\n')[0] : readOnly ? `That asks Git for your ${line.split('.').pop()}, and it has none yet, so it printed nothing. To SET it, put a value block after it.`
          : `Git ran it${text ? ': ' + text.split('\n')[0] : ''}. This step wants: ${current.try}`])
      }
    } else if (failed) speak(['Git answered: ' + text.split('\n')[0]])
    if (levelDone(level, state, step)) completeLevel()
  }

  const bench = createWorkbench(scene, mat, colliders, {
    onToast: text => emit('toast', { text }),
    onConnect: () => { sound.play('connect'); emit('toast', { text: 'Circuit connected: the platform can now reach the station.' }) },
    onEdit: (index, value) => { if (document.pointerLockElement === canvas) document.exitPointerLock(); emit('edit', { index, value }) },
    onCommand: result => {
      if (result.ok) return execute(result.text)
      flashStation(0xff3b30)
      speak([result.reason === 'circuit' ? 'No power reached the station. ' + result.message : 'The platform won\'t send that yet. ' + result.message])
    },
  })
  const platformAt = bench.platformAt

  const interactables = [
    { id: 'gitto', label: 'Talk to Gitto', at: () => gitto.root.position, radius: 2.4, use() {
      speak(level.type === 'lesson' ? [level.what, level.under, step < level.steps.length ? 'Next: ' + level.steps[step].try : 'This level is done. Use the door or the Levels button to go on.']
        : [level.story, 'Compare your tree with the goal on the big screen (G). Stuck? The terminal (T) shows Git\'s answers.'])
    } },
    { id: 'lever', label: 'Pull the RUN lever', at: () => bench.leverAt, radius: 1.6, use() { sound.play('run'); bench.pull() } },
    { id: 'station', label: 'Read the station', at: () => stationPos, radius: 2.8, use() {
      const status = state.initialized ? run(clone(state), 'git status') : 'Not a repository yet. Run git init to create one.'
      speak(['The station shows what Git knows right now:', String(status).replace(/<\/?[gry]>/g, '').split('\n').slice(0, 4).join(' · ')])
    } },
    { id: 'core', label: 'Look at the repository core', at: () => daisAt, radius: 2.6, use() {
      speak([state.initialized ? 'The core is lit: this folder is a Git repository. Its hidden .git folder holds every commit you see on the big screen.' : 'The core is dark: this folder is not a repository yet. git init lights it up.'])
    } },
    { id: 'chest', label: 'Look at the staging area', at: () => repo.stageAt, radius: 2.2, use() {
      speak(['This pad is the staging area. git add puts a copy of a file here; git commit saves everything on the pad as one snapshot.'])
    } },
    { id: 'folder', label: 'Look at your folder', at: () => repo.folderAt, radius: 2.6, use() {
      speak(['These are the files in your project folder. Red means untracked, orange modified, blue staged, green saved in a commit.'])
    } },
    { id: 'desk', label: 'Use the terminal', at: () => new THREE.Vector3(-8.2, 0, -2.2), radius: 2.2, use() { emit('terminal') } },
    { id: 'door', get label() { return gardenOpen() ? 'Go outside: Reality Garden' : 'Door (opens after lesson 4)' }, at: () => new THREE.Vector3(0, 0, ROOM.maxZ - .4), radius: 2.2, use() {
      if (gardenOpen()) enterGarden()
      else speak(['This door leads outside, to the Reality Garden. It opens once you finish lesson 4, "Save a snapshot". Use ☰ Levels to jump around.'])
    } },
    { id: 'gate', where: 'garden', label: 'Go back into the lab', at: () => garden.gateAt, radius: 2, use() { enterLab() } },
  ]
  for (const item of interactables) item.where ??= 'lab'

  // ----- The Reality Garden: outside, the land is a repository -----------------------------------------------------
  const garden = createGarden(scene, mat)
  colliders.push(new THREE.Box3(new THREE.Vector3(-18, -1, 9), new THREE.Vector3(18, 0, 44)))
  const gardenState = gitQuest.freshRepo()
  gardenState.config = { name: 'You', email: 'you@college.edu' }
  gardenState.files = starterFiles()
  for (const line of ['git init', 'git add .', 'git commit -m "The garden as you found it"']) run(gardenState, line)
  garden.setFiles(gardenState.files, false)
  let location = 'lab'
  const gardenDone = new Set(JSON.parse(localStorage.getItem('gitcraft-garden') || '[]'))
  const commitIndex = LEVELS.findIndex(item => item.id === 'l-commit')
  const gardenOpen = () => done.has('l-commit') || LEVELS.indexOf(level) > commitIndex || done.size >= 4
  const sendGardenObjective = () => {
    const next = GARDEN_QUESTS.findIndex(q => !gardenDone.has(q.id))
    emit('objective', { world: 'Reality Garden', title: next < 0 ? 'Free build: change reality as you like' : GARDEN_QUESTS[next].title, kind: 'garden', index: Math.max(0, next), total: GARDEN_QUESTS.length,
      steps: GARDEN_QUESTS.map((q, i) => ({ text: q.title, done: gardenDone.has(q.id), current: i === next })), detail: 'Blocks are files. Git commands change the world. 📖 (B) explains each experiment.' })
  }
  const syncGardenColliders = () => { player.colliders = [...colliders, ...garden.colliders()] }
  function checkGarden(prev, line) {
    for (const quest of GARDEN_QUESTS) {
      if (gardenDone.has(quest.id) || !quest.check(gardenState, prev, line)) continue
      gardenDone.add(quest.id)
      localStorage.setItem('gitcraft-garden', JSON.stringify([...gardenDone]))
      sound.play('step')
      emit('toast', { text: '✓ Experiment done: ' + quest.title })
      sendGardenObjective()
    }
  }
  function gardenEdit(change) {
    const prev = clone(gardenState)
    change()
    garden.setFiles(gardenState.files)
    syncGardenColliders()
    showScreen()
    dirtyShadows()
    checkGarden(prev, '')
  }
  function executeGarden(line) {
    const prev = clone(gardenState)
    const output = run(gardenState, line)
    const text = typeof output === 'string' ? output : ''
    const failed = failedOutput(text)
    emit('command', { text: line, output: text, ok: !failed })
    const shifted = JSON.stringify(prev.files) !== JSON.stringify(gardenState.files)
    garden.setFiles(gardenState.files)
    syncGardenColliders()
    showScreen(failed ? null : shifted ? 'Reality shifted: ' + (headline(prev, gardenState) || 'the world changed') : headline(prev, gardenState))
    dirtyShadows(); setTimeout(dirtyShadows, 900)
    sound.play(failed ? 'error' : shifted ? 'level' : 'ok')
    if (shifted) emit('flash')
    if (failed) emit('toast', { text: 'Git: ' + text.replace(/<\/?[gry]>/g, '').split('\n')[0] })
    checkGarden(prev, line)
  }
  function moveTo(where) {
    location = where
    emit('fade')
    const outside = where === 'garden'
    screen.group.position.copy(outside ? garden.screenAt : new THREE.Vector3(-1, 4.55, -7.85))
    screen.group.rotation.y = outside ? Math.PI : 0
    sun.position.set(30, 22, outside ? 14 : -10); sun.target.position.set(0, 0, outside ? 24 : -1)
    // Outdoors is much brighter than the lamp-lit lab: expose for it.
    renderer.toneMappingExposure = outside ? .72 : 1.05
    sun.intensity = outside ? 3.2 : 4.2
    dialogue = null; emit('say', { text: null })
    refreshPalette()
    showScreen()
    dirtyShadows()
    emit('location', { where })
  }
  function enterGarden() {
    player.position.copy(garden.spawn); player.velocity.set(0, 0, 0); player.facing = 0; yaw = Math.PI; pitch = -.2
    syncGardenColliders()
    moveTo('garden')
    sendGardenObjective()
    emit('toast', { text: 'The Reality Garden: every block here is a file. Press B for the guide.' })
  }
  function enterLab() {
    player.position.set(0, 0, 6.4); player.velocity.set(0, 0, 0); player.facing = Math.PI; yaw = 0; pitch = -.18
    player.colliders = colliders
    garden.hideHighlight()
    moveTo('lab')
    sendObjective()
  }

  // ----- Input -----------------------------------------------------------------------------------------------------
  const input = { forward: false, back: false, left: false, right: false, run: false, jump: false, locked: false }
  let yaw = 0, pitch = -.18, firstPerson = false, nearest = null, selected = 0, aimed = null
  const select = (index, open = false) => { const n = hotbar().length || 1; selected = (index + n) % n; emit('hotbar', { slot: selected }); if (open && hotbar()[selected]?.id === 'book') openBook() }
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
  const onKeyDown = event => {
    if (!playing()) return
    if (keys[event.code]) { input[keys[event.code]] = true; event.preventDefault() }
    if (event.code === 'Space') { if (!event.repeat) input.jump = true; event.preventDefault() }
    if (event.code === 'KeyE' && !event.repeat) {
      if (!advanceDialogue()) {
        if (bench.use()) { player.interact(); if (bench.target?.kind === 'lever') sound.play('run') }
        else if (nearest) { player.interact(); nearest.use() }
      }
    }
    if (event.code === 'KeyV' && !event.repeat) { firstPerson = !firstPerson; emit('camera', { firstPerson }) }
    if (event.code === 'KeyB' && !event.repeat) openBook()
    if (event.code === 'KeyG' && !event.repeat) { if (document.pointerLockElement === canvas) document.exitPointerLock(); emit('screen') }
    const slotKeys = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0', 'Minus', 'Equal']
    if (slotKeys.includes(event.code)) select(slotKeys.indexOf(event.code), true)
    if (event.code === 'KeyT' && !event.repeat) { event.preventDefault(); if (document.pointerLockElement === canvas) document.exitPointerLock(); emit('terminal') }
    if (event.code === 'Tab') event.preventDefault()
  }
  const onKeyUp = event => { if (keys[event.code]) input[keys[event.code]] = false }
  const clearKeys = () => { for (const k of Object.values(keys)) input[k] = false }
  const onMouseMove = event => {
    if (document.pointerLockElement === canvas || dragging) {
      yaw -= event.movementX * .0024
      pitch = Math.max(-1.1, Math.min(.55, pitch - event.movementY * .0022))
    }
  }
  let dragging = false
  const onPointerDown = event => {
    canvas.focus({ preventScroll: true })
    // With the mouse captured, left-click places the selected block and right-click removes.
    if (document.pointerLockElement === canvas) {
      const item = hotbar()[selected]
      if (event.button === 0 && item?.id === 'book') { openBook(); return }
      if (location === 'garden') {
        const target = garden.aimed
        if (event.button === 0 && target?.place && item?.id.startsWith('blk:')) { const [x, y, z] = target.place; const box = new THREE.Box3(new THREE.Vector3(x, y, z), new THREE.Vector3(x + 1, y + 1, z + 1))
          if (player.overlaps(box)) return
          gardenEdit(() => { gardenState.files[fileOf(x, y, z)] = item.id.slice(4) }); player.interact(); sound.play('place') }
        if (event.button === 2 && target?.block) { const [x, y, z] = target.block; gardenEdit(() => { delete gardenState.files[fileOf(x, y, z)] }); player.interact(); sound.play('remove') }
        return
      }
      if (event.button === 0 && bench.place(item?.id)) { player.interact(); sound.play('place'); dirtyShadows() }
      if (event.button === 2 && bench.remove()) { player.interact(); sound.play('remove'); dirtyShadows() }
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

  // ----- Rendering pipeline and presets ----------------------------------------------------------------------------
  let composer = null, bloom = null, presetName = null
  function size() {
    const width = Math.max(1, container.clientWidth), height = Math.max(1, container.clientHeight)
    return { width, height }
  }
  let resolution = 1
  function applyPreset(name) {
    const p = PRESETS[name] || PRESETS.medium
    resolution = 1
    presetName = name in PRESETS ? name : 'medium'
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, p.pixelRatio) * resolution)
    sun.shadow.mapSize.set(p.shadow, p.shadow)
    sun.shadow.map?.dispose(); sun.shadow.map = null
    lampLights.forEach((light, i) => { light.visible = i < p.lamps })
    composer?.dispose()
    const { width, height } = size()
    const target = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, samples: p.msaa })
    composer = new EffectComposer(renderer, target)
    composer.addPass(new RenderPass(scene, camera))
    if (p.ao) {
      const ao = new GTAOPass(scene, camera, width, height)
      ao.updateGtaoMaterial({ radius: .5, distanceExponent: 1.5, thickness: 1, scale: 1 })
      ao.blendIntensity = .85
      composer.addPass(ao)
    }
    bloom = new UnrealBloomPass(new THREE.Vector2(width * p.bloom, height * p.bloom), .5, .45, .82)
    composer.addPass(bloom)
    composer.addPass(new OutputPass())
    resize()
    emit('preset', { name: presetName })
  }
  function resize() {
    const { width, height } = size()
    renderer.setSize(width, height, false)
    composer?.setSize(width, height)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
  }
  const observer = new ResizeObserver(resize)
  observer.observe(container)

  // Camera: over the right shoulder, pulled in when a wall is in the way.
  const ray = new THREE.Ray(), hit = new THREE.Vector3()
  let cameraDistance = 4.2
  function updateCamera(dt) {
    const head = player.position.clone().add(new THREE.Vector3(0, 1.6, 0))
    const look = new THREE.Vector3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch))
    player.model.head.visible = !firstPerson
    if (firstPerson) {
      camera.position.copy(head).add(look.clone().multiplyScalar(.15))
      camera.lookAt(head.clone().add(look))
      return
    }
    const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw))
    const pivot = head.clone().add(right.multiplyScalar(.75)).add(new THREE.Vector3(0, .15, 0))
    const back = look.clone().negate()
    let allowed = 4.6
    ray.set(pivot, back)
    for (const box of player.colliders) {
      if (box.containsPoint(pivot)) continue
      if (ray.intersectBox(box, hit)) allowed = Math.min(allowed, hit.distanceTo(pivot) - .3)
    }
    allowed = Math.max(.6, allowed)
    cameraDistance = allowed < cameraDistance ? allowed : cameraDistance + (allowed - cameraDistance) * Math.min(1, dt * 3)
    camera.position.copy(pivot).add(back.multiplyScalar(cameraDistance))
    camera.lookAt(pivot.clone().add(look))
  }

  // ----- Loop ------------------------------------------------------------------------------------------------------
  const timer = new THREE.Timer()
  timer.connect?.(document)
  const frameTimes = []
  let elapsed = 0, autoChecked = false, fps = 0, lastPrompt = undefined, resolutionClock = 0
  function frame() {
    timer.update()
    const dt = Math.min(timer.getDelta(), .05)
    elapsed += dt
    input.locked = false
    if (dialogue) {
      dialogue.time += dt
      if (dialogue.time > 3.2 + dialogue.lines[dialogue.index].length * .045) advanceDialogue()
    }
    player.update(dt, input, yaw)
    updateCamera(dt)
    // Gitto hovers and turns to face the player when near.
    const t = elapsed
    gitto.body.position.y = .35 + Math.sin(t * 2.2) * .07
    const toPlayer = player.position.clone().sub(gitto.root.position)
    if (toPlayer.length() < 6) {
      const target = Math.atan2(toPlayer.x, toPlayer.z)
      let delta = Math.atan2(Math.sin(target - gitto.root.rotation.y), Math.cos(target - gitto.root.rotation.y))
      gitto.root.rotation.y += delta * Math.min(1, dt * 3)
    }
    gitto.eyes.forEach(eye => { eye.scale.y = (t % 4) > 3.85 ? .15 : 1 })
    core.group.rotation.y += dt * .45
    core.group.position.y = 1.6 + Math.sin(t * 1.4) * .08
    core.light.intensity = 6 + Math.sin(t * 2.4) * 1.2
    circuits.update(dt)
    bench.update(dt)
    aimed = location === 'lab' ? bench.aim(camera, player.position) : (garden.aim(camera, player.position) ? 'Click to build · Right-click to break' : null)
    garden.update(dt)
    flash = Math.max(0, flash - dt * .8)
    stationLight.intensity = flash * 18
    repo.update(dt)
    screen.update(dt)
    playerBlob.position.set(player.position.x, player.position.y + .03, player.position.z)
    gittoBlob.position.set(gitto.root.position.x, .03, gitto.root.position.z)
    // The marker floats over the platform while there is work to do.
    marker.visible = !finished && location === 'lab'
    marker.position.set(platformAt.x, 3.45 + Math.sin(t * 3) * .12, platformAt.z)
    marker.rotation.y += dt * 2
    // Nearest interactable.
    let best = null, bestDistance = Infinity
    for (const item of interactables) {
      if (item.where !== location) continue
      const at = item.at(), d = Math.hypot(at.x - player.position.x, at.z - player.position.z)
      if (d < item.radius && d < bestDistance) { best = item; bestDistance = d }
    }
    nearest = best
    const prompt = dialogue ? 'Continue' : aimed || (best ? best.label : null)
    if (prompt !== lastPrompt) { lastPrompt = prompt; emit('prompt', { text: prompt }) }
    renderer.info.reset()
    composer.render(dt)
    // Frame timing: drop one preset if the first seconds run slowly.
    frameTimes.push(dt)
    if (frameTimes.length > 120) frameTimes.shift()
    fps = frameTimes.length / frameTimes.reduce((a, b) => a + b, 0)
    if (!autoChecked && !wanted && elapsed > 5 && frameTimes.length >= 90) {
      autoChecked = true
      if (fps < 38 && presetName !== 'low') applyPreset(presetName === 'high' ? 'medium' : 'low')
    }
    resolutionClock += dt
    if (resolutionClock > 1.5 && frameTimes.length >= 60) {
      resolutionClock = 0
      const base = Math.min(window.devicePixelRatio || 1, PRESETS[presetName].pixelRatio)
      const next = fps < 48 ? Math.max(.55, resolution - .1) : fps > 58 && resolution < 1 ? Math.min(1, resolution + .05) : resolution
      if (next !== resolution) { resolution = next; renderer.setPixelRatio(base * resolution); composer.setPixelRatio?.(base * resolution); resize() }
    }
  }

  applyPreset(wanted || guessPreset(renderer))
  emit('levels', { levels: LEVELS.map(item => ({ id: item.id, title: item.title, type: item.type, world: item.world.title })) })
  loadLevel(startLevel && LEVELS.some(item => item.id === startLevel) ? startLevel : (LEVELS.find(item => !done.has(item.id)) || LEVELS[0]).id)
  emit('progress', { value: 1, label: 'Ready' })
  renderer.setAnimationLoop(frame)
  emit('ready', { preset: presetName })

  return {
    setPreset: name => applyPreset(name),
    setValue: (index, value) => bench.setValue(index, value),
    openBook: () => openBook(),
    enterGarden: () => enterGarden(),
    enterLab: () => enterLab(),
    get location() { return location },
    select: index => select(index),
    run: line => execute(line),
    get screenCanvas() { return screen.canvas },
    get muted() { return sound.muted },
    set muted(value) { sound.muted = value },
    loadLevel: id => loadLevel(id),
    get level() { return level.id },
    get preset() { return presetName },
    stats: () => ({ fps: Math.round(fps), calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, preset: presetName,
      textures: renderer.info.memory.textures, geometries: renderer.info.memory.geometries, player: player.position.toArray().map(v => +v.toFixed(2)) }),
    // Test hooks: drive the player without a keyboard.
    debug: { input, player, bench, garden, gardenState, get location() { return location },
      build: (x, y, z, type) => gardenEdit(() => { gardenState.files[fileOf(x, y, z)] = type }), breakAt: (x, y, z) => gardenEdit(() => { delete gardenState.files[fileOf(x, y, z)] }), get state() { return state }, get step() { return step }, select, camera, get yaw() { return yaw }, set yaw(v) { yaw = v }, get pitch() { return pitch }, set pitch(v) { pitch = v }, interact: () => nearest?.use(), get nearest() { return nearest?.id } },
    destroy() {
      renderer.setAnimationLoop(null)
      timer.dispose?.()
      observer.disconnect()
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', clearKeys)
      document.removeEventListener('mousemove', onMouseMove)
      document.removeEventListener('pointerlockchange', onLockChange)
      canvas.removeEventListener('pointerdown', onPointerDown)
      canvas.removeEventListener('wheel', onWheel)
      canvas.removeEventListener('contextmenu', onContextMenu)
      window.removeEventListener('pointerup', onPointerUp)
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
      skyTexture.dispose(); envMap.dispose()
      composer?.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      canvas.remove()
    },
  }
}
