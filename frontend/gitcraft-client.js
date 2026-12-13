// GitCraft page shell: the HUD around the 3D view. The engine itself (three.js, ~200 KB gzipped)
// is only downloaded when this page opens, so the rest of Campus Commons stays as light as before.
export async function gitcraft({ params, show, safe, api, notify }) {
  const $ = id => document.getElementById(id)
  // Phones and tablets get Git Quest: the 3D lab needs a keyboard and mouse. Touch laptops still get 3D.
  const touchOnly = (matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches) || innerWidth < 600
  const webgl2 = (() => { try { return !!document.createElement('canvas').getContext('webgl2') } catch { return false } })()
  if (touchOnly || !webgl2) {
    show(`<section class="hero"><h1>GitCraft 3D</h1><p>${touchOnly ? 'GitCraft needs a keyboard and mouse, so it runs on laptops and desktops.' : 'This browser can\'t run 3D graphics (WebGL 2 is off or unsupported).'}
      Git Quest teaches the same commands and works everywhere.</p></section>
      <section class="panel gc-lite"><a class="button primary" href="/?page=git-lab">Play Git Quest →</a></section>`)
    return
  }
  const progress = await api('git-lab').catch(() => ({ levels: [] }))
  show(`<section class="gc" aria-label="GitCraft">
    <div class="gc-screen" id="gc-screen">
      <div class="gc-loading" id="gc-loading"><b>GitCraft</b><span id="gc-loading-label">Loading…</span><progress id="gc-loading-bar" max="1" value="0"></progress></div>
      <div class="gc-hud">
        <div class="gc-objective"><small id="gc-world">GitCraft</small><b id="gc-title">Loading</b>
          <ol class="gc-steps" id="gc-steps"></ol><small id="gc-objective-detail" class="gc-detail"></small></div>
        <div class="gc-corner">
          <span class="gc-chip gc-xp" id="gc-xp">0 XP</span>
          <button class="gc-chip" id="gc-tv-open" type="button" title="Big screen (G)">📺 Screen</button>
          <button class="gc-chip" id="gc-levels" type="button">☰ Levels</button>
          <button class="gc-chip" id="gc-mute" type="button" title="Sound">🔊</button>
          <label class="gc-chip"><span class="sr-only">Graphics quality</span><select id="gc-preset"><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></label>
          <button class="gc-chip" id="gc-full" type="button" title="Full screen">⛶</button>
          <a class="gc-chip" href="/?page=git-lab" title="Back to Git Lab">✕</a>
        </div>
        <div class="gc-toast" id="gc-toast" hidden role="status"></div>
        <div class="gc-crosshair" id="gc-crosshair" hidden aria-hidden="true"></div>
        <ul class="gc-keys" aria-label="Controls">
          <li><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> Move · <kbd>Space</kbd> Jump</li>
          <li><kbd>Click</kbd> Place · <kbd>Right-click</kbd> Remove</li><li><kbd>1</kbd>–<kbd>9</kbd> Pick block</li>
          <li><kbd>E</kbd> Interact / RUN lever</li><li><kbd>T</kbd> Terminal · <kbd>G</kbd> Big screen · <kbd>V</kbd> Camera</li><li><kbd>Esc</kbd> Free mouse</li></ul>
        <div class="gc-prompt" id="gc-prompt" hidden><kbd>E</kbd><span id="gc-prompt-text"></span></div>
        <div class="gc-say" id="gc-say" hidden><span class="gc-avatar" aria-hidden="true">🤖</span><div><b id="gc-who">Gitto</b><p id="gc-say-text"></p></div><small id="gc-say-more">E ▸</small></div>
        <ol class="gc-hotbar" id="gc-hotbar" aria-label="Blocks"></ol>
        <section class="gc-term" id="gc-term" aria-label="Terminal">
          <header><span>●</span><span>●</span><span>●</span><b>student@campus: ~/project</b><button type="button" id="gc-term-toggle" title="Open terminal (T)">T</button></header>
          <div class="gc-term-out" id="gc-term-out" aria-live="polite"></div>
          <form id="gc-term-form" hidden><label for="gc-term-input">$</label><input id="gc-term-input" autocomplete="off" spellcheck="false" placeholder="type a command, Enter to run, Esc to go back"></form>
        </section>
        <form class="gc-edit" id="gc-edit" hidden>
          <label for="gc-edit-input"><b>Value block</b><span>Type the text this block carries: a name, an email, a commit message…</span></label>
          <div><input id="gc-edit-input" maxlength="60" autocomplete="off" spellcheck="false"><button class="primary" type="submit">Set</button></div>
          <small>Enter to set · Esc to cancel. Values stay in this practice lab only.</small>
        </form>
        <div class="gc-modal" id="gc-book" hidden><article class="gc-book-card" id="gc-book-card" tabindex="-1"></article></div>
        <div class="gc-flash" id="gc-flash" hidden></div>
        <div class="gc-modal gc-tv" id="gc-tv" hidden><div class="gc-tv-card"><header><b>Big screen</b><span>What Git is doing right now · G or Esc to close</span><button type="button" id="gc-tv-close">✕</button></header><div id="gc-tv-slot"></div></div></div>
        <div class="gc-modal" id="gc-menu" hidden><div class="gc-menu-card"><header><b>Levels</b><button type="button" id="gc-menu-close">✕</button></header><div id="gc-menu-list"></div></div></div>
        <div class="gc-modal" id="gc-done" hidden><div class="gc-done-card"><b>Level complete!</b><p id="gc-done-text"></p>
          <div><button class="primary" type="button" id="gc-next">Next level →</button><button type="button" id="gc-done-menu">All levels</button></div></div></div>
        <button class="gc-start" id="gc-start" type="button" hidden><b>Click to play</b><span>Mouse to look around · WASD to move · E to interact · T for terminal</span></button>
      </div>
    </div>
    <p class="gc-note muted">GitCraft uses the same levels and XP as Git Quest. On a phone? <a href="/?page=git-lab">Play Git Quest</a>.</p>
  </section>`)

  const screen = $('gc-screen')
  const setText = (id, text) => { $(id).textContent = text }
  const done = new Set(progress.levels || [])
  let ready = false, editing = null, toastTimer = 0, levels = [], current = null, nextLevel = null, game
  const history = []
  let historyIndex = 0
  const canvas = () => screen.querySelector('canvas')
  const capture = () => { canvas()?.focus({ preventScroll: true }); canvas()?.requestPointerLock?.()?.catch?.(() => {}) }
  const overlayOpen = () => editing !== null || !$('gc-book').hidden || !$('gc-menu').hidden || !$('gc-done').hidden || !$('gc-term-form').hidden || !$('gc-tv').hidden
  const colour = text => safe(text).replace(/&lt;(\/?)([gry])&gt;/g, (match, close, kind) => close ? '</span>' : `<span class="t-${kind}">`)
  const xpOf = type => type === 'lesson' ? 50 : 100
  const updateXp = () => setText('gc-xp', levels.filter(level => done.has(level.id)).reduce((total, level) => total + xpOf(level.type), 0) + ' XP')
  const termLine = html => { const out = $('gc-term-out'); out.insertAdjacentHTML('beforeend', html); while (out.children.length > 80) out.firstElementChild.remove(); out.scrollTop = out.scrollHeight }

  function openTerminal() {
    $('gc-term').classList.add('is-open'); $('gc-term-form').hidden = false; $('gc-start').hidden = true
    if (document.pointerLockElement) document.exitPointerLock()
    $('gc-term-input').focus()
  }
  function closeTerminal() { $('gc-term').classList.remove('is-open'); $('gc-term-form').hidden = true; capture() }
  function renderMenu() {
    const worlds = [...new Set(levels.map(level => level.world))]
    $('gc-menu-list').innerHTML = worlds.map((world, w) => `<section><h3>World ${w + 1} · ${safe(world)}</h3><ol>${levels.filter(level => level.world === world).map(level =>
      `<li><button type="button" data-level="${level.id}" class="${level.id === current ? 'is-current' : ''}"><span>${done.has(level.id) ? '✓' : level.type === 'lesson' ? '📘' : '🎯'}</span>${safe(level.title)}<small>${level.type === 'lesson' ? 'Lesson' : 'Challenge'}</small></button></li>`).join('')}</ol></section>`).join('')
  }
  // The guide book: the task in plain words, each word of the command explained, and the solution on request.
  function openBook(book) {
    const words = book.current ? `<section class="gc-book-now"><small>Your task now</small><code>${safe(book.current.command)}</code>
      <ul class="gc-words">${book.current.words.map(w => `<li><b>${safe(w.word)}</b><span>${safe(w.meaning)}</span></li>`).join('')}</ul>
      <button type="button" class="primary" data-fill="${safe(book.current.command)}">Type it in the terminal</button></section>` : ''
    const steps = book.steps?.length ? `<h3>Steps</h3><ol class="gc-book-steps">${book.steps.map(s => `<li class="${s.done ? 'is-done' : s.current ? 'is-current' : ''}"><code>${safe(s.command)}</code></li>`).join('')}</ol>` : ''
    const quests = book.quests ? `<h3>Experiments</h3><ol class="gc-book-quests">${book.quests.map(q => `<li class="${q.done ? 'is-done' : ''}"><b>${q.done ? '✓ ' : ''}${safe(q.title)}</b><ul>${q.how.map(h => `<li>${/^git /.test(h) ? `<code>${safe(h)}</code>` : safe(h)}</li>`).join('')}</ul></li>`).join('')}</ol>` : ''
    const solution = book.solution ? `<details class="gc-book-solution"${book.finished ? ' open' : ''}><summary>${book.kind === 'challenge' ? 'Stuck? Show the solution' : 'Show all the commands'}</summary>
      <ol>${book.solution.map(line => `<li><code>${safe(line)}</code> <button type="button" data-fill="${safe(line)}">Use</button></li>`).join('')}</ol></details>` : ''
    $('gc-book-card').innerHTML = `<header><div><small>📖 ${safe(book.world)}</small><h2>${safe(book.title)}</h2></div><button type="button" id="gc-book-close">✕</button></header>
      ${book.intro.map(p => `<p>${safe(p)}</p>`).join('')}${words}${steps}${quests}${solution}
      <h3>How to play</h3><ul class="gc-book-how">${book.how.map(h => `<li>${safe(h)}</li>`).join('')}</ul>
      <p class="gc-book-foot">B opens this book any time · Esc closes it</p>`
    $('gc-book').hidden = false; $('gc-start').hidden = true
    if (document.pointerLockElement) document.exitPointerLock()
    $('gc-book-card').focus()
  }
  function closeBook() { $('gc-book').hidden = true; capture() }
  $('gc-book').addEventListener('click', event => {
    if (event.target.id === 'gc-book-close' || event.target === $('gc-book')) return closeBook()
    const fill = event.target.closest('[data-fill]')
    if (fill) { $('gc-book').hidden = true; openTerminal(); $('gc-term-input').value = fill.dataset.fill }
  })
  $('gc-book').addEventListener('keydown', event => { if (event.key === 'Escape' || event.key === 'b' || event.key === 'B') { event.preventDefault(); closeBook() } })
  function openScreen() {
    if (!game) return
    $('gc-tv-slot').append(game.screenCanvas)
    $('gc-tv').hidden = false; $('gc-start').hidden = true
    if (document.pointerLockElement) document.exitPointerLock()
    $('gc-tv-close').focus()
  }
  function closeScreen() { $('gc-tv').hidden = true; capture() }
  function openMenu() { renderMenu(); $('gc-menu').hidden = false; $('gc-start').hidden = true; if (document.pointerLockElement) document.exitPointerLock() }

  const onEvent = event => {
    if (event.type === 'progress') { $('gc-loading-bar').value = event.value; setText('gc-loading-label', event.label) }
    if (event.type === 'levels') { levels = event.levels; updateXp() }
    if (event.type === 'level') { current = event.id; $('gc-done').hidden = true; history.length = 0; termLine(`<p class="t-dim">— ${safe(levels.find(level => level.id === event.id)?.title || '')} —</p>`) }
    if (event.type === 'objective') {
      setText('gc-world', `${event.world} · ${event.kind === 'lesson' ? 'Lesson' : event.kind === 'garden' ? 'Experiment' : 'Challenge'} ${event.index + 1}/${event.total}`)
      setText('gc-title', event.title)
      $('gc-steps').innerHTML = event.steps.map(step => `<li class="${step.done ? 'is-done' : step.current ? 'is-current' : ''}"><span aria-hidden="true"></span><code>${safe(step.text)}</code></li>`).join('')
      setText('gc-objective-detail', event.detail || '')
    }
    if (event.type === 'prompt') { $('gc-prompt').hidden = !event.text || !$('gc-say').hidden; setText('gc-prompt-text', event.text || '') }
    if (event.type === 'say') {
      $('gc-say').hidden = !event.text
      if (event.text) { setText('gc-who', event.who); setText('gc-say-text', event.text); $('gc-say-more').textContent = event.more ? 'E ▸' : 'E ✓'; $('gc-prompt').hidden = true }
    }
    if (event.type === 'items') {
      $('gc-hotbar').classList.toggle('is-many', event.items.length > 10)
      $('gc-hotbar').innerHTML = event.items.map((item, i) =>
        `<li class="gc-slot is-${item.kind}${i === event.selected ? ' is-active' : ''}" data-slot="${i}"><small>${['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '='][i] || ''}</small><span>${safe(item.label)}</span></li>`).join('')
    }
    if (event.type === 'hotbar') document.querySelectorAll('.gc-slot').forEach((slot, i) => slot.classList.toggle('is-active', i === event.slot))
    if (event.type === 'preset') $('gc-preset').value = event.name
    if (event.type === 'lock') {
      $('gc-crosshair').hidden = !event.locked
      $('gc-start').hidden = event.locked || !ready || overlayOpen()
    }
    if (event.type === 'toast') {
      setText('gc-toast', event.text); $('gc-toast').hidden = false
      clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('gc-toast').hidden = true }, 2800)
    }
    if (event.type === 'command') {
      termLine(`<p><span class="t-prompt">$</span> ${safe(event.text)}</p>${event.output ? `<pre class="${event.ok ? '' : 't-bad'}">${colour(event.output)}</pre>` : ''}`)
    }
    if (event.type === 'terminal') openTerminal()
    if (event.type === 'menu') openMenu()
    if (event.type === 'screen') openScreen()
    if (event.type === 'book') openBook(event)
    if (event.type === 'flash' || event.type === 'fade') {
      const flash = $('gc-flash'); flash.className = 'gc-flash is-' + event.type; flash.hidden = false
      setTimeout(() => { flash.hidden = true }, event.type === 'fade' ? 500 : 700)
    }
    if (event.type === 'edit') {
      editing = event.index
      $('gc-start').hidden = true
      $('gc-edit').hidden = false
      $('gc-edit-input').value = event.value || ''
      $('gc-edit-input').focus()
    }
    if (event.type === 'level-done') {
      nextLevel = event.next
      if (event.first) {
        done.add(event.id); updateXp()
        api('git-lab/level', 'PUT', { level: event.id }).catch(() => notify?.('Progress could not be saved. Check your connection.'))
      }
      setText('gc-done-text', `${event.title} · ${event.first ? `+${event.xp} XP` : 'already completed'}${event.nextTitle ? ` · Next: ${event.nextTitle}` : ' · That was the last level. You finished GitCraft!'}`)
      $('gc-next').hidden = !event.next
      setTimeout(() => { $('gc-done').hidden = false; if (document.pointerLockElement) document.exitPointerLock() }, 1600)
    }
  }

  $('gc-edit').addEventListener('submit', event => { event.preventDefault(); game?.setValue(editing, $('gc-edit-input').value.trim()); editing = null; $('gc-edit').hidden = true; capture() })
  $('gc-edit-input').addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); editing = null; $('gc-edit').hidden = true; capture() } })
  $('gc-hotbar').addEventListener('click', event => { const slot = event.target.closest('[data-slot]'); if (slot) game?.select(Number(slot.dataset.slot)) })
  $('gc-term-toggle').addEventListener('click', () => $('gc-term-form').hidden ? openTerminal() : closeTerminal())
  $('gc-term-form').addEventListener('submit', event => {
    event.preventDefault()
    const line = $('gc-term-input').value.trim()
    $('gc-term-input').value = ''
    if (!line) return
    history.push(line); historyIndex = history.length
    if (line === 'clear') { $('gc-term-out').innerHTML = ''; return }
    game?.run(line)
  })
  $('gc-term-input').addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); closeTerminal() }
    if (event.key === 'ArrowUp' && history.length) { event.preventDefault(); historyIndex = Math.max(0, historyIndex - 1); $('gc-term-input').value = history[historyIndex] }
    if (event.key === 'ArrowDown' && history.length) { event.preventDefault(); historyIndex = Math.min(history.length, historyIndex + 1); $('gc-term-input').value = history[historyIndex] || '' }
  })
  $('gc-levels').addEventListener('click', openMenu)
  $('gc-tv-open').addEventListener('click', openScreen)
  $('gc-tv-close').addEventListener('click', closeScreen)
  $('gc-tv').addEventListener('keydown', event => { if (event.key === 'Escape' || event.key === 'g' || event.key === 'G') { event.preventDefault(); closeScreen() } })
  $('gc-mute').addEventListener('click', () => { if (!game) return; game.muted = !game.muted; $('gc-mute').textContent = game.muted ? '🔇' : '🔊' })
  $('gc-menu-close').addEventListener('click', () => { $('gc-menu').hidden = true; capture() })
  $('gc-menu-list').addEventListener('click', event => { const button = event.target.closest('[data-level]'); if (!button) return; $('gc-menu').hidden = true; game?.loadLevel(button.dataset.level); capture() })
  $('gc-next').addEventListener('click', () => { $('gc-done').hidden = true; if (nextLevel) game?.loadLevel(nextLevel); capture() })
  $('gc-done-menu').addEventListener('click', () => { $('gc-done').hidden = true; openMenu() })

  try {
    const { createGitCraft } = await import('/gitcraft/gitcraft.js')
    game = await createGitCraft(screen, { onEvent, preset: localStorage.getItem('gitcraft-preset') || undefined, level: params.get('level') || undefined, done: [...done] })
  } catch (error) {
    setText('gc-loading-label', 'GitCraft could not start: ' + (error?.message || 'unknown error') + '. Try Git Quest instead.')
    return
  }
  ready = true
  $('gc-mute').textContent = game.muted ? '🔇' : '🔊'
  $('gc-loading').remove()
  $('gc-start').hidden = false
  $('gc-start').addEventListener('click', () => { $('gc-start').hidden = true; capture() })
  $('gc-preset').addEventListener('change', event => { localStorage.setItem('gitcraft-preset', event.target.value); game.setPreset(event.target.value) })
  $('gc-full').addEventListener('click', () => document.fullscreenElement ? document.exitFullscreen() : screen.requestFullscreen?.())
  if (params.has('debug')) window.__gitcraft = game
  addEventListener('pagehide', () => game.destroy(), { once: true })
}
