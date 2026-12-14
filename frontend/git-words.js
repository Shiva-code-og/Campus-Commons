// Plain-English meanings for every word used in Git Lab commands. Shared by Git Lab and GitCraft.
export function tokenize(line) {
  const tokens = [], pattern = /"([^"]*)"|'([^']*)'|(>>|>)|(\S+)/g
  let match
  while ((match = pattern.exec(line))) tokens.push(match[1] !== undefined ? { value: match[1] } : match[2] !== undefined ? { value: match[2] } : match[3] ?? match[4])
  return tokens
}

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

