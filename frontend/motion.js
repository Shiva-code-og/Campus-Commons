import '/vendor/gsap.js'

const gsap = globalThis.gsap

export function enter(container) {
  gsap.fromTo(container, { opacity: .8 }, {
    opacity: 1, duration: .14, ease: 'power1.out', clearProps: 'opacity', overwrite: 'auto',
  })
}

export async function mountScene(host) {
  if (!host) return
  try {
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('webgl2', { alpha: true, antialias: true })
    if (!context) return
    const THREE = await import('/vendor/three.module.js')
    const renderer = new THREE.WebGLRenderer({ canvas, context, alpha: true, antialias: true })
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6))
    renderer.toneMapping = THREE.ACESFilmicToneMapping

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(38, 1, .1, 30)
    camera.position.z = 7.4
    const sculpture = new THREE.Group()
    scene.add(sculpture)
    const geometry = new THREE.TorusKnotGeometry(.98, .3, 128, 20, 2, 3)
    const finish = new THREE.MeshStandardMaterial({ color: 0x3569e9, roughness: .45 })
    const knot = new THREE.Mesh(geometry, finish)
    sculpture.add(knot)

    const orbitGeometry = new THREE.TorusGeometry(1.84, .008, 6, 96)
    const orbitFinish = new THREE.MeshBasicMaterial({ color: 0x5577ae })
    const beadGeometry = new THREE.SphereGeometry(.115, 20, 12)
    const beadFinish = new THREE.MeshStandardMaterial({ color: 0xe77f5d, roughness: .45 })
    for (const [x, y, angle] of [[.9, .5, .8], [-.9, .72, 3.8]]) {
      const ring = new THREE.Mesh(orbitGeometry, orbitFinish)
      ring.rotation.set(x, y, 0)
      const bead = new THREE.Mesh(beadGeometry, beadFinish)
      bead.position.set(1.84 * Math.cos(angle), 1.84 * Math.sin(angle), 0)
      ring.add(bead)
      sculpture.add(ring)
    }
    scene.add(new THREE.HemisphereLight(0xe6efff, 0x435581, 2.2))
    const key = new THREE.DirectionalLight(0xffffff, 3.4)
    key.position.set(-3, 5, 4)
    scene.add(key)
    const rim = new THREE.DirectionalLight(0x8aaffe, 2.8)
    rim.position.set(4, -1, -3)
    scene.add(rim)
    sculpture.rotation.set(.23, -.25, -.22)

    const draw = () => renderer.render(scene, camera)
    function resize() {
      const { width, height } = host.getBoundingClientRect()
      if (!width || !height) return
      camera.aspect = width / height
      camera.updateProjectionMatrix()
      renderer.setSize(width, height, false)
      draw()
    }
    host.append(renderer.domElement)
    resize()
    const art = host.closest('.welcome-illustration')
    art.classList.add('has-scene')
    const observer = new ResizeObserver(resize)
    observer.observe(host)

    renderer.domElement.addEventListener('webglcontextlost', () => art.classList.remove('has-scene'))
    renderer.domElement.addEventListener('webglcontextrestored', () => {
      resize()
      art.classList.add('has-scene')
    })
    window.addEventListener('pagehide', event => {
      if (event.persisted) return
      observer.disconnect()
      for (const resource of [geometry, finish, orbitGeometry, orbitFinish, beadGeometry, beadFinish, renderer]) resource.dispose()
    })
  } catch (error) {
    console.warn('3D welcome artwork could not load.', error)
  }
}
