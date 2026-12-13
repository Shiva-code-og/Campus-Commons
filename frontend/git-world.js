// Git World: a 2D game view of a repository, built with Phaser 3.
// Commits are floating islands with crystals, history lines are bridges, branches are flags, and Gitto the robot
// stands where HEAD is. GitHub is a cloud; staging is a workshop with crates. All art is drawn in code (no assets).
import * as Phaser from '/vendor/phaser.js'

const W = 1280, H = 720
const COLORS = { you: 0x6d7cff, team: 0xff9466, merge: 0xb26bff, remote: 0x34d399, head: 0x6d7cff, bridge: 0x8b6b4a,
  untracked: 0xf87171, modified: 0xfacc15, staged: 0x4ade80, saved: 0xa78bfa }
const FONT = 'Manrope, Inter, "Segoe UI", sans-serif'

// --- Layout of the commit world (pure; also used for the blueprint) ---------------------------------------------
export function layoutOf(state) {
  const commits = state.commits
  const tips = Object.entries(state.branches).filter(([, id]) => id)
  const remoteTip = state.remote?.branches?.main || null
  const depth = {}
  const depthOf = id => depth[id] ??= commits[id].parents.length ? 1 + Math.max(...commits[id].parents.map(depthOf)) : 0
  const laneTips = [...tips.filter(([n]) => n === 'main'), ...tips.filter(([n]) => n !== 'main')].map(([, id]) => id)
  if (remoteTip) laneTips.push(remoteTip)
  const lane = {}, used = []
  laneTips.forEach((tip, index) => { let id = tip; while (id && lane[id] === undefined) { lane[id] = index; if (!used.includes(index)) used.push(index); id = commits[id].parents[0] } })
  let added = true
  while (added) { added = false; for (const id of Object.keys(lane)) for (const p of commits[id].parents) if (lane[p] === undefined) { lane[p] = lane[id]; added = true } }
  const nodes = Object.keys(lane).map(id => ({ id, depth: depthOf(id), row: used.indexOf(lane[id]), parents: commits[id].parents,
    author: commits[id].author, message: commits[id].message, merge: commits[id].parents.length > 1 }))
  const flags = {}
  for (const [name, id] of tips) (flags[id] ||= []).push({ name, head: name === state.head })
  if (remoteTip) (flags[remoteTip] ||= []).push({ name: 'origin/main', remote: true })
  return { nodes, flags }
}

// --- Tiny synthesised sound effects (no audio files) ------------------------------------------------------------
class Sound {
  constructor() { this.muted = localStorage.getItem('git-world-muted') === '1'; this.ctx = null }
  toggle() { this.muted = !this.muted; localStorage.setItem('git-world-muted', this.muted ? '1' : '0'); return this.muted }
  play(kind) {
    if (this.muted) return
    try {
      this.ctx ||= new AudioContext()
      const notes = { type: [[880, .03]], commit: [[523, .08], [784, .12]], branch: [[440, .07], [660, .1]], switch: [[392, .06], [523, .08]],
        merge: [[523, .08], [659, .08], [784, .14]], push: [[392, .06], [587, .06], [880, .12]], pull: [[880, .06], [587, .06], [392, .12]],
        error: [[196, .16]], conflict: [[233, .12], [196, .2]], stage: [[660, .05]], win: [[523, .1], [659, .1], [784, .1], [1046, .3]] }[kind] || [[600, .05]]
      let at = this.ctx.currentTime
      for (const [freq, length] of notes) {
        const osc = this.ctx.createOscillator(), gain = this.ctx.createGain()
        osc.type = kind === 'error' || kind === 'conflict' ? 'sawtooth' : 'triangle'
        osc.frequency.value = freq
        gain.gain.setValueAtTime(.0001, at); gain.gain.exponentialRampToValueAtTime(.09, at + .01); gain.gain.exponentialRampToValueAtTime(.0001, at + length)
        osc.connect(gain).connect(this.ctx.destination); osc.start(at); osc.stop(at + length + .02)
        at += length * .85
      }
    } catch { /* audio not available */ }
  }
}

// --- The scene -----------------------------------------------------------------------------------------------------
class WorldScene extends Phaser.Scene {
  constructor() { super('world') }

  create() {
    this.makeTextures()
    this.worldLayer = this.add.layer()
    this.hudLayer = this.add.layer()
    this.ui = this.cameras.add(0, 0, W, H)
    this.cameras.main.ignore(this.hudLayer)
    this.ui.ignore(this.worldLayer)

    // Sky, stars and far hills (fixed to the screen, drawn by the world camera so it sits behind everything).
    const sky = this.add.graphics().setScrollFactor(0)
    sky.fillGradientStyle(0x0b1026, 0x0b1026, 0x24285c, 0x3b2a63, 1)
    sky.fillRect(-W * 1.5, -H * 1.5, W * 4, H * 4)
    this.worldLayer.add(sky)
    for (let i = 0; i < 90; i++) {
      const star = this.add.image(Phaser.Math.Between(-W, W * 2), Phaser.Math.Between(-H, H * 1.5), 'spark').setScrollFactor(.15)
        .setScale(Phaser.Math.FloatBetween(.15, .45)).setAlpha(Phaser.Math.FloatBetween(.3, .9))
      this.tweens.add({ targets: star, alpha: .15, duration: Phaser.Math.Between(1200, 3200), yoyo: true, repeat: -1, delay: Phaser.Math.Between(0, 2000) })
      this.worldLayer.add(star)
    }
    const hills = this.add.graphics().setScrollFactor(.35)
    hills.fillStyle(0x1b1f4a, 1)
    for (let x = -1400; x < 3600; x += 260) hills.fillEllipse(x, 760, 520, 260)
    this.worldLayer.add(hills)

    this.bridges = this.add.graphics()
    this.worldLayer.add(this.bridges)
    this.islands = new Map()
    this.flags = new Map()
    this.gitto = this.makeGitto()
    this.worldLayer.add(this.gitto)
    this.burst = this.add.particles(0, 0, 'spark', { speed: { min: 80, max: 260 }, lifespan: 700, scale: { start: .7, end: 0 }, quantity: 24, emitting: false, blendMode: 'ADD' })
    this.worldLayer.add(this.burst)

    // HUD: GitHub cloud, workshop, blueprint, toasts, confetti.
    this.cloud = this.makeCloud()
    this.hudLayer.add(this.cloud)
    this.workshop = this.add.container(0, 0)
    this.hudLayer.add(this.workshop)
    this.blueprint = this.add.container(0, 0).setVisible(false)
    this.hudLayer.add(this.blueprint)
    this.toastText = this.add.text(W / 2, 120, '', { fontFamily: FONT, fontSize: '34px', fontStyle: '800', color: '#ffffff', stroke: '#1b1f4a', strokeThickness: 8 }).setOrigin(.5).setAlpha(0)
    this.hudLayer.add(this.toastText)
    this.confetti = this.add.particles(0, 0, 'confetti', { x: { min: 0, max: W }, y: -20, speedY: { min: 180, max: 360 }, speedX: { min: -60, max: 60 },
      rotate: { min: 0, max: 360 }, lifespan: 3200, quantity: 6, frequency: 30, emitting: false,
      tint: [0x6d7cff, 0xff9466, 0x4ade80, 0xfacc15, 0xf472b6] })
    this.hudLayer.add(this.confetti)
    this.game.events.emit('world-ready', this)
  }

  makeTextures() {
    const g = this.make.graphics({ x: 0, y: 0, add: false })
    // Floating island: grass top, rocky underside.
    g.fillStyle(0x3b2f4f, 1); g.fillTriangle(10, 30, 120, 30, 65, 104)
    g.fillStyle(0x52406b, 1); g.fillTriangle(24, 30, 106, 30, 65, 86)
    g.fillStyle(0x2f9e6e, 1); g.fillEllipse(65, 30, 128, 38)
    g.fillStyle(0x4ade80, 1); g.fillEllipse(65, 25, 118, 26)
    g.fillStyle(0x86efac, .6); g.fillEllipse(48, 20, 50, 8)
    g.generateTexture('island', 130, 108); g.clear()
    // Crystal.
    g.fillStyle(0xffffff, 1); g.fillPoints([{ x: 18, y: 0 }, { x: 36, y: 22 }, { x: 18, y: 56 }, { x: 0, y: 22 }], true)
    g.fillStyle(0xffffff, .55); g.fillPoints([{ x: 18, y: 0 }, { x: 36, y: 22 }, { x: 18, y: 22 }], true)
    g.generateTexture('crystal', 36, 56); g.clear()
    g.fillStyle(0xffffff, 1); g.fillCircle(8, 8, 8); g.generateTexture('spark', 16, 16); g.clear()
    g.fillStyle(0xffffff, 1); g.fillRect(0, 0, 10, 6); g.generateTexture('confetti', 10, 6); g.clear()
    // Glow.
    for (let r = 40; r > 0; r -= 4) { g.fillStyle(0xffffff, .025); g.fillCircle(40, 40, r) }
    g.generateTexture('glow', 80, 80); g.clear()
    // Crate.
    g.fillStyle(0xffffff, 1); g.fillRoundedRect(0, 0, 44, 36, 6)
    g.lineStyle(3, 0x000000, .18); g.strokeRoundedRect(2, 2, 40, 32, 5); g.lineBetween(4, 4, 40, 32); g.lineBetween(40, 4, 4, 32)
    g.generateTexture('crate', 44, 36); g.clear()
    g.destroy()
  }

  makeGitto() {
    const body = this.add.graphics()
    body.fillStyle(0x000000, .25); body.fillEllipse(0, 34, 46, 10)
    body.fillStyle(0xe5e7ff, 1); body.fillRoundedRect(-20, -18, 40, 44, 14)
    body.fillStyle(0x1e2350, 1); body.fillRoundedRect(-15, -10, 30, 18, 8)
    body.fillStyle(0x6ee7ff, 1); body.fillCircle(-7, -1, 4); body.fillCircle(7, -1, 4)
    body.fillStyle(0xe5e7ff, 1); body.fillRect(-2, -30, 4, 12)
    body.fillStyle(0xff9466, 1); body.fillCircle(0, -32, 5)
    body.fillStyle(0xc7cbff, 1); body.fillRoundedRect(-14, 22, 10, 10, 4); body.fillRoundedRect(4, 22, 10, 10, 4)
    const name = this.add.text(0, -54, '', { fontFamily: FONT, fontSize: '13px', fontStyle: '700', color: '#ffffff', backgroundColor: '#6d7cffcc', padding: { x: 6, y: 2 } }).setOrigin(.5)
    const bubble = this.add.text(0, -86, '', { fontFamily: FONT, fontSize: '15px', fontStyle: '700', color: '#1b1f4a', backgroundColor: '#ffffff', padding: { x: 10, y: 6 } }).setOrigin(.5).setAlpha(0)
    const gitto = this.add.container(-200, 300, [body, name, bubble]).setDepth(20)
    gitto.label = name
    gitto.bubble = bubble
    this.tweens.add({ targets: body, y: -4, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' })
    return gitto
  }

  makeCloud() {
    const c = this.add.container(W - 160, 150)
    const g = this.add.graphics()
    g.fillStyle(0xffffff, .95)
    for (const [x, y, r] of [[-60, 10, 34], [-20, -8, 44], [30, 0, 40], [70, 14, 30], [0, 22, 36], [-40, 26, 28], [44, 28, 28]]) g.fillCircle(x, y, r)
    const title = this.add.text(4, -2, 'GitHub', { fontFamily: FONT, fontSize: '18px', fontStyle: '800', color: '#1b1f4a' }).setOrigin(.5)
    const detail = this.add.text(4, 22, 'not connected', { fontFamily: FONT, fontSize: '12px', fontStyle: '600', color: '#5a6072' }).setOrigin(.5)
    c.add([g, title, detail])
    c.detail = detail
    this.tweens.add({ targets: c, y: 158, duration: 2400, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' })
    return c.setAlpha(.35)
  }

  islandPos(node) { return { x: 200 + node.depth * 200, y: 340 + node.row * 170 } }

  // Rebuild/animate the world from a repository state. `prev` is the state before the last command.
  render(state, prev, options = {}) {
    const { nodes, flags } = layoutOf(state)
    const byId = new Map(nodes.map(node => [node.id, node]))
    const fresh = nodes.filter(node => !this.islands.has(node.id))
    // Islands: move existing, raise new ones.
    for (const [id, island] of this.islands) if (!byId.has(id)) { island.destroy(); this.islands.delete(id) }
    nodes.forEach(node => {
      const { x, y } = this.islandPos(node)
      const tint = node.merge ? COLORS.merge : node.author === 'You' ? COLORS.you : COLORS.team
      let island = this.islands.get(node.id)
      if (!island) {
        const glow = this.add.image(16, -30, 'glow').setTint(tint).setScale(1.6).setBlendMode('ADD')
        const rock = this.add.image(0, 0, 'island')
        const crystal = this.add.image(16, -34, 'crystal').setTint(tint)
        const id = this.add.text(0, 50, node.id.slice(0, 4), { fontFamily: 'ui-monospace, Consolas, monospace', fontSize: '13px', color: '#c7cbff' }).setOrigin(.5)
        island = this.add.container(x, y + 140, [glow, rock, crystal, id]).setAlpha(0).setScale(.4)
        island.crystal = crystal
        this.worldLayer.add(island)
        this.islands.set(node.id, island)
        this.tweens.add({ targets: crystal, y: -40, duration: 1600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' })
        const delay = options.instant ? 0 : 120 + fresh.indexOf(node) * 160
        this.tweens.add({ targets: island, y, alpha: 1, scale: 1, duration: options.instant ? 0 : 650, delay, ease: 'Back.easeOut',
          onComplete: () => { if (!options.instant) this.burst.explode(26, x, y - 34) } })
      } else this.tweens.add({ targets: island, x, y, duration: 500, ease: 'Sine.easeInOut' })
      island.target = { x, y }
    })
    // Bridges (redrawn after islands settle).
    this.time.delayedCall(options.instant ? 0 : 160, () => this.drawBridges(nodes))
    // Flags.
    for (const flag of this.flags.values()) flag.destroy()
    this.flags.clear()
    for (const [id, list] of Object.entries(flags)) {
      const node = byId.get(id); if (!node) continue
      const { x, y } = this.islandPos(node)
      list.forEach((flag, index) => {
        const color = flag.remote ? COLORS.remote : flag.head ? COLORS.head : 0xe5e7ff
        const pole = this.add.graphics()
        pole.fillStyle(0xd1d5db, 1); pole.fillRect(0, -64, 3, 64)
        pole.fillStyle(color, 1); pole.fillTriangle(3, -64, 34, -54, 3, -44)
        const label = this.add.text(10, -88, flag.name, { fontFamily: FONT, fontSize: '14px', fontStyle: '800', color: flag.remote ? '#064e3b' : flag.head ? '#ffffff' : '#1b1f4a',
          backgroundColor: flag.remote ? '#a7f3d0' : flag.head ? '#6d7cff' : '#e5e7ff', padding: { x: 7, y: 3 } }).setOrigin(.5, 1)
        const container = this.add.container(x + 34 + index * 18, y - 12 - index * 26, [pole, label]).setDepth(10)
        this.worldLayer.add(container)
        this.flags.set(id + flag.name, container)
        if (prev && !this.knownFlag?.has(id + flag.name) && !options.instant) {
          container.y -= 60; container.alpha = 0
          this.tweens.add({ targets: container, y: container.y + 60, alpha: 1, duration: 500, ease: 'Bounce.easeOut' })
        }
      })
    }
    this.knownFlag = new Set(this.flags.keys())
    // Gitto stands on the HEAD island.
    const headId = state.branches[state.head]
    const headNode = headId && byId.get(headId)
    const spot = headNode ? this.islandPos(headNode) : { x: 200, y: 340 }
    this.gitto.label.setText(state.initialized ? 'HEAD' : 'no repo yet')
    const goal = { x: spot.x - 34, y: spot.y - 30 }
    if (options.instant || !prev) this.gitto.setPosition(goal.x, goal.y)
    else if (Math.hypot(goal.x - this.gitto.x, goal.y - this.gitto.y) > 4) {
      const startY = this.gitto.y
      this.tweens.add({ targets: this.gitto, x: goal.x, duration: 650, ease: 'Sine.easeInOut', delay: fresh.length ? 380 : 0 })
      this.tweens.addCounter({ from: 0, to: 1, duration: 650, delay: fresh.length ? 380 : 0, onUpdate: t => {
        const v = t.getValue(); this.gitto.y = Phaser.Math.Linear(startY, goal.y, v) - Math.sin(v * Math.PI) * 90 } })
    }
    if (options.showWorkshop) this.drawWorkshop(state, prev, options)
    else this.workshop.removeAll(true)
    this.cameraTo(nodes, spot, options.instant)
    this.updateCloud(state)
  }

  drawBridges(nodes) {
    const g = this.bridges.clear()
    const byId = new Map(nodes.map(node => [node.id, node]))
    for (const node of nodes) for (const parentId of node.parents) {
      const parent = byId.get(parentId); if (!parent) continue
      const a = this.islandPos(parent), b = this.islandPos(node)
      const curve = new Phaser.Curves.CubicBezier(new Phaser.Math.Vector2(a.x + 40, a.y + 8), new Phaser.Math.Vector2(a.x + 110, a.y + 8),
        new Phaser.Math.Vector2(b.x - 110, b.y + 8), new Phaser.Math.Vector2(b.x - 40, b.y + 8))
      const points = curve.getPoints(28)
      g.lineStyle(14, 0x2b1d14, .7); g.strokePoints(points)
      g.lineStyle(9, node.merge ? 0xa98bd9 : COLORS.bridge, 1); g.strokePoints(points)
      g.lineStyle(2, 0x000000, .25)
      for (let i = 2; i < points.length - 1; i += 3) g.lineBetween(points[i].x, points[i].y - 5, points[i].x, points[i].y + 5)
    }
  }

  cameraTo(nodes, spot, instant) {
    const cam = this.cameras.main
    const xs = nodes.map(node => this.islandPos(node).x), ys = nodes.map(node => this.islandPos(node).y)
    const span = { w: (Math.max(...xs, spot.x) - Math.min(...xs, spot.x)) + 420, h: (Math.max(...ys, spot.y) - Math.min(...ys, spot.y)) + 420 }
    const usable = { w: W, h: this.workshop.length ? H - 200 : H - 60 }
    const zoom = Phaser.Math.Clamp(Math.min(usable.w / span.w, usable.h / span.h), .5, 1)
    const cx = xs.length ? (Math.max(...xs) + Math.min(...xs)) / 2 : spot.x
    const cy = (ys.length ? (Math.max(...ys) + Math.min(...ys)) / 2 : spot.y) + (this.workshop.length ? 60 : 0) - 20
    if (instant) { cam.setZoom(zoom); cam.centerOn(cx, cy) }
    else { cam.zoomTo(zoom, 600, 'Sine.easeInOut'); cam.pan(cx, cy, 700, 'Sine.easeInOut') }
  }

  updateCloud(state) {
    const connected = Boolean(state.remotes?.origin)
    this.cloud.setAlpha(connected ? 1 : .35)
    const tip = state.remote?.branches?.main
    this.cloud.detail.setText(!connected ? 'not connected' : tip ? `origin/main · ${tip.slice(0, 4)}` : 'connected · empty')
  }

  drawWorkshop(state, prev, options) {
    const old = new Map((this.crates || []).map(crate => [crate.key, { x: crate.x, y: crate.y }]))
    this.workshop.removeAll(true)
    this.crates = []
    const top = H - 178
    const panel = this.add.graphics()
    panel.fillStyle(0x0b1026, .82); panel.fillRoundedRect(16, top, W - 32, 164, 18)
    panel.lineStyle(2, 0x6d7cff, .35); panel.strokeRoundedRect(16, top, W - 32, 164, 18)
    this.workshop.add(panel)
    const zones = [['📁 Your folder', 'working tree', 40], ['📋 Staging dock', 'git add →', 460], ['🗄️ Vault', 'git commit →', 880]]
    const zoneW = 360
    for (const [title, hint, x] of zones) {
      const box = this.add.graphics()
      box.fillStyle(0xffffff, .06); box.fillRoundedRect(x, top + 14, zoneW, 136, 14)
      this.workshop.add(box)
      this.workshop.add(this.add.text(x + 14, top + 24, title, { fontFamily: FONT, fontSize: '16px', fontStyle: '800', color: '#ffffff' }))
      this.workshop.add(this.add.text(x + zoneW - 14, top + 26, hint, { fontFamily: 'ui-monospace, Consolas, monospace', fontSize: '12px', color: '#a5b4fc' }).setOrigin(1, 0))
    }
    if (!state.initialized) {
      this.workshop.add(this.add.text(W / 2, top + 100, 'Not a Git repository yet: type  git init', { fontFamily: FONT, fontSize: '16px', color: '#c7cbff' }).setOrigin(.5))
    }
    const status = options.status
    const place = (key, name, kind, zoneX, index, conflict) => {
      const x = zoneX + 40 + (index % 4) * 84, y = top + 80 + Math.floor(index / 4) * 44
      const crate = this.add.image(0, 0, 'crate').setTint(conflict ? 0xff3b3b : COLORS[kind])
      const text = this.add.text(0, 26, name.length > 11 ? name.slice(0, 10) + '…' : name, { fontFamily: 'ui-monospace, Consolas, monospace', fontSize: '11px', color: '#e5e7ff' }).setOrigin(.5, 0)
      const from = old.get(key)
      const container = this.add.container(from?.x ?? x, from?.y ?? y, [crate, text])
      container.key = key
      this.workshop.add(container)
      this.crates.push(container)
      if (from && (from.x !== x || from.y !== y)) this.tweens.add({ targets: container, x, y, duration: 550, ease: 'Back.easeOut' })
      else if (!from && !options.instant) { container.setScale(0); this.tweens.add({ targets: container, scale: 1, duration: 350, ease: 'Back.easeOut' }) }
      else container.setPosition(x, y)
      if (conflict) this.tweens.add({ targets: crate, x: { from: -3, to: 3 }, duration: 60, yoyo: true, repeat: -1 })
    }
    if (status) {
      const conflicted = name => String(state.files[name] || '').includes('<<<<<<<')
      Object.keys(state.files).sort().forEach((name, i) => {
        const kind = status.untracked.includes(name) ? 'untracked' : status.unstaged.some(([, n]) => n === name) ? 'modified' : status.staged.some(([, n]) => n === name) ? 'staged' : 'saved'
        place('folder:' + name, name, kind === 'saved' ? 'saved' : kind, 40, i, conflicted(name))
      })
      status.staged.forEach(([, name], i) => place('dock:' + name, name, 'staged', 460, i))
      Object.keys(status.headTree).sort().forEach((name, i) => place('vault:' + name, name, 'saved', 880, i))
    }
  }

  say(text, tone = 'good') {
    const bubble = this.gitto.bubble
    bubble.setText(text).setColor(tone === 'bad' ? '#b91c1c' : '#1b1f4a')
    this.tweens.killTweensOf(bubble)
    bubble.setAlpha(0).setScale(.6).setY(-80)
    this.tweens.add({ targets: bubble, alpha: 1, scale: 1, y: -92, duration: 260, ease: 'Back.easeOut' })
    this.tweens.add({ targets: bubble, alpha: 0, delay: 2200, duration: 400 })
  }

  shake() { this.cameras.main.shake(320, .008); this.cameras.main.flash(220, 255, 60, 60) }

  // Crystals fly between the HEAD island and the GitHub cloud (push = up, pull = down).
  fly(up, count = 3) {
    const cam = this.cameras.main
    const sx = (this.gitto.x - cam.worldView.x) * cam.zoom, sy = (this.gitto.y - cam.worldView.y) * cam.zoom
    for (let i = 0; i < count; i++) {
      const crystal = this.add.image(up ? sx : this.cloud.x, up ? sy : this.cloud.y + 20, 'crystal').setTint(up ? COLORS.you : COLORS.team).setScale(.7)
      this.hudLayer.add(crystal)
      this.tweens.add({ targets: crystal, x: up ? this.cloud.x + Phaser.Math.Between(-40, 40) : sx, y: up ? this.cloud.y : sy, scale: .3, alpha: { from: 1, to: .2 },
        angle: 360, duration: 900, delay: i * 140, ease: 'Cubic.easeInOut', onComplete: () => crystal.destroy() })
    }
    this.tweens.add({ targets: this.cloud, scale: 1.12, duration: 160, yoyo: true, delay: up ? 900 : 0 })
  }

  toast(text) {
    this.toastText.setText(text).setScale(.4).setAlpha(1)
    this.tweens.add({ targets: this.toastText, scale: 1, duration: 500, ease: 'Back.easeOut' })
    this.tweens.add({ targets: this.toastText, alpha: 0, delay: 2400, duration: 600 })
  }

  celebrate() {
    this.confetti.start()
    this.time.delayedCall(1600, () => this.confetti.stop())
    this.toast('LEVEL CLEAR! ✨')
    this.burst.explode(60, this.gitto.x, this.gitto.y)
  }

  // Challenge blueprint: the goal tree as a small hologram panel.
  showBlueprint(target) {
    const { nodes, flags } = layoutOf(target)
    const c = this.blueprint.removeAll(true).setVisible(true)
    const maxDepth = Math.max(0, ...nodes.map(n => n.depth)), maxRow = Math.max(0, ...nodes.map(n => n.row))
    const w = Math.max(260, 90 + maxDepth * 70), h = 96 + maxRow * 52
    const x0 = W / 2 - w / 2, y0 = 16
    const g = this.add.graphics()
    g.fillStyle(0x7c3aed, .22); g.fillRoundedRect(x0, y0, w, h, 14)
    g.lineStyle(2, 0xc4b5fd, .9); g.strokeRoundedRect(x0, y0, w, h, 14)
    const pos = n => ({ x: x0 + 40 + n.depth * 70, y: y0 + 54 + n.row * 52 })
    const byId = new Map(nodes.map(n => [n.id, n]))
    g.lineStyle(4, 0xc4b5fd, .9)
    for (const n of nodes) for (const p of n.parents) if (byId.has(p)) { const a = pos(byId.get(p)), b = pos(n); g.lineBetween(a.x, a.y, b.x, b.y) }
    for (const n of nodes) { const p = pos(n); g.fillStyle(n.merge ? 0xe9d5ff : 0xffffff, 1); g.fillCircle(p.x, p.y, 9) }
    c.add(g)
    c.add(this.add.text(x0 + 12, y0 + 8, '🎯 BLUEPRINT · build this', { fontFamily: FONT, fontSize: '12px', fontStyle: '800', color: '#ede9fe' }))
    for (const [id, list] of Object.entries(flags)) {
      const n = byId.get(id); if (!n) continue
      const p = pos(n)
      c.add(this.add.text(p.x, p.y - 14, list.map(f => f.head ? `HEAD→${f.name}` : f.name).join(' · '),
        { fontFamily: FONT, fontSize: '11px', fontStyle: '800', color: '#ffffff', backgroundColor: '#7c3aedcc', padding: { x: 4, y: 1 } }).setOrigin(.5, 1))
    }
    this.tweens.add({ targets: c, alpha: { from: .75, to: 1 }, duration: 1200, yoyo: true, repeat: -1 })
  }
}

// --- Public API ------------------------------------------------------------------------------------------------------
export function createWorld(parent) {
  const sound = new Sound()
  return new Promise(resolve => {
    const game = new Phaser.Game({
      type: Phaser.AUTO, parent, width: W, height: H, backgroundColor: '#0b1026', transparent: false,
      scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH }, audio: { noAudio: true },
      render: { antialias: true, roundPixels: false }, banner: false, scene: WorldScene,
    })
    game.events.once('world-ready', scene => resolve({
      sound,
      render: (state, prev, options) => scene.render(state, prev, options),
      say: (text, tone) => scene.say(text, tone),
      shake: () => scene.shake(),
      fly: up => scene.fly(up),
      toast: text => scene.toast(text),
      celebrate: () => scene.celebrate(),
      blueprint: target => scene.showBlueprint(target),
      destroy: () => game.destroy(true),
    }))
  })
}
