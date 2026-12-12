const fileLimit = 5 * 1024 * 1024
const workspaceLimit = 20 * 1024 * 1024

export function workspaceStorage(env) {
  const { WORKSPACE_STORAGE_URL: url, WORKSPACE_STORAGE_KEY: key, WORKSPACE_STORAGE_BUCKET: bucket } = env
  if (!url || !key || !bucket) return null
  const endpoint = new URL(url)
  if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password || !/^[a-z0-9-]{1,63}$/.test(bucket)) {
    throw new Error('Configure an HTTPS workspace storage origin and a valid bucket name.')
  }
  function call(path, options = {}) {
    return fetch(new URL('/storage/v1/' + path, endpoint), {
      ...options, redirect: 'error', signal: AbortSignal.timeout(20_000),
      headers: { apikey: key, ...(!key.startsWith('sb_secret_') ? { Authorization: 'Bearer ' + key } : {}), ...options.headers },
    })
  }
  async function requirePrivateBucket() {
    const response = await call('bucket/' + bucket)
    if (!response.ok || (await response.json()).public !== false) throw new Error('Workspace storage requires a private bucket.')
  }
  return {
    async upload(path, bytes) {
      await requirePrivateBucket()
      const response = await call('object/' + bucket + '/' + path, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: bytes })
      if (!response.ok) throw new Error('Workspace upload failed.')
    },
    async download(path) {
      await requirePrivateBucket()
      return call('object/authenticated/' + bucket + '/' + path)
    },
    remove: path => call('object/' + bucket, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: [path] }) }),
  }
}

function supported(filename, bytes) {
  const start = bytes.subarray(0, 12)
  const extension = filename.split('.').at(-1).toLowerCase()
  const ascii = start.toString('latin1')
  if (extension === 'pdf') return ascii.startsWith('%PDF-')
  if (extension === 'png') return start.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))
  if (['jpg','jpeg'].includes(extension)) return start.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))
  if (extension === 'gif') return /^GIF8[79]a/.test(ascii)
  if (extension === 'webp') return /^RIFF....WEBP/s.test(ascii)
  if (extension === 'zip') return start.subarray(0, 4).equals(Buffer.from('504b0304', 'hex'))
  return false
}

export async function workspaceFiles({ request, db, user, team, id, storage, json, RequestError }) {
  const query = (sql, ...args) => db.prepare(sql).bind(...args)
  const reject = (status, message) => { throw new RequestError(status, message) }
  if (!await query(`SELECT 1 FROM teams t JOIN team_members m ON m.team=t.id
    WHERE t.id=? AND m.student=? AND t.private_workspace`, team,user).first()) reject(404, 'Workspace unavailable.')
  if (!id && request.method === 'GET') {
    const { results } = await query(`SELECT f.id,f.filename,f.size,f.created_at,p.name AS uploader
      FROM workspace_files f JOIN profiles p ON p.id=f.uploader
      WHERE f.team=? AND f.ready ORDER BY f.created_at DESC LIMIT 100`, team).all()
    return json({ files: results, uploadAvailable: Boolean(storage) })
  }
  if (id && request.method === 'GET') {
    const record = await query('SELECT filename FROM workspace_files WHERE id=? AND team=? AND ready', id,team).first()
    if (!record) reject(404, 'File unavailable.')
    if (!storage) reject(503, 'Workspace file storage is unavailable.')
    const object = await storage.download(team + '/' + id).catch(() => null)
    if (!object?.ok || !object.body) reject(502, 'Workspace file could not be read.')
    return new Response(object.body, { headers: {
      'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${record.filename}"`,
      'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store',
    } })
  }
  if (!id && request.method === 'POST') {
    if (!storage) reject(503, 'Workspace file storage is unavailable.')
    const filename = new URL(request.url).searchParams.get('name') || ''
    if (!/^[a-z0-9][a-z0-9 ._-]{0,115}\.[a-z0-9]{2,5}$/i.test(filename)) reject(400, 'Use a filename with letters, numbers, spaces, dots or hyphens.')
    if (!request.body) reject(400, 'Choose a file.')
    const chunks = []
    let size = 0
    const reader = request.body.getReader()
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > fileLimit) {
        await reader.cancel()
        reject(413, 'Workspace files must be 5 MB or smaller.')
      }
      chunks.push(value)
    }
    const file = Buffer.concat(chunks, size)
    if (!supported(filename, file)) reject(400, 'Upload a valid PDF, ZIP, or supported image.')
    const fileId = crypto.randomUUID()
    await db.transaction(async tx => {
      await tx.prepare('SELECT id FROM teams WHERE id=? FOR UPDATE').bind(team).first()
      if (!await tx.prepare('SELECT 1 FROM team_members WHERE team=? AND student=?').bind(team,user).first()) reject(404, 'Workspace unavailable.')
      const total = await tx.prepare('SELECT COALESCE(SUM(size),0)::int AS bytes FROM workspace_files WHERE team=?').bind(team).first()
      if (total.bytes + size > workspaceLimit) reject(409, 'This workspace has reached its 20 MB file limit.')
      await tx.prepare('INSERT INTO workspace_files(id,team,uploader,filename,size) VALUES (?,?,?,?,?)').bind(fileId,team,user,filename,size).run()
    })
    const path = team + '/' + fileId
    try {
      await storage.upload(path, file)
      await query('UPDATE workspace_files SET ready=true WHERE id=?', fileId).run()
    } catch {
      await storage.remove(path).catch(() => {})
      await query('DELETE FROM workspace_files WHERE id=? AND NOT ready', fileId).run()
      reject(502, 'Workspace file could not be saved.')
    }
    return json({ id: fileId }, 201)
  }
  reject(404, 'File action unavailable.')
}
