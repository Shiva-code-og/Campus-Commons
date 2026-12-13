// Sound for GitCraft, all synthesized with Web Audio: nothing downloaded, nothing licensed.
// Effects, a soft generative lo-fi music loop, and birdsong outdoors. Volumes are remembered.
// The audio context starts on the first user gesture, as browsers require.
export function createSound() {
  const saved = JSON.parse(localStorage.getItem('gitcraft-audio') || '{}')
  let volume = { sfx: saved.sfx ?? .8, music: saved.music ?? .35, muted: saved.muted ?? localStorage.getItem('gitcraft-muted') === '1' }
  let context = null, sfxGain = null, musicGain = null, scheduler = null, outdoors = false
  const persist = () => localStorage.setItem('gitcraft-audio', JSON.stringify(volume))
  const applyVolume = () => {
    if (!context) return
    sfxGain.gain.value = volume.muted ? 0 : volume.sfx
    musicGain.gain.setTargetAtTime(volume.muted ? 0 : volume.music * .5, context.currentTime, .3)
  }
  const ready = () => {
    if (!context) {
      context = new (window.AudioContext || window.webkitAudioContext)()
      sfxGain = context.createGain(); sfxGain.connect(context.destination)
      musicGain = context.createGain(); musicGain.connect(context.destination)
      applyVolume()
    }
    if (context.state === 'suspended') context.resume()
    return context
  }
  function tone(freq, start, length, { type = 'square', gain = .06, slide = 0, out = sfxGain, attack = .005 } = {}) {
    const ac = context; if (!ac) return
    const t = ac.currentTime + start
    const osc = ac.createOscillator(), amp = ac.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(freq, t)
    if (slide) osc.frequency.exponentialRampToValueAtTime(freq * slide, t + length)
    amp.gain.setValueAtTime(.0001, t); amp.gain.exponentialRampToValueAtTime(gain, t + attack)
    amp.gain.exponentialRampToValueAtTime(.0001, t + length)
    osc.connect(amp).connect(out)
    osc.start(t); osc.stop(t + length + .05)
  }
  function noise(start, length, gain, out, highpass = 6000) {
    const ac = context, t = ac.currentTime + start
    const buffer = ac.createBuffer(1, Math.ceil(ac.sampleRate * length), ac.sampleRate)
    const data = buffer.getChannelData(0); for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    const source = ac.createBufferSource(); source.buffer = buffer
    const filter = ac.createBiquadFilter(); filter.type = 'highpass'; filter.frequency.value = highpass
    const amp = ac.createGain(); amp.gain.setValueAtTime(gain, t); amp.gain.exponentialRampToValueAtTime(.0001, t + length)
    source.connect(filter).connect(amp).connect(out); source.start(t)
  }
  const effects = {
    place: () => { tone(320, 0, .07, { type: 'triangle', gain: .09 }); tone(180, .02, .06, { gain: .03 }) },
    remove: () => tone(260, 0, .09, { type: 'triangle', gain: .07, slide: .5 }),
    run: () => { tone(220, 0, .35, { type: 'sawtooth', gain: .035, slide: 3 }); tone(110, 0, .3, { type: 'sine', gain: .08 }) },
    ok: () => { tone(660, 0, .1, { gain: .04 }); tone(990, .08, .14, { gain: .04 }) },
    error: () => { tone(140, 0, .22, { type: 'sawtooth', gain: .05 }); tone(110, .1, .22, { type: 'sawtooth', gain: .05 }) },
    step: () => [523, 659, 784].forEach((f, i) => tone(f, i * .07, .16, { type: 'triangle', gain: .07 })),
    level: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, i * .09, .22, { type: 'triangle', gain: .08 })),
    connect: () => { tone(440, 0, .08, { type: 'sine', gain: .08 }); tone(880, .07, .12, { type: 'sine', gain: .06 }) },
    shift: () => { tone(300, 0, .6, { type: 'sine', gain: .08, slide: 2.4, attack: .05 }); tone(600, .1, .6, { type: 'triangle', gain: .04, slide: .5, attack: .05 }) },
    step2: () => tone(90, 0, .07, { type: 'sine', gain: .05 }),
    open: () => { tone(120, 0, .5, { type: 'sawtooth', gain: .03, slide: .7 }); noise(0, .4, .02, sfxGain, 1500) },
  }

  // ----- Music: a slow lo-fi loop (pads, soft kick and hats), scheduled a little ahead. -----
  const chords = [[53, 57, 60, 64], [52, 55, 59, 62], [50, 53, 57, 60], [48, 52, 55, 59]]   // Fmaj7 Em7 Dm7 Cmaj7
  const midi = n => 440 * Math.pow(2, (n - 69) / 12)
  let nextBar = 0, bar = 0
  function scheduleBar(time) {
    const ac = context, beat = 60 / 72, chord = chords[bar % chords.length]
    for (const n of chord) for (const detune of [-4, 4]) {
      const osc = ac.createOscillator(), amp = ac.createGain(), filter = ac.createBiquadFilter()
      osc.type = 'triangle'; osc.frequency.value = midi(n); osc.detune.value = detune
      filter.type = 'lowpass'; filter.frequency.value = 900
      amp.gain.setValueAtTime(.0001, time); amp.gain.exponentialRampToValueAtTime(.035, time + .8); amp.gain.exponentialRampToValueAtTime(.0001, time + beat * 4.2)
      osc.connect(filter).connect(amp).connect(musicGain); osc.start(time); osc.stop(time + beat * 4.3)
    }
    // A little melody note on beat 3 every other bar.
    if (bar % 2 === 1) {
      const osc = ac.createOscillator(), amp = ac.createGain()
      osc.type = 'sine'; osc.frequency.value = midi(chord[3] + 12)
      amp.gain.setValueAtTime(.0001, time + beat * 2); amp.gain.exponentialRampToValueAtTime(.03, time + beat * 2.05); amp.gain.exponentialRampToValueAtTime(.0001, time + beat * 3.5)
      osc.connect(amp).connect(musicGain); osc.start(time + beat * 2); osc.stop(time + beat * 3.6)
    }
    for (let b = 0; b < 4; b++) {
      const t = time + b * beat
      if (b % 2 === 0) { const osc = ac.createOscillator(), amp = ac.createGain(); osc.frequency.setValueAtTime(110, t); osc.frequency.exponentialRampToValueAtTime(42, t + .18); amp.gain.setValueAtTime(.12, t); amp.gain.exponentialRampToValueAtTime(.0001, t + .25); osc.connect(amp).connect(musicGain); osc.start(t); osc.stop(t + .3) }
      for (const half of [0, .5]) { const ht = t + half * beat; noise(ht - ac.currentTime, .05, .012, musicGain, 7000) }
    }
    if (outdoors && Math.random() < .7) chirp(time + Math.random() * beat * 3)
    bar++
  }
  function chirp(time) {
    const ac = context, base = 2200 + Math.random() * 1400
    for (let k = 0; k < 2 + Math.floor(Math.random() * 3); k++) {
      const t = time + k * .11, osc = ac.createOscillator(), amp = ac.createGain()
      osc.type = 'sine'; osc.frequency.setValueAtTime(base, t); osc.frequency.exponentialRampToValueAtTime(base * 1.35, t + .07)
      amp.gain.setValueAtTime(.0001, t); amp.gain.exponentialRampToValueAtTime(.018, t + .01); amp.gain.exponentialRampToValueAtTime(.0001, t + .08)
      osc.connect(amp).connect(sfxGain); osc.start(t); osc.stop(t + .1)
    }
  }
  function startMusic() {
    if (scheduler || !context) return
    nextBar = context.currentTime + .2
    scheduler = setInterval(() => {
      if (!context || context.state !== 'running') return
      while (nextBar < context.currentTime + 1.5) { scheduleBar(nextBar); nextBar += 4 * 60 / 72 }
    }, 400)
  }

  return {
    // Call from a user gesture (click / key) to unlock audio and start the music.
    unlock() { try { ready(); startMusic() } catch { /* audio is optional */ } },
    play(name) { try { if (!context) return; if (context.state === 'suspended') context.resume(); effects[name]?.() } catch { /* audio is optional */ } },
    set outdoors(value) { outdoors = value },
    get volume() { return { ...volume } },
    setVolume(next) { volume = { ...volume, ...next }; persist(); applyVolume() },
    get muted() { return volume.muted },
    set muted(value) { volume.muted = Boolean(value); persist(); applyVolume() },
    stop() { clearInterval(scheduler); scheduler = null; context?.close?.(); context = null },
  }
}
