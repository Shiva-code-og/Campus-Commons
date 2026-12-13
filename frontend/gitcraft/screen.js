// The big screen: a live, animated drawing of the repository on the back wall (and full-size with G).
// Commits are numbered C0, C1… in the order they were made; arrows point from a commit to its parent.
// Challenges show the goal tree beside yours. The canvas is redrawn only while something is moving.
import * as THREE from 'three'
import { layoutOf } from './repoview.js'

// Layout is in 1680×700 units, drawn at 0.72 scale (1210×504 px): sharp enough on the wall, and much cheaper to upload.
const W = 1680, H = 700, SCALE = .72
const C = { bg: '#0c1220', grid: '#16203a', ink: '#e8eef8', dim: '#7d8aa3', orange: '#ff8a1a', amber: '#ffaa33', cyan: '#00c8ff',
  purple: '#a46ad8', green: '#39e875', red: '#ff5a4e', node: '#ff9a3c', nodeDim: '#6b4a2c' }

function names(state) { const map = {}; Object.keys(state.commits).forEach((id, i) => { map[id] = 'C' + i }); return map }

export function createScreen(scene, { width = 8.4, height = 3.5, at = new THREE.Vector3(-1, 4.55, -7.85) } = {}) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(W * SCALE); canvas.height = Math.round(H * SCALE)
  canvas.className = 'gc-screen-canvas'
  const ctx = canvas.getContext('2d')
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  const group = new THREE.Group()
  const bezel = new THREE.Mesh(new THREE.BoxGeometry(width + .3, height + .3, .18), new THREE.MeshStandardMaterial({ color: 0x1a1f2a, metalness: .7, roughness: .35 }))
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }))
  glass.position.z = .1
  const trim = new THREE.Mesh(new THREE.BoxGeometry(width + .38, .06, .2), new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xff8a1a, emissiveIntensity: 2.5 }))
  trim.position.set(0, -height / 2 - .17, 0)
  group.add(bezel, glass, trim)
  group.position.copy(at)
  scene.add(group)

  // Animated positions: every node and label eases towards its target, so changes are easy to follow.
  const shown = new Map()
  let model = null, motion = 0, flashText = null, flashUntil = 0

  function graphTargets(state, box, prefix) {
    const layout = layoutOf(state)
    const label = names(state)
    const maxDepth = Math.max(0, ...layout.map(n => n.depth)), lanes = Math.max(1, ...layout.map(n => n.lane + 1))
    const dx = Math.min(190, (box.w - 170) / Math.max(1, maxDepth)), dy = Math.min(140, (box.h - 150) / lanes)
    const at = new Map(layout.map(n => [n.id, { x: box.x + 85 + n.depth * dx, y: box.y + 125 + n.lane * dy }]))
    const nodes = layout.map(n => ({ key: prefix + n.id, id: n.id, name: label[n.id], parents: n.parents, ...at.get(n.id) }))
    const tags = []
    const stack = new Map()
    const put = (id, text, color, head) => {
      if (!at.has(id)) return
      const k = stack.get(id) || 0; stack.set(id, k + 1)
      tags.push({ key: prefix + 'tag:' + text, text, color, head, x: at.get(id).x, y: at.get(id).y - 56 - k * 32 })
    }
    for (const [name, id] of Object.entries(state.branches)) put(id, name + (name === state.head && state.initialized ? '*' : ''), name === state.head ? C.cyan : C.amber, name === state.head)
    if (state.remote?.branches?.main) put(state.remote.branches.main, 'origin/main', C.purple)
    return { nodes, tags, at }
  }

  function ease(key, target, dt, grow) {
    let s = shown.get(key)
    if (!s) { s = { x: grow?.x ?? target.x, y: grow?.y ?? target.y, scale: 0 }; shown.set(key, s) }
    const k = 1 - Math.exp(-dt * 9)
    const before = s.x + s.y + s.scale
    s.x += (target.x - s.x) * k; s.y += (target.y - s.y) * k; s.scale += (1 - s.scale) * k
    motion = Math.max(motion, Math.abs(s.x + s.y + s.scale - before))
    return s
  }

  function pill(text, x, y, color, solid) {
    ctx.font = '700 22px ui-monospace, Consolas, monospace'
    const w = ctx.measureText(text).width + 22
    ctx.fillStyle = solid ? color : '#0c1220'
    ctx.strokeStyle = color; ctx.lineWidth = 3
    ctx.beginPath(); ctx.roundRect(x - w / 2, y - 15, w, 30, 15); ctx.fill(); ctx.stroke()
    ctx.fillStyle = solid ? '#0c1220' : color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    ctx.fillText(text, x, y + 1)
    return w
  }

  function drawGraph(state, box, prefix, dt, title, ghost) {
    ctx.fillStyle = ghost ? '#0f1a2c' : '#101a2e'
    ctx.beginPath(); ctx.roundRect(box.x, box.y, box.w, box.h, 18); ctx.fill()
    ctx.fillStyle = ghost ? C.cyan : C.dim; ctx.font = '700 20px Inter, system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'top'
    ctx.fillText(title, box.x + 16, box.y + 12)
    if (!state.initialized) {
      ctx.fillStyle = C.dim; ctx.font = '600 30px Inter, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
      ctx.fillText('No repository yet: run git init', box.x + box.w / 2, box.y + box.h / 2)
      return
    }
    const { nodes, tags, at } = graphTargets(state, box, prefix)
    if (!nodes.length) {
      ctx.fillStyle = C.dim; ctx.font = '600 28px Inter, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
      ctx.fillText(`Empty repository on ${state.head}: no commits yet`, box.x + box.w / 2, box.y + box.h / 2)
    }
    const pos = new Map()
    for (const n of nodes) {
      const parent = n.parents.map(p => pos.get(p) || at.get(p)).find(Boolean)
      pos.set(n.id, ease(n.key, n, dt, parent))
    }
    // Arrows from each commit to its parents.
    ctx.lineWidth = 4
    for (const n of nodes) for (const p of n.parents) {
      const a = pos.get(n.id), b = pos.get(p)
      if (!a || !b) continue
      ctx.strokeStyle = ghost ? C.cyan + 'aa' : '#c9d4e6'
      const angle = Math.atan2(b.y - a.y, b.x - a.x)
      const sx = a.x + Math.cos(angle) * 37, sy = a.y + Math.sin(angle) * 37, ex = b.x - Math.cos(angle) * 41, ey = b.y - Math.sin(angle) * 41
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke()
      ctx.fillStyle = ctx.strokeStyle
      ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(ex + Math.cos(angle + 2.6) * 14, ey + Math.sin(angle + 2.6) * 14); ctx.lineTo(ex + Math.cos(angle - 2.6) * 14, ey + Math.sin(angle - 2.6) * 14); ctx.fill()
    }
    const headId = state.branches[state.head]
    for (const n of nodes) {
      const p = pos.get(n.id), r = 37 * p.scale
      if (r < 1) continue
      ctx.fillStyle = ghost ? '#0f1a2c' : n.id === headId ? '#ffc070' : C.node
      ctx.strokeStyle = ghost ? C.cyan : n.id === headId ? C.cyan : '#ffd9a8'; ctx.lineWidth = ghost ? 3 : 4
      ctx.setLineDash(ghost ? [8, 6] : [])
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke()
      ctx.setLineDash([])
      ctx.fillStyle = ghost ? C.cyan : '#1a0d04'; ctx.font = '800 27px ui-monospace, Consolas, monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
      ctx.fillText(n.name, p.x, p.y + 1)
    }
    for (const t of tags) { const p = ease(t.key, t, dt); pill(t.text, p.x, p.y, ghost ? C.cyan : t.color, t.head && !ghost) }
  }

  function chips(title, items, x, y, w, color, empty) {
    ctx.fillStyle = C.dim; ctx.font = '700 19px Inter, system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'top'
    ctx.fillText(title, x, y)
    let cx = x, cy = y + 30
    ctx.font = '600 19px ui-monospace, Consolas, monospace'; ctx.textBaseline = 'middle'
    if (!items.length) { ctx.fillStyle = '#4c5870'; ctx.fillText(empty, x, cy + 14) }
    for (const [index, [text, c]] of items.entries()) {
      const tw = ctx.measureText(text).width + 22
      if (cx + tw > x + w) { cx = x; cy += 36 }
      if (cy > y + 66) { ctx.fillStyle = C.dim; ctx.fillText(`+${items.length - index} more`, cx, cy + 14); break }
      ctx.fillStyle = (c || color) + '33'; ctx.strokeStyle = c || color; ctx.lineWidth = 2
      ctx.beginPath(); ctx.roundRect(cx, cy, tw, 28, 8); ctx.fill(); ctx.stroke()
      ctx.fillStyle = C.ink; ctx.fillText(text, cx + 11, cy + 15)
      cx += tw + 8
    }
  }

  function draw(dt) {
    motion = 0
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0)
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H)
    if (!model) return
    const { state, goal, title, areas, matches } = model
    // Header: where HEAD is, and the level.
    ctx.fillStyle = '#121b30'; ctx.fillRect(0, 0, W, 64)
    ctx.fillStyle = C.amber; ctx.font = '800 30px Manrope, system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'
    ctx.fillText(title, 24, 33)
    ctx.textAlign = 'right'; ctx.font = '700 24px ui-monospace, Consolas, monospace'
    ctx.fillStyle = state.initialized ? C.cyan : C.dim
    ctx.fillText(state.initialized ? `HEAD → ${state.head}` : 'not a repository', W - 24, 33)
    if (goal) {
      ctx.fillStyle = matches ? C.green : '#ffcf8a'; ctx.textAlign = 'center'
      ctx.fillText(matches ? '✓ Your tree matches the goal' : 'Make your tree match the goal →', W / 2 + 120, 33)
    }
    // Graphs.
    const top = 78, bottom = H - 150
    if (goal) {
      drawGraph(state, { x: 16, y: top, w: W * .58 - 24, h: bottom - top }, 'me:', dt, 'YOUR REPOSITORY')
      drawGraph(goal, { x: W * .58, y: top, w: W * .42 - 16, h: bottom - top }, 'goal:', dt, 'GOAL', true)
    } else drawGraph(state, { x: 16, y: top, w: W - 32, h: bottom - top }, 'me:', dt, 'YOUR REPOSITORY')
    // The three areas, as a strip along the bottom.
    const y = H - 138
    ctx.fillStyle = '#101a2e'; ctx.beginPath(); ctx.roundRect(16, y, W - 32, 124, 16); ctx.fill()
    const third = (W - 64) / 3
    chips('📁 WORKING DIRECTORY', areas.working, 34, y + 12, third - 20, C.amber, 'clean')
    chips('📦 STAGING AREA (next commit)', areas.staged, 34 + third, y + 12, third - 20, C.cyan, 'empty')
    chips('🕒 LAST COMMIT', areas.last, 34 + third * 2, y + 12, third - 20, C.green, 'none yet')
    // A banner for conflicts and big moments.
    if (state.merging) banner('MERGE CONFLICT: fix the file, then git add and git commit', C.red)
    else if (flashText && performance.now() < flashUntil) banner(flashText, C.green)
    texture.needsUpdate = true
  }
  function banner(text, color) {
    ctx.font = '800 30px Manrope, system-ui, sans-serif'
    const w = ctx.measureText(text).width + 60
    ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(W / 2 - w / 2, 84, w, 50, 25); ctx.fill()
    ctx.fillStyle = '#0c1220'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, W / 2, 110)
  }

  // Redraws run at most 30 times a second and stop as soon as nothing moves; a finished banner gets one last redraw.
  let idle = 0, clock = 0, bannerShown = false
  return {
    canvas, group,
    // model: { state, goal (or null), title, areas: { working, staged, last } as [text, colour?] lists, matches }
    show(next, message) {
      if (model && next.title !== model.title) shown.clear()
      model = next
      if (message) { flashText = message; flashUntil = performance.now() + 2200 }
      idle = 0
    },
    update(dt) {
      const bannerUp = Boolean(flashText) && performance.now() < flashUntil
      if (idle > .35 && bannerUp === bannerShown) return
      clock += dt
      if (clock < 1 / 24) return
      draw(Math.min(clock, .1))
      bannerShown = bannerUp
      idle = motion > .05 ? 0 : idle + clock
      clock = 0
    },
  }
}

// What the bottom strip lists for a state.
export function areasOf(state, Git) {
  if (!state.initialized) return { working: Object.keys(state.files).map(name => [name + '  untracked', C.red]), staged: [], last: [] }
  const git = new Git(state)
  const { staged, unstaged, untracked } = git.status()
  const conflicted = new Set(Object.entries(state.files).filter(([, text]) => text.includes('<<<<<<<')).map(([name]) => name))
  const working = [...untracked.map(name => [name + '  untracked', C.red]), ...unstaged.map(([kind, name]) => [`${name}  ${conflicted.has(name) ? 'CONFLICT' : kind}`, conflicted.has(name) ? C.red : C.amber])]
  const head = git.headId()
  return {
    working,
    staged: staged.map(([kind, name]) => [`${name}  ${kind}`, C.cyan]),
    last: head ? [[`C${Object.keys(state.commits).indexOf(head)}  "${state.commits[head].message}"`.slice(0, 44), C.green]] : [],
  }
}
