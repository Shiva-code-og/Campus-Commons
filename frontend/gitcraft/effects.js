// Small, cheap feedback effects: block particles, confetti, light beams and moving conveyor belts.
// One instanced mesh holds every particle, so effects cost a single draw call.
import * as THREE from 'three'

export function createEffects(scene, { reducedMotion = () => false } = {}) {
  const MAX = 600
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ toneMapped: false }), MAX)
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3)
  mesh.count = 0
  mesh.frustumCulled = false
  scene.add(mesh)
  const particles = []
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), color = new THREE.Color()

  function burst(at, { count = 14, colors = ['#ffaa33'], speed = 3, size = .09, life = .7, up = 2.5, gravity = 9 } = {}) {
    if (reducedMotion()) count = Math.ceil(count / 3)
    for (let i = 0; i < count && particles.length < MAX; i++) {
      const a = Math.random() * Math.PI * 2, s = speed * (.4 + Math.random() * .6)
      particles.push({ p: new THREE.Vector3(at.x, at.y, at.z), v: new THREE.Vector3(Math.cos(a) * s, up * (.5 + Math.random()), Math.sin(a) * s),
        r: new THREE.Vector3(Math.random() * 6, Math.random() * 6, Math.random() * 6), size: size * (.6 + Math.random() * .8), life, age: 0, gravity,
        color: colors[Math.floor(Math.random() * colors.length)] })
    }
  }
  const confetti = at => burst(at, { count: 90, colors: ['#ffaa33', '#00c8ff', '#39e875', '#ff5a7a', '#ffffff', '#a46ad8'], speed: 4.5, up: 7, size: .12, life: 2.2, gravity: 6 })

  // A vertical beam of light (git push goes up, git pull comes down).
  const beams = []
  function beam(at, { color = '#00c8ff', down = false, height = 8 } = {}) {
    const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .0, toneMapped: false, depthWrite: false, blending: THREE.AdditiveBlending })
    const b = new THREE.Mesh(new THREE.CylinderGeometry(.25, .45, height, 12, 1, true), material)
    b.position.set(at.x, at.y + height / 2, at.z)
    scene.add(b)
    beams.push({ mesh: b, age: 0, life: 1.4, down })
  }

  // Conveyor belts: a scrolling arrow texture between two points on the floor.
  const belts = []
  const arrows = (() => {
    const c = document.createElement('canvas'); c.width = 64; c.height = 64
    const g = c.getContext('2d'); g.fillStyle = '#2a2f3b'; g.fillRect(0, 0, 64, 64)
    g.fillStyle = '#3a404d'; for (let y = 0; y < 64; y += 16) g.fillRect(0, y, 64, 2)
    g.strokeStyle = '#ffaa33'; g.lineWidth = 7; g.lineCap = 'round'; g.beginPath(); g.moveTo(18, 14); g.lineTo(40, 32); g.lineTo(18, 50); g.stroke()
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter
    return t
  })()
  function belt(from, to, width = .8) {
    const length = Math.hypot(to.x - from.x, to.z - from.z)
    const map = arrows.clone(); map.repeat.set(length / width, 1); map.needsUpdate = true
    const material = new THREE.MeshStandardMaterial({ map, roughness: .6, emissive: 0x221100, emissiveMap: map, emissiveIntensity: .6 })
    const m = new THREE.Mesh(new THREE.BoxGeometry(length, .12, width), material)
    m.position.set((from.x + to.x) / 2, .06, (from.z + to.z) / 2)
    m.rotation.y = -Math.atan2(to.z - from.z, to.x - from.x)
    m.receiveShadow = true
    scene.add(m)
    const rails = new THREE.Mesh(new THREE.BoxGeometry(length, .18, .08), new THREE.MeshStandardMaterial({ color: 0x1a1f2a, metalness: .7, roughness: .4 }))
    for (const side of [-1, 1]) { const r = rails.clone(); r.position.set(0, .03, side * (width / 2 + .04)); m.add(r) }
    belts.push({ map, speed: 0, base: .25 })
    return { boost: () => { belts.find(b => b.map === map).speed = 2.4 } }
  }

  function update(dt) {
    mesh.count = 0
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i]
      p.age += dt
      if (p.age >= p.life) { particles.splice(i, 1); continue }
      p.v.y -= p.gravity * dt; p.p.addScaledVector(p.v, dt)
      if (p.p.y < .03) { p.p.y = .03; p.v.multiplyScalar(.5); p.v.y = Math.abs(p.v.y) * .3 }
      const s = p.size * (1 - Math.pow(p.age / p.life, 3))
      q.setFromEuler(e.set(p.r.x * p.age, p.r.y * p.age, p.r.z * p.age))
      m4.compose(p.p, q, new THREE.Vector3(s, s, s))
      mesh.setMatrixAt(mesh.count, m4); mesh.setColorAt(mesh.count, color.set(p.color)); mesh.count++
    }
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    for (let i = beams.length - 1; i >= 0; i--) {
      const b = beams[i]; b.age += dt
      const k = b.age / b.life
      b.mesh.material.opacity = Math.sin(Math.min(1, k) * Math.PI) * .55
      b.mesh.scale.set(1 + k * .5, 1, 1 + k * .5)
      b.mesh.material.color.offsetHSL(0, 0, 0)
      if (k >= 1) { scene.remove(b.mesh); b.mesh.geometry.dispose(); beams.splice(i, 1) }   // the material is kept so its shader stays compiled
    }
    for (const b of belts) { b.speed = Math.max(b.base, b.speed - dt * 1.5); b.map.offset.x -= dt * b.speed * (reducedMotion() ? .3 : 1) }
  }

  return { burst, confetti, beam, belt, update }
}
