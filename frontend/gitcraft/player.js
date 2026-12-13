// The player: an original blocky developer with a backpack, animated in code.
// Limbs hang from pivot groups at the shoulders and hips, so swings never detach a part,
// and the feet return to the ground plane at every point of the walk cycle.
import * as THREE from 'three'
import * as tex from './textures.js'

const RADIUS = .3, HEIGHT = 1.8, STEP = .55
const WALK = 3.4, RUN = 6.2, JUMP = 7.4, GRAVITY = 22

function part(w, h, d, material, y = -h / 2) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material)
  mesh.position.y = y
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

export function createCharacter() {
  const cloth = tex.noiseTexture(23, .18), hairNoise = tex.noiseTexture(41, .35)
  const mat = (color, map = cloth, extra = {}) => new THREE.MeshStandardMaterial({ color, map, roughness: .85, ...extra })
  const skin = mat(0xc98e62, null), shirt = mat(0xe9e6e1), stripe = mat(0xff8a1a), pants = mat(0x3a3f47), shoe = mat(0x24272c)
  const hair = mat(0x5a3420, hairNoise), pack = mat(0x30353d), packTrim = mat(0x1d2126)
  const root = new THREE.Group()
  const body = new THREE.Group()      // bobs and leans as a whole
  root.add(body)
  // Hips at 0.78 m. Legs hang from hip pivots.
  const hips = new THREE.Group(); hips.position.y = .78; body.add(hips)
  const legs = [-1, 1].map(side => {
    const pivot = new THREE.Group(); pivot.position.set(side * .13, 0, 0)
    pivot.add(part(.24, .66, .26, pants, -.33))
    pivot.add(part(.25, .14, .3, shoe, -.71)).position.z = .02
    hips.add(pivot)
    return pivot
  })
  // Torso with an orange stripe band.
  const torso = new THREE.Group(); torso.position.y = .78; body.add(torso)
  torso.add(part(.52, .62, .3, shirt, .31))
  torso.add(part(.53, .08, .31, stripe, .2))
  // Arms hang from shoulder pivots.
  const arms = [-1, 1].map(side => {
    const pivot = new THREE.Group(); pivot.position.set(side * .36, .58, 0)
    pivot.add(part(.2, .3, .22, shirt, -.12))
    pivot.add(part(.18, .36, .2, skin, -.43))
    torso.add(pivot)
    return pivot
  })
  // Head: pixel face on the front, blocky hair with tufts.
  const head = new THREE.Group(); head.position.y = .64; torso.add(head)
  const face = tex.faceTexture()
  const headMats = [skin, skin, hair, skin, new THREE.MeshStandardMaterial({ map: face, roughness: .8 }), hair]
  head.add(part(.46, .46, .44, headMats, .23))
  const hairCap = part(.5, .14, .48, hair, .44); head.add(hairCap)
  const hairBack = part(.5, .3, .1, hair, .3); hairBack.position.z = -.2; head.add(hairBack)
  for (const [x, z, s] of [[-.16, .12, .12], [.05, .16, .14], [.17, .02, .12], [-.05, -.12, .13]]) {
    const tuft = part(s, s, s, hair, .53 + s / 3); tuft.position.x = x; tuft.position.z = z; head.add(tuft)
  }
  // Backpack with the branch emblem.
  const packGroup = new THREE.Group(); packGroup.position.set(0, .32, -.25); torso.add(packGroup)
  packGroup.add(part(.42, .5, .2, pack, 0))
  packGroup.add(part(.44, .08, .22, packTrim, .2))
  const emblem = new THREE.Mesh(new THREE.PlaneGeometry(.26, .26), new THREE.MeshStandardMaterial({
    map: tex.panel(128, 128, (ctx, w, h) => { ctx.fillStyle = '#30353d'; ctx.fillRect(0, 0, w, h); tex.drawBranchMark(ctx, w / 2, h / 2, 78) }),
    emissive: 0xff8a1a, emissiveIntensity: .6, roughness: .6,
  }))
  emblem.material.emissiveMap = emblem.material.map
  emblem.position.set(0, -.02, -.105); emblem.rotation.y = Math.PI
  packGroup.add(emblem)
  return { root, body, hips, torso, head, legs, arms, headMeshes: [head] }
}

// Movement, collision and animation for the character.
export class Player {
  constructor(colliders) {
    this.model = createCharacter()
    this.colliders = colliders
    this.position = new THREE.Vector3(0, 0, 3.6)
    this.velocity = new THREE.Vector3()
    this.facing = Math.PI      // looking towards -Z
    this.onGround = true
    this.phase = 0
    this.swing = 0
    this.land = 0
    this.action = 0            // 0..1 timer for the interact gesture
    this.model.root.position.copy(this.position)
    this.model.root.rotation.y = this.facing
  }

  overlaps(box, p = this.position) {
    return p.x + RADIUS > box.min.x && p.x - RADIUS < box.max.x && p.z + RADIUS > box.min.z && p.z - RADIUS < box.max.z
      && p.y + HEIGHT > box.min.y + 1e-3 && p.y < box.max.y - 1e-3
  }

  moveAxis(axis, amount) {
    if (!amount) return
    this.position[axis] += amount
    for (const box of this.colliders) {
      if (!this.overlaps(box)) continue
      // Low ledges (stairs, dais tiers) are stepped onto instead of blocking.
      const rise = box.max.y - this.position.y
      if (this.onGround && rise > 0 && rise <= STEP && !this.colliders.some(other => other !== box && this.overlaps(other, { x: this.position.x, y: box.max.y, z: this.position.z }))) {
        this.position.y = box.max.y
        continue
      }
      this.position[axis] = amount > 0 ? box.min[axis] - RADIUS - 1e-4 : box.max[axis] + RADIUS + 1e-4
    }
  }

  update(dt, input, cameraYaw) {
    // Desired direction relative to the camera.
    const forward = (input.forward ? 1 : 0) - (input.back ? 1 : 0)
    const strafe = (input.right ? 1 : 0) - (input.left ? 1 : 0)
    const moving = forward || strafe
    const speed = input.locked ? 0 : moving ? (input.run ? RUN : WALK) : 0
    let wish = new THREE.Vector3()
    if (moving) {
      wish.set(strafe, 0, -forward).normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), cameraYaw)
      const target = Math.atan2(wish.x, wish.z)
      let delta = target - this.facing
      delta = Math.atan2(Math.sin(delta), Math.cos(delta))
      this.facing += delta * Math.min(1, dt * 12)
    }
    // Smooth acceleration on the ground, less control in the air.
    const control = this.onGround ? 14 : 4
    this.velocity.x += (wish.x * speed - this.velocity.x) * Math.min(1, dt * control)
    this.velocity.z += (wish.z * speed - this.velocity.z) * Math.min(1, dt * control)
    if (input.jump && this.onGround && !input.locked) { this.velocity.y = JUMP; this.onGround = false }
    input.jump = false
    this.velocity.y -= GRAVITY * dt
    const wasAir = !this.onGround
    const fallSpeed = this.velocity.y
    this.moveAxis('x', this.velocity.x * dt)
    this.moveAxis('z', this.velocity.z * dt)
    // Vertical: land on the highest surface below, or bump the head.
    this.position.y += this.velocity.y * dt
    this.onGround = false
    for (const box of this.colliders) {
      if (!this.overlaps(box)) continue
      if (this.velocity.y <= 0) { this.position.y = box.max.y; this.velocity.y = 0; this.onGround = true }
      else { this.position.y = box.min.y - HEIGHT - 1e-4; this.velocity.y = 0 }
    }
    // Snap down small drops so walking off a tier doesn't hop.
    if (!this.onGround && !wasAir && this.velocity.y <= 0) {
      const probe = { x: this.position.x, y: this.position.y - STEP, z: this.position.z }
      const below = this.colliders.filter(box => this.overlaps(box, probe)).reduce((top, box) => Math.max(top, box.max.y), -Infinity)
      if (below > -Infinity && below <= this.position.y) { this.position.y = below; this.onGround = true; this.velocity.y = 0 }
    }
    if (wasAir && this.onGround && fallSpeed < -6) this.land = 1
    this.animate(dt)
    return { landed: wasAir && this.onGround, speed: Math.hypot(this.velocity.x, this.velocity.z) }
  }

  interact() { this.action = 1 }

  animate(dt) {
    const m = this.model
    const speed = Math.hypot(this.velocity.x, this.velocity.z)
    const running = speed > WALK + .5
    // Walk cycle phase advances with distance travelled, so feet don't skate.
    this.phase += speed * dt * (running ? 2.1 : 2.6)
    const target = this.onGround ? Math.min(1, speed / WALK) : 0
    this.swing += (target - this.swing) * Math.min(1, dt * 10)
    const amp = (running ? .95 : .7) * this.swing
    const s = Math.sin(this.phase)
    m.legs[0].rotation.x = s * amp
    m.legs[1].rotation.x = -s * amp
    m.arms[0].rotation.x = -s * amp * .9
    m.arms[1].rotation.x = s * amp * .9
    m.arms[0].rotation.z = -.06; m.arms[1].rotation.z = .06
    // In the air: tuck legs and raise arms a little.
    if (!this.onGround) {
      const up = this.velocity.y > 0 ? .5 : .3
      m.legs[0].rotation.x = -.5 * up; m.legs[1].rotation.x = .3 * up
      m.arms[0].rotation.z = -.5; m.arms[1].rotation.z = .5
    }
    // Interact gesture: right arm reaches forward.
    if (this.action > 0) {
      this.action = Math.max(0, this.action - dt * 1.6)
      const reach = Math.sin(this.action * Math.PI)
      m.arms[1].rotation.x = -1.4 * reach
    }
    // Idle breathing, walk bob that keeps the lowest foot on the floor, landing squash.
    const breathe = Math.sin(performance.now() / 700) * .012 * (1 - this.swing)
    const legDrop = .78 * (1 - Math.cos(Math.abs(s) * amp))
    this.land = Math.max(0, this.land - dt * 4)
    m.body.position.y = breathe - legDrop - this.land * .12
    m.torso.rotation.x = (running ? .22 : .06) * this.swing + this.land * .2
    m.head.rotation.x = -m.torso.rotation.x * .6
    m.root.position.copy(this.position)
    m.root.rotation.y = this.facing
  }
}
