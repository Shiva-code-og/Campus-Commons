// GitCraft page shell: the HUD around the 3D view. The engine itself (three.js, ~190 KB gzipped)
// is only downloaded when this page opens, so the rest of Campus Commons stays as light as before.
export async function gitcraft({ params, show, safe }) {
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
  show(`<section class="gc" aria-label="GitCraft">
    <div class="gc-screen" id="gc-screen">
      <div class="gc-loading" id="gc-loading"><b>GitCraft</b><span id="gc-loading-label">Loading…</span><progress id="gc-loading-bar" max="1" value="0"></progress></div>
      <div class="gc-hud">
        <div class="gc-objective"><small>⬢ Level 1: Developer Identity</small><b>Objective</b>
          <p><span class="gc-check" id="gc-check" aria-hidden="true"></span><span id="gc-objective">Talk to Gitto</span></p><small id="gc-objective-detail" class="gc-detail"></small></div>
        <div class="gc-corner">
          <a class="gc-chip" href="/?page=git-lab">← Git Lab</a>
          <label class="gc-chip"><span class="sr-only">Graphics quality</span><select id="gc-preset"><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></label>
          <button class="gc-chip" id="gc-full" type="button" title="Full screen">⛶</button>
        </div>
        <div class="gc-log" id="gc-log" hidden aria-live="polite"></div>
        <div class="gc-toast" id="gc-toast" hidden role="status"></div>
        <div class="gc-crosshair" id="gc-crosshair" hidden aria-hidden="true"></div>
        <ul class="gc-keys" aria-label="Controls">
          <li><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> Move</li><li><kbd>Shift</kbd> Run · <kbd>Space</kbd> Jump</li>
          <li><kbd>Click</kbd> Place block</li><li><kbd>Right-click</kbd> Remove</li><li><kbd>1</kbd>–<kbd>9</kbd> Pick block</li>
          <li><kbd>E</kbd> Interact</li><li><kbd>V</kbd> Camera · <kbd>Esc</kbd> Free mouse</li></ul>
        <div class="gc-prompt" id="gc-prompt" hidden><kbd>E</kbd><span id="gc-prompt-text"></span></div>
        <div class="gc-say" id="gc-say" hidden><span class="gc-avatar" aria-hidden="true">🤖</span><div><b id="gc-who">Gitto</b><p id="gc-say-text"></p></div><small id="gc-say-more">E ▸</small></div>
        <ol class="gc-hotbar" id="gc-hotbar" aria-label="Blocks"></ol>
        <aside class="gc-hint" id="gc-hint" hidden><b>💡 Hint</b><p id="gc-hint-text"></p></aside>
        <form class="gc-edit" id="gc-edit" hidden>
          <label for="gc-edit-input"><b>Value block</b><span>Type your name for user.name, or your email for user.email.</span></label>
          <div><input id="gc-edit-input" maxlength="60" autocomplete="off" spellcheck="false" placeholder="Riya Sharma"><button class="primary" type="submit">Set</button></div>
          <small>Enter to set · Esc to cancel. Values stay in this practice lab only.</small>
        </form>
        <button class="gc-start" id="gc-start" type="button" hidden><b>Click to play</b><span>Mouse to look around · WASD to move · E to interact</span></button>
      </div>
    </div>
    <p class="gc-note muted">GitCraft preview: the Identity Lab. Your Git Quest progress and XP are unchanged. On a phone? <a href="/?page=git-lab">Play Git Quest</a>.</p>
  </section>`)

  const screen = $('gc-screen')
  const setText = (id, text) => { $(id).textContent = text }
  let ready = false, editing = null, toastTimer = 0
  const canvas = () => screen.querySelector('canvas')
  const capture = () => { canvas()?.focus({ preventScroll: true }); canvas()?.requestPointerLock?.()?.catch?.(() => {}) }
  const onEvent = event => {
    if (event.type === 'progress') { $('gc-loading-bar').value = event.value; setText('gc-loading-label', event.label) }
    if (event.type === 'objective') {
      setText('gc-objective', event.title); setText('gc-objective-detail', event.detail || '')
      $('gc-check').classList.toggle('is-done', /set!$/.test(event.title))
    }
    if (event.type === 'prompt') { $('gc-prompt').hidden = !event.text || !$('gc-say').hidden; setText('gc-prompt-text', event.text || '') }
    if (event.type === 'say') {
      $('gc-say').hidden = !event.text
      if (event.text) { setText('gc-who', event.who); setText('gc-say-text', event.text); $('gc-say-more').textContent = event.more ? 'E ▸' : 'E ✓'; $('gc-prompt').hidden = true }
    }
    if (event.type === 'hint') { $('gc-hint').hidden = false; setText('gc-hint-text', event.text) }
    if (event.type === 'items') {
      $('gc-hotbar').innerHTML = event.items.map((item, i) =>
        `<li class="gc-slot is-${item.kind}${i === event.selected ? ' is-active' : ''}" data-slot="${i}"><small>${i + 1}</small><span>${safe(item.label)}</span></li>`).join('')
    }
    if (event.type === 'hotbar') document.querySelectorAll('.gc-slot').forEach((slot, i) => slot.classList.toggle('is-active', i === event.slot))
    if (event.type === 'preset') $('gc-preset').value = event.name
    if (event.type === 'lock') {
      $('gc-crosshair').hidden = !event.locked
      $('gc-start').hidden = event.locked || !ready || editing !== null
    }
    if (event.type === 'toast') {
      setText('gc-toast', event.text); $('gc-toast').hidden = false
      clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('gc-toast').hidden = true }, 2600)
    }
    if (event.type === 'command') {
      const log = $('gc-log')
      log.hidden = false
      log.innerHTML = `<b>Last command</b><code>$ ${safe(event.text)}</code>${event.output ? `<pre>${safe(event.output)}</pre>` : ''}<span class="${event.ok ? 'is-ok' : 'is-bad'}">${event.ok ? '✓ Git accepted it' : '✗ Git refused it'}</span>`
    }
    if (event.type === 'edit') {
      editing = event.index
      $('gc-start').hidden = true
      $('gc-edit').hidden = false
      $('gc-edit-input').value = event.value || ''
      $('gc-edit-input').focus()
    }
  }
  const closeEdit = () => { editing = null; $('gc-edit').hidden = true; capture() }
  $('gc-edit').addEventListener('submit', event => {
    event.preventDefault()
    game?.setValue(editing, $('gc-edit-input').value.trim())
    closeEdit()
  })
  $('gc-edit-input').addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); closeEdit() } })
  $('gc-hotbar').addEventListener('click', event => { const slot = event.target.closest('[data-slot]'); if (slot) game?.select(Number(slot.dataset.slot)) })

  let game
  try {
    const { createGitCraft } = await import('/gitcraft/gitcraft.js')
    game = await createGitCraft(screen, { onEvent, preset: localStorage.getItem('gitcraft-preset') || undefined })
  } catch (error) {
    setText('gc-loading-label', 'GitCraft could not start: ' + (error?.message || 'unknown error') + '. Try Git Quest instead.')
    return
  }
  ready = true
  $('gc-loading').remove()
  $('gc-start').hidden = false
  $('gc-start').addEventListener('click', () => { $('gc-start').hidden = true; capture() })
  $('gc-preset').addEventListener('change', event => { localStorage.setItem('gitcraft-preset', event.target.value); game.setPreset(event.target.value) })
  $('gc-full').addEventListener('click', () => document.fullscreenElement ? document.exitFullscreen() : screen.requestFullscreen?.())
  if (params.has('debug')) window.__gitcraft = game
  addEventListener('pagehide', () => game.destroy(), { once: true })
}
