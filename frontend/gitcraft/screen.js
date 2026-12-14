// GitCraft's big screen: the shared Git View drawing (git-view.js) on a wall-mounted display in the 3D lab.
import * as THREE from 'three'
import { createGitView, areasOf } from '../git-view.js'

export { areasOf }

// Layout is in 1680×700 units, drawn at 0.72 scale (1210×504 px): sharp enough on the wall, and cheap to upload.
const W = 1680, H = 700, SCALE = .72

export function createScreen(scene, { width = 8.4, height = 3.5, at = new THREE.Vector3(-1, 4.55, -7.85) } = {}) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(W * SCALE); canvas.height = Math.round(H * SCALE)
  canvas.className = 'gc-screen-canvas'
  const view = createGitView(canvas, { width: W, height: H })
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  const group = new THREE.Group()
  const bezel = new THREE.Mesh(new THREE.BoxGeometry(width + .3, height + .3, .18), new THREE.MeshStandardMaterial({ color: 0x1a1f2a, metalness: .7, roughness: .35 }))
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }))
  glass.position.z = .1
  const trim = new THREE.Mesh(new THREE.BoxGeometry(width + .38, .06, .2), new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xff8a1a, emissiveIntensity: 2.5 }))
  trim.position.set(0, -height / 2 - .17, 0)
  group.add(bezel, glass, trim)
  group.position.copy(at)
  scene.add(group)
  return {
    canvas, group,
    show: (model, message) => view.show(model, message),
    update(dt) { if (view.update(dt)) texture.needsUpdate = true },
  }
}
