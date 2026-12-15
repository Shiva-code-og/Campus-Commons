// An iron chain simulated with Verlet points. One end hooks onto a shackle; the other end either hooks onto a
// second player (two players chained together) or drags along the floor behind a lone runner.
// The floor scrolls under the runners, so links lying on the ground slide back with it.
import * as THREE from 'three'

export function createChain(scene, { links = 22, length = .16, floor = 0, linkGeometry = null, linkMaterial = null } = {}) {
  const points = Array.from({ length: links + 1 }, () => ({ p: new THREE.Vector3(), o: new THREE.Vector3() }))
  const own = !linkGeometry
  const geometry = linkGeometry || new THREE.TorusGeometry(length * .48, length * .13, 5, 10)
  const material = linkMaterial || new THREE.MeshStandardMaterial({ color: '#4a423b', roughness: .45, metalness: .85 })
  const mesh = new THREE.InstancedMesh(geometry, material, links)
  mesh.castShadow = true
  mesh.frustumCulled = false
  scene.add(mesh)
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), twist = new THREE.Quaternion(), dir = new THREE.Vector3(), mid = new THREE.Vector3()
  const X = new THREE.Vector3(1, 0, 0), scale = new THREE.Vector3(1, 1, 1)
  let started = false
  return {
    mesh,
    // a: world position of the first shackle. b: second shackle, or null to drag. scroll: floor speed (m/s, +z).
    update(dt, a, b = null, scroll = 0) {
      dt = Math.min(dt, 1 / 30)
      if (!started) { points.forEach((pt, i) => { pt.p.set(a.x, floor + .05, a.z + i * length); pt.o.copy(pt.p) }); started = true }
      for (let i = 1; i < points.length - (b ? 1 : 0); i++) {
        const pt = points[i], v = pt.p.clone().sub(pt.o).multiplyScalar(.985)
        pt.o.copy(pt.p)
        pt.p.add(v); pt.p.y -= 22 * dt * dt
        if (pt.p.y <= floor + .03) { pt.p.y = floor + .03; pt.p.z += scroll * dt; pt.o.x = pt.p.x - v.x * .4; pt.o.z = pt.p.z - v.z * .4 }
      }
      points[0].p.copy(a); points[0].o.copy(a)
      if (b) { points[links].p.copy(b); points[links].o.copy(b) }
      for (let k = 0; k < 8; k++) {
        for (let i = 0; i < links; i++) {
          const p1 = points[i].p, p2 = points[i + 1].p
          dir.subVectors(p2, p1)
          const d = dir.length() || 1e-6, diff = (d - length) / d
          const pin1 = i === 0, pin2 = b && i + 1 === links
          if (pin1 && pin2) continue
          if (pin1) p2.addScaledVector(dir, -diff)
          else if (pin2) p1.addScaledVector(dir, diff)
          else { p1.addScaledVector(dir, diff * .5); p2.addScaledVector(dir, -diff * .5) }
        }
        for (const pt of points) if (pt.p.y < floor + .03) pt.p.y = floor + .03
      }
      for (let i = 0; i < links; i++) {
        const p1 = points[i].p, p2 = points[i + 1].p
        mid.addVectors(p1, p2).multiplyScalar(.5)
        dir.subVectors(p2, p1).normalize()
        q.setFromUnitVectors(X, dir)
        twist.setFromAxisAngle(X, i % 2 ? Math.PI / 2 : 0)
        q.multiply(twist)
        m.compose(mid, q, scale)
        mesh.setMatrixAt(i, m)
      }
      mesh.instanceMatrix.needsUpdate = true
    },
    // How hard the chain is pulled (1 = taut): used to stop two players drifting too far apart.
    reach: links * length,
    dispose() { scene.remove(mesh); if (own) { geometry.dispose(); material.dispose() } mesh.dispose() },
    reset() { started = false },
  }
}
