// The command platform and the circuit floor in front of the Identity Station.
// Rules live in circuit.js; this file draws them and turns aiming and clicks into edits.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Circuit, ITEMS, readCommand, DIRS } from './circuit.js'
import { panel } from './textures.js'

const STYLE = {
  git: ['#4a2a10', '#ff8a1a', '#ffd9a8'], sub: ['#3a2412', '#c46a1c', '#ffe6c8'], flag: ['#3a2412', '#c46a1c', '#ffe6c8'],
  key: ['#0f2836', '#0094c2', '#bdf3ff'], value: ['#123020', '#2fa864', '#c8f7da'], locked: ['#2a2f3b', '#464c5a', '#9aa3b2'],
}

const labelCache = new Map()
function labelTexture(kind, text) {
  const id = kind + '|' + text
  if (labelCache.has(id)) return labelCache.get(id)
  const [bg, border, ink] = STYLE[kind] || STYLE.locked
  const texture = panel(256, 256, (ctx, w, h) => {
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h)
    // Pixel bevel: light top-left, dark bottom-right, then the coloured frame.
    ctx.fillStyle = '#ffffff22'; ctx.fillRect(0, 0, w, 12); ctx.fillRect(0, 0, 12, h)
    ctx.fillStyle = '#00000044'; ctx.fillRect(0, h - 12, w, 12); ctx.fillRect(w - 12, 0, 12, h)
    ctx.strokeStyle = border; ctx.lineWidth = 14; ctx.strokeRect(22, 22, w - 44, h - 44)
    ctx.fillStyle = ink; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    let size = 64
    ctx.font = `700 ${size}px ui-monospace, Consolas, monospace`
    while (ctx.measureText(text).width > w - 70 && size > 22) { size -= 4; ctx.font = `700 ${size}px ui-monospace, Consolas, monospace` }
    ctx.fillText(text, w / 2, h / 2 + 4)
  })
  texture.magFilter = THREE.LinearFilter
  labelCache.set(id, texture)
  return texture
}

function blockMesh(item, value) {
  const text = item.id === 'value' ? (value ? `"${value}"` : '" "') : item.label
  const map = labelTexture(item.kind, text)
  const material = new THREE.MeshStandardMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: .32, roughness: .55 })
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(.8, .8, .8), material)
  mesh.castShadow = true
  return mesh
}

export function createWorkbench(scene, mat, colliders, { onCommand, onEdit, onToast }) {
  // ----- Layout (world metres) -----
  const SLOTS = 6, platform = { x: 5, z: -1.25, height: .45 }
  const slotX = index => platform.x - (SLOTS - 1) / 2 + index
  const grid = { x0: 3, z0: -5.3, width: 6, height: 4 }
  const cellCenter = (i, j) => new THREE.Vector3(grid.x0 + i, 0, grid.z0 + j)

  const group = new THREE.Group()
  scene.add(group)

  // Platform: a metal plinth with a glowing socket outline per slot and an output port at the back.
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(SLOTS + .4, platform.height, 1), mat.metal)
  plinth.position.set(platform.x, platform.height / 2, platform.z)
  plinth.castShadow = plinth.receiveShadow = true
  group.add(plinth)
  colliders.push(new THREE.Box3().setFromObject(plinth))
  const trim = new THREE.Mesh(new THREE.BoxGeometry(SLOTS + .44, .06, 1.04), mat.glowOrange)
  trim.position.set(platform.x, platform.height - .03, platform.z)
  group.add(trim)
  const socketTexture = panel(128, 128, (ctx, w, h) => { ctx.clearRect(0, 0, w, h); ctx.strokeStyle = '#ffaa33'; ctx.lineWidth = 8; ctx.strokeRect(10, 10, w - 20, h - 20) })
  const sockets = new THREE.InstancedMesh(new THREE.PlaneGeometry(.88, .88).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: socketTexture, transparent: true, opacity: .8, depthWrite: false, toneMapped: false }), SLOTS)
  const m = new THREE.Matrix4()
  for (let s = 0; s < SLOTS; s++) { m.makeTranslation(slotX(s), platform.height + .005, platform.z); sockets.setMatrixAt(s, m) }
  sockets.userData.kind = 'socket'
  group.add(sockets)

  // Hologram above the platform: the command as Git will read it.
  const holoCanvas = document.createElement('canvas'); holoCanvas.width = 1024; holoCanvas.height = 192
  const holoTexture = new THREE.CanvasTexture(holoCanvas); holoTexture.colorSpace = THREE.SRGBColorSpace
  const holo = new THREE.Mesh(new THREE.PlaneGeometry(4.4, .825), new THREE.MeshBasicMaterial({ map: holoTexture, transparent: true, depthWrite: false, toneMapped: false }))
  holo.position.set(platform.x, 2.75, platform.z - .3)
  group.add(holo)

  // Circuit floor: faint tiles show where pieces can go.
  const tileTexture = panel(128, 128, (ctx, w, h) => { ctx.fillStyle = '#1a1d24'; ctx.fillRect(0, 0, w, h); ctx.strokeStyle = '#ff8a1a55'; ctx.lineWidth = 4; ctx.strokeRect(4, 4, w - 8, h - 8) })
  const tiles = new THREE.InstancedMesh(new THREE.PlaneGeometry(.96, .96).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ map: tileTexture, roughness: .5, metalness: .4 }), grid.width * grid.height)
  for (let j = 0; j < grid.height; j++) for (let i = 0; i < grid.width; i++) {
    const c = cellCenter(i, j); m.makeTranslation(c.x, .012, c.z); tiles.setMatrixAt(j * grid.width + i, m)
  }
  tiles.receiveShadow = true
  tiles.userData.kind = 'cell'
  group.add(tiles)

  // ----- Circuit state -----
  const circuit = new Circuit(grid.width, grid.height)
  circuit.set(2, 3, { type: 'source', fixed: true })
  circuit.set(3, 0, { type: 'target', fixed: true })
  circuit.set(2, 2, { type: 'switch', on: false })
  circuit.set(3, 1, { type: 'wire' })
  const slots = Array(SLOTS).fill(null)

  // Shared materials for pieces: unpowered and powered energy, lever lights.
  const energyOff = new THREE.MeshStandardMaterial({ color: 0x1a0b08, emissive: 0xff3b30, emissiveIntensity: .35, roughness: .5 })
  const energyOn = new THREE.MeshStandardMaterial({ color: 0x1a0b08, emissive: 0xff6a2a, emissiveIntensity: 4 })
  const green = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0x39e875, emissiveIntensity: 4 })
  const red = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xff3b30, emissiveIntensity: 2.5 })
  const portBlue = new THREE.MeshStandardMaterial({ color: 0x06121a, emissive: 0x00c8ff, emissiveIntensity: 2.2 })
  const pieceMeshes = new Map()
  const armArm = new THREE.BoxGeometry(.13, .05, .5).translate(0, .035, -.25)

  function pieceMesh(i, j, piece, powered) {
    const g = new THREE.Group()
    const at = cellCenter(i, j)
    g.position.copy(at)
    const energy = powered ? energyOn : energyOff
    const links = circuit.links(i, j)
    const parts = []
    if (piece.type === 'wire' || piece.type === 'switch' || piece.type === 'source' || piece.type === 'target') {
      // One arm per link: the wire bends to meet its neighbours (straight, corner, T, cross).
      for (const name of links) {
        const angle = { n: 0, e: -Math.PI / 2, s: Math.PI, w: Math.PI / 2 }[name]
        parts.push(armArm.clone().rotateY(angle))
      }
      parts.push(new THREE.BoxGeometry(.22, .07, .22).translate(0, .035, 0))
      g.add(new THREE.Mesh(mergeGeometries(parts), energy))
    }
    if (piece.type === 'switch') {
      const base = new THREE.Mesh(new THREE.BoxGeometry(.46, .14, .46), mat.metal); base.position.y = .07; base.castShadow = true
      const pivot = new THREE.Group(); pivot.position.y = .14; pivot.rotation.x = piece.on ? -.65 : .65
      const handle = new THREE.Mesh(new THREE.BoxGeometry(.07, .46, .07), mat.woodDark); handle.position.y = .23; handle.castShadow = true
      const knob = new THREE.Mesh(new THREE.BoxGeometry(.13, .13, .13), piece.on ? green : red); knob.position.y = .47
      pivot.add(handle, knob)
      g.add(base, pivot)
    }
    if (piece.type === 'source') {
      const port = new THREE.Mesh(new THREE.BoxGeometry(.42, .3, .3), energy); port.position.set(0, .15, .35)
      g.add(port)
    }
    if (piece.type === 'target') {
      const port = new THREE.Mesh(new THREE.BoxGeometry(.55, .4, .45), portBlue); port.position.set(0, .2, -.2)
      port.castShadow = true
      g.add(port)
    }
    g.traverse(o => { o.userData = { kind: 'cell', i, j } })
    return g
  }

  let armed = false, poweredCells = new Set()
  function redrawCircuit() {
    const command = readCommand(slots)
    armed = command.ok
    poweredCells = circuit.power(armed).powered
    for (const g of pieceMeshes.values()) { group.remove(g); g.traverse(o => { if (o.isMesh && o.geometry !== armArm) o.geometry.dispose() }) }
    pieceMeshes.clear()
    for (const [k, piece] of circuit.cells) {
      const [i, j] = k.split(',').map(Number)
      const g = pieceMesh(i, j, piece, poweredCells.has(k))
      group.add(g); pieceMeshes.set(k, g)
    }
    drawHologram(command)
  }

  const blockMeshes = Array(SLOTS).fill(null)
  function redrawSlot(index) {
    if (blockMeshes[index]) { group.remove(blockMeshes[index]); blockMeshes[index].geometry.dispose(); blockMeshes[index].material.dispose() }
    blockMeshes[index] = null
    const slot = slots[index]
    if (!slot) return
    const mesh = blockMesh(ITEMS.find(item => item.id === slot.item), slot.value)
    mesh.position.set(slotX(index), platform.height + .4, platform.z)
    mesh.userData = { kind: 'socket', index }
    group.add(mesh)
    blockMeshes[index] = mesh
  }

  function drawHologram(command) {
    const ctx = holoCanvas.getContext('2d'), w = holoCanvas.width, h = holoCanvas.height
    ctx.clearRect(0, 0, w, h)
    ctx.fillStyle = 'rgba(0, 30, 50, .55)'; ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = command.ok ? '#00c8ff' : '#ffaa33'; ctx.lineWidth = 6; ctx.strokeRect(3, 3, w - 6, h - 6)
    ctx.font = '700 46px ui-monospace, Consolas, monospace'; ctx.textBaseline = 'middle'
    ctx.fillStyle = '#7fe3ff'; ctx.fillText('$', 28, 64)
    let size = 46
    const text = command.text || 'place blocks below…'
    while (ctx.measureText(text).width > w - 100 && size > 20) { size -= 2; ctx.font = `700 ${size}px ui-monospace, Consolas, monospace` }
    ctx.fillStyle = command.text ? '#ffffff' : '#ffffff66'; ctx.fillText(text, 72, 64)
    ctx.font = '600 30px Inter, system-ui, sans-serif'
    ctx.fillStyle = command.ok ? '#39e875' : '#ffcf8a'
    ctx.fillText(command.ok ? '✓ Ready to send. Wire the circuit and pull the lever.' : command.error, 28, 146)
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
    const candidates = [sockets, tiles, ...blockMeshes.filter(Boolean), ...pieceMeshes.values()]
    const hits = raycaster.intersectObjects(candidates, true)
    target = null
    for (const hit of hits) {
      if (hit.point.distanceTo(playerPosition) > 4.6) break
      const data = hit.object.userData
      if (hit.object === sockets) target = { kind: 'socket', index: hit.instanceId }
      else if (hit.object === tiles) target = { kind: 'cell', i: hit.instanceId % grid.width, j: Math.floor(hit.instanceId / grid.width) }
      else if (data.kind) target = { ...data }
      if (target) break
    }
    if (!target) { highlight.visible = false; return null }
    highlight.visible = true
    if (target.kind === 'socket') {
      highlight.position.set(slotX(target.index), platform.height + .42, platform.z)
      highlight.scale.set(.86, .86, .86)
    } else {
      const c = cellCenter(target.i, target.j)
      const piece = circuit.get(target.i, target.j)
      highlight.position.set(c.x, piece?.type === 'switch' ? .3 : .06, c.z)
      highlight.scale.set(.98, piece?.type === 'switch' ? .6 : .1, .98)
    }
    return describe(target)
  }

  // What E would do with the current target, for the on-screen prompt.
  function describe(t) {
    if (!t) return null
    if (t.kind === 'socket' && slots[t.index]?.item === 'value') return 'Type the value'
    if (t.kind === 'cell' && circuit.get(t.i, t.j)?.type === 'switch') return 'Pull the lever'
    return null
  }

  // ----- Edits -----
  function place(itemId) {
    if (!target) return false
    const item = ITEMS.find(entry => entry.id === itemId)
    if (item.kind === 'locked') { onToast('The --list block unlocks in the next mission.'); return false }
    if (target.kind === 'socket') {
      if (!item.token) { onToast('Wires and levers go on the circuit floor, not on the platform.'); return false }
      slots[target.index] = { item: item.id, value: '' }
      redrawSlot(target.index)
      redrawCircuit()
      if (item.id === 'value') onEdit(target.index, '')
      return true
    }
    if (item.token) { onToast('Command blocks go on the platform sockets.'); return false }
    const existing = circuit.get(target.i, target.j)
    if (existing?.fixed) { onToast(existing.type === 'source' ? 'This is the platform\'s output port.' : 'This is the Identity Station\'s input port.'); return false }
    circuit.set(target.i, target.j, item.id === 'switch' ? { type: 'switch', on: false } : { type: 'wire' })
    redrawCircuit()
    return true
  }
  function remove() {
    if (!target) return false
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
    if (slots[index]?.item !== 'value') return
    slots[index].value = String(value).replace(/"/g, '').slice(0, 60)
    redrawSlot(index); redrawCircuit()
  }

  // Using the lever: the command runs only if it is complete AND the circuit reaches the station.
  let pulse = null
  function use() {
    if (!target) return false
    if (target.kind === 'socket' && slots[target.index]?.item === 'value') { onEdit(target.index, slots[target.index].value); return true }
    const piece = target.kind === 'cell' && circuit.get(target.i, target.j)
    if (piece?.type !== 'switch') return false
    if (pulse) return true
    const { i, j } = target
    circuit.toggle(i, j)
    const command = readCommand(slots)
    if (!piece.on) { redrawCircuit(); return true }
    const route = circuit.route(command.ok)
    redrawCircuit()
    if (!command.ok) { onCommand({ ok: false, reason: 'command', message: command.error }); resetLever(i, j); return true }
    if (!route) { onCommand({ ok: false, reason: 'circuit', message: 'The power stops at a gap. Every wire from the platform to the station has to connect.' }); resetLever(i, j); return true }
    startPulse(route, () => { onCommand({ ok: true, text: command.text }); resetLever(i, j) })
    return true
  }
  function resetLever(i, j) {
    setTimeout(() => { const lever = circuit.get(i, j); if (lever?.type === 'switch' && lever.on) { lever.on = false; redrawCircuit() } }, 1200)
  }

  const pulseMesh = new THREE.Mesh(new THREE.BoxGeometry(.24, .16, .24), new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffd08a, emissiveIntensity: 8 }))
  const pulseLight = new THREE.PointLight(0xffa552, 3, 3, 2)
  pulseMesh.add(pulseLight)
  pulseMesh.visible = false
  scene.add(pulseMesh)
  function startPulse(route, done) {
    const points = route.map(([i, j]) => cellCenter(i, j).setY(.12))
    pulse = { curve: new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0), t: 0, duration: .35 * points.length, done }
    pulseMesh.visible = true
  }

  function update(dt) {
    if (pulse) {
      pulse.t += dt / pulse.duration
      pulseMesh.position.copy(pulse.curve.getPointAt(Math.min(1, pulse.t)))
      pulseMesh.rotation.y += dt * 6
      if (pulse.t >= 1) { const done = pulse.done; pulse = null; pulseMesh.visible = false; done() }
    }
    holo.material.opacity = .85 + Math.sin(performance.now() / 300) * .08
  }

  redrawCircuit()
  return {
    aim, place, remove, use, setValue, update, describe,
    get target() { return target },
    // Test hook: aim at a socket or cell without a mouse. Pass null to go back to normal aiming.
    pin(t) { pinned = t; target = t },
    get slots() { return slots }, circuit,
    stationInput: cellCenter(3, 0),
  }
}
