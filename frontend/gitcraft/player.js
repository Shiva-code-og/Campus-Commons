// The player: physics from physics.js, a body that is either the Blender character (player.glb, with
// authored animations blended by an AnimationMixer) or a built-in blocky stand-in animated in code.
// Outfits recolour named materials (Hoodie, HoodieTrim, Hair, Skin, Pants) and add an optional hat.
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import * as tex from './textures.js'
import { Body, WALK, RUN } from './physics.js'

export const OUTFIT_DEFAULT = { hoodie: '#e9e6e1', trim: '#ff8a1a', hair: '#5a3420', skin: '#c98e62', pants: '#3a3f47', hat: 'none' }
export const OUTFITS = {
  hoodie: ['#e9e6e1', '#2f3a8f', '#1f7a4d', '#8f2f3a', '#202833', '#ffaa33', '#6b3fa0'],
  hair: ['#5a3420', '#1d1a19', '#a8682f', '#d8b25a', '#8a2b2b', '#4a4f8f'],
  skin: ['#f1c9a5', '#c98e62', '#a8693f', '#7a4a2a', '#4f2f1c'],
  pants: ['#3a3f47', '#1d2533', '#4b3020', '#5a6170'],
  hat: ['none', 'cap', 'beanie', 'grad'],
}

function part(w, h, d, material, y = -h / 2) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material)
  mesh.position.y = y
  mesh.castShadow = true
  return mesh
}

// The built-in blocky character (used until player.glb loads, or if it can't).
function blockyCharacter(mats) {
  const root = new THREE.Group(), body = new THREE.Group()
  root.add(body)
  const hips = new THREE.Group(); hips.position.y = .78; body.add(hips)
  const legs = [-1, 1].map(side => {
    const pivot = new THREE.Group(); pivot.position.set(side * .13, 0, 0)
    pivot.add(part(.24, .66, .26, mats.Pants, -.33))
    pivot.add(part(.25, .14, .3, mats.Shoes, -.71)).position.z = .02
    hips.add(pivot); return pivot
  })
  const torso = new THREE.Group(); torso.position.y = .78; body.add(torso)
  torso.add(part(.52, .62, .3, mats.Hoodie, .31))
  torso.add(part(.53, .08, .31, mats.HoodieTrim, .2))
  const arms = [-1, 1].map(side => {
    const pivot = new THREE.Group(); pivot.position.set(side * .36, .58, 0)
    pivot.add(part(.2, .3, .22, mats.Hoodie, -.12)); pivot.add(part(.18, .36, .2, mats.Skin, -.43))
    torso.add(pivot); return pivot
  })
  const head = new THREE.Group(); head.position.y = .64; torso.add(head)
  head.add(part(.46, .46, .44, [mats.Skin, mats.Skin, mats.Hair, mats.Skin, mats.Face, mats.Hair], .23))
  head.add(part(.5, .14, .48, mats.Hair, .44))
  const back = part(.5, .3, .1, mats.Hair, .3); back.position.z = -.2; head.add(back)
  for (const [x, z, s] of [[-.16, .12, .12], [.05, .16, .14], [.17, .02, .12], [-.05, -.12, .13]]) { const t = part(s, s, s, mats.Hair, .53 + s / 3); t.position.x = x; t.position.z = z; head.add(t) }
  const pack = new THREE.Group(); pack.position.set(0, .32, -.25); torso.add(pack)
  pack.add(part(.42, .5, .2, mats.Pack, 0))
  const emblem = new THREE.Mesh(new THREE.PlaneGeometry(.26, .26), mats.Emblem); emblem.position.set(0, -.02, -.105); emblem.rotation.y = Math.PI; pack.add(emblem)
  return { root, body, hips, torso, head, legs, arms }
}

function hatMesh(kind, color) {
  const g = new THREE.Group()
  const m = new THREE.MeshStandardMaterial({ color, roughness: .8 })
  if (kind === 'cap') { g.add(part(.5, .12, .5, m, .06)); const brim = part(.46, .04, .22, m, .02); brim.position.z = .32; g.add(brim) }
  if (kind === 'beanie') { g.add(part(.52, .2, .5, m, .1)); g.add(part(.12, .1, .12, new THREE.MeshStandardMaterial({ color: '#ffffff' }), .25)) }
  if (kind === 'grad') { g.add(part(.46, .1, .46, new THREE.MeshStandardMaterial({ color: '#16181d' }), .05)); g.add(part(.7, .04, .7, new THREE.MeshStandardMaterial({ color: '#16181d' }), .12)); const tassel = part(.04, .26, .04, new THREE.MeshStandardMaterial({ color: '#ffaa33' }), 0); tassel.position.set(.3, 0, .3); g.add(tassel) }
  return g
}

export class Player {
  constructor(colliders) {
    this.position = new THREE.Vector3(0, 0, 5)
    this.velocity = new THREE.Vector3()
    this.body = new Body(this.position, colliders, this.velocity)
    this.facing = Math.PI
    this.root = new THREE.Group()
    this.phase = 0; this.swing = 0; this.land = 0; this.action = 0
    this.outfit = { ...OUTFIT_DEFAULT }
    // Shared materials, named like the Blender character's, so outfits work for both bodies.
    const face = tex.faceTexture()
    const cloth = tex.noiseTexture(23, .14), hair = tex.noiseTexture(41, .3)
    const m = (color, map, extra = {}) => new THREE.MeshStandardMaterial({ color, ...(map ? { map } : {}), roughness: .85, ...extra })
    this.mats = {
      Skin: m(this.outfit.skin), Hair: m(this.outfit.hair, hair), Hoodie: m(this.outfit.hoodie, cloth), HoodieTrim: m(this.outfit.trim),
      Pants: m(this.outfit.pants, cloth), Shoes: m('#24272c'), Pack: m('#30353d', cloth), Face: new THREE.MeshStandardMaterial({ map: face, roughness: .8 }),
      Emblem: new THREE.MeshStandardMaterial({ map: tex.panel(128, 128, (ctx, w, h) => { ctx.fillStyle = '#30353d'; ctx.fillRect(0, 0, w, h); tex.drawBranchMark(ctx, w / 2, h / 2, 78) }), emissive: 0xff8a1a, emissiveIntensity: .5, roughness: .6 }),
    }
    this.mats.Emblem.emissiveMap = this.mats.Emblem.map
    this.blocky = blockyCharacter(this.mats)
    this.root.add(this.blocky.root)
    this.headNode = this.blocky.head
    this.gltf = null
  }
  get colliders() { return this.body.colliders }
  set colliders(list) { this.body.colliders = list }
  get model() { return { root: this.root, head: this.headNode } }
  overlaps(box) { return this.body.overlaps(box) }
  teleport(p) { this.body.teleport(p) }

  // Swap in the Blender character. Its materials are replaced by ours (same names), so outfits apply.
  async loadModel(url) {
    let gltf
    try { gltf = await new GLTFLoader().loadAsync(url) } catch { return false }
    const scene = gltf.scene
    let head = null
    scene.traverse(o => {
      if (/head/i.test(o.name) && !head && !o.isMesh) head = o
      if (!o.isMesh) return
      o.castShadow = true
      const name = o.material?.name
      if (o.name === 'Face' || name === 'Face') o.material = this.mats.Face
      else if (this.mats[name]) o.material = this.mats[name]
    })
    const mixer = new THREE.AnimationMixer(scene)
    const actions = Object.fromEntries(gltf.animations.map(clip => [clip.name, mixer.clipAction(clip)]))
    if (!actions.Idle || !actions.Walk) return false
    for (const name of ['Jump', 'Land', 'Place', 'Pull', 'Celebrate']) if (actions[name]) { actions[name].setLoop(THREE.LoopOnce, 1); actions[name].clampWhenFinished = true }
    this.root.remove(this.blocky.root)
    this.root.add(scene)
    this.headNode = head || scene
    this.gltf = { scene, mixer, actions, current: null, oneShot: 0 }
    this.play('Idle', 0)
    this.applyOutfit(this.outfit)
    return true
  }

  play(name, fade = .18) {
    const g = this.gltf
    if (!g || !g.actions[name] || g.current === name) return
    const next = g.actions[name]
    next.reset().setEffectiveWeight(1).fadeIn(fade).play()
    if (g.current) g.actions[g.current].fadeOut(fade)
    g.current = name
  }
  // One-shot gestures (Place, Pull, Celebrate, Jump, Land) play over the locomotion and hand back.
  gesture(name) {
    if (this.gltf?.actions[name]) { this.play(name, .1); this.gltf.oneShot = this.gltf.actions[name].getClip().duration }
    else this.action = 1
  }
  interact() { this.gesture('Place') }

  applyOutfit(outfit) {
    this.outfit = { ...OUTFIT_DEFAULT, ...outfit }
    this.mats.Hoodie.color.set(this.outfit.hoodie); this.mats.HoodieTrim.color.set(this.outfit.trim)
    this.mats.Hair.color.set(this.outfit.hair); this.mats.Skin.color.set(this.outfit.skin); this.mats.Pants.color.set(this.outfit.pants)
    if (this.hat) { this.hat.parent?.remove(this.hat); this.hat = null }
    if (this.outfit.hat !== 'none') {
      this.hat = hatMesh(this.outfit.hat, this.outfit.trim)
      this.hat.position.y = this.gltf ? .5 : .5
      this.headNode.add(this.hat)
    }
  }

  update(dt, input, cameraYaw) {
    const forward = (input.forward ? 1 : 0) - (input.back ? 1 : 0)
    const strafe = (input.right ? 1 : 0) - (input.left ? 1 : 0)
    const moving = (forward || strafe) && !input.locked
    const speed = moving ? (input.run ? RUN : WALK) : 0
    const wish = new THREE.Vector3()
    if (moving) {
      wish.set(strafe, 0, -forward).normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), cameraYaw).multiplyScalar(speed)
      const target = Math.atan2(wish.x, wish.z)
      this.facing += Math.atan2(Math.sin(target - this.facing), Math.cos(target - this.facing)) * Math.min(1, dt * 12)
    }
    const result = this.body.step(dt, { x: wish.x, z: wish.z }, input.jump && !input.locked)
    input.jump = false
    if (result.landed && result.impact < -6) { this.land = 1; this.gesture('Land') }
    this.animate(dt, result)
    return result
  }

  animate(dt, { speed }) {
    this.root.position.copy(this.position)
    this.root.rotation.y = this.facing
    const ground = this.body.onGround
    if (this.gltf) {
      const g = this.gltf
      g.oneShot = Math.max(0, g.oneShot - dt)
      if (g.oneShot <= 0) {
        if (!ground) this.play(this.velocity.y > 1 ? 'Jump' : (g.actions.Fall ? 'Fall' : 'Idle'))
        else if (speed > WALK + .6) this.play('Run')
        else if (speed > .4) this.play('Walk')
        else this.play(g.actions.Think && this.idleTime > 8 ? 'Think' : 'Idle')
      }
      // Feet in step with the ground speed.
      if (g.current === 'Walk') g.actions.Walk.timeScale = Math.max(.6, speed / WALK)
      if (g.current === 'Run') g.actions.Run.timeScale = Math.max(.7, speed / RUN)
      this.idleTime = speed > .4 || !ground ? 0 : (this.idleTime || 0) + dt
      g.mixer.update(dt)
      return
    }
    // Built-in body: swing limbs from the hips and shoulders, keeping the lower foot on the floor.
    const m = this.blocky
    const running = speed > WALK + .5
    this.phase += speed * dt * (running ? 2.1 : 2.6)
    this.swing += ((ground ? Math.min(1, speed / WALK) : 0) - this.swing) * Math.min(1, dt * 10)
    const amp = (running ? .95 : .7) * this.swing, s = Math.sin(this.phase)
    m.legs[0].rotation.x = s * amp; m.legs[1].rotation.x = -s * amp
    m.arms[0].rotation.x = -s * amp * .9; m.arms[1].rotation.x = s * amp * .9
    m.arms[0].rotation.z = -.06; m.arms[1].rotation.z = .06
    if (!ground) { const up = this.velocity.y > 0 ? .5 : .3; m.legs[0].rotation.x = -.5 * up; m.legs[1].rotation.x = .3 * up; m.arms[0].rotation.z = -.5; m.arms[1].rotation.z = .5 }
    if (this.action > 0) { this.action = Math.max(0, this.action - dt * 1.6); m.arms[1].rotation.x = -1.4 * Math.sin(this.action * Math.PI) }
    const breathe = Math.sin(performance.now() / 700) * .012 * (1 - this.swing)
    this.land = Math.max(0, this.land - dt * 4)
    m.body.position.y = breathe - .78 * (1 - Math.cos(Math.abs(s) * amp)) - this.land * .12
    m.torso.rotation.x = (running ? .22 : .06) * this.swing + this.land * .2
    m.head.rotation.x = -m.torso.rotation.x * .6
  }
}
