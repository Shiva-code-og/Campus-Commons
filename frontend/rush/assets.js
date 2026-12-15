// Models made in Blender for Git Rush (frontend/rush/assets): the runner with its animations, and the props
// (gate sections, portcullis doors, plate frames, arches, braziers, curb stones, rocks, chain link).
// The props carry baked ambient occlusion and per-stone tints in their vertex colours; here they get the
// game's materials (stone grain, rock, iron, bronze, glowing coals) and box-projected texture coordinates.
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { stoneGrain, rock } from './textures.js'

function boxUV(geometry, scale) {
  const p = geometry.attributes.position, n = geometry.attributes.normal
  const uv = new Float32Array(p.count * 2)
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i))
    const [u, v] = ax >= ay && ax >= az ? [p.getZ(i), p.getY(i)] : ay >= az ? [p.getX(i), p.getZ(i)] : [p.getX(i), p.getY(i)]
    uv[i * 2] = u * scale; uv[i * 2 + 1] = v * scale
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
}

export async function loadAssets(onProgress = () => {}) {
  const loader = new GLTFLoader()
  const parts = { runner: 0, props: 0 }
  const report = () => onProgress((parts.runner + parts.props) / 2)
  const load = (url, key) => new Promise((resolve, reject) => loader.load(url, gltf => { parts[key] = 1; report(); resolve(gltf) },
    event => { if (event.total) { parts[key] = event.loaded / event.total; report() } }, reject))
  const [runner, propsFile] = await Promise.all([load('/rush/assets/runner.glb', 'runner'), load('/rush/assets/props.glb', 'props')])

  const tex = (canvas, color = true) => {
    const t = new THREE.CanvasTexture(canvas); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8
    if (color) t.colorSpace = THREE.SRGBColorSpace
    return t
  }
  const grain = stoneGrain(512), rockTex = rock(256)
  const materials = {
    Stone: new THREE.MeshStandardMaterial({ map: tex(grain.color), bumpMap: tex(grain.bump, false), bumpScale: 1.6, color: '#ddd3ca', roughness: .9, vertexColors: true }),
    Mortar: new THREE.MeshStandardMaterial({ color: '#3c2f27', roughness: 1, vertexColors: true }),
    IronP: new THREE.MeshStandardMaterial({ color: '#5a524b', metalness: .85, roughness: .42, vertexColors: true }),
    Bronze: new THREE.MeshStandardMaterial({ color: '#c08a44', metalness: .9, roughness: .34, vertexColors: true }),
    Rock: new THREE.MeshStandardMaterial({ map: tex(rockTex.color), color: '#b09080', roughness: 1, flatShading: true, vertexColors: true }),
    Coal: new THREE.MeshStandardMaterial({ color: '#2a1208', emissive: '#ff6a1a', emissiveIntensity: 3.2, roughness: .8 }),
    Cloth: new THREE.MeshStandardMaterial({ color: '#a52a22', roughness: .95, vertexColors: true, side: THREE.DoubleSide }),
    Copper: new THREE.MeshStandardMaterial({ color: '#c8794a', metalness: .9, roughness: .35, vertexColors: true }),
    Gold: new THREE.MeshStandardMaterial({ color: '#e0b040', metalness: .95, roughness: .3, vertexColors: true, side: THREE.DoubleSide }),
  }
  // One entry per prop: its meshes (geometry + material), ready to clone.
  const library = {}
  propsFile.scene.updateMatrixWorld(true)
  for (const node of propsFile.scene.children) {
    const meshes = []
    node.traverse(o => {
      if (!o.isMesh) return
      const geometry = o.geometry
      const name = o.material?.name || 'Stone'
      if (!geometry.attributes.uv && (name === 'Stone' || name === 'Rock')) boxUV(geometry, name === 'Rock' ? .25 : .55)
      // Child meshes of a multi-material node sit at the node origin; keep only their local transform.
      meshes.push({ geometry, material: materials[name] || materials.Stone })
    })
    library[node.name] = meshes
  }
  const make = (name, { shadow = true, receive = true } = {}) => {
    const group = new THREE.Group(); group.name = name
    for (const { geometry, material } of library[name] || []) {
      const mesh = new THREE.Mesh(geometry, material); mesh.castShadow = shadow; mesh.receiveShadow = receive; group.add(mesh)
    }
    return group
  }
  const geometryOf = name => library[name]?.[0]?.geometry
  return { runner, props: { make, geometryOf, materials, parts: name => library[name] || [], has: name => Boolean(library[name]) } }
}
