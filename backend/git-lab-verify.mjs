// Server-side check that a level was really finished: replay the student's commands on the same simulated
// Git engine the games use, and accept the level only if the replay completes it. Nothing touches real Git.
let engine
try { engine = (await import('../frontend/git-lab-client.js')).gitQuest }
catch { engine = (await import('../frontend/dist/git-lab-client.js')).gitQuest } // container images keep only the built copy

export const MAX_COMMANDS = 200
export const MAX_LINE = 300

export function verifyLevel(levelId, commands) {
  const level = engine.LEVELS.find(item => item.id === levelId)
  if (!level || !Array.isArray(commands) || !commands.length || commands.length > MAX_COMMANDS) return false
  const state = level.start()
  let step = 0
  for (const raw of commands) {
    if (typeof raw !== 'string' || raw.length > MAX_LINE) return false
    const line = raw.trim()
    if (!line) continue
    try { engine.run(state, line) } catch { return false }
    if (level.type === 'lesson' && step < level.steps.length && level.steps[step].check(state, line)) step++
  }
  return engine.levelDone(level, state, step)
}
