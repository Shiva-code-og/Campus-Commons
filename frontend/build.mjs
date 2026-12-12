import { copyFile, mkdir } from 'node:fs/promises'

const files = [
  ...['index.html', 'client.js', 'collaboration-client.js', 'opportunities-client.js', 'growth-client.js', 'pilot-client.js', 'campuses-client.js', 'motion.js', 'styles.css'].map(file => [file, file]),
  ['node_modules/gsap/dist/gsap.min.js', 'vendor/gsap.js'],
  ['node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2', 'vendor/inter-latin.woff2'],
  ['node_modules/@fontsource-variable/inter/LICENSE', 'vendor/inter-license.txt'],
  ['node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2', 'vendor/manrope-latin.woff2'],
  ['node_modules/@fontsource-variable/manrope/LICENSE', 'vendor/manrope-license.txt'],
  ['node_modules/socket.io-client/dist/socket.io.esm.min.js', 'vendor/socket.io.js'],
  ['node_modules/three/build/three.module.js', 'vendor/three.module.js'],
  ['node_modules/three/build/three.core.js', 'vendor/three.core.js'],
]
await mkdir(new URL('./dist/vendor/', import.meta.url), { recursive: true })
await Promise.all(files.map(([source, destination]) =>
  copyFile(new URL(source, import.meta.url), new URL('dist/' + destination, import.meta.url))))
