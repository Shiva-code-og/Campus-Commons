// GitCraft page shell: the HUD around the 3D view. The engine itself (three.js, ~150 KB gzipped)
// is only downloaded when this page opens, so the rest of Campus Commons stays as light as before.
const HOTBAR = [['git', 'git'], ['config', 'config'], ['--global', 'flag'], ['user.name', 'key'], ['user.email', 'key'], ['"value"', 'value'], ['init', 'locked'], ['add', 'locked'], ['commit', 'locked']]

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
          <p><span class="gc-check" aria-hidden="true"></span><span id="gc-objective">Talk to Gitto</span></p><small id="gc-objective-detail" class="gc-detail"></small></div>
        <div class="gc-corner">
          <a class="gc-chip" href="/?page=git-lab">← Git Lab</a>
          <label class="gc-chip"><span class="sr-only">Graphics quality</span><select id="gc-preset"><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></label>
          <button class="gc-chip" id="gc-full" type="button" title="Full screen">⛶</button>
        </div>
        <ul class="gc-keys" aria-label="Controls">
          <li><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> Move</li><li><kbd>Shift</kbd> Run</li><li><kbd>Space</kbd> Jump</li>
          <li><kbd>E</kbd> Interact</li><li><kbd>V</kbd> Camera</li><li><kbd>Esc</kbd> Free mouse</li></ul>
        <div class="gc-prompt" id="gc-prompt" hidden><kbd>E</kbd><span id="gc-prompt-text"></span></div>
        <div class="gc-say" id="gc-say" hidden><span class="gc-avatar" aria-hidden="true">🤖</span><div><b id="gc-who">Gitto</b><p id="gc-say-text"></p></div><small id="gc-say-more">E ▸</small></div>
        <ol class="gc-hotbar" id="gc-hotbar" aria-label="Command blocks (coming soon)">${HOTBAR.map(([label, kind], i) =>
          `<li class="gc-slot is-${kind}${i === 0 ? ' is-active' : ''}"><small>${i + 1}</small><span>${safe(label)}</span></li>`).join('')}</ol>
        <aside class="gc-hint" id="gc-hint" hidden><b>💡 Hint</b><p id="gc-hint-text"></p></aside>
        <button class="gc-start" id="gc-start" type="button" hidden><b>Click to play</b><span>Mouse to look around · WASD to move · E to interact</span></button>
      </div>
    </div>
    <p class="gc-note muted">GitCraft preview: the Identity Lab. Your Git Quest progress and XP are unchanged. On a phone? <a href="/?page=git-lab">Play Git Quest</a>.</p>
  </section>`)

  const screen = $('gc-screen')
  const setText = (id, text) => { $(id).textContent = text }
  let locked = false, ready = false
  const onEvent = event => {
    if (event.type === 'progress') { $('gc-loading-bar').value = event.value; setText('gc-loading-label', event.label) }
    if (event.type === 'objective') { setText('gc-objective', event.title); setText('gc-objective-detail', event.detail || '') }
    if (event.type === 'prompt') { $('gc-prompt').hidden = !event.text || !$('gc-say').hidden; setText('gc-prompt-text', event.text || '') }
    if (event.type === 'say') {
      $('gc-say').hidden = !event.text
      if (event.text) { setText('gc-who', event.who); setText('gc-say-text', event.text); $('gc-say-more').textContent = event.more ? 'E ▸' : 'E ✓'; $('gc-prompt').hidden = true }
    }
    if (event.type === 'hint') { $('gc-hint').hidden = false; setText('gc-hint-text', event.text) }
    if (event.type === 'hotbar') document.querySelectorAll('.gc-slot').forEach((slot, i) => slot.classList.toggle('is-active', i === event.slot))
    if (event.type === 'preset') $('gc-preset').value = event.name
    if (event.type === 'lock') { locked = event.locked; $('gc-start').hidden = locked || !ready }
  }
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
  $('gc-start').addEventListener('click', () => { $('gc-start').hidden = true; screen.querySelector('canvas').focus(); screen.querySelector('canvas').requestPointerLock?.()?.catch?.(() => {}) })
  $('gc-preset').addEventListener('change', event => { localStorage.setItem('gitcraft-preset', event.target.value); game.setPreset(event.target.value) })
  $('gc-full').addEventListener('click', () => document.fullscreenElement ? document.exitFullscreen() : screen.requestFullscreen?.())
  if (params.has('debug')) window.__gitcraft = game
  addEventListener('pagehide', () => game.destroy(), { once: true })
}
