// Character physics for GitCraft, with no graphics so it can be tested at high speed.
// The body is an upright box (a capsule-like footprint) moving through axis-aligned colliders (room walls,
// furniture, voxel blocks). It slides along walls, steps up ledges (also mid-jump), keeps a short "coyote"
// window to jump after walking off an edge, buffers early jump presses, and is always pushed out if the
// world changes around it (a git switch that grows a block where the player stands, a teleport, a door).

export const RADIUS = .3, HEIGHT = 1.8, STEP = .55, AIR_STEP = .35
export const WALK = 3.4, RUN = 6.2, JUMP = 7.4, GRAVITY = 22
const EPS = 1e-4

export class Body {
  // position and velocity are kept as the given objects (plain {x,y,z} or THREE.Vector3) and changed in place.
  constructor(position = { x: 0, y: 0, z: 0 }, colliders = [], velocity = { x: 0, y: 0, z: 0 }) {
    this.position = position
    this.velocity = velocity
    this.colliders = colliders
    this.onGround = true
    this.coyote = 0          // seconds left in which a jump still counts after leaving the ground
    this.jumpBuffer = 0      // seconds left in which an early jump press is remembered
    this.unstuck = 0         // how many times the body had to be pushed out (for tests and telemetry)
    this.safe = { x: position.x, y: position.y, z: position.z }
  }

  overlaps(box, p = this.position) {
    return p.x + RADIUS > box.min.x + EPS && p.x - RADIUS < box.max.x - EPS && p.z + RADIUS > box.min.z + EPS && p.z - RADIUS < box.max.z - EPS
      && p.y + HEIGHT > box.min.y + EPS && p.y < box.max.y - EPS
  }
  blocked(p = this.position) { return this.colliders.some(box => this.overlaps(box, p)) }

  // Free space for the whole body at p? If not, the nearest free spot (searching outwards and upwards).
  findFree(p) {
    if (!this.blocked(p)) return { ...p }
    for (let lift = 0; lift <= 4; lift += .5) for (let r = 0; r <= 3; r += .25) for (let a = 0; a < 16; a++) {
      if (r === 0 && a > 0) break
      const q = { x: p.x + Math.cos(a / 16 * Math.PI * 2) * r, y: p.y + lift, z: p.z + Math.sin(a / 16 * Math.PI * 2) * r }
      if (!this.blocked(q)) return q
    }
    return { ...this.safe }
  }
  teleport(p) { const free = this.findFree(p); this.position.x = free.x; this.position.y = free.y; this.position.z = free.z; this.velocity.x = this.velocity.y = this.velocity.z = 0; this.safe = { x: free.x, y: free.y, z: free.z } }

  // Push the body out of anything it overlaps: onto the top if that's a small lift, otherwise sideways
  // along the shortest way out. Falls back to the nearest free spot.
  depenetrate() {
    let moved = false
    for (let pass = 0; pass < 4; pass++) {
      const box = this.colliders.find(b => this.overlaps(b))
      if (!box) return moved
      moved = true
      this.unstuck++
      const p = this.position
      const up = box.max.y - p.y
      const options = [
        up <= 1.05 ? { axis: 'y', to: box.max.y, cost: up * .8 } : null,
        { axis: 'x', to: box.min.x - RADIUS - EPS, cost: p.x + RADIUS - box.min.x },
        { axis: 'x', to: box.max.x + RADIUS + EPS, cost: box.max.x - (p.x - RADIUS) },
        { axis: 'z', to: box.min.z - RADIUS - EPS, cost: p.z + RADIUS - box.min.z },
        { axis: 'z', to: box.max.z + RADIUS + EPS, cost: box.max.z - (p.z - RADIUS) },
      ].filter(Boolean).sort((a, b) => a.cost - b.cost)
      let fixed = false
      for (const option of options) {
        const q = { ...p, [option.axis]: option.to }
        if (!this.blocked(q)) { p.x = q.x; p.y = q.y; p.z = q.z; fixed = true; break }
      }
      if (!fixed) { const q = this.findFree(p); p.x = q.x; p.y = q.y; p.z = q.z; return true }
    }
    return moved
  }

  // Highest floor under the body within `drop` metres, or -Infinity.
  floorBelow(drop) {
    const probe = { ...this.position, y: this.position.y - drop }
    let top = -Infinity
    for (const box of this.colliders) if (this.overlaps(box, probe) && box.max.y <= this.position.y + EPS) top = Math.max(top, box.max.y)
    return top
  }

  moveAxis(axis, amount) {
    if (!amount) return
    const p = this.position
    p[axis] += amount
    for (const box of this.colliders) {
      if (!this.overlaps(box)) continue
      // Ledges low enough are stepped onto, on the ground or mid-jump, when there is room above.
      const rise = box.max.y - p.y
      const limit = this.onGround ? STEP : AIR_STEP
      if (rise > 0 && rise <= limit && !this.blocked({ ...p, y: box.max.y + EPS })) { p.y = box.max.y + EPS; continue }
      p[axis] = amount > 0 ? box.min[axis] - RADIUS - EPS : box.max[axis] + RADIUS + EPS
      if (axis === 'x') this.velocity.x = 0; else this.velocity.z = 0
    }
  }

  // wish: desired horizontal velocity {x, z}. jump: true on the frame the jump key was pressed.
  step(dt, wish, jump) {
    const wasGround = this.onGround
    this.depenetrate()
    const control = this.onGround ? 14 : 4
    this.velocity.x += (wish.x - this.velocity.x) * Math.min(1, dt * control)
    this.velocity.z += (wish.z - this.velocity.z) * Math.min(1, dt * control)
    if (jump) this.jumpBuffer = .12
    if (this.jumpBuffer > 0 && (this.onGround || this.coyote > 0)) { this.velocity.y = JUMP; this.onGround = false; this.coyote = 0; this.jumpBuffer = 0 }
    this.jumpBuffer = Math.max(0, this.jumpBuffer - dt)
    this.velocity.y = Math.max(-30, this.velocity.y - GRAVITY * dt)
    const fall = this.velocity.y
    this.moveAxis('x', this.velocity.x * dt)
    this.moveAxis('z', this.velocity.z * dt)
    // Vertical: land on the highest surface below, or bump the head.
    this.position.y += this.velocity.y * dt
    this.onGround = false
    for (const box of this.colliders) {
      if (!this.overlaps(box)) continue
      if (this.velocity.y <= 0) { this.position.y = box.max.y + EPS; this.velocity.y = 0; this.onGround = true }
      else { this.position.y = box.min.y - HEIGHT - EPS; this.velocity.y = 0 }
    }
    // Snap down small drops so walking down a step doesn't hop.
    if (!this.onGround && wasGround && this.velocity.y <= 0) {
      const below = this.floorBelow(STEP)
      if (below > -Infinity) { this.position.y = below + EPS; this.onGround = true; this.velocity.y = 0 }
    }
    if (this.onGround) { this.coyote = .12; this.safe = { x: this.position.x, y: this.position.y, z: this.position.z } } else this.coyote = Math.max(0, this.coyote - dt)
    // Fell out of the world: back to the last safe spot.
    if (this.position.y < -8) this.teleport(this.safe)
    return { landed: !wasGround && this.onGround, impact: fall, speed: Math.hypot(this.velocity.x, this.velocity.z) }
  }
}
