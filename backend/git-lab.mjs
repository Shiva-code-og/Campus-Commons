// Git Lab API: save Git Quest levels and verify a student's real GitHub setup using GitHub's public API.
// Must match the level ids in frontend/git-lab-client.js (a test checks this).
export const gitQuestLevels = ['l-config', 'l-init', 'l-add', 'l-commit', 'c-three', 'l-log', 'l-diff', 'l-restore', 'c-undo',
  'l-branch', 'l-switch', 'l-merge-ff', 'l-merge', 'c-feature', 'c-two', 'l-remote', 'l-push', 'l-pull', 'c-sync', 'l-conflict', 'c-conflict']
export const practiceRepo = 'git-quest'

async function github(path, env) {
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'Campus-Commons-Git-Lab' }
  if (env.OPPORTUNITY_GITHUB_TOKEN) headers.Authorization = 'Bearer ' + env.OPPORTUNITY_GITHUB_TOKEN
  const response = await (env.GITHUB_FETCH || fetch)('https://api.github.com' + path, { headers, redirect: 'error', signal: AbortSignal.timeout(8000) })
  if (response.status === 403 || response.status === 429) throw Object.assign(new Error('GitHub is busy right now. Try again in a few minutes.'), { status: 503 })
  return response
}

export async function gitLabApi({ db, request, path, user, json, body, RequestError, env }) {
  const [, action] = path
  const query = (sql, ...args) => db.prepare(sql).bind(...args)
  const load = async () => (await query('SELECT levels, github_username, github_verified_at FROM git_lab_progress WHERE student=?', user).first())
    || { levels: [], github_username: null, github_verified_at: null }
  if (request.method === 'GET' && !action) return json(await load())

  if (request.method === 'PUT' && action === 'level') {
    const level = (await body(request, 500))?.level
    if (!gitQuestLevels.includes(level)) throw new RequestError(400, 'Unknown level.')
    await query(`INSERT INTO git_lab_progress(student, levels) VALUES (?, ARRAY[?]::text[])
      ON CONFLICT(student) DO UPDATE SET levels=(SELECT ARRAY(SELECT DISTINCT unnest(git_lab_progress.levels || excluded.levels))), updated_at=now()`, user, level).run()
    return json(await load())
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
