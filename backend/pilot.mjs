const goals = {
  teammates: ['Find hackathon teammates', 'hackathons'],
  internships: ['Discover internships', 'opportunities'],
  projects: ['Build new projects', 'projects'],
  mentors: ['Find mentors', 'growth&view=mentors'],
  learn: ['Explore new technologies', 'growth&view=resource'],
  achievements: ['Share my achievements', 'feed&category=Achievements'],
  network: ['Make new connections', 'people'],
  communities: ['Join campus communities', 'campuses'],
}
const features = ['feed', 'people', 'campuses', 'network', 'projects', 'workspaces',
  'hackathons', 'opportunities', 'matching', 'growth', 'messages', 'profile', 'pilot']
const categories = ['Bug', 'Feature suggestion', 'Experience', 'AI issue', 'Performance']
const roles = ['Campus ambassador', 'Technical ambassador', 'Opportunity curator',
  'Community moderator', 'Club representative', 'Mentor', 'Student contributor']

export async function pilotApi({ db, request, path, user, json, value, body, link, RequestError, env }) {
  const [, section, id] = path
  const { method } = request
  const query = (sql, ...args) => db.prepare(sql).bind(...args)
  const rows = async (sql, ...args) => (await query(sql, ...args).all()).results
  const fail = (status, message) => { throw new RequestError(status, message) }
  const operator = String(env.PLATFORM_ADMIN_IDS || '').split(',').some(item => item.trim() === user)
  const today = "(now() AT TIME ZONE 'UTC')::date"
  if (!section && method === 'GET') {
    const [preferences, challenges, recognition, application] = await Promise.all([
      query('SELECT goals FROM pilot_goals WHERE student=?', user).first(),
      rows(`SELECT c.id,c.title,c.details,c.ends_on::text AS ends_on,
        EXISTS (SELECT 1 FROM challenge_participants p WHERE p.challenge=c.id AND p.student=?) AS joined
        FROM community_challenges c WHERE c.ends_on >= ${today} ORDER BY c.ends_on,c.id LIMIT 50`, user),
      rows('SELECT title,details,evidence FROM recognition_events ORDER BY published_at DESC,id LIMIT 20'),
      query('SELECT role,status FROM ambassador_applications WHERE student=?', user).first(),
    ])
    return json({ goals, preferences: preferences?.goals || [], challenges, recognition, application, categories, roles })
  }
  if (section === 'analytics' && method === 'GET') {
    if (!operator) fail(403, 'Platform operator access required.')
    const [summary, adoption, cohorts, feedback, applications] = await Promise.all([
      query(`SELECT (SELECT count(*)::int FROM accounts) AS registered,
        (SELECT count(*)::int FROM profiles) AS profiles,
        (SELECT count(DISTINCT student)::int FROM product_events WHERE day >= ${today}-6) AS active,
        (SELECT count(*)::int FROM connections WHERE status='accepted') AS connections,
        (SELECT count(*)::int FROM teams WHERE hackathon IS NULL) AS projects,
        (SELECT count(*)::int FROM applications WHERE status IN ('applied','interview','selected','rejected')) AS reported`).first(),
      rows(`SELECT feature,count(DISTINCT student)::int AS students FROM product_events
        WHERE day >= ${today}-6 GROUP BY feature ORDER BY students DESC,feature`),
      rows(`WITH cohort AS (
        SELECT id,(registered_at AT TIME ZONE 'UTC')::date AS joined FROM accounts
        WHERE registered_at >= (${today}-89)::timestamp AT TIME ZONE 'UTC'
      ), activity AS (SELECT DISTINCT student,day FROM product_events WHERE day >= ${today}-89)
      SELECT joined::text AS day,count(*)::int AS registered,count(p.id)::int AS profiles,
        CASE WHEN joined+7 < ${today} THEN count(d7.student)::int END AS day7,
        CASE WHEN joined+30 < ${today} THEN count(d30.student)::int END AS day30
      FROM cohort c LEFT JOIN profiles p ON p.id=c.id
      LEFT JOIN activity d7 ON d7.student=c.id AND d7.day=c.joined+7
      LEFT JOIN activity d30 ON d30.student=c.id AND d30.day=c.joined+30
      GROUP BY joined ORDER BY joined DESC`),
      rows('SELECT id,category,rating,details FROM student_feedback WHERE reviewed_at IS NULL ORDER BY created_at,id LIMIT 50'),
      rows("SELECT a.student,p.name,a.role,a.statement FROM ambassador_applications a JOIN profiles p ON p.id=a.student WHERE a.status='pending' ORDER BY p.name,a.student LIMIT 50"),
    ])
    const themes = await rows('SELECT category,count(*)::int AS total FROM student_feedback GROUP BY category ORDER BY total DESC,category')
    return json({ summary, adoption, cohorts, feedback, applications, themes })
  }
  if (section === 'challenges' && id && ['PUT', 'DELETE'].includes(method)) {
    if (!/^[0-9a-f-]{36}$/i.test(id) || !await query(`SELECT id FROM community_challenges WHERE id::text=? AND ends_on >= ${today}`, id).first()) {
      fail(404, 'This challenge is unavailable.')
    }
    if (method === 'PUT') await query('INSERT INTO challenge_participants VALUES (?,?) ON CONFLICT DO NOTHING', id, user).run()
    else await query('DELETE FROM challenge_participants WHERE challenge=? AND student=?', id, user).run()
    return json({ joined: method === 'PUT' })
  }
  if (!['PUT', 'POST'].includes(method)) fail(404, 'Pilot action unavailable.')
  if (['challenges', 'recognition', 'review'].includes(section) && !operator) fail(403, 'Platform operator access required.')
  const input = await body(request, 10000)
  if (section === 'activity' && method === 'PUT') {
    if (!features.includes(input?.feature)) fail(400, 'Choose a supported feature.')
    await query('INSERT INTO product_events(student,feature) VALUES (?,?) ON CONFLICT DO NOTHING', user, input.feature).run()
  } else if (section === 'goals' && method === 'PUT') {
    if (!Array.isArray(input?.goals) || input.goals.length > Object.keys(goals).length ||
      !input.goals.every(goal => typeof goal === 'string' && Object.hasOwn(goals, goal))) fail(400, 'Choose valid goals.')
    await query(`INSERT INTO pilot_goals VALUES (?,?) ON CONFLICT(student) DO UPDATE SET goals=excluded.goals`, user, [...new Set(input.goals)]).run()
  } else if (section === 'feedback' && method === 'POST') {
    if (!categories.includes(input?.category) || !Number.isInteger(input.rating) || input.rating < 1 || input.rating > 5) fail(400, 'Choose a category and rating.')
    await query('INSERT INTO student_feedback(student,category,rating,details) VALUES (?,?,?,?)',
      user, input.category, input.rating, value(input, 'details', 1500, true)).run()
  } else if (section === 'ambassadors' && method === 'POST') {
    if (!roles.includes(input?.role)) fail(400, 'Choose an ambassador role.')
    const saved = await query("INSERT INTO ambassador_applications(student,role,statement) VALUES (?,?,?) ON CONFLICT DO NOTHING",
      user, input.role, value(input, 'statement', 1200, true)).run()
    if (!saved.meta.changes) fail(409, 'You already submitted an application.')
  } else if (section === 'review' && method === 'PUT') {
    if (input?.kind === 'feedback') {
      await query('UPDATE student_feedback SET reviewed_at=now() WHERE id::text=? AND reviewed_at IS NULL', id).run()
    } else if (input?.kind === 'ambassador' && ['accepted', 'declined'].includes(input.decision)) {
      await query("UPDATE ambassador_applications SET status=? WHERE student=? AND status='pending'", input.decision, id).run()
    } else fail(400, 'Choose a review decision.')
  } else if (section === 'challenges' && method === 'POST') {
    const ends = value(input, 'endsOn', 10, true)
    const date = new Date(ends + 'T00:00:00Z')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ends) || !Number.isFinite(+date) || date.toISOString().slice(0,10) !== ends ||
      ends < new Date().toISOString().slice(0,10)) fail(400, 'Choose a valid end date today or later.')
    await query('INSERT INTO community_challenges(title,details,ends_on) VALUES (?,?,?)',
      value(input,'title',100,true), value(input,'details',1200,true), ends).run()
  } else if (section === 'recognition' && method === 'POST') {
    await query('INSERT INTO recognition_events(title,details,evidence) VALUES (?,?,?)',
      value(input,'title',100,true), value(input,'details',1200,true), link(value(input,'evidence',500,true))).run()
  } else fail(404, 'Pilot action unavailable.')
  return json({ saved: true })
}
