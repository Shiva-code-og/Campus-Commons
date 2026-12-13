// Git's state, built in the room: the folder and the staging pad (the commit graph is on the big screen).
// Everything here is drawn from the engine state after each command; nothing here changes Git.
import * as THREE from 'three'
import { panel } from './textures.js'

const FILE_STYLE = {
  untracked: ['#2a1414', '#ff5a4e', '#ffd6d2', 'untracked'], modified: ['#33240c', '#ffaa33', '#ffe6c8', 'modified'],
  clean: ['#10301c', '#39e875', '#c8f7da', 'saved'], staged: ['#0f2836', '#00c8ff', '#bdf3ff', 'staged'],
  conflict: ['#3a0b0b', '#ff3b30', '#ffffff', 'CONFLICT'], deleted: ['#2a2a2a', '#8a8a8a', '#dddddd', 'deleted'],
}
const cache = new Map()
function fileTexture(name, status) {
  const id = name + '|' + status
  if (cache.has(id)) return cache.get(id)
  const [bg, border, ink, word] = FILE_STYLE[status]
  const t = panel(256, 256, (ctx, w, h) => {
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = border; ctx.lineWidth = 14; ctx.strokeRect(16, 16, w - 32, h - 32)
    // A folded-corner page icon.
    ctx.fillStyle = ink; ctx.globalAlpha = .9
    ctx.beginPath(); ctx.moveTo(98, 52); ctx.lineTo(142, 52); ctx.lineTo(160, 70); ctx.lineTo(160, 122); ctx.lineTo(98, 122); ctx.closePath(); ctx.fill()
    ctx.globalAlpha = 1; ctx.fillStyle = bg; for (const y of [84, 98, 110]) ctx.fillRect(108, y, 42, 5)
    ctx.fillStyle = ink; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    let size = 40; ctx.font = `700 ${size}px ui-monospace, Consolas, monospace`
    while (ctx.measureText(name).width > w - 50 && size > 18) { size -= 3; ctx.font = `700 ${size}px ui-monospace, Consolas, monospace` }
    ctx.fillText(name, w / 2, 160)
    ctx.fillStyle = border; ctx.font = '700 28px Inter, system-ui, sans-serif'; ctx.fillText(word, w / 2, 205)
  })
  cache.set(id, t)
  return t
}
function tag(text, bg, ink) {
  const id = 'tag|' + text + bg
  if (cache.has(id)) return cache.get(id)
  const t = panel(256, 72, (ctx, w, h) => {
    ctx.fillStyle = bg; ctx.beginPath(); ctx.roundRect(2, 2, w - 4, h - 4, 14); ctx.fill()
    ctx.fillStyle = ink; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    let size = 38; ctx.font = `800 ${size}px Manrope, system-ui, sans-serif`
    while (ctx.measureText(text).width > w - 24 && size > 16) { size -= 2; ctx.font = `800 ${size}px Manrope, system-ui, sans-serif` }
    ctx.fillText(text, w / 2, h / 2 + 2)
  })
  cache.set(id, t)
  return t
}

// Where each commit sits on the wall: depth = steps from the root, lane = which branch line it belongs to.
export function layoutOf(state) {
  const ids = Object.keys(state.commits)
  const depth = {}
  const depthOf = id => depth[id] ??= 1 + Math.max(-1, ...state.commits[id].parents.map(depthOf))
  ids.forEach(depthOf)
  const lane = {}
  const branchNames = Object.keys(state.branches).sort((a, b) => (a === 'main' ? -1 : b === 'main' ? 1 : a.localeCompare(b)))
  let next = 0
  for (const name of branchNames) {
    let id = state.branches[name], used = false
    while (id && lane[id] === undefined) { lane[id] = next; used = true; id = state.commits[id].parents[0] }
    if (used) next++
  }
  const remoteTip = state.remote.branches.main
  for (let id = remoteTip; id && lane[id] === undefined; id = state.commits[id]?.parents[0]) lane[id] = next
  for (const id of ids) if (lane[id] === undefined) lane[id] = next
  return ids.map(id => ({ id, depth: depth[id], lane: Math.min(2, lane[id]), parents: state.commits[id].parents, message: state.commits[id].message }))
}

function statusOf(state, git) {
  const files = new Map()
  const head = state.initialized ? git.headTree() : {}
  for (const [name, text] of Object.entries(state.files)) {
    let status = 'clean'
    if (!state.initialized || !(name in state.index)) status = 'untracked'
    else if (text.includes('<<<<<<<')) status = 'conflict'
    else if (state.index[name] !== text) status = 'modified'
    else if (head[name] !== state.index[name]) status = 'staged'
    files.set(name, status)
  }
  const staged = state.initialized ? git.status().staged.map(([kind, name]) => ({ kind, name })) : []
  return { files, staged }
}

export function createRepoView(scene, mat, { Git, coreAt }) {
  const group = new THREE.Group()
  scene.add(group)
  const folderAt = new THREE.Vector3(-6, 0, -4.2), stageAt = new THREE.Vector3(0, 0, -4.2)
  const wall = { x0: -7.4, dx: 1.7, y0: 2.35, dy: 1.25, z: -7.4 }
  const wallPos = (depth, lane) => new THREE.Vector3(wall.x0 + depth * wall.dx, wall.y0 + lane * wall.dy, wall.z)

  // Zone pads and their signs.
  const pad = (at, w, d, material) => { const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, .06, d), material); mesh.position.set(at.x, .03, at.z); mesh.receiveShadow = true; group.add(mesh) }
  const padTrimBlue = new THREE.MeshStandardMaterial({ color: 0x06121a, emissive: 0x00c8ff, emissiveIntensity: .9 })
  pad(folderAt, 4.2, 2.6, mat.woodDark)
  pad(stageAt, 3.2, 2.2, padTrimBlue)
  const sign = (text, at, color, rotY = 0) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.9, .5), new THREE.MeshBasicMaterial({ map: tag(text, color, '#10131c'), transparent: true, toneMapped: false }))
    mesh.position.copy(at); mesh.rotation.y = rotY; group.add(mesh)
    const post = new THREE.Mesh(new THREE.BoxGeometry(.08, at.y, .08), mat.metal); post.position.set(at.x, at.y / 2, at.z - .02); group.add(post)
  }
  // Labels painted on the floor in front of each station, so they never block the big screen.
  const floorLabel = (text, at, color, width) => {
    const label = new THREE.Mesh(new THREE.PlaneGeometry(width, width * .26), new THREE.MeshBasicMaterial({ map: tag(text, color, '#10131c'), transparent: true, toneMapped: false }))
    label.rotation.x = -Math.PI / 2; label.position.set(at.x, .07, at.z + 1.65); group.add(label)
  }
  floorLabel('1 · YOUR FOLDER', folderAt, '#ffaa33', 2.6)
  floorLabel('2 · STAGING AREA', stageAt, '#00c8ff', 2.6)
  floorLabel('3 · REPOSITORY', new THREE.Vector3(coreAt.x, 0, stageAt.z), '#a46ad8', 2.6)

  // Dynamic content.
  const dynamic = new THREE.Group(); group.add(dynamic)
  const ghost = new THREE.Group(); group.add(ghost)
  const commitMat = new THREE.MeshStandardMaterial({ color: 0x1a0d04, emissive: 0xff8a1a, emissiveIntensity: 1.6, roughness: .35, metalness: .3 })
  const commitHead = new THREE.MeshStandardMaterial({ color: 0x1a0d04, emissive: 0xffc070, emissiveIntensity: 3.2, roughness: .3 })
  const linkMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xff6a2a, emissiveIntensity: 2 })
  const ghostMat = new THREE.LineBasicMaterial({ color: 0x7fe3ff, transparent: true, opacity: .75, toneMapped: false })
  const headMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0x00c8ff, emissiveIntensity: 3 })
  const fileMeshes = new Map(), commitMeshes = new Map()
  let conflicted = []
  const tweens = []
  const clearGroup = g => { for (const child of [...g.children]) { g.remove(child); child.traverse(o => { if ((o.isMesh || o.isLineSegments) && !o.userData.cached) { o.geometry.dispose(); if (o.material !== commitMat && o.material !== commitHead && o.material !== linkMat && o.material !== ghostMat && o.material !== headMat) o.material.dispose?.() } }) } }

  // Materials and shapes are cached and reused: deleting the last user of a shader makes the browser recompile
  // it, which caused a visible stutter after every command.
  const materialCache = new Map(), geometryCache = new Map()
  function box(texture, size) {
    if (!materialCache.has(texture)) materialCache.set(texture, new THREE.MeshStandardMaterial({ map: texture, emissive: 0xffffff, emissiveMap: texture, emissiveIntensity: .3, roughness: .55 }))
    if (!geometryCache.has(size)) geometryCache.set(size, new THREE.BoxGeometry(size, size, size))
    const mesh = new THREE.Mesh(geometryCache.get(size), materialCache.get(texture))
    mesh.castShadow = true
    mesh.userData.cached = true
    return mesh
  }
  function link(a, b) {
    const mid = a.clone().add(b).multiplyScalar(.5), length = a.distanceTo(b)
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(.08, .08, length), linkMat)
    mesh.position.copy(mid); mesh.lookAt(b)
    return mesh
  }
  function flag(text, at, k, color, ink = '#10131c') {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.4, .36), new THREE.MeshBasicMaterial({ map: tag(text, color, ink), transparent: true, toneMapped: false }))
    mesh.position.set(at.x, at.y + .62 + k * .38, at.z + .48)
    return mesh
  }

  function render(state, prev) {
    const git = new Git(state)
    const { files, staged } = statusOf(state, git)
    // Folder: one block per file, three per row.
    clearGroup(dynamic); fileMeshes.clear(); commitMeshes.clear()
    ;[...files].forEach(([name, status], i) => {
      const mesh = box(fileTexture(name, status), .62)
      mesh.position.set(folderAt.x - 1.5 + (i % 4) * 1.0, .45, folderAt.z - .6 + Math.floor(i / 4) * 1.0)
      dynamic.add(mesh); fileMeshes.set(name, mesh)
    })
    conflicted = [...files].filter(([, status]) => status === 'conflict').map(([name]) => fileMeshes.get(name))
    // Staging pad: what the next commit will contain.
    const stagedMeshes = new Map()
    staged.forEach(({ kind, name }, i) => {
      const mesh = box(fileTexture(name, kind === 'deleted' ? 'deleted' : 'staged'), .5)
      mesh.position.set(stageAt.x - .9 + (i % 3) * .9, .38, stageAt.z - .3 + Math.floor(i / 3) * .7)
      dynamic.add(mesh); stagedMeshes.set(name, mesh)
    })
    // Animations: staged copies fly from the folder; a commit pulls the staged files into the repository core.
    if (prev) {
      const before = statusOf(prev, new Git(prev))
      for (const [name, mesh] of stagedMeshes) {
        if (before.staged.some(entry => entry.name === name) && prev.index[name] === state.index[name]) continue
        const from = fileMeshes.get(name)?.position
        if (from) fly(mesh, from.clone().setY(1.2), mesh.position.clone(), .6)
      }
      const fresh = Object.keys(state.commits).filter(id => !(id in prev.commits))
      if (fresh.length === 1 && before.staged.length) {
        before.staged.forEach(({ name }, i) => {
          const copy = box(fileTexture(name, 'staged'), .45)
          copy.position.set(stageAt.x - .9 + (i % 3) * .9, .38, stageAt.z - .3 + Math.floor(i / 3) * .7)
          dynamic.add(copy)
          fly(copy, copy.position.clone(), coreAt.clone(), .9, () => { dynamic.remove(copy) })
        })
      }
    }
    return { files, staged }
  }

  function fly(mesh, from, to, duration, done) {
    mesh.position.copy(from)
    const control = from.clone().add(to).multiplyScalar(.5).setY(Math.max(from.y, to.y) + 1.6)
    const curve = new THREE.QuadraticBezierCurve3(from, control, to)
    tweens.push({ t: 0, duration, delay: 0, step: k => mesh.position.copy(curve.getPoint(k)), done })
  }

  function update(dt) {
    for (let i = tweens.length - 1; i >= 0; i--) {
      const tween = tweens[i]
      if (tween.delay > 0) { tween.delay -= dt; continue }
      tween.t = Math.min(1, tween.t + dt / tween.duration)
      const k = tween.t < .5 ? 2 * tween.t * tween.t : 1 - Math.pow(-2 * tween.t + 2, 2) / 2
      tween.step(k)
      if (tween.t >= 1) { tweens.splice(i, 1); tween.done?.() }
    }
    // Conflicted files shake, so they're hard to miss.
    for (const mesh of conflicted) mesh.rotation.z = Math.sin(performance.now() / 45) * .08
  }

  return { render, update, folderAt, stageAt }
}
