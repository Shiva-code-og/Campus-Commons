// Git View: an animated drawing of a repository on a 2D canvas, shared by the Git Lab page and GitCraft's big screen.
// Commits are numbered C0, C1… in the order they were made; arrows point from a commit to its parent; branch labels
// sit above the commit they point to (the one with * is where HEAD is). Challenges draw the goal tree beside (or,
// on tall screens, below) yours. The bottom strip shows the three areas: working directory, staging area, last commit.
// The canvas is redrawn only while something moves.

export const COLORS = { bg: '#0c1220', panel: '#101a2e', ink: '#e8eef8', dim: '#7d8aa3', amber: '#ffaa33', cyan: '#00c8ff',
  purple: '#a46ad8', green: '#39e875', red: '#ff5a4e', node: '#ff9a3c' }
const C = COLORS

// Where each commit sits: depth = steps from the first commit, lane = which branch line it belongs to (main first).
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
  for (let id = state.remote?.branches?.main; id && lane[id] === undefined; id = state.commits[id]?.parents[0]) lane[id] = next
  for (const id of ids) if (lane[id] === undefined) lane[id] = next
  return ids.map(id => ({ id, depth: depth[id], lane: Math.min(3, lane[id]), parents: state.commits[id].parents, message: state.commits[id].message }))
}

// What the bottom strip lists for a state: [text, colour] items for each area.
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

const names = state => Object.fromEntries(Object.keys(state.commits).map((id, i) => [id, 'C' + i]))

// canvas: the element to draw on. width/height: layout units (the drawing scales to the canvas pixels).
// Tall layouts (height > width * .8) stack the goal under your tree and the three areas as rows.
export function createGitView(canvas, { width = 1680, height = 700, header = true, emptyText = 'No repository yet: run git init' } = {}) {
  const ctx = canvas.getContext('2d')
  let W = width, H = height
  const shown = new Map()
  let model = null, motion = 0, flashText = null, flashUntil = 0, idle = 0, clock = 0, bannerShown = false
  const tall = () => H > W * .8

  function graphTargets(state, box, prefix) {
    const layout = layoutOf(state), label = names(state)
    const maxDepth = Math.max(0, ...layout.map(n => n.depth)), lanes = Math.max(1, ...layout.map(n => n.lane + 1))
    const dx = Math.min(190, (box.w - 150) / Math.max(1, maxDepth)), dy = Math.min(140, (box.h - 140) / lanes)
    const at = new Map(layout.map(n => [n.id, { x: box.x + 80 + n.depth * dx, y: box.y + 118 + n.lane * dy }]))
    const nodes = layout.map(n => ({ key: prefix + n.id, id: n.id, name: label[n.id], parents: n.parents, ...at.get(n.id) }))
    const tags = [], stack = new Map()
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
    const k = 1 - Math.exp(-dt * 9), before = s.x + s.y + s.scale
    s.x += (target.x - s.x) * k; s.y += (target.y - s.y) * k; s.scale += (1 - s.scale) * k
    motion = Math.max(motion, Math.abs(s.x + s.y + s.scale - before))
    return s
  }
  function pill(text, x, y, color, solid) {
    ctx.font = '700 22px ui-monospace, Consolas, monospace'
    const w = ctx.measureText(text).width + 22
    ctx.fillStyle = solid ? color : C.bg; ctx.strokeStyle = color; ctx.lineWidth = 3
    ctx.beginPath(); ctx.roundRect(x - w / 2, y - 15, w, 30, 15); ctx.fill(); ctx.stroke()
    ctx.fillStyle = solid ? C.bg : color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, x, y + 1)
  }
  function centered(text, box, size = 28) {
    ctx.fillStyle = C.dim; ctx.font = `600 ${size}px Inter, system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    ctx.fillText(text, box.x + box.w / 2, box.y + box.h / 2)
  }
  function drawGraph(state, box, prefix, dt, title, ghost) {
    ctx.fillStyle = ghost ? '#0f1a2c' : C.panel
    ctx.beginPath(); ctx.roundRect(box.x, box.y, box.w, box.h, 18); ctx.fill()
    ctx.fillStyle = ghost ? C.cyan : C.dim; ctx.font = '700 20px Inter, system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'top'
    ctx.fillText(title, box.x + 16, box.y + 12)
    if (!state.initialized) return centered(emptyText, box, 30)
    const { nodes, tags, at } = graphTargets(state, box, prefix)
    if (!nodes.length) centered(`Empty repository on ${state.head}: no commits yet`, box)
    const pos = new Map()
    for (const n of nodes) pos.set(n.id, ease(n.key, n, dt, n.parents.map(p => pos.get(p) || at.get(p)).find(Boolean)))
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
  function chips(title, items, x, y, w, color, empty, rows = 2) {
    ctx.fillStyle = C.dim; ctx.font = '700 19px Inter, system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'top'
    ctx.fillText(title, x, y)
    let cx = x, cy = y + 30
    ctx.font = '600 19px ui-monospace, Consolas, monospace'; ctx.textBaseline = 'middle'
    if (!items.length) { ctx.fillStyle = '#4c5870'; ctx.fillText(empty, x, cy + 14) }
    for (const [index, [text, c]] of items.entries()) {
      const tw = ctx.measureText(text).width + 22
      if (cx + tw > x + w) { cx = x; cy += 36 }
      if (cy > y + 30 + (rows - 1) * 36) { ctx.fillStyle = C.dim; ctx.fillText(`+${items.length - index} more`, cx, cy - 22); break }
      ctx.fillStyle = (c || color) + '33'; ctx.strokeStyle = c || color; ctx.lineWidth = 2
      ctx.beginPath(); ctx.roundRect(cx, cy, tw, 28, 8); ctx.fill(); ctx.stroke()
      ctx.fillStyle = C.ink; ctx.fillText(text, cx + 11, cy + 15)
      cx += tw + 8
    }
  }
  function banner(text, color, y) {
    ctx.font = '800 30px Manrope, system-ui, sans-serif'
    const w = Math.min(W - 40, ctx.measureText(text).width + 60)
    ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(W / 2 - w / 2, y, w, 50, 25); ctx.fill()
    ctx.fillStyle = C.bg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, W / 2, y + 26, W - 60)
  }

  function draw(dt) {
    motion = 0
    ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0)
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H)
    if (!model) return
    const { state, goal, title, areas, matches } = model
    let top = 16
    if (header) {
      ctx.fillStyle = '#121b30'; ctx.fillRect(0, 0, W, 64)
      ctx.fillStyle = C.amber; ctx.font = '800 30px Manrope, system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'
      ctx.fillText(title, 24, 33, W * .55)
      ctx.textAlign = 'right'; ctx.font = '700 24px ui-monospace, Consolas, monospace'
      ctx.fillStyle = state.initialized ? C.cyan : C.dim
      ctx.fillText(state.initialized ? `HEAD → ${state.head}` : 'not a repository', W - 24, 33)
      top = 78
    }
    const stripH = tall() ? 290 : 124
    const bottom = H - stripH - 14
    if (goal) {
      if (tall()) {
        const mid = top + (bottom - top) * .55
        drawGraph(state, { x: 16, y: top, w: W - 32, h: mid - top - 8 }, 'me:', dt, 'YOUR REPOSITORY')
        drawGraph(goal, { x: 16, y: mid, w: W - 32, h: bottom - mid }, 'goal:', dt, matches ? 'GOAL ✓ matches!' : 'GOAL: make yours look like this', true)
      } else {
        drawGraph(state, { x: 16, y: top, w: W * .58 - 24, h: bottom - top }, 'me:', dt, 'YOUR REPOSITORY')
        drawGraph(goal, { x: W * .58, y: top, w: W * .42 - 16, h: bottom - top }, 'goal:', dt, matches ? 'GOAL ✓ matches!' : 'GOAL', true)
      }
    } else drawGraph(state, { x: 16, y: top, w: W - 32, h: bottom - top }, 'me:', dt, 'YOUR REPOSITORY')
    const y = H - stripH
    ctx.fillStyle = C.panel; ctx.beginPath(); ctx.roundRect(16, y, W - 32, stripH - 14, 16); ctx.fill()
    if (tall()) {
      chips('📁 WORKING DIRECTORY (your folder)', areas.working, 34, y + 10, W - 68, C.amber, 'clean: nothing changed', 1)
      chips('📦 STAGING AREA (next commit)', areas.staged, 34, y + 104, W - 68, C.cyan, 'empty', 1)
      chips('🕒 LAST COMMIT', areas.last, 34, y + 198, W - 68, C.green, 'none yet', 1)
    } else {
      const third = (W - 64) / 3
      chips('📁 WORKING DIRECTORY', areas.working, 34, y + 12, third - 20, C.amber, 'clean')
      chips('📦 STAGING AREA (next commit)', areas.staged, 34 + third, y + 12, third - 20, C.cyan, 'empty')
      chips('🕒 LAST COMMIT', areas.last, 34 + third * 2, y + 12, third - 20, C.green, 'none yet')
    }
    if (state.merging) banner('MERGE CONFLICT: fix the file, then add and commit', C.red, top + 6)
    else if (flashText && performance.now() < flashUntil) banner(flashText, C.green, top + 6)
  }

  return {
    canvas,
    // model: { state, goal (or null), title, areas, matches }. message: a short headline shown for 2 seconds.
    show(next, message) {
      if (model && next.title !== model.title) shown.clear()
      model = next
      if (message) { flashText = message; flashUntil = performance.now() + 2200 }
      idle = 0
    },
    // Change the layout size (e.g. when the page switches between phone and desktop widths).
    resize(width, height) { if (width !== W || height !== H) { W = width; H = height; shown.clear(); idle = 0 } },
    // Call every animation frame; returns true when it drew (so 3D callers know to upload the texture).
    update(dt) {
      const bannerUp = Boolean(flashText) && performance.now() < flashUntil
      if (idle > .35 && bannerUp === bannerShown) return false
      clock += dt
      if (clock < 1 / 30) return false
      draw(Math.min(clock, .1))
      bannerShown = bannerUp
      idle = motion > .05 ? 0 : idle + clock
      clock = 0
      return true
    },
  }
}
