// The command platform, its RUN lever and the circuit floor in front of the Git station.
// Rules live in circuit.js; this file draws them and turns aiming and clicks into edits.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Circuit, readCommand } from './circuit.js'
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

export function labelledBox(kind, text, size = .8, glow = .32) {
  const map = labelTexture(kind, text)
  const material = new THREE.MeshStandardMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: glow, roughness: .55 })
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), material)
  mesh.castShadow = true
  return mesh
}

export function createWorkbench(scene, mat, colliders, { onCommand, onEdit, onToast, onConnect }) {
  const SLOTS = 6, platform = { x: 5, z: -1.25, height: .45 }
  const slotX = index => platform.x - (SLOTS - 1) / 2 + index
  const grid = { x0: 3, z0: -5.3, width: 6, height: 4 }
  const cellCenter = (i, j) => new THREE.Vector3(grid.x0 + i, 0, grid.z0 + j)
  const group = new THREE.Group()
  scene.add(group)

  // Platform with socket outlines and a glowing trim.
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(SLOTS + 1.4, platform.height, 1), mat.metal)
  plinth.position.set(platform.x + .5, platform.height / 2, platform.z)
  plinth.castShadow = plinth.receiveShadow = true
  group.add(plinth)
  colliders.push(new THREE.Box3().setFromObject(plinth))
  const trim = new THREE.Mesh(new THREE.BoxGeometry(SLOTS + 1.44, .06, 1.04), mat.glowOrange)
  trim.position.set(platform.x + .5, platform.height - .03, platform.z)
  group.add(trim)
  const socketTexture = panel(128, 128, (ctx, w, h) => { ctx.clearRect(0, 0, w, h); ctx.strokeStyle = '#ffaa33'; ctx.lineWidth = 8; ctx.strokeRect(10, 10, w - 20, h - 20) })
  const sockets = new THREE.InstancedMesh(new THREE.PlaneGeometry(.88, .88).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: socketTexture, transparent: true, opacity: .8, depthWrite: false, toneMapped: false }), SLOTS)
  const m = new THREE.Matrix4()
  for (let s = 0; s < SLOTS; s++) { m.makeTranslation(slotX(s), platform.height + .005, platform.z); sockets.setMatrixAt(s, m) }
  group.add(sockets)

  // The RUN lever: fixed to the platform, so it can't be lost. Pulling it sends the command.
  const leverAt = new THREE.Vector3(platform.x + 3.45, platform.height, platform.z)
  const lever = new THREE.Group(); lever.position.copy(leverAt)
  const leverBase = new THREE.Mesh(new THREE.BoxGeometry(.55, .2, .55), mat.metal); leverBase.position.y = .1; leverBase.castShadow = true
  const leverPivot = new THREE.Group(); leverPivot.position.y = .2
  const handle = new THREE.Mesh(new THREE.BoxGeometry(.09, .62, .09), mat.woodDark); handle.position.y = .31; handle.castShadow = true
  const knobOff = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xff3b30, emissiveIntensity: 2.5 })
  const knobOn = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0x39e875, emissiveIntensity: 4 })
  const knob = new THREE.Mesh(new THREE.BoxGeometry(.17, .17, .17), knobOff); knob.position.y = .64
  leverPivot.add(handle, knob)
  leverPivot.rotation.x = .6
  const runSign = new THREE.Mesh(new THREE.PlaneGeometry(.52, .2), new THREE.MeshBasicMaterial({ map: panel(256, 96, (ctx, w, h) => {
    ctx.fillStyle = '#1a0f05'; ctx.fillRect(0, 0, w, h); ctx.fillStyle = '#ffaa33'; ctx.font = '800 62px Manrope, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('RUN', w / 2, h / 2 + 3)
  }), toneMapped: false }))
  runSign.position.set(0, .1, .28)
  lever.add(leverBase, leverPivot, runSign)
  lever.traverse(o => { o.userData = { kind: 'lever' } })
  group.add(lever)

  // Hologram above the platform: the command as Git will read it.
  const holoCanvas = document.createElement('canvas'); holoCanvas.width = 1024; holoCanvas.height = 192
  const holoTexture = new THREE.CanvasTexture(holoCanvas); holoTexture.colorSpace = THREE.SRGBColorSpace
  const holo = new THREE.Mesh(new THREE.PlaneGeometry(4.4, .825), new THREE.MeshBasicMaterial({ map: holoTexture, transparent: true, depthWrite: false, toneMapped: false }))
  holo.position.set(platform.x, 2.75, platform.z - .3)
  group.add(holo)

  // Circuit floor tiles.
  const tileTexture = panel(128, 128, (ctx, w, h) => { ctx.fillStyle = '#1a1d24'; ctx.fillRect(0, 0, w, h); ctx.strokeStyle = '#ff8a1a55'; ctx.lineWidth = 4; ctx.strokeRect(4, 4, w - 8, h - 8) })
  const tiles = new THREE.InstancedMesh(new THREE.PlaneGeometry(.96, .96).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ map: tileTexture, roughness: .5, metalness: .4 }), grid.width * grid.height)
  for (let j = 0; j < grid.height; j++) for (let i = 0; i < grid.width; i++) {
    const c = cellCenter(i, j); m.makeTranslation(c.x, .012, c.z); tiles.setMatrixAt(j * grid.width + i, m)
  }
  tiles.receiveShadow = true
  group.add(tiles)

  // Circuit: the platform's output, two wires, a one-cell gap, then the station's input.
  const circuit = new Circuit(grid.width, grid.height)
  circuit.set(2, 3, { type: 'source', fixed: true })
  circuit.set(3, 0, { type: 'target', fixed: true })
  circuit.set(2, 2, { type: 'wire' })
  circuit.set(3, 1, { type: 'wire' })
  let slots = Array(SLOTS).fill(null)
  let palette = []

  const energyOff = new THREE.MeshStandardMaterial({ color: 0x1a0b08, emissive: 0xff3b30, emissiveIntensity: .35, roughness: .5 })
  const energyOn = new THREE.MeshStandardMaterial({ color: 0x1a0b08, emissive: 0xff6a2a, emissiveIntensity: 3.5 })
  const portBlue = new THREE.MeshStandardMaterial({ color: 0x06121a, emissive: 0x00c8ff, emissiveIntensity: 2.2 })
  const portLive = new THREE.MeshStandardMaterial({ color: 0x06121a, emissive: 0x39e875, emissiveIntensity: 3.5 })
  const pieceMeshes = new Map()
  const arm = new THREE.BoxGeometry(.13, .05, .5).translate(0, .035, -.25)

  function pieceMesh(i, j, piece, powered, live) {
    const g = new THREE.Group()
    g.position.copy(cellCenter(i, j))
    const parts = circuit.links(i, j).map(name => arm.clone().rotateY({ n: 0, e: -Math.PI / 2, s: Math.PI, w: Math.PI / 2 }[name]))
    parts.push(new THREE.BoxGeometry(.22, .07, .22).translate(0, .035, 0))
    g.add(new THREE.Mesh(mergeGeometries(parts), powered ? energyOn : energyOff))
    if (piece.type === 'source') { const port = new THREE.Mesh(new THREE.BoxGeometry(.42, .3, .3), powered ? energyOn : energyOff); port.position.set(0, .15, .35); g.add(port) }
    if (piece.type === 'target') { const port = new THREE.Mesh(new THREE.BoxGeometry(.55, .4, .45), live ? portLive : portBlue); port.position.set(0, .2, -.2); port.castShadow = true; g.add(port) }
    g.traverse(o => { o.userData = { kind: 'cell', i, j } })
    return g
  }

  let wasConnected = false
  function redrawCircuit() {
    const command = readCommand(slots)
    const powered = circuit.power(true).powered
    const live = circuit.connected()
    for (const g of pieceMeshes.values()) { group.remove(g); g.traverse(o => { if (o.isMesh) o.geometry.dispose() }) }
    pieceMeshes.clear()
    for (const [k, piece] of circuit.cells) {
      const [i, j] = k.split(',').map(Number)
      const g = pieceMesh(i, j, piece, powered.has(k), live)
      group.add(g); pieceMeshes.set(k, g)
    }
    if (live && !wasConnected) onConnect?.()
    wasConnected = live
    drawHologram(command, live)
  }

  const blockMeshes = Array(SLOTS).fill(null)
  function redrawSlot(index) {
    if (blockMeshes[index]) { group.remove(blockMeshes[index]); blockMeshes[index].geometry.dispose(); blockMeshes[index].material.dispose() }
    blockMeshes[index] = null
    const slot = slots[index]
    if (!slot) return
    const mesh = labelledBox(slot.kind, slot.id === 'value' ? `"${slot.value || ' '}"` : slot.label)
    mesh.position.set(slotX(index), platform.height + .4, platform.z)
    mesh.userData = { kind: 'socket', index }
    group.add(mesh)
    blockMeshes[index] = mesh
  }

  function drawHologram(command, live) {
    const ctx = holoCanvas.getContext('2d'), w = holoCanvas.width, h = holoCanvas.height
    ctx.clearRect(0, 0, w, h)
    ctx.fillStyle = 'rgba(0, 30, 50, .55)'; ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = command.ok ? '#00c8ff' : '#ffaa33'; ctx.lineWidth = 6; ctx.strokeRect(3, 3, w - 6, h - 6)
    ctx.textBaseline = 'middle'
    let size = 46
    ctx.font = `700 ${size}px ui-monospace, Consolas, monospace`
    const text = command.text || 'place blocks below…'
    while (ctx.measureText(text).width > w - 100 && size > 20) { size -= 2; ctx.font = `700 ${size}px ui-monospace, Consolas, monospace` }
    ctx.fillStyle = '#7fe3ff'; ctx.fillText('$', 28, 64)
    ctx.fillStyle = command.text ? '#ffffff' : '#ffffff66'; ctx.fillText(text, 72, 64)
    ctx.font = '600 30px Inter, system-ui, sans-serif'
    const status = !command.ok ? ['#ffcf8a', command.error] : !live ? ['#ffcf8a', 'Ready. But the circuit has a gap: place a wire (last hotbar slot).'] : ['#39e875', '✓ Ready. Pull the RUN lever (E) to send it to Git.']
    ctx.fillStyle = status[0]; ctx.fillText(status[1], 28, 146)
    holoTexture.needsUpdate = true
  }

  // ----- Aiming -----
  const raycaster = new THREE.Raycaster()
  raycaster.far = 9
  const highlight = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: 0xffffff, toneMapped: false }))
  highlight.visible = false
  scene.add(highlight)
  let target = null, pinned = null

  function aim(camera, playerPosition) {
    if (pinned) { target = pinned; highlight.visible = false; return describe(target) }
    raycaster.setFromCamera({ x: 0, y: 0 }, camera)
    const hits = raycaster.intersectObjects([sockets, tiles, lever, ...blockMeshes.filter(Boolean), ...pieceMeshes.values()], true)
    target = null
    for (const hit of hits) {
      if (hit.point.distanceTo(playerPosition) > 4.8) break
      const data = hit.object.userData
      if (hit.object === sockets) target = { kind: 'socket', index: hit.instanceId }
      else if (hit.object === tiles) target = { kind: 'cell', i: hit.instanceId % grid.width, j: Math.floor(hit.instanceId / grid.width) }
      else if (data.kind) target = { ...data }
      if (target) break
    }
    if (!target) { highlight.visible = false; return null }
    highlight.visible = true
    if (target.kind === 'socket') { highlight.position.set(slotX(target.index), platform.height + .42, platform.z); highlight.scale.set(.86, .86, .86) }
    else if (target.kind === 'lever') { highlight.position.set(leverAt.x, leverAt.y + .4, leverAt.z); highlight.scale.set(.6, .85, .6) }
    else { const c = cellCenter(target.i, target.j); highlight.position.set(c.x, .06, c.z); highlight.scale.set(.98, .1, .98) }
    return describe(target)
  }

  function describe(t) {
    if (!t) return null
    if (t.kind === 'lever') return 'Pull the RUN lever'
    if (t.kind === 'socket' && slots[t.index]?.id === 'value') return 'Type the value'
    return null
  }

  // ----- Edits -----
  function place(itemId) {
    if (!target) return false
    const item = palette.find(entry => entry.id === itemId)
    if (!item || target.kind === 'lever') return false
    if (target.kind === 'socket') {
      if (item.id === 'wire') { onToast('Wires go on the circuit floor, not on the platform.'); return false }
      slots[target.index] = { ...item }
      redrawSlot(target.index)
      redrawCircuit()
      if (item.id === 'value' && !item.value) onEdit(target.index, '')
      return true
    }
    if (item.id !== 'wire') { onToast('Command blocks go on the platform sockets.'); return false }
    const existing = circuit.get(target.i, target.j)
    if (existing?.fixed) { onToast(existing.type === 'source' ? 'This is the platform\'s output port.' : 'This is the station\'s input port.'); return false }
    circuit.set(target.i, target.j, { type: 'wire' })
    redrawCircuit()
    return true
  }
  function remove() {
    if (!target || target.kind === 'lever') return false
    if (target.kind === 'socket') {
      if (!slots[target.index]) return false
      slots[target.index] = null; redrawSlot(target.index); redrawCircuit(); return true
    }
    const removed = circuit.remove(target.i, target.j)
    if (removed) redrawCircuit()
    else if (circuit.get(target.i, target.j)?.fixed) onToast('Ports are part of the machines and can\'t be removed.')
    return removed
  }
  function setValue(index, value) {
    if (slots[index]?.id !== 'value') return
    slots[index].value = String(value).replace(/"/g, '').slice(0, 60)
    redrawSlot(index); redrawCircuit()
  }

  // Pulling the lever: the command runs only if it is complete AND the circuit reaches the station.
  let pulse = null, leverOn = 0
  function pull() {
    if (pulse) return true
    leverOn = 1.2
    const command = readCommand(slots)
    if (!command.ok) { onCommand({ ok: false, reason: 'command', message: command.error }); return true }
    const route = circuit.route(true)
    if (!route) { onCommand({ ok: false, reason: 'circuit', message: 'The power stops at a gap. Fill it with a wire so the platform connects to the station.' }); return true }
    startPulse(route, () => onCommand({ ok: true, text: command.text }))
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
  function startPulse(route, done) {
    const points = [new THREE.Vector3(slotX(2.5), .5, platform.z), ...route.map(([i, j]) => cellCenter(i, j).setY(.12))]
    pulse = { curve: new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0), t: 0, duration: .12 * points.length, done }
    pulseMesh.visible = true
  }

  function update(dt) {
    if (pulse) {
      pulse.t += dt / pulse.duration
      pulseMesh.position.copy(pulse.curve.getPointAt(Math.min(1, pulse.t)))
      pulseMesh.rotation.y += dt * 6
      if (pulse.t >= 1) { const done = pulse.done; pulse = null; pulseMesh.visible = false; done() }
    }
    leverOn = Math.max(0, leverOn - dt)
    const on = leverOn > 0 || pulse
    leverPivot.rotation.x += ((on ? -.6 : .6) - leverPivot.rotation.x) * Math.min(1, dt * 14)
    knob.material = on ? knobOn : knobOff
    holo.material.opacity = .85 + Math.sin(performance.now() / 300) * .08
  }

  // A new level: a new set of blocks and an empty platform. The player's wiring stays.
  function setPalette(items) {
    palette = items
    slots = Array(SLOTS).fill(null)
    for (let i = 0; i < SLOTS; i++) redrawSlot(i)
    redrawCircuit()
  }

  redrawCircuit()
  return {
    aim, place, remove, use, pull, setValue, update, describe, setPalette,
    get slots() { return slots }, get palette() { return palette }, circuit,
    get target() { return target },
    pin(t) { pinned = t; target = t },
    leverAt, platformAt: new THREE.Vector3(platform.x, 0, platform.z),
  }
}
