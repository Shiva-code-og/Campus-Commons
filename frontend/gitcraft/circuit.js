// Energy circuits and command blocks, with no graphics, so the rules can be tested in Node.
//
// The circuit is an educational picture of "running a command": the command platform is the power
// source, wires carry the command, a lever is the Enter key, and the machine at the end executes it.
// Real Git has no circuits; this only shows that a command must be complete and must reach Git to run.

export const DIRS = [[0, -1, 'n'], [1, 0, 'e'], [0, 1, 's'], [-1, 0, 'w']]
const key = (i, j) => i + ',' + j

// Pieces: { type: 'source' | 'target' | 'wire' | 'switch', on?: boolean, fixed?: boolean }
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
  toggle(i, j) {
    const piece = this.get(i, j)
    if (piece?.type !== 'switch') return null
    piece.on = !piece.on
    return piece.on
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
  // Power spreads from armed sources through wires and switched-on levers.
  // A lever that is off still receives power (it glows at its input) but does not pass it on.
  power(armed = true) {
    const powered = new Set(), parent = new Map(), queue = []
    if (!armed) return { powered, parent }
    for (const [k, piece] of this.cells) if (piece.type === 'source') { powered.add(k); queue.push(k) }
    while (queue.length) {
      const current = queue.shift()
      const piece = this.cells.get(current)
      if (piece.type === 'switch' && !piece.on) continue
      if (piece.type === 'target') continue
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
  // The shortest powered route from a source to the target, as [[i, j], ...], or null if it doesn't connect.
  route(armed = true) {
    const { powered, parent } = this.power(armed)
    const target = [...this.cells].find(([k, piece]) => piece.type === 'target' && powered.has(k))
    if (!target) return null
    const path = []
    for (let k = target[0]; k; k = parent.get(k)) path.unshift(k.split(',').map(Number))
    return path
  }
}

// Command blocks. Each item can go in the hotbar; tokens go on the command platform.
export const ITEMS = [
  { id: 'git', label: 'git', kind: 'git', token: 'git' },
  { id: 'config', label: 'config', kind: 'sub', token: 'config' },
  { id: 'global', label: '--global', kind: 'flag', token: '--global' },
  { id: 'name', label: 'user.name', kind: 'key', token: 'user.name' },
  { id: 'email', label: 'user.email', kind: 'key', token: 'user.email' },
  { id: 'value', label: '"value"', kind: 'value', token: 'value' },
  { id: 'wire', label: 'wire', kind: 'wire' },
  { id: 'switch', label: 'lever', kind: 'switch' },
  { id: 'list', label: '--list', kind: 'locked', token: '--list' },
]

// Reads the platform left to right into one command line. Slots are { item, value } or null.
export function readCommand(slots) {
  const filled = slots.map((slot, index) => slot ? index : -1).filter(index => index >= 0)
  if (!filled.length) return { ok: false, text: '', error: 'The platform is empty. Place command blocks on it, starting with git.' }
  const first = filled[0], last = filled[filled.length - 1]
  const words = slots.slice(first, last + 1).map(slot => !slot ? '▢' : slot.item === 'value' ? `"${slot.value || ''}"` : ITEMS.find(item => item.id === slot.item).token)
  const text = words.join(' ')
  if (last - first + 1 !== filled.length) return { ok: false, text, error: 'There is a gap between the blocks. A command is read left to right, with no holes.' }
  if (slots[first].item !== 'git') return { ok: false, text, error: 'Every Git command starts with the word git.' }
  const empty = slots.slice(first, last + 1).find(slot => slot.item === 'value' && !String(slot.value || '').trim())
  if (empty) return { ok: false, text, error: 'A value block is empty. Look at it and press E to type a value.' }
  return { ok: true, text }
}
