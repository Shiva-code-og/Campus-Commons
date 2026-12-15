// The command-building run: a row of glowing tablets comes at the runner, one per lane, each with a word.
// Run through the tablet with the next word of the command. All tablets on a row look the same (same symbol
// and role, since the decoys share the role), so only the word itself tells them apart.
import * as THREE from 'three'
import { laneX } from './wall.js'

function tabletTexture({ text, icon, label, key }) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256
  const g = c.getContext('2d')
  const glass = g.createLinearGradient(0, 0, 0, 256)
  glass.addColorStop(0, 'rgba(40,24,14,.92)'); glass.addColorStop(1, 'rgba(18,10,6,.92)')
  g.fillStyle = glass; g.beginPath(); g.roundRect(10, 10, 492, 236, 34); g.fill()
  g.shadowColor = '#ffb347'; g.shadowBlur = 22; g.strokeStyle = '#ffc56e'; g.lineWidth = 7
  g.beginPath(); g.roundRect(14, 14, 484, 228, 30); g.stroke(); g.shadowBlur = 0
  g.textAlign = 'center'; g.textBaseline = 'middle'
  g.font = '62px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif'
  g.fillText(icon, 66, 66)
  if (key) { g.fillStyle = '#ffc56e'; g.beginPath(); g.arc(452, 58, 30, 0, Math.PI * 2); g.fill(); g.fillStyle = '#2a1406'; g.font = '800 36px Inter, sans-serif'; g.fillText(key, 452, 60) }
  g.fillStyle = '#ffcf8a'; g.font = '700 26px Inter, system-ui, sans-serif'
  g.fillText(label.toUpperCase(), 256, 212)
  let size = 104
  const fit = () => { g.font = `800 ${size}px "JetBrains Mono","Cascadia Mono",Consolas,monospace`; return g.measureText(text).width < 440 }
  while (size > 30 && !fit()) size -= 3
  g.fillStyle = 'rgba(0,0,0,.5)'; g.fillText(text, 259, 126)
  g.fillStyle = '#fff4e0'; g.fillText(text, 256, 122)
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
  return t
}

let shared = null
const sharedParts = glowTex => shared ||= {
  sign: new THREE.PlaneGeometry(2.35, 1.175),
  crystal: new THREE.OctahedronGeometry(.3, 0).scale(1, 1.5, 1),
  crystalMat: new THREE.MeshStandardMaterial({ color: '#ffd38a', emissive: '#ff9a30', emissiveIntensity: 1.6, metalness: .3, roughness: .15 }),
  ring: new THREE.RingGeometry(.55, .7, 32).rotateX(-Math.PI / 2),
  ringMat: new THREE.MeshBasicMaterial({ color: '#ffb050', transparent: true, opacity: .7, blending: THREE.AdditiveBlending, depthWrite: false }),
  beam: new THREE.PlaneGeometry(1.3, 4.2).translate(0, 2.1, 0),
  beamMat: new THREE.MeshBasicMaterial({ map: glowTex, color: '#ffb050', transparent: true, opacity: .35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
}

export function createPieceRow(scene, pieces, glowTex) {
  const s = sharedParts(glowTex)
  const group = new THREE.Group()
  const items = pieces.map((piece, i) => {
    const holder = new THREE.Group(); holder.position.x = laneX(i, pieces.length)
    const texture = tabletTexture({ ...piece, key: String(i + 1) })
    const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false })
    const sign = new THREE.Mesh(s.sign, material); sign.position.y = 1.55
    const crystal = new THREE.Mesh(s.crystal, s.crystalMat); crystal.position.y = .5; crystal.castShadow = false
    const ring = new THREE.Mesh(s.ring, s.ringMat); ring.position.y = .03
    const beam = new THREE.Mesh(s.beam, s.beamMat)
    holder.add(beam, ring, crystal, sign)
    group.add(holder)
    return { holder, sign, crystal, material, texture, state: 'idle', t: 0, seed: Math.random() * 6 }
  })
  group.position.y = -3
  scene.add(group)
  let time = 0
  return {
    group,
    get z() { return group.position.z },
    set z(v) { group.position.z = v },
    position(i) { return new THREE.Vector3(items[i].holder.position.x, 1.3, group.position.z) },
    collect(i) { items[i].state = 'collected'; items[i].t = 0 },
    shatter(i) { items[i].state = 'shattered'; items[i].t = 0; items[i].material.color.set('#ff5a4e') },
    reveal(i) { items[i].material.color.set('#8dffb4') },
    // The tablet in the runner's lane glows brighter, so it's clear which one you will run through.
    highlight(lane) { items.forEach((item, i) => { if (item.state === 'idle') { item.target = i === lane ? 1.12 : .94; item.material.color.set(i === lane ? '#ffffff' : '#b8a898') } }) },
    update(dt) {
      time += dt
      group.position.y += (0 - group.position.y) * Math.min(1, dt * 14)
      for (const item of items) {
        item.t += dt
        item.crystal.rotation.y += dt * (item.state === 'collected' ? 14 : 2.2)
        item.sign.position.y = 1.55 + Math.sin(time * 3 + item.seed) * .05
        if (item.state === 'idle' && item.target) item.holder.scale.setScalar(item.holder.scale.x + (item.target - item.holder.scale.x) * Math.min(1, dt * 12))
        if (item.state === 'collected') {
          const k = Math.min(1, item.t / .3)
          item.holder.scale.setScalar(1 + k * .5); item.holder.position.y = k * 1.2; item.material.opacity = 1 - k
          item.crystal.visible = k < .6
        } else if (item.state === 'shattered') {
          const k = Math.min(1, item.t / .35)
          item.holder.position.x += Math.sin(item.t * 80) * .02; item.material.opacity = 1 - k * .8; item.holder.scale.setScalar(1 - k * .3)
        }
      }
    },
    dispose() { scene.remove(group); for (const item of items) { item.texture.dispose(); item.material.dispose() } },
  }
}
