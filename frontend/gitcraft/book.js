// The guide book: what the current task means, word by word, how to do it with blocks or the terminal,
// and the solution when a student is stuck. It also holds the Reality Garden experiments.
import { tokenize } from './circuit.js'
import { fileOf, ZONE } from './garden.js'

export const GLOSSARY = {
  git: 'The Git program. Every Git command starts with it.',
  config: 'Change a Git setting.',
  '--global': 'For every project on this computer, not just this one.',
  'user.name': 'The author name stamped on every commit you make.',
  'user.email': 'The author email. Use your GitHub email so GitHub links commits to you.',
  init: 'Turn this folder into a repository (creates the hidden .git folder).',
  status: 'Show what changed and what is staged.',
  add: 'Copy changes into the staging area (the next commit).',
  '.': 'Everything in this folder.',
  commit: 'Save everything in the staging area as a snapshot.',
  '-m': 'The next value is the commit message.',
  '-am': 'Stage every tracked change and commit, with the next value as the message.',
  log: 'List the commits, newest first.',
  '--oneline': 'One short line per commit.',
  diff: 'Show exactly which lines changed.',
  restore: 'Put a file back the way it was in the last save.',
  '--staged': 'Work on the staging area instead of your folder.',
  branch: 'Create or list branches (separate lines of work).',
  switch: 'Move to another branch. Your files change to match it.',
  checkout: 'The older way to switch branches.',
  '-c': 'Create the branch, then switch to it.',
  merge: 'Bring another branch\'s commits into this one.',
  remote: 'Manage the online copies of this repository.',
  origin: 'The usual name for the copy on GitHub.',
  push: 'Upload your commits to the remote (GitHub).',
  pull: 'Download new commits from the remote and merge them in.',
  fetch: 'Download new commits without merging them.',
  '-u': 'Remember this remote branch, so later you can just type git push.',
  main: 'The main branch, where finished work lives.',
  echo: 'Print text. With > or >> it writes that text into a file.',
  '>': 'Write into a file, replacing what was there.',
  '>>': 'Add to the end of a file.',
  cat: 'Show what is inside a file.',
  ls: 'List the files in this folder.',
}
export const meaning = word => typeof word === 'object' ? 'Your own text, in quotes (a message, a name, file content…).'
  : GLOSSARY[word] || (/\.[a-z]+$/i.test(word) ? 'A file name.' : /^https?:/.test(word) ? 'The web address of the remote.' : 'A name you choose (a branch or remote).')

export function explainLine(line) {
  return tokenize(line).map(word => ({ word: typeof word === 'object' ? `"${word.value}"` : word, meaning: meaning(word) }))
}

// The book for a lab level.
export function labBook(level, step, finished, worldIndex) {
  const lesson = level.type === 'lesson'
  const lines = lesson ? level.steps.map(s => s.try) : level.solution
  return {
    kind: level.type, world: `World ${worldIndex + 1} · ${level.world.title}`, title: level.title,
    intro: lesson ? [level.what, level.under] : [level.story, 'The big screen (G) shows your tree beside the goal. You win when they match: any route works.'],
    current: lesson && step < level.steps.length ? { command: level.steps[step].try, words: explainLine(level.steps[step].try) } : null,
    steps: lesson ? level.steps.map((s, i) => ({ command: s.try, done: i < step, current: i === step })) : [],
    solution: lines, finished,
    how: [
      'Pick a block with the number keys (or the mouse wheel) and left-click a socket on the platform to place it. Right-click removes.',
      'Put the words left to right, exactly like the command. A "value" block carries quoted text: look at it and press E to edit it.',
      'The circuit floor must connect the platform to the station: if the hologram says there is a gap, place a wire there (once).',
      'Pull the RUN lever (E) to send the command to Git. Or skip the blocks: press T and type the command.',
    ],
  }
}

// The Reality Garden experiments. Each check sees the state before and after a command or a build.
export const GARDEN_QUESTS = [
  { id: 'build', title: 'Build something and save it',
    how: ['Pick a block (keys 2–9) and left-click inside the stone border to build. Right-click breaks.', 'git add .', 'git commit -m "My first build"'],
    check: (state, prev) => Object.keys(state.commits).length > Object.keys(prev.commits).length },
  { id: 'branch', title: 'Open a parallel reality',
    how: ['git switch -c winter', 'Change the world: put snow on the ground, break the flowers…', 'git add .', 'git commit -m "Winter"'],
    check: state => state.branches.winter && state.branches.main && state.branches.winter !== state.branches.main },
  { id: 'shift', title: 'Shift between realities',
    how: ['git switch main (watch winter disappear)', 'git switch winter (and come back)'],
    // Only a switch between two realities that both exist counts (creating winter with -c does not).
    check: (state, prev, line) => /^git (switch|checkout) (?!-c|-b)/.test(line || '') && prev.branches.winter && prev.branches.winter !== prev.branches.main && prev.head !== state.head },
  { id: 'merge', title: 'Merge two realities',
    how: ['git switch main', 'Build one more thing on main and commit it', 'git merge winter: both worlds become one'],
    check: state => Object.values(state.commits).some(commit => commit.parents.length > 1) },
  { id: 'undo', title: 'Break something, then undo it',
    how: ['Break a few saved blocks (right-click)', 'git restore .', 'Everything you saved comes back; new unsaved blocks stay.'],
    check: (state, prev, line) => /^git restore/.test(line || '') && Object.keys(state.files).length > Object.keys(prev.files).length },
]

export function gardenBook(done) {
  return {
    kind: 'garden', world: 'Outside the lab', title: 'The Reality Garden',
    intro: ['Out here, the land itself is a Git repository. Every block inside the stone border is a file (its name is its position, like ' + fileOf(0, 0, ZONE.z0) + ').',
      'Building and breaking edits files. git commit saves the world. git switch moves you to a parallel world. git merge combines two worlds. If both changed the same spot, it glows red: that is a merge conflict. Place the block you want there, then git add . and git commit.'],
    quests: GARDEN_QUESTS.map(q => ({ title: q.title, how: q.how, done: done.has(q.id) })),
    how: ['Keys 2–9 pick a building block, left-click builds, right-click breaks.', 'T opens the terminal: every Git command works here.', 'G shows the big screen: the world\'s commit graph.', 'Walk through the glowing gate to go back to the lab.'],
  }
}
