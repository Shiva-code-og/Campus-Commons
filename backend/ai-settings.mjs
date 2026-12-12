export function createAiSettings(model, clock = Date.now) {
  const sessions = new Map()
  const lifetime = 12 * 60 * 60 * 1000
  const hourlyLimit = 30
  if (!/^[a-z0-9.-]{1,80}$/i.test(model)) throw new Error('Invalid Gemini model configuration.')

  function active(session) {
    const entry = sessions.get(session)
    if (entry && entry.expires <= clock()) sessions.delete(session)
    else return entry
  }
  function forSession(session, student) {
    return {
      status() { return { connected: Boolean(active(session)?.key), provider: 'Gemini', model } },
      async connect(key) {
        if (!/^[A-Za-z0-9_.-]{20,200}$/.test(key)) return { status: 400, error: 'Enter a Gemini API key from Google AI Studio.' }
        const previous = active(session)
        if (previous?.checking) return { status: 409, error: 'A key check is already running.' }
        for (const id of sessions.keys()) active(id)
        if (!previous && sessions.size >= 512) return { status: 503, error: 'AI settings are busy. Try again later.' }
        const entry = { ...previous, student, expires: clock() + lifetime, checking: true }
        sessions.set(session, entry)
        try {
          const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model, {
            headers: { 'x-goog-api-key': key }, redirect: 'error', signal: AbortSignal.timeout(8000),
          })
          if ([400,401,403,404].includes(response.status)) return { status: 400, error: 'Google did not accept this key for the configured Gemini model.' }
          if (!response.ok) return { status: 502, error: 'Google could not verify the key. Try again later.' }
          const metadata = await response.json()
          if (!metadata.supportedGenerationMethods?.includes('generateContent')) return { status: 400, error: 'This model does not support text generation.' }
          if (sessions.get(session) !== entry) return { status: 409, error: 'The connection was removed before verification finished.' }
          entry.key = key
          return { status: 200, connected: true, provider: 'Gemini', model }
        } catch {
          return { status: 502, error: 'Google could not verify the key. Try again later.' }
        } finally {
          entry.checking = false
          if (!entry.key && sessions.get(session) === entry) sessions.delete(session)
        }
      },
      clear() { sessions.delete(session) },
      environment() {
        const entry = active(session)
        if (!entry?.key) return {}
        return {
          GEMINI_API_KEY: entry.key,
          GEMINI_MODEL: model,
          GEMINI_FETCH(url, options) {
            if (active(session) !== entry || entry.used >= hourlyLimit && clock() < entry.windowEnds) {
              throw new Error('Gemini session or quota unavailable.')
            }
            if (!entry.windowEnds || clock() >= entry.windowEnds) {
              entry.windowEnds = clock() + 60 * 60 * 1000
              entry.used = 0
            }
            entry.used++
            return fetch(url, { ...options, redirect: 'error' })
          },
        }
      },
    }
  }
  const cleanup = setInterval(() => { for (const id of sessions.keys()) active(id) }, 60_000)
  cleanup.unref()
  return {
    forSession,
    clearStudent(student) {
      for (const [session, entry] of sessions) if (entry.student === student) sessions.delete(session)
    },
    close: () => { clearInterval(cleanup); sessions.clear() },
  }
}
