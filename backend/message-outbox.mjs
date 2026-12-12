export const outboxChannel = prefix => (prefix || 'campus') + ':message-outbox'

export async function drainMessageOutbox(db, publish) {
  return db.transaction(async tx => {
    const pending = await tx.prepare(`SELECT o.message,m.thread FROM message_outbox o JOIN messages m ON m.id=o.message
      ORDER BY o.message LIMIT 30 FOR UPDATE OF o SKIP LOCKED`).bind().all()
    for (const event of pending.results) {
      const [kind, target, peer] = event.thread.split(':')
      const recipients = kind === 'channel'
        ? (await tx.prepare('SELECT student FROM workspace_channel_readers WHERE channel=?').bind(target).all()).results.map(row => row.student)
        : kind === 'team'
        ? (await tx.prepare('SELECT student FROM team_members WHERE team=?').bind(target).all()).results.map(row => row.student)
        : [target, peer]
      if (recipients.length) await publish(recipients)
      await tx.prepare('DELETE FROM message_outbox WHERE message=?').bind(event.message).run()
    }
    return pending.results.length
  })
}
