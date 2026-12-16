import { copyFile, mkdir } from 'node:fs/promises'

const files = [
  ...['index.html', 'client.js', 'collaboration-client.js', 'opportunities-client.js', 'growth-client.js', 'pilot-client.js', 'git-lab-client.js', 'learn-client.js', 'git-view.js', 'git-words.js', 'icons.js', 'rush-client.js', 'rush/levels.js', 'landing.js', 'landing/rush-build.webp', 'landing/rush-wall.webp', 'landing/og.jpg', 'campuses-client.js', 'motion.js', 'resume.js', 'styles.css', 'favicon.svg', 'manifest.webmanifest', 'privacy.html', ...['icon-192.png', 'icon-512.png', 'maskable-512.png', 'apple-touch-icon.png'].map(icon => 'icons/' + icon)].map(file => [file, file]),
  ['node_modules/gsap/dist/gsap.min.js', 'vendor/gsap.js'],
  ['node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2', 'vendor/inter-latin.woff2'],
  ['node_modules/@fontsource-variable/inter/LICENSE', 'vendor/inter-license.txt'],
  ['node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2', 'vendor/manrope-latin.woff2'],
  ['node_modules/@fontsource-variable/manrope/LICENSE', 'vendor/manrope-license.txt'],
  ['node_modules/socket.io-client/dist/socket.io.esm.min.js', 'vendor/socket.io.js'],
  ['node_modules/pdfjs-dist/legacy/build/pdf.min.mjs', 'vendor/pdf.js'],
  ['node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs', 'vendor/pdf.worker.js'],
  ['node_modules/pdfjs-dist/LICENSE', 'vendor/pdfjs-license.txt'],
  ['node_modules/three/LICENSE', 'vendor/three-license.txt'],
  ...['runner.glb', 'props.glb'].map(name => ['rush/assets/' + name, 'rush/assets/' + name]),
]
await mkdir(new URL('./dist/vendor/', import.meta.url), { recursive: true })
await mkdir(new URL('./dist/icons/', import.meta.url), { recursive: true })
await mkdir(new URL('./dist/rush/assets/', import.meta.url), { recursive: true })
await mkdir(new URL('./dist/landing/', import.meta.url), { recursive: true })
// Git Rush is the only bundled module: three.js add-ons import 'three' by name, which needs a bundler.
// It is loaded on the Git Rush page only. Its output is part of the service worker hash below.
const { build } = await import('esbuild')
const { fileURLToPath } = await import('node:url')
await build({ entryPoints: [fileURLToPath(new URL('rush/main.js', import.meta.url))], bundle: true, format: 'esm', minify: true,
  target: 'es2022', outfile: fileURLToPath(new URL('dist/rush/rush.js', import.meta.url)), legalComments: 'none', logLevel: 'warning', external: ['/vendor/*'] })
await Promise.all(files.map(([source, destination]) =>
  copyFile(new URL(source, import.meta.url), new URL('dist/' + destination, import.meta.url))))
const hashed = [...files, [null, 'rush/rush.js']]

// Stamp the service worker with a hash of the built files, so every deploy replaces the cached app shell.
const { createHash } = await import('node:crypto')
const { readFile, writeFile } = await import('node:fs/promises')
const hash = createHash('sha256')
for (const [, destination] of hashed) hash.update(await readFile(new URL('dist/' + destination, import.meta.url)))
const worker = await readFile(new URL('sw.js', import.meta.url), 'utf8')
await writeFile(new URL('dist/sw.js', import.meta.url), worker.replace('__BUILD__', hash.digest('hex').slice(0, 12)))
