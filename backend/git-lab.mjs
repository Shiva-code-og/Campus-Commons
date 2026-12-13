// Git Lab API: verified level progress, XP, badges and the leaderboard, and a check of a student's real
// GitHub setup using GitHub's public API.
import { verifyLevel } from './git-lab-verify.mjs'
// Must match the level ids in frontend/git-lab-client.js (a test checks this).
export const gitQuestLevels = ['l-config', 'l-init', 'l-add', 'l-commit', 'c-three', 'l-log', 'l-diff', 'l-restore', 'c-undo',
  'l-branch', 'l-switch', 'l-merge-ff', 'l-merge', 'c-feature', 'c-two', 'l-remote', 'l-push', 'l-pull', 'c-sync', 'l-conflict', 'c-conflict']
export const practiceRepo = 'git-quest'
export const xpOf = level => level.startsWith('c-') ? 100 : 50
// Badges are earned from verified levels (and a verified real GitHub setup). Shown on Git Lab and profiles.
export const BADGES = [
  { id: 'first-commit', emoji: '🌱', title: 'First Commit', levels: ['l-commit'] },
  { id: 'history', emoji: '🕰️', title: 'History Reader', levels: ['l-log', 'l-diff', 'l-restore'] },
  { id: 'branches', emoji: '🌿', title: 'Branch Explorer', levels: ['l-branch', 'l-switch'] },
  { id: 'merge', emoji: '🔀', title: 'Merge Master', levels: ['l-merge', 'c-two'] },
  { id: 'remote', emoji: '☁️', title: 'Remote Ready', levels: ['l-push', 'l-pull', 'c-sync'] },
  { id: 'conflict', emoji: '🧯', title: 'Conflict Resolver', levels: ['c-conflict'] },
  { id: 'graduate', emoji: '🎓', title: 'Git Graduate', levels: gitQuestLevels },
  { id: 'github', emoji: '✅', title: 'Real GitHub', github: true },
]
export function badgesOf(levels = [], githubVerified = false) {
  const have = new Set(levels)
  return BADGES.filter(badge => badge.github ? githubVerified : badge.levels.every(level => have.has(level))).map(({ id, emoji, title }) => ({ id, emoji, title }))
}

async function github(path, env) {
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'Campus-Commons-Git-Lab' }
  if (env.OPPORTUNITY_GITHUB_TOKEN) headers.Authorization = 'Bearer ' + env.OPPORTUNITY_GITHUB_TOKEN
  const response = await (env.GITHUB_FETCH || fetch)('https://api.github.com' + path, { headers, redirect: 'error', signal: AbortSignal.timeout(8000) })
  if (response.status === 403 || response.status === 429) throw Object.assign(new Error('GitHub is busy right now. Try again in a few minutes.'), { status: 503 })
  return response
}

export async function gitLabApi({ db, request, path, user, json, body, RequestError, env }) {
  const [, action, target] = path
  const query = (sql, ...args) => db.prepare(sql).bind(...args)
  const load = async () => {
    const row = (await query('SELECT levels, xp, on_board, github_username, github_verified_at FROM git_lab_progress WHERE student=?', user).first())
      || { levels: [], xp: 0, on_board: true, github_username: null, github_verified_at: null }
    return { ...row, badges: badgesOf(row.levels, Boolean(row.github_verified_at)) }
  }
  if (request.method === 'GET' && !action) return json(await load())

  // A level is saved only when replaying the student's own commands on the server completes it.
  if (request.method === 'PUT' && action === 'level') {
    const input = await body(request, 40000)
    const level = input?.level
    if (!gitQuestLevels.includes(level)) throw new RequestError(400, 'Unknown level.')
    if (!verifyLevel(level, input?.commands)) throw new RequestError(422, 'That level does not look finished yet. Play it again from the start and it will save.')
    await query(`INSERT INTO git_lab_progress(student, levels, xp) VALUES (?, ARRAY[?]::text[], ?)
      ON CONFLICT(student) DO UPDATE SET levels=(SELECT ARRAY(SELECT DISTINCT unnest(git_lab_progress.levels || excluded.levels))), updated_at=now()`, user, level, xpOf(level)).run()
    await query(`UPDATE git_lab_progress SET xp=(SELECT COALESCE(SUM(CASE WHEN l LIKE 'c-%' THEN 100 ELSE 50 END), 0) FROM unnest(levels) AS l) WHERE student=?`, user).run()
    return json(await load())
  }

  if (request.method === 'PUT' && action === 'settings') {
    const onBoard = (await body(request, 200))?.leaderboard
    if (typeof onBoard !== 'boolean') throw new RequestError(400, 'Choose whether to appear on the leaderboard.')
    await query(`INSERT INTO git_lab_progress(student, on_board) VALUES (?, ?) ON CONFLICT(student) DO UPDATE SET on_board=excluded.on_board, updated_at=now()`, user, onBoard).run()
    return json(await load())
  }

  // Leaderboard: display names, college and XP only. Students who left the board, or suspended and deleted
  // accounts, never appear. "campus" is the student's own college; "all" is every college.
  if (request.method === 'GET' && action === 'leaderboard') {
    const scope = new URL(request.url).searchParams.get('scope') === 'all' ? 'all' : 'campus'
    const me = await query('SELECT college FROM profiles WHERE id=?', user).first()
    const filter = `g.on_board AND g.xp > 0 AND a.suspended_at IS NULL AND a.deleted_at IS NULL${scope === 'campus' ? ' AND lower(p.college)=lower(?)' : ''}`
    const args = scope === 'campus' ? [me?.college || ''] : []
    const top = (await query(`SELECT p.id, p.name, p.college, g.xp, cardinality(g.levels) AS levels, g.levels AS done, g.github_verified_at
      FROM git_lab_progress g JOIN profiles p ON p.id=g.student LEFT JOIN accounts a ON a.id=g.student
      WHERE ${filter} ORDER BY g.xp DESC, g.updated_at ASC LIMIT 20`, ...args).all()).results
    const mine = await load()
    const rank = mine.on_board && mine.xp > 0 ? (await query(`SELECT 1 + COUNT(*)::int AS rank FROM git_lab_progress g JOIN profiles p ON p.id=g.student LEFT JOIN accounts a ON a.id=g.student
      WHERE ${filter} AND g.xp > ?`, ...args, mine.xp).first()).rank : null
    return json({ scope, college: me?.college || null, me: { xp: mine.xp, rank, onBoard: mine.on_board },
      top: top.map((row, index) => ({ rank: index + 1, id: row.id, name: row.name, college: row.college, xp: row.xp, levels: row.levels, you: row.id === user,
        badges: badgesOf(row.done, Boolean(row.github_verified_at)).map(badge => badge.emoji) })) })
  }

  // Badges for a profile page. Students who left the leaderboard keep their badges private too.
  if (request.method === 'GET' && action === 'badges' && target) {
    const row = await query('SELECT levels, xp, on_board, github_verified_at FROM git_lab_progress WHERE student=?', target).first()
    if (!row || (!row.on_board && target !== user)) return json({ badges: [], xp: 0 })
    return json({ badges: badgesOf(row.levels, Boolean(row.github_verified_at)), xp: row.xp })
  }

  if (request.method === 'POST' && action === 'verify') {
    const username = String((await body(request, 500))?.username || '').trim().replace(/^@/, '')
    if (!/^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i.test(username)) throw new RequestError(400, 'Enter a valid GitHub username.')
    // At most 10 checks per student per hour, so the shared GitHub API quota is not used up.
    const allowed = await query(`INSERT INTO git_lab_progress(student, verify_attempts, verify_window_start) VALUES (?, 1, now())
      ON CONFLICT(student) DO UPDATE SET
        verify_attempts=CASE WHEN git_lab_progress.verify_window_start IS NULL OR git_lab_progress.verify_window_start < now() - interval '1 hour' THEN 1 ELSE git_lab_progress.verify_attempts + 1 END,
        verify_window_start=CASE WHEN git_lab_progress.verify_window_start IS NULL OR git_lab_progress.verify_window_start < now() - interval '1 hour' THEN now() ELSE git_lab_progress.verify_window_start END
      RETURNING verify_attempts`, user).first()
    if (allowed.verify_attempts > 10) throw new RequestError(429, 'Too many checks. Try again in an hour.')
    let checks
    try {
      const account = await github(`/users/${encodeURIComponent(username)}`, env)
      const repo = account.ok ? await github(`/repos/${encodeURIComponent(username)}/${practiceRepo}`, env) : null
      const commits = repo?.ok ? await github(`/repos/${encodeURIComponent(username)}/${practiceRepo}/commits?per_page=1`, env) : null
      const latest = commits?.ok ? (await commits.json())[0] : null
      checks = { account: account.ok, repository: Boolean(repo?.ok), commit: Boolean(latest), message: latest?.commit?.message?.slice(0, 120) || null }
    } catch (error) {
      if (error.status) throw new RequestError(error.status, error.message)
      throw new RequestError(502, 'Could not reach GitHub. Try again in a moment.')
    }
    const verified = checks.account && checks.repository && checks.commit
    if (verified) {
      await query(`UPDATE git_lab_progress SET github_username=?, github_verified_at=COALESCE(github_verified_at, now()), updated_at=now() WHERE student=?`, username, user).run()
      // Add the GitHub link to the profile if the student has not set one.
      await query(`UPDATE profiles SET details=jsonb_set(details::jsonb, '{github}', to_jsonb(?::text))::text
        WHERE id=? AND COALESCE(details::jsonb ->> 'github', '')=''`, 'https://github.com/' + username, user).run()
      await env.profiles?.invalidate(user)
    }
    return json({ ...checks, verified, username, progress: await load() })
  }
  throw new RequestError(404, 'Git Lab action unavailable.')
}
