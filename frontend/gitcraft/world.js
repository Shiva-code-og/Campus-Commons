// The Identity Lab: a stone and timber workshop with windows onto a voxel valley.
// Static geometry is baked in world space with world-aligned UVs and merged per material,
// so the whole room is a handful of draw calls. Every solid box is also a collider.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import * as tex from './textures.js'

export const PALETTE = {
  gunmetal: 0x202833, stone: 0x56616b, red: 0xff3b30, blue: 0x00c8ff, orange: 0xffaa33, green: 0x39e875,
}

// Room interior bounds (metres). The player starts near the front and looks towards the back wall.
export const ROOM = { minX: -10, maxX: 10, minZ: -8, maxZ: 8, height: 7 }

// World-aligned UVs: each face takes its two in-plane world axes, so textures line up across boxes.
function worldUV(geometry) {
  const pos = geometry.attributes.position, normal = geometry.attributes.normal, uv = geometry.attributes.uv
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(normal.getX(i)), ny = Math.abs(normal.getY(i))
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
    if (nx > .5) uv.setXY(i, z, y)
    else if (ny > .5) uv.setXY(i, x, z)
    else uv.setXY(i, x, y)
  }
  return geometry
}

export class Builder {
  constructor() { this.parts = new Map(); this.colliders = [] }
  // A box by its centre on X/Z and its bottom on Y.
  box(material, cx, y0, cz, w, h, d, { collide = true, rotY = 0 } = {}) {
    const geometry = new THREE.BoxGeometry(w, h, d)
    if (rotY) geometry.rotateY(rotY)
    geometry.translate(cx, y0 + h / 2, cz)
    worldUV(geometry)
    if (!this.parts.has(material)) this.parts.set(material, [])
    this.parts.get(material).push(geometry)
    if (collide) {
      const box = new THREE.Box3().setFromBufferAttribute(geometry.attributes.position)
      this.colliders.push(box)
    }
  }
  // One merged mesh per material.
  meshes() {
    return [...this.parts].map(([material, geometries]) => {
      const mesh = new THREE.Mesh(mergeGeometries(geometries), material)
      mesh.castShadow = !material.userData.noShadow
      mesh.receiveShadow = true
      geometries.forEach(g => g.dispose())
      return mesh
    })
  }
}

export function materials() {
  const brick = tex.stoneBrick(7), brickDark = tex.stoneBrick(29, '#55524f'), floor = tex.floorTile(3)
  const wood = tex.woodPlank(11), woodDark = tex.woodPlank(31, '#4b3020'), metal = tex.metalPanel(5)
  const grassTop = tex.grassTop(), grassSide = tex.grassSide(), leaf = tex.leaves()
  const std = (o) => new THREE.MeshStandardMaterial(o)
  const glow = (color, intensity = 3) => {
    const m = std({ color: 0x111111, emissive: color, emissiveIntensity: intensity, roughness: .5 })
    m.userData.noShadow = true
    return m
  }
  return {
    brick: std({ ...brick, color: 0xffffff, normalScale: new THREE.Vector2(1.2, 1.2) }),
    brickDark: std({ ...brickDark, color: 0xffffff }),
    floor: std({ ...floor, color: 0xffffff, metalness: .05, envMapIntensity: 1.3 }),
    wood: std({ ...wood, color: 0xffffff }),
    woodDark: std({ ...woodDark, color: 0xffffff }),
    metal: std({ ...metal, color: 0xffffff, metalness: .75 }),
    grass: [std({ ...grassSide }), std({ ...grassSide }), std({ ...grassTop }), std({ map: grassSide.map, color: 0x7a5536 }), std({ ...grassSide }), std({ ...grassSide })],
    leaves: std({ ...leaf, color: 0xffffff }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0xcfe8ff, roughness: .05, metalness: 0, transparent: true, opacity: .14, envMapIntensity: 1.5, depthWrite: false }),
    glowOrange: glow(0xff8a1a, 3.2),
    glowRed: glow(0xff3b30, 3),
    glowBlue: glow(0x00c8ff, 2.6),
    textures: { brick, brickDark, floor, wood, woodDark, metal },
  }
}

// Builds the room shell. Returns { group, colliders, windows } with windows as [z0, z1, y0, y1] on the +X wall.
export function buildRoom(mat) {
  const b = new Builder()
  const { minX, maxX, minZ, maxZ, height: H } = ROOM
  const T = 1 // wall thickness
  // Floor slab and ceiling planks.
  b.box(mat.floor, 0, -.5, 0, maxX - minX + 2 * T, .5, maxZ - minZ + 2 * T)
  b.box(mat.wood, 0, H, 0, maxX - minX + 2 * T, .4, maxZ - minZ + 2 * T)
  // Back, front and left walls.
  b.box(mat.brick, 0, 0, minZ - T / 2, maxX - minX + 2 * T, H, T)
  b.box(mat.brick, 0, 0, maxZ + T / 2, maxX - minX + 2 * T, H, T)
  b.box(mat.brick, minX - T / 2, 0, 0, T, H, maxZ - minZ)
  // Right wall with two windows: sill below, lintel above, piers between.
  const windows = [[-6, -2, 1.4, 5.2], [1, 5, 1.4, 5.2]]
  const x = maxX + T / 2
  b.box(mat.brick, x, 0, 0, T, 1.4, maxZ - minZ)
  b.box(mat.brick, x, 5.2, 0, T, H - 5.2, maxZ - minZ)
  for (const [z0, z1] of [[minZ, -6], [-2, 1], [5, maxZ]]) b.box(mat.brick, x, 1.4, (z0 + z1) / 2, T, 3.8, z1 - z0)
  // Window frames (dark wood) with a cross mullion, and the glass itself.
  const glass = []
  for (const [z0, z1, y0, y1] of windows) {
    const zc = (z0 + z1) / 2, w = z1 - z0, h = y1 - y0
    b.box(mat.woodDark, maxX + .1, y0 - .15, zc, .35, .2, w + .3)           // sill
    b.box(mat.woodDark, maxX + .1, y1 - .05, zc, .3, .2, w + .3, { collide: false })
    b.box(mat.woodDark, maxX + .15, y0, zc, .14, h, .14, { collide: false })   // vertical mullion
    b.box(mat.woodDark, maxX + .15, y0 + h * .55, zc, .14, .14, w, { collide: false })
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat.glass)
    pane.position.set(maxX + .2, y0 + h / 2, zc)
    pane.rotation.y = -Math.PI / 2
    glass.push(pane)
  }
  // Darker stone pillars along the walls and a skirting band, to break up the flat walls.
  for (const pz of [-8, -4, 0, 4, 8]) {
    b.box(mat.brickDark, minX + .3, 0, Math.max(minZ + .4, Math.min(maxZ - .4, pz)), .6, H, .8)
  }
  for (const px of [-10, -5, 5, 10]) b.box(mat.brickDark, Math.max(minX + .4, Math.min(maxX - .4, px)), 0, minZ + .3, .8, H, .6)
  b.box(mat.brickDark, 0, 0, minZ + .15, maxX - minX, .35, .3)
  b.box(mat.brickDark, minX + .15, 0, 0, .3, .35, maxZ - minZ)
  // Ceiling beams across the room.
  for (const bz of [-6, -2, 2, 6]) b.box(mat.woodDark, 0, H - .55, bz, maxX - minX, .55, .5, { collide: false })
  for (const bx of [-7, 0, 7]) b.box(mat.woodDark, bx, H - .35, 0, .4, .35, maxZ - minZ, { collide: false })
  // A closed doorway on the front wall: the way on to the next lab.
  b.box(mat.woodDark, 0, 0, maxZ - .1, 2.6, 3.4, .3)
  b.box(mat.metal, 0, 0, maxZ - .2, 2.0, 3.0, .2)
  const group = new THREE.Group()
  for (const mesh of b.meshes()) group.add(mesh)
  for (const pane of glass) group.add(pane)
  return { group, colliders: b.colliders, windows }
}

// The valley outside the windows: instanced grass columns, trees and distant hills.
export function buildOutside(mat) {
  const group = new THREE.Group()
  const columns = []
  const heightAt = (x, z) => {
    const h = Math.sin(x * .13) * 1.4 + Math.cos(z * .17 + x * .05) * 1.6 + (x - 12) * .09
    return Math.max(0, Math.round(h))
  }
  for (let x = 12; x < 56; x++) for (let z = -34; z < 34; z++) {
    const h = heightAt(x, z)
    columns.push([x, h, z])
    // Fill one block under a step so hillsides have no gaps.
    if (heightAt(x - 1, z) < h - 1 || heightAt(x, z - 1) < h - 1 || heightAt(x, z + 1) < h - 1) columns.push([x, h - 1, z])
  }
  const cube = new THREE.BoxGeometry(1, 1, 1)
  const grass = new THREE.InstancedMesh(cube, mat.grass, columns.length)
  const m = new THREE.Matrix4()
  columns.forEach(([x, h, z], i) => { m.makeTranslation(x + .5, h - 1.5, z + .5); grass.setMatrixAt(i, m) })
  grass.receiveShadow = true
  group.add(grass)
  // Trees: trunks and leaf blobs.
  const trunks = [], leafBlocks = []
  const rand = (s => () => (s = s * 16807 % 2147483647) / 2147483647)(42)
  for (let t = 0; t < 46; t++) {
    const x = 14 + Math.floor(rand() * 40), z = -32 + Math.floor(rand() * 64)
    const ground = heightAt(x, z) - 1, tall = 3 + Math.floor(rand() * 3)
    for (let k = 0; k < tall; k++) trunks.push([x, ground + k, z])
    for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) for (let dy = 0; dy < 3; dy++) {
      if (Math.abs(dx) + Math.abs(dz) + dy > 4 || rand() < .12) continue
      leafBlocks.push([x + dx, ground + tall - 1 + dy, z + dz])
    }
  }
  const trunkMesh = new THREE.InstancedMesh(cube, mat.woodDark, trunks.length)
  trunks.forEach(([x, y, z], i) => { m.makeTranslation(x + .5, y - .5, z + .5); trunkMesh.setMatrixAt(i, m) })
  const leafMesh = new THREE.InstancedMesh(cube, mat.leaves, leafBlocks.length)
  const color = new THREE.Color()
  leafBlocks.forEach(([x, y, z], i) => {
    m.makeTranslation(x + .5, y - .5, z + .5); leafMesh.setMatrixAt(i, m)
    leafMesh.setColorAt(i, color.setHSL(.27 + rand() * .06, .45, .55 + rand() * .2))
  })
  group.add(trunkMesh, leafMesh)
  // Distant blocky mountains, softened by fog.
  const far = new THREE.MeshStandardMaterial({ color: 0x7d8f9c, roughness: 1 })
  const snow = new THREE.MeshStandardMaterial({ color: 0xe8eef2, roughness: 1 })
  for (let k = 0; k < 9; k++) {
    const z = -60 + k * 15, h = 14 + (k * 37 % 13), w = 12 + (k * 11 % 7)
    const peak = new THREE.Mesh(new THREE.BoxGeometry(w, h, w * .9), far)
    peak.position.set(95 + (k % 3) * 8, h / 2 - 2, z)
    const cap = new THREE.Mesh(new THREE.BoxGeometry(w * .5, 3, w * .45), snow)
    cap.position.set(peak.position.x, h - 2 + 1.5, z)
    group.add(peak, cap)
  }
  return group
}

// Signs and screens drawn on canvases, used as both colour and glow.
export function signs() {
  const gitcraft = tex.panel(1024, 384, (ctx, w, h) => {
    ctx.fillStyle = '#181a22'; ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#ff8a1a'; ctx.lineWidth = 14; ctx.strokeRect(14, 14, w - 28, h - 28)
    tex.drawBranchMark(ctx, 190, h / 2, 190)
    ctx.fillStyle = '#ffffff'; ctx.font = '800 150px Manrope, system-ui, sans-serif'; ctx.textBaseline = 'middle'
    ctx.fillText('Git', 330, h / 2 - 30)
    ctx.fillStyle = '#ffaa33'; ctx.fillText('Craft', 330 + ctx.measureText('Git').width, h / 2 - 30)
    ctx.fillStyle = '#ffe2bf'; ctx.font = '600 54px Inter, system-ui, sans-serif'; ctx.fillText('Learn Git by Building', 336, h / 2 + 95)
  })
  const holo = tex.panel(512, 320, (ctx, w, h) => {
    ctx.fillStyle = 'rgba(0, 40, 70, .55)'; ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#00c8ff'; ctx.lineWidth = 8; ctx.strokeRect(8, 8, w - 16, h - 16)
    ctx.strokeStyle = '#7fe3ff'; ctx.lineWidth = 10; ctx.lineJoin = 'round'
    ctx.strokeRect(70, 100, 130, 95); ctx.beginPath(); ctx.moveTo(70, 100); ctx.lineTo(70, 80); ctx.lineTo(125, 80); ctx.lineTo(140, 100); ctx.stroke()
    ctx.beginPath(); ctx.moveTo(230, 148); ctx.lineTo(290, 148); ctx.moveTo(270, 128); ctx.lineTo(292, 148); ctx.lineTo(270, 168); ctx.stroke()
    tex.drawBranchMark(ctx, 390, 148, 110, '#00c8ff', '#002033')
    ctx.fillStyle = '#bdf3ff'; ctx.font = '600 34px Inter, system-ui, sans-serif'; ctx.textAlign = 'center'
    ctx.fillText('Folder', 135, 262); ctx.fillText('→', 262, 262); ctx.fillText('Repository', 390, 262)
  })
  const branchMark = tex.panel(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#2a1608'; ctx.fillRect(0, 0, w, h)
    tex.drawBranchMark(ctx, w / 2, h / 2, 150)
  })
  return { gitcraft, holo, branchMark }
}

// A screen texture that can be redrawn (identity station, monitor).
export function liveScreen(width, height, draw) {
  const canvas = document.createElement('canvas')
  canvas.width = width; canvas.height = height
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  const update = (...args) => { draw(canvas.getContext('2d'), width, height, ...args); texture.needsUpdate = true }
  update()
  return { texture, update }
}
