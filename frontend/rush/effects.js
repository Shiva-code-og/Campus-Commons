// Particles and atmosphere: sparks (door opening, right answer), dust (bouncing off a shut door, footsteps),
// light shafts through the haze, and lava falls pouring from the far cliffs.
import * as THREE from 'three'
import { beam, lava } from './textures.js'

function pool(scene, count, material) {
  const positions = new Float32Array(count * 3), colors = new Float32Array(count * 4)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 4))
  const points = new THREE.Points(geometry, material); points.frustumCulled = false
  scene.add(points)
  const parts = Array.from({ length: count }, () => ({ life: 0, max: 1, v: new THREE.Vector3(), p: new THREE.Vector3(), c: new THREE.Color(), gravity: 0, drag: 0 }))
  let next = 0
  return {
    emit(at, { n = 20, color = '#ffb347', speed = 4, up = 2, spread = 1, life = .8, gravity = 9, drag = 1.5, jitter = .2 } = {}) {
      for (let i = 0; i < n; i++) {
        const q = parts[next]; next = (next + 1) % count
        q.p.set(at.x + (Math.random() - .5) * jitter, at.y + (Math.random() - .5) * jitter, at.z + (Math.random() - .5) * jitter)
        q.v.set((Math.random() - .5) * 2 * speed * spread, Math.random() * up, (Math.random() - .5) * 2 * speed * spread * .6 + speed * .3)
        q.c.set(color); q.life = q.max = life * (.6 + Math.random() * .6); q.gravity = gravity; q.drag = drag
      }
    },
    update(dt, scroll) {
      for (let i = 0; i < count; i++) {
        const q = parts[i]
        if (q.life <= 0) { colors[i * 4 + 3] = 0; continue }
        q.life -= dt
        q.v.y -= q.gravity * dt; q.v.multiplyScalar(Math.max(0, 1 - q.drag * dt))
        q.p.addScaledVector(q.v, dt); q.p.z += scroll * dt
        if (q.p.y < .02) { q.p.y = .02; q.v.y *= -.3 }
        const k = Math.max(0, q.life / q.max)
        positions[i * 3] = q.p.x; positions[i * 3 + 1] = q.p.y; positions[i * 3 + 2] = q.p.z
        colors[i * 4] = q.c.r; colors[i * 4 + 1] = q.c.g; colors[i * 4 + 2] = q.c.b; colors[i * 4 + 3] = k
      }
      geometry.attributes.position.needsUpdate = true; geometry.attributes.color.needsUpdate = true
    },
    dispose() { scene.remove(points); geometry.dispose() },
  }
}

export function createEffects(scene, { glowTex, quality = 'medium' }) {
  const owned = []
  const sparkMat = new THREE.PointsMaterial({ map: glowTex, size: .16, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
  const dustMat = new THREE.PointsMaterial({ map: glowTex, size: .5, vertexColors: true, transparent: true, depthWrite: false, opacity: .55 })
  owned.push(sparkMat, dustMat)
  const sparks = pool(scene, quality === 'low' ? 160 : 420, sparkMat)
  const smokeMat = new THREE.PointsMaterial({ map: glowTex, size: 9, vertexColors: true, transparent: true, depthWrite: false, opacity: .5, sizeAttenuation: true })
  owned.push(smokeMat)
  const smoke = pool(scene, quality === 'low' ? 40 : 120, smokeMat)
  const dust = pool(scene, quality === 'low' ? 80 : 220, dustMat)

  // Light shafts: soft additive beams slanting down through the haze.
  const shafts = new THREE.Group(); scene.add(shafts)
  if (quality !== 'low') {
    const beamTex = beam(); owned.push(beamTex)
    const beamMat = new THREE.MeshBasicMaterial({ map: beamTex, color: '#ffcf96', transparent: true, opacity: .09, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false })
    const beamGeo = new THREE.PlaneGeometry(9, 70); beamGeo.translate(0, -35, 0)
    owned.push(beamMat, beamGeo)
    for (const [x, z, w] of [[-22, -40, 1], [18, -70, 1.4], [-8, -95, 1.8], [30, -30, .8], [-35, -75, 1.2]]) {
      const shaft = new THREE.Mesh(beamGeo, beamMat)
      shaft.position.set(x, 40, z); shaft.rotation.set(0, Math.random(), .45); shaft.scale.x = w
      shafts.add(shaft)
    }
  }
  // Lava falls pouring off the far cliffs, with a glow where they land.
  const falls = new THREE.Group(); scene.add(falls)
  const fallTex = new THREE.CanvasTexture(lava(256)); fallTex.wrapS = fallTex.wrapT = THREE.RepeatWrapping; fallTex.repeat.set(1, 4); fallTex.colorSpace = THREE.SRGBColorSpace
  const fallMat = new THREE.MeshBasicMaterial({ map: fallTex, color: '#ffb070', fog: true, side: THREE.DoubleSide })
  const fallGeo = new THREE.PlaneGeometry(5, 64, 1, 8)
  { const p = fallGeo.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) * (1 + (32 - y) / 90)); p.setZ(i, Math.sin(y * .1) * 1.2) } }
  const splashMat = new THREE.SpriteMaterial({ map: glowTex, color: '#ff7a2a', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: .8 })
  owned.push(fallTex, fallMat, fallGeo, splashMat)
  for (const [x, z, ry] of [[-70, -90, .6], [64, -120, -.5], [-40, -150, .2], [90, -60, -1]]) {
    const fall = new THREE.Mesh(fallGeo, fallMat); fall.position.set(x, -2, z); fall.rotation.y = ry; falls.add(fall)
    const splash = new THREE.Sprite(splashMat); splash.position.set(x, -32, z); splash.scale.setScalar(26); falls.add(splash)
  }
  // Speed streaks: thin lines rushing past when the runners go fast.
  const streakCount = quality === 'low' ? 40 : 90
  const streakPos = new Float32Array(streakCount * 6), streakSeed = []
  const streakGeo = new THREE.BufferGeometry(); streakGeo.setAttribute('position', new THREE.BufferAttribute(streakPos, 3))
  const streakMat = new THREE.LineBasicMaterial({ color: '#ffe0b0', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })
  const streakLines = new THREE.LineSegments(streakGeo, streakMat); streakLines.frustumCulled = false; scene.add(streakLines)
  owned.push(streakGeo, streakMat)
  const resetStreak = (i, anywhere) => {
    const side = Math.random() < .5 ? -1 : 1
    streakSeed[i] = { x: side * (1.6 + Math.random() * 8), y: .3 + Math.random() * 6, z: anywhere ? -40 + Math.random() * 50 : -40 - Math.random() * 10 }
  }
  for (let i = 0; i < streakCount; i++) resetStreak(i, true)
  let streakSpeed = 0
  let time = 0
  return {
    streaks(speed) { streakSpeed = speed },
    sparks(at, color = '#ffc070', n = 40) { sparks.emit(at, { n, color, speed: 4.5, up: 5, life: .9, gravity: 11, drag: 1 }) },
    dust(at, n = 26, color = '#8a6a52') { dust.emit(at, { n, color, speed: 1.6, up: 1.4, life: 1.3, gravity: .6, drag: 2.2, jitter: 1.2 }) },
    smoke(at) { smoke.emit(at, { n: 1, color: '#3a3330', speed: .6, up: 2.5, life: 7, gravity: -.35, drag: .05, jitter: 1.5 }) },
    steam(at) { dust.emit(at, { n: 4, color: '#d8d0c8', speed: .4, up: 2.2, life: 1.2, gravity: -1, drag: 1.5, jitter: .3 }) },
    puff(at) { dust.emit(at, { n: 2, color: '#7a5a44', speed: .5, up: .5, life: .6, gravity: 0, drag: 3, jitter: .15 }) },
    update(dt, scroll) {
      time += dt
      sparks.update(dt, scroll); dust.update(dt, scroll); smoke.update(dt, 0)
      const k = Math.max(0, Math.min(1, (streakSpeed - 9) / 10))
      streakMat.opacity += (k * .55 - streakMat.opacity) * Math.min(1, dt * 4)
      streakLines.visible = streakMat.opacity > .01
      if (streakLines.visible) {
        const len = .6 + streakSpeed * .09
        for (let i = 0; i < streakCount; i++) {
          const q = streakSeed[i]; q.z += streakSpeed * 1.7 * dt
          if (q.z > 9) resetStreak(i, false)
          streakPos.set([q.x, q.y, q.z, q.x, q.y, q.z - len], i * 6)
        }
        streakGeo.attributes.position.needsUpdate = true
      }
      fallTex.offset.y = -time * .35
      shafts.children.forEach((s, i) => { s.material.opacity = .07 + Math.sin(time * .4 + i) * .025 })
    },
    dispose() { sparks.dispose(); dust.dispose(); smoke.dispose(); scene.remove(shafts, falls, streakLines); for (const o of owned) o.dispose() },
  }
}
