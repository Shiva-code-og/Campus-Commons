import { randomBytes } from 'node:crypto'

// "Download my data": everything we hold that is about or written by this student.
export async function exportAccount(db, student) {
  const all = async (sql, ...args) => (await db.prepare(sql).bind(...args).all()).results
  const one = async (sql, ...args) => db.prepare(sql).bind(...args).first()
  const profile = await one('SELECT * FROM profiles WHERE id=?', student)
  return {
    exportedAt: new Date().toISOString(),
    account: await one('SELECT email, registered_at, email_verified_at FROM accounts WHERE id=?', student),
    profile: profile && (({ details, ...summary }) => ({ ...summary, ...JSON.parse(details || '{}') }))(profile),
    posts: await all('SELECT id, category, body, attachment, created, edited_at FROM posts WHERE author=? AND deleted_at IS NULL ORDER BY created', student),
    comments: await all('SELECT post, body, created FROM comments WHERE author=? ORDER BY created', student),
    messagesSent: await all('SELECT thread, body, attachment, sent, edited_at FROM messages WHERE sender=? AND deleted_at IS NULL ORDER BY id', student),
    connections: await all(`SELECT p.name, c.status FROM connections c JOIN profiles p ON p.id=CASE c.first WHEN ? THEN c.second ELSE c.first END
      WHERE c.first=? OR c.second=?`, student, student, student),
    teams: await all('SELECT t.title, m.role FROM team_members m JOIN teams t ON t.id=m.team WHERE m.student=?', student),
    opportunityApplications: await all('SELECT o.title, a.status, a.notes, a.updated_at FROM applications a JOIN opportunities o ON o.id=a.opportunity WHERE a.student=?', student),
    growthEntries: await all('SELECT kind, category, title, body, tags, url, visibility, created_at FROM growth_entries WHERE author=?', student),
    images: (await all('SELECT id FROM images WHERE owner=?', student)).map(row => '/api/images/' + row.id),
    notifications: await all('SELECT kind, created, seen FROM notifications WHERE student=? ORDER BY id DESC LIMIT 500', student),
  }
}

// Erase personal data in one transaction. Content other students rely on (a team's tasks, a hackathon listing)
// stays, credited to "Deleted student"; everything personal is removed or blanked.
export async function deleteAccount(db, student) {
  const leading = await db.prepare(`SELECT t.title FROM teams t WHERE t.owner=? AND EXISTS(
    SELECT 1 FROM team_members m WHERE m.team=t.id AND m.student<>?) LIMIT 1`).bind(student, student).first()
  if (leading) throw Object.assign(new Error(`Hand over leadership of "${leading.title}" before deleting your account.`), { status: 409 })
  await db.transaction(async tx => {
    const run = (sql, ...args) => tx.prepare(sql).bind(...args).run()
    const mine = `student=?`
    for (const table of ['team_requests', 'workspace_meeting_rsvps', 'workspace_channel_members', 'reactions', 'message_reactions', 'message_reads',
      'notification_preferences', 'notification_delivery', 'saved_opportunities', 'opportunity_alerts', 'opportunity_feedback', 'application_history',
      'applications', 'student_goals', 'growth_preferences', 'growth_interactions', 'campus_answer_feedback', 'mentor_profiles', 'push_subscriptions',
      'product_events', 'git_lab_progress', 'git_rush_progress', 'git_rush_daily', 'pilot_goals', 'student_feedback', 'ambassador_applications', 'challenge_participants', 'campus_club_members', 'campus_memberships']) {
      await run(`DELETE FROM ${table} WHERE ${mine}`, student)
    }
    await run('DELETE FROM recommendation_feedback WHERE student=? OR candidate=?', student, student)
    await run('DELETE FROM connections WHERE first=? OR second=?', student, student)
    await run('DELETE FROM message_blocks WHERE owner=? OR blocked=?', student, student)
    await run('DELETE FROM growth_blocks WHERE student=? OR blocked=?', student, student)
    await run('DELETE FROM mentorship_sessions WHERE author=? OR request IN (SELECT id FROM mentorship_requests WHERE mentor=? OR mentee=?)', student, student, student)
    await run('DELETE FROM mentorship_requests WHERE mentor=? OR mentee=?', student, student)
    await run('DELETE FROM team_members WHERE student=?', student)
    await run('DELETE FROM notifications WHERE student=?', student)
    await run('DELETE FROM comments WHERE author=?', student)
    await run('DELETE FROM growth_comments WHERE author=?', student)
    await run('DELETE FROM campus_club_posts WHERE author=?', student)
    await run("UPDATE growth_entries SET title='Deleted entry', body='', tags='', url='' WHERE author=?", student)
    await run("UPDATE posts SET deleted_at=COALESCE(deleted_at, now()), body='', attachment='' WHERE author=?", student)
    await run("UPDATE messages SET deleted_at=COALESCE(deleted_at, now()), body='', attachment=NULL, attachment_kind=NULL WHERE sender=?", student)
    await run('DELETE FROM images WHERE owner=?', student)
    // Other students' connection notifications about this account would point at a "Deleted student".
    await run("DELETE FROM notifications WHERE subject=? AND kind LIKE 'connection_%'", student)
    await run(`UPDATE profiles SET name='Deleted student', college='', branch='', year='', details='{}' WHERE id=?`, student)
    await run('DELETE FROM account_sessions WHERE account=?', student)
    await run('DELETE FROM email_codes WHERE account=?', student)
    await run(`UPDATE accounts SET email='deleted+' || id || '@deleted.invalid', password='deleted', recovery_hash=?, deleted_at=now() WHERE id=?`,
      randomBytes(32).toString('hex'), student)
  })
}
