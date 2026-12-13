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
    for (const name of rest.filter(token => !token.startsWith('--'))) {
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
// Levels: a story, a goal, hints, and a check against the simulated repository.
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
const LEVELS = [
  { id: 'identity', title: 'Who are you?', xp: 50,
    story: 'Every commit records who made it. Before anything else, tell Git your name and email: use the same email as your GitHub account.',
    goal: 'Set user.name and user.email', hints: ['git config --global user.name "Your Name"', 'git config --global user.email "you@college.edu"'],
    start: () => freshRepo(), done: s => Boolean(s.config.name && s.config.email) },
  { id: 'init', title: 'Start a repository', xp: 50,
    story: 'Your project folder is ordinary until you turn it into a Git repository. Then Git starts watching it.',
    goal: 'Initialise a repository here', hints: ['git init'],
    start: () => { const s = freshRepo(); s.config = { name: 'You', email: 'you@college.edu' }; s.files = { 'index.html': '<h1>Hello</h1>' }; return s }, done: s => s.initialized },
  { id: 'first-commit', title: 'Your first commit', xp: 100,
    story: 'A commit is a saved snapshot. First you stage what you want to save (git add), then you save it (git commit). Check git status before and after.',
    goal: 'Commit README.md and index.html so the working tree is clean', hints: ['git status', 'git add .', 'git commit -m "First commit"'],
    start: () => seeded(state => { state.files = { 'README.md': '# My Project', 'index.html': '<h1>Hello</h1>' } }),
    done: s => { const g = new Git(s); return Boolean(g.headId('main')) && g.status().clean } },
  { id: 'history', title: 'Track your changes', xp: 100,
    story: 'You fixed the heading and added a style sheet. Commit these changes, then look back at your project\'s history.',
    goal: 'Make a second commit, then run git log', hints: ['git status', 'git add .', 'git commit -m "Add styles and fix heading"', 'git log --oneline'],
    start: () => seeded((state, git, at) => {
      const tree = { 'README.md': '# My Project', 'index.html': '<h1>Hello</h1>' }
      state.branches.main = at(tree, 'First commit'); git.checkoutTree(tree)
      state.files['index.html'] = '<h1>Hello, Campus!</h1>'; state.files['style.css'] = 'h1 { color: indigo; }'
    }),
    done: s => { const g = new Git(s); let n = 0, id = g.headId('main'); while (id) { n++; id = s.commits[id].parents[0] } return n >= 2 && g.status().clean && s.used.includes('log') } },
  { id: 'branch', title: 'Branch out', xp: 150,
    story: 'Branches let you try ideas without breaking main. Create a branch called feature, switch to it, and commit a new file there.',
    goal: 'On branch "feature", commit a new file', hints: ['git switch -c feature', 'echo "Dark mode!" > dark.css', 'git add dark.css', 'git commit -m "Add dark mode"'],
    start: () => seeded((state, git, at) => { const tree = { 'README.md': '# My Project', 'index.html': '<h1>Hello, Campus!</h1>' }; state.branches.main = at(tree, 'First commit'); git.checkoutTree(tree) }),
    done: s => { const g = new Git(s); return s.head !== 'main' && Boolean(g.headId()) && g.headId() !== g.headId('main') && !g.contains(g.headId(), g.headId('main')) } },
  { id: 'merge', title: 'Merge it back', xp: 150,
    story: 'Your dark mode on the feature branch works. Bring it into main: switch to main, then merge the feature branch.',
    goal: 'main contains the work from feature', hints: ['git switch main', 'git merge feature', 'git log --oneline'],
    start: () => seeded((state, git, at) => {
      const base = { 'README.md': '# My Project', 'index.html': '<h1>Hello, Campus!</h1>' }
      state.branches.main = at(base, 'First commit')
      state.branches.feature = at({ ...base, 'dark.css': 'body { background: #111; }' }, 'Add dark mode', 'You', state.branches.main)
      state.head = 'feature'; git.checkoutTree(state.commits[state.branches.feature].tree)
    }),
    done: s => { const g = new Git(s); return s.head === 'main' && g.contains(s.branches.feature, g.headId('main')) } },
  { id: 'remote', title: 'Connect to GitHub', xp: 150,
    story: 'Time to share your project. Connect your repository to GitHub (the remote is usually called origin) and push main.',
    goal: 'Push main to origin', hints: ['git remote add origin https://github.com/you/campus-project.git', 'git push -u origin main'],
    start: () => seeded((state, git, at) => { const tree = { 'README.md': '# My Project', 'index.html': '<h1>Hello, Campus!</h1>' }; state.branches.main = at(tree, 'First commit'); git.checkoutTree(tree) }),
    done: s => Boolean(s.remotes.origin) && s.remote.branches.main === s.branches.main && Boolean(s.branches.main) },
  { id: 'pull', title: 'A teammate pushed', xp: 150,
    story: 'Priya pushed a contact page to GitHub. Your copy is now behind. Bring her work onto your computer.',
    goal: 'Get Priya\'s commit into your main', hints: ['git status', 'git pull', 'ls'],
    start: () => seeded((state, git, at) => {
      const tree = { 'README.md': '# My Project', 'index.html': '<h1>Hello, Campus!</h1>' }
      state.branches.main = at(tree, 'First commit'); git.checkoutTree(tree)
      state.remotes.origin = 'https://github.com/you/campus-project.git'
      state.remote.branches.main = at({ ...tree, 'contact.html': '<p>Email us!</p>' }, 'Add contact page', 'Priya', state.branches.main)
    }),
    done: s => { const g = new Git(s); return g.contains(s.remote.branches.main, g.headId('main')) && g.status().clean } },
  { id: 'rejected', title: 'Push rejected!', xp: 200,
    story: 'You committed a new footer, but Priya pushed something first. GitHub rejects your push because you don\'t have her work yet. Pull first, then push.',
    goal: 'GitHub has both your commit and Priya\'s', hints: ['git push', 'git pull', 'git push'],
    start: () => seeded((state, git, at) => {
      const tree = { 'README.md': '# My Project', 'index.html': '<h1>Hello, Campus!</h1>' }
      const base = at(tree, 'First commit')
      state.remotes.origin = 'https://github.com/you/campus-project.git'
      state.remote.branches.main = at({ ...tree, 'about.html': '<p>About us</p>' }, 'Add about page', 'Priya', base)
      const mine = { ...tree, 'footer.html': '<footer>2026</footer>' }
      state.branches.main = at(mine, 'Add footer', 'You', base); git.checkoutTree(mine)
    }),
    done: s => { const g = new Git(s); const r = s.remote.branches.main; return r === s.branches.main && Object.keys(g.tree(r)).includes('about.html') && Object.keys(g.tree(r)).includes('footer.html') } },
  { id: 'conflict', title: 'Merge conflict', xp: 250,
    story: 'You and Priya both changed the same line of index.html. Merge her branch, then decide what the line should say: replace the whole file without the <<<<<<< ======= >>>>>>> markers, add it and commit.',
    goal: 'Finish the merge with a clean index.html', hints: ['git merge priya', 'cat index.html', 'echo "<h1>Welcome to Campus Commons</h1>" > index.html', 'git add index.html', 'git commit -m "Merge priya and resolve heading"'],
    start: () => seeded((state, git, at) => {
      const base = at({ 'index.html': '<h1>Hello</h1>' }, 'First commit')
      state.branches.priya = at({ 'index.html': '<h1>Hello, Hyderabad!</h1>' }, 'Change heading', 'Priya', base)
      const mine = { 'index.html': '<h1>Welcome, students!</h1>' }
      state.branches.main = at(mine, 'Change heading', 'You', base); git.checkoutTree(mine)
    }),
    done: s => { const head = s.commits[s.branches.main]; return Boolean(head && head.parents.length === 2 && !s.merging && !Object.values(head.tree).some(text => text.includes('<<<<<<<'))) } },
]

// ---------------------------------------------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------------------------------------------
export async function gitLab({ app, params, show, api, safe, notify, openDialog, session }) {
  const view = params.get('view') === 'setup' ? 'setup' : 'quest'
  const progress = await api('git-lab')
  const done = new Set(progress.levels)
  const tabs = `<nav class="subnav" aria-label="Git Lab"><a class="button" href="/?page=git-lab" ${view === 'quest' ? 'aria-current="page"' : ''}>🎮 Git Quest</a>
    <a class="button" href="/?page=git-lab&view=setup" ${view === 'setup' ? 'aria-current="page"' : ''}>🔗 Set up Git & GitHub <small class="muted">(optional)</small></a></nav>`
  const intro = view === 'quest'
    ? 'Learn Git by playing. A safe practice terminal: type real commands, nothing on your computer is touched.'
    : 'Install Git on your own computer and connect it to GitHub, step by step. We check GitHub to confirm it worked.'
  if (view === 'setup') return setup()

  let current = LEVELS.find(level => !done.has(level.id)) || LEVELS[0]
  let state, history = [], historyIndex = 0
  const xp = () => LEVELS.filter(level => done.has(level.id)).reduce((total, level) => total + level.xp, 0)
  show(`<section class="hero"><h1>Git Lab</h1><p>${intro}</p></section>${tabs}
    <div class="gq">
      <aside class="gq-levels panel"><div class="gq-score"><b id="gq-xp">${xp()}</b><span>XP</span><small id="gq-count">${done.size}/${LEVELS.length} levels</small></div>
        <div class="gq-bar"><i id="gq-bar" style="width:${done.size / LEVELS.length * 100}%"></i></div>
        <ol id="gq-list">${LEVELS.map((level, index) => `<li><button type="button" data-level="${level.id}"><span class="gq-dot">${done.has(level.id) ? '✓' : index + 1}</span>${safe(level.title)}</button></li>`).join('')}</ol></aside>
      <section class="gq-main">
        <div class="panel gq-brief"><div class="gq-brief-head"><h2 id="gq-title"></h2><span class="badge" id="gq-reward"></span></div>
          <p id="gq-story"></p><p class="gq-goal">🎯 <b>Goal:</b> <span id="gq-goal"></span></p>
          <div class="actions"><button type="button" id="gq-hint">💡 Hint</button><button type="button" id="gq-reset">↺ Restart level</button></div>
          <ol class="gq-hints" id="gq-hints" hidden></ol></div>
        <div class="gq-terminal" id="gq-terminal"><div class="gq-term-bar"><i></i><i></i><i></i><span>student@campus: ~/project</span></div>
          <div class="gq-output" id="gq-output" role="log" aria-live="polite"></div>
          <form id="gq-form" class="gq-input"><span class="gq-prompt" id="gq-prompt">$</span><input id="gq-command" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Type a command" placeholder="type a command, e.g. git status"></form></div>
        <div class="gq-success panel" id="gq-success" hidden></div>
      </section>
      <aside class="gq-repo panel" id="gq-repo" aria-label="Repository view"></aside>
    </div>`)
  const $ = id => app.querySelector('#' + id)
  const output = $('gq-output'), input = $('gq-command')
  const colour = text => safe(text).replace(/&lt;([gry])&gt;([\s\S]*?)&lt;\/\1&gt;/g, '<span class="gq-$1">$2</span>')
  const print = (text, kind = '') => { if (text) output.insertAdjacentHTML('beforeend', `<pre class="${kind}">${kind === 'gq-cmd' ? safe(text) : colour(text)}</pre>`); output.scrollTop = output.scrollHeight }
  function drawRepo() {
    const git = new Git(state)
    $('gq-prompt').innerHTML = state.initialized ? `<span class="gq-branch">(${safe(state.head)}${state.merging ? '|MERGING' : ''})</span> $` : '$'
    const { staged, unstaged, untracked } = state.initialized ? git.status() : { staged: [], unstaged: [], untracked: [] }
    const mark = name => untracked.includes(name) ? ['untracked', 'gq-r'] : unstaged.some(([, n]) => n === name) ? ['modified', 'gq-y']
      : staged.some(([, n]) => n === name) ? ['staged', 'gq-g'] : ['committed', '']
    const names = [...new Set([...Object.keys(state.files), ...staged.map(([, n]) => n)])].sort()
    const filesHtml = `<h3>Files</h3><ul class="gq-files">${names.map(name => { const [label, cls] = state.initialized ? mark(name) : ['', '']
      return `<li><span>📄 ${safe(name)}</span>${label ? `<small class="${cls}">${label}</small>` : ''}</li>` }).join('') || '<li class="muted">empty folder</li>'}</ul>`
    if (!state.initialized) { $('gq-repo').innerHTML = `<h3>Repository</h3><p class="muted">Not a Git repository yet.</p>${filesHtml}`; return }
    const commits = []
    const walk = start => { let cursor = start; while (cursor && !commits.includes(cursor)) { commits.push(cursor); cursor = state.commits[cursor].parents[0] } }
    for (const id of Object.values(state.branches)) walk(id)
    walk(state.remote.branches.main)
    const labels = id => [...Object.entries(state.branches).filter(([, t]) => t === id).map(([n]) => `<span class="gq-tag${n === state.head ? ' is-head' : ''}">${n === state.head ? 'HEAD → ' : ''}${safe(n)}</span>`),
      ...(state.remote.branches.main === id ? ['<span class="gq-tag is-remote">origin/main</span>'] : [])].join('')
    $('gq-repo').innerHTML = `<h3>Branch</h3><p><span class="gq-tag is-head">${safe(state.head)}</span>${state.remotes.origin ? ' <span class="muted">· linked to GitHub</span>' : ''}</p>
      ${filesHtml}<h3>Commits</h3><ul class="gq-commits">${commits.slice(0, 8).map(id => `<li><code>${id}</code> ${safe(state.commits[id].message)}
        <small class="muted">${safe(state.commits[id].author)}</small>${labels(id)}</li>`).join('') || '<li class="muted">No commits yet</li>'}</ul>`
  }
  function load(level) {
    current = level
    state = level.start()
    output.innerHTML = ''
    $('gq-title').textContent = level.title
    $('gq-reward').textContent = '+' + level.xp + ' XP'
    $('gq-story').textContent = level.story
    $('gq-goal').textContent = level.goal
    $('gq-hints').hidden = true
    $('gq-hints').innerHTML = level.hints.map(hint => `<li><code>${safe(hint)}</code> <button type="button" data-use="${safe(hint)}">Use</button></li>`).join('')
    $('gq-success').hidden = true
    for (const button of app.querySelectorAll('[data-level]')) button.toggleAttribute('aria-current', button.dataset.level === level.id)
    print(`Level ${LEVELS.indexOf(level) + 1} · ${level.title} — type "help" any time.`, 'gq-muted')
    drawRepo()
    input.focus()
  }
  async function complete() {
    const first = !done.has(current.id)
    done.add(current.id)
    const next = LEVELS.find(level => !done.has(level.id))
    $('gq-success').hidden = false
    $('gq-success').innerHTML = `<div class="gq-win">🎉</div><div><h3>Level complete!</h3><p>${first ? `+${current.xp} XP. ` : ''}${next ? `Next up: <b>${safe(next.title)}</b>` : 'You finished Git Quest! You know the Git workflow used in real teams.'}</p></div>
      ${next ? '<button type="button" class="primary" id="gq-next">Next level →</button>' : '<a class="button primary" href="/?page=git-lab&view=setup">Set up real Git & GitHub →</a>'}`
    $('gq-next')?.addEventListener('click', () => load(next))
    for (const button of app.querySelectorAll('[data-level]')) if (done.has(button.dataset.level)) button.querySelector('.gq-dot').textContent = '✓'
    $('gq-xp').textContent = xp()
    $('gq-count').textContent = `${done.size}/${LEVELS.length} levels`
    $('gq-bar').style.width = done.size / LEVELS.length * 100 + '%'
    if (first) api('git-lab/level', 'PUT', { level: current.id }).catch(() => notify('Progress could not be saved. Check your connection.'))
  }
  function execute(line) {
    print((state.initialized ? `(${state.head}) $ ` : '$ ') + line, 'gq-cmd')
    const result = run(state, line)
    if (result?.clear) output.innerHTML = ''
    else print(result)
    drawRepo()
    if (current.done(state) && $('gq-success').hidden) complete()
  }
  $('gq-form').addEventListener('submit', event => {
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
  $('gq-hint').addEventListener('click', () => { $('gq-hints').hidden = !$('gq-hints').hidden })
  $('gq-hints').addEventListener('click', event => { const use = event.target.closest('[data-use]'); if (use) { input.value = use.dataset.use; input.focus() } })
  $('gq-reset').addEventListener('click', () => load(current))
  $('gq-list').addEventListener('click', event => { const pick = event.target.closest('[data-level]'); if (pick) load(LEVELS.find(level => level.id === pick.dataset.level)) })
  $('gq-terminal').addEventListener('click', () => input.focus())
  load(current)

  // ------------------------------------------------------------------------------------------------------------
  // Optional real setup: personalised commands, copy buttons, and verification against GitHub's public data.
  // ------------------------------------------------------------------------------------------------------------
  function setup() {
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
    const checked = key => saved.done?.[key] ? 'checked' : ''
    const step = (key, number, title, body) => `<li class="panel gs-step"><label class="gs-check"><input type="checkbox" data-step="${key}" ${checked(key)}><span>${number}</span></label>
      <div><h3>${title}</h3>${body}</div></li>`
    show(`<section class="hero"><h1>Git Lab</h1><p>${intro}</p></section>${tabs}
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
    for (const option of app.querySelectorAll('[name="gs-os"]')) option.addEventListener('change', () => { persist({ os: option.value }); setup() })
    app.querySelector('#gs-email').addEventListener('change', event => { persist({ email: event.target.value.trim() }); setup() })
    app.querySelector('#gs-username').addEventListener('change', event => { persist({ username: event.target.value.trim().replace(/^@/, '') }); setup() })
    app.dataset.copyBound = '1'
    for (const box of app.querySelectorAll('[data-step]')) box.addEventListener('change', () => persist({ done: { ...saved.done, [box.dataset.step]: box.checked } }))
    if (!app.dataset.copyBound) app.addEventListener('click', async event => {
      const copy = event.target.closest('[data-copy]')
      if (copy) { await navigator.clipboard.writeText(copy.dataset.copy).catch(() => {}); copy.textContent = 'Copied ✓'; setTimeout(() => { copy.textContent = 'Copy' }, 1500) }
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
        if (check.verified) { notify('GitHub connected! 🎉'); setTimeout(setup, 1800) }
      } catch (error) { result.innerHTML = `<p class="error">${safe(error.message)}</p>` }
      finally { event.target.disabled = false }
    })
  }
}

// Exposed for tests.
export const gitQuest = { run, LEVELS, freshRepo, Git }
