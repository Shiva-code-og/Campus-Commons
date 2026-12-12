export function aiDrafts() {
  const jobs = new Map()
  let active = 0
  const timeout = 5 * 60_000
  function purge() {
    const now = Date.now()
    for (const [id, job] of jobs) if (job.expires <= now) jobs.delete(id)
  }
  setInterval(purge, 60_000).unref()
  return {
    forSession(session, student) {
      return {
        start(work) {
          purge()
          if (active >= 4 || jobs.size >= 256 || [...jobs.values()].some(job => job.session === session && job.state === 'processing')) return null
          const id = crypto.randomUUID()
          const job = { session, student, state: 'processing', expires: Date.now() + timeout }
          jobs.set(id, job)
          active++
          Promise.resolve().then(work).then(draft => {
            job.state = 'completed'
            job.draft = draft
          }, () => {
            job.state = 'failed'
          }).finally(() => { active-- })
          return id
        },
        get(id) {
          purge()
          const job = jobs.get(id)
          if (job?.session !== session) return null
          return { state: job.state, draft: job.draft }
        },
        clear() {
          for (const [id, job] of jobs) if (job.session === session) jobs.delete(id)
        },
      }
    },
    clearStudent(student) {
      for (const [id, job] of jobs) if (job.student === student) jobs.delete(id)
    },
  }
}
