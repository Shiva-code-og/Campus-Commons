// Small synthesized sound effects (Web Audio): nothing to download, nothing licensed.
// The audio context starts on the first user gesture, as browsers require. Muting is remembered.
export function createSound() {
  let context = null, muted = localStorage.getItem('gitcraft-muted') === '1'
  const ready = () => {
    if (muted) return null
    context ??= new (window.AudioContext || window.webkitAudioContext)()
    if (context.state === 'suspended') context.resume()
    return context
  }
  function tone(freq, start, length, { type = 'square', gain = .06, slide = 0 } = {}) {
    const ac = ready(); if (!ac) return
    const t = ac.currentTime + start
    const osc = ac.createOscillator(), amp = ac.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(freq, t)
    if (slide) osc.frequency.exponentialRampToValueAtTime(freq * slide, t + length)
    amp.gain.setValueAtTime(gain, t)
    amp.gain.exponentialRampToValueAtTime(.0001, t + length)
    osc.connect(amp).connect(ac.destination)
    osc.start(t); osc.stop(t + length + .02)
  }
  const effects = {
    place: () => { tone(320, 0, .07, { type: 'triangle', gain: .09 }); tone(180, .02, .06, { type: 'square', gain: .03 }) },
    remove: () => tone(260, 0, .09, { type: 'triangle', gain: .07, slide: .5 }),
    run: () => { tone(220, 0, .35, { type: 'sawtooth', gain: .035, slide: 3 }); tone(110, 0, .3, { type: 'sine', gain: .08 }) },
    ok: () => { tone(660, 0, .1, { type: 'square', gain: .04 }); tone(990, .08, .14, { type: 'square', gain: .04 }) },
    error: () => { tone(140, 0, .22, { type: 'sawtooth', gain: .05 }); tone(110, .1, .22, { type: 'sawtooth', gain: .05 }) },
    step: () => [523, 659, 784].forEach((f, i) => tone(f, i * .07, .16, { type: 'triangle', gain: .07 })),
    level: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, i * .09, .22, { type: 'triangle', gain: .08 })),
    connect: () => { tone(440, 0, .08, { type: 'sine', gain: .08 }); tone(880, .07, .12, { type: 'sine', gain: .06 }) },
  }
  return {
    play(name) { try { effects[name]?.() } catch { /* audio is optional */ } },
    get muted() { return muted },
    set muted(value) { muted = Boolean(value); localStorage.setItem('gitcraft-muted', muted ? '1' : '0'); if (muted) context?.suspend() },
  }
}
