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
import { ITEMS } from './circuit.js'
import { gitQuest } from '../git-lab-client.js'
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

export async function createGitCraft(container, { onEvent = () => {}, assets = '/gitcraft/assets/', preset: wanted } = {}) {
  const emit = (type, data = {}) => onEvent({ type, ...data })
  emit('progress', { value: .05, label: 'Starting the renderer' })

  // Renderer: ACES tone mapping, sRGB output, soft shadows.
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' })
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.shadowMap.enabled = true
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
  // GitCraft sign on the back wall, on a dark metal backing.
  const signMesh = new THREE.Mesh(new THREE.PlaneGeometry(6, 2.25), new THREE.MeshStandardMaterial({ map: sign.gitcraft, emissive: 0xffffff, emissiveMap: sign.gitcraft, emissiveIntensity: .9, roughness: .5 }))
  signMesh.position.set(0, 4.4, ROOM.minZ + .17)
  const backing = new THREE.Mesh(new THREE.BoxGeometry(6.3, 2.5, .12), mat.metal)
  backing.position.set(0, 4.4, ROOM.minZ + .08)
  scene.add(backing, signMesh)
  for (const x of [-2.4, 2.4]) {
    const chain = new THREE.Mesh(new THREE.BoxGeometry(.05, 1.2, .05), mat.metal)
    chain.position.set(x, 6.25, ROOM.minZ + .05); scene.add(chain)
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
  place(chest || fallback.box(mat.wood, 1, .8, .8), 8.7, 0, -.5, -Math.PI / 2)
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
  core.group.position.set(daisAt.x, 2.0, daisAt.z)
  scene.add(core.group)
  // Circuits from the dais ports to the machines.
  const circuits = createCircuits([
    [[-1.85, -2.6], [-5.5, -2.6], [-5.5, -2.2], [-7.6, -2.2]],
    [[0, -.75], [0, 1.4], [8.05, 1.4], [8.05, -.5]],
  ], mat)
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
  gitto.root.position.set(1.4, 0, 1.6)
  gitto.root.rotation.y = -.5
  scene.add(gitto.root)

  // Objective marker: a small glowing diamond that floats over the current target.
  const marker = new THREE.Mesh(new THREE.OctahedronGeometry(.18), new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffaa33, emissiveIntensity: 5 }))
  scene.add(marker)

  // The player.
  const player = new Player(colliders)
  scene.add(player.model.root)

  // ----- Command platform, circuits and the Git engine ------------------------------------------------------------
  // The station runs commands on the same simulated Git as Git Quest: one engine, one source of truth.
  const gitState = gitQuest.freshRepo()
  const stationLight = new THREE.PointLight(0x39e875, 0, 6, 2)
  stationLight.position.set(stationPos.x, 2.2, stationPos.z + 1.2)
  scene.add(stationLight)
  let flash = 0
  const platformAt = new THREE.Vector3(5, 0, -1.25)
  const bench = createWorkbench(scene, mat, colliders, {
    onToast: text => emit('toast', { text }),
    onEdit: (index, value) => { if (document.pointerLockElement === canvas) document.exitPointerLock(); emit('edit', { index, value }) },
    onCommand: result => {
      if (!result.ok) {
        flashStation(0xff3b30)
        speak([result.reason === 'circuit' ? 'No power reached the station. ' + result.message : 'The platform refused to send it. ' + result.message])
        return
      }
      const output = gitQuest.run(gitState, result.text)
      const text = typeof output === 'string' ? output : ''
      const failed = /^(Try:|fatal|error|usage)/i.test(text) || /command not found/.test(text)
      emit('command', { text: result.text, output: text, ok: !failed })
      if (failed) { flashStation(0xff3b30); speak(['Git ran it but answered: ' + text.split('\n')[0]]); return }
      flashStation(0x39e875)
      identity.update(gitState.config)
      const { name, email } = gitState.config
      if (name && email && stage < 4) {
        setObjective(4)
        speak([`Git now knows you as ${name} <${email}>.`, 'Every commit you make will carry that name and email. The circuit was only a picture: in a real terminal you type the line and press Enter.', 'The next lab opens with git init. Nice work!'])
      } else if (name && stage < 3) {
        setObjective(3)
        speak([`It worked! Git stored user.name = "${name}".`, 'The lever sent your command down the wires to Git, like pressing Enter. Now do the same for your email: swap user.name for user.email.'])
      } else if (text) speak(['Git printed: ' + text.split('\n')[0]])
    },
  })
  function flashStation(color) { stationLight.color.setHex(color); flash = 1 }

  // ----- Story: Level 1, Developer Identity ------------------------------------------------------------------------
  let stage = 0, dialogue = null
  const objectives = [
    { title: 'Talk to Gitto', detail: 'Walk up to the robot and press E.', at: () => gitto.root.position, height: 2.1 },
    { title: 'Inspect the Identity Station', detail: 'It is on the right, by the back wall. Press E next to it.', at: () => stationPos, height: 3.3 },
    { title: 'Set your name with blocks', detail: 'Pick blocks with 1–6 and left-click the platform sockets to build: git config --global user.name "value". Place a wire (7) in the circuit gap, then aim at the lever and press E.', at: () => platformAt, height: 3.2 },
    { title: 'Now set your email', detail: 'Right-click user.name to remove it, put user.email in its place and type your email into the value block. Pull the lever again.', at: () => platformAt, height: 3.2 },
    { title: 'Identity set!', detail: 'Git will stamp this name and email on every commit you make. Next lab: git init.', at: () => null },
  ]
  const setObjective = index => { stage = index; const o = objectives[index]; emit('objective', { title: o.title, detail: o.detail }) }
  const speak = lines => { dialogue = { lines, index: 0 }; emit('say', { who: 'Gitto', text: lines[0], more: lines.length > 1 }) }
  const interactables = [
    { id: 'gitto', label: 'Talk to Gitto', at: () => gitto.root.position, radius: 2.4, use() {
      if (stage === 0) {
        speak(['Hey, welcome to GitCraft! I\'m Gitto. This is the Identity Lab.',
          'Before Git can save any of your work, it needs to know who you are: a name and an email.',
          'Every commit you ever make is stamped with them. Head to the Identity Station on the right and take a look.'])
        setObjective(1)
      } else speak(['The Identity Station is by the back wall, on the right. Its screen shows what Git knows about you.'])
    } },
    { id: 'station', label: 'Inspect the Identity Station', at: () => stationPos, radius: 2.8, use() {
      speak(['The screen says user.name and user.email are not set yet.',
        'In Git you set them with git config --global user.name and git config --global user.email.',
        'They label your commits. They are not your GitHub password, and they don\'t prove who you are.',
        'Build the command with blocks on the platform in front of you. The circuit carries it here when you pull the lever.'])
      if (stage === 1) { setObjective(2); emit('hint', { text: 'user.name and user.email are just labels on your commits. GitHub matches the email to your account to show your avatar.' }) }
    } },
    { id: 'core', label: 'Look at the repository core', at: () => daisAt, radius: 2.6, use() {
      speak(['This core powers up when you run git init. It holds the hidden .git folder: the history of your project.'])
    } },
    { id: 'chest', label: 'Open the chest', at: () => new THREE.Vector3(8.7, 0, -.5), radius: 2, use() {
      speak(['Locked. In a later lab, this chest becomes the staging area: the place you choose what goes into the next commit.'])
    } },
    { id: 'desk', label: 'Use the terminal', at: () => new THREE.Vector3(-8.2, 0, -2.2), radius: 2.2, use() {
      speak(['This terminal will run real commands soon. Everything you type here happens in a safe practice repository.'])
    } },
    { id: 'door', label: 'Open the door', at: () => new THREE.Vector3(0, 0, ROOM.maxZ - .4), radius: 2.2, use() {
      speak([stage >= 4 ? 'The Repository Foundation is being built. It opens in the next update.' : 'This door leads to the Repository Foundation. It opens once your identity is set.'])
    } },
  ]

  // ----- Input -----------------------------------------------------------------------------------------------------
  const input = { forward: false, back: false, left: false, right: false, run: false, jump: false, locked: false }
  let yaw = 0, pitch = -.18, firstPerson = false, nearest = null, selected = 0, aimed = null
  const select = index => { selected = (index + ITEMS.length) % ITEMS.length; emit('hotbar', { slot: selected }) }
  const keys = { KeyW: 'forward', ArrowUp: 'forward', KeyS: 'back', ArrowDown: 'back', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', ShiftLeft: 'run', ShiftRight: 'run' }
  const playing = () => document.pointerLockElement === canvas || document.activeElement === canvas
  const advanceDialogue = () => {
    if (!dialogue) return false
    dialogue.index++
    if (dialogue.index >= dialogue.lines.length) { dialogue = null; emit('say', { text: null }); return true }
    emit('say', { who: 'Gitto', text: dialogue.lines[dialogue.index], more: dialogue.index < dialogue.lines.length - 1 })
    return true
  }
  const onKeyDown = event => {
    if (!playing()) return
    if (keys[event.code]) { input[keys[event.code]] = true; event.preventDefault() }
    if (event.code === 'Space') { if (!event.repeat) input.jump = true; event.preventDefault() }
    if (event.code === 'KeyE' && !event.repeat) {
      if (!advanceDialogue()) {
        if (bench.use()) player.interact()
        else if (nearest) { player.interact(); nearest.use() }
      }
    }
    if (event.code === 'KeyV' && !event.repeat) { firstPerson = !firstPerson; emit('camera', { firstPerson }) }
    if (/^Digit[1-9]$/.test(event.code)) select(Number(event.code.slice(5)) - 1)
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
    if (dialogue) { advanceDialogue(); return }
    // With the mouse captured, left-click places the selected block and right-click removes.
    if (document.pointerLockElement === canvas) {
      if (event.button === 0 && bench.place(ITEMS[selected].id)) player.interact()
      if (event.button === 2 && bench.remove()) player.interact()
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
  function applyPreset(name) {
    const p = PRESETS[name] || PRESETS.medium
    presetName = name in PRESETS ? name : 'medium'
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, p.pixelRatio))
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
    for (const box of colliders) {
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
  let elapsed = 0, autoChecked = false, fps = 0, lastPrompt = undefined
  function frame() {
    timer.update()
    const dt = Math.min(timer.getDelta(), .05)
    elapsed += dt
    input.locked = !!dialogue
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
    core.group.position.y = 2.0 + Math.sin(t * 1.4) * .08
    core.light.intensity = 6 + Math.sin(t * 2.4) * 1.2
    circuits.update(dt)
    bench.update(dt)
    aimed = bench.aim(camera, player.position)
    flash = Math.max(0, flash - dt * .8)
    stationLight.intensity = flash * 18
    // Objective marker.
    const target = objectives[stage].at()
    marker.visible = !!target
    if (target) {
      marker.position.set(target.x, objectives[stage].height + Math.sin(t * 3) * .12, target.z)
      marker.rotation.y += dt * 2
    }
    // Nearest interactable.
    let best = null, bestDistance = Infinity
    for (const item of interactables) {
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
  }

  applyPreset(wanted || guessPreset(renderer))
  setObjective(0)
  emit('progress', { value: 1, label: 'Ready' })
  renderer.setAnimationLoop(frame)
  emit('items', { items: ITEMS.map(({ id, label, kind }) => ({ id, label, kind })), selected })
  emit('ready', { preset: presetName })

  return {
    setPreset: name => applyPreset(name),
    setValue: (index, value) => bench.setValue(index, value),
    select: index => select(index),
    get preset() { return presetName },
    stats: () => ({ fps: Math.round(fps), calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, preset: presetName,
      textures: renderer.info.memory.textures, geometries: renderer.info.memory.geometries, player: player.position.toArray().map(v => +v.toFixed(2)) }),
    // Test hooks: drive the player without a keyboard.
    debug: { input, player, bench, gitState, select, camera, get yaw() { return yaw }, set yaw(v) { yaw = v }, get pitch() { return pitch }, set pitch(v) { pitch = v }, interact: () => nearest?.use(), get nearest() { return nearest?.id } },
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
