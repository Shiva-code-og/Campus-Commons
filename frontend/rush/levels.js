// Git Rush: levels, modes, judging and scoring. Plain JavaScript with no 3D code, so the server imports this same
// file to replay a run and recompute its score (nothing the browser reports is trusted).
//
// Every wall is one step of a real workflow. A choice is correct when running it on the simulated repository
// reaches the step's goal (goal(after, output, before)), not when it matches a string, so other valid commands
// (git checkout feature for git switch feature, git merge origin/main for git pull) are accepted too.
// Wrong choices run on a copy of the repository and never change it.
import { gitQuest } from '../git-lab-client.js'

const { run, freshRepo, Git, script } = gitQuest
const copy = value => JSON.parse(JSON.stringify(value))
const head = state => new Git(state).headId()
const commits = state => Object.keys(state.commits).length
const clean = state => new Git(state).status().clean
const plain = text => String(text ?? '').replace(/<\/?[a-z]>/g, '')

// One line on what each command does, shown when a wrong passage is chosen and in the learn screen.
export const DOES = {
  config: 'git config sets or shows settings, like your name and email.',
  init: 'git init turns the current folder into a new, empty Git repository.',
  status: 'git status shows what changed: untracked, modified and staged files.',
  add: 'git add copies a file into the staging area, ready for the next commit.',
  commit: 'git commit saves everything in the staging area as a new snapshot.',
  log: 'git log lists the commits on the current branch, newest first.',
  branch: 'git branch lists branches, or creates one where you are now.',
  switch: 'git switch moves you to another branch (-c creates it first).',
  checkout: 'git checkout is the older way to switch branches.',
  merge: 'git merge brings another branch\'s commits into the branch you are on.',
  remote: 'git remote add connects your repository to one on GitHub.',
  push: 'git push uploads your commits to the remote (GitHub).',
  fetch: 'git fetch downloads new commits from the remote without changing your files.',
  pull: 'git pull downloads new commits and merges them into your branch.',
  clone: 'git clone copies a whole repository from GitHub onto your computer.',
  restore: 'git restore throws away changes to a file (--staged unstages it).',
  revert: 'git revert makes a new commit that undoes an earlier one. History is kept.',
  reset: 'git reset moves your branch back to an earlier commit. --hard also wipes your files.',
  diff: 'git diff shows the exact lines you changed.',
}
export const subOf = line => (line.trim().split(/\s+/)[0] === 'git' ? line.trim().split(/\s+/)[1] : null) || ''

// The symbol on each passage comes from the command itself, never from whether it is the answer.
const ICONS = { config: '🪪', init: '📁', status: '🔍', add: '🗂️', commit: '💾', log: '🕒', branch: '🌿', switch: '🧭', checkout: '🧭',
  merge: '🔀', remote: '🔗', push: '📤', fetch: '📥', pull: '📥', clone: '📦', restore: '↩️', revert: '⏪', reset: '⏮️', diff: '📝' }
export const iconOf = line => ICONS[subOf(line)] || '❔'

export const MODES = {
  training: { label: 'Training', blurb: 'Walls wait for you. No lives lost. Explanations stay on screen.', choices: 3, wallTime: 0, lives: Infinity, task: true, points: 0 },
  easy: { label: 'Easy', blurb: 'Slow walls, three passages, the task is shown.', choices: 3, wallTime: 15, lives: 3, task: true, points: 100 },
  medium: { label: 'Medium', blurb: 'Faster walls and four passages.', choices: 4, wallTime: 12, lives: 3, task: true, points: 150 },
  hard: { label: 'Hard', blurb: 'Look-alike commands, no task text: read the repository and decide.', choices: 4, wallTime: 10, lives: 3, task: false, tricky: true, points: 200 },
  endless: { label: 'Endless', blurb: 'Every level back to back, faster and faster. How far can you get?', choices: 4, wallTime: 13, lives: 3, task: true, points: 150, ramp: true },
}

// Starting repositories.
const ME = ['git config --global user.name "Asha"', 'git config --global user.email "asha@college.edu"']
const SITE = ['echo "<h1>Hello</h1>" > index.html', 'echo "# Campus site" > README.md']
const URL = 'https://github.com/asha/site.git'
const build = lines => script(freshRepo(), lines)
const firstCommit = () => build([...ME, 'git init', ...SITE, 'git add .', 'git commit -m "First commit"'])
const withUpstream = state => Object.assign(state, { upstream: { url: URL, tree: { 'index.html': '<h1>Hello</h1>', 'README.md': '# Campus site' }, message: 'First commit', author: 'Asha' } })

export const LEVELS = [
  {
    id: 'identity', n: 1, env: 'lava', title: 'Developer Identity', objective: 'Tell Git who you are, then check what it saved.',
    start: () => freshRepo(),
    steps: [
      { cmd: 'git config --global user.name "Asha"', task: 'Set your name, so commits say who made them', explain: 'Saves your name in Git\'s settings. --global means it is used in every project on this computer.',
        goal: after => Boolean(after.config.name), wrong: ['git init', 'git commit -m "Hello"', 'git push'], tricky: ['git config user.name'],
        hint: 'Git needs to know who you are before anything else. The command that changes settings is git config.' },
      { cmd: 'git config --global user.email "asha@college.edu"', task: 'Set your email (GitHub links commits to it)', explain: 'Saves your email. GitHub uses it to connect commits to your account.',
        goal: after => Boolean(after.config.email), wrong: ['git config --global user.name "Asha"', 'git status', 'git log'], tricky: ['git config --global user.mail "asha@college.edu"'],
        hint: 'Same command as the name, but the setting is user.email.' },
      { cmd: 'git config --list', task: 'Check what Git saved', explain: 'Prints every setting, so you can check your name and email are right.',
        goal: (after, out) => out.includes('user.email='), wrong: ['git status', 'git log', 'git init'], tricky: ['git config --global'],
        hint: 'You want to list the settings, so ask git config for its list.' },
    ],
  },
  {
    id: 'foundation', n: 2, env: 'lava', title: 'Repository Foundation', objective: 'Turn the project folder into a Git repository and look around.',
    start: () => build([...ME, ...SITE]),
    steps: [
      { cmd: 'git init', task: 'Start tracking this folder with Git', explain: 'Creates a hidden .git folder. From now on Git can track this project.',
        goal: (after, out, before) => after.initialized && !before.initialized, wrong: ['git status', 'git commit -m "Start"', 'git push'], tricky: ['git int'],
        hint: 'Nothing works until the folder is a repository. Which command starts one?' },
      { cmd: 'git status', task: 'See which files Git has noticed', explain: 'Shows untracked files (new to Git), changes, and what is staged. Use it all the time.',
        goal: (after, out) => out.includes('Untracked files'), wrong: ['git log', 'git init', 'git push'], tricky: ['git stats'],
        hint: 'You want the current state of your files, not history.' },
    ],
  },
  {
    id: 'first-commit', n: 3, env: 'lava', title: 'First Commit', objective: 'Save index.html in your very first commit, then see it in the history.',
    start: () => build([...ME, 'git init', ...SITE]),
    steps: [
      { cmd: 'git add index.html', task: 'Put index.html in the staging area', explain: 'Copies index.html into the staging area: the list of changes for the next commit.',
        goal: (after, out, before) => 'index.html' in after.index && !('index.html' in before.index), wrong: ['git commit -m "First commit"', 'git push', 'git log'], tricky: ['git add index.htm', 'git add'],
        hint: 'A commit only saves what is staged. Stage the file first.' },
      { cmd: 'git commit -m "First commit"', task: 'Save the staged file as a snapshot', explain: 'Creates a commit (a snapshot) from everything staged, with your message.',
        goal: (after, out, before) => Boolean(head(after)) && !head(before), wrong: ['git add index.html', 'git push', 'git status'], tricky: ['git commit "First commit"', 'git comit -m "First commit"'],
        hint: 'The file is staged. Now save it, with a message after -m.' },
      { cmd: 'git log --oneline', task: 'See your commit in the history', explain: 'Lists commits, one line each: id and message.',
        goal: (after, out, before) => out.includes('First commit') && commits(after) === commits(before), wrong: ['git init', 'git add .', 'git push'], tricky: ['git logs'],
        hint: 'History lives in the log.' },
    ],
  },
  {
    id: 'branching', n: 4, env: 'fortress', title: 'Branching', objective: 'Make branches so new work stays separate from main.',
    start: firstCommit,
    steps: [
      { cmd: 'git branch feature', task: 'Create a branch called feature (stay on main)', explain: 'Creates a new label, feature, on the commit you are on. You stay on main.',
        goal: (after, out, before) => Boolean(after.branches.feature) && !before.branches.feature && after.head === 'main', wrong: ['git switch feature', 'git merge feature', 'git commit -m "feature"'], tricky: ['git branch'],
        hint: 'Just create it. Moving onto it is a different command.' },
      { cmd: 'git switch feature', task: 'Move onto the feature branch', explain: 'Moves HEAD to feature. New commits will go on feature, not main.',
        goal: after => after.head === 'feature', wrong: ['git branch feature', 'git merge feature', 'git init'], tricky: ['git switch -c feature'],
        hint: 'The branch already exists. You only need to move onto it.' },
      { cmd: 'git switch -c login', task: 'Create a login branch and move onto it, in one go', explain: '-c creates the branch and switches to it in one step.',
        goal: (after, out, before) => after.head === 'login' && !before.branches.login, wrong: ['git switch login', 'git branch', 'git merge login'], tricky: ['git branch -c login'],
        hint: 'login does not exist yet. One flag on git switch creates it first.' },
    ],
  },
  {
    id: 'merging', n: 5, env: 'fortress', title: 'Merging', objective: 'Bring two branches into main, including one that conflicts.',
    start: () => build([...ME, 'git init', 'echo "<h1>Hi</h1>" > index.html', 'echo "body { color: black }" > style.css', 'git add .', 'git commit -m "Start"',
      'git switch -c feature', 'echo "<nav>Menu</nav>" > nav.html', 'git add .', 'git commit -m "Add nav"',
      'git switch main', 'git switch -c design', 'echo "body { color: navy }" > style.css', 'git add .', 'git commit -m "Navy text"',
      'git switch main', 'echo "body { color: green }" > style.css', 'git add .', 'git commit -m "Green text"']),
    steps: [
      { cmd: 'git merge feature', task: 'You are on main. Bring in the feature branch (it added nav.html)', explain: 'Joins feature\'s commits into main. They changed different files, so Git combines them by itself.',
        goal: after => after.head === 'main' && 'nav.html' in after.files && !after.merging, wrong: ['git switch feature', 'git branch feature', 'git push'], tricky: ['git merge featur'],
        hint: 'Stay on main and pull the other branch\'s work in.' },
      { cmd: 'git merge design', task: 'Now bring in design (it also changed style.css)', explain: 'Both branches changed the same line, so Git stops and marks a conflict for you to fix.',
        goal: after => Boolean(after.merging), wrong: ['git commit -m "Merge design"', 'git switch design', 'git branch design'], tricky: ['git merge desing'],
        hint: 'Same command as before, a different branch.' },
      { setup: state => { state.files['style.css'] = 'body { color: navy }' }, story: 'You open style.css, keep the navy colour and delete the conflict markers.',
        cmd: 'git add style.css', task: 'Tell Git the conflict in style.css is fixed', explain: 'Staging the fixed file marks the conflict as resolved.',
        goal: after => after.index['style.css'] === 'body { color: navy }' && Boolean(after.merging), wrong: ['git commit -m "Merge design"', 'git merge design', 'git restore style.css'], tricky: ['git add style.cs'],
        hint: 'Git will not commit until you stage the file you fixed.' },
      { cmd: 'git commit -m "Merge design"', task: 'Finish the merge', explain: 'Creates the merge commit. It has two parents: main and design.',
        goal: after => !after.merging && head(after) && after.commits[head(after)].parents.length === 2, wrong: ['git merge design', 'git add style.css', 'git push'], tricky: ['git commit'],
        hint: 'Everything is staged. Save the merge with a message.' },
    ],
  },
  {
    id: 'remote', n: 6, env: 'factory', title: 'Remote Repositories', objective: 'Put your project on GitHub, get a teammate\'s work, then clone it on a new laptop.',
    start: () => withUpstream(build([...ME, 'git init', ...SITE, 'git add .', 'git commit -m "First commit"', 'echo "<p>About</p>" > about.html', 'git add .', 'git commit -m "About page"'])),
    steps: [
      { cmd: `git remote add origin ${URL}`, task: 'Connect this repository to your GitHub repository', explain: 'Saves GitHub\'s address under the short name origin.',
        goal: after => Boolean(after.remotes.origin), wrong: ['git push', 'git pull', `git clone ${URL}`], tricky: [`git remote origin ${URL}`],
        hint: 'Git does not know where GitHub is yet. Add a remote.' },
      { cmd: 'git push -u origin main', task: 'Upload your commits to GitHub', explain: 'Sends main\'s commits to origin. -u remembers it, so next time plain git push works.',
        goal: after => after.remote.branches.main && after.remote.branches.main === head(after), wrong: ['git pull', 'git fetch', 'git commit -m "Upload"'], tricky: ['git push -u origin master'],
        hint: 'Uploading is push. The branch here is main.' },
      { setup: state => { const git = new Git(state); const base = state.remote.branches.main
          state.remote.branches.main = git.commit('Fix footer', [base], { ...git.tree(base), 'footer.html': '<footer>2026</footer>' }, 'Ravi') },
        story: 'Your teammate Ravi just pushed a commit to GitHub.',
        cmd: 'git fetch', task: 'Download Ravi\'s commit without touching your files yet', explain: 'Downloads new commits from GitHub. Your branch and files stay the same until you merge.',
        goal: (after, out, before) => out.startsWith('From') && head(after) === head(before), wrong: ['git pull', 'git push', 'git status'], tricky: ['git fetch-all'],
        hint: 'You only want to download, not merge yet.' },
      { cmd: 'git pull', task: 'Now bring Ravi\'s commit into your branch', explain: 'Downloads and merges, so your main matches GitHub.',
        goal: (after, out, before) => head(after) === after.remote.branches.main && head(after) !== head(before), wrong: ['git push', 'git fetch', `git clone ${URL}`], tricky: ['git pul'],
        hint: 'Push would be rejected: GitHub has work you do not. Get it first.' },
      { setup: () => withUpstream(build(ME)), story: 'New laptop! There is no project on it yet.',
        cmd: `git clone ${URL}`, task: 'Get the whole project from GitHub onto this laptop', explain: 'Copies the repository, its history and the origin connection, in one command.',
        goal: after => after.initialized && Boolean(after.remotes.origin), wrong: ['git init', 'git pull', 'git push'], tricky: ['git clone https://github.com/asha/sites.git'],
        hint: 'git init would make an empty repository. You want a copy of the one on GitHub.' },
    ],
  },
  {
    id: 'recovery', n: 7, env: 'factory', title: 'Recovery', objective: 'Undo mistakes safely: a bad edit, a bad commit, and a commit you should not have made.',
    start: () => build([...ME, 'git init', 'echo "<h1>Hello</h1>" > index.html', 'git add .', 'git commit -m "Home page"',
      'echo "<p>About us</p>" > about.html', 'git add .', 'git commit -m "Add about page"', 'echo "oops" > index.html']),
    steps: [
      { cmd: 'git restore index.html', task: 'You broke index.html. Throw away that edit', explain: 'Puts the file back to how it was in the last commit. The edit is gone for good.',
        goal: (after, out, before) => clean(after) && head(after) === head(before), wrong: ['git add index.html', 'git commit -m "Fix"', 'git reset --hard HEAD~1'], tricky: ['git restore index.htm'],
        hint: 'Only the file is wrong, not a commit. Restore it.' },
      { cmd: 'git revert HEAD', task: 'Your team already has "Add about page", and it broke the site. Undo it, keeping history', explain: 'Adds a new commit that does the opposite of HEAD. Safe for shared work: nobody\'s history is rewritten.',
        goal: (after, out, before) => commits(after) === commits(before) + 1 && !('about.html' in after.files), wrong: ['git reset --hard HEAD~1', 'git restore about.html', 'git log'], tricky: ['git revert'],
        hint: 'Others have that commit, so do not rewrite history. Add an undo commit instead.' },
      { setup: state => { script(state, ['echo "password=123" > secrets.txt', 'git add .', 'git commit -m "Add secrets"']) },
        story: 'Oops: you just committed secrets.txt. Nobody has it yet.',
        cmd: 'git reset HEAD~1', task: 'Undo that commit, but keep the file on disk so you can fix it', explain: 'Moves main back one commit. The file stays in your folder, now unstaged.',
        goal: (after, out, before) => head(after) === before.commits[head(before)].parents[0] && 'secrets.txt' in after.files, wrong: ['git revert HEAD', 'git reset --hard HEAD~1', 'git restore secrets.txt'], tricky: ['git reset HEAD~2'],
        hint: 'Nobody has it, so you may move the branch back. Do not use --hard: it deletes the file.' },
    ],
  },
  {
    id: 'workflow', n: 8, env: 'factory', title: 'Complete Workflow', objective: 'A real feature, start to finish: branch, build, commit, merge, share.',
    start: () => { const state = withUpstream(build(ME)); run(state, `git clone ${URL}`); return state },
    steps: [
      { cmd: 'git switch -c navbar', task: 'Start a new branch for the navbar', explain: 'Creates navbar and moves onto it, so main stays safe while you work.',
        goal: (after, out, before) => after.head === 'navbar' && !before.branches.navbar, wrong: ['git switch navbar', 'git merge navbar', 'git push'], tricky: ['git switch -C'],
        hint: 'New work, new branch: create it and move onto it.' },
      { setup: state => { state.files['nav.html'] = '<nav>Home · About</nav>' }, story: 'You build the navbar in nav.html.',
        cmd: 'git add nav.html', task: 'Stage nav.html', explain: 'Stages the new file for the next commit.',
        goal: after => 'nav.html' in after.index, wrong: ['git commit -m "Add navbar"', 'git push', 'git restore nav.html'], tricky: ['git add nav.htm'],
        hint: 'The file is new and untracked. Stage it first.' },
      { cmd: 'git commit -m "Add navbar"', task: 'Commit the navbar', explain: 'Saves the staged navbar as a commit on the navbar branch.',
        goal: (after, out, before) => commits(after) === commits(before) + 1 && after.head === 'navbar', wrong: ['git push', 'git merge main', 'git add nav.html'], tricky: ['git commit -m'],
        hint: 'It is staged. Save it with a message.' },
      { cmd: 'git switch main', task: 'Go back to main', explain: 'Moves to main, so the merge brings navbar into it.',
        goal: after => after.head === 'main', wrong: ['git switch -c main', 'git merge navbar', 'git branch main'], tricky: ['git switch mian'],
        hint: 'You merge into the branch you are on. Get onto main.' },
      { cmd: 'git merge navbar', task: 'Bring the navbar into main', explain: 'main has not moved, so Git just slides main forward (a fast-forward).',
        goal: after => after.head === 'main' && 'nav.html' in after.files, wrong: ['git merge main', 'git push', 'git pull'], tricky: ['git merge nav'],
        hint: 'Join the navbar branch into main.' },
      { cmd: 'git push', task: 'Share main with your team on GitHub', explain: 'Uploads main, now with the navbar, to GitHub.',
        goal: after => after.remote.branches.main === head(after), wrong: ['git pull', 'git fetch', 'git commit -m "Done"'], tricky: ['git psuh'],
        hint: 'Your team gets it when you upload it.' },
    ],
  },
]
export const ENVS = {
  lava: { name: 'Lava Dungeon', sky: ['#33304a', '#c8683a'], fog: '#6a4236', lava: '#ff5a1a', light: '#ffc08a' },
  fortress: { name: 'Stone Fortress', sky: ['#2a3a52', '#b97a5c'], fog: '#5e5856', lava: '#ff7a2a', light: '#ffd8b0' },
  factory: { name: 'Iron Works', sky: ['#24323a', '#9a6a4e'], fog: '#4c4a48', lava: '#ff8a3a', light: '#ffe0b0' },
}

// Run a command on a copy of the repository and judge it. The real repository changes only when the caller keeps `after`.
export function judge(state, step, line) {
  const after = copy(state)
  let out
  try { out = plain(run(after, line)) } catch (error) { out = 'error: ' + error.message }
  let ok = false
  try { ok = Boolean(step.goal(after, out, state)) } catch { ok = false }
  return { ok, out, after }
}

// Why a choice was wrong: what the command does, and what Git actually said when it ran.
export function whyWrong(step, line, out) {
  const sub = subOf(line)
  const said = plain(out).split('\n').map(text => text.trim()).filter(Boolean).slice(0, 2).join(' ')
  return {
    does: DOES[sub] || `"git ${sub}" is not a Git command. Check the spelling.`,
    said: said || 'It ran, but it does not do what this step needs.',
    hint: step.hint,
  }
}

// The passages for one wall: the right command and some wrong ones, shuffled. random() is injectable for tests.
export function optionsFor(step, mode, random = Math.random) {
  const config = MODES[mode] || MODES.easy
  const pool = [...(config.tricky ? step.tricky || [] : []), ...step.wrong]
  const wrong = []
  for (const line of pool) if (wrong.length < config.choices - 1 && !wrong.includes(line)) wrong.push(line)
  const options = [step.cmd, ...wrong]
  for (let i = options.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [options[i], options[j]] = [options[j], options[i]] }
  return options
}
export const allowedLines = step => new Set([step.cmd, ...step.wrong, ...(step.tricky || [])])
export const starsFor = mistakes => mistakes === 0 ? 3 : mistakes === 1 ? 2 : 1

// A run, step by step. Used by the game while playing and by the server to replay the same picks.
// level: a level id or 'endless'. Each pick() returns { ok, out, after, why } or null when the run is over.
// Daily challenge: the same three levels for everyone on a given day (India time), played back to back on Medium.
export const DAILY = /^daily:(\d{4}-\d{2}-\d{2})$/
export const todayIST = (now = Date.now()) => new Date(now + 5.5 * 3600_000).toISOString().slice(0, 10)
export const hashText = text => { let h = 2166136261; for (const c of String(text)) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h }
export function dailyLevels(day) {
  let h = hashText('daily|' + day)
  const next = () => (h = (Math.imul(h, 1103515245) + 12345) >>> 0) / 4294967296
  const picked = new Set()
  while (picked.size < 3) picked.add(Math.floor(next() * LEVELS.length))
  return [...picked].sort((a, b) => a - b).map(i => LEVELS[i])
}

export function createRun(levelId, mode) {
  const config = MODES[mode]
  const endless = levelId === 'endless'
  const daily = DAILY.exec(String(levelId))
  const order = endless ? LEVELS : daily ? dailyLevels(daily[1]) : LEVELS.filter(level => level.id === levelId)
  if (!config || !order.length || (endless !== (mode === 'endless')) || (daily && mode !== 'medium')) return null
  let levelIndex = 0, stepIndex = 0, state = null, story = null
  const stats = { score: 0, combo: 0, bestCombo: 0, mistakes: 0, walls: 0, done: false, over: false, history: [], mastery: {} }
  const level = () => order[levelIndex % order.length]
  const step = () => level().steps[stepIndex]
  const enter = () => {
    const current = step()
    story = current.story || null
    if (current.setup) { const replaced = current.setup(state); if (replaced) state = replaced }
  }
  const begin = () => { state = level().start(); stepIndex = 0; enter() }
  begin()
  return {
    get state() { return state },
    get level() { return level() },
    get step() { return step() },
    get stepIndex() { return stepIndex },
    get story() { return story },
    get lives() { return config.lives - stats.mistakes },
    stats,
    config,
    pick(line) {
      if (stats.done || stats.over || typeof line !== 'string' || line.length > 200) return null
      const current = step()
      const result = judge(state, current, line)
      const sub = subOf(line) || 'other'
      const mastery = stats.mastery[sub] ??= { ok: 0, miss: 0 }
      stats.history.push({ level: level().id, step: stepIndex, line, ok: result.ok })
      if (result.ok) {
        mastery.ok++
        stats.combo++; stats.walls++
        stats.bestCombo = Math.max(stats.bestCombo, stats.combo)
        if (config.points) stats.score += config.points + 20 * Math.min(stats.combo - 1, 10)
        state = result.after
        story = null
        stepIndex++
        if (stepIndex >= level().steps.length) {
          if (endless || levelIndex + 1 < order.length) { levelIndex++; begin() }
          else { stats.done = true; if (config.points && Number.isFinite(config.lives)) stats.score += 50 * (config.lives - stats.mistakes) }
        } else enter()
        return result
      }
      mastery.miss++
      stats.combo = 0
      stats.mistakes++
      if (stats.mistakes >= config.lives) stats.over = true
      return { ...result, why: whyWrong(current, line, result.out) }
    },
  }
}

// Server side: replay a list of picks. Valid only if every pick was a passage that wall could show, and the run
// was finished (all walls cleared) or, in Endless, ended by losing every life.
export const MAX_PICKS = 600
export function replayRun(levelId, mode, picks, pieces = null) {
  if (mode === 'training' || !Array.isArray(picks) || !picks.length || picks.length > MAX_PICKS) return null
  const runner = createRun(levelId, mode)
  if (!runner) return null
  for (const line of picks) {
    if (runner.stats.done || runner.stats.over || typeof line !== 'string' || !allowedLines(runner.step).has(line)) return null
    if (!runner.pick(line)) return null
  }
  const { stats } = runner
  const daily = DAILY.test(String(levelId))
  if (levelId === 'endless' ? !stats.over : daily ? !(stats.done || stats.over) : !stats.done) return null
  // The word-building run before the walls is optional (older clients skip it); when sent, it must check out.
  let build = null
  if (pieces != null) { build = scorePieces(levelId, mode, pieces); if (!build) return null }
  return { score: stats.score + (build?.bonus || 0), build, mistakes: stats.mistakes, walls: stats.walls, bestCombo: stats.bestCombo, stars: levelId === 'endless' || (daily && !stats.done) ? 0 : starsFor(stats.mistakes), done: stats.done, mastery: stats.mastery }
}

// ---------------------------------------------------------------------------------------------------------------
// Command pieces: before the walls, every command of the level is built word by word. Each word has a role
// (program, command, option, setting, file, branch…) with its own symbol, so students see how a command is put
// together. Decoys come from the same role, so the choice is about meaning, not about the look of a word.
// ---------------------------------------------------------------------------------------------------------------
const SUBCOMMANDS = ['init', 'status', 'add', 'commit', 'log', 'branch', 'switch', 'merge', 'remote', 'push', 'fetch', 'pull', 'clone', 'restore', 'revert', 'reset', 'config', 'diff']
const POOLS = {
  program: ['gti', 'gut', 'npm', 'get'],
  command: SUBCOMMANDS,
  option: ['--global', '--list', '-m', '-u', '-c', '--oneline', '--hard', '--soft', '--staged', '-a', '-v'],
  setting: ['user.name', 'user.email', 'user.mail', 'core.editor'],
  file: ['index.html', 'README.md', 'style.css', 'nav.html', 'app.js', 'about.html', 'secrets.txt'],
  branch: ['main', 'feature', 'login', 'navbar', 'design', 'master', 'dev'],
  remote: ['origin', 'upstream', 'github'],
  address: ['https://github.com/asha/site.git', 'https://github.com/asha/sites.git', 'github.com/asha'],
  commit: ['HEAD', 'HEAD~1', 'HEAD~2', 'main'],
  message: ['"First commit"', '"Hello"', '"Fix"', '"Asha"', '"asha@college.edu"', '"Merge design"', '"Add navbar"'],
}
export const ROLES = {
  program: { label: 'program', icon: '🛠️' }, command: { label: 'command', icon: '⌨️' }, option: { label: 'option', icon: '🚩' },
  setting: { label: 'setting', icon: '⚙️' }, file: { label: 'file', icon: '📄' }, branch: { label: 'branch', icon: '🌿' },
  remote: { label: 'remote name', icon: '☁️' }, address: { label: 'address', icon: '🔗' }, commit: { label: 'commit', icon: '📍' },
  message: { label: 'text', icon: '💬' },
}
export function piecesOf(command) {
  const words = command.match(/"[^"]*"|'[^']*'|\S+/g) || []
  return words.map((text, i) => {
    const before = words[i - 1]
    let role = 'message'
    if (i === 0) role = 'program'
    else if (i === 1 || (before === 'remote' && ['add', 'remove', 'rename'].includes(text))) role = 'command'
    else if (text.startsWith('-')) role = 'option'
    else if (/^["']/.test(text)) role = 'message'
    else if (/^https?:|github\.com/.test(text)) role = 'address'
    else if (/^user\.|^core\./.test(text)) role = 'setting'
    else if (/^HEAD/.test(text)) role = 'commit'
    else if (text === 'origin') role = 'remote'
    else if (/\.\w+$/.test(text)) role = 'file'
    else if (['switch', 'branch', 'merge', '-c', '-b', 'main', 'checkout'].includes(before) || before === 'origin') role = 'branch'
    const sub = i === 1 ? ICONS[text] : null
    return { text, role, label: ROLES[role].label, icon: sub || ROLES[role].icon }
  })
}
// A misspelt copy (Hard mode): drop one letter of a word.
const misspell = (text, random) => {
  const letters = [...text].map((c, i) => [c, i]).filter(([c]) => /[a-z]/i.test(c))
  if (letters.length < 4) return null
  const [, at] = letters[1 + Math.floor(random() * (letters.length - 2))]
  return text.slice(0, at) + text.slice(at + 1)
}
// The pieces on one row: the right next word and decoys, shuffled.
export function pieceOptions(piece, mode, random = Math.random) {
  const config = MODES[mode] || MODES.easy
  const want = config.choices - 1
  const pool = POOLS[piece.role].filter(text => text !== piece.text)
  const decoys = []
  if (config.tricky) { const typo = misspell(piece.text, random); if (typo && typo !== piece.text) decoys.push(typo) }
  const shuffled = pool.slice().sort(() => random() - .5)
  for (const text of shuffled) if (decoys.length < want && !decoys.includes(text)) decoys.push(text)
  for (const text of POOLS.option.concat(POOLS.command)) if (decoys.length < want && text !== piece.text && !decoys.includes(text)) decoys.push(text)
  const options = [piece.text, ...decoys.slice(0, want)]
  for (let i = options.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [options[i], options[j]] = [options[j], options[i]] }
  return options
}
// Score the build run: every word picked, in order (wrong picks included). Server and game use the same rule.
export function scorePieces(levelId, mode, picks) {
  const level = LEVELS.find(item => item.id === levelId), config = MODES[mode]
  if (!level || !config || mode === 'endless' || !Array.isArray(picks) || picks.length > 400) return null
  const expected = level.steps.flatMap(step => piecesOf(step.cmd).map(piece => piece.text))
  let at = 0, misses = 0, streak = 0, bonus = 0
  for (const pick of picks) {
    if (typeof pick !== 'string' || pick.length > 80 || at >= expected.length) return null
    if (pick === expected[at]) { at++; streak++; bonus += Math.round(config.points / 10) + Math.min(streak, 10) * (config.points ? 2 : 0) }
    else { misses++; streak = 0 }
  }
  if (at < expected.length) return null
  if (config.points && !misses) bonus += config.points
  return { bonus: config.points ? bonus : 0, misses, pieces: expected.length }
}
