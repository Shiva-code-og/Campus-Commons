// Energy circuits and command blocks, with no graphics, so the rules can be tested in Node.
//
// The circuit is an educational picture of "running a command": the command platform is the power
// source, wires carry the command, the RUN lever is the Enter key, and the station executes it.
// Real Git has no circuits; this only shows that a command must be complete and must reach Git to run.

export const DIRS = [[0, -1, 'n'], [1, 0, 'e'], [0, 1, 's'], [-1, 0, 'w']]
const key = (i, j) => i + ',' + j

// Pieces: { type: 'source' | 'target' | 'wire', fixed?: boolean }
export class Circuit {
  constructor(width, height) {
    this.width = width
    this.height = height
    this.cells = new Map()
  }
  inside(i, j) { return i >= 0 && j >= 0 && i < this.width && j < this.height }
  get(i, j) { return this.cells.get(key(i, j)) || null }
  set(i, j, piece) {
    if (!this.inside(i, j) || this.get(i, j)?.fixed) return false
    this.cells.set(key(i, j), piece)
    return true
  }
  remove(i, j) {
    const piece = this.get(i, j)
    if (!piece || piece.fixed) return false
    this.cells.delete(key(i, j))
    return true
  }
  // Every piece links to every neighbouring piece, like a wire bending to meet its neighbours.
  links(i, j) {
    if (!this.get(i, j)) return []
    return DIRS.filter(([di, dj]) => this.get(i + di, j + dj)).map(([, , name]) => name)
  }
  // The drawn shape of a wire follows its links: straight, corner, T-junction, cross, end or lone dot.
  shape(i, j) {
    const links = this.links(i, j)
    if (links.length === 4) return 'cross'
    if (links.length === 3) return 't'
    if (links.length === 2) return (links.includes('n') && links.includes('s')) || (links.includes('e') && links.includes('w')) ? 'straight' : 'corner'
    return links.length === 1 ? 'end' : 'dot'
  }
  // Power spreads from the source through connected wires. The station's input port is the end of the line.
  power(armed = true) {
    const powered = new Set(), parent = new Map(), queue = []
    if (!armed) return { powered, parent }
    for (const [k, piece] of this.cells) if (piece.type === 'source') { powered.add(k); queue.push(k) }
    while (queue.length) {
      const current = queue.shift()
      if (this.cells.get(current).type === 'target') continue
      const [i, j] = current.split(',').map(Number)
      for (const [di, dj] of DIRS) {
        const next = key(i + di, j + dj)
        if (!this.cells.has(next) || powered.has(next)) continue
        powered.add(next)
        parent.set(next, current)
        queue.push(next)
      }
    }
    return { powered, parent }
  }
  // The shortest powered route from the source to the target, as [[i, j], ...], or null if it doesn't connect.
  route(armed = true) {
    const { powered, parent } = this.power(armed)
    const target = [...this.cells].find(([k, piece]) => piece.type === 'target' && powered.has(k))
    if (!target) return null
    const path = []
    for (let k = target[0]; k; k = parent.get(k)) path.unshift(k.split(',').map(Number))
    return path
  }
  connected() { return Boolean(this.route(true)) }
}

// Splits a command line the way the Git engine does: quoted strings stay together.
export function tokenize(line) {
  const tokens = [], pattern = /"([^"]*)"|'([^']*)'|(>>|>)|(\S+)/g
  let match
  while ((match = pattern.exec(line))) tokens.push(match[1] !== undefined ? { value: match[1] } : match[2] !== undefined ? { value: match[2] } : match[3] ?? match[4])
  return tokens
}

const SUBCOMMANDS = new Set(['config', 'init', 'status', 'add', 'commit', 'log', 'diff', 'restore', 'branch', 'switch', 'checkout', 'merge', 'remote', 'push', 'pull', 'fetch', 'clone', 'echo', 'cat', 'ls', 'touch', 'rm', 'reset', 'revert'])

// The block for one word of a command: its colour (kind) says what role the word plays.
export function blockFor(token) {
  if (typeof token === 'object') return { id: 'value', label: '"value"', kind: 'value', value: token.value }
  const kind = token === 'git' ? 'git' : SUBCOMMANDS.has(token) ? 'sub' : token.startsWith('-') || token === '>' || token === '>>' ? 'flag'
    : /^user\./.test(token) ? 'key' : /\.[a-z]+$|^\.$/i.test(token) ? 'file' : 'word'
  return { id: 'w:' + token, label: token, kind, token }
}

export const WIRE = { id: 'wire', label: 'wire', kind: 'wire' }

// The hotbar for a set of command lines: every distinct word once, one value block (pre-filled with the
// first quoted text), and a wire last. Number keys reach the first 12 slots; the mouse wheel reaches all.
export function paletteFor(lines) {
  const items = [], seen = new Set()
  for (const line of lines) for (const token of tokenize(line)) {
    const item = blockFor(token)
    if (seen.has(item.id)) continue
    seen.add(item.id)
    items.push(item)
  }
  const ordered = [...items.filter(item => item.id !== 'value'), ...items.filter(item => item.id === 'value')]
  return [...ordered, WIRE]
}

// Reads the platform left to right into one command line. Slots are { label, token?, value? , id } or null.
export function readCommand(slots) {
  const filled = slots.map((slot, index) => slot ? index : -1).filter(index => index >= 0)
  if (!filled.length) return { ok: false, text: '', error: 'The platform is empty. Place command blocks on it, starting with git.' }
  const first = filled[0], last = filled[filled.length - 1]
  const words = slots.slice(first, last + 1).map(slot => !slot ? '▢' : slot.id === 'value' ? `"${slot.value || ''}"` : slot.token)
  const text = words.join(' ')
  if (last - first + 1 !== filled.length) return { ok: false, text, error: 'There is a gap between the blocks. A command is read left to right, with no holes.' }
  const head = slots[first].token
  if (head !== 'git' && !['echo', 'cat', 'ls', 'touch', 'rm'].includes(head)) return { ok: false, text, error: 'Start with git (or a shell word like echo).' }
  const empty = slots.slice(first, last + 1).find(slot => slot.id === 'value' && !String(slot.value || '').trim())
  if (empty) return { ok: false, text, error: 'A value block is empty. Look at it and press E to type a value.' }
  return { ok: true, text }
}
