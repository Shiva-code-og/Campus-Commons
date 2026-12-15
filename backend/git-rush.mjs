// Git Rush API: save a run (replayed and scored on the server), read progress, and the leaderboard.
// The leaderboard respects the Git Lab "show me on the leaderboard" setting.
let rules
try { rules = await import('../frontend/rush/levels.js') }
catch { rules = await import('../frontend/dist/rush/levels.js') } // container images keep only the built copy
const { LEVELS, MODES, replayRun, DAILY, dailyLevels, todayIST } = rules

const parse = value => typeof value === 'string' ? JSON.parse(value) : value || {}
const empty = { levels: {}, endless: 0, mastery: {}, total: 0, runs: 0 }

export async function gitRushApi({ db, request, path, user, json, body, RequestError }) {
  const [, action] = path
  const query = (sql, ...args) => db.prepare(sql).bind(...args)
  const load = async () => {
    const row = await query('SELECT levels, endless, mastery, total, runs FROM git_rush_progress WHERE student=?', user).first()
    return row ? { ...row, levels: parse(row.levels), mastery: parse(row.mastery) } : structuredClone(empty)
  }
  if (request.method === 'GET' && !action) return json(await load())

  // Daily challenge: today's levels, your best today, your streak, and today's board.
  const board = `COALESCE(g.on_board, true) AND a.suspended_at IS NULL AND a.deleted_at IS NULL`
  async function dailyView(scope) {
    const day = todayIST()
    const mine = await query('SELECT score FROM git_rush_daily WHERE student=? AND day=?', user, day).first()
    const days = new Set((await query('SELECT day FROM git_rush_daily WHERE student=? ORDER BY day DESC LIMIT 400', user).all()).results.map(row => row.day))
    let streak = 0, t = Date.now()
    if (!days.has(todayIST(t))) t -= 864e5
    while (days.has(todayIST(t))) { streak++; t -= 864e5 }
    const me = await query('SELECT college FROM profiles WHERE id=?', user).first()
    const campus = scope !== 'all'
    const top = (await query(`SELECT p.id, p.name, p.college, d.score FROM git_rush_daily d JOIN profiles p ON p.id=d.student
      LEFT JOIN git_lab_progress g ON g.student=d.student LEFT JOIN accounts a ON a.id=d.student
      WHERE d.day=? AND d.score > 0 AND ${board}${campus ? ' AND lower(p.college)=lower(?)' : ''} ORDER BY d.score DESC, d.updated_at ASC LIMIT 10`,
      day, ...(campus ? [me?.college || ''] : [])).all()).results
    return { day, scope: campus ? 'campus' : 'all', levels: dailyLevels(day).map(({ id, n, title }) => ({ id, n, title })), best: mine?.score || 0, played: Boolean(mine), streak,
      top: top.map((row, index) => ({ rank: index + 1, name: row.name, college: row.college, score: row.score, you: row.id === user })) }
  }
  if (request.method === 'GET' && action === 'daily') return json(await dailyView(new URL(request.url).searchParams.get('scope')))

  if (request.method === 'PUT' && action === 'run') {
    const input = await body(request, 60000)
    const level = input?.level, mode = input?.mode
    const daily = typeof level === 'string' && DAILY.exec(level)
    if (daily) {
      // Today's challenge, or yesterday's for a run that finished just after midnight.
      if (![todayIST(), todayIST(Date.now() - 864e5)].includes(daily[1]) || mode !== 'medium') throw new RequestError(400, 'That daily challenge is closed. Play today\'s one!')
      const result = replayRun(level, mode, input?.picks)
      if (!result) throw new RequestError(422, 'That run could not be checked. Play it again and it will save.')
      const before = await query('SELECT score FROM git_rush_daily WHERE student=? AND day=?', user, daily[1]).first()
      await query(`INSERT INTO git_rush_daily(student, day, score, walls) VALUES (?, ?, ?, ?) ON CONFLICT(student, day) DO UPDATE SET
        score=GREATEST(git_rush_daily.score, excluded.score), walls=GREATEST(git_rush_daily.walls, excluded.walls), updated_at=now()`, user, daily[1], result.score, result.walls).run()
      return json({ result, best: !before || result.score > before.score, daily: await dailyView('campus') })
    }
    if (level !== 'endless' && !LEVELS.some(item => item.id === level)) throw new RequestError(400, 'Unknown level.')
    if (!MODES[mode] || mode === 'training') throw new RequestError(400, 'Unknown mode.')
    const result = replayRun(level, mode, input?.picks, input?.pieces ?? null)
    if (!result) throw new RequestError(422, 'That run could not be checked. Play it again and it will save.')
    const progress = await load()
    let best = false
    if (level === 'endless') { best = result.score > progress.endless; progress.endless = Math.max(progress.endless, result.score) }
    else {
      const old = progress.levels[level] || { best: 0, stars: 0 }
      best = result.score > old.best
      progress.levels[level] = { best: Math.max(old.best, result.score), stars: Math.max(old.stars, result.stars), mode: best ? mode : old.mode || mode }
    }
    for (const [command, counts] of Object.entries(result.mastery)) {
      const mine = progress.mastery[command] ||= { ok: 0, miss: 0 }
      mine.ok += counts.ok; mine.miss += counts.miss
    }
    progress.total = progress.endless + Object.values(progress.levels).reduce((sum, item) => sum + item.best, 0)
    progress.runs += 1
    await query(`INSERT INTO git_rush_progress(student, levels, endless, mastery, total, runs) VALUES (?, ?::jsonb, ?, ?::jsonb, ?, 1)
      ON CONFLICT(student) DO UPDATE SET levels=excluded.levels, endless=excluded.endless, mastery=excluded.mastery, total=excluded.total,
      runs=git_rush_progress.runs + 1, updated_at=now()`, user, JSON.stringify(progress.levels), progress.endless, JSON.stringify(progress.mastery), progress.total).run()
    return json({ progress: await load(), result, best })
  }

  // Names, college and total only. Students who left the Git Lab leaderboard, and suspended or deleted accounts, never appear.
  if (request.method === 'GET' && action === 'leaderboard') {
    const scope = new URL(request.url).searchParams.get('scope') === 'all' ? 'all' : 'campus'
    const me = await query('SELECT college FROM profiles WHERE id=?', user).first()
    const filter = `r.total > 0 AND COALESCE(g.on_board, true) AND a.suspended_at IS NULL AND a.deleted_at IS NULL${scope === 'campus' ? ' AND lower(p.college)=lower(?)' : ''}`
    const args = scope === 'campus' ? [me?.college || ''] : []
    const top = (await query(`SELECT p.id, p.name, p.college, r.total, r.endless FROM git_rush_progress r JOIN profiles p ON p.id=r.student
      LEFT JOIN git_lab_progress g ON g.student=r.student LEFT JOIN accounts a ON a.id=r.student
      WHERE ${filter} ORDER BY r.total DESC, r.updated_at ASC LIMIT 20`, ...args).all()).results
    return json({ scope, college: me?.college || null, top: top.map((row, index) => ({ rank: index + 1, name: row.name, college: row.college, total: row.total, endless: row.endless, you: row.id === user })) })
  }
  throw new RequestError(404, 'Not found.')
}
