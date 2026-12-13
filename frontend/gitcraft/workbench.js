// The workbench: six sockets for command blocks, a hologram that reads the command back, and a RUN lever.
// It is wired to the Git station, so pulling RUN sends a pulse along the cable and the station runs the
// command. "Ghost blocks" show, faintly, which block goes in which socket (easy mode).
import * as THREE from 'three'
import { readCommand } from './circuit.js'
import { panel } from './textures.js'

export const STYLE = {
  git: ['#4a2a10', '#ff8a1a', '#ffd9a8'], sub: ['#3a2412', '#c46a1c', '#ffe6c8'], flag: ['#2c1838', '#a46ad8', '#ecd8ff'],
  key: ['#0f2836', '#0094c2', '#bdf3ff'], value: ['#123020', '#2fa864', '#c8f7da'], file: ['#10263a', '#4f8fd8', '#d6e8ff'],
  word: ['#2a2f3b', '#9aa3b2', '#f0f3f8'], wire: ['#3a1210', '#ff3b30', '#ffc3bd'],
}
const labelCache = new Map()
export function labelTexture(kind, text) {
  const id = kind + '|' + text
  if (labelCache.has(id)) return labelCache.get(id)
  const [bg, border, ink] = STYLE[kind] || STYLE.word
  const texture = panel(256, 256, (ctx, w, h) => {
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#ffffff22'; ctx.fillRect(0, 0, w, 12); ctx.fillRect(0, 0, 12, h)
    ctx.fillStyle = '#00000044'; ctx.fillRect(0, h - 12, w, 12); ctx.fillRect(w - 12, 0, 12, h)
    ctx.strokeStyle = border; ctx.lineWidth = 14; ctx.strokeRect(22, 22, w - 44, h - 44)
    ctx.fillStyle = ink; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    let size = 64
    ctx.font = `700 ${size}px ui-monospace, Consolas, monospace`
    while (ctx.measureText(text).width > w - 70 && size > 20) { size -= 4; ctx.font = `700 ${size}px ui-monospace, Consolas, monospace` }
    ctx.fillText(text, w / 2, h / 2 + 4)
  })
  texture.magFilter = THREE.LinearFilter
  labelCache.set(id, texture)
  return texture
}
// Block meshes share cached materials and shapes. Nothing is disposed while the game runs: deleting the last
// user of a shader makes the browser recompile it, which froze the game for a moment on every block placed.
const materialCache = new Map(), geometryCache = new Map()
export function labelledBox(kind, text, size = .8, glow = .32, ghost = false) {
  const key = kind + '|' + text + '|' + glow + '|' + ghost
  if (!materialCache.has(key)) {
    const map = labelTexture(kind, text)
    const material = new THREE.MeshStandardMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: glow, roughness: .55 })
    if (ghost) { material.transparent = true; material.opacity = .28; material.depthWrite = false }
    materialCache.set(key, material)
  }
  if (!geometryCache.has(size)) geometryCache.set(size, new THREE.BoxGeometry(size, size, size))
  const mesh = new THREE.Mesh(geometryCache.get(size), materialCache.get(key))
  mesh.castShadow = !ghost
  return mesh
}
const blockText = slot => slot.id === 'value' ? `"${slot.value || ' '}"` : slot.label
const sameBlock = (slot, expected) => slot && expected && slot.id === expected.id

export function createWorkbench(scene, mat, grid, { at = { x: -.5, z: .6 }, stationInput, onCommand, onEdit, onToast }) {
  const SLOTS = 6, H = .45
  const slotX = index => at.x - (SLOTS - 1) / 2 + index
  const group = new THREE.Group()
  scene.add(group)
  // The bench itself.
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(SLOTS + 1.4, H, 1), mat.metal)
  plinth.position.set(at.x + .5, H / 2, at.z); plinth.castShadow = plinth.receiveShadow = true
  group.add(plinth)
  grid.add(new THREE.Box3().setFromObject(plinth))
  const trim = new THREE.Mesh(new THREE.BoxGeometry(SLOTS + 1.44, .06, 1.04), mat.glowOrange)
  trim.position.set(at.x + .5, H - .03, at.z); group.add(trim)
  const socketTexture = panel(128, 128, (ctx, w, h) => { ctx.clearRect(0, 0, w, h); ctx.strokeStyle = '#ffaa33'; ctx.lineWidth = 8; ctx.strokeRect(10, 10, w - 20, h - 20) })
  const sockets = new THREE.InstancedMesh(new THREE.PlaneGeometry(.88, .88).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: socketTexture, transparent: true, opacity: .8, depthWrite: false, toneMapped: false }), SLOTS)
  const m4 = new THREE.Matrix4()
  for (let s = 0; s < SLOTS; s++) { m4.makeTranslation(slotX(s), H + .005, at.z); sockets.setMatrixAt(s, m4) }
  group.add(sockets)

  // RUN lever, fixed to the bench.
  const leverAt = new THREE.Vector3(at.x + 3.45, H, at.z)
  const lever = new THREE.Group(); lever.position.copy(leverAt)
  const base = new THREE.Mesh(new THREE.BoxGeometry(.55, .2, .55), mat.metal); base.position.y = .1; base.castShadow = true
  const pivot = new THREE.Group(); pivot.position.y = .2; pivot.rotation.x = .6
  const handle = new THREE.Mesh(new THREE.BoxGeometry(.09, .62, .09), mat.woodDark); handle.position.y = .31; handle.castShadow = true
  const knobOff = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xff3b30, emissiveIntensity: 2.5 })
  const knobOn = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0x39e875, emissiveIntensity: 4 })
  const knob = new THREE.Mesh(new THREE.BoxGeometry(.17, .17, .17), knobOff); knob.position.y = .64
  pivot.add(handle, knob)
  const runSign = new THREE.Mesh(new THREE.PlaneGeometry(.52, .2), new THREE.MeshBasicMaterial({ map: panel(256, 96, (ctx, w, h) => {
    ctx.fillStyle = '#1a0f05'; ctx.fillRect(0, 0, w, h); ctx.fillStyle = '#ffaa33'; ctx.font = '800 62px Manrope, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('RUN', w / 2, h / 2 + 3)
  }), toneMapped: false }))
  runSign.position.set(0, .1, .28)
  lever.add(base, pivot, runSign)
  lever.traverse(o => { o.userData = { kind: 'lever' } })
  group.add(lever)

  // Hologram: low over the bench, so it never covers the big screen behind it.
  const holoCanvas = document.createElement('canvas'); holoCanvas.width = 1024; holoCanvas.height = 192
  const holoTexture = new THREE.CanvasTexture(holoCanvas); holoTexture.colorSpace = THREE.SRGBColorSpace
  const holo = new THREE.Mesh(new THREE.PlaneGeometry(3.7, .69), new THREE.MeshBasicMaterial({ map: holoTexture, transparent: true, depthWrite: false, toneMapped: false }))
  holo.position.set(at.x, 2.05, at.z - .35)
  group.add(holo)

  let slots = Array(SLOTS).fill(null), palette = [], expected = null, showGhosts = true
  const blockMeshes = Array(SLOTS).fill(null), ghostMeshes = Array(SLOTS).fill(null)
  const disposeMesh = mesh => { if (mesh) group.remove(mesh) }

  function redrawSlot(index) {
    disposeMesh(blockMeshes[index]); blockMeshes[index] = null
    const slot = slots[index]
    if (slot) {
      const mesh = labelledBox(slot.kind, blockText(slot))
      mesh.position.set(slotX(index), H + .4, at.z)
      mesh.userData = { kind: 'socket', index }
      group.add(mesh); blockMeshes[index] = mesh
    }
  }
  // Ghosts: faint copies of the expected blocks in empty or wrong sockets. The next one pulses.
  function redrawGhosts() {
    for (let i = 0; i < SLOTS; i++) { disposeMesh(ghostMeshes[i]); ghostMeshes[i] = null }
    if (!expected || !showGhosts) return
    expected.slice(0, SLOTS).forEach((item, i) => {
      if (sameBlock(slots[i], item)) return
      const mesh = labelledBox(item.kind, item.id === 'value' ? `"${item.value || ' '}"` : item.label, .74, .5, true)
      mesh.position.set(slotX(i), H + .4, at.z)
      mesh.userData = { kind: 'socket', index: i, ghost: true }
      group.add(mesh); ghostMeshes[i] = mesh
    })
  }
  function nextIndex() { return expected ? expected.findIndex((item, i) => !sameBlock(slots[i], item)) : -1 }
  function refresh() { drawHologram(readCommand(slots)); redrawGhosts() }

  function drawHologram(command) {
    const ctx = holoCanvas.getContext('2d'), w = holoCanvas.width, h = holoCanvas.height
    ctx.clearRect(0, 0, w, h)
    ctx.fillStyle = 'rgba(0, 30, 50, .6)'; ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = command.ok ? '#00c8ff' : '#ffaa33'; ctx.lineWidth = 6; ctx.strokeRect(3, 3, w - 6, h - 6)
    ctx.textBaseline = 'middle'
    let size = 46
    ctx.font = `700 ${size}px ui-monospace, Consolas, monospace`
    const text = command.text || (expected?.length ? 'build: ' + expected.map(item => item.id === 'value' ? `"${item.value}"` : item.label).join(' ') : 'place blocks below…')
    while (ctx.measureText(text).width > w - 100 && size > 20) { size -= 2; ctx.font = `700 ${size}px ui-monospace, Consolas, monospace` }
    ctx.fillStyle = '#7fe3ff'; ctx.fillText('$', 28, 64)
    ctx.fillStyle = command.text ? '#ffffff' : '#ffffff70'; ctx.fillText(text, 72, 64)
    ctx.font = '600 30px Inter, system-ui, sans-serif'
    const status = command.ok ? ['#39e875', '✓ Ready. Pull the RUN lever (E) to send it to Git.'] : ['#ffcf8a', command.text ? command.error : 'The faint blocks show what goes where. Pick a block (1–9) and click a socket.']
    ctx.fillStyle = status[0]; ctx.fillText(status[1], 28, 146)
    holoTexture.needsUpdate = true
  }

  // ----- Aiming -----
  const raycaster = new THREE.Raycaster(); raycaster.far = 9
  const highlight = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: 0xffffff, toneMapped: false }))
  highlight.visible = false; scene.add(highlight)
  let target = null, pinned = null
  function aim(camera, playerPosition) {
    if (pinned) { target = pinned; highlight.visible = false; return describe(target) }
    raycaster.setFromCamera({ x: 0, y: 0 }, camera)
    const hits = raycaster.intersectObjects([sockets, lever, ...blockMeshes.filter(Boolean), ...ghostMeshes.filter(Boolean)], true)
    target = null
    for (const hit of hits) {
      if (hit.point.distanceTo(playerPosition) > 4.8) break
      if (hit.object === sockets) target = { kind: 'socket', index: hit.instanceId }
      else if (hit.object.userData.kind) target = { kind: hit.object.userData.kind, index: hit.object.userData.index }
      if (target) break
    }
    if (!target) { highlight.visible = false; return null }
    highlight.visible = true
    if (target.kind === 'socket') { highlight.position.set(slotX(target.index), H + .42, at.z); highlight.scale.set(.86, .86, .86) }
    else { highlight.position.set(leverAt.x, leverAt.y + .4, leverAt.z); highlight.scale.set(.6, .85, .6) }
    return describe(target)
  }
  function describe(t) {
    if (!t) return null
    if (t.kind === 'lever') return 'Pull the RUN lever'
    if (t.kind === 'socket' && slots[t.index]?.id === 'value') return 'Edit the value'
    return null
  }

  // ----- Edits -----
  function place(itemId) {
    if (!target || target.kind !== 'socket') return false
    const item = palette.find(entry => entry.id === itemId)
    if (!item) return false
    slots[target.index] = { ...item }
    redrawSlot(target.index); refresh()
    if (item.id === 'value' && !item.value) onEdit(target.index, '')
    return true
  }
  function remove() {
    if (!target || target.kind !== 'socket' || !slots[target.index]) return false
    slots[target.index] = null; redrawSlot(target.index); refresh(); return true
  }
  function setValue(index, value) {
    if (slots[index]?.id !== 'value') return
    slots[index].value = String(value).replace(/"/g, '').slice(0, 60)
    redrawSlot(index); refresh()
  }
  function clear() { slots = Array(SLOTS).fill(null); for (let i = 0; i < SLOTS; i++) redrawSlot(i); refresh() }

  // Pulling RUN: an incomplete command goes nowhere; a complete one travels the cable to the station.
  let pulse = null, leverOn = 0
  function pull() {
    if (pulse) return true
    leverOn = 1.2
    const command = readCommand(slots)
    if (!command.ok) { onCommand({ ok: false, message: command.error }); return true }
    const points = [new THREE.Vector3(at.x, H + .5, at.z), new THREE.Vector3(leverAt.x + .5, .15, at.z), new THREE.Vector3(stationInput.x, .15, stationInput.z), stationInput.clone().setY(1.2)]
    pulse = { curve: new THREE.CatmullRomCurve3(points, false, 'catmullrom', .1), t: 0, duration: .75, done: () => onCommand({ ok: true, text: command.text }) }
    pulseMesh.visible = true
    return true
  }
  function use() {
    if (!target) return false
    if (target.kind === 'lever') return pull()
    if (target.kind === 'socket' && slots[target.index]?.id === 'value') { onEdit(target.index, slots[target.index].value); return true }
    return false
  }
  const pulseMesh = new THREE.Mesh(new THREE.BoxGeometry(.24, .16, .24), new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffd08a, emissiveIntensity: 8 }))
  pulseMesh.add(new THREE.PointLight(0xffa552, 3, 3, 2))
  pulseMesh.visible = false
  scene.add(pulseMesh)

  function update(dt) {
    if (pulse) {
      pulse.t += dt / pulse.duration
      pulseMesh.position.copy(pulse.curve.getPointAt(Math.min(1, pulse.t)))
      pulseMesh.rotation.y += dt * 6
      if (pulse.t >= 1) { const done = pulse.done; pulse = null; pulseMesh.visible = false; done() }
    }
    leverOn = Math.max(0, leverOn - dt)
    const on = leverOn > 0 || pulse
    pivot.rotation.x += ((on ? -.6 : .6) - pivot.rotation.x) * Math.min(1, dt * 14)
    knob.material = on ? knobOn : knobOff
    const t = performance.now() / 300
    holo.material.opacity = .88 + Math.sin(t) * .06
    const next = nextIndex()
    ghostMeshes.forEach((mesh, i) => { if (mesh) { const pulse = i === next ? 1 + Math.sin(t * 2) * .08 : .92; mesh.scale.setScalar(pulse); mesh.position.y = H + .4 + (i === next ? Math.sin(t * 2) * .05 : 0) } })
  }

  // A new step: new blocks, an empty bench, and (in easy mode) ghosts of the expected command.
  function setPalette(items, expectedItems = null) {
    palette = items; expected = expectedItems
    clear()
  }
  refresh()
  return {
    aim, place, remove, use, pull, setValue, update, describe, setPalette, clear,
    get slots() { return slots }, get palette() { return palette }, get target() { return target },
    get nextExpected() { const i = nextIndex(); return i >= 0 && expected ? expected[i] : null },
    get ghosts() { return showGhosts }, set ghosts(on) { showGhosts = on; redrawGhosts() },
    pin(t) { pinned = t; target = t },
    leverAt, platformAt: new THREE.Vector3(at.x, 0, at.z), slotX, H,
    blockPosition: index => new THREE.Vector3(slotX(index), H + .4, at.z),
  }
}
