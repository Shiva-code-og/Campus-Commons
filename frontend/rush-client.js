// Git Rush page shell. The game itself (three.js and the arena, about 200 KB gzipped) is downloaded only when
// this page opens, so the rest of Campus Commons stays as light as before.
export async function gitRush({ show, safe, api, notify, session }) {
  const webgl = (() => { try { return Boolean(document.createElement('canvas').getContext('webgl2')) } catch { return false } })()
  if (!webgl) {
    show(`<section class="hero"><h1>Git Rush</h1><p>This browser can't show 3D graphics (WebGL 2 is off or not supported). Learn Git teaches the same commands and works everywhere.</p></section>
      <section class="panel"><a class="button primary" href="/?page=git-lab">Open Learn Git →</a></section>`)
    return
  }
  show(`<section class="gr-page" aria-label="Git Rush"><div class="gr-stage" id="gr-stage">
    <div class="gr-loading" id="gr-loading"><b>Git Rush</b><span>Building the arena…</span><i aria-hidden="true"></i></div></div></section>`)
  const stage = document.getElementById('gr-stage')
  try {
    const { startRush } = await import('/rush/rush.js')
    const game = await startRush({ root: stage, api, notify, session })
    if (['localhost', '127.0.0.1'].includes(location.hostname)) window.__gitRush = game // for local browser tests
  } catch (error) {
    console.error(error)
    stage.innerHTML = `<div class="gr-loading"><b>Git Rush could not start</b><span>${safe(error.message || 'Try reloading the page.')}</span><a class="button" href="/?page=git-lab">Back to Learn Git</a></div>`
  }
}
