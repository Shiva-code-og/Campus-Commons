import { pilotApi } from './pilot.mjs'
import { collaborationApi, indexProfile } from './collaboration.js'
import { opportunityAdmin, opportunityApi } from './opportunities.js'
import { growthApi } from './growth.js'
import { campusApi } from './campuses.js'
import { workspaceFiles } from './workspace-files.mjs'
import { exportAccount, deleteAccount } from './account-lifecycle.mjs'
import { gitLabApi } from './git-lab.mjs'
import { gitRushApi } from './git-rush.mjs'

export const categories = ['General', 'Casual', 'Achievements', 'Projects', 'Ideas', 'Looking for team', 'Resources', 'Opportunities']
const fields = {
  name: 100, college: 120, branch: 100, year: 30, bio: 750, skills: 300,
  technologies: 300, domains: 300, interests: 300, experience: 750,
  github: 500, linkedin: 500, portfolio: 500, availability: 100, achievements: 750, photo: 500,
  matching: 3, cover: 500,
}

const moderator = (user, env) => Boolean(user) && [env.COMMUNITY_ADMIN_IDS, env.PLATFORM_ADMIN_IDS]
  .some(list => String(list || '').split(',').some(id => id.trim() === user))

// Free-plan budget: Supabase's free database holds 500 MB and images live in it.
const dailyImageLimit = 25
const storageCeiling = 420 * 1024 * 1024
let storageCheck = { at: 0, full: false }
async function databaseNearlyFull(query) {
  if (Date.now() - storageCheck.at < 10 * 60 * 1000) return storageCheck.full
  const { bytes } = await query('SELECT pg_database_size(current_database())::bigint AS bytes').first()
  storageCheck = { at: Date.now(), full: Number(bytes) > storageCeiling }
  return storageCheck.full
}

// Profiles are never deleted, so a confirmed profile can skip its existence check on later requests.
const knownProfiles = new Set()

class RequestError extends Error {
  constructor(status, message) { super(message); this.status = status }
}
const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
function value(input, key, max, required = false) {
  const text = typeof input?.[key] === 'string' ? input[key].trim() : ''
  if (text.length > max || (required && !text)) throw new RequestError(400, `Check the ${key} field (maximum ${max} characters).`)
  return text
}
function link(text) {
  if (!text) return ''
  try { if (new URL(text).protocol === 'https:') return text } catch {}
  throw new RequestError(400, 'Use an https:// link.')
}
function profile(row) {
  if (!row) return null
  const { details, ...summary } = row
  return { ...summary, ...JSON.parse(details) }
}
async function body(request, max) {
  if (!request.body) throw new RequestError(400, 'Enter the required information.')
  const reader = request.body.getReader()
  const decoder = new TextDecoder()
  let size = 0, raw = ''
  while (true) {
    const { value: chunk, done } = await reader.read()
    if (done) break
    size += chunk.length
    if (size > max) {
      await reader.cancel()
      throw new RequestError(413, 'This submission is too large.')
    }
    raw += decoder.decode(chunk, { stream: true })
  }
  try { return JSON.parse(raw + decoder.decode()) } catch { throw new RequestError(400, 'Invalid submission.') }
}

export async function api(request, db, env = {}, context) {
  try {
    const url = new URL(request.url)
    const path = url.pathname.slice(5).split('/')
    const [resource, id, action] = path
    const method = request.method
    const user = request.headers.get('x-campus-account-id')
    const query = (sql, ...args) => db.prepare(sql).bind(...args)
    const rows = async (sql, ...args) => (await query(sql, ...args).all()).results
    if (resource === 'session' && method === 'GET') {
      const own = user ? await query('SELECT * FROM profiles WHERE id = ?', user).first() : null
      const platformOperator = Boolean(user) && String(env.PLATFORM_ADMIN_IDS || '').split(',').some(id => id.trim() === user)
      return json({ signedIn: Boolean(user), profile: profile(own), categories, platformOperator, moderator: moderator(user, env), signupOpen: env.signupOpen !== false, realtime: env.LOCAL_REALTIME === true,
        socketOrigin: env.SOCKET_ORIGIN || '' })
    }
    if (!user) throw new RequestError(401, 'Sign in to continue.')
    if (method !== 'GET' && request.headers.get('origin') !== url.origin) throw new RequestError(403, 'Reload the page and try again.')
    if (resource === 'ai-settings' && !id) {
      const settings = env.AI_SETTINGS
      if (!settings) throw new RequestError(503, 'AI settings are unavailable.')
      if (method === 'GET') return json(settings.status())
      if (method === 'PUT') {
        const { status, ...result } = await settings.connect(value(await body(request, 1800), 'key', 200, true))
        return json(result, status)
      }
      if (method === 'DELETE') {
        settings.clear()
        env.AI_DRAFTS?.clear()
        return json(settings.status())
      }
    }
    if (resource === 'profile' && method === 'PUT') {
      const input = await body(request, 16000)
      // "Skip for now" creates a profile from whatever was filled in. It never replaces an existing profile.
      const skip = input?.skip === true
      const data = Object.fromEntries(Object.entries(fields).map(([key, max]) => [key, value(input, key, max, !skip && ['name', 'college', 'branch', 'year'].includes(key))]))
      if (skip) data.name ||= 'New student'
      const { name, college, branch, year, ...details } = data
      for (const key of ['github', 'linkedin', 'portfolio']) details[key] = link(details[key])
      if (details.photo) await checkImage(query, details.photo, user)
      if (input?.cover === undefined) {
        const previous = await query("SELECT details::jsonb ->> 'cover' AS cover FROM profiles WHERE id=?", user).first()
        details.cover = data.cover = previous?.cover || ''
      }
      if (details.cover) await checkImage(query, details.cover, user)
      await query(`INSERT INTO profiles VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO ${skip ? 'NOTHING' : 'UPDATE SET name=excluded.name, college=excluded.college, branch=excluded.branch, year=excluded.year, details=excluded.details'}`,
        user, name, college, branch, year, JSON.stringify(details)).run()
      await env.profiles?.invalidate(user)
      if (details.matching === 'yes' && env.MATCHING_SERVICE_URL && env.MATCHING_SERVICE_TOKEN) {
        const job = (env.enqueueProfileIndex
          ? env.enqueueProfileIndex(user, details).catch(() => indexProfile(env, details))
          : indexProfile(env, details)).catch(() => console.warn('Matching index refresh failed.'))
        context?.waitUntil(job)
      }
      return json({ profile: { id: user, ...data } })
    }
    if (resource === 'images') {
      if (method === 'POST') {
        const input = await body(request, 360000)
        const content = typeof input?.content === 'string' ? input.content : ''
        const formats = { '/9j/': 'image/jpeg', iVBORw0KGgo: 'image/png', R0lGOD: 'image/gif', UklGR: 'image/webp' }
        const prefix = Object.keys(formats).find(key => content.startsWith(key))
        if (!prefix || content.length > 350000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(content) || content.length % 4) {
          throw new RequestError(400, 'Choose a JPEG, PNG, GIF or WebP image under 256 KB.')
        }
        const recent = await query("SELECT COUNT(*)::int AS total FROM images WHERE owner=? AND created_at > now() - interval '1 day'", user).first()
        if (recent.total >= dailyImageLimit) throw new RequestError(429, `You can upload ${dailyImageLimit} images a day. Try again tomorrow.`)
        if (await databaseNearlyFull(query)) throw new RequestError(507, 'Image uploads are paused while storage is cleaned up. Try again later.')
        const image = crypto.randomUUID()
        const purpose = ['opportunity','campus_post','message'].includes(input?.purpose) ? input.purpose : 'community'
        await query('INSERT INTO images (id,owner,type,content,purpose) VALUES (?, ?, ?, ?, ?)', image, user, formats[prefix], content,purpose).run()
        return json({ path: `/api/images/${image}` }, 201)
      }
      if (method === 'GET' && id) {
        const image = await query('SELECT type,content,owner,purpose FROM images WHERE id=?', id).first()
        if (image?.purpose==='opportunity' && image.owner!==user && !opportunityAdmin(user,env)) throw new RequestError(404,'Image unavailable.')
        if (image?.purpose === 'message' && image.owner !== user) {
          const shared = await query(`SELECT 1 FROM messages WHERE attachment=? AND deleted_at IS NULL AND can_read_thread(thread,?) LIMIT 1`,
            `/api/images/${id}`, user).first()
          if (!shared) throw new RequestError(404, 'Image unavailable.')
        }
        if (image?.purpose==='campus_post') {
          const file = `/api/images/${id}`
          const visible = await query(`SELECT 1 FROM posts p WHERE p.attachment=? AND p.institution IS NOT NULL AND p.deleted_at IS NULL
            AND can_read_post_campus(p.institution,?) LIMIT 1`,file,user).first()
          if (!visible) throw new RequestError(404,'Image unavailable.')
        }
        if (image) return new Response(Uint8Array.from(atob(image.content), char => char.charCodeAt(0)), {
          headers: { 'Content-Type': image.type, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
        })
      }
      throw new RequestError(404, 'Image unavailable.')
    }
    if (!knownProfiles.has(user)) {
      if (!await query('SELECT id FROM profiles WHERE id=?', user).first()) throw new RequestError(403, 'Complete your profile first.')
      if (knownProfiles.size >= 20000) knownProfiles.clear()
      knownProfiles.add(user)
    }
    if (resource === 'account' && id === 'export' && method === 'GET') {
      return new Response(JSON.stringify(await exportAccount(db, user), null, 2), { headers: {
        'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
        'Content-Disposition': `attachment; filename="campus-commons-data-${new Date().toISOString().slice(0, 10)}.json"` } })
    }
    if (resource === 'account' && id === 'delete' && method === 'POST') {
      if ((await body(request, 500))?.confirm !== 'DELETE') throw new RequestError(400, 'Type DELETE to confirm.')
      try { await deleteAccount(db, user) } catch (error) { if (error.status) throw new RequestError(error.status, error.message); throw error }
      return Response.json({ ok: true }, { headers: { 'Cache-Control': 'no-store',
        'Set-Cookie': '__Host-campus_session=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax' } })
    }
    if (resource === 'moderation') {
      if (!moderator(user, env)) throw new RequestError(403, 'Moderator access required.')
      const authors = `(SELECT pr.id, pr.name, ac.suspended_at IS NOT NULL AS suspended FROM profiles pr JOIN accounts ac ON ac.id=pr.id)`
      if (method === 'GET' && !id) {
        const reports = await rows(`SELECT 'post' AS kind, p.id::text AS id, p.body, p.attachment, p.author, a.name AS author_name,
            a.suspended AS author_suspended, COUNT(*)::int AS reports, array_agg(r.reason ORDER BY r.created_at) AS reasons, max(r.created_at) AS last_report
          FROM post_reports r JOIN posts p ON p.id=r.post JOIN ${authors} a ON a.id=p.author
          WHERE r.reviewed_at IS NULL AND p.deleted_at IS NULL GROUP BY p.id, a.name, a.suspended
          UNION ALL
          SELECT 'message', m.id::text, m.body, m.attachment, m.sender, a.name, a.suspended, COUNT(*)::int, array_agg(r.reason ORDER BY r.created_at), max(r.created_at)
          FROM message_reports r JOIN messages m ON m.id=r.message JOIN ${authors} a ON a.id=m.sender
          WHERE r.reviewed_at IS NULL AND m.deleted_at IS NULL GROUP BY m.id, a.name, a.suspended
          ORDER BY reports DESC, last_report DESC LIMIT 100`)
        const suspended = await rows(`SELECT ac.id, p.name, ac.suspended_at, ac.suspension_reason FROM accounts ac JOIN profiles p ON p.id=ac.id
          WHERE ac.suspended_at IS NOT NULL ORDER BY ac.suspended_at DESC LIMIT 100`)
        return json({ reports, suspended })
      }
      if (method === 'POST' && id === 'users' && action) {
        const input = await body(request, 2000)
        if (input?.action !== 'unsuspend') throw new RequestError(400, 'Choose a moderation action.')
        await query('UPDATE accounts SET suspended_at=NULL, suspension_reason=NULL WHERE id=?', action).run()
        return json({ ok: true })
      }
      if (method === 'POST' && ['post', 'message'].includes(id) && action) {
        const input = await body(request, 2000)
        const decision = input?.action
        if (!['dismiss', 'remove', 'suspend'].includes(decision)) throw new RequestError(400, 'Choose a moderation action.')
        const messageId = Number(action)
        if (id === 'message' && !Number.isSafeInteger(messageId)) throw new RequestError(404, 'Reported content unavailable.')
        const target = id === 'post'
          ? await query('SELECT author FROM posts WHERE id=?', action).first()
          : await query('SELECT sender AS author FROM messages WHERE id=?', messageId).first()
        if (!target) throw new RequestError(404, 'Reported content unavailable.')
        if (decision === 'suspend' && target.author === user) throw new RequestError(400, 'You cannot suspend your own account.')
        if (decision !== 'dismiss') {
          if (id === 'post') await query('UPDATE posts SET deleted_at=now() WHERE id=? AND deleted_at IS NULL', action).run()
          else await query("UPDATE messages SET deleted_at=now(), body='', attachment=NULL, attachment_kind=NULL WHERE id=?", messageId).run()
        }
        if (decision === 'suspend') {
          await query('UPDATE accounts SET suspended_at=now(), suspension_reason=? WHERE id=?', value(input, 'reason', 300) || 'Community guidelines', target.author).run()
          await query('DELETE FROM account_sessions WHERE account=?', target.author).run()
        }
        if (id === 'post') await query('UPDATE post_reports SET reviewed_at=now() WHERE post=? AND reviewed_at IS NULL', action).run()
        else await query('UPDATE message_reports SET reviewed_at=now() WHERE message=? AND reviewed_at IS NULL', messageId).run()
        return json({ ok: true })
      }
      throw new RequestError(404, 'Moderation action unavailable.')
    }
    if (resource === 'push') {
      if (!env.PUSH) throw new RequestError(503, 'Notifications are unavailable.')
      if (method === 'GET' && id === 'key') return json({ publicKey: await env.PUSH.publicKey() })
      if (id === 'subscription' && ['POST', 'DELETE'].includes(method)) {
        const input = await body(request, 4000)
        try {
          if (method === 'POST') await env.PUSH.subscribe(user, input)
          else await env.PUSH.unsubscribe(user, input?.endpoint)
        } catch (error) { if (error.status) throw new RequestError(error.status, error.message); throw error }
        return json({ ok: true })
      }
      throw new RequestError(404, 'Notification action unavailable.')
    }
    // One cheap request for the sidebar badges, instead of loading the full notification and conversation lists.
    if (resource === 'badges' && method === 'GET') {
      return json(await query(`SELECT
        (SELECT COUNT(*) FROM notifications WHERE student=? AND seen=0)::int AS notifications,
        (SELECT COUNT(*) FROM messages m LEFT JOIN message_reads r ON r.thread=m.thread AND r.student=?
          WHERE m.sender<>? AND m.id>COALESCE(r.last_seen,0) AND (
            EXISTS(SELECT 1 FROM team_members tm WHERE tm.student=? AND m.thread='team:' || tm.team)
            OR EXISTS(SELECT 1 FROM connections c WHERE c.status='accepted' AND (c.first=? OR c.second=?) AND m.thread='direct:' || c.first || ':' || c.second)
            OR EXISTS(SELECT 1 FROM workspace_channel_readers w WHERE w.student=? AND m.thread='channel:' || w.channel)))::int AS messages`,
        user, user, user, user, user, user, user).first())
    }
    if (resource === 'workspace-files' && id) {
      return await workspaceFiles({ request,db,user,team:id,id:action,storage:env.WORKSPACE_STORAGE,json,RequestError })
    }
    if (resource === 'opportunities') {
      return await opportunityApi({ db, request, path, user, json, value, body, RequestError, env })
    }
    if (resource === 'pilot') return await pilotApi({db,request,path,user,json,value,body,link,RequestError,env})
    if (resource === 'growth') return await growthApi({db,request,path,user,json,value,body,link,RequestError,env})
    if (resource === 'git-lab') return await gitLabApi({ db, request, path, user, json, body, RequestError, env })
    if (resource === 'git-rush') return await gitRushApi({ db, request, path, user, json, body, RequestError })
    if (resource === 'campuses') return await campusApi({db,request,path,user,json,value,body,RequestError,env})
    if (['hackathons', 'teams', 'invitations', 'messages', 'matching', 'notifications'].includes(resource)) {
      return await collaborationApi({ request, path, user, query, rows, json, value, link, body, RequestError, env })
    }

    if (resource === 'people' && method === 'GET') {
      if (id) {
        const load = async () => profile(await query('SELECT * FROM profiles WHERE id=?', id).first())
        const student = !action && env.profiles ? await env.profiles.read(id, load) : await load()
        if (!student) throw new RequestError(404, 'Student profile unavailable.')
        if (action === 'activity') {
          const currentYear = new Date().getUTCFullYear()
          const year = url.searchParams.get('year') || String(currentYear)
          if (!/^\d{4}$/.test(year) || Number(year) < 2000 || Number(year) > currentYear) {
            throw new RequestError(400, 'Choose a valid activity year.')
          }
          const start = `${year}-01-01`
          const end = `${Number(year) + 1}-01-01`
          const days = await rows(`SELECT day, SUM(is_post)::int AS posts, SUM(1-is_post)::int AS comments FROM (
            SELECT left(p.created,10) AS day, 1 AS is_post FROM posts p
            WHERE p.author=? AND p.created>=? AND p.created<? AND p.deleted_at IS NULL AND p.institution IS NULL
            UNION ALL
            SELECT left(c.created,10) AS day, 0 AS is_post FROM comments c JOIN posts p ON p.id=c.post
            WHERE c.author=? AND c.created>=? AND c.created<? AND p.deleted_at IS NULL AND p.institution IS NULL
          ) activity GROUP BY day ORDER BY day`, id, start, end, id, start, end)
          return json({ days })
        }
        if (action) throw new RequestError(404, 'This page is unavailable.')
        return json({ student })
      }
      // Deleted and suspended accounts never appear in discovery, nor do students who have not added a college yet.
      const where = ['id <> ?', "college <> ''", 'NOT EXISTS (SELECT 1 FROM accounts a WHERE a.id=profiles.id AND (a.deleted_at IS NOT NULL OR a.suspended_at IS NOT NULL))']
      const args = [user]
      const escape = text => `%${text.replace(/[!%_]/g, '!$&')}%`
      const filters = [
        ['q', "(name || ' ' || college || ' ' || branch || ' ' || details) ILIKE ? ESCAPE '!'"],
        ['branch', "branch ILIKE ? ESCAPE '!'"],
        ['year', 'year = ?'],
        ['skill', "(details::jsonb ->> 'skills') ILIKE ? ESCAPE '!'"],
        ['interest', "(details::jsonb ->> 'interests') ILIKE ? ESCAPE '!'"],
        ['experience', "(details::jsonb ->> 'experience') ILIKE ? ESCAPE '!'"],
        ['availability', "(details::jsonb ->> 'availability') ILIKE ? ESCAPE '!'"],
      ]
      for (const [key, clause] of filters) {
        const term = (url.searchParams.get(key) || '').trim().slice(0, 120)
        if (term) { where.push(clause); args.push(key === 'year' ? term : escape(term)) }
      }
      const offset = Math.max(0, Number.parseInt(url.searchParams.get('offset'), 10) || 0)
      const students = await rows(`SELECT * FROM profiles WHERE ${where.join(' AND ')} ORDER BY name, id LIMIT 25 OFFSET ?`, ...args, offset)
      return json({ people: students.slice(0, 24).map(profile), more: students.length > 24 })
    }

    if (resource === 'connections') {
      if (method === 'GET') return json({ connections: await rows(`SELECT p.id, p.name, p.college, c.sender, c.status
        FROM connections c JOIN profiles p ON p.id=CASE c.first WHEN ? THEN c.second ELSE c.first END
        WHERE c.first=? OR c.second=? ORDER BY p.name`, user, user, user) })
      if (method === 'POST' && id && id !== user) {
        if (!await query('SELECT id FROM profiles WHERE id=?', id).first()) throw new RequestError(404, 'Student profile unavailable.')
        const [first, second] = [id, user].sort()
        const input = await body(request, 512)
        if (input?.decision === 'request') {
          // After a decline, only the person who declined may send a new request, so nobody can be re-requested repeatedly.
          const result = await query(`INSERT INTO connections VALUES (?, ?, ?, 'pending') ON CONFLICT(first, second)
            DO UPDATE SET status='pending', sender=excluded.sender WHERE connections.status='declined' AND connections.sender<>excluded.sender`,
            first, second, user).run()
          if (!result.meta.changes) return json({ ok: true })
        } else if (['accepted', 'declined'].includes(input?.decision)) {
          const result = await query("UPDATE connections SET status=? WHERE first=? AND second=? AND sender<>? AND status='pending'", input.decision, first, second, user).run()
          if (!result.meta.changes) throw new RequestError(409, 'This request is no longer awaiting your decision.')
        } else throw new RequestError(400, 'Choose a connection action.')
        env.emitUpdate?.([id], 'notifications')
        return json({ ok: true })
      }
      if (method === 'DELETE' && id && id !== user) {
        const [first, second] = [id, user].sort()
        const result = await query('DELETE FROM connections WHERE first=? AND second=?', first, second).run()
        if (!result.meta.changes) throw new RequestError(404, 'Connection unavailable.')
        return json({ ok: true })
      }
    }

    if (resource === 'posts') {
      if (method === 'GET' && !id) {
        const category = url.searchParams.get('category') || ''
        const selected = url.searchParams.get('id') || ''
        const saved = Number(url.searchParams.get('saved') === '1')
        const offset = Math.max(0, Number.parseInt(url.searchParams.get('offset'), 10) || 0)
        const posts = await rows(`SELECT p.*, a.name, a.college, i.name AS campus_name,a.details::jsonb ->> 'photo' AS photo,
          (SELECT COUNT(*)::int FROM reactions WHERE post=p.id AND kind='like') AS likes,
          (SELECT COUNT(*)::int FROM comments WHERE post=p.id) AS comments,
          EXISTS(SELECT 1 FROM reactions WHERE post=p.id AND kind='like' AND student=?) AS liked,
          EXISTS(SELECT 1 FROM reactions WHERE post=p.id AND kind='save' AND student=?) AS saved
          FROM posts p JOIN profiles a ON a.id=p.author LEFT JOIN institutions i ON i.id=p.institution
          WHERE p.deleted_at IS NULL AND can_read_post_campus(p.institution,?) AND (?='' OR p.category=?)
          AND (?='' OR p.id=?)
          AND (?=0 OR EXISTS(SELECT 1 FROM reactions WHERE post=p.id AND kind='save' AND student=?))
          ORDER BY p.created DESC, p.id DESC LIMIT 21 OFFSET ?`, user, user, user, category, category, selected, selected, saved, user, offset)
        return json({ posts: posts.slice(0, 20), more: posts.length > 20 })
      }
      if (method === 'POST' && !id) {
        const input = await body(request, 18000)
        const category = value(input, 'category', 50, true)
        if (!categories.includes(category)) throw new RequestError(400, 'Choose a post category.')
        const message = value(input, 'body', 4000, true)
        const campus = value(input,'institution',100) || null
        let attachment = value(input, 'attachment', 1000)
        if (attachment.startsWith('/api/images/')) await checkImage(query, attachment, user,campus ? 'campus_post' : 'community')
        else attachment = link(attachment)
        const postId=crypto.randomUUID()
        try {
          const inserted=await query(`INSERT INTO posts(id,author,category,body,attachment,institution)
            SELECT ?,?,?,?,?,? WHERE can_read_post_campus(?,?)`,postId,user,category,message,attachment,campus,campus,user).run()
          if(!inserted.meta.changes)throw new RequestError(403,'Verified membership is required to post to this campus.')
        } catch (error) {
          if (error.constraint === 'posts_campus_image') throw new RequestError(409,'Upload a separate image for this post.')
          throw error
        }
        return json({ ok: true }, 201)
      }
      if (id && !action && ['PATCH', 'DELETE'].includes(method)) {
        const ownedPost = 'WHERE id=? AND author=? AND deleted_at IS NULL'
        const result = method === 'PATCH'
          ? await query(`UPDATE posts SET body=?, edited_at=now() ${ownedPost} AND can_read_post_campus(institution,?)`,
            value(await body(request, 18000), 'body', 4000, true), id, user, user).run()
          : await query(`UPDATE posts SET deleted_at=now() ${ownedPost}`, id, user).run()
        if (!result.meta.changes) throw new RequestError(404, 'Post unavailable.')
        return json({ ok: true })
      }
      if (id && action) {
        if (!await query('SELECT id FROM posts WHERE id=? AND deleted_at IS NULL AND can_read_post_campus(institution,?)', id,user).first()) throw new RequestError(404, 'Post unavailable.')
        if (action === 'comments' && method === 'GET') {
          return json({ comments: await rows(`SELECT c.*, p.name FROM comments c JOIN profiles p ON p.id=c.author
            WHERE c.post=? ORDER BY c.created DESC, c.id DESC LIMIT 100`, id) })
        }
        if (action === 'comments' && method === 'POST') {
          await query('INSERT INTO comments(id, post, author, body) VALUES (?, ?, ?, ?)',
            crypto.randomUUID(), id, user, value(await body(request, 6500), 'body', 1200, true)).run()
          return json({ ok: true }, 201)
        }
        if (action === 'report' && method === 'POST') {
          const result = await query(`INSERT INTO post_reports(post,reporter,reason) SELECT id,?,? FROM posts WHERE id=? AND author<>?
            ON CONFLICT(post,reporter) DO UPDATE SET reason=excluded.reason, reviewed_at=NULL`,
            user, value(await body(request, 3000), 'reason', 500, true), id, user).run()
          if (!result.meta.changes) throw new RequestError(400, 'You cannot report your own post.')
          return json({ ok: true })
        }
        if (['like', 'save'].includes(action) && ['PUT', 'DELETE'].includes(method)) {
          const statement = method === 'PUT' ? 'INSERT INTO reactions VALUES (?, ?, ?) ON CONFLICT DO NOTHING' :
            'DELETE FROM reactions WHERE post=? AND student=? AND kind=?'
          await query(statement, id, user, action).run()
          return json({ ok: true })
        }
      }
    }
    throw new RequestError(404, 'This page is unavailable.')
  } catch (error) {
    if (error instanceof RequestError) return json({ error: error.message }, error.status)
    console.error('API request failed:', error.code || error.name)
    return json({ error: 'Something went wrong. Please try again.' }, 500)
  }
}

async function checkImage(query, path, user, purpose='community') {
  const image = /^\/api\/images\/([a-f0-9-]{36})$/.exec(path)
  if (!image || !await query('SELECT id FROM images WHERE id=? AND owner=? AND purpose=?', image[1], user,purpose).first()) {
    throw new RequestError(400, 'Upload an image from your account.')
  }
}
