import { generateVAPIDKeys, sendNotification } from 'web-push'

// Web push via VAPID. The key pair is generated once and kept in the database, so there is nothing to configure.
export function pushService(db, { subject = 'mailto:admin@campus-commons.invalid', sender = sendNotification } = {}) {
  let keys
  async function vapid() {
    if (keys) return keys
    const stored = await db.prepare("SELECT value FROM app_secrets WHERE name='vapid'").bind().first()
    if (stored) keys = JSON.parse(stored.value)
    else {
      const fresh = generateVAPIDKeys()
      await db.prepare("INSERT INTO app_secrets(name,value) VALUES ('vapid',?) ON CONFLICT(name) DO NOTHING").bind(JSON.stringify(fresh)).run()
      keys = JSON.parse((await db.prepare("SELECT value FROM app_secrets WHERE name='vapid'").bind().first()).value)
    }
    return keys
  }
  return {
    async publicKey() { return (await vapid()).publicKey },
    async subscribe(student, subscription) {
      const endpoint = String(subscription?.endpoint || '')
      const { p256dh, auth } = subscription?.keys || {}
      let host
      try { host = new URL(endpoint).hostname } catch {}
      if (!endpoint.startsWith('https://') || endpoint.length > 1000 || !host || typeof p256dh !== 'string' || typeof auth !== 'string' || p256dh.length > 200 || auth.length > 100) {
        throw Object.assign(new Error('Invalid push subscription.'), { status: 400 })
      }
      await db.prepare(`INSERT INTO push_subscriptions(endpoint,student,p256dh,auth) VALUES (?,?,?,?)
        ON CONFLICT(endpoint) DO UPDATE SET student=excluded.student, p256dh=excluded.p256dh, auth=excluded.auth`).bind(endpoint, student, p256dh, auth).run()
    },
    async unsubscribe(student, endpoint) {
      await db.prepare('DELETE FROM push_subscriptions WHERE endpoint=? AND student=?').bind(String(endpoint || ''), student).run()
    },
    // payload: { title, body, url, tag }. Failures never block the request that triggered them.
    async send(students, payload) {
      const ids = [...new Set(students)].filter(Boolean)
      if (!ids.length) return 0
      const { results } = await db.prepare('SELECT endpoint,p256dh,auth FROM push_subscriptions WHERE student=ANY(?::text[])').bind(ids).all()
      if (!results.length) return 0
      const { publicKey, privateKey } = await vapid()
      const body = JSON.stringify({ title: String(payload.title || 'Campus Commons').slice(0, 80), body: String(payload.body || '').slice(0, 180),
        url: String(payload.url || '/').startsWith('/') ? String(payload.url || '/') : '/', tag: String(payload.tag || '').slice(0, 64) })
      let sent = 0
      await Promise.all(results.map(async row => {
        try {
          await sender({ endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } }, body,
            { vapidDetails: { subject, publicKey, privateKey }, TTL: 60 * 60 * 24, timeout: 8000 })
          sent++
        } catch (error) {
          if ([404, 410].includes(error?.statusCode)) await db.prepare('DELETE FROM push_subscriptions WHERE endpoint=?').bind(row.endpoint).run()
        }
      }))
      return sent
    },
  }
}

const updateText = {
  connection_request: label => `${label} wants to connect with you`,
  connection_accepted: label => `${label} accepted your connection request`,
  team_join: label => `New request to join ${label}`,
  team_invite: label => `You're invited to join ${label}`,
  team_accepted: label => `Your team request for ${label} was accepted`,
  team_declined: label => `Your team request for ${label} was declined`,
  team_removed: label => `You were removed from ${label}`,
}
// A short, human summary of a student's newest unread update.
export async function notificationSummary(db, student) {
  const latest = await db.prepare(`SELECT n.kind, CASE WHEN n.kind LIKE 'team_%' THEN t.title ELSE p.name END AS label,
      (SELECT COUNT(*)::int FROM notifications WHERE student=? AND seen=0) AS unread
    FROM notifications n LEFT JOIN teams t ON t.id=n.subject LEFT JOIN profiles p ON p.id=n.subject
    WHERE n.student=? AND n.seen=0 ORDER BY n.id DESC LIMIT 1`).bind(student, student).first()
  if (!latest) return null
  const describe = updateText[latest.kind]
  const body = describe && latest.label ? describe(latest.label) + (latest.unread > 1 ? ` (+${latest.unread - 1} more)` : '')
    : `You have ${latest.unread} new ${latest.unread === 1 ? 'update' : 'updates'}`
  return { title: 'Campus Commons', body, url: '/?page=notifications', tag: 'updates' }
}
