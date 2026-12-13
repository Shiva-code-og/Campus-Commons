// Git Lab: "Git Quest" (a safe, simulated terminal that teaches Git) and an optional real Git + GitHub setup guide.

// ---------------------------------------------------------------------------------------------------------------
// Simulated Git. Everything lives in memory; nothing touches the student's computer.
// ---------------------------------------------------------------------------------------------------------------
const clone = value => JSON.parse(JSON.stringify(value))
const shortId = () => Math.random().toString(16).slice(2, 9).padEnd(7, '0')

function freshRepo() {
  return {
    config: {}, initialized: false, files: {}, index: {}, commits: {}, branches: {}, head: 'main',
    remotes: {}, remote: { branches: {} }, merging: null, used: [],
  }
}

class Git {
  constructor(state) { this.s = state }
  get initialized() { return this.s.initialized }
  headId(branch = this.s.head) { return this.s.branches[branch] ?? null }
  tree(id) { return id ? this.s.commits[id].tree : {} }
  headTree() { return this.tree(this.headId()) }
  ancestors(id) {
    const seen = new Set(), stack = id ? [id] : []
    while (stack.length) { const next = stack.pop(); if (seen.has(next)) continue; seen.add(next); stack.push(...this.s.commits[next].parents) }
    return seen
  }
  contains(ancestor, descendant) { return !ancestor || this.ancestors(descendant).has(ancestor) }
  mergeBase(a, b) {
    const left = this.ancestors(a)
    const queue = [b]
    while (queue.length) { const id = queue.shift(); if (left.has(id)) return id; queue.push(...this.s.commits[id].parents) }
    return null
  }
  commit(message, parents, tree, author = this.s.config.name) {
    const id = shortId()
    this.s.commits[id] = { id, message, parents, tree: clone(tree), author }
    return id
  }
  status() {
    const head = this.headTree(), index = this.s.index, files = this.s.files
    const staged = [], unstaged = [], untracked = []
    for (const name of new Set([...Object.keys(head), ...Object.keys(index)])) {
      if (!(name in index)) staged.push(['deleted', name])
      else if (!(name in head)) staged.push(['new file', name])
      else if (head[name] !== index[name]) staged.push(['modified', name])
    }
    for (const name of Object.keys(index)) {
      if (!(name in files)) unstaged.push(['deleted', name])
      else if (files[name] !== index[name]) unstaged.push(['modified', name])
    }
    for (const name of Object.keys(files)) if (!(name in index)) untracked.push(name)
    return { staged, unstaged, untracked, clean: !staged.length && !unstaged.length && !untracked.length }
  }
  checkoutTree(tree) { this.s.files = clone(tree); this.s.index = clone(tree) }
  mergeTrees(base, ours, theirs) {
    const result = {}, conflicts = []
    for (const name of new Set([...Object.keys(base), ...Object.keys(ours), ...Object.keys(theirs)])) {
      const [b, o, t] = [base[name], ours[name], theirs[name]]
      if (o === t) { if (o !== undefined) result[name] = o }
      else if (b === o) { if (t !== undefined) result[name] = t }
      else if (b === t) { if (o !== undefined) result[name] = o }
      else {
        conflicts.push(name)
        result[name] = `<<<<<<< HEAD\n${o ?? ''}\n=======\n${t ?? ''}\n>>>>>>> incoming`
      }
    }
    return { result, conflicts }
  }
}

const tokenize = line => {
  const tokens = [], pattern = /"([^"]*)"|'([^']*)'|(>>|>)|(\S+)/g
  let match
  while ((match = pattern.exec(line))) tokens.push(match[1] ?? match[2] ?? match[3] ?? match[4])
  return tokens
}

function run(state, line) {
  const git = new Git(state)
  const tokens = tokenize(line.trim())
  if (!tokens.length) return ''
  const [command, ...args] = tokens
  const notRepo = 'fatal: not a git repository (or any of the parent directories): .git'
  const write = (name, text, append) => { state.files[name] = append && state.files[name] ? state.files[name] + '\n' + text : text }

  // A few shell basics, so the game feels like a real terminal.
  if (command === 'clear') return { clear: true }
  if (command === 'help') return HELP
  if (command === 'ls') return Object.keys(state.files).sort().join('  ') || ''
  if (command === 'pwd') return '/home/student/project'
  if (command === 'cat') return args[0] in state.files ? state.files[args[0]] : `cat: ${args[0] || ''}: No such file or directory`
  if (command === 'touch') { for (const name of args) if (!(name in state.files)) state.files[name] = ''; return '' }
  if (command === 'rm') { for (const name of args) delete state.files[name]; return '' }
  if (command === 'echo') {
    const arrow = args.findIndex(token => token === '>' || token === '>>')
    if (arrow < 0) return args.join(' ')
    if (!args[arrow + 1]) return 'bash: syntax error: expected a file name after >'
    write(args[arrow + 1], args.slice(0, arrow).join(' '), args[arrow] === '>>')
    return ''
  }
  if (command !== 'git') return `${command}: command not found. Type "help" to see what you can use.`

  const [sub, ...rest] = args
  state.used.push(sub)
  if (!sub || sub === 'help') return HELP
  if (sub === '--version') return 'git version 2.47.1 (Git Quest)'

  if (sub === 'config') {
    const keys = rest.filter(token => token !== '--global')
    if (keys[0] === '--list' || keys[0] === '-l') return Object.entries(state.config).map(([key, value]) => `user.${key}=${value}`).join('\n')
    const key = { 'user.name': 'name', 'user.email': 'email' }[keys[0]]
    if (!key) return 'Try: git config --global user.name "Your Name"'
    if (keys.length === 1) return state.config[key] || ''
    state.config[key] = keys.slice(1).join(' ')
    return ''
  }
  if (sub === 'init') {
    const fresh = !state.initialized
    state.initialized = true
    if (fresh) { state.branches = { main: null }; state.head = 'main' }
    return `${fresh ? 'Initialized empty' : 'Reinitialized existing'} Git repository in /home/student/project/.git/`
  }
  if (sub === 'clone') return 'In Git Quest your project is already here. In real life, git clone copies a repository from GitHub to your computer.'
  if (!state.initialized) return notRepo

  if (sub === 'status') {
    const { staged, unstaged, untracked, clean } = git.status()
    const lines = [`On branch ${state.head}`]
    const upstream = state.remote.branches[state.head]
    if (state.remotes.origin && upstream !== undefined) {
      const local = git.headId()
      if (local === upstream) lines.push(`Your branch is up to date with 'origin/${state.head}'.`)
      else if (git.contains(upstream, local)) lines.push(`Your branch is ahead of 'origin/${state.head}'. (use "git push" to publish your local commits)`)
      else if (git.contains(local, upstream)) lines.push(`Your branch is behind 'origin/${state.head}'. (use "git pull" to update your local branch)`)
      else lines.push(`Your branch and 'origin/${state.head}' have diverged. (use "git pull" to combine them)`)
    }
    if (state.merging) lines.push('You have unmerged paths. (fix conflicts, then "git add" and "git commit")')
    if (!git.headId()) lines.push('\nNo commits yet')
    if (staged.length) lines.push('\nChanges to be committed:', ...staged.map(([kind, name]) => `\t<g>${kind}:   ${name}</g>`))
    if (unstaged.length) lines.push('\nChanges not staged for commit:  (use "git add <file>..." to stage)', ...unstaged.map(([kind, name]) => `\t<r>${kind}:   ${name}</r>`))
    if (untracked.length) lines.push('\nUntracked files:  (use "git add <file>..." to include in what will be committed)', ...untracked.map(name => `\t<r>${name}</r>`))
    if (clean) lines.push('\nnothing to commit, working tree clean')
    return lines.join('\n')
  }
  if (sub === 'add') {
    if (!rest.length) return 'Nothing specified, nothing added. Maybe you wanted to say "git add ."?'
    const all = rest.includes('.') || rest.includes('-A') || rest.includes('--all')
    const names = all ? [...new Set([...Object.keys(state.files), ...Object.keys(state.index)])] : rest
    for (const name of names) {
      if (name in state.files) state.index[name] = state.files[name]
      else if (name in state.index) delete state.index[name]
      else return `fatal: pathspec '${name}' did not match any files`
    }
    return ''
  }
  if (sub === 'restore') {
    const staged = rest.includes('--staged')
    const named = rest.filter(token => !token.startsWith('--'))
    // "git restore ." means every tracked file (untracked files are left alone, as in real Git).
    const targets = named.includes('.') ? [...new Set([...Object.keys(state.index), ...Object.keys(git.headTree())])] : named
    for (const name of targets) {
      const head = git.headTree()
      if (staged) { if (name in head) state.index[name] = head[name]; else delete state.index[name] }
      else if (name in state.index) state.files[name] = state.index[name]
    }
    return ''
  }
  if (sub === 'diff') {
    const out = []
    for (const [name, content] of Object.entries(state.files)) {
      const before = state.index[name]
      if (before !== undefined && before !== content) out.push(`diff --git a/${name} b/${name}`, ...before.split('\n').map(line => `<r>-${line}</r>`), ...content.split('\n').map(line => `<g>+${line}</g>`))
    }
    return out.join('\n')
  }
  if (sub === 'commit') {
    if (!state.config.name || !state.config.email) return 'Author identity unknown\n\n*** Please tell me who you are.\n\n  git config --global user.name "Your Name"\n  git config --global user.email "you@example.com"'
    if (rest.includes('-a') || rest.includes('-am')) for (const name of Object.keys(state.index)) if (name in state.files) state.index[name] = state.files[name]
    const flag = rest.findIndex(token => token === '-m' || token === '-am')
    const message = flag >= 0 ? rest[flag + 1] : ''
    if (!message) return 'Aborting commit due to empty commit message. Use: git commit -m "describe your change"'
    if (Object.values(state.index).some(text => text.includes('<<<<<<<'))) return 'error: Committing is not possible because you have unmerged files.\nhint: Fix the conflict markers in the file, then "git add" it.'
    const { staged } = git.status()
    if (!staged.length && !state.merging) return `On branch ${state.head}\nnothing to commit, working tree clean`
    const parents = [git.headId(), ...(state.merging ? [state.merging.theirs] : [])].filter(Boolean)
    const id = git.commit(message, parents, state.index)
    state.branches[state.head] = id
    state.merging = null
    return `[${state.head}${parents.length ? '' : ' (root-commit)'} ${id}] ${message}\n ${staged.length || 1} file${staged.length === 1 ? '' : 's'} changed`
  }
  if (sub === 'log') {
    const lines = []
    let id = git.headId()
    if (!id) return `fatal: your current branch '${state.head}' does not have any commits yet`
    while (id) {
      const commit = state.commits[id]
      const labels = Object.entries(state.branches).filter(([, target]) => target === id).map(([name]) => name === state.head ? `HEAD -> ${name}` : name)
      if (state.remote.branches.main === id) labels.push('origin/main')
      lines.push(rest.includes('--oneline') ? `<y>${id}</y>${labels.length ? ` (${labels.join(', ')})` : ''} ${commit.message}`
        : `<y>commit ${id}</y>${labels.length ? ` (${labels.join(', ')})` : ''}\nAuthor: ${commit.author}\n\n    ${commit.message}\n`)
      id = commit.parents[0]
    }
    return lines.join('\n')
  }
  if (sub === 'branch') {
    const names = rest.filter(token => !token.startsWith('-'))
    if (rest.includes('-d') || rest.includes('-D')) {
      if (names[0] === state.head) return `error: Cannot delete branch '${names[0]}' checked out`
      if (!(names[0] in state.branches)) return `error: branch '${names[0]}' not found.`
      delete state.branches[names[0]]
      return `Deleted branch ${names[0]}.`
    }
    if (!names.length) return Object.keys(state.branches).map(name => name === state.head ? `<g>* ${name}</g>` : `  ${name}`).join('\n')
    if (!git.headId()) return `fatal: Not a valid object name: '${state.head}'. Make a commit first.`
    if (names[0] in state.branches) return `fatal: a branch named '${names[0]}' already exists`
    state.branches[names[0]] = git.headId()
    return ''
  }
  if (sub === 'switch' || sub === 'checkout') {
    const create = rest.includes('-c') || rest.includes('-b')
    const name = rest.filter(token => !token.startsWith('-'))[0]
    if (!name) return `fatal: missing branch name; try: git ${sub} ${create ? '' : '-c '}feature`
    if (create) {
      if (name in state.branches) return `fatal: a branch named '${name}' already exists`
      if (!git.headId()) return 'fatal: make your first commit before creating a branch'
      state.branches[name] = git.headId()
      state.head = name
      return `Switched to a new branch '${name}'`
    }
    if (!(name in state.branches)) return `fatal: invalid reference: ${name}\nhint: create it with "git switch -c ${name}"`
    const { staged, unstaged } = git.status()
    if (staged.length || unstaged.length) return 'error: Your local changes to the following files would be overwritten by checkout. Commit them first.'
    state.head = name
    git.checkoutTree(git.headTree())
    return `Switched to branch '${name}'`
  }
  const integrate = (theirs, label) => {
    const ours = git.headId()
    if (!theirs || git.contains(theirs, ours)) return 'Already up to date.'
    if (!ours || git.contains(ours, theirs)) {
      state.branches[state.head] = theirs
      git.checkoutTree(git.tree(theirs))
      return `Updating ${ours || '0000000'}..${theirs}\nFast-forward`
    }
    const { result, conflicts } = git.mergeTrees(git.tree(git.mergeBase(ours, theirs)), git.tree(ours), git.tree(theirs))
    if (conflicts.length) {
      state.files = clone(result)
      state.index = clone(git.headTree())
      for (const [name, text] of Object.entries(result)) if (!conflicts.includes(name)) state.index[name] = text
      state.merging = { theirs }
      return conflicts.map(name => `<r>CONFLICT (content): Merge conflict in ${name}</r>`).join('\n') + '\nAutomatic merge failed; fix conflicts and then commit the result.'
    }
    const id = git.commit(`Merge ${label}`, [ours, theirs], result)
    state.branches[state.head] = id
    git.checkoutTree(result)
    return `Merge made by the 'ort' strategy.`
  }
  if (sub === 'merge') {
    const name = rest[0]
    if (!name) return 'fatal: No remote for the current branch. Name the branch to merge: git merge feature'
    if (name === 'origin/main') return integrate(state.remote.branches.main, "remote-tracking branch 'origin/main'")
    if (!(name in state.branches)) return `merge: ${name} - not something we can merge`
    if (state.merging) return 'error: You have not concluded your merge. Fix conflicts and commit first.'
    return integrate(state.branches[name], `branch '${name}'`)
  }
  if (sub === 'remote') {
    if (rest[0] === 'add') {
      if (!rest[1] || !rest[2]) return 'usage: git remote add origin https://github.com/you/project.git'
      if (state.remotes[rest[1]]) return `error: remote ${rest[1]} already exists.`
      state.remotes[rest[1]] = rest[2]
      return ''
    }
    return Object.entries(state.remotes).flatMap(([name, url]) => rest.includes('-v') ? [`${name}\t${url} (fetch)`, `${name}\t${url} (push)`] : [name]).join('\n')
  }
  if (sub === 'push') {
    if (!state.remotes.origin) return "fatal: No configured push destination.\nAdd one with: git remote add origin <url>"
    const branch = rest.filter(token => !token.startsWith('-') && token !== 'origin')[0] || state.head
    const local = git.headId(branch), remote = state.remote.branches[branch]
    if (!local) return `error: src refspec ${branch} does not match any (make a commit first)`
    if (remote && !git.contains(remote, local)) return `<r> ! [rejected]        ${branch} -> ${branch} (fetch first)</r>\nerror: failed to push some refs\nhint: Updates were rejected because the remote contains work that you do not have locally.\nhint: Run "git pull" first, then push again.`
    if (remote === local) return 'Everything up-to-date'
    state.remote.branches[branch] = local
    return `To ${state.remotes.origin}\n   ${remote || '0000000'}..${local}  ${branch} -> ${branch}${rest.includes('-u') ? `\nbranch '${branch}' set up to track 'origin/${branch}'.` : ''}`
  }
  if (sub === 'pull' || sub === 'fetch') {
    if (!state.remotes.origin) return 'fatal: no remote named origin. Add it with: git remote add origin <url>'
    if (sub === 'fetch') return `From ${state.remotes.origin}\n * branch            main       -> origin/main`
    if (state.merging) return 'error: You have not concluded your merge. Fix conflicts and commit first.'
    const { staged, unstaged } = git.status()
    if (staged.length || unstaged.length) return 'error: Your local changes would be overwritten by merge. Commit them first.'
    return `From ${state.remotes.origin}\n` + integrate(state.remote.branches[state.head], `branch '${state.head}' of origin`)
  }
  if (sub === 'stash') return 'git stash saves unfinished work for later. It is not needed in Git Quest; commit instead.'
  return `git: '${sub}' is not a git command in Git Quest. Type "help" for the list.`
}

const HELP = `Commands you can use:
  git config --global user.name "Name"   set who you are
  git init                               start a repository
  git status                             what changed? (use it a lot!)
  git add <file> | git add .             stage changes
  git commit -m "message"                save a snapshot
  git log --oneline                      history
  git branch | git switch -c <name>      branches
  git switch <name>                      move between branches
  git merge <name>                       combine a branch into this one
  git remote add origin <url>            connect to GitHub
  git push -u origin main | git pull     share and receive work
  git diff | git restore <file>          see / undo changes
Shell: ls, cat <file>, touch <file>, echo "text" > <file>, echo "more" >> <file>, rm <file>, clear`

// ---------------------------------------------------------------------------------------------------------------
// Worlds and levels. Lessons teach one command at a time with guided steps; challenges show a goal tree to build.
// ---------------------------------------------------------------------------------------------------------------
function seeded(build) {
  const state = freshRepo()
  const git = new Git(state)
  state.config = { name: 'You', email: 'you@college.edu' }
  state.initialized = true
  state.branches = { main: null }
  const at = (tree, message, author = 'You', parent = git.headId()) => git.commit(message, parent ? [parent] : [], tree, author)
  build?.(state, git, at)
  return state
}
const script = (state, lines) => { for (const line of lines) run(state, line); return state }
const commitCount = (state, branch = 'main') => { let n = 0, id = state.branches[branch]; while (id) { n++; id = state.commits[id].parents[0] } return n }
const base = { 'README.md': '# Campus Project', 'index.html': '<h1>Hello</h1>' }
const withCommits = (count, extra) => seeded((state, git, at) => {
  let tree = { ...base }
  for (let i = 1; i <= count; i++) { tree = i === 1 ? tree : { ...tree, [`page${i}.html`]: `<p>Page ${i}</p>` }; state.branches.main = at(tree, i === 1 ? 'First commit' : `Add page ${i}`) }
  git.checkoutTree(tree)
  extra?.(state, git, at)
})
const diverged = () => withCommits(1, (state, git, at) => {
  const root = state.branches.main
  state.branches.feature = at({ ...base, 'about.html': '<p>About</p>' }, 'Add about page', 'You', root)
  state.branches.main = at({ ...base, 'contact.html': '<p>Contact</p>' }, 'Add contact page', 'You', root)
  git.checkoutTree(state.commits[state.branches.main].tree)
})
const conflictSetup = () => withCommits(1, (state, git, at) => {
  const root = state.branches.main
  state.branches.priya = at({ ...base, 'index.html': '<h1>Hello, Hyderabad!</h1>' }, 'Change heading', 'Priya', root)
  state.branches.main = at({ ...base, 'index.html': '<h1>Welcome, students!</h1>' }, 'Change heading', 'You', root)
  git.checkoutTree(state.commits[state.branches.main].tree)
})
const typed = pattern => (state, line) => pattern.test(line)

export const WORLDS = [
  { id: 'basics', emoji: '💾', title: 'Saving your work', blurb: 'config · init · status · add · commit', levels: [
    { id: 'l-config', type: 'lesson', title: 'Tell Git who you are', view: 'stage',
      command: 'git config --global user.name "Your Name"', what: 'Sets the name and email stamped on every commit you make.',
      under: 'Git saves them once in a settings file on your computer and uses them for every project.',
      start: () => { const s = freshRepo(); s.files = { 'index.html': '<h1>Hello</h1>' }; return s },
      steps: [
        { try: 'git config --global user.name "Your Name"', check: s => Boolean(s.config.name), explain: 'Git now knows your name. Use your real name: teammates see it in the history.' },
        { try: 'git config --global user.email "you@college.edu"', check: s => Boolean(s.config.email), explain: 'Use the same email as your GitHub account so GitHub links your commits to your profile.' },
      ] },
    { id: 'l-init', type: 'lesson', title: 'Start a repository', view: 'stage',
      command: 'git init', what: 'Turns an ordinary folder into a Git repository.',
      under: 'Git creates a hidden .git folder where all history will live, and an empty branch called main.',
      start: () => { const s = freshRepo(); s.config = { name: 'You', email: 'you@college.edu' }; s.files = { ...base }; return s },
      steps: [{ try: 'git init', check: s => s.initialized, explain: 'Your folder is now a repository. See the three areas: your folder, the staging area and the repository. Your files are "untracked": Git sees them but is not saving them yet.' }] },
    { id: 'l-add', type: 'lesson', title: 'Check and stage changes', view: 'stage',
      command: 'git status  ·  git add <file>', what: 'status shows what changed. add puts changes in the staging area: the list of what your next save will include.',
      under: 'Staging lets you choose exactly what goes into a commit, instead of saving everything at once.',
      start: () => seeded(state => { state.files = { ...base } }),
      steps: [
        { try: 'git status', check: typed(/^git status/), explain: 'Both files are untracked (red): new files Git is not saving yet.' },
        { try: 'git add README.md', check: s => 'README.md' in s.index, explain: 'README.md moved into the staging area. index.html is still only in your folder.' },
        { try: 'git add .', check: s => Object.keys(s.files).every(name => name in s.index), explain: 'The dot means "everything in this folder". Both files are staged and ready to save.' },
      ] },
    { id: 'l-commit', type: 'lesson', title: 'Save a snapshot', view: 'both',
      command: 'git commit -m "message"', what: 'Saves everything in the staging area as a commit: a permanent snapshot with your message.',
      under: 'Each commit stores a snapshot, the author, a message and a link to the commit before it. The branch label main moves forward to the newest commit.',
      start: () => seeded(state => { state.files = { ...base }; state.index = { ...base } }),
      steps: [
        { try: 'git commit -m "First commit"', check: s => commitCount(s) === 1, explain: 'Your first commit is the dot in the tree, with main and HEAD pointing at it. HEAD means "where you are now".' },
        { try: 'echo "Built by our team" >> README.md', check: s => s.files['README.md'] !== s.index['README.md'], explain: 'You edited README.md. It is now "modified".' },
        { try: 'git add README.md', check: s => s.files['README.md'] === s.index['README.md'], explain: 'The change is staged.' },
        { try: 'git commit -m "Update README"', check: s => commitCount(s) === 2, explain: 'A second dot is linked to the first. That line is your project\'s history.' },
      ] },
    { id: 'c-three', type: 'challenge', title: 'Challenge: three saves', view: 'both',
      story: 'Build a history of three commits on main. Create files (for example: echo "hi" > about.html), stage them and commit each time.',
      start: () => seeded(state => { state.files = { ...base } }),
      solution: ['git add .', 'git commit -m "First commit"', 'echo "<p>About</p>" > about.html', 'git add .', 'git commit -m "Add about"', 'echo "<p>Contact</p>" > contact.html', 'git add .', 'git commit -m "Add contact"'],
      requireClean: true },
  ] },
  { id: 'history', emoji: '🕰️', title: 'Looking back', blurb: 'log · diff · restore', levels: [
    { id: 'l-log', type: 'lesson', title: 'Read the history', view: 'graph',
      command: 'git log  ·  git log --oneline', what: 'Lists commits from newest to oldest: who and why.',
      under: 'Git starts at HEAD and follows each commit\'s link to the one before it: exactly the line in the tree.',
      start: () => withCommits(3),
      steps: [
        { try: 'git log', check: typed(/^git log(?!.*--oneline)/), explain: 'The full view: commit id, author and message for each commit.' },
        { try: 'git log --oneline', check: typed(/^git log.*--oneline/), explain: 'The short view. The 7 characters are commit ids: the same ids as the dots in the tree.' },
      ] },
    { id: 'l-diff', type: 'lesson', title: 'See exactly what changed', view: 'stage',
      command: 'git diff', what: 'Shows the lines you changed but have not staged yet.',
      under: 'diff compares your folder with the staging area. Red lines were removed, green lines were added.',
      start: () => withCommits(1, state => { state.files['index.html'] = '<h1>Hello, Campus!</h1>' }),
      steps: [
        { try: 'git diff', check: typed(/^git diff/), explain: 'You changed the heading: the old line in red, the new one in green.' },
        { try: 'git add index.html', check: s => s.index['index.html'] === s.files['index.html'], explain: 'Once staged, git diff shows nothing: your folder and the staging area match.' },
        { try: 'git commit -m "Change heading"', check: s => commitCount(s) === 2, explain: 'Saved.' },
      ] },
    { id: 'l-restore', type: 'lesson', title: 'Undo a mistake', view: 'stage',
      command: 'git restore <file>', what: 'Throws away changes in a file and brings back the last saved version.',
      under: 'restore copies the file back from the staging area. Careful: the discarded changes are gone for good.',
      start: () => withCommits(1, state => { state.files['index.html'] = '<h1>Oops, I broke everything</h1>' }),
      steps: [
        { try: 'cat index.html', check: typed(/^cat index\.html/), explain: 'The file is broken.' },
        { try: 'git restore index.html', check: s => s.files['index.html'] === s.index['index.html'], explain: 'The file is back to its saved version.' },
        { try: 'git status', check: typed(/^git status/), explain: '"Working tree clean": nothing changed since the last commit.' },
      ] },
    { id: 'c-undo', type: 'challenge', title: 'Challenge: keep the good, drop the bad', view: 'both',
      story: 'You added style.css (good) but broke index.html by accident (bad). Throw away the index.html change, commit only style.css, and finish with a clean working tree.',
      start: () => withCommits(2, state => { state.files['index.html'] = '<h1>broken'; state.files['style.css'] = 'h1 { color: indigo; }' }),
      solution: ['git restore index.html', 'git add style.css', 'git commit -m "Add styles"'], requireClean: true },
  ] },
  { id: 'branches', emoji: '🌿', title: 'Branches', blurb: 'branch · switch · merge', levels: [
    { id: 'l-branch', type: 'lesson', title: 'Create a branch', view: 'graph',
      command: 'git branch <name>', what: 'Creates a new branch: a separate line of work.',
      under: 'A branch is just a label pointing at a commit. Creating one copies nothing, so it is instant.',
      start: () => withCommits(2),
      steps: [
        { try: 'git branch feature', check: s => 'feature' in s.branches, explain: 'A new label, feature, sits on the same commit as main. HEAD is still on main.' },
        { try: 'git branch', check: typed(/^git branch\s*$/), explain: 'Lists branches. The * marks the one you are on.' },
      ] },
    { id: 'l-switch', type: 'lesson', title: 'Switch and work on a branch', view: 'graph',
      command: 'git switch <name>  ·  git switch -c <name>', what: 'Moves HEAD to another branch. -c creates the branch and switches in one step.',
      under: 'Switching changes the files in your folder to match that branch. New commits move only the branch you are on.',
      start: () => withCommits(2, state => { state.branches.feature = state.branches.main }),
      steps: [
        { try: 'git switch feature', check: s => s.head === 'feature', explain: 'HEAD moved to feature.' },
        { try: 'echo "Dark mode" > dark.css', check: s => 'dark.css' in s.files, explain: 'A new file on the feature branch.' },
        { try: 'git add .', check: s => 'dark.css' in s.index, explain: 'Staged.' },
        { try: 'git commit -m "Add dark mode"', check: s => s.branches.feature !== s.branches.main, explain: 'Only feature moved forward; main stayed put. The branches have split.' },
        { try: 'git switch main', check: s => s.head === 'main', explain: 'Back on main, and dark.css left your folder. It is safe on feature.' },
      ] },
    { id: 'l-merge-ff', type: 'lesson', title: 'Merge: fast-forward', view: 'graph',
      command: 'git merge <branch>', what: 'Brings another branch\'s work into the branch you are on.',
      under: 'If main has not moved since feature split off, Git simply slides main forward. This is a fast-forward: no new commit.',
      start: () => withCommits(1, (state, git, at) => { state.branches.feature = at({ ...base, 'dark.css': 'body{}' }, 'Add dark mode', 'You', state.branches.main) }),
      steps: [{ try: 'git merge feature', check: s => s.branches.main === s.branches.feature, explain: 'main jumped forward to the same commit as feature.' }] },
    { id: 'l-merge', type: 'lesson', title: 'Merge: joining two lines', view: 'graph',
      command: 'git merge <branch>', what: 'When both branches have new commits, Git combines them.',
      under: 'Git creates a merge commit with two parents, one from each branch. In the tree, two lines flow into it.',
      start: () => diverged(),
      steps: [
        { try: 'git merge feature', check: s => s.commits[s.branches.main].parents.length === 2, explain: 'A merge commit joins both lines. main now has the about page and the contact page.' },
        { try: 'ls', check: typed(/^ls/), explain: 'Both files are in your folder.' },
      ] },
    { id: 'c-feature', type: 'challenge', title: 'Challenge: build a feature branch', view: 'graph',
      story: 'Match the goal tree: a branch called login with two commits of its own, and HEAD on login.',
      start: () => withCommits(1),
      solution: ['git switch -c login', 'echo "<form>" > login.html', 'git add .', 'git commit -m "Login page"', 'echo "<button>" >> login.html', 'git add .', 'git commit -m "Login button"'] },
    { id: 'c-two', type: 'challenge', title: 'Challenge: two features, one main', view: 'graph',
      story: 'Make branches navbar and footer, one commit each, both starting from main\'s first commit. Then merge both into main so your tree matches the goal.',
      start: () => withCommits(1),
      solution: ['git switch -c navbar', 'echo "<nav>" > nav.html', 'git add .', 'git commit -m "Navbar"', 'git switch main', 'git switch -c footer', 'echo "<footer>" > footer.html', 'git add .', 'git commit -m "Footer"', 'git switch main', 'git merge navbar', 'git merge footer'] },
  ] },
  { id: 'remote', emoji: '☁️', title: 'Teamwork with GitHub', blurb: 'remote · push · pull', levels: [
    { id: 'l-remote', type: 'lesson', title: 'Connect to GitHub', view: 'graph',
      command: 'git remote add origin <url>', what: 'Links your repository to a copy on GitHub, called a remote.',
      under: 'origin is just a nickname for the GitHub address, so you never retype the URL.',
      start: () => withCommits(2),
      steps: [
        { try: 'git remote add origin https://github.com/you/campus-project.git', check: s => Boolean(s.remotes.origin), explain: 'Your repository now knows where its GitHub copy lives.' },
        { try: 'git remote -v', check: typed(/^git remote -v/), explain: 'Shows the address used to fetch and push.' },
      ] },
    { id: 'l-push', type: 'lesson', title: 'Push your commits', view: 'graph',
      command: 'git push -u origin main', what: 'Uploads your commits to GitHub.',
      under: 'The green origin/main label shows where GitHub is. After a push it matches main. -u remembers the link, so next time plain git push works.',
      start: () => withCommits(2, state => { state.remotes.origin = 'https://github.com/you/campus-project.git' }),
      steps: [
        { try: 'git push -u origin main', check: s => s.remote.branches.main === s.branches.main, explain: 'GitHub has your commits: origin/main sits on the same commit as main.' },
        { try: 'echo "v2" >> README.md', check: s => s.files['README.md'] !== s.index['README.md'], explain: 'A new change…' },
        { try: 'git commit -am "Update README"', check: s => s.branches.main !== s.remote.branches.main, explain: '…committed (-a stages changed files for you). main is now one commit ahead of origin/main.' },
        { try: 'git push', check: s => s.remote.branches.main === s.branches.main, explain: 'Pushed again. GitHub is up to date.' },
      ] },
    { id: 'l-pull', type: 'lesson', title: 'Get a teammate\'s work', view: 'graph',
      command: 'git pull', what: 'Downloads new commits from GitHub and merges them into your branch.',
      under: 'Priya pushed a commit, so origin/main is ahead of your main. Pull brings main up to it.',
      start: () => withCommits(1, (state, git, at) => {
        state.remotes.origin = 'https://github.com/you/campus-project.git'
        state.remote.branches.main = at({ ...base, 'contact.html': '<p>Email us</p>' }, 'Add contact page', 'Priya', state.branches.main)
      }),
      steps: [
        { try: 'git status', check: typed(/^git status/), explain: 'Git says your branch is behind origin/main.' },
        { try: 'git pull', check: s => s.branches.main === s.remote.branches.main, explain: 'main caught up, and Priya\'s contact.html is in your folder.' },
      ] },
    { id: 'c-sync', type: 'challenge', title: 'Challenge: push was rejected', view: 'graph',
      story: 'You committed a footer, but Priya pushed an about page first, so GitHub rejects your push. Make GitHub (origin/main) contain both commits, matching the goal.',
      start: () => withCommits(1, (state, git, at) => {
        const root = state.branches.main
        state.remotes.origin = 'https://github.com/you/campus-project.git'
        state.remote.branches.main = at({ ...base, 'about.html': '<p>About</p>' }, 'Add about page', 'Priya', root)
        state.branches.main = at({ ...base, 'footer.html': '<footer>' }, 'Add footer', 'You', root)
        git.checkoutTree(state.commits[state.branches.main].tree)
      }),
      solution: ['git push', 'git pull', 'git push'] },
  ] },
  { id: 'conflicts', emoji: '⚔️', title: 'Merge conflicts', blurb: 'resolve · add · commit', levels: [
    { id: 'l-conflict', type: 'lesson', title: 'Resolve a conflict', view: 'both',
      command: 'edit the file → git add → git commit', what: 'When two branches change the same line, Git cannot choose for you. You decide.',
      under: 'Git writes both versions into the file between <<<<<<<, ======= and >>>>>>> markers. Keep what you want, delete the markers, then add and commit.',
      start: conflictSetup,
      steps: [
        { try: 'git merge priya', check: s => Boolean(s.merging), explain: 'CONFLICT: you and Priya both changed the heading. The merge is paused.' },
        { try: 'cat index.html', check: typed(/^cat index\.html/), explain: 'Your version is between <<<<<<< and =======; Priya\'s is between ======= and >>>>>>>.' },
        { try: 'echo "<h1>Welcome to Campus Commons</h1>" > index.html', check: s => !s.files['index.html'].includes('<<<<<<<'), explain: 'You wrote the final heading, with no markers left.' },
        { try: 'git add index.html', check: s => !s.index['index.html'].includes('<<<<<<<'), explain: 'Staging the file tells Git the conflict is resolved.' },
        { try: 'git commit -m "Merge priya, resolve heading"', check: s => !s.merging && s.commits[s.branches.main].parents.length === 2, explain: 'The merge commit joins both lines. Conflict solved!' },
      ] },
    { id: 'c-conflict', type: 'challenge', title: 'Challenge: settle the colour war', view: 'both',
      story: 'You and Priya both changed style.css on different branches. Merge her design branch into main, resolve the conflict, and match the goal tree.',
      start: () => withCommits(1, (state, git, at) => {
        const root = state.branches.main
        state.branches.design = at({ ...base, 'style.css': 'h1 { color: teal; }' }, 'Teal headings', 'Priya', root)
        state.branches.main = at({ ...base, 'style.css': 'h1 { color: indigo; }' }, 'Indigo headings', 'You', root)
        git.checkoutTree(state.commits[state.branches.main].tree)
      }),
      solution: ['git merge design', 'echo "h1 { color: indigo; }" > style.css', 'git add style.css', 'git commit -m "Merge design"'], requireClean: true },
  ] },
]
const LEVELS = WORLDS.flatMap(world => world.levels.map(level => ({ ...level, world })))
const xpOf = level => level.type === 'lesson' ? 50 : 100

// Structural fingerprint: which branches exist, how commits connect, where HEAD and origin/main are.
// Commit ids and messages are ignored, so any correct sequence of commands matches the goal.
function shape(state) {
  const memo = {}
  const key = id => id ? (memo[id] ??= '(' + state.commits[id].parents.map(key).join(',') + ')') : '-'
  return JSON.stringify({ branches: Object.keys(state.branches).sort().map(name => [name, key(state.branches[name])]),
    head: state.head, remote: key(state.remote.branches.main ?? null), merging: Boolean(state.merging) })
}
const targetOf = level => script(level.start(), level.solution)
function levelDone(level, state, stepIndex) {
  if (level.type === 'lesson') return stepIndex >= level.steps.length
  return shape(state) === shape(targetOf(level)) && (!level.requireClean || new Git(state).status().clean)
}

// ---------------------------------------------------------------------------------------------------------------
// Diagrams: the three areas (folder → staging → repository) and an SVG commit tree.
// ---------------------------------------------------------------------------------------------------------------
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]))
function stageView(state, changed = new Set()) {
  if (!state.initialized) return `<div class="gv-stage"><div class="gv-area"><h4>📁 Your folder</h4>${Object.keys(state.files).map(name => `<span class="gv-file">${esc(name)}</span>`).join('') || '<em>empty</em>'}
    <p class="gv-note">Not a Git repository yet</p></div></div>`
  const git = new Git(state), { staged, unstaged, untracked } = git.status()
  const head = git.headId(), headTree = git.headTree()
  const tone = name => untracked.includes(name) ? 'untracked' : unstaged.some(([, n]) => n === name) ? 'modified' : staged.some(([, n]) => n === name) ? 'staged' : 'clean'
  const chip = (name, kind, label = '') => `<span class="gv-file is-${kind}${changed.has(name) ? ' is-changed' : ''}">${esc(name)}${label ? `<small>${esc(label)}</small>` : ''}</span>`
  return `<div class="gv-stage">
    <div class="gv-area"><h4>📁 Your folder <small>working tree</small></h4>${Object.keys(state.files).sort().map(name => chip(name, tone(name), tone(name) === 'clean' ? '' : tone(name))).join('') || '<em>empty</em>'}</div>
    <div class="gv-arrow"><span>git add</span><b>→</b></div>
    <div class="gv-area is-staging"><h4>📋 Staging area <small>next commit</small></h4>${staged.map(([kind, name]) => chip(name, 'staged', kind)).join('') || '<em>nothing staged</em>'}</div>
    <div class="gv-arrow"><span>git commit</span><b>→</b></div>
    <div class="gv-area is-repo"><h4>🗄️ Repository <small>${head ? 'commit ' + head : 'no commits yet'}</small></h4>${Object.keys(headTree).sort().map(name => chip(name, 'saved')).join('') || '<em>empty</em>'}
      ${head ? `<p class="gv-note">“${esc(state.commits[head].message)}”</p>` : ''}</div></div>`
}
function graphSvg(state, fresh = new Set()) {
  const commits = state.commits
  const tips = Object.entries(state.branches).filter(([, id]) => id)
  const remoteTip = state.remote.branches.main
  if (!tips.length && !remoteTip) return '<div class="gv-empty">No commits yet: the tree grows when you commit.</div>'
  const depth = {}
  const depthOf = id => depth[id] ??= commits[id].parents.length ? 1 + Math.max(...commits[id].parents.map(depthOf)) : 0
  const laneTips = [...tips.filter(([name]) => name === 'main'), ...tips.filter(([name]) => name !== 'main')].map(([, id]) => id)
  if (remoteTip) laneTips.push(remoteTip)
  const lane = {}, used = []
  laneTips.forEach((tip, index) => { let id = tip; while (id && lane[id] === undefined) { lane[id] = index; if (!used.includes(index)) used.push(index); id = commits[id].parents[0] } })
  let added = true
  while (added) { added = false; for (const id of Object.keys(lane)) for (const parent of commits[id].parents) if (lane[parent] === undefined) { lane[parent] = lane[id]; added = true } }
  const pos = id => ({ x: 34 + depthOf(id) * 76, y: 34 + used.indexOf(lane[id]) * 80 })
  const edges = [], nodes = [], labels = []
  for (const id of Object.keys(lane)) {
    const { x, y } = pos(id)
    for (const parent of commits[id].parents) {
      const p = pos(parent)
      edges.push(p.y === y ? `<path d="M${p.x} ${p.y} L${x} ${y}"/>` : `<path d="M${p.x} ${p.y} C${p.x + 42} ${p.y}, ${x - 42} ${y}, ${x} ${y}"/>`)
    }
    nodes.push(`<g class="gv-node${commits[id].parents.length > 1 ? ' is-merge' : ''}${fresh.has(id) ? ' is-new' : ''}${commits[id].author !== 'You' ? ' is-team' : ''}">
      <circle cx="${x}" cy="${y}" r="13"/><text x="${x}" y="${y + 29}" class="gv-id">${esc(id.slice(0, 4))}</text><title>${esc(commits[id].message)} · ${esc(commits[id].author)}</title></g>`)
  }
  const byTip = {}
  for (const [name, id] of tips) (byTip[id] ||= []).push({ text: name === state.head ? `HEAD → ${name}` : name, kind: name === state.head ? 'head' : 'branch' })
  if (remoteTip) (byTip[remoteTip] ||= []).push({ text: 'origin/main', kind: 'remote' })
  for (const [id, list] of Object.entries(byTip)) {
    const { x, y } = pos(id)
    list.forEach((label, index) => {
      const width = label.text.length * 6.6 + 14, top = y - 36 - index * 20
      labels.push(`<g class="gv-label is-${label.kind}"><rect x="${x - width / 2}" y="${top}" width="${width}" height="17" rx="8.5"/><text x="${x}" y="${top + 12.5}">${esc(label.text)}</text></g>`)
    })
  }
  const ids = Object.keys(lane)
  const maxX = Math.max(...ids.map(id => pos(id).x)) + 90
  const maxY = Math.max(...ids.map(id => pos(id).y)) + 42
  const topPad = 24 + 20 * Math.max(0, ...Object.values(byTip).map(list => list.length - 1))
  return `<svg class="gv-graph" viewBox="0 ${-topPad} ${maxX} ${maxY + topPad}" width="${maxX}" height="${maxY + topPad}" role="img" aria-label="Commit tree">
    <g class="gv-edges">${edges.join('')}</g>${nodes.join('')}${labels.join('')}</svg>`
}

// ---------------------------------------------------------------------------------------------------------------
// Pages: overview (worlds), full-screen game, and the optional real setup.
// ---------------------------------------------------------------------------------------------------------------
export async function gitLab({ app, params, page, show, api, safe, notify, session }) {
  const progress = await api('git-lab')
  const done = new Set(progress.levels.filter(id => LEVELS.some(level => level.id === id)))
  if (page === 'git-quest') return game(params.get('level'))
  const view = params.get('view') === 'setup' ? 'setup' : 'quest'
  const tabs = `<nav class="subnav" aria-label="Git Lab"><a class="button" href="/?page=git-lab" ${view === 'quest' ? 'aria-current="page"' : ''}>🎮 Git Quest</a>
    <a class="button" href="/?page=git-lab&view=setup" ${view === 'setup' ? 'aria-current="page"' : ''}>🔗 Set up Git & GitHub <small class="muted">(optional)</small></a></nav>`
  if (view === 'setup') return setup(tabs)
  const xp = LEVELS.filter(level => done.has(level.id)).reduce((total, level) => total + xpOf(level), 0)
  const next = LEVELS.find(level => !done.has(level.id))
  show(`<section class="hero"><h1>Git Lab</h1><p>Every developer team uses Git. Learn it by doing, in a safe practice terminal with live diagrams. Nothing on your computer is touched.</p></section>${tabs}
    <section class="gl-intro panel"><div class="gl-how">
      <div><span class="gl-step">1</span><b>Learn</b><span>Each lesson explains one command and what it does.</span></div>
      <div><span class="gl-step">2</span><b>Try</b><span>Type it and watch the diagram show what happened underneath.</span></div>
      <div><span class="gl-step">3</span><b>Challenge</b><span>Get a goal tree, then use what you learned until your tree matches.</span></div></div>
      <div class="gl-progress"><div><b class="gl-xp">${xp}</b> XP · ${done.size}/${LEVELS.length} levels</div><progress max="${LEVELS.length}" value="${done.size}"></progress>
        ${next ? `<a class="button primary" href="/?page=git-quest&level=${next.id}">${done.size ? 'Continue' : 'Start Git Quest'} →</a>` : '<span class="badge">🏆 Git Quest complete</span>'}</div></section>
    <a class="panel gc-promo" href="/?page=gitcraft"><span class="gc-promo-badge">New · Preview</span><b>GitCraft 3D</b>
      <span class="muted">Walk around a voxel lab and learn Git with machines and circuits. Needs a laptop or desktop.</span><span class="button primary">Enter GitCraft →</span></a>
    <div class="gl-worlds">${WORLDS.map((world, index) => {
      const finished = world.levels.filter(level => done.has(level.id)).length
      return `<article class="panel gl-world${finished === world.levels.length ? ' is-done' : ''}"><header><span class="gl-emoji" aria-hidden="true">${world.emoji}</span>
        <div><small>World ${index + 1}</small><h2>${world.title}</h2><p class="muted">${world.blurb}</p></div><span class="gl-count">${finished}/${world.levels.length}</span></header>
        <ol>${world.levels.map(level => `<li><a href="/?page=git-quest&level=${level.id}" class="${done.has(level.id) ? 'is-done' : ''}">
          <span class="gl-tick">${done.has(level.id) ? '✓' : level.type === 'lesson' ? '📘' : '🎯'}</span><span class="gl-name">${safe(level.title)}</span><small>${level.type === 'lesson' ? 'Lesson' : 'Challenge'}</small></a></li>`).join('')}</ol></article>`
    }).join('')}</div>
    <div class="gl-social">
      <section class="panel gl-board"><header><h2>🏆 Leaderboard</h2><nav class="gl-scope" aria-label="Leaderboard scope">
        <button type="button" data-scope="campus" aria-pressed="true">My campus</button><button type="button" data-scope="all" aria-pressed="false">All campuses</button></nav></header>
        <ol class="gl-board-list" id="gl-board-list"><li class="muted">Loading…</li></ol>
        <label class="gl-optout"><input type="checkbox" id="gl-onboard" ${progress.on_board === false ? '' : 'checked'}> Show me on the leaderboard and my badges on my profile</label>
        <p class="muted gl-fair">XP counts only levels the server has replayed and checked. Only names, colleges and XP are shown.</p></section>
      <section class="panel gl-badges"><h2>🎖️ Your badges</h2>${progress.badges?.length
        ? `<ul>${progress.badges.map(badge => `<li><span aria-hidden="true">${badge.emoji}</span>${safe(badge.title)}</li>`).join('')}</ul>`
        : '<p class="muted">Finish "Save a snapshot" to earn your first badge, 🌱 First Commit.</p>'}</section>
    </div>`)
  loadBoard('campus')
  document.querySelector('.gl-scope').addEventListener('click', event => {
    const button = event.target.closest('[data-scope]'); if (!button) return
    document.querySelectorAll('.gl-scope button').forEach(item => item.setAttribute('aria-pressed', String(item === button)))
    loadBoard(button.dataset.scope)
  })
  document.getElementById('gl-onboard').addEventListener('change', async event => {
    try { await api('git-lab/settings', 'PUT', { leaderboard: event.target.checked }); loadBoard(document.querySelector('.gl-scope [aria-pressed="true"]').dataset.scope) }
    catch (error) { event.target.checked = !event.target.checked; notify(error.message) }
  })
  async function loadBoard(scope) {
    const list = document.getElementById('gl-board-list')
    try {
      const board = await api('git-lab/leaderboard' + (scope === 'all' ? '?scope=all' : ''))
      list.innerHTML = board.top.length ? board.top.map(row => `<li class="${row.you ? 'is-you' : ''}"><b>#${row.rank}</b><a href="/?page=profile&id=${encodeURIComponent(row.id)}">${safe(row.name)}</a>
        <small>${safe(row.college)}</small><span class="gl-board-badges">${row.badges.join(' ')}</span><strong>${row.xp} XP</strong></li>`).join('')
        : `<li class="muted">${scope === 'all' ? 'No one is on the board yet.' : `No one from ${safe(board.college || 'your campus')} yet. Finish a level to be first!`}</li>`
      if (board.me.rank && !board.top.some(row => row.you)) list.insertAdjacentHTML('beforeend', `<li class="is-you"><b>#${board.me.rank}</b><span>You</span><small></small><span></span><strong>${board.me.xp} XP</strong></li>`)
    } catch (error) { list.innerHTML = `<li class="muted">${safe(error.message)}</li>` }
  }

  function game(levelId) {
    const level = LEVELS.find(item => item.id === levelId) || LEVELS[0]
    const index = LEVELS.indexOf(level)
    const target = level.type === 'challenge' ? targetOf(level) : null
    const showWorkshop = level.view !== 'graph'
    let state, step = 0, finished = false, world = null, typing = null, transcript = []
    const history = []
    let historyIndex = 0
    document.body.classList.add('game-mode')
    show(`<div class="gw">
      <div class="gw-screen" id="gw-screen">
        <div class="gw-canvas" id="gw-canvas"></div>
        <div class="gw-loading" id="gw-loading"><span class="loading-spinner" aria-hidden="true"></span>Building the world…</div>
        <header class="gw-top"><a class="gw-pill" href="/?page=git-lab">← Git Lab</a>
          <div class="gw-title"><small>${level.world.emoji} ${safe(level.world.title)} · ${level.type === 'lesson' ? 'Lesson' : 'Challenge'} ${index + 1}/${LEVELS.length}</small><b>${safe(level.title)}</b></div>
          <span class="gw-pill gw-xp">+${xpOf(level)} XP</span><button type="button" class="gw-pill" id="gw-sound" aria-label="Toggle sound">🔊</button></header>
        <aside class="gw-quest" id="gw-quest" aria-label="Quest"></aside>
      </div>
      <div class="gw-bottom">
        <section class="gw-mentor" aria-live="polite"><div class="gw-face" aria-hidden="true">🤖</div>
          <div class="gw-speech"><b>Gitto</b><p id="gw-text"></p><div id="gw-card"></div></div></section>
        <div class="gq-terminal" id="gx-terminal"><div class="gq-term-bar"><i></i><i></i><i></i><span>student@campus: ~/project</span></div>
          <div class="gq-output" id="gx-output" role="log" aria-live="polite"></div>
          <form id="gx-form" class="gq-input"><span class="gq-prompt" id="gx-prompt">$</span><input id="gx-command" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Type a command" placeholder="type a command, or help"></form></div>
      </div>
      <div class="gx-success panel" id="gx-success" hidden></div>
    </div>`)
    const $ = id => app.querySelector('#' + id)
    const output = $('gx-output'), input = $('gx-command')
    const colour = text => safe(text).replace(/&lt;([gry])&gt;([\s\S]*?)&lt;\/\1&gt;/g, '<span class="gq-$1">$2</span>')
    const print = (text, kind = '') => { if (text) output.insertAdjacentHTML('beforeend', `<pre class="${kind}">${kind === 'gq-cmd' ? safe(text) : colour(text)}</pre>`); output.scrollTop = output.scrollHeight }
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    function speak(text, card = '') {
      clearInterval(typing)
      const box = $('gw-text')
      $('gw-card').innerHTML = card
      if (reduced) { box.textContent = text; return }
      let shown = 0
      box.textContent = ''
      typing = setInterval(() => { shown += 2; box.textContent = text.slice(0, shown); if (shown >= text.length) clearInterval(typing) }, 18)
    }
    const commandCard = (label, command) => `<div class="gw-next"><span>${label}</span><code>${safe(command)}</code><button type="button" class="primary" data-use="${safe(command)}">Use</button></div>`
    function drawQuest() {
      $('gw-quest').innerHTML = level.type === 'lesson'
        ? `<p class="gw-quest-title">Quest</p><ol>${level.steps.map((item, n) => `<li class="${n < step ? 'is-done' : n === step ? 'is-current' : ''}"><span>${n < step ? '✓' : n + 1}</span><code>${safe(item.try)}</code></li>`).join('')}</ol>`
        : `<p class="gw-quest-title">🎯 Mission</p><p>${safe(level.story)}</p>${level.requireClean ? '<p class="gw-small">Finish with a clean working tree.</p>' : ''}
          <div class="gw-quest-actions"><button type="button" id="gx-hint">💡 Solution</button><button type="button" id="gx-reset">↺ Restart</button></div>
          <ol class="gx-solution" id="gx-solution" hidden>${level.solution.map(line => `<li><code>${safe(line)}</code></li>`).join('')}</ol>`
      $('gx-hint')?.addEventListener('click', () => { $('gx-solution').hidden = !$('gx-solution').hidden })
      $('gx-reset')?.addEventListener('click', reset)
    }
    const statusOf = s => s.initialized ? { ...new Git(s).status(), headTree: new Git(s).headTree() } : null
    const paint = (prev, options = {}) => world?.render(state, prev, { showWorkshop, status: statusOf(state), ...options })
    function introduce() {
      if (level.type === 'lesson') speak(`${level.what} ${level.under}`, commandCard('Try', level.steps[0].try))
      else speak('Look at the blueprint at the top of the screen. Change the world until it matches it. Every command you learned is allowed!')
    }
    function reset() {
      state = level.start(); step = 0; finished = false; transcript = []
      output.innerHTML = ''
      $('gx-success').hidden = true
      print(level.type === 'lesson' ? `The command: ${level.command}` : 'Make your world match the blueprint. Type help to see every command.', 'gq-muted')
      drawQuest()
      introduce()
      paint(null, { instant: true })
      input.focus({ preventScroll: true })
    }
    function react(prev, result) {
      const text = typeof result === 'string' ? result : ''
      const newCommits = Object.keys(state.commits).filter(id => !(id in prev.commits))
      const newBranches = Object.keys(state.branches).filter(name => !(name in prev.branches))
      const sound = world?.sound
      if (/CONFLICT/.test(text)) { world?.shake(); world?.say('Conflict! ⚔️', 'bad'); sound?.play('conflict'); return }
      if (/rejected/.test(text)) { world?.shake(); world?.say('Push rejected!', 'bad'); sound?.play('error'); return }
      if (/^(fatal|error)|not a git command|command not found/m.test(text)) { world?.say('Hmm, that did not work', 'bad'); sound?.play('error'); return }
      if (!prev.initialized && state.initialized) { world?.say('Repository ready! 🎉'); sound?.play('commit'); return }
      if (state.remote.branches.main !== prev.remote.branches.main && state.remote.branches.main === state.branches.main) { world?.fly(true); world?.say('Pushed to GitHub ☁️'); sound?.play('push'); return }
      if (prev.remote.branches.main && state.branches[state.head] !== prev.branches[prev.head] && new Git(state).contains(prev.remote.branches.main, state.branches[state.head]) && !new Git(prev).contains(prev.remote.branches.main, prev.branches[prev.head])) {
        world?.fly(false); world?.say('Pulled from GitHub ⬇️'); sound?.play('pull'); return }
      if (newCommits.some(id => state.commits[id].parents.length > 1)) { world?.say('Merged! 🌉'); sound?.play('merge'); return }
      if (newCommits.length) { world?.say('Saved! ✨'); sound?.play('commit'); return }
      if (state.branches[state.head] !== prev.branches[prev.head] && state.head === prev.head) { world?.say('Fast-forward! ⏩'); sound?.play('merge'); return }
      if (newBranches.length) { world?.say(`New branch: ${newBranches[0]} 🚩`); sound?.play('branch'); return }
      if (state.head !== prev.head) { world?.say(`Switched to ${state.head}`); sound?.play('switch'); return }
      if (JSON.stringify(state.index) !== JSON.stringify(prev.index)) { world?.say('Staged 📦'); sound?.play('stage'); return }
      if (Object.keys(state.config).length > Object.keys(prev.config).length) { world?.say(`Hi, ${state.config.name || 'friend'}! 👋`); sound?.play('stage') }
    }
    function complete() {
      finished = true
      const first = !done.has(level.id)
      done.add(level.id)
      const nextLevel = LEVELS[index + 1]
      world?.celebrate(); world?.sound.play('win')
      $('gx-success').hidden = false
      $('gx-success').innerHTML = `<div class="gq-win">🏆</div><div><h3>${level.type === 'lesson' ? 'Lesson complete!' : 'Challenge solved!'}</h3><p>${first ? `+${xpOf(level)} XP · ` : ''}${nextLevel ? `Next: ${safe(nextLevel.title)}` : 'You finished Git Quest!'}</p></div>
        ${nextLevel ? `<a class="button primary" href="/?page=git-quest&level=${nextLevel.id}">Next level →</a>` : '<a class="button primary" href="/?page=git-lab&view=setup">Set up real Git →</a>'}`
      $('gx-success').scrollIntoView({ behavior: 'smooth', block: 'nearest' })
      if (first) api('git-lab/level', 'PUT', { level: level.id, commands: transcript }).catch(error => notify(error?.message || 'Progress could not be saved. Check your connection.'))
    }
    function execute(line) {
      if (!finished && transcript.length < 200) transcript.push(line)
      const prev = JSON.parse(JSON.stringify(state))
      world?.sound.play('type')
      print((state.initialized ? `(${state.head}) $ ` : '$ ') + line, 'gq-cmd')
      const result = run(state, line)
      if (result?.clear) output.innerHTML = ''
      else print(result)
      $('gx-prompt').innerHTML = state.initialized ? `<span class="gq-branch">(${safe(state.head)}${state.merging ? '|MERGING' : ''})</span> $` : '$'
      react(prev, result)
      if (level.type === 'lesson' && step < level.steps.length) {
        if (level.steps[step].check(state, line)) {
          const explained = level.steps[step].explain
          step++
          speak(explained, step < level.steps.length ? commandCard('Next', level.steps[step].try) : '')
          drawQuest()
        } else if (!result?.clear) speak(`Not quite. For this step, try the command below.`, commandCard('Try', level.steps[step].try))
      }
      paint(prev)
      if (!finished && levelDone(level, state, step)) setTimeout(complete, 700)
    }
    $('gx-form').addEventListener('submit', event => {
      event.preventDefault()
      const line = input.value.trim()
      input.value = ''
      if (!line) return
      history.push(line); historyIndex = history.length
      execute(line)
    })
    input.addEventListener('keydown', event => {
      if (event.key === 'ArrowUp' && historyIndex > 0) { input.value = history[--historyIndex]; event.preventDefault() }
      if (event.key === 'ArrowDown') { historyIndex = Math.min(history.length, historyIndex + 1); input.value = history[historyIndex] || '' }
    })
    app.querySelector('.gw').addEventListener('click', event => { const use = event.target.closest('[data-use]'); if (use) { input.value = use.dataset.use; input.focus() } })
    $('gx-terminal').addEventListener('click', () => input.focus())
    reset()
    import('/git-world.js').then(({ createWorld }) => createWorld($('gw-canvas'))).then(created => {
      world = created
      $('gw-loading').remove()
      $('gw-sound').textContent = world.sound.muted ? '🔇' : '🔊'
      $('gw-sound').addEventListener('click', () => { $('gw-sound').textContent = world.sound.toggle() ? '🔇' : '🔊' })
      if (target) world.blueprint(target)
      paint(null, { instant: true })
    }).catch(() => { $('gw-loading').textContent = 'The game view could not load. You can still play in the terminal.' })
    addEventListener('pagehide', () => world?.destroy(), { once: true })
  }

  // Optional real setup: personalised commands, copy buttons, and verification against GitHub's public data.
  function setup(tabs) {
    const saved = JSON.parse(localStorage.getItem('git-setup') || '{}')
    const os = saved.os || (/Mac/i.test(navigator.platform) ? 'mac' : /Linux/i.test(navigator.platform) ? 'linux' : 'windows')
    const name = session?.profile?.name || 'Your Name'
    const email = saved.email || ''
    const user = saved.username || progress.github_username || 'YOUR-USERNAME'
    const steps = {
      install: { windows: ['winget install --id Git.Git -e --source winget', 'git --version'], mac: ['xcode-select --install', 'git --version'], linux: ['sudo apt update && sudo apt install -y git', 'git --version'] },
      cli: { windows: ['winget install --id GitHub.cli -e', 'gh auth login'], mac: ['brew install gh', 'gh auth login'], linux: ['sudo apt install -y gh', 'gh auth login'] },
    }
    const code = lines => `<div class="gs-code"><pre>${lines.map(safe).join('\n')}</pre><button type="button" class="gs-copy" data-copy="${safe(lines.join('\n'))}">Copy</button></div>`
    const step = (key, number, title, body) => `<li class="panel gs-step"><label class="gs-check"><input type="checkbox" data-step="${key}" ${saved.done?.[key] ? 'checked' : ''}><span>${number}</span></label>
      <div><h3>${title}</h3>${body}</div></li>`
    show(`<section class="hero"><h1>Git Lab</h1><p>Install Git on your own computer and connect it to GitHub, step by step. We check GitHub to confirm it worked.</p></section>${tabs}
      ${progress.github_verified_at ? `<section class="panel gs-verified">✅ <div><b>GitHub connected</b><p class="muted">Verified as <a href="https://github.com/${safe(progress.github_username)}" target="_blank" rel="noopener noreferrer">@${safe(progress.github_username)}</a>. Your profile shows your GitHub link.</p></div></section>` : ''}
      <div class="gs-os" role="radiogroup" aria-label="Your computer">${[['windows', '🪟 Windows'], ['mac', '🍎 macOS'], ['linux', '🐧 Linux']].map(([key, label]) =>
        `<label><input type="radio" name="gs-os" value="${key}" ${os === key ? 'checked' : ''}><span>${label}</span></label>`).join('')}</div>
      <ol class="gs-steps">
        ${step('install', 1, 'Install Git', `<p class="muted">Open ${os === 'windows' ? '<b>PowerShell</b>' : '<b>Terminal</b>'} and run:</p>${code(steps.install[os])}
          <p class="muted">${os === 'windows' ? 'No winget? Download the installer from <a href="https://git-scm.com/download/win" target="_blank" rel="noopener noreferrer">git-scm.com</a>, keep the default options, then reopen PowerShell.' : 'You should see something like <code>git version 2.4x</code>.'}</p>`)}
        ${step('identity', 2, 'Tell Git who you are', `<label>Email you will use on GitHub<input type="email" id="gs-email" value="${safe(email)}" placeholder="you@college.edu"></label>
          ${code([`git config --global user.name "${name}"`, `git config --global user.email "${email || 'you@college.edu'}"`, 'git config --global init.defaultBranch main'])}`)}
        ${step('account', 3, 'Create your GitHub account', `<p>Sign up at <a href="https://github.com/signup" target="_blank" rel="noopener noreferrer">github.com/signup</a> with the <b>same email</b>. Students get free extras with the <a href="https://education.github.com/pack" target="_blank" rel="noopener noreferrer">GitHub Student Developer Pack</a>.</p>
          <label>Your GitHub username<input id="gs-username" value="${user === 'YOUR-USERNAME' ? '' : safe(user)}" placeholder="e.g. asha-codes" maxlength="39"></label>`)}
        ${step('login', 4, 'Connect this computer to GitHub', `<p class="muted">Install the GitHub CLI and sign in. Choose <b>GitHub.com → HTTPS → Yes → Login with a web browser</b>.</p>${code(steps.cli[os])}
          <details class="gs-alt"><summary>Prefer SSH keys instead?</summary>${code([`ssh-keygen -t ed25519 -C "${email || 'you@college.edu'}"`, os === 'windows' ? 'Get-Content $HOME\\.ssh\\id_ed25519.pub | Set-Clipboard' : os === 'mac' ? 'pbcopy < ~/.ssh/id_ed25519.pub' : 'cat ~/.ssh/id_ed25519.pub', 'ssh -T git@github.com'])}
            <p class="muted">Paste the key at <a href="https://github.com/settings/ssh/new" target="_blank" rel="noopener noreferrer">GitHub → Settings → SSH keys</a> before the last command.</p></details>`)}
        ${step('push', 5, 'Push your first repository', `<p class="muted">This creates a repo called <b>git-quest</b> on your GitHub with your first commit:</p>
          ${code(['mkdir git-quest', 'cd git-quest', os === 'windows' ? 'Set-Content README.md "# Git Quest"' : 'echo "# Git Quest" > README.md', 'git init', 'git add README.md', 'git commit -m "My first commit"', 'gh repo create git-quest --public --source=. --push'])}
          <p class="muted">Using SSH instead of the CLI? Create an empty <b>git-quest</b> repo on GitHub, then run <code>git remote add origin git@github.com:${safe(user)}/git-quest.git</code> and <code>git push -u origin main</code>.</p>`)}
        ${step('verify', 6, 'Check it worked', `<p class="muted">We look at GitHub's public data for your account, the <b>git-quest</b> repo and its first commit.</p>
          <div class="gs-verify"><button type="button" class="primary" id="gs-verify">Verify my GitHub setup</button></div><div id="gs-result" aria-live="polite"></div>`)}
      </ol>`)
    const persist = patch => { Object.assign(saved, patch); localStorage.setItem('git-setup', JSON.stringify(saved)) }
    for (const option of app.querySelectorAll('[name="gs-os"]')) option.addEventListener('change', () => { persist({ os: option.value }); setup(tabs) })
    app.querySelector('#gs-email').addEventListener('change', event => { persist({ email: event.target.value.trim() }); setup(tabs) })
    app.querySelector('#gs-username').addEventListener('change', event => { persist({ username: event.target.value.trim().replace(/^@/, '') }); setup(tabs) })
    for (const box of app.querySelectorAll('[data-step]')) box.addEventListener('change', () => persist({ done: { ...saved.done, [box.dataset.step]: box.checked } }))
    for (const copy of app.querySelectorAll('[data-copy]')) copy.addEventListener('click', async () => {
      await navigator.clipboard.writeText(copy.dataset.copy).catch(() => {})
      copy.textContent = 'Copied ✓'
      setTimeout(() => { copy.textContent = 'Copy' }, 1500)
    })
    app.querySelector('#gs-verify').addEventListener('click', async event => {
      const username = app.querySelector('#gs-username').value.trim().replace(/^@/, '')
      const result = app.querySelector('#gs-result')
      if (!username) { result.innerHTML = '<p class="error">Enter your GitHub username in step 3 first.</p>'; return }
      event.target.disabled = true
      result.innerHTML = '<p class="muted">Checking GitHub…</p>'
      try {
        const check = await api('git-lab/verify', 'POST', { username })
        const row = (ok, text, fix) => `<li class="${ok ? 'ok' : 'bad'}">${ok ? '✅' : '❌'} ${text}${ok ? '' : `<small>${fix}</small>`}</li>`
        result.innerHTML = `<ul class="gs-results">${row(check.account, `GitHub account <b>@${safe(username)}</b>`, 'Check the spelling of your username (step 3).')}
          ${row(check.repository, 'Repository <b>git-quest</b>', 'Do step 5. The repo must be public and named exactly git-quest.')}
          ${row(check.commit, `First commit${check.message ? `: “${safe(check.message)}”` : ''}`, 'Commit and push README.md (step 5).')}</ul>
          ${check.verified ? '<p class="gs-done">🎉 Your computer is connected to GitHub and you pushed your first commit!</p>' : ''}`
        persist({ username })
        if (check.verified) {
          notify('GitHub connected! 🎉')
          progress.github_verified_at = new Date().toISOString(); progress.github_username = username
          setTimeout(() => setup(tabs), 1800)
        }
      } catch (error) { result.innerHTML = `<p class="error">${safe(error.message)}</p>` }
      finally { event.target.disabled = false }
    })
  }
}

// Exposed for tests.
export const gitQuest = { run, LEVELS, WORLDS, freshRepo, Git, shape, targetOf, levelDone, graphSvg, stageView, script }
