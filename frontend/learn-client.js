// Git Lab ("Learn"): learn Git in small steps on one simple screen. Works on phones and laptops.
//   Home:    one Continue button, a short path of levels, and two optional extras (Git Rush, real Git setup).
//   Lesson:  what to do (and what each word means) → build the command by tapping words or typing → run it →
//            the picture shows what Git did, and a short sentence explains it.
//   Setup:   install Git and connect GitHub on your own computer, step by step, with a check at the end.
import { gitQuest, WORLDS } from '/git-lab-client.js'
import { createGitView, areasOf } from '/git-view.js'
import { explainLine, tokenize } from '/git-words.js'
import { icon, PART_ICONS } from '/icons.js'

const { run, LEVELS, Git, targetOf, levelDone, shape } = gitQuest
const xpOf = level => level.type === 'lesson' ? 50 : 100
const clone = value => JSON.parse(JSON.stringify(value))
const failedOutput = text => /^(Try:|fatal|error|usage|Author identity unknown|Aborting|bash:|Nothing specified|Automatic merge failed|! \[rejected\])/im.test(text) || /command not found|did not match any/.test(text)
const shuffle = (list, seed) => { const out = [...list]; let s = seed || 7; for (let i = out.length - 1; i > 0; i--) { s = s * 16807 % 2147483647; const j = s % (i + 1); [out[i], out[j]] = [out[j], out[i]] } return out }
const wordText = token => typeof token === 'object' ? `"${token.value}"` : token

export async function learn({ params, show, safe, api, notify, session }) {
  const progress = await api('git-lab').catch(() => ({ levels: [], xp: 0, badges: [] }))
  const done = new Set(progress.levels || [])
  const $ = id => document.getElementById(id)
  const colour = text => safe(text).replace(/&lt;(\/?)([gry])&gt;/g, (match, close, kind) => close ? '</span>' : `<span class="t-${kind}">`)
  const view = params.get('view')
  if (view === 'setup') return setup()
  const partId = params.get('part')
  if (partId && WORLDS.some(world => world.id === partId)) return part(WORLDS.find(world => world.id === partId))
  const levelId = params.get('level')
  if (levelId && LEVELS.some(level => level.id === levelId)) return lesson(LEVELS.find(level => level.id === levelId))
  return home()

  // ----- Home ---------------------------------------------------------------------------------------------------
  function home() {
    const next = LEVELS.find(level => !done.has(level.id))
    const xp = LEVELS.filter(level => done.has(level.id)).reduce((total, level) => total + xpOf(level), 0)
    show(`<section class="ln-home">
      <header class="ln-hero"><div><h1>Learn Git</h1><p>Short steps. Type or tap a command, watch what Git does. Works on your phone.</p></div>
        <div class="ln-stats"><b>${xp}</b><span>XP</span><b>${done.size}/${LEVELS.length}</b><span>levels</span></div></header>
      <a class="ln-continue" href="/?page=git-lab&level=${(next || LEVELS[0]).id}">
        <span class="ln-continue-icon">${icon(next ? 'play' : 'trophy')}</span>
        <span><small>${next ? (done.size ? 'Continue' : 'Start here') : 'All levels done! Replay any'}</small><b>${safe((next || LEVELS[0]).title)}</b>
          <em>${safe((next || LEVELS[0]).world.title)} · ${(next || LEVELS[0]).type === 'lesson' ? 'about 2 minutes' : 'challenge'}</em></span>
        <progress max="${LEVELS.length}" value="${done.size}" aria-label="Progress"></progress></a>
      <ol class="ln-path">${WORLDS.map((world, w) => {
        const finished = world.levels.filter(level => done.has(level.id)).length
        return `<li class="ln-world${finished === world.levels.length ? ' is-done' : ''}"><header>${icon(...PART_ICONS[world.id])}<div><small>Part ${w + 1}</small><h2>${safe(world.title)}</h2></div><b>${finished}/${world.levels.length}</b></header>
          <ol><li><a href="/?page=git-lab&part=${world.id}" class="ln-node ln-watch${localStorage.getItem('ln-watched-' + world.id) ? ' is-seen' : ''}"><i aria-hidden="true">${icon('eye')}</i><span>Watch first: every command + a simulation</span></a></li>${world.levels.map(level => `<li><a href="/?page=git-lab&level=${level.id}" class="ln-node${done.has(level.id) ? ' is-done' : ''}${next?.id === level.id ? ' is-next' : ''}">
            <i aria-hidden="true">${done.has(level.id) ? '✓' : level.type === 'lesson' ? '' : '★'}</i><span>${safe(level.title.replace(/^Challenge: /, ''))}</span>${level.type === 'challenge' ? '<small>Challenge</small>' : ''}</a></li>`).join('')}</ol></li>`
      }).join('')}</ol>
      <div class="ln-extras">
        <a class="ln-extra" href="/?page=git-rush">${icon('gamepad', 'violet')}<b>Play Git Rush</b><small>A 3D survival game: run through the wall with the right next command. Phones too.</small></a>
        <a class="ln-extra" href="/?page=git-lab&view=setup">${icon('laptop', 'blue')}<b>Use Git on your computer</b><small>Optional: install Git and connect GitHub, step by step.${progress.github_verified_at ? ' ✅ Done' : ''}</small></a>
      </div>
      <details class="ln-board"><summary>${icon('trophy', 'amber')} Leaderboard and badges</summary>
        <div class="ln-badges">${progress.badges?.length ? progress.badges.map(badge => `<span>${badge.emoji} ${safe(badge.title)}</span>`).join('') : '<p class="muted">Finish "Save a snapshot" to earn your first badge.</p>'}</div>
        <ol class="ln-board-list" id="ln-board"><li class="muted">Loading…</li></ol>
        <label class="ln-optout"><input type="checkbox" id="ln-onboard" ${progress.on_board === false ? '' : 'checked'}> Show me on the leaderboard and my badges on my profile</label></details>
    </section>`)
    document.querySelector('.ln-board').addEventListener('toggle', async event => {
      if (!event.target.open) return
      try {
        const board = await api('git-lab/leaderboard')
        $('ln-board').innerHTML = board.top.length ? board.top.map(row => `<li class="${row.you ? 'is-you' : ''}"><b>#${row.rank}</b><span>${safe(row.name)}</span><small>${row.badges.join(' ')}</small><strong>${row.xp} XP</strong></li>`).join('')
          : `<li class="muted">No one from ${safe(board.college || 'your campus')} yet. Be the first!</li>`
      } catch (error) { $('ln-board').innerHTML = `<li class="muted">${safe(error.message)}</li>` }
    }, { once: true })
    $('ln-onboard').addEventListener('change', event => api('git-lab/settings', 'PUT', { leaderboard: event.target.checked }).catch(error => { event.target.checked = !event.target.checked; notify(error.message) }))
  }

  // ----- Lesson -------------------------------------------------------------------------------------------------
  function lesson(level) {
    const index = LEVELS.indexOf(level), nextLevel = LEVELS[index + 1]
    let state = level.start(), step = 0, finished = false, hints = 0, transcript = []
    const goal = level.type === 'challenge' ? targetOf(level) : null
    const isLesson = level.type === 'lesson'
    show(`<section class="ln-lesson">
      <header class="ln-top"><a href="/?page=git-lab" class="ln-back" aria-label="Back to Learn Git">←</a>
        <div><small>${safe(level.world.title)} · ${index + 1}/${LEVELS.length}</small><h1>${safe(level.title)}</h1></div>
        <ol class="ln-dots" id="ln-dots" aria-label="Steps"></ol></header>
      <div class="ln-grid">
        <div class="ln-left">
          <article class="ln-task" id="ln-task" aria-live="polite"></article>
          <div class="ln-builder">
            <form id="ln-form" class="ln-input"><span aria-hidden="true">$</span>
              <input id="ln-command" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="tap words below, or type here" aria-label="Command">
              <button type="button" id="ln-undo" title="Remove the last word" aria-label="Remove the last word">⌫</button>
              <button type="submit" class="primary" id="ln-run">Run ▶</button></form>
            <div class="ln-chips" id="ln-chips" aria-label="Words you can use"></div>
          </div>
          <div class="ln-reply" id="ln-reply" aria-live="polite" hidden></div>
          <div class="ln-help"><button type="button" id="ln-hint">💡 Hint</button><button type="button" id="ln-reset">↺ Start over</button></div>
        </div>
        <figure class="ln-view"><canvas id="ln-canvas" aria-label="Picture of your repository: folder, staging area and commits"></canvas>
          <figcaption>Your project as Git sees it. Circles are commits (saved snapshots); labels show branches.</figcaption></figure>
      </div>
      <div class="ln-done" id="ln-done" hidden></div>
    </section>`)
    // The picture.
    const canvas = $('ln-canvas'), gitView = createGitView(canvas, { header: false })
    const sizeCanvas = () => {
      const width = canvas.parentElement.clientWidth, tall = width < 640
      const units = tall ? [900, 900] : [1680, 860]
      gitView.resize(...units)
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      canvas.width = Math.round(width * dpr); canvas.height = Math.round(width * units[1] / units[0] * dpr)
      canvas.style.height = Math.round(width * units[1] / units[0]) + 'px'
      paint()
    }
    const paint = message => gitView.show({ state, goal, title: level.title, areas: areasOf(state, Git), matches: Boolean(goal) && shape(state) === shape(goal) }, message)
    let last = performance.now(), alive = true
    const loop = now => { if (!alive) return; gitView.update((now - last) / 1000); last = now; requestAnimationFrame(loop) }
    requestAnimationFrame(loop)
    addEventListener('resize', sizeCanvas)
    addEventListener('pagehide', () => { alive = false }, { once: true })
    sizeCanvas()

    const input = $('ln-command')
    // Words to build from: this step's words (lessons) or every word of the solution (challenges), mixed up.
    const wordsNow = () => {
      const lines = isLesson ? [level.steps[Math.min(step, level.steps.length - 1)].try] : level.solution
      const seen = new Set(), words = []
      for (const line of lines) for (const token of tokenize(line)) { const text = wordText(token); if (!seen.has(text)) { seen.add(text); words.push(text) } }
      return shuffle(words, index * 31 + step + 3)
    }
    function renderChips() {
      const used = input.value.match(/"[^"]*"|\S+/g) || []
      $('ln-chips').innerHTML = wordsNow().map(word => `<button type="button" class="ln-chip${used.includes(word) ? ' is-used' : ''}${word.startsWith('"') ? ' is-value' : word === 'git' ? ' is-git' : /^-/.test(word) ? ' is-flag' : ''}" data-word="${safe(word)}">${safe(word)}</button>`).join('')
    }
    function renderTask(feedback) {
      $('ln-dots').innerHTML = isLesson ? level.steps.map((s, i) => `<li class="${i < step ? 'is-done' : i === step && !finished ? 'is-current' : ''}"></li>`).join('') : `<li class="${finished ? 'is-done' : 'is-current'}"></li>`
      if (finished) return
      if (isLesson) {
        const current = level.steps[step], firstWorld = WORLDS.indexOf(level.world) === 0
        $('ln-task').innerHTML = `${step === 0 ? `<p class="ln-why">${safe(level.what)}</p>` : ''}
          ${feedback || ''}
          <p class="ln-do"><small>Step ${step + 1} of ${level.steps.length} · run this command</small><code>${safe(current.try)}</code></p>
          <details class="ln-words"${firstWorld || step === 0 ? ' open' : ''}><summary>What does each word mean?</summary>
            <dl>${explainLine(current.try).map(w => `<dt>${safe(w.word)}</dt><dd>${safe(w.meaning)}</dd>`).join('')}</dl></details>`
      } else {
        const unseen = !localStorage.getItem('ln-watched-' + level.world.id)
        $('ln-task').innerHTML = `${feedback || ''}${unseen ? `<div class="ln-feedback is-info">New to these commands? <a href="/?page=git-lab&part=${level.world.id}">Watch this part's simulation first</a> (2 minutes).</div>` : ''}<p class="ln-why"><b>Challenge:</b> ${safe(level.story)}</p>
          <p class="muted ln-small">The dashed tree in the picture is the goal. Make yours look the same, in any order. Stuck? Tap 💡 Hint.</p>`
      }
    }
    function reply(text, ok) {
      $('ln-reply').hidden = !text && ok !== false
      $('ln-reply').innerHTML = text ? `<pre class="${ok ? '' : 't-bad'}">${colour(text)}</pre>` : ''
    }
    function feedbackCard(kind, text) { return `<div class="ln-feedback is-${kind}">${kind === 'good' ? '✅' : kind === 'info' ? 'ℹ️' : '🤔'} ${safe(text)}</div>` }

    function execute(line) {
      line = line.trim()
      if (!line || finished) return
      const prev = clone(state)
      transcript.push(line)
      const output = run(state, line)
      const text = typeof output === 'string' ? output : ''
      const failed = failedOutput(text)
      reply(text || (failed ? '' : '(Git ran it. No message: it worked quietly.)'), !failed)
      input.value = ''
      const changed = Object.keys(state.commits).length !== Object.keys(prev.commits).length ? 'New commit saved' : prev.head !== state.head ? `Switched to ${state.head}` : !prev.initialized && state.initialized ? 'Repository created' : null
      paint(failed ? null : changed)
      if (isLesson) {
        const current = level.steps[step]
        if (current.check(state, line)) {
          step++
          if (step >= level.steps.length) return complete(current.explain)
          renderTask(feedbackCard('good', current.explain))
        } else {
          const readOnly = /^git config( --global)? user\.(name|email)$/.test(line)
          renderTask(feedbackCard('try', failed ? 'Git said no: read its reply below, then try the command shown again.'
            : readOnly ? 'That only asks Git for the value. Add the quoted text at the end to set it.'
            : `That ran, but this step needs: ${current.try}`))
        }
      } else {
        if (failed) renderTask(feedbackCard('try', 'Git refused that one. Its reply is below.'))
        else renderTask(feedbackCard('info', 'Compare your tree with the goal in the picture.'))
      }
      if (levelDone(level, state, step)) complete()
      renderChips()
    }
    function complete(lastExplain) {
      finished = true
      renderTask()
      const first = !done.has(level.id)
      done.add(level.id)
      $('ln-done').hidden = false
      $('ln-done').innerHTML = `<div class="ln-done-card" role="dialog" aria-labelledby="ln-done-title">
        <div class="ln-done-burst" aria-hidden="true">${hints ? '🎉' : '⭐'}</div><h2 id="ln-done-title">${isLesson ? 'Lesson complete!' : 'Challenge solved!'}</h2>
        ${lastExplain ? `<p>${safe(lastExplain)}</p>` : ''}<p class="ln-done-xp">${first ? `+${xpOf(level)} XP` : 'Already completed'}${hints ? '' : ' · no hints needed'}</p>
        <div>${nextLevel ? `<a class="button primary" href="/?page=git-lab&level=${nextLevel.id}">Next: ${safe(nextLevel.title.replace(/^Challenge: /, ''))} →</a>` : '<a class="button primary" href="/?page=git-lab&view=setup">Now use Git for real →</a>'}
          ${nextLevel?.type === 'challenge' ? `<a class="button" href="/?page=git-lab&part=${level.world.id}">Review this part first</a>` : ''}<a class="button" href="/?page=git-lab">All levels</a></div></div>`
      $('ln-done').querySelector('.primary').focus()
      if (first) api('git-lab/level', 'PUT', { level: level.id, commands: transcript }).catch(error => { done.delete(level.id); notify(error?.message || 'Progress could not be saved. Check your connection.') })
    }

    $('ln-chips').addEventListener('click', event => {
      const chip = event.target.closest('[data-word]'); if (!chip) return
      input.value = (input.value.trim() + ' ' + chip.dataset.word).trim()
      renderChips(); input.focus({ preventScroll: true })
    })
    $('ln-undo').addEventListener('click', () => { const words = input.value.match(/"[^"]*"|\S+/g) || []; words.pop(); input.value = words.join(' '); renderChips() })
    input.addEventListener('input', renderChips)
    $('ln-form').addEventListener('submit', event => { event.preventDefault(); execute(input.value) })
    $('ln-reset').addEventListener('click', () => { state = level.start(); step = 0; finished = false; transcript = []; reply(''); input.value = ''; $('ln-done').hidden = true; renderTask(); renderChips(); paint() })
    // Hints: lessons fill in the next word; challenges reveal the next solution command one at a time.
    $('ln-hint').addEventListener('click', () => {
      hints++
      if (isLesson) {
        const target = tokenize(level.steps[step]?.try || '').map(wordText)
        const have = input.value.match(/"[^"]*"|\S+/g) || []
        const ok = have.every((word, i) => word === target[i])
        input.value = (ok ? [...have, target[have.length]] : target.slice(0, 1)).filter(Boolean).join(' ')
        renderChips()
        renderTask(feedbackCard('info', ok ? 'Added the next word for you.' : 'Some words were out of order, so I started it again with the first word.'))
      } else {
        const line = level.solution[Math.min(hints - 1, level.solution.length - 1)]
        renderTask(feedbackCard('info', `One way to start: ${hints > 1 ? `step ${Math.min(hints, level.solution.length)} of ${level.solution.length}: ` : ''}${line}`))
      }
    })
    renderTask(); renderChips()
  }

  // ----- Part overview: every command in the part, then a simulation that runs them on the picture -----------------
  function part(world) {
    localStorage.setItem('ln-watched-' + world.id, '1')
    const lessons = world.levels.filter(level => level.type === 'lesson'), challenges = world.levels.filter(level => level.type === 'challenge')
    const firstOpen = world.levels.find(level => !done.has(level.id)) || world.levels[0]
    // The simulation: each lesson from its own starting point, one command at a time, with the lesson's explanation.
    const frames = []
    for (const level of lessons) {
      let state = level.start()
      frames.push({ state: clone(state), lesson: level, caption: level.what, command: null })
      for (const s of level.steps) {
        const output = run(state, s.try)
        frames.push({ state: clone(state), lesson: level, caption: s.explain, command: s.try, output: typeof output === 'string' ? output : '' })
      }
    }
    const [iconName, tone] = PART_ICONS[world.id]
    show(`<section class="ln-part">
      <header class="ln-top"><a href="/?page=git-lab" class="ln-back" aria-label="Back to Learn Git">←</a>${icon(iconName, tone)}
        <div><small>Part ${WORLDS.indexOf(world) + 1} · watch first</small><h1>${safe(world.title)}</h1></div></header>
      <p class="ln-part-intro">Here is every command in this part and what it does. Then watch them run on a real (practice) repository, one step at a time. After that, the lessons and challenges will feel familiar.</p>
      <ol class="ln-cmds">${lessons.map(level => `<li class="ln-cmd"><div class="ln-cmd-head">${icon('terminal', tone)}<div><b>${safe(level.title)}</b><code>${safe(level.command)}</code></div></div>
        <p>${safe(level.what)}</p><p class="muted"><b>Underneath:</b> ${safe(level.under)}</p></li>`).join('')}</ol>
      <section class="ln-sim" aria-label="Simulation">
        <header><h2>${icon('eye', tone)} Watch it happen</h2><span id="ln-sim-count"></span></header>
        <div class="ln-sim-grid">
          <div class="ln-sim-text">
            <small id="ln-sim-lesson"></small>
            <div class="ln-sim-term"><span>$</span> <code id="ln-sim-command"></code><i class="ln-caret" aria-hidden="true"></i></div>
            <pre id="ln-sim-output" hidden></pre>
            <p id="ln-sim-caption" aria-live="polite"></p>
            <div class="ln-sim-controls">
              <button type="button" id="ln-sim-prev" aria-label="Previous step">${icon('prev')}</button>
              <button type="button" class="primary" id="ln-sim-play" aria-label="Play">${icon('play')}<span>Play</span></button>
              <button type="button" id="ln-sim-next" aria-label="Next step">${icon('next')}</button>
              <button type="button" id="ln-sim-restart" aria-label="Start again">${icon('restart')}</button>
            </div>
            <progress id="ln-sim-progress" max="${frames.length - 1}" value="0"></progress>
          </div>
          <figure class="ln-view"><canvas id="ln-sim-canvas" aria-label="Picture of the repository during the simulation"></canvas></figure>
        </div>
      </section>
      <div class="ln-part-next"><a class="button primary" href="/?page=git-lab&level=${firstOpen.id}">${icon('play')} Start: ${safe(firstOpen.title.replace(/^Challenge: /, ''))}</a>
        ${challenges.length ? `<p class="muted">Then the challenge${challenges.length > 1 ? 's' : ''}: ${challenges.map(c => safe(c.title.replace(/^Challenge: /, ''))).join(' · ')}</p>` : ''}</div>
    </section>`)
    const canvas = $('ln-sim-canvas'), gitView = createGitView(canvas, { header: false })
    let index = 0, playing = false, timer = null, typing = null
    const sizeCanvas = () => {
      const width = canvas.parentElement.clientWidth, tall = width < 640, units = tall ? [900, 900] : [1680, 860]
      gitView.resize(...units)
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      canvas.width = Math.round(width * dpr); canvas.height = Math.round(width * units[1] / units[0] * dpr)
      canvas.style.height = Math.round(width * units[1] / units[0]) + 'px'
      showFrame(index, false)
    }
    function showFrame(i, animate = true) {
      index = Math.max(0, Math.min(frames.length - 1, i))
      const frame = frames[index], prev = frames[index - 1]
      const fresh = frame.command && prev && Object.keys(frame.state.commits).length > Object.keys(prev.state.commits).length
      gitView.show({ state: frame.state, goal: null, title: frame.lesson.title, areas: areasOf(frame.state, Git), matches: false }, fresh ? 'New commit saved' : null)
      $('ln-sim-lesson').textContent = frame.lesson.title
      $('ln-sim-count').textContent = `Step ${index + 1} of ${frames.length}`
      $('ln-sim-progress').value = index
      $('ln-sim-caption').textContent = frame.caption
      const out = $('ln-sim-output')
      out.hidden = !frame.output; out.innerHTML = frame.output ? colour(frame.output) : ''
      clearInterval(typing)
      const text = frame.command || '(starting point)', code = $('ln-sim-command')
      if (!animate || !frame.command) { code.textContent = text; return }
      let n = 0
      code.textContent = ''
      typing = setInterval(() => { code.textContent = text.slice(0, ++n); if (n >= text.length) clearInterval(typing) }, 28)
    }
    const setPlaying = on => {
      playing = on
      $('ln-sim-play').innerHTML = `${icon(on ? 'pause' : 'play')}<span>${on ? 'Pause' : 'Play'}</span>`
      $('ln-sim-play').setAttribute('aria-label', on ? 'Pause' : 'Play')
      clearInterval(timer)
      if (on) timer = setInterval(() => { if (index >= frames.length - 1) return setPlaying(false); showFrame(index + 1) }, 3600)
    }
    $('ln-sim-play').addEventListener('click', () => { if (!playing && index >= frames.length - 1) showFrame(0); setPlaying(!playing); if (playing) showFrame(index + 1) })
    $('ln-sim-next').addEventListener('click', () => { setPlaying(false); showFrame(index + 1) })
    $('ln-sim-prev').addEventListener('click', () => { setPlaying(false); showFrame(index - 1) })
    $('ln-sim-restart').addEventListener('click', () => { setPlaying(false); showFrame(0) })
    let last = performance.now(), alive = true
    const loop = now => { if (!alive) return; gitView.update((now - last) / 1000); last = now; requestAnimationFrame(loop) }
    requestAnimationFrame(loop)
    addEventListener('resize', sizeCanvas)
    addEventListener('pagehide', () => { alive = false; clearInterval(timer); clearInterval(typing) }, { once: true })
    sizeCanvas()
  }

  // ----- Setup on your own computer -------------------------------------------------------------------------------
  function setup() {
    const saved = JSON.parse(localStorage.getItem('git-setup') || '{}')
    const os = saved.os || (/Mac/i.test(navigator.platform) ? 'mac' : /Linux/i.test(navigator.platform) ? 'linux' : 'windows')
    const name = session?.profile?.name || 'Your Name'
    const email = saved.email || '', user = saved.username || progress.github_username || ''
    const shell = os === 'windows' ? 'PowerShell' : 'Terminal'
    const commands = {
      install: { windows: ['winget install --id Git.Git -e --source winget'], mac: ['xcode-select --install'], linux: ['sudo apt update && sudo apt install -y git'] },
      cli: { windows: ['winget install --id GitHub.cli -e'], mac: ['brew install gh'], linux: ['sudo apt install -y gh'] },
    }
    const code = lines => `<div class="gs-code"><pre>${lines.map(safe).join('\n')}</pre><button type="button" class="gs-copy" data-copy="${safe(lines.join('\n'))}">Copy</button></div>`
    const steps = [
      { key: 'install', title: 'Install Git', why: 'Git is the program that saves versions of your project.',
        body: `<p>Open <b>${shell}</b> ${os === 'windows' ? '(press the Windows key, type "PowerShell", press Enter)' : os === 'mac' ? '(press ⌘ Space, type "Terminal")' : ''} and paste:</p>${code(commands.install[os])}
          <p class="gs-check-line">Then check it worked: ${code(['git --version'])}You should see something like <code>git version 2.4x</code>.${os === 'windows' ? ' If not, close and reopen PowerShell first. No winget? Use the installer at <a href="https://git-scm.com/download/win" target="_blank" rel="noopener noreferrer">git-scm.com</a> with the default options.' : ''}</p>` },
      { key: 'identity', title: 'Tell Git your name and email', why: 'Git writes these on every commit, so teammates know who changed what.',
        body: `<label>The email you'll use on GitHub<input type="email" id="gs-email" value="${safe(email)}" placeholder="you@college.edu"></label>
          ${code([`git config --global user.name "${name}"`, `git config --global user.email "${email || 'you@college.edu'}"`, 'git config --global init.defaultBranch main'])}` },
      { key: 'account', title: 'Create a GitHub account', why: 'GitHub stores your projects online so you can share them and work in teams.',
        body: `<p>Sign up at <a href="https://github.com/signup" target="_blank" rel="noopener noreferrer">github.com/signup</a> with the <b>same email</b>. Students get free extras with the <a href="https://education.github.com/pack" target="_blank" rel="noopener noreferrer">Student Pack</a>.</p>
          <label>Your GitHub username<input id="gs-username" value="${safe(user)}" placeholder="e.g. asha-codes" maxlength="39"></label>` },
      { key: 'login', title: 'Connect this computer to GitHub', why: 'This lets your computer upload (push) to your GitHub account safely.',
        body: `<p>Install the GitHub tool and sign in:</p>${code([...commands.cli[os], 'gh auth login'])}
          <p class="muted">When it asks, choose <b>GitHub.com → HTTPS → Yes → Login with a web browser</b>, then follow the browser.</p>` },
      { key: 'push', title: 'Upload your first project', why: 'This makes a repository called git-quest and pushes your first commit to GitHub.',
        body: `${code(['mkdir git-quest', 'cd git-quest', os === 'windows' ? 'Set-Content README.md "# Git Quest"' : 'echo "# Git Quest" > README.md', 'git init', 'git add README.md', 'git commit -m "My first commit"', 'gh repo create git-quest --public --source=. --push'])}
          <p class="muted">Every line is something you practised in Learn Git: init, add, commit, and push.</p>` },
    ]
    const doneSteps = saved.done || {}
    const count = steps.filter(s => doneSteps[s.key]).length
    const current = steps.find(s => !doneSteps[s.key])?.key
    show(`<section class="ln-setup">
      <header class="ln-top"><a href="/?page=git-lab" class="ln-back" aria-label="Back to Learn Git">←</a><div><small>Optional</small><h1>Use Git on your computer</h1></div></header>
      <p class="ln-setup-intro">About 10 minutes. You'll install Git, connect GitHub, and upload a first project. We check GitHub at the end.</p>
      ${progress.github_verified_at ? `<div class="ln-feedback is-good">✅ Done! Verified as <a href="https://github.com/${safe(progress.github_username)}" target="_blank" rel="noopener noreferrer">@${safe(progress.github_username)}</a>. Your profile links to it.</div>` : ''}
      <div class="gs-os" role="radiogroup" aria-label="Your computer">${[['windows', '🪟 Windows'], ['mac', '🍎 Mac'], ['linux', '🐧 Linux']].map(([key, label]) =>
        `<label><input type="radio" name="gs-os" value="${key}" ${os === key ? 'checked' : ''}><span>${label}</span></label>`).join('')}</div>
      <div class="ln-setup-progress"><progress max="${steps.length + 1}" value="${count + (progress.github_verified_at ? 1 : 0)}"></progress><span>${count} of ${steps.length} steps done</span></div>
      <ol class="ln-steps">${steps.map((s, i) => `<li class="ln-step${doneSteps[s.key] ? ' is-done' : ''}${current === s.key ? ' is-current' : ''}">
        <details${current === s.key ? ' open' : ''}><summary><span class="ln-step-n">${doneSteps[s.key] ? '✓' : i + 1}</span><span><b>${s.title}</b><small>${s.why}</small></span></summary>
          <div class="ln-step-body">${s.body}<button type="button" class="ln-step-done ${doneSteps[s.key] ? '' : 'primary'}" data-step="${s.key}">${doneSteps[s.key] ? 'Mark as not done' : 'I did this ✓'}</button></div></details></li>`).join('')}
        <li class="ln-step${progress.github_verified_at ? ' is-done' : ''}${!current && !progress.github_verified_at ? ' is-current' : ''}"><details${!current ? ' open' : ''}><summary><span class="ln-step-n">${progress.github_verified_at ? '✓' : steps.length + 1}</span><span><b>Check it worked</b><small>We look at GitHub's public data for your account, the git-quest repo and its commit.</small></span></summary>
          <div class="ln-step-body"><button type="button" class="primary" id="gs-verify">Check my GitHub</button><div id="gs-result" aria-live="polite"></div></div></details></li></ol>
    </section>`)
    const persist = patch => { Object.assign(saved, patch); localStorage.setItem('git-setup', JSON.stringify(saved)) }
    for (const option of document.querySelectorAll('[name="gs-os"]')) option.addEventListener('change', () => { persist({ os: option.value }); setup() })
    $('gs-email').addEventListener('change', event => { persist({ email: event.target.value.trim() }); setup() })
    $('gs-username').addEventListener('change', event => persist({ username: event.target.value.trim().replace(/^@/, '') }))
    for (const button of document.querySelectorAll('[data-step]')) button.addEventListener('click', () => { persist({ done: { ...saved.done, [button.dataset.step]: !saved.done?.[button.dataset.step] } }); setup() })
    for (const copy of document.querySelectorAll('[data-copy]')) copy.addEventListener('click', async () => {
      await navigator.clipboard.writeText(copy.dataset.copy).catch(() => {})
      copy.textContent = 'Copied ✓'; setTimeout(() => { copy.textContent = 'Copy' }, 1500)
    })
    $('gs-verify').addEventListener('click', async event => {
      const username = (saved.username || $('gs-username')?.value || '').trim().replace(/^@/, '')
      const result = $('gs-result')
      if (!username) { result.innerHTML = '<p class="error">Add your GitHub username in step 3 first.</p>'; return }
      event.target.disabled = true; result.innerHTML = '<p class="muted">Checking GitHub…</p>'
      try {
        const check = await api('git-lab/verify', 'POST', { username })
        const row = (ok, text, fix) => `<li class="${ok ? 'ok' : 'bad'}">${ok ? '✅' : '❌'} ${text}${ok ? '' : `<small>${fix}</small>`}</li>`
        result.innerHTML = `<ul class="gs-results">${row(check.account, `GitHub account <b>@${safe(username)}</b>`, 'Check the spelling of your username (step 3).')}
          ${row(check.repository, 'Repository <b>git-quest</b>', 'Do step 5. The repo must be public and named exactly git-quest.')}
          ${row(check.commit, `First commit${check.message ? `: “${safe(check.message)}”` : ''}`, 'Commit and push README.md (step 5).')}</ul>
          ${check.verified ? '<p class="gs-done">🎉 Your computer is connected to GitHub and you pushed your first commit!</p>' : ''}`
        if (check.verified) { notify('GitHub connected! 🎉'); progress.github_verified_at = new Date().toISOString(); progress.github_username = username; setTimeout(setup, 1800) }
      } catch (error) { result.innerHTML = `<p class="error">${safe(error.message)}</p>` }
      finally { event.target.disabled = false }
    })
  }
}
