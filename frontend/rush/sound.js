// Git Rush sound, all synthesised with Web Audio (nothing downloaded or licensed): the wall's rumble (louder as
// it gets close), footsteps, chain clinks, countdown, right and wrong answers, doors, and a low pulsing track.
// Starts on the first user gesture, as browsers require. Volumes are remembered.
export function createSound() {
  const saved = JSON.parse(localStorage.getItem('git-rush-audio') || '{}')
  const volume = { sfx: saved.sfx ?? .8, music: saved.music ?? .4, muted: Boolean(saved.muted) }
  let ac = null, sfx, music, rumbleGain, rumbleFilter, beat = null, intensity = 0
  const persist = () => localStorage.setItem('git-rush-audio', JSON.stringify(volume))
  const apply = () => {
    if (!ac) return
    sfx.gain.setTargetAtTime(volume.muted ? 0 : volume.sfx, ac.currentTime, .05)
    music.gain.setTargetAtTime(volume.muted ? 0 : volume.music * .45, ac.currentTime, .2)
  }
  const noiseBuffer = seconds => {
    const buffer = ac.createBuffer(1, Math.ceil(ac.sampleRate * seconds), ac.sampleRate), data = buffer.getChannelData(0)
    let last = 0
    for (let i = 0; i < data.length; i++) { last = (last + .02 * (Math.random() * 2 - 1)) / 1.02; data[i] = last * 3.5 } // brown noise
    return buffer
  }
  function ready() {
    if (!ac) {
      ac = new (window.AudioContext || window.webkitAudioContext)()
      sfx = ac.createGain(); sfx.connect(ac.destination)
      music = ac.createGain(); music.connect(ac.destination)
      // A looping low rumble for the wall; its gain follows how close the wall is.
      const src = ac.createBufferSource(); src.buffer = noiseBuffer(3); src.loop = true
      rumbleFilter = ac.createBiquadFilter(); rumbleFilter.type = 'lowpass'; rumbleFilter.frequency.value = 160
      rumbleGain = ac.createGain(); rumbleGain.gain.value = 0
      src.connect(rumbleFilter).connect(rumbleGain).connect(sfx); src.start()
      apply()
    }
    if (ac.state === 'suspended') ac.resume()
    return ac
  }
  function tone(freq, at, length, { type = 'sine', gain = .1, slide = 0, attack = .006, out = sfx } = {}) {
    if (!ac) return
    const t = ac.currentTime + at, osc = ac.createOscillator(), amp = ac.createGain()
    osc.type = type; osc.frequency.setValueAtTime(freq, t)
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + length)
    amp.gain.setValueAtTime(.0001, t); amp.gain.exponentialRampToValueAtTime(gain, t + attack); amp.gain.exponentialRampToValueAtTime(.0001, t + length)
    osc.connect(amp).connect(out); osc.start(t); osc.stop(t + length + .05)
  }
  function burst(at, length, gain, { low = 80, high = 900 } = {}) {
    if (!ac) return
    const t = ac.currentTime + at, src = ac.createBufferSource(), filter = ac.createBiquadFilter(), amp = ac.createGain()
    src.buffer = noiseBuffer(length + .05); filter.type = 'bandpass'; filter.frequency.value = (low + high) / 2; filter.Q.value = .7
    amp.gain.setValueAtTime(gain, t); amp.gain.exponentialRampToValueAtTime(.0001, t + length)
    src.connect(filter).connect(amp).connect(sfx); src.start(t); src.stop(t + length + .05)
  }
  // A dark, steady pulse: bass on the beat, a minor arpeggio on top. Gets busier with intensity (0..1).
  function startMusic() {
    if (!ac || beat) return
    const notes = [110, 130.81, 164.81, 146.83], arp = [440, 523.25, 659.25, 587.33, 523.25, 440, 392, 440]
    let step = 0, next = ac.currentTime + .1
    beat = setInterval(() => {
      while (next < ac.currentTime + .3) {
        const at = next - ac.currentTime, bar = Math.floor(step / 8) % notes.length
        if (step % 4 === 0) tone(notes[bar] / 2, at, .5, { type: 'triangle', gain: .14, out: music })
        if (step % 2 === 0 || intensity > .5) tone(arp[step % 8] / (intensity > .3 ? 1 : 2), at, .18, { type: 'square', gain: .018 + intensity * .02, out: music })
        if (intensity > .2 && step % 4 === 2) burst(at, .06, .05 * intensity, { low: 4000, high: 9000 })
        step++
        next += 60 / (92 + intensity * 40) / 2
      }
    }, 100)
  }
  return {
    ready,
    volume,
    set(key, value) { volume[key] = value; persist(); apply() },
    toggleMute() { volume.muted = !volume.muted; persist(); apply(); return volume.muted },
    music(on) { if (!ready()) return; if (on) startMusic(); else { clearInterval(beat); beat = null } },
    intensity(value) { intensity = Math.max(0, Math.min(1, value)) },
    // 0 (far away or none) .. 1 (touching).
    rumble(level) { if (!ac) return; rumbleGain.gain.setTargetAtTime(level * .9, ac.currentTime, .1); rumbleFilter.frequency.setTargetAtTime(120 + level * 260, ac.currentTime, .1) },
    step() { burst(0, .07, .16, { low: 90, high: 380 }) },
    clink() { const f = 1800 + Math.random() * 1400; tone(f, 0, .12, { type: 'triangle', gain: .025 }); tone(f * 2.7, 0, .08, { gain: .012 }) },
    tick(n) { tone(n ? 520 : 880, 0, n ? .16 : .45, { type: 'square', gain: .08 }); if (!n) tone(1320, .05, .4, { gain: .05 }) },
    move() { tone(300, 0, .06, { type: 'triangle', gain: .05, slide: 1.6 }) },
    locked() { tone(200, 0, .08, { type: 'square', gain: .04 }) },
    pick(streak = 0) { const f = 620 * 2 ** (Math.min(streak, 14) / 12); tone(f, 0, .12, { type: 'square', gain: .05 }); tone(f * 1.5, .04, .16, { type: 'triangle', gain: .06 }) },
    miss() { tone(180, 0, .22, { type: 'sawtooth', gain: .06, slide: .6 }); burst(0, .15, .2, { low: 60, high: 300 }) },
    pop() { burst(0, .25, .12, { low: 900, high: 5000 }); tone(120 + Math.random() * 80, 0, .2, { type: 'triangle', gain: .05, slide: .5 }) },
    whoosh() { burst(0, .3, .08, { low: 600, high: 3000 }) },
    right() { [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, i * .07, .4, { type: 'triangle', gain: .09 })); burst(.05, .5, .12, { low: 150, high: 700 }) },
    wrong() { burst(0, .4, .5, { low: 40, high: 220 }); tone(220, .05, .5, { type: 'sawtooth', gain: .06, slide: .5 }); tone(160, .15, .5, { type: 'sawtooth', gain: .05, slide: .5 }) },
    door() { burst(0, .6, .14, { low: 200, high: 1500 }); tone(90, 0, .5, { type: 'sawtooth', gain: .03, slide: 1.5 }) },
    level() { [392, 523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => tone(f, i * .1, .6, { type: 'triangle', gain: .08 })) },
    over() { [392, 349.23, 311.13, 261.63].forEach((f, i) => tone(f, i * .22, .6, { type: 'triangle', gain: .08 })) },
    close() { clearInterval(beat); beat = null; ac?.close(); ac = null },
  }
}
