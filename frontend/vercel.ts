const rawOrigin = process.env.RENDER_ORIGIN
if (!rawOrigin) throw new Error('Set RENDER_ORIGIN to the public Render HTTPS origin in Vercel.')
const render = new URL(rawOrigin)
if (render.protocol !== 'https:' || render.username || render.password || render.pathname !== '/' || render.search || render.hash) {
  throw new Error('RENDER_ORIGIN must be an HTTPS origin without a path.')
}
const socketOrigin = render.origin.replace(/^https:/, 'wss:')

export const config = {
  framework: null,
  buildCommand: 'npm run build',
  outputDirectory: 'dist',
  headers: [{
    source: '/',
    headers: [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Content-Security-Policy', value: `default-src 'self'; img-src 'self' data:; style-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; connect-src 'self' ${socketOrigin}` },
    ],
  }],
  rewrites: [
    { source: '/api/:path*', destination: render.origin + '/api/:path*' },
    { source: '/account/:path*', destination: render.origin + '/account/:path*' },
    { source: '/operations/queues', destination: render.origin + '/operations/queues' },
    { source: '/operations/queues/:path*', destination: render.origin + '/operations/queues/:path*' },
    { source: '/healthz', destination: render.origin + '/healthz' },
  ],
}
