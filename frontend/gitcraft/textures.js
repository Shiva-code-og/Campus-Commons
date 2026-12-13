// Pixel-art PBR textures drawn at runtime: albedo, normal (from a height field) and roughness.
// Nothing is downloaded, and every texture is original. One texture tile = 1 metre in the world.
import * as THREE from 'three'

function random(seed) {
  let s = seed % 2147483647 || 1
  return () => (s = s * 16807 % 2147483647) / 2147483647
}

function hex(color) {
  const n = parseInt(color.slice(1), 16)
  return [n >> 16 & 255, n >> 8 & 255, n & 255]
}

// A pixel buffer that paints albedo, height (0..1) and roughness (0..1) together.
function surface(size) {
  const albedo = new Uint8ClampedArray(size * size * 4)
  const height = new Float32Array(size * size).fill(.5)
  const rough = new Float32Array(size * size).fill(.8)
  return {
    size, albedo, height, rough,
    set(x, y, rgb, h, r) {
      x = (x % size + size) % size; y = (y % size + size) % size
      const i = y * size + x
      albedo[i * 4] = rgb[0]; albedo[i * 4 + 1] = rgb[1]; albedo[i * 4 + 2] = rgb[2]; albedo[i * 4 + 3] = 255
      if (h != null) height[i] = h
      if (r != null) rough[i] = r
    },
  }
}

const shade = (rgb, f) => rgb.map(v => Math.max(0, Math.min(255, v * f)))

function canvasOf(size, paint) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  const image = ctx.createImageData(size, size)
  paint(image.data)
  ctx.putImageData(image, 0, 0)
  return canvas
}

function texture(canvas, { color = false, pixel = true } = {}) {
  const t = new THREE.CanvasTexture(canvas)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  if (color) t.colorSpace = THREE.SRGBColorSpace
  if (pixel) { t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestMipmapLinearFilter }
  t.anisotropy = 8
  return t
}

// Turns a painted surface into a material set: map, normalMap, roughnessMap.
function finish(s, strength = 2.2) {
  const { size } = s
  const map = texture(canvasOf(size, data => data.set(s.albedo)), { color: true })
  const normalMap = texture(canvasOf(size, data => {
    const h = (x, y) => s.height[((y + size) % size) * size + (x + size) % size]
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const dx = (h(x + 1, y) - h(x - 1, y)) * strength, dy = (h(x, y + 1) - h(x, y - 1)) * strength
      const len = Math.hypot(dx, dy, 1), i = (y * size + x) * 4
      data[i] = (-dx / len * .5 + .5) * 255; data[i + 1] = (dy / len * .5 + .5) * 255; data[i + 2] = (1 / len * .5 + .5) * 255; data[i + 3] = 255
    }
  }))
  const roughnessMap = texture(canvasOf(size, data => {
    for (let i = 0; i < size * size; i++) { const v = s.rough[i] * 255; data[i * 4] = v; data[i * 4 + 1] = v; data[i * 4 + 2] = v; data[i * 4 + 3] = 255 }
  }))
  return { map, normalMap, roughnessMap }
}

// Stone bricks: 4 rows of 2 bricks per metre, offset every other row, recessed mortar.
export function stoneBrick(seed = 7, base = '#6f6a66') {
  const s = surface(32), rand = random(seed), c = hex(base)
  for (let row = 0; row < 4; row++) {
    const offset = row % 2 ? 8 : 0
    for (let b = 0; b < 3; b++) {
      const tint = .82 + rand() * .3, warm = rand() * .08
      for (let y = row * 8; y < row * 8 + 8; y++) for (let x = b * 16 - offset; x < b * 16 - offset + 16; x++) {
        const edge = y === row * 8 || x === b * 16 - offset
        const n = .9 + rand() * .2
        const rgb = edge ? shade(c, .45) : shade([c[0] * (1 + warm), c[1], c[2] * (1 - warm)], tint * n)
        const bevel = !edge && (y === row * 8 + 1 || x === b * 16 - offset + 1) ? .08 : 0
        s.set(x, y, rgb, edge ? .05 : .6 + bevel + rand() * .12, edge ? .95 : .72 + rand() * .2)
      }
    }
  }
  return finish(s, 3)
}

// Polished floor tiles: one tile per metre, thin seams, low roughness with streaks.
export function floorTile(seed = 3) {
  const s = surface(32), rand = random(seed), c = hex('#7a7672')
  const tint = .9 + rand() * .15
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    const seam = x === 0 || y === 0
    const n = .94 + rand() * .1 + (((x * 7 + y * 3) % 11) === 0 ? -.06 : 0)
    s.set(x, y, seam ? shade(c, .45) : shade(c, tint * n), seam ? 0 : .55 + rand() * .04, seam ? .9 : .32 + rand() * .14)
  }
  return finish(s, 2.5)
}

// Wooden planks: 4 boards per metre with grain and dark gaps.
export function woodPlank(seed = 11, base = '#8a5a33') {
  const s = surface(32), rand = random(seed), c = hex(base)
  for (let board = 0; board < 4; board++) {
    const tint = .85 + rand() * .25, cut = Math.floor(rand() * 32)
    for (let y = board * 8; y < board * 8 + 8; y++) for (let x = 0; x < 32; x++) {
      const gap = y === board * 8 || x === cut
      const grain = Math.sin((x + board * 13) * .55 + Math.sin(y * 1.7) * 1.2) * .06
      s.set(x, y, gap ? shade(c, .4) : shade(c, tint + grain + rand() * .06), gap ? .1 : .55 + grain, .7 + rand() * .15)
    }
  }
  return finish(s, 2)
}

// Dark industrial metal panel with rivets and brushed noise.
export function metalPanel(seed = 5, base = '#2c333c') {
  const s = surface(32), rand = random(seed), c = hex(base)
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    const seam = x === 0 || y === 0 || x === 16
    const rivet = (x === 3 || x === 13 || x === 19 || x === 29) && (y === 3 || y === 29)
    const n = .92 + rand() * .12 + Math.sin(y * 2.1) * .02
    s.set(x, y, rivet ? shade(c, 1.8) : seam ? shade(c, .55) : shade(c, n), rivet ? .9 : seam ? .2 : .5, rivet ? .3 : .38 + rand() * .12)
  }
  return finish(s, 2)
}

// Grass, dirt and leaves for the landscape outside the windows.
export function grassTop(seed = 13) {
  const s = surface(16), rand = random(seed), c = hex('#5f9a3a')
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) s.set(x, y, shade(c, .78 + rand() * .38), .4 + rand() * .3, .9)
  return finish(s, 1.5)
}
export function grassSide(seed = 17) {
  const s = surface(16), rand = random(seed), g = hex('#5f9a3a'), d = hex('#7a5536')
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const grass = y < 3 + (rand() * 3 | 0)
    s.set(x, y, shade(grass ? g : d, .78 + rand() * .35), .4 + rand() * .3, .95)
  }
  return finish(s, 1.5)
}
export function leaves(seed = 19) {
  const s = surface(16), rand = random(seed), c = hex('#4f8f34')
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) s.set(x, y, shade(c, .6 + rand() * .6), rand(), .85)
  return finish(s, 2)
}

// Text and icon panels for signs and screens. Returns a texture usable as map and emissiveMap.
export function panel(width, height, draw) {
  const canvas = document.createElement('canvas')
  canvas.width = width; canvas.height = height
  draw(canvas.getContext('2d'), width, height)
  const t = new THREE.CanvasTexture(canvas)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

// A branch icon inside a rotated square: an original mark in the spirit of version control logos.
export function drawBranchMark(ctx, cx, cy, size, color = '#ff8a1a', ink = '#1a1208') {
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate(Math.PI / 4)
  ctx.fillStyle = color
  const r = size * .18
  ctx.beginPath()
  ctx.roundRect(-size / 2, -size / 2, size, size, r)
  ctx.fill()
  ctx.rotate(-Math.PI / 4)
  ctx.strokeStyle = ink; ctx.fillStyle = ink; ctx.lineWidth = size * .09; ctx.lineCap = 'round'
  const u = size * .2
  ctx.beginPath(); ctx.moveTo(-u * .6, -u * 1.4); ctx.lineTo(-u * .6, u * 1.4); ctx.stroke()
  ctx.beginPath(); ctx.moveTo(-u * .6, -u * .2); ctx.quadraticCurveTo(u * .9, -u * .2, u * .9, u * .9); ctx.stroke()
  for (const [x, y] of [[-u * .6, -u * 1.4], [-u * .6, u * 1.4], [u * .9, u * .9]]) { ctx.beginPath(); ctx.arc(x, y, size * .085, 0, Math.PI * 2); ctx.fill() }
  ctx.restore()
}

// A small pixel face for the player's head (16x16, nearest filtered).
export function faceTexture() {
  const skin = '#c98e62', dark = '#3b2416', white = '#f4efe8', iris = '#2f5d8a', mouth = '#8a4b35'
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 16
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = skin; ctx.fillRect(0, 0, 16, 16)
  ctx.fillStyle = '#5a3420'; ctx.fillRect(0, 0, 16, 4); ctx.fillRect(0, 4, 2, 3); ctx.fillRect(14, 4, 2, 3)
  ctx.fillStyle = dark; ctx.fillRect(3, 6, 3, 1); ctx.fillRect(10, 6, 3, 1)
  ctx.fillStyle = white; ctx.fillRect(3, 8, 3, 2); ctx.fillRect(10, 8, 3, 2)
  ctx.fillStyle = iris; ctx.fillRect(4, 8, 2, 2); ctx.fillRect(10, 8, 2, 2)
  ctx.fillStyle = '#b77d55'; ctx.fillRect(7, 10, 2, 2)
  ctx.fillStyle = mouth; ctx.fillRect(6, 13, 4, 1)
  const t = new THREE.CanvasTexture(canvas)
  t.colorSpace = THREE.SRGBColorSpace
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter
  return t
}

// Noisy pixel texture for cloth and hair, tinted by the material colour.
export function noiseTexture(seed = 23, contrast = .25) {
  const rand = random(seed)
  const canvas = canvasOf(16, data => {
    for (let i = 0; i < 256; i++) { const v = 255 * (1 - contrast + rand() * contrast); data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = v; data[i * 4 + 3] = 255 }
  })
  return texture(canvas, { color: true })
}

// ----- Texture pack (assets/textures/atlas.png + atlas-height.png + atlas.json) -------------------------------------
// Each 16-px tile becomes its own repeating texture (scaled up with hard pixels, so mipmaps stay clean), with a
// normal map built from the height atlas. Returns null if the pack is missing, so callers keep their fallbacks.
function loadImage(url) {
  return new Promise((resolve, reject) => { const image = new Image(); image.onload = () => resolve(image); image.onerror = reject; image.src = url })
}
export async function loadPack(base = '/gitcraft/assets/textures/') {
  try {
    const [meta, atlas, height] = await Promise.all([
      fetch(base + 'atlas.json').then(r => { if (!r.ok) throw new Error('no pack'); return r.json() }),
      loadImage(base + 'atlas.png'), loadImage(base + 'atlas-height.png').catch(() => null),
    ])
    const size = meta.tileSize, scale = 4, out = size * scale
    const tile = (image, index) => {
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = out
      const ctx = canvas.getContext('2d'); ctx.imageSmoothingEnabled = false
      ctx.drawImage(image, (index % meta.columns) * size, Math.floor(index / meta.columns) * size, size, size, 0, 0, out, out)
      return canvas
    }
    const normalFrom = heightCanvas => {
      const ctx = heightCanvas.getContext('2d'), data = ctx.getImageData(0, 0, out, out).data
      const h = (x, y) => data[(((y + out) % out) * out + (x + out) % out) * 4] / 255
      return canvasOf(out, pixels => {
        for (let y = 0; y < out; y++) for (let x = 0; x < out; x++) {
          const dx = (h(x + scale, y) - h(x - scale, y)) * 2.2, dy = (h(x, y + scale) - h(x, y - scale)) * 2.2
          const len = Math.hypot(dx, dy, 1), i = (y * out + x) * 4
          pixels[i] = (-dx / len * .5 + .5) * 255; pixels[i + 1] = (dy / len * .5 + .5) * 255; pixels[i + 2] = (1 / len * .5 + .5) * 255; pixels[i + 3] = 255
        }
      })
    }
    const cache = new Map()
    return {
      names: Object.keys(meta.tiles),
      has: name => name in meta.tiles,
      // { map, normalMap } for a tile, or null if the pack has no such tile.
      get(name) {
        if (!(name in meta.tiles)) return null
        if (cache.has(name)) return cache.get(name)
        const index = meta.tiles[name]
        const map = texture(tile(atlas, index), { color: true })
        const result = { map, transparent: tileHasAlpha(atlas, index, meta) }
        if (height) result.normalMap = texture(normalFrom(tile(height, index)))
        cache.set(name, result)
        return result
      },
    }
  } catch { return null }
}
function tileHasAlpha(image, index, meta) {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = meta.tileSize
  const ctx = canvas.getContext('2d')
  ctx.drawImage(image, (index % meta.columns) * meta.tileSize, Math.floor(index / meta.columns) * meta.tileSize, meta.tileSize, meta.tileSize, 0, 0, meta.tileSize, meta.tileSize)
  const data = ctx.getImageData(0, 0, meta.tileSize, meta.tileSize).data
  for (let i = 3; i < data.length; i += 4) if (data[i] < 250) return true
  return false
}
