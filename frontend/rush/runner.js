// The runner made in Blender: a skinned character with Idle, Run, Jump, Stumble, Celebrate and Defeat
// animations. Same interface as human.js (the code-built fallback), so the game can use either.
import * as THREE from 'three'
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js'

const CLIPS = { idle: 'Idle', run: 'Run', jump: 'Jump', stumble: 'Stumble', celebrate: 'Celebrate', defeat: 'Defeat' }
const ONCE = new Set(['jump', 'stumble', 'defeat'])

export function createRunner(gltf, outfit) {
  const model = cloneSkinned(gltf.scene)
  const root = new THREE.Group(), body = new THREE.Group()
  root.add(body); body.add(model)
  const owned = []
  let shackle = null
  model.traverse(o => {
    if (/^foot\.?L$/.test(o.name)) shackle = o
    if (o.name === 'HairLong') o.visible = Boolean(outfit.long)
    if (!o.isMesh) return
    o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false
    const recolor = m => {
      const copy = m.clone(); owned.push(copy)
      const tint = { Shirt: outfit.shirt, Pants: outfit.pants, Skin: outfit.skin, Hair: outfit.hair, Shoes: outfit.shoes, Belt: outfit.sash ? '#5a3b22' : null }[m.name]
      if (tint) copy.color.set(tint)
      if (m.name === 'Iron' || m.name === 'Brass') { copy.metalness = .85; copy.roughness = .4 }
      else copy.roughness = Math.max(.55, copy.roughness)
      return copy
    }
    o.material = Array.isArray(o.material) ? o.material.map(recolor) : recolor(o.material)
  })
  const mixer = new THREE.AnimationMixer(model)
  const actions = {}
  for (const [state, clip] of Object.entries(CLIPS)) {
    const source = gltf.animations.find(a => a.name === clip)
    if (!source) continue
    const action = mixer.clipAction(source)
    if (ONCE.has(state)) { action.setLoop(THREE.LoopOnce, 1); action.clampWhenFinished = true }
    actions[state] = action
  }
  let state = 'idle', current = actions.idle, jumpTime = 0, lastPhase = 0
  current?.play()
  const api = {
    root, shackle: shackle || model,
    state: () => state,
    set(next) {
      if (next === state || !actions[next]) return
      const to = actions[next]
      to.reset(); to.enabled = true; to.setEffectiveWeight(1); to.setEffectiveTimeScale(1)
      if (next === 'stumble') to.timeScale = 1.1
      to.play()
      if (current && current !== to) current.crossFadeTo(to, next === 'stumble' ? .08 : next === 'jump' ? .1 : .22, false)
      current = to; state = next; jumpTime = 0
    },
    // Returns true on each footstep while running.
    update(dt, { speed = 0, lean = 0 } = {}) {
      let step = false
      if (state === 'run' && actions.run) {
        actions.run.timeScale = .8 + Math.min(1.2, speed * .07)
        const phase = (actions.run.time / actions.run.getClip().duration) * 2 % 1
        if (phase < lastPhase) step = true
        lastPhase = phase
      }
      if (state === 'jump') {
        jumpTime += dt
        body.position.y = Math.sin(Math.min(1, jumpTime / .62) * Math.PI) * .8
        if (jumpTime > .62) { body.position.y = 0; api.set('run') }
      } else body.position.y += (0 - body.position.y) * Math.min(1, dt * 12)
      body.rotation.z += (-lean * .3 - body.rotation.z) * Math.min(1, dt * 10)
      mixer.update(dt)
      return step
    },
    dispose() { mixer.stopAllAction(); mixer.uncacheRoot(model); for (const m of owned) m.dispose() },
  }
  return api
}
