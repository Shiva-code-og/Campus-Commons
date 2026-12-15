// A stylised low-poly person with natural proportions (about 1.75 m), built from simple shapes and animated in
// code: idle, run, jump, lean, stumble, celebrate and a sit-down for game over. Joints are pivot groups; each frame
// the pose for the current state is computed and the joints ease toward it, so states blend smoothly.
import * as THREE from 'three'

const shared = new Map()
const geometry = (key, make) => { if (!shared.has(key)) shared.set(key, make()); return shared.get(key) }
const limb = (radius, length) => geometry(`limb${radius}-${length}`, () => {
  const g = new THREE.CapsuleGeometry(radius, length, 3, 8)
  g.translate(0, -length / 2 - radius * .6, 0) // hangs down from its pivot
  return g
})

export const OUTFITS = [
  { skin: '#c98d66', shirt: '#8e2a22', pants: '#2c2622', hair: '#2a1a12', shoes: '#3a2a1e', sash: '#d0a050' },
  { skin: '#9a6444', shirt: '#2d5a7a', pants: '#3a3128', hair: '#140d09', shoes: '#2a201a', sash: '#c4d0d8', long: true },
]

export function createHuman(outfit = OUTFITS[0]) {
  const mat = color => new THREE.MeshStandardMaterial({ color, roughness: .85, metalness: 0, flatShading: true })
  const skin = mat(outfit.skin), shirt = mat(outfit.shirt), pants = mat(outfit.pants), hair = mat(outfit.hair), shoes = mat(outfit.shoes)
  const iron = new THREE.MeshStandardMaterial({ color: '#3b3530', roughness: .55, metalness: .8 })
  const mesh = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; return o }
  const pivot = (parent, x, y, z) => { const p = new THREE.Group(); p.position.set(x, y, z); parent.add(p); return p }

  const root = new THREE.Group()        // at the feet; faces +z
  const body = pivot(root, 0, .98, 0)   // hips
  // Pelvis and torso: tapered from hips to shoulders.
  body.add(mesh(geometry('pelvis', () => new THREE.CapsuleGeometry(.15, .1, 3, 8).scale(1.2, 1, .8)), pants, 0, .02, 0))
  const spine = pivot(body, 0, .1, 0)
  const torso = mesh(geometry('torso', () => {
    const g = new THREE.CylinderGeometry(.21, .16, .46, 8, 1); g.translate(0, .23, 0); return g
  }), shirt)
  torso.scale.set(1.05, 1, .72)
  spine.add(torso)
  const sash = mat(outfit.sash)
  const belt = mesh(geometry('belt', () => new THREE.CylinderGeometry(.165, .165, .05, 8)), sash, 0, .02, 0)
  belt.scale.set(1.02, 1, .74)
  spine.add(belt)
  const neck = pivot(spine, 0, .48, 0)
  neck.add(mesh(geometry('neck', () => new THREE.CylinderGeometry(.05, .055, .1, 6)), skin, 0, .04, 0))
  const head = pivot(neck, 0, .1, 0)
  const skull = mesh(geometry('head', () => new THREE.IcosahedronGeometry(.115, 1)), skin, 0, .1, .005)
  skull.scale.set(.92, 1.08, 1)
  head.add(skull)
  const hairCap = mesh(geometry('hair', () => new THREE.SphereGeometry(.124, 8, 6, 0, Math.PI * 2, 0, Math.PI * .55)), hair, 0, .115, -.012)
  hairCap.scale.set(.95, 1.05, 1.05)
  head.add(hairCap)
  if (outfit.long) {
    const tail = mesh(geometry('ponytail', () => new THREE.CapsuleGeometry(.04, .16, 2, 6)), hair, 0, .02, -.11)
    tail.rotation.x = .35
    head.add(tail)
  }
  head.add(mesh(geometry('nose', () => new THREE.ConeGeometry(.018, .04, 4).rotateX(Math.PI / 2)), skin, 0, .09, .115))

  const arm = side => {
    const shoulder = pivot(spine, side * .23, .43, 0)
    shoulder.add(mesh(geometry('shoulder', () => new THREE.SphereGeometry(.065, 6, 5)), shirt))
    shoulder.add(mesh(limb(.05, .2), shirt))
    const elbow = pivot(shoulder, 0, -.3, 0)
    elbow.add(mesh(limb(.042, .19), skin))
    elbow.add(mesh(geometry('hand', () => new THREE.IcosahedronGeometry(.045, 0)), skin, 0, -.29, .005))
    return { shoulder, elbow }
  }
  const leg = side => {
    const hip = pivot(body, side * .1, -.02, 0)
    hip.add(mesh(limb(.075, .3), pants))
    const knee = pivot(hip, 0, -.44, 0)
    knee.add(mesh(limb(.06, .3), pants))
    const foot = mesh(geometry('shoe', () => { const g = new THREE.BoxGeometry(.1, .07, .22); g.translate(0, 0, .05); return g }), shoes, 0, -.46, 0)
    knee.add(foot)
    return { hip, knee, foot }
  }
  const L = { arm: arm(1), leg: leg(1) }, R = { arm: arm(-1), leg: leg(-1) }
  // An iron shackle on the left ankle: the chain hooks on here.
  const shackle = mesh(geometry('shackle', () => new THREE.TorusGeometry(.075, .022, 5, 10).rotateX(Math.PI / 2)), iron, 0, -.4, 0)
  L.leg.knee.add(shackle)

  const joints = { bodyY: 0, bodyX: 0, bodyZ: 0, spineX: 0, headX: 0, lShoulderX: 0, lShoulderZ: 0, rShoulderX: 0, rShoulderZ: 0, lElbow: 0, rElbow: 0, lHip: 0, rHip: 0, lKnee: 0, rKnee: 0, rootX: 0, height: 0 }
  const current = { ...joints }
  let phase = 0, timer = 0, state = 'idle', lastStep = 0
  const api = {
    root, shackle,
    state: () => state,
    set(next) { if (next !== state) { state = next; timer = 0 } },
    // Returns true on each footstep while running (for footstep sounds).
    update(dt, { speed = 0, lean = 0 } = {}) {
      timer += dt
      const t = { ...joints }
      let step = false
      if (state === 'run') {
        phase += dt * (7 + speed * .45)
        const s = Math.sin(phase), c = Math.cos(phase)
        t.lHip = s * .8; t.rHip = -s * .8
        t.lKnee = Math.max(0, -c) * 1.4 + .15; t.rKnee = Math.max(0, c) * 1.4 + .15
        t.lShoulderX = -s * .75; t.rShoulderX = s * .75
        t.lElbow = -1.3; t.rElbow = -1.3
        t.lShoulderZ = .12; t.rShoulderZ = -.12
        t.spineX = .2; t.headX = -.12
        t.height = Math.abs(Math.sin(phase)) * .07
        t.bodyY = s * .08
        const stepNow = Math.floor(phase / Math.PI)
        if (stepNow !== lastStep) { lastStep = stepNow; step = true }
      } else if (state === 'jump') {
        const k = Math.min(1, timer / .55)
        t.height = Math.sin(k * Math.PI) * .9
        t.lHip = -.9; t.rHip = -.4; t.lKnee = 1.5; t.rKnee = 1.1
        t.lShoulderX = -2.4; t.rShoulderX = -2.2; t.lElbow = -.3; t.rElbow = -.3; t.lShoulderZ = .3; t.rShoulderZ = -.3
        t.spineX = .1
        if (k >= 1) api.set('run')
      } else if (state === 'stumble') {
        // Bounce off a closed door, land sitting, get back up.
        const k = timer
        const fall = Math.min(1, k / .35), up = Math.max(0, Math.min(1, (k - 1.1) / .6))
        const down = fall * (1 - up)
        t.rootX = -down * .5; t.height = -down * .45
        t.lHip = -down * 1.5; t.rHip = -down * 1.3; t.lKnee = down * 1.2; t.rKnee = down * 1.5
        t.lShoulderX = -down * 1.2 + Math.sin(k * 14) * .3 * (1 - fall); t.rShoulderX = -down * .8
        t.lShoulderZ = .5 * down; t.rShoulderZ = -.5 * down; t.lElbow = -.6; t.rElbow = -.6
        t.headX = down * .3
      } else if (state === 'celebrate') {
        const k = timer * 7
        t.height = Math.abs(Math.sin(k * .5)) * .25
        t.lShoulderX = -2.8 + Math.sin(k) * .2; t.rShoulderX = -2.8 - Math.sin(k) * .2
        t.lShoulderZ = .4; t.rShoulderZ = -.4; t.lElbow = -.4; t.rElbow = -.4
        t.lKnee = .3; t.rKnee = .3; t.headX = -.25
      } else if (state === 'defeat') {
        const down = Math.min(1, timer / .6)
        t.height = -down * .5; t.lHip = -down * 1.6; t.rHip = -down * 1.6; t.lKnee = down * 1.8; t.rKnee = down * 1.8
        t.spineX = down * .55; t.headX = down * .5
        t.lShoulderX = -down * .5; t.rShoulderX = -down * .5; t.lElbow = -down * .8; t.rElbow = -down * .8
      } else { // idle: breathe, sway a little
        const b = Math.sin(timer * 2.2)
        t.spineX = .03 + b * .015; t.headX = -.03; t.lShoulderZ = .08 + b * .02; t.rShoulderZ = -.08 - b * .02
        t.lElbow = -.15; t.rElbow = -.15; t.height = b * .006
      }
      t.bodyZ = -lean * .35
      const ease = 1 - Math.exp(-dt * (state === 'stumble' ? 22 : 13))
      for (const key in t) current[key] += (t[key] - current[key]) * ease
      body.position.y = .98 + current.height
      body.rotation.set(current.rootX, current.bodyY, current.bodyZ)
      spine.rotation.x = current.spineX
      head.rotation.x = current.headX
      L.arm.shoulder.rotation.set(current.lShoulderX, 0, current.lShoulderZ)
      R.arm.shoulder.rotation.set(current.rShoulderX, 0, current.rShoulderZ)
      L.arm.elbow.rotation.x = current.lElbow; R.arm.elbow.rotation.x = current.rElbow
      L.leg.hip.rotation.x = current.lHip; R.leg.hip.rotation.x = current.rHip
      L.leg.knee.rotation.x = current.lKnee; R.leg.knee.rotation.x = current.rKnee
      return step
    },
    dispose() { for (const m of [skin, shirt, pants, hair, shoes, iron, sash]) m.dispose() },
  }
  return api
}
