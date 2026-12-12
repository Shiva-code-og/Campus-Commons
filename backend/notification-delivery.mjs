const hour = "EXTRACT(HOUR FROM now() AT TIME ZONE 'UTC')"
const outsideQuietHours = `(quiet_start IS NULL OR CASE WHEN quiet_start < quiet_end
  THEN ${hour} < quiet_start OR ${hour} >= quiet_end
  ELSE ${hour} >= quiet_end AND ${hour} < quiet_start END)`
const day = "(now() AT TIME ZONE 'UTC')::date"

export async function deliverInstant(db, ids, emit) {
  if (!ids.length) return
  const { results } = await db.prepare(`SELECT id FROM unnest(?::text[]) AS ids(id)
    LEFT JOIN notification_delivery p ON p.student=id
    WHERE COALESCE(p.mode, 'instant')='instant' AND ${outsideQuietHours}`).bind(ids).all()
  if (results.length) emit(results.map(row => row.id), 'notifications')
}

export async function deliverDigests(db, emit) {
  return db.transaction(async tx => {
    const { results } = await tx.prepare(`SELECT p.student FROM notification_delivery p
      WHERE p.mode='daily' AND (p.last_digest IS NULL OR p.last_digest<${day}) AND ${outsideQuietHours}
      AND EXISTS(SELECT 1 FROM notifications n WHERE n.student=p.student AND n.seen=0)
      ORDER BY p.student LIMIT 100 FOR UPDATE OF p SKIP LOCKED`).bind().all()
    if (!results.length) return
    const ids = results.map(row => row.student)
    await emit(ids, 'notification-digest')
    await tx.prepare(`UPDATE notification_delivery SET last_digest=${day} WHERE student=ANY(?::text[])`).bind(ids).run()
  })
}
