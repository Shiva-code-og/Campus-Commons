// Git Rush: learn a Git workflow, then survive the walls. Each approaching wall has one passage per lane, each
// labelled with a command; run through the one that does the next step. The simulated repository behind the
// game (git-lab-client.js) decides what is right, so the game teaches real Git behaviour, not memorised strings.
//
// Flow: levels → learn (no timer) → 3-2-1 → walls → results. Wrong passages stay shut: you bounce off, lose a
// life, and see what that command really does and what Git said. Then the same step comes back.
import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'
import { gitQuest } from '../git-lab-client.js'
import { createGitView, areasOf } from '../git-view.js'
import { LEVELS, MODES, ENVS, DOES, createRun, judge, optionsFor, iconOf, subOf, starsFor, piecesOf, pieceOptions, scorePieces, DAILY, hashText } from './levels.js'
import { createPieceRow } from './pieces.js'
import { createRace, seededRandom } from './race.js'
import { createArena, LANE } from './arena.js'
import { createWall, laneX } from './wall.js'
import { createHuman, OUTFITS } from './human.js'
import { createRunner } from './runner.js'
import { loadAssets } from './assets.js'
import { createEffects } from './effects.js'
import { createChain } from './chain.js'
import { createSound } from './sound.js'
import { ironDoor, skyMaterial } from './textures.js'

// Final look: a gentle vignette, a touch more contrast and warmth (applied after tone mapping).
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, strength: { value: 1 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float strength; varying vec2 vUv;
    void main(){ vec4 c = texture2D(tDiffuse, vUv); vec3 col = c.rgb;
      float l = dot(col, vec3(.299, .587, .114)); col = mix(vec3(l), col, 1.08);
      col = (col - .5) * 1.06 + .5; col *= vec3(1.03, 1.0, .96);
      vec2 d = vUv - .5; float v = smoothstep(.85, .25, length(d * vec2(1.1, 1.0)));
      col *= mix(1.0, .55 + .45 * v, strength);
      gl_FragColor = vec4(clamp(col, 0., 1.), c.a); }`,
}

const { Git } = gitQuest
const SPAWN = 46
const esc = text => String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const HEART = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7.5-4.6-9.6-9.3A5.4 5.4 0 0 1 12 5.9a5.4 5.4 0 0 1 9.6 5.8C19.5 16.4 12 21 12 21z"/></svg>'
// Git settings are not part of the commit graph, so they get their own line under it.
const configLine = state => `<span>⚙ git config</span> ${state.config.name ? `user.name=<b>${esc(state.config.name)}</b>` : '<i>user.name not set</i>'} · ${state.config.email ? `user.email=<b>${esc(state.config.email)}</b>` : '<i>user.email not set</i>'}`
const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l2.8 5.8 6.3.9-4.6 4.4 1.1 6.3L12 17.2l-5.6 3 1.1-6.3L2.9 9.5l6.3-.9z"/></svg>'

export async function startRush({ root, api, notify, session }) {
  const touch = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches
  // Models made in Blender. If they fail to load, the game still runs with the code-built versions.
  const loadingLabel = root.querySelector('.gr-loading span')
  let assets = null
  try { assets = await loadAssets(f => { if (loadingLabel) loadingLabel.textContent = `Loading the arena… ${Math.round(f * 100)}%` }) }
  catch (error) { console.warn('Git Rush models did not load; using simple shapes.', error) }
  root.innerHTML = `<div class="gr" id="gr" tabindex="-1">
    <canvas class="gr-canvas" id="gr-canvas"></canvas>
    <div class="gr-hud" id="gr-hud" hidden>
      <div class="gr-top">
        <div class="gr-mission"><small id="gr-level"></small><b id="gr-task"></b><span class="gr-story" id="gr-story" hidden></span></div>
        <div class="gr-stats"><span class="gr-lives" id="gr-lives"></span>
          <span class="gr-score"><b id="gr-score">0</b><small>score</small></span>
          <span class="gr-combo" id="gr-combo" hidden></span>
          <button type="button" class="gr-icon-btn" id="gr-pause-btn" aria-label="Pause (Esc)" title="Pause (Esc)"><svg viewBox="0 0 24 24"><path d="M7 4h3v16H7zM14 4h3v16h-3z"/></svg></button></div>
      </div>
      <ol class="gr-walls" id="gr-walls" aria-label="Walls in this level"></ol>
      <div class="gr-build" id="gr-build" hidden aria-live="polite"></div>
      <div class="gr-race" id="gr-race" hidden></div>
      <div class="gr-callout" id="gr-callout" aria-hidden="true"></div>
      <div class="gr-hint" id="gr-hint" hidden>${touch ? 'Swipe, tap a lane, or use ◀ ▶' : '<kbd>A</kbd> <kbd>D</kbd> / <kbd>◀</kbd> <kbd>▶</kbd> change lane · <kbd>1</kbd>–<kbd>4</kbd> jump to a lane'}</div>
      <div class="gr-repo" id="gr-repo"><canvas id="gr-repo-canvas"></canvas><footer id="gr-config"></footer></div>
      <ol class="gr-lanes" id="gr-lanes" aria-label="Passages, left to right"></ol>
      <div class="gr-touch" id="gr-touch"${touch ? '' : ' hidden'}><button type="button" id="gr-left" aria-label="Move left">◀</button><button type="button" id="gr-right" aria-label="Move right">▶</button></div>
      <button type="button" class="gr-go" id="gr-go" hidden>Run through ▶<small>Space</small></button>
      <div class="gr-pop" id="gr-pop" aria-live="polite"></div>
      <div class="gr-count" id="gr-count" hidden></div>
      <div class="gr-title" id="gr-title" hidden></div>
    </div>
    <div class="gr-screen" id="gr-screen"></div>
  </div>`
  const $ = id => root.querySelector('#' + id)
  const shell = $('gr'), canvas = $('gr-canvas'), screen = $('gr-screen')

  // ---------------------------------------------------------------------------------------------------------
  // Rendering setup and graphics presets.
  // ---------------------------------------------------------------------------------------------------------
  const presetOf = () => localStorage.getItem('git-rush-gfx') || (touch || innerWidth < 760 ? 'low' : 'medium')
  let preset = presetOf()
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: preset !== 'low', powerPreference: 'high-performance' })
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  renderer.shadowMap.enabled = preset !== 'low'
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  let pixelRatio = Math.min(devicePixelRatio || 1, { low: 1, medium: 1.5, high: 2 }[preset])
  renderer.setPixelRatio(pixelRatio)
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(58, 1, .1, 900)
  const arena = createArena(scene, { quality: preset, props: assets?.props })
  const doorTex = ironDoor(256)
  const textures = { ...arena.textures, props: assets?.props, door: { color: new THREE.CanvasTexture(doorTex.color), bump: new THREE.CanvasTexture(doorTex.bump) } }
  textures.door.color.colorSpace = THREE.SRGBColorSpace
  const effects = createEffects(scene, { glowTex: arena.textures.glow, quality: preset })
  // Image-based lighting: a small warm sky with a glowing lava floor, prefiltered once, so metal and stone pick
  // up soft reflections and bounce light.
  const pmrem = new THREE.PMREMGenerator(renderer)
  const envScene = new THREE.Scene()
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 24, 12), skyMaterial('#5a3a32', '#d07040')))
  const envLava = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshBasicMaterial({ color: '#ff5a10' }))
  envLava.rotation.x = -Math.PI / 2; envLava.position.y = -20; envScene.add(envLava)
  const envMap = pmrem.fromScene(envScene, .04).texture
  scene.environment = envMap
  scene.environmentIntensity = .55
  envScene.traverse(o => { o.geometry?.dispose(); o.material?.dispose() })
  let composer = null, grade = null
  if (preset !== 'low') {
    composer = new EffectComposer(renderer)
    composer.addPass(new RenderPass(scene, camera))
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(512, 512), preset === 'high' ? .6 : .5, .6, .78))
    composer.addPass(new OutputPass())
    grade = new ShaderPass(GradeShader)
    composer.addPass(grade)
  }
  let baseFov = 56
  const resize = () => {
    const w = shell.clientWidth, h = shell.clientHeight
    if (!w || !h) return
    renderer.setSize(w, h, false)
    composer?.setSize(w, h)
    camera.aspect = w / h
    baseFov = camera.fov = w / h < 1 ? 78 : w / h < 1.4 ? 66 : 56
    camera.updateProjectionMatrix()
    sizeRepo()
  }
  const observer = new ResizeObserver(resize)

  // ---------------------------------------------------------------------------------------------------------
  // Players and chain.
  // ---------------------------------------------------------------------------------------------------------
  const sound = createSound()
  const players = []
  let chain = null
  function setPlayers(count) {
    for (const p of players) { scene.remove(p.human.root); p.human.dispose() }
    players.length = 0
    chain?.dispose()
    for (let i = 0; i < count; i++) {
      const human = assets ? createRunner(assets.runner, OUTFITS[i]) : createHuman(OUTFITS[i])
      human.root.rotation.y = Math.PI
      scene.add(human.root)
      players.push({ human, lane: 0, x: 0, z: count === 1 ? 0 : i === 0 ? -.4 : .8 })
    }
    const link = assets ? { linkGeometry: assets.props.geometryOf('ChainLink'), linkMaterial: assets.props.materials.IronP } : {}
    chain = count === 2 ? createChain(scene, { links: 58, length: .16, ...link }) : createChain(scene, { links: 20, length: .16, ...link })
  }
  setPlayers(1)
  // A soft glowing strip on the floor ahead of the runner: the lane you are heading down.
  const laneGlowTex = (() => {
    const c = document.createElement('canvas'); c.width = 64; c.height = 256
    const g = c.getContext('2d'), v = g.createLinearGradient(0, 256, 0, 0)
    v.addColorStop(0, 'rgba(255,190,90,.75)'); v.addColorStop(1, 'rgba(255,190,90,0)')
    g.fillStyle = v; g.fillRect(0, 0, 64, 256)
    const h = g.createLinearGradient(0, 0, 64, 0); h.addColorStop(0, 'rgba(0,0,0,1)'); h.addColorStop(.12, 'rgba(0,0,0,0)'); h.addColorStop(.88, 'rgba(0,0,0,0)'); h.addColorStop(1, 'rgba(0,0,0,1)')
    g.globalCompositeOperation = 'destination-out'; g.fillStyle = h; g.fillRect(0, 0, 64, 256)
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t
  })()
  const laneGlow = new THREE.Mesh(new THREE.PlaneGeometry(LANE * .92, 26).rotateX(-Math.PI / 2).translate(0, .02, -12.5),
    new THREE.MeshBasicMaterial({ map: laneGlowTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }))
  scene.add(laneGlow)

  // ---------------------------------------------------------------------------------------------------------
  // Game state.
  // ---------------------------------------------------------------------------------------------------------
  let progress = await api('git-rush').catch(() => ({ levels: {}, endless: 0, mastery: {} }))
  const game = {
    state: 'menu', level: LEVELS[0], mode: localStorage.getItem('git-rush-mode') || 'easy', count: 1,
    run: null, picks: [], wall: null, wallState: 'none', correct: [], wallsCleared: 0,
    gap: 0, timer: 0, floor: 0, shake: 0, lanes: 3, locked: false, saved: null, phase: 'walls', build: null, rows: [], row: null, race: null, attempts: {}, slow: 0, fireworks: 0, intro: 0,
  }
  if (!MODES[game.mode] || game.mode === 'endless') game.mode = 'easy'
  const unlocked = index => index === 0 || Boolean(progress.levels?.[LEVELS[index - 1].id])

  // One running pace for the whole level: the build run and the walls use the same speed. Walls stand still on
  // the bridge and the runner runs at them; each wall appears far enough away (pace × reading time) to read it.
  const runSpeed = () => {
    const mode = game.runMode === 'endless' ? 'medium' : game.runMode
    const base = BUILD[mode]?.speed || 9
    return game.runMode === 'endless' ? Math.min(base + 5, base + game.wallsCleared * .1) : base
  }
  const wallSpeed = () => runSpeed()
  const lockDistance = () => Math.max(2.6, wallSpeed() * .55)

  // ---------------------------------------------------------------------------------------------------------
  // Repository panel (bottom left of the HUD).
  // ---------------------------------------------------------------------------------------------------------
  const repoCanvas = $('gr-repo-canvas'), repoView = createGitView(repoCanvas, { width: 1000, height: 640, header: false, emptyText: 'Not a Git repository yet' })
  function sizeRepo() {
    const box = $('gr-repo'), w = box.clientWidth || 300, h = Math.round(w * .64), dpr = Math.min(2, devicePixelRatio || 1)
    repoCanvas.width = Math.round(w * dpr); repoCanvas.height = Math.round(h * dpr); repoCanvas.style.height = h + 'px'
    if (game.run) showRepo()
  }
  function showRepo(message = null) {
    const state = game.run.state
    repoView.show({ state, goal: null, title: '', areas: areasOf(state, Git), matches: false }, message)
    $('gr-config').innerHTML = configLine(state)
  }

  // ---------------------------------------------------------------------------------------------------------
  // HUD.
  // ---------------------------------------------------------------------------------------------------------
  const hud = $('gr-hud')
  function renderStats() {
    const { stats } = game.run, c = MODES[game.runMode]
    $('gr-lives').innerHTML = Number.isFinite(c.lives) ? Array.from({ length: c.lives }, (_, i) => `<i class="${i < c.lives - stats.mistakes ? 'on' : ''}">${HEART}</i>`).join('') : '<span class="gr-free">Training · no lives lost</span>'
    $('gr-score').textContent = stats.score + (game.build?.bonus || 0)
    $('gr-combo').hidden = stats.combo < 2
    $('gr-combo').textContent = `Combo ×${stats.combo}`
  }
  function renderMission() {
    const { run } = game, level = run.level, c = MODES[game.runMode]
    $('gr-level').textContent = `${game.runMode === 'endless' ? 'Endless · ' : game.daily ? 'Daily · ' : ''}Level ${level.n} · ${level.title} · ${ENVS[level.env].name}`
    if (game.phase === 'build') {
      $('gr-task').textContent = 'Warm-up: run through the pieces of each command, in order. Fast!'
      $('gr-story').hidden = true
      return
    }
    $('gr-task').textContent = c.task ? `Wall ${run.stepIndex + 1}/${level.steps.length}: ${run.step.task}` : `Wall ${run.stepIndex + 1}/${level.steps.length}: ${level.objective} Read your repository and pick the next command.`
    $('gr-story').hidden = !run.story
    $('gr-story').textContent = run.story || ''
    $('gr-walls').innerHTML = level.steps.map((_, i) => `<li class="${i < run.stepIndex ? 'done' : i === run.stepIndex ? 'now' : ''}"></li>`).join('')
  }
  function renderLanes() {
    const building = game.phase === 'build' && game.row
    const options = building ? game.row.options : game.wall?.options || []
    const pieceIcon = building ? game.build.words[game.build.at]?.icon : null
    $('gr-lanes').innerHTML = options.map((line, i) => `<li data-lane="${i}" class="${players.some(p => p.lane === i) ? 'here' : ''}">
      <kbd aria-hidden="true">${i + 1}</kbd><span aria-hidden="true">${pieceIcon || iconOf(line)}</span><code>${esc(line)}</code>${players.length === 2 ? players.map((p, n) => p.lane === i ? `<b class="p${n + 1}">P${n + 1}</b>` : '').join('') : ''}</li>`).join('')
    $('gr-lanes').style.setProperty('--lanes', options.length || 3)
  }
  let popTimer = null
  function pop(html, kind = '') {
    const el = $('gr-pop')
    el.className = 'gr-pop show ' + kind
    el.innerHTML = html
    clearTimeout(popTimer); popTimer = setTimeout(() => { el.className = 'gr-pop' }, 1300)
  }

  // A big word in the middle of the screen for streaks and combos.
  let calloutTimer = null
  function callout(text, kind = '') {
    const el = $('gr-callout')
    el.className = 'gr-callout'; void el.offsetWidth
    el.className = 'gr-callout show ' + kind; el.textContent = text
    clearTimeout(calloutTimer); calloutTimer = setTimeout(() => { el.className = 'gr-callout' }, 900)
  }
  const buzz = ms => { if (touch) navigator.vibrate?.(ms) }
  // In a race both players get the same passages: the shuffle comes from the race seed, the step and the try.
  const randomFor = (...keys) => {
    const seed = game.race ? game.race.seed : game.seed
    if (seed == null) return Math.random
    const key = keys.join(':'); game.attempts[key] = (game.attempts[key] || 0) + 1
    return seededRandom(seed, key, game.attempts[key])
  }

  // ---------------------------------------------------------------------------------------------------------
  // Screens: levels, learn, wrong answer, pause, results.
  // ---------------------------------------------------------------------------------------------------------
  function showScreen(html, kind) {
    screen.className = 'gr-screen ' + (kind || '')
    screen.innerHTML = html
    screen.hidden = !html
  }

  function home() {
    game.state = 'menu'; hud.hidden = true; clearWall(); clearRows(); game.build = null; game.run = null
    if (game.race) { race.leave(); game.race = null }
    removeGhost(); $('gr-race').hidden = true
    setPlayers(1); arena.setEnv('lava'); arena.setLanes(3)
    players[0].human.set('idle')
    sound.music(false)
    const byEnv = Object.keys(ENVS).map(env => [env, LEVELS.filter(level => level.env === env)])
    showScreen(`<div class="gr-home">
      <header class="gr-brand"><small>Campus Commons · Learn Git</small><h1>Git Rush</h1><p>Learn a Git workflow, then survive the walls. Run through the passage with the right next command, before the wall reaches you.</p>
        <ul class="gr-how"><li><kbd>A</kbd><kbd>D</kbd> or <kbd>◀</kbd><kbd>▶</kbd><span>change lane${touch ? ' (or tap a lane)' : ', or <kbd>1</kbd>–<kbd>4</kbd> to jump to one'}</span></li><li><b>3</b><span>lives a level</span></li><li><kbd>Esc</kbd><span>pause and review</span></li></ul></header>
      <div class="gr-climb">${byEnv.map(([env, levels]) => `<section class="gr-env gr-env-${env}"><h2>${esc(ENVS[env].name)}</h2>
        ${levels.map(level => {
          const index = LEVELS.indexOf(level), mine = progress.levels?.[level.id], open = unlocked(index)
          return `<button type="button" class="gr-level${mine ? ' done' : ''}" data-level="${level.id}" ${open ? '' : 'disabled'}>
            <span class="gr-level-n">${level.n}</span><span class="gr-level-text"><b>${esc(level.title)}</b><small>${open ? esc(level.objective) : `Finish level ${level.n - 1} to unlock`}</small></span>
            <span class="gr-level-meta">${mine ? `<span class="gr-stars">${[1, 2, 3].map(s => `<i class="${s <= mine.stars ? 'on' : ''}">${STAR}</i>`).join('')}</span><small>Best ${mine.best}</small>` : open ? '<small>Play ▶</small>' : '<small>🔒</small>'}</span></button>`
        }).join('')}</section>`).join('')}</div>
      <div class="gr-home-side">
        <div id="gr-daily-slot"></div>
        <button type="button" class="gr-endless" data-endless><b>∞ Endless</b><small>Every level back to back, faster and faster. Best: ${progress.endless || 0}</small></button>
        <button type="button" class="gr-endless gr-race-btn" data-race><b>⚔️ Race a friend</b><small>Online: the same level and the same walls, at the same moment.</small></button>
        <button type="button" class="gr-link" data-board>🏆 Leaderboard</button>
        <button type="button" class="gr-link" data-settings>⚙ Graphics and sound</button>
        <a class="gr-link" href="/?page=git-lab">← Back to Learn Git</a>
        <div class="gr-board" id="gr-board" hidden></div>
      </div></div>`, 'gr-screen-home')
    screen.querySelectorAll('[data-level]').forEach(button => button.onclick = () => learn(LEVELS.find(level => level.id === button.dataset.level)))
    screen.querySelector('[data-endless]').onclick = () => learnEndless()
    screen.querySelector('[data-board]').onclick = board
    screen.querySelector('[data-race]').onclick = raceMenu
    renderDailyCard()
    screen.querySelector('[data-settings]').onclick = settings
  }

  async function board(scope = 'campus') {
    const box = $('gr-board')
    box.hidden = false
    box.innerHTML = '<p>Loading…</p>'
    try {
      const data = await api('git-rush/leaderboard?scope=' + scope)
      box.innerHTML = `<div class="gr-board-tabs"><button type="button" data-scope="campus" class="${scope === 'campus' ? 'on' : ''}">My college</button><button type="button" data-scope="all" class="${scope === 'all' ? 'on' : ''}">All colleges</button></div>
        ${data.top.length ? `<ol>${data.top.map(row => `<li class="${row.you ? 'you' : ''}"><b>${row.rank}</b><span>${esc(row.name)}<small>${esc(row.college || '')}</small></span><em>${row.total}</em></li>`).join('')}</ol>` : '<p>No scores yet. Be the first!</p>'}
        <small>Hide yourself from leaderboards on the Learn Git page.</small>`
      box.querySelectorAll('[data-scope]').forEach(b => b.onclick = () => board(b.dataset.scope))
    } catch { box.innerHTML = '<p>The leaderboard could not load.</p>' }
  }

  function settings() {
    const v = sound.volume
    showScreen(`<div class="gr-card gr-settings"><h2>Graphics and sound</h2>
      <label>Graphics <select id="gr-gfx"><option value="low">Low (phones, basic laptops)</option><option value="medium">Medium</option><option value="high">High</option></select></label>
      <label>Sound effects <input type="range" id="gr-sfx" min="0" max="1" step=".05" value="${v.sfx}"></label>
      <label>Music <input type="range" id="gr-music" min="0" max="1" step=".05" value="${v.music}"></label>
      <label class="gr-check"><input type="checkbox" id="gr-mute" ${v.muted ? 'checked' : ''}> Mute everything</label>
      <p class="gr-note" id="gr-gfx-note" hidden>The new graphics setting applies after the page reloads.</p>
      <div class="gr-actions"><button type="button" class="gr-primary" id="gr-settings-done">Done</button></div></div>`, 'gr-screen-modal')
    $('gr-gfx').value = preset
    $('gr-gfx').onchange = event => { localStorage.setItem('git-rush-gfx', event.target.value); $('gr-gfx-note').hidden = false }
    $('gr-sfx').oninput = event => sound.set('sfx', Number(event.target.value))
    $('gr-music').oninput = event => sound.set('music', Number(event.target.value))
    $('gr-mute').onchange = event => sound.set('muted', event.target.checked)
    $('gr-settings-done').onclick = () => { if (localStorage.getItem('git-rush-gfx') !== preset) location.reload(); else if (game.state === 'paused') pause(); else home() }
  }

  // Learn: every command of the level with what it does, and a picture of the repository after each one.
  let learnView = null, learnTimer = null
  function learn(level) {
    game.state = 'learn'; game.level = level; hud.hidden = true
    arena.setEnv(level.env)
    players[0].human.set('idle')
    const frames = [], runner = createRun(level.id, 'training')
    frames.push({ state: JSON.parse(JSON.stringify(runner.state)), title: 'Starting point', text: level.objective })
    level.steps.forEach(step => { runner.pick(step.cmd); frames.push({ state: JSON.parse(JSON.stringify(runner.state)), title: step.cmd, text: step.explain }) })
    const modes = ['training', 'easy', 'medium', 'hard']
    showScreen(`<div class="gr-learn">
      <div class="gr-learn-main">
        <button type="button" class="gr-back" data-home>← All levels</button>
        <small class="gr-kicker">Level ${level.n} · ${esc(ENVS[level.env].name)} · learn first, no timer</small>
        <h2>${esc(level.title)}</h2>
        <p class="gr-objective">${esc(level.objective)}</p>
        <ol class="gr-steps">${level.steps.map((step, i) => `<li><button type="button" data-frame="${i + 1}">
          <span class="gr-step-n">${i + 1}</span><span class="gr-step-icon" aria-hidden="true">${iconOf(step.cmd)}</span>
          <span class="gr-step-body">${step.story ? `<em>${esc(step.story)}</em>` : ''}<span class="gr-pieces">${piecesOf(step.cmd).map(piece => `<span title="${esc(piece.label)}"><i aria-hidden="true">${piece.icon}</i><b>${esc(piece.text)}</b><small>${esc(piece.label)}</small></span>`).join('')}</span><span>${esc(step.explain)}</span></span></button></li>`).join('')}</ol>
        <p class="gr-note gr-learn-flow">⚡ First you run through these pieces in order to build each command. Then the walls come.</p>
      </div>
      <div class="gr-learn-side">
        <div class="gr-learn-view"><header><b id="gr-learn-title">Starting point</b><button type="button" id="gr-learn-play">Play ▶</button></header>
          <canvas id="gr-learn-canvas"></canvas><p class="gr-config" id="gr-learn-config"></p><p id="gr-learn-text"></p></div>
        <fieldset class="gr-modes"><legend>Difficulty</legend>${modes.map(mode => `<label><input type="radio" name="gr-mode" value="${mode}" ${mode === game.mode ? 'checked' : ''}><b>${MODES[mode].label}</b><small>${esc(MODES[mode].blurb)}</small></label>`).join('')}</fieldset>
        ${touch ? '' : `<fieldset class="gr-players"><legend>Players</legend>
          <label><input type="radio" name="gr-count" value="1" ${game.count === 1 ? 'checked' : ''}><b>1 player</b><small>A/D or arrow keys</small></label>
          <label><input type="radio" name="gr-count" value="2" ${game.count === 2 ? 'checked' : ''}><b>2 players, chained</b><small>Same keyboard: P1 A/D, P2 ◀ ▶. Both must pick the right passage.</small></label></fieldset>`}
        <button type="button" class="gr-primary gr-start" id="gr-start">Start challenge ▶<small>Enter</small></button>
      </div></div>`, 'gr-screen-learn')
    const canvasEl = $('gr-learn-canvas')
    learnView = createGitView(canvasEl, { width: 1000, height: 640, header: false, emptyText: 'Not a Git repository yet' })
    const w = canvasEl.parentElement.clientWidth || 360, dpr = Math.min(2, devicePixelRatio || 1)
    canvasEl.width = Math.round(w * dpr); canvasEl.height = Math.round(w * .64 * dpr); canvasEl.style.height = Math.round(w * .64) + 'px'
    let index = 0
    const show = i => {
      index = i
      const frame = frames[i]
      learnView.show({ state: frame.state, goal: null, title: '', areas: areasOf(frame.state, Git), matches: false })
      $('gr-learn-title').textContent = i ? `Step ${i}: ${frame.title}` : frame.title
      $('gr-learn-text').textContent = frame.text
      $('gr-learn-config').innerHTML = configLine(frame.state)
      screen.querySelectorAll('[data-frame]').forEach(b => b.classList.toggle('on', Number(b.dataset.frame) === i))
    }
    show(0)
    const stop = () => { clearInterval(learnTimer); learnTimer = null; $('gr-learn-play').textContent = 'Play ▶' }
    $('gr-learn-play').onclick = () => {
      if (learnTimer) return stop()
      $('gr-learn-play').textContent = 'Pause ❚❚'
      if (index >= frames.length - 1) show(0)
      learnTimer = setInterval(() => { if (index >= frames.length - 1) return stop(); show(index + 1) }, 2200)
    }
    screen.querySelectorAll('[data-frame]').forEach(b => b.onclick = () => { stop(); show(Number(b.dataset.frame)) })
    screen.querySelector('[data-home]').onclick = () => { stop(); home() }
    screen.querySelectorAll('[name="gr-mode"]').forEach(r => r.onchange = () => { game.mode = r.value; localStorage.setItem('git-rush-mode', r.value) })
    screen.querySelectorAll('[name="gr-count"]').forEach(r => r.onchange = () => { game.count = Number(r.value) })
    $('gr-start').onclick = () => { stop(); begin(level.id, game.mode) }
  }
  function learnEndless() {
    showScreen(`<div class="gr-card"><h2>∞ Endless</h2><p>Every level, back to back, with four passages. Walls get faster as you go. Three lives, no break.</p>
      <p class="gr-note">Your best: <b>${progress.endless || 0}</b></p>
      <div class="gr-actions"><button type="button" class="gr-ghost" data-home>Back</button><button type="button" class="gr-primary" id="gr-start">Start ▶</button></div></div>`, 'gr-screen-modal')
    screen.querySelector('[data-home]').onclick = home
    $('gr-start').onclick = () => begin('endless', 'endless')
  }

  // ---------------------------------------------------------------------------------------------------------
  // A run.
  // ---------------------------------------------------------------------------------------------------------
  function begin(levelId, mode) {
    sound.ready()
    game.runMode = mode
    game.levelId = levelId
    game.run = createRun(levelId, mode)
    game.daily = DAILY.test(levelId)
    game.seed = game.daily ? hashText(levelId) : null  // the daily challenge has the same walls for everyone
    game.level = levelId === 'endless' || game.daily ? null : game.run.level
    game.picks = []; game.wallsCleared = 0; game.saved = null
    clearRows(); game.build = null; game.phase = levelId === 'endless' || game.daily ? 'walls' : 'build'
    game.attempts = {}; game.slow = 0; game.fireworks = 0; game.intro = 0
    const title = $('gr-title'), lvl = game.run.level
    title.innerHTML = game.daily ? `<small>Daily challenge · ${esc(levelId.slice(6))}</small><b>Three levels, one run</b><span>Same walls for everyone today</span>`
      : `<small>${levelId === 'endless' ? 'Endless' : `Level ${lvl.n} · ${esc(ENVS[lvl.env].name)}`}${game.race ? ' · Race' : ''}</small><b>${levelId === 'endless' ? 'How far can you go?' : esc(lvl.title)}</b><span>${MODES[mode].label}</span>`
    title.hidden = false; title.className = 'gr-title show'
    shell.classList.add('is-cine')
    $('gr-build').hidden = true; $('gr-repo').hidden = false; $('gr-walls').hidden = false; hud.classList.remove('is-build')
    game.lanes = MODES[mode].choices
    setPlayers(touch ? 1 : game.count)
    const middle = Math.floor((game.lanes - 1) / 2)
    players.forEach((p, i) => { p.lane = players.length === 2 ? (i === 0 ? middle : Math.min(game.lanes - 1, middle + 1)) : middle; p.x = laneX(p.lane, game.lanes); p.human.set('idle') })
    arena.setLanes(game.lanes)
    arena.setEnv(game.run.level.env)
    clearWall()
    showScreen('')
    hud.hidden = false
    sizeRepo()
    shell.focus()
    renderStats(); renderMission(); showRepo(); renderLanes()
    $('gr-lanes').innerHTML = ''
    countdown()
  }
  function countdown() {
    game.state = 'countdown'
    const el = $('gr-count')
    let n = 3
    el.hidden = false
    const tick = () => {
      if (game.state !== 'countdown') return
      el.textContent = n || 'GO!'
      el.classList.remove('beat'); void el.offsetWidth; el.classList.add('beat')
      sound.tick(n)
      if (n === 0) {
        setTimeout(() => { el.hidden = true }, 500)
        $('gr-title').className = 'gr-title'; shell.classList.remove('is-cine')
        setTimeout(() => { $('gr-title').hidden = true }, 500)
        if (!localStorage.getItem('git-rush-hinted')) $('gr-hint').hidden = false
        game.state = 'play'
        players.forEach(p => p.human.set('run'))
        sound.music(true)
        if (game.phase === 'build') startBuild(); else spawnWall()
        return
      }
      n--
      setTimeout(tick, 800)
    }
    tick()
  }
  // ---------------------------------------------------------------------------------------------------------
  // Build run: before the walls, every command of the level is assembled word by word. Rows of tablets rush
  // at the runner; run through the next word. It speeds up with every piece you get right.
  // ---------------------------------------------------------------------------------------------------------
  // Speeds in metres a second and seconds to read each row. Fast enough to be exciting, slow enough to read.
  const BUILD = { training: { speed: 6, read: 3.6 }, easy: { speed: 9, read: 2.6 }, medium: { speed: 11, read: 2.2 }, hard: { speed: 13, read: 1.9 } }
  function clearRows() { for (const row of game.rows) row.dispose(); game.rows = []; game.row = null }
  function startBuild() {
    const level = game.run.level
    game.build = {
      words: level.steps.flatMap((step, s) => piecesOf(step.cmd).map((piece, i, all) => ({ ...piece, step: s, last: i === all.length - 1 }))),
      at: 0, picks: [], misses: 0, streak: 0, bonus: 0, speed: BUILD[game.runMode].speed,
    }
    $('gr-repo').hidden = true; $('gr-walls').hidden = true; $('gr-build').hidden = false
    hud.classList.add('is-build')
    renderMission()
    pop('Build the commands!<small>Run through each piece, in order</small>', 'level')
    sound.whoosh()
    spawnRow(true)
  }
  function spawnRow(first = false) {
    const b = game.build, piece = b.words[b.at]
    const options = pieceOptions(piece, game.runMode, randomFor('piece', b.at))
    const row = createPieceRow(scene, options.map(text => ({ text, icon: piece.icon, label: piece.label })), arena.textures.glow)
    row.options = options; row.correct = options.indexOf(piece.text); row.active = true
    row.z = -Math.max(12, b.speed * BUILD[game.runMode].read) - (first ? 14 : 0)
    game.rows.push(row); game.row = row
    renderLanes(); renderBuild()
  }
  function resolveRow() {
    const b = game.build, row = game.row, piece = b.words[b.at]
    row.active = false
    const wrong = players.findIndex(p => p.lane !== row.correct)
    const pick = wrong >= 0 ? row.options[players[wrong].lane] : piece.text
    b.picks.push(pick)
    const points = MODES[game.runMode].points
    if (wrong < 0) {
      row.collect(row.correct)
      effects.sparks(row.position(row.correct), '#ffd27a', 34)
      b.streak++; b.at++
      if (points) b.bonus += Math.round(points / 10) + Math.min(b.streak, 10) * 2
      b.speed = Math.min(BUILD[game.runMode].speed + 3, b.speed + .12)
      sound.pick(b.streak)
      if (piece.last) {
        const step = game.run.level.steps[piece.step]
        sound.right()
        pop(`${iconOf(step.cmd)} <code>${esc(step.cmd)}</code><small>${esc(step.explain)}</small>`, 'built')
      } else if (b.streak > 2 && b.streak % 5 === 0) callout(b.streak >= 15 ? 'ON FIRE!' : b.streak >= 10 ? 'BLAZING!' : `STREAK ×${b.streak}`, b.streak >= 10 ? 'hot' : '')
    } else {
      row.shatter(players[wrong].lane); row.reveal(row.correct)
      effects.sparks(row.position(players[wrong].lane), '#ff5a4e', 26)
      b.misses++; b.streak = 0; game.shake = .3; buzz(40)
      sound.miss()
      pop(`Not <code>${esc(pick)}</code><small>Next is ${piece.icon} a ${esc(piece.label)}: it comes again</small>`, 'warn')
    }
    renderStats()
    if (b.at >= b.words.length) return endBuild()
    spawnRow()
  }
  function endBuild() {
    const b = game.build, result = scorePieces(game.levelId, game.runMode, b.picks)
    b.bonus = result?.bonus || 0; b.done = true
    game.row = null
    renderStats(); renderBuild()
    pop(`All commands built!${!b.misses && MODES[game.runMode].points ? ` Perfect +${MODES[game.runMode].points}` : ''}<small>Now survive the walls</small>`, 'level')
    sound.level()
    setTimeout(() => {
      if (game.phase !== 'walls' || !game.run) return
      $('gr-build').hidden = true; $('gr-repo').hidden = false; $('gr-walls').hidden = false; hud.classList.remove('is-build'); sizeRepo(); renderMission()
    }, 1600)
    game.phase = 'walls'
    game.gap = 2.4
  }
  function renderBuild() {
    const b = game.build
    if (!b) return
    const steps = game.run.level.steps, current = b.done ? null : b.words[b.at]
    const words = b.words.map((word, i) => ({ ...word, i }))
    $('gr-build').innerHTML = `<header><b>Build the commands</b><span>${current ? current.step + 1 : steps.length}/${steps.length}</span></header>
      <ol>${steps.map((step, s) => {
        const state = !current || s < current.step ? 'done' : s === current.step ? 'now' : 'later'
        return `<li class="${state}"><span class="gr-build-icon" aria-hidden="true">${iconOf(step.cmd)}</span><div>
          ${state === 'now' && MODES[game.runMode].task ? `<small>${esc(step.task)}</small>` : ''}
          <p>${words.filter(word => word.step === s).map(word => word.i < b.at || b.done ? `<code class="got">${esc(word.text)}</code>`
            : word.i === b.at ? `<code class="next">${word.icon} <i>${esc(word.label)}?</i></code>`
            : `<code class="slot" aria-hidden="true">${state === 'now' ? word.icon : ''}</code>`).join('')}</p></div></li>`
      }).join('')}</ol>`
  }
  function clearWall() { game.wall?.dispose(); game.wall = null; game.wallState = 'none' }
  function spawnWall(distance = Math.max(SPAWN, runSpeed() * MODES[game.runMode].wallTime)) {
    const { run } = game
    const options = optionsFor(run.step, game.runMode, randomFor('wall', run.level.id, run.stepIndex))
    game.correct = options.map(line => judge(run.state, run.step, line).ok)
    clearWall()
    game.wall = createWall(scene, options, textures, { lock: lockDistance() })
    game.spawnDist = game.runMode === 'training' ? 26 : distance
    game.wall.z = -game.spawnDist
    game.wallState = 'approach'
    game.trainingGo = false
    game.locked = false
    renderMission(); renderLanes(); showRepo()
    if (run.story) pop(`<small>Meanwhile…</small>${esc(run.story)}`, 'story')
  }
  function moveLane(player, direction) {
    if (!['play'].includes(game.state) || !player) return
    if (game.locked) { sound.locked(); return }
    const next = Math.max(0, Math.min(game.lanes - 1, player.lane + direction))
    const other = players.find(p => p !== player)
    if (other && Math.abs(next - other.lane) > 2) { sound.locked(); pop('The chain only reaches two lanes', 'warn'); return }
    if (next !== player.lane) {
      player.lane = next; sound.move(); renderLanes()
      if (!$('gr-hint').hidden) { $('gr-hint').hidden = true; localStorage.setItem('git-rush-hinted', '1') }
    }
  }
  function setLane(player, lane) { if (player) moveLane(player, lane - player.lane) }

  // The lock line reached the runners: judge the choice.
  function resolve() {
    const { run, wall } = game
    game.locked = true
    wall.hideLine()
    const right = game.correct.indexOf(true)
    const wrongPlayer = players.findIndex(p => !game.correct[p.lane])
    const line = wrongPlayer >= 0 ? wall.options[players[wrongPlayer].lane] : wall.options[right]
    const step = run.step
    game.picks.push(line)
    const result = run.pick(line)
    game.lastWrong = wrongPlayer >= 0 ? { step, line, why: result.why, player: wrongPlayer, out: result.out } : null
    if (wrongPlayer < 0) {
      wall.open(right)
      effects.sparks(wall.doorPosition(right).setY(2.6), '#ffc070', 60)
      game.slow = .5; sound.whoosh(); buzz(25)
      const combo = run.stats.combo + 1
      if (combo >= 2) callout(combo >= 6 ? 'UNSTOPPABLE!' : combo >= 4 ? 'AWESOME!' : combo === 3 ? 'GREAT!' : 'NICE!', combo >= 4 ? 'hot' : '')
      game.wallState = 'passing'
      game.wallsCleared++
      sound.door(); sound.right()
      const { stats } = run
      pop(`${MODES[game.runMode].points ? `+${MODES[game.runMode].points + 20 * Math.min(stats.combo - 1, 10)}` : '✓'} <small>${esc(line)}</small>`, 'good')
      showRepo(subOf(line) === 'commit' ? 'New commit saved' : null)
      renderStats()
      sound.intensity(Math.min(1, game.wallsCleared / 20))
    } else {
      game.wallState = 'blocked'
      renderStats()
    }
  }
  function afterPass() {
    clearWall()
    const { run } = game
    if (run.stats.done) return finish(true)
    if ((game.runMode === 'endless' || game.daily) && run.stepIndex === 0) pop(`Level ${run.level.n}: ${esc(run.level.title)}`, 'level')
    arena.setEnv(run.level.env)
    game.gap = .7
  }
  function bump() {
    game.wallState = 'stopped'
    game.wall.shake()
    game.shake = .5
    buzz([60, 40, 60])
    players.forEach(p => { effects.dust(new THREE.Vector3(p.x, .6, p.z - .6), 34); effects.sparks(new THREE.Vector3(p.x, 1.2, p.z - .7), '#ff8a50', 18) })
    sound.wrong()
    players.forEach(p => p.human.set('stumble'))
    setTimeout(() => { if (game.state === 'play' && game.wallState === 'stopped') wrongCard() }, 1100)
  }
  function wrongCard() {
    game.state = 'wrong'
    const { step, line, why, player } = game.lastWrong
    const over = game.run.stats.over
    showScreen(`<div class="gr-card gr-wrong" role="alertdialog" aria-labelledby="gr-wrong-title">
      <small class="gr-kicker">${players.length === 2 ? `Player ${player + 1} hit a shut door` : 'That door stayed shut'}${Number.isFinite(MODES[game.runMode].lives) ? ` · ${Math.max(0, game.run.lives)} ${game.run.lives === 1 ? 'life' : 'lives'} left` : ''}</small>
      <h2 id="gr-wrong-title"><span aria-hidden="true">${iconOf(line)}</span> <code>${esc(line)}</code></h2>
      <dl><dt>What it does</dt><dd>${esc(why.does)}</dd>
        <dt>What Git said here</dt><dd><pre>${esc(why.said)}</pre></dd>
        <dt>This wall needed</dt><dd>${esc(step.task)}.</dd>
        <dt>Hint</dt><dd>${esc(why.hint)}</dd></dl>
      <div class="gr-actions">${over ? '<button type="button" class="gr-primary" id="gr-next">See results</button>' : '<button type="button" class="gr-primary" id="gr-next">Try this wall again <small>Space</small></button>'}</div></div>`, 'gr-screen-modal')
    $('gr-next').onclick = retry
    $('gr-next').focus()
  }
  function retry() {
    if (game.state !== 'wrong') return
    showScreen('')
    shell.focus()
    game.state = 'play'
    if (game.run.stats.over) { clearWall(); return finish(false) }
    game.wall.sink()
    game.wallState = 'sinking'
    players.forEach(p => p.human.set('run'))
  }

  function pause() {
    if (game.state !== 'play' && game.state !== 'paused') return
    game.state = 'paused'
    sound.rumble(0)
    const level = game.run.level
    showScreen(`<div class="gr-card gr-pause"><h2>Paused</h2>
      <p class="gr-note">Level ${level.n}: ${esc(level.title)}. ${esc(level.objective)}</p>
      <ol class="gr-review">${level.steps.map((step, i) => `<li class="${i < game.run.stepIndex ? 'done' : ''}"><span aria-hidden="true">${iconOf(step.cmd)}</span><div><code>${i < game.run.stepIndex || game.runMode === 'training' ? esc(step.cmd) : '…'}</code><small>${esc(step.task)}</small></div></li>`).join('')}</ol>
      <p class="gr-note">Commands you have not passed yet stay hidden.</p>
      <div class="gr-actions"><button type="button" class="gr-ghost" id="gr-quit">Quit to levels</button><button type="button" class="gr-ghost" id="gr-restart">Restart</button><button type="button" class="gr-ghost" id="gr-opts">Sound…</button><button type="button" class="gr-primary" id="gr-resume">Resume <small>Esc</small></button></div></div>`, 'gr-screen-modal')
    $('gr-resume').onclick = resume
    $('gr-restart').onclick = () => begin(game.levelId, game.runMode)
    $('gr-quit').onclick = home
    $('gr-opts').onclick = settings
  }
  function resume() {
    if (game.state !== 'paused') return
    showScreen(''); shell.focus()
    game.state = 'play'
    last = performance.now()
  }

  async function finish(won) {
    game.state = 'results'
    sound.music(false); sound.rumble(0)
    won ? sound.level() : sound.over()
    players.forEach(p => p.human.set(won ? 'celebrate' : 'defeat'))
    if (won) game.fireworks = 3.2
    $('gr-hint').hidden = true
    const { run } = game, { stats } = run, endless = game.runMode === 'endless', daily = game.daily
    const scored = game.runMode !== 'training' && (endless || daily || won)
    const stars = won && !endless ? starsFor(stats.mistakes) : 0
    const level = endless || daily ? null : run.level
    const next = level && LEVELS[LEVELS.indexOf(level) + 1]
    const misses = stats.history.filter(item => !item.ok)
    const build = game.build?.done ? game.build : null
    showScreen(`<div class="gr-card gr-results">
      <small class="gr-kicker">${endless ? 'Endless' : daily ? `Daily challenge · ${esc(game.levelId.slice(6))}` : `Level ${level.n} · ${esc(level.title)} · ${MODES[game.runMode].label}`}</small>
      <h2>${endless ? `${stats.walls} walls survived` : daily ? (won ? 'Daily challenge complete!' : `Out of lives · ${stats.walls} walls`) : won ? 'Level complete!' : 'Out of lives'}</h2>
      ${daily ? '<p class="gr-daily-result" id="gr-daily-result">Saving…</p>' : ''}
      ${won && !endless ? `<div class="gr-stars big">${[1, 2, 3].map(s => `<i class="${s <= stars ? 'on' : ''}">${STAR}</i>`).join('')}</div>` : ''}
      <div class="gr-numbers"><span><b>${stats.score + (build?.bonus || 0)}</b><small>score</small></span><span><b>${stats.bestCombo}</b><small>best combo</small></span><span><b>${stats.mistakes}</b><small>mistakes</small></span></div>
      ${game.race ? '<div class="gr-race-result" id="gr-race-result"></div>' : ''}
      ${build ? `<p class="gr-note">Build run: ${build.words.length} pieces, ${build.misses ? `${build.misses} missed` : 'no misses'}${build.bonus ? `, +${build.bonus} bonus` : ''}.</p>` : ''}
      <p class="gr-save" id="gr-save">${scored ? 'Saving…' : game.runMode === 'training' ? 'Training runs are not scored. Try Easy next!' : 'Finish the level to save a score.'}</p>
      ${endless || daily ? '' : `<h3>The workflow</h3><ol class="gr-review">${level.steps.map((step, i) => {
        const wrong = misses.filter(item => item.level === level.id && item.step === i)
        return `<li class="${i < run.stepIndex || won ? 'done' : ''}"><span aria-hidden="true">${iconOf(step.cmd)}</span><div><code>${esc(step.cmd)}</code><small>${esc(step.explain)}</small>
          ${wrong.map(item => `<small class="gr-miss">You tried <code>${esc(item.line)}</code>: ${esc(DOES[subOf(item.line)] || 'not a Git command.')}</small>`).join('')}</div></li>`
      }).join('')}</ol>`}
      ${(endless || daily) && misses.length ? `<h3>Practise these</h3><ul class="gr-review">${misses.slice(-5).map(item => `<li><span aria-hidden="true">${iconOf(item.line)}</span><div><code>${esc(item.line)}</code><small>${esc(DOES[subOf(item.line)] || 'Not a Git command.')}</small></div></li>`).join('')}</ul>` : ''}
      <div class="gr-actions">${scored ? '<button type="button" class="gr-ghost" id="gr-share">Share ↗</button>' : ''}<button type="button" class="gr-ghost" id="gr-levels">All levels</button>
        ${level ? '<button type="button" class="gr-ghost" id="gr-relearn">Review lesson</button>' : ''}
        <button type="button" class="${won && next ? 'gr-ghost' : 'gr-primary'}" id="gr-retry">Play again <small>R</small></button>
        ${won && next ? `<button type="button" class="gr-primary" id="gr-next-level">Next: ${esc(next.title)} ▶</button>` : ''}</div></div>`, 'gr-screen-modal')
    if (game.race) {
      game.race.mine = { score: stats.score + (build?.bonus || 0), done: won, walls: stats.walls }
      race.finish(game.race.mine)
      renderRaceResult()
      $('gr-retry').hidden = true; if ($('gr-next-level')) $('gr-next-level').hidden = true
    }
    $('gr-levels').onclick = home
    if ($('gr-share')) $('gr-share').onclick = () => {
      const total = stats.score + (build?.bonus || 0)
      const text = daily ? `I scored ${total} on today's Git Rush daily challenge${dailyInfo?.streak ? ` 🔥 ${dailyInfo.streak}-day streak` : ''}. Can you beat me?`
        : endless ? `I survived ${stats.walls} walls in Git Rush Endless (${total} points). Learn Git by playing:`
        : `I cleared Level ${run.level.n} · ${run.level.title} in Git Rush${stars ? ` with ${'★'.repeat(stars)}` : ''} (${total} points). Learn Git by playing:`
      shareText(text)
    }
    $('gr-retry').onclick = () => begin(game.levelId, game.runMode)
    if (level) $('gr-relearn').onclick = () => { hud.hidden = true; learn(level) }
    if (won && next) $('gr-next-level').onclick = () => { hud.hidden = true; learn(next) }
    if (!scored) return
    try {
      const saved = await api('git-rush/run', 'PUT', { level: game.levelId, mode: game.runMode, picks: game.picks, ...(build ? { pieces: build.picks } : {}) })
      if (saved.progress) progress = saved.progress
      if (saved.daily) {
        dailyInfo = saved.daily
        const rank = saved.daily.top.find(row => row.you)?.rank
        const box = $('gr-daily-result')
        if (box) box.innerHTML = `🔥 <b>${saved.daily.streak}-day streak</b>${rank ? ` · #${rank} at your college today` : ''}`
      }
      const el = $('gr-save')
      if (el) el.innerHTML = saved.best ? (daily ? '🎉 <b>Your best today!</b> Saved.' : '🎉 <b>New personal best!</b> Saved to your profile.')
        : `Saved. Your best ${daily ? 'today' : 'here'}: <b>${daily ? saved.daily.best : endless ? progress.endless : progress.levels[game.levelId].best}</b>`
    } catch (error) {
      const el = $('gr-save')
      if (el) el.textContent = 'Could not save this run: ' + (error.message || 'try again later.')
    }
  }

  // ---------------------------------------------------------------------------------------------------------
  // Daily challenge card and sharing.
  // ---------------------------------------------------------------------------------------------------------
  let dailyInfo = null
  async function renderDailyCard() {
    const slot = $('gr-daily-slot')
    if (!slot) return
    try { dailyInfo = await api('git-rush/daily') } catch { slot.innerHTML = ''; return }
    if (!$('gr-daily-slot')) return
    const d = dailyInfo
    slot.innerHTML = `<button type="button" class="gr-daily" id="gr-daily-go">
      <span class="gr-daily-top"><b>📅 Daily challenge</b>${d.streak ? `<em>🔥 ${d.streak}</em>` : ''}</span>
      <small>${d.levels.map(l => esc(l.title)).join(' · ')}</small>
      <span class="gr-daily-meta">${d.played ? `Your best today: <b>${d.best}</b> · play again to beat it` : 'Same walls for everyone today. Keep your streak!'}</span>
      ${d.top.length ? `<ol class="gr-daily-top3">${d.top.slice(0, 3).map(row => `<li class="${row.you ? 'you' : ''}"><i>${row.rank}</i>${esc(row.name)}<em>${row.score}</em></li>`).join('')}</ol>` : ''}
    </button>`
    $('gr-daily-go').onclick = () => begin('daily:' + d.day, 'medium')
  }
  async function shareText(text) {
    const url = location.origin + '/?page=git-rush'
    if (navigator.share) { try { await navigator.share({ title: 'Git Rush', text, url }); return } catch (error) { if (error?.name === 'AbortError') return } }
    try { await navigator.clipboard.writeText(`${text} ${url}`); pop('Copied! Paste it anywhere to share', 'good') }
    catch { pop('Could not copy. Take a screenshot instead!', 'warn') }
  }

  // ---------------------------------------------------------------------------------------------------------
  // Online race: lobby, a ghost runner for your friend, live progress bars and the result.
  // ---------------------------------------------------------------------------------------------------------
  const race = createRace({ api, session, on: {
    room: room => { if (game.state === 'lobby') raceLobby(room) },
    start: data => raceBegin(data),
    progress: data => { if (game.race && data.id === game.race.opponent?.id) Object.assign(game.race.theirs, data, { seen: performance.now() }) },
    finish: data => { if (game.race && data.id === game.race.opponent?.id) { game.race.theirsDone = data; renderRaceResult() } },
    left: data => {
      if (game.state === 'lobby') return
      if (game.race && data.id === game.race.opponent?.id) { game.race.gone = true; pop(`${esc(game.race.opponent.name)} left the race`, 'warn'); removeGhost(); renderRaceResult() }
    },
  } })
  let lobbyRoom = null
  function raceMenu() {
    game.state = 'lobby'
    const open = LEVELS.filter((_, i) => unlocked(i))
    showScreen(`<div class="gr-card gr-race-menu"><small class="gr-kicker">Online</small><h2>⚔️ Race a friend</h2>
      <p class="gr-note">You both play the same level with the same walls, starting together. You see your friend as a ghost runner. Highest score wins.</p>
      <div class="gr-race-grid">
        <section><h3>Start a race</h3>
          <label>Level <select id="gr-race-level">${open.map(level => `<option value="${level.id}">${level.n}. ${esc(level.title)}</option>`).join('')}</select></label>
          <label>Difficulty <select id="gr-race-mode"><option value="easy">Easy</option><option value="medium" selected>Medium</option><option value="hard">Hard</option></select></label>
          <button type="button" class="gr-primary" id="gr-race-create">Create race</button></section>
        <section><h3>Join a race</h3>
          <label>Race code <input id="gr-race-code" maxlength="5" autocomplete="off" spellcheck="false" placeholder="ABCDE"></label>
          <button type="button" class="gr-ghost" id="gr-race-join">Join</button></section>
      </div>
      <p class="gr-race-status" id="gr-race-status" role="status"></p>
      <div class="gr-actions"><button type="button" class="gr-ghost" data-home>Back</button></div></div>`, 'gr-screen-modal')
    const status = text => { $('gr-race-status').textContent = text }
    screen.querySelector('[data-home]').onclick = () => { race.leave(); home() }
    $('gr-race-create').onclick = async () => {
      status('Creating…')
      try { raceLobby(await race.create($('gr-race-level').value, $('gr-race-mode').value)) } catch (error) { status(error.message) }
    }
    const join = async () => {
      const code = $('gr-race-code').value.trim().toUpperCase()
      if (code.length !== 5) return status('Race codes have 5 letters.')
      status('Joining…')
      try { raceLobby(await race.join(code)) } catch (error) { status(error.message) }
    }
    $('gr-race-join').onclick = join
    $('gr-race-code').onkeydown = event => { if (event.key === 'Enter') join() }
  }
  function raceLobby(room) {
    game.state = 'lobby'; lobbyRoom = room
    const level = LEVELS.find(item => item.id === room.level)
    const iAmHost = room.host === session?.profile?.id
    showScreen(`<div class="gr-card gr-race-lobby"><small class="gr-kicker">Race · ${esc(level.title)} · ${MODES[room.mode].label}</small>
      <h2>Race code</h2>
      <div class="gr-race-code" aria-label="Race code ${room.code.split('').join(' ')}">${room.code}</div>
      <button type="button" class="gr-ghost" id="gr-race-copy">Copy code</button>
      <p class="gr-note">Send this code to your friend. They open Git Rush → Race a friend → Join.</p>
      <ul class="gr-race-players">${room.players.map(p => `<li>🏃 ${esc(p.name)}${p.id === room.host ? ' <small>host</small>' : ''}</li>`).join('')}${room.players.length < 2 ? '<li class="waiting">Waiting for your friend…</li>' : ''}</ul>
      <p class="gr-race-status" id="gr-race-status" role="status"></p>
      <div class="gr-actions"><button type="button" class="gr-ghost" id="gr-race-leave">Leave</button>
        ${room.players.length === 2 && iAmHost ? `<button type="button" class="gr-primary" id="gr-race-go">Start race ▶</button>` : ''}</div></div>`, 'gr-screen-modal')
    if (room.players.length === 2 && !iAmHost) $('gr-race-status').textContent = 'Both here! Waiting for the host to start…'
    $('gr-race-copy').onclick = () => navigator.clipboard?.writeText(room.code).then(() => { $('gr-race-copy').textContent = 'Copied ✓' }, () => {})
    $('gr-race-leave').onclick = () => { race.leave(); lobbyRoom = null; home() }
    if ($('gr-race-go')) $('gr-race-go').onclick = async () => {
      try { await race.start() } catch (error) { $('gr-race-status').textContent = error.message }
    }
  }
  function raceBegin({ level, mode, seed }) {
    const room = lobbyRoom
    const opponent = room?.players.find(p => p.id !== session?.profile?.id) || room?.players[1]
    game.count = 1
    game.race = { seed, opponent, theirs: { phase: 'build', at: 0, walls: 0, score: 0, lane: 1 }, theirsDone: null, mine: null, gone: false, sent: 0 }
    hud.hidden = true
    begin(level, mode)
    addGhost()
    $('gr-race').hidden = false
  }
  // Your friend, as a see-through runner in their lane, ahead or behind by how far they are.
  let ghost = null
  function addGhost() {
    removeGhost()
    const runner = assets ? createRunner(assets.runner, OUTFITS[1]) : createHuman(OUTFITS[1])
    runner.root.rotation.y = Math.PI
    runner.root.traverse(o => { if (o.isMesh) { const ms = Array.isArray(o.material) ? o.material : [o.material]; for (const m of ms) { m.transparent = true; m.opacity = .42; m.depthWrite = false } o.castShadow = false } })
    const c = document.createElement('canvas'); c.width = 256; c.height = 64
    const g = c.getContext('2d'); g.fillStyle = 'rgba(20,40,70,.8)'; g.beginPath(); g.roundRect(4, 4, 248, 56, 18); g.fill()
    g.fillStyle = '#bfe6ff'; g.font = '700 30px Inter, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(game.race.opponent?.name || 'Friend', 128, 33)
    const tagTex = new THREE.CanvasTexture(c); tagTex.colorSpace = THREE.SRGBColorSpace
    const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: tagTex, depthWrite: false, transparent: true }))
    tag.scale.set(1.4, .35, 1); tag.position.y = 2.25; runner.root.add(tag)
    scene.add(runner.root)
    ghost = { runner, tag, tagTex, z: 3, x: 0 }
  }
  function removeGhost() {
    if (!ghost) return
    scene.remove(ghost.runner.root); ghost.runner.dispose(); ghost.tagTex.dispose(); ghost.tag.material.dispose(); ghost = null
  }
  const unitsOf = (phase, at, walls) => (phase === 'walls' ? (game.build?.words.length || 0) : at) + walls * 3
  function raceFrame(dt, realDt) {
    const r = game.race
    if (!game.run) return
    const total = (game.build?.words.length || 0) + game.run.level.steps.length * 3
    const mine = unitsOf(game.phase, game.build?.at || 0, game.run.stats.walls)
    const theirs = unitsOf(r.theirs.phase, r.theirs.at, r.theirs.walls)
    if (game.state === 'play' && performance.now() - r.sent > 150) {
      r.sent = performance.now()
      race.progress({ phase: game.phase, at: game.build?.at || 0, walls: game.run.stats.walls, score: game.run.stats.score + (game.build?.bonus || 0), lane: players[0].lane, lives: Math.max(0, Math.min(9, game.run.lives)), stumble: players[0].human.state() === 'stumble' })
    }
    const bar = (name, units, score, me) => `<div class="${me ? 'me' : 'them'}"><b>${esc(name)}</b><span><i style="--w:${Math.min(100, Math.round(units / total * 100))}%"></i></span><em>${score}</em></div>`
    if (!r.lastBars || performance.now() - r.lastBars > 200) {
      r.lastBars = performance.now()
      $('gr-race').innerHTML = bar('You', mine, game.run.stats.score + (game.build?.bonus || 0), true) + (r.gone ? '' : bar(r.opponent?.name || 'Friend', theirs, r.theirs.score, false))
      $('gr-race').querySelectorAll('i').forEach(i => { i.style.width = i.style.getPropertyValue('--w') })
    }
    if (ghost) {
      const targetZ = Math.max(-26, Math.min(4, -(theirs - mine) * 2.5 + (theirs === mine ? 1.2 : 0)))
      ghost.z += (targetZ - ghost.z) * Math.min(1, realDt * 2)
      const tx = laneX(Math.min(game.lanes - 1, r.theirs.lane), game.lanes)
      ghost.x += (tx - ghost.x) * Math.min(1, realDt * 10)
      ghost.runner.root.position.set(ghost.x, 0, ghost.z)
      const state = r.theirsDone ? (r.theirsDone.done ? 'celebrate' : 'defeat') : r.theirs.stumble ? 'stumble' : game.state === 'play' ? 'run' : 'idle'
      if (ghost.runner.state() !== state && !(state === 'run' && ghost.runner.state() === 'jump')) ghost.runner.set(state)
      ghost.runner.update(dt, { speed: Math.max(4, game.floor) })
    }
  }
  function renderRaceResult() {
    const el = $('gr-race-result'), r = game.race
    if (!el || !r) return
    const name = esc(r.opponent?.name || 'Your friend')
    if (!r.mine) return
    if (r.gone && !r.theirsDone) { el.className = 'gr-race-result win'; el.innerHTML = `<b>🏆 You win!</b><span>${name} left the race.</span>`; return }
    if (!r.theirsDone) { el.className = 'gr-race-result wait'; el.innerHTML = `<b>⏳ Waiting for ${name}…</b><span>Your score: ${r.mine.score}</span>`; return }
    const a = r.mine, b = r.theirsDone
    const won = a.done !== b.done ? a.done : a.score !== b.score ? a.score > b.score : null
    el.className = 'gr-race-result ' + (won === null ? 'tie' : won ? 'win' : 'lose')
    el.innerHTML = won === null ? `<b>🤝 It's a tie!</b><span>You both scored ${a.score}.</span>`
      : won ? `<b>🏆 You win the race!</b><span>You ${a.score} · ${name} ${b.score}${!b.done ? ` (${name} ran out of lives)` : ''}</span>`
      : `<b>${name} wins this one</b><span>You ${a.score} · ${name} ${b.score}. Ask for a rematch!</span>`
    if (won) { game.fireworks = Math.max(game.fireworks, 2.5); sound.level() }
  }

  // ---------------------------------------------------------------------------------------------------------
  // Input.
  // ---------------------------------------------------------------------------------------------------------
  const onKey = event => {
    if (event.target.closest?.('input, select, textarea')) return
    const key = event.key, one = players.length === 1
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', ' '].includes(key) && root.isConnected && game.state !== 'menu') event.preventDefault()
    if (game.state === 'play') {
      if (/^[1-4]$/.test(key) && players.length === 1 && Number(key) <= game.lanes) setLane(players[0], Number(key) - 1)
      else if (key === 'a' || key === 'A') moveLane(players[0], -1)
      else if (key === 'd' || key === 'D') moveLane(players[0], 1)
      else if (key === 'ArrowLeft') moveLane(one ? players[0] : players[1], -1)
      else if (key === 'ArrowRight') moveLane(one ? players[0] : players[1], 1)
      else if (key === ' ' || key === 'Enter') { if (game.wallState === 'waiting') go(); else players.forEach(p => p.human.state() === 'run' && p.human.set('jump')) }
      else if (key === 'w' || key === 'W') players[0].human.state() === 'run' && players[0].human.set('jump')
      else if (key === 'ArrowUp') (one ? players[0] : players[1]).human.state() === 'run' && (one ? players[0] : players[1]).human.set('jump')
      else if (key === 'Escape' || key === 'p' || key === 'P') pause()
    } else if (game.state === 'paused' && (key === 'Escape' || key === 'p' || key === 'P')) resume()
    else if (game.state === 'wrong' && (key === ' ' || key === 'Enter')) { event.preventDefault(); retry() }
    else if (game.state === 'results' && (key === 'r' || key === 'R')) begin(game.levelId, game.runMode)
    else if (game.state === 'learn' && key === 'Enter' && !event.target.closest?.('button')) $('gr-start')?.click()
  }
  function go() { if (game.wallState === 'waiting') { game.trainingGo = true; game.wallState = 'approach'; $('gr-go').hidden = true } }
  addEventListener('keydown', onKey)
  $('gr-left').onclick = () => moveLane(players[0], -1)
  $('gr-right').onclick = () => moveLane(players[0], 1)
  $('gr-go').onclick = go
  $('gr-pause-btn').onclick = pause
  $('gr-lanes').addEventListener('click', event => { const li = event.target.closest('[data-lane]'); if (li) setLane(players[0], Number(li.dataset.lane)) })
  // Tap or click on the floor: move to the nearest lane. Swipe left/right also works on phones.
  let swipe = null
  canvas.addEventListener('pointerdown', event => { swipe = { x: event.clientX, y: event.clientY, t: performance.now() } })
  canvas.addEventListener('pointerup', event => {
    if (!swipe || game.state !== 'play') return
    const dx = event.clientX - swipe.x
    if (Math.abs(dx) > 40 && performance.now() - swipe.t < 500) moveLane(players[0], Math.sign(dx))
    else {
      const rect = canvas.getBoundingClientRect(), v = new THREE.Vector3()
      let best = 0, bestD = Infinity
      for (let lane = 0; lane < game.lanes; lane++) {
        v.set(laneX(lane, game.lanes), 0, -3).project(camera)
        const sx = rect.left + (v.x + 1) / 2 * rect.width, d = Math.abs(sx - event.clientX)
        if (d < bestD) { bestD = d; best = lane }
      }
      setLane(players[0], best)
    }
    swipe = null
  })
  const onVisibility = () => { if (document.hidden && game.state === 'play') pause() }
  document.addEventListener('visibilitychange', onVisibility)

  // ---------------------------------------------------------------------------------------------------------
  // The frame loop.
  // ---------------------------------------------------------------------------------------------------------
  let last = performance.now(), alive = true, orbit = 0, frameTimes = [], clinkTimer = 0
  const look = new THREE.Vector3(), camTarget = new THREE.Vector3(), shackleA = new THREE.Vector3(), shackleB = new THREE.Vector3()
  function frame(now) {
    if (!alive) return
    requestAnimationFrame(frame)
    const realDt = Math.min(.05, (now - last) / 1000)
    last = now
    if (game.slow > 0) game.slow -= realDt
    const dt = realDt * (game.slow > 0 ? .32 : 1)
    const playing = game.state === 'play'
    let floor = 0
    if (playing) {
      for (const row of game.rows) { row.z += game.floor * dt; row.update(dt) }
      if (game.row?.active && game.row.z >= -.35) resolveRow()
      game.rows = game.rows.filter(row => { if (row.z > 14) { row.dispose(); return false } return true })
    }
    if (playing && game.phase === 'build') {
      floor = game.build.speed
      sound.rumble(0)
    } else if (playing && game.wall) {
      const wall = game.wall, speed = wallSpeed()
      const moving = ['approach', 'passing', 'blocked'].includes(game.wallState)
      if (moving) {
        wall.z += speed * dt
        floor = speed
      }
      if (game.wallState === 'approach' && game.runMode === 'training' && !game.trainingGo && wall.z >= -10.5) {
        game.wallState = 'waiting'; $('gr-go').hidden = false
      }
      if (game.wallState === 'approach' && wall.z + .5 >= -lockDistance()) resolve()
      if (game.wallState === 'blocked' && wall.z + .5 >= -.45) { wall.z = -.95; bump() }
      if (game.wallState === 'passing' && wall.z > 16) afterPass()
      if (game.wallState === 'sinking' && wall.sunk) { clearWall(); spawnWall(Math.max(SPAWN, (game.spawnDist || SPAWN) * .6)) }
      wall?.update(dt)
      const distance = game.wall ? Math.max(0, -(game.wall.z + .5)) : SPAWN
      sound.rumble(game.wall && game.wallState !== 'sinking' ? Math.max(0, 1 - distance / Math.min(60, game.spawnDist || SPAWN)) ** 2 : 0)
    } else if (playing && !game.wall) {
      game.gap -= dt
      floor = runSpeed()
      if (game.gap <= 0 && !game.run.stats.done) spawnWall()
      sound.rumble(0)
    }
    game.floor += (floor - game.floor) * (1 - Math.exp(-dt * 4))
    arena.update(dt, game.floor)
    if (arena.env === 'factory') {
      for (const top of arena.stackTops) if (Math.random() < dt * 2.2) effects.smoke(top)
      if (playing && Math.random() < dt * 1.5) effects.steam(new THREE.Vector3((Math.random() < .5 ? -1 : 1) * 6.4, -.2, -6 - Math.random() * 20))
    }
    effects.streaks(playing ? game.floor : 0)
    effects.update(dt, game.floor)

    // Runners.
    players.forEach(p => {
      const target = laneX(p.lane, game.lanes)
      const before = p.x
      p.x += (target - p.x) * (1 - Math.exp(-dt * 13))
      p.human.root.position.set(p.x, 0, p.z)
      const h = p.human
      if (playing && ['run', 'jump'].includes(h.state()) === false && h.state() !== 'stumble' && game.floor > .5) h.set('run')
      if (playing && h.state() === 'run' && game.floor < .3 && game.wallState !== 'blocked') h.set('idle')
      if (h.state() === 'stumble' && game.state !== 'play') h.set('idle')
      const stepped = h.update(dt, { speed: game.floor, lean: (p.x - before) / Math.max(dt, 1e-3) / 12 })
      if (stepped && playing) { sound.step(); effects.puff(new THREE.Vector3(p.x, .05, p.z + .1)) }
    })
    if (chain) {
      players[0].human.shackle.getWorldPosition(shackleA)
      if (players[1]) players[1].human.shackle.getWorldPosition(shackleB)
      chain.update(dt, shackleA, players[1] ? shackleB : null, game.floor)
      clinkTimer -= dt * game.floor
      if (clinkTimer < 0 && playing) { sound.clink(); clinkTimer = 1.2 + Math.random() * 2 }
    }

    if (game.race) raceFrame(dt, realDt)
    // Show which lane you're in: a strip on the floor, and the matching tablet or plate lights up.
    const me = players[0]
    if (me) {
      const showGlow = game.state === 'play' && !game.locked
      laneGlow.material.opacity += ((showGlow ? .55 : 0) - laneGlow.material.opacity) * Math.min(1, realDt * 8)
      laneGlow.position.x += (laneX(me.lane, game.lanes) - laneGlow.position.x) * Math.min(1, realDt * 16)
      if (game.row?.active) game.row.highlight(me.lane)
      if (game.wall && game.wallState === 'approach') game.wall.highlight(me.lane)
    }
    if (game.fireworks > 0) {
      game.fireworks -= realDt
      if (Math.random() < realDt * 5) {
        const colors = ['#ffd27a', '#7ad8ff', '#ff7ab8', '#9dff7a', '#ffffff']
        effects.sparks(new THREE.Vector3((Math.random() - .5) * 10, 5 + Math.random() * 4, -4 - Math.random() * 8), colors[Math.floor(Math.random() * colors.length)], 70)
        sound.pop?.()
      }
    }

    // Camera: behind the runners while playing, a slow orbit in menus.
    const cx = players.reduce((s, p) => s + p.x, 0) / players.length
    if (['play', 'countdown', 'wrong', 'paused'].includes(game.state)) {
      const portrait = camera.aspect < 1
      const wide = players.length === 2 || game.lanes === 4 ? 1 : 0
      camTarget.set(cx * .5, (portrait ? 5.2 : 3.6) + wide * .9, (portrait ? 9.4 : 6.4) + wide * 1.9)
      look.set(cx * .75, 1.7, -10)
      if (game.state === 'countdown') {
        // Intro: start high in front of the runner looking back, then swing round behind.
        game.intro = Math.min(1, game.intro + realDt / 2.6)
        const k = 1 - (1 - game.intro) ** 3, a = (1 - k) * Math.PI * .85
        camTarget.set(cx + Math.sin(a) * 9 * (1 - k * .3), 3.6 + (1 - k) * 5, Math.cos(a) * (6.4 + wide * 1.9) - (1 - k) * 2)
        look.set(cx, 1.3, -10 * k)
      }
    } else {
      orbit += dt * .12
      if (game.state === 'results' && game.fireworks > -2 && players[0]?.human.state() === 'celebrate') {
        // Hero shot: in front of the winner, low, slowly drifting.
        camTarget.set(cx + Math.sin(orbit * 2) * 1.6, 1.5, -4.4)
        look.set(cx, 1.25, 0)
      } else {
        const r = game.state === 'results' ? 5.2 : 6.5
        camTarget.set(cx + Math.sin(orbit) * r, 2.2 + Math.sin(orbit * .7) * .4, Math.cos(orbit) * r - 1)
        look.set(cx, 1.15, 0)
      }
    }
    if (playing) camTarget.y += Math.sin(now / 1000 * 9.5) * .03 * Math.min(1, game.floor / 4)
    camera.position.lerp(camTarget, 1 - Math.exp(-dt * 4))
    const fovTarget = baseFov + (playing ? Math.min(11, game.floor * .5) : 0)
    if (Math.abs(camera.fov - fovTarget) > .05) { camera.fov += (fovTarget - camera.fov) * (1 - Math.exp(-dt * 3)); camera.updateProjectionMatrix() }
    if (game.shake > 0) { game.shake -= dt; camera.position.x += (Math.random() - .5) * game.shake * .5; camera.position.y += (Math.random() - .5) * game.shake * .4 }
    camera.lookAt(look)
    arena.follow(cx)
    repoView.update(dt)
    learnView?.update(dt)
    if (composer) composer.render(dt); else renderer.render(scene, camera)

    // Keep the frame rate up on weaker laptops by lowering the resolution a little.
    frameTimes.push(realDt)
    if (frameTimes.length >= 90) {
      const avg = frameTimes.reduce((a, b) => a + b, 0) / frameTimes.length
      frameTimes = []
      if (avg > 1 / 38 && pixelRatio > .7) { pixelRatio = Math.max(.7, pixelRatio - .15); renderer.setPixelRatio(pixelRatio); composer?.setPixelRatio?.(pixelRatio); resize() }
    }
  }

  observer.observe(shell)
  resize()
  home()
  requestAnimationFrame(frame)
  const unlock = () => sound.ready()
  addEventListener('pointerdown', unlock, { once: true })
  addEventListener('keydown', unlock, { once: true })

  const destroy = () => {
    alive = false
    removeEventListener('keydown', onKey)
    document.removeEventListener('visibilitychange', onVisibility)
    observer.disconnect()
    clearInterval(learnTimer)
    sound.close()
    clearWall(); chain?.dispose()
    for (const p of players) p.human.dispose()
    effects.dispose()
    laneGlow.geometry.dispose(); laneGlow.material.dispose(); laneGlowTex.dispose()
    arena.dispose()
    envMap.dispose(); pmrem.dispose()
    composer?.dispose?.()
    renderer.dispose()
  }
  addEventListener('pagehide', destroy, { once: true })
  return { destroy, debug: { game, players, renderer, get wall() { return game.wall }, begin, home } }
}
