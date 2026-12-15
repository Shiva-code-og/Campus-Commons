// Procedural textures for Git Rush, drawn on canvases at load time: nothing downloaded, nothing licensed.
// Stone flagstones, wall bricks, lava, rusted iron, and the command signs on each passage.
import * as THREE from 'three'

// Small, fast value noise (tileable over `period` cells), summed over octaves.
function makeNoise(seed = 1) {
  let s = seed >>> 0
  const random = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296)
  const grid = new Float32Array(256 * 256).map(() => random())
  const at = (x, y, p) => grid[((y % p + p) % p) * 256 + ((x % p + p) % p)]
  const smooth = t => t * t * (3 - 2 * t)
  const value = (x, y, p) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = smooth(x - xi), yf = smooth(y - yi)
    const a = at(xi, yi, p), b = at(xi + 1, yi, p), c = at(xi, yi + 1, p), d = at(xi + 1, yi + 1, p)
    return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf
  }
  return { random, fbm(u, v, base = 8, octaves = 4) { let sum = 0, amp = .5, p = base; for (let o = 0; o < octaves; o++) { sum += amp * value(u * p, v * p, p); amp *= .5; p *= 2 } return sum } }
}

function canvas(size) { const c = document.createElement('canvas'); c.width = c.height = size; return c }
function texture(c, { repeat = [1, 1], color = true } = {}) {
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(...repeat)
  t.anisotropy = 4
  if (color) t.colorSpace = THREE.SRGBColorSpace
  return t
}
const mix = (a, b, t) => a + (b - a) * t
const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]

// Shade every pixel from a function returning [r, g, b, height]. Returns colour and bump canvases.
function paint(size, shade) {
  const color = canvas(size), bump = canvas(size)
  const ci = color.getContext('2d').createImageData(size, size), bi = bump.getContext('2d').createImageData(size, size)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const [r, g, b, h] = shade(x / size, y / size), i = (y * size + x) * 4
    ci.data[i] = r; ci.data[i + 1] = g; ci.data[i + 2] = b; ci.data[i + 3] = 255
    bi.data[i] = bi.data[i + 1] = bi.data[i + 2] = h * 255; bi.data[i + 3] = 255
  }
  color.getContext('2d').putImageData(ci, 0, 0); bump.getContext('2d').putImageData(bi, 0, 0)
  return { color, bump }
}

// Big worn flagstones in staggered rows, sandy brown, with cracks (the platform floor).
export function flagstones(size = 512) {
  const n = makeNoise(7), rows = 4, cols = 3
  const offsets = Array.from({ length: rows }, () => n.random() * .5), tint = Array.from({ length: rows * cols * 2 }, () => n.random())
  const [base, dark] = [hex('#a47a52'), hex('#5a3c26')]
  return paint(size, (u, v) => {
    const row = Math.floor(v * rows), fv = v * rows - row
    const cu = u * cols + offsets[row], col = Math.floor(cu), fu = cu - col
    const edge = Math.min(fu, 1 - fu, fv, 1 - fv) * 4
    const grout = Math.min(1, edge / .09 + n.fbm(u, v, 16, 2) * .4)
    const grain = n.fbm(u, v, 8, 5), crack = Math.abs(n.fbm(u + 3.1, v + 1.7, 4, 4) - .5) < .012 ? .55 : 1
    const t = tint[(row * cols + ((col % cols) + cols) % cols) % tint.length] * .25 + grain * .6
    const shade = grout * crack
    return [mix(dark[0], base[0], t) * shade + 10, mix(dark[1], base[1], t) * shade + 6, mix(dark[2], base[2], t) * shade, Math.max(0, grout * .8 + grain * .3 - (crack < 1 ? .3 : 0))]
  })
}

// Grey-brown stone blocks for the walls, arches and pillars.
export function bricks(size = 512) {
  const n = makeNoise(21), rows = 6, cols = 3
  const [base, dark] = [hex('#8d7a68'), hex('#3c3029')]
  return paint(size, (u, v) => {
    const row = Math.floor(v * rows), fv = v * rows - row
    const cu = u * cols + (row % 2) * .5, fu = cu - Math.floor(cu)
    const edge = Math.min(fu * 2.2, (1 - fu) * 2.2, fv, 1 - fv)
    const mortar = Math.min(1, edge / .1)
    const grain = n.fbm(u, v, 8, 5), chip = n.fbm(u + 9, v + 4, 16, 3)
    const t = grain * .75 + chip * .2
    const shade = .45 + .55 * mortar
    return [mix(dark[0], base[0], t) * shade, mix(dark[1], base[1], t) * shade, mix(dark[2], base[2], t) * shade, mortar * .7 + grain * .3]
  })
}

// Dark volcanic rock for the cliffs and pillars far away.
export function rock(size = 256) {
  const n = makeNoise(33)
  return paint(size, (u, v) => {
    const g = n.fbm(u, v, 4, 5), ridge = 1 - Math.abs(n.fbm(u + 5, v, 8, 3) * 2 - 1)
    const k = 30 + g * 70 + ridge * 25
    return [k * 1.15, k * .9, k * .78, g * .6 + ridge * .4]
  })
}

// Glowing lava: bright cracks between dark crust plates. Used as colour and emissive map.
export function lava(size = 512) {
  const n = makeNoise(5)
  const { color } = paint(size, (u, v) => {
    const warp = n.fbm(u, v, 4, 3) * .35
    const cells = n.fbm(u + warp, v - warp, 6, 4)
    const vein = Math.pow(1 - Math.min(1, Math.abs(cells - .5) * 7), 3)
    const heat = Math.min(1, vein * 1.4 + n.fbm(u, v, 3, 2) * .35)
    return [40 + 215 * heat, 12 + 150 * Math.pow(heat, 1.8), 6 + 60 * Math.pow(heat, 4), 0]
  })
  return color
}

// Rusted iron with rivets and bars: the passage doors.
export function ironDoor(size = 256) {
  const n = makeNoise(51)
  return paint(size, (u, v) => {
    const grain = n.fbm(u, v, 8, 4), rust = Math.max(0, n.fbm(u + 2, v + 7, 4, 4) - .45) * 2.4
    const bar = Math.abs(((u * 5) % 1) - .5) < .12 ? 1 : 0, band = Math.abs(((v * 4) % 1) - .5) < .07 ? 1 : 0
    const rivet = bar && band ? 1 : 0
    const k = 34 + grain * 40 + (bar || band) * 26 + rivet * 30
    return [k + rust * 70, k * .92 + rust * 28, k * .85, .3 + (bar || band) * .5 + rivet * .2 + grain * .1]
  })
}

// A soft radial glow (flames, sparks, embers).
export function glow(size = 64) {
  const c = canvas(size), g = c.getContext('2d')
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(.25, 'rgba(255,230,180,.85)'); grad.addColorStop(.6, 'rgba(255,140,40,.25)'); grad.addColorStop(1, 'rgba(255,90,0,0)')
  g.fillStyle = grad; g.fillRect(0, 0, size, size)
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace
  return t
}

// The plate above a passage: symbol and full command. Every passage uses the same style, so the look gives
// nothing away. Long commands wrap onto two lines and shrink to fit.
export function signTexture(icon, command, { width = 1024, height = 620, key = '' } = {}) {
  const c = document.createElement('canvas'); c.width = width; c.height = height
  const g = c.getContext('2d')
  const r = 34
  g.fillStyle = '#1b1410'
  g.beginPath(); g.roundRect(6, 6, width - 12, height - 12, r); g.fill()
  const plate = g.createLinearGradient(0, 0, 0, height)
  plate.addColorStop(0, '#3b2c20'); plate.addColorStop(1, '#241a13')
  g.fillStyle = plate
  g.beginPath(); g.roundRect(22, 22, width - 44, height - 44, r - 10); g.fill()
  g.strokeStyle = '#b88a4a'; g.lineWidth = 8
  g.beginPath(); g.roundRect(22, 22, width - 44, height - 44, r - 10); g.stroke()
  for (const [x, y] of [[48, 48], [width - 48, 48], [48, height - 48], [width - 48, height - 48]]) {
    g.fillStyle = '#d9a95e'; g.beginPath(); g.arc(x, y, 9, 0, Math.PI * 2); g.fill()
  }
  if (key) {
    g.fillStyle = '#d9a95e'; g.beginPath(); g.arc(width - 92, 92, 44, 0, Math.PI * 2); g.fill()
    g.fillStyle = '#2a1406'; g.font = '800 56px Inter, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(key, width - 92, 95)
  }
  g.textBaseline = 'middle'
  g.font = '170px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif'
  g.textAlign = 'center'
  g.fillText(icon, 150, height / 2 + 8)
  // Command text: try one line, then two, shrinking until it fits.
  const left = 268, room = width - left - 54
  const words = command.split(' ')
  let lines = [command], size = 100
  const fits = (text, px) => { g.font = `700 ${px}px "JetBrains Mono","Cascadia Mono",Consolas,monospace`; return g.measureText(text).width <= room }
  while (size > 30 && !fits(command, size)) size -= 2
  if (size < 84 && words.length > 1) {
    let best = null
    for (let i = 1; i < words.length; i++) {
      const pair = [words.slice(0, i).join(' '), words.slice(i).join(' ')]
      let px = 96
      while (px > 30 && !(fits(pair[0], px) && fits(pair[1], px))) px -= 2
      if (!best || px > best.px) best = { pair, px }
    }
    if (best.px > size) { lines = best.pair; size = best.px }
  }
  g.font = `700 ${size}px "JetBrains Mono","Cascadia Mono",Consolas,monospace`
  g.textAlign = 'left'
  const gap = size * 1.15, top = height / 2 - (lines.length - 1) * gap / 2
  lines.forEach((line, i) => {
    g.fillStyle = 'rgba(0,0,0,.55)'; g.fillText(line, left + 3, top + i * gap + 4)
    g.fillStyle = '#ffe9c4'; g.fillText(line, left, top + i * gap)
  })
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

// Sky dome gradient: zenith, horizon, and a warm glow near the horizon.
export function skyMaterial(top, bottom) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(top) }, bottom: { value: new THREE.Color(bottom) } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform vec3 top; uniform vec3 bottom; varying vec3 vDir;
      void main(){ float h = clamp(vDir.y * 1.6 + .15, 0., 1.); vec3 c = mix(bottom, top, pow(h, .7));
      c += vec3(1., .45, .15) * pow(1. - abs(vDir.y), 10.) * .35; gl_FragColor = vec4(c, 1.); }`,
  })
}

// Fine stone grain for the modelled blocks (the blocks themselves come from Blender, so no brick pattern here).
export function stoneGrain(size = 512) {
  const n = makeNoise(77)
  const [base, dark] = [hex('#b9a18a'), hex('#6e5a4a')]
  return paint(size, (u, v) => {
    const g = n.fbm(u, v, 8, 5), fine = n.fbm(u + 3, v + 5, 32, 2)
    const pit = fine > .72 ? .7 : 1, vein = Math.abs(n.fbm(u + 1.3, v + 7.1, 3, 4) - .5) < .01 ? .75 : 1
    const t = g * .8 + fine * .3
    const s = pit * vein
    return [mix(dark[0], base[0], t) * s, mix(dark[1], base[1], t) * s, mix(dark[2], base[2], t) * s, g * .6 + fine * .4 - (pit < 1 ? .3 : 0)]
  })
}
// A soft vertical beam for light shafts.
export function beam(width = 64, height = 256) {
  const c = document.createElement('canvas'); c.width = width; c.height = height
  const g = c.getContext('2d')
  const h = g.createLinearGradient(0, 0, width, 0)
  h.addColorStop(0, 'rgba(255,255,255,0)'); h.addColorStop(.5, 'rgba(255,255,255,1)'); h.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = h; g.fillRect(0, 0, width, height)
  g.globalCompositeOperation = 'destination-in'
  const v = g.createLinearGradient(0, 0, 0, height)
  v.addColorStop(0, 'rgba(0,0,0,.9)'); v.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = v; g.fillRect(0, 0, width, height)
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace
  return t
}
