import test from 'node:test'
import assert from 'node:assert/strict'
import { deflateRawSync } from 'node:zlib'
import { api } from '../worker.js'
import { testDatabase } from './database.mjs'
import { starterProjects } from '../starter-projects.js'
import { parseResume, docxText } from '../../frontend/resume.js'

test('students can skip the profile, post or not, and start a team from a ready-made project', async () => {
  const DB = await testDatabase()
  const origin = 'https://campus.example'
  async function call(path, student, method = 'GET', input, expected = 200) {
    const response = await api(new Request(origin + '/api/' + path, { method, headers: { origin, 'x-campus-account-id': student },
      body: input === undefined ? undefined : JSON.stringify(input) }), DB)
    const result = await response.json()
    assert.equal(response.status, expected, JSON.stringify(result))
    return result
  }
  try {
    await call('profile', 'new', 'PUT', {}, 400)
    assert.equal((await call('profile', 'new', 'PUT', { skip: true })).profile.name, 'New student')
    await call('profile', 'other', 'PUT', { skip: true, name: 'Ravi' })
    await call('profile', 'ada', 'PUT', { name: 'Ada', college: 'College A', branch: 'CSE', year: '2nd year' })
    assert.deepEqual((await call('posts', 'new')).posts, [])
    // Students without a college are not listed, and two blank colleges are not the same campus.
    assert.deepEqual((await call('people', 'new')).people.map(person => person.name), ['Ada'])
    await call('matching', 'new', 'POST', { prompt: 'Figma' }, 400)
    // Skipping again can never wipe a finished profile.
    await call('profile', 'ada', 'PUT', { skip: true })
    assert.equal((await call('people/ada', 'new')).student.college, 'College A')

    const { starters, teams } = await call('teams', 'new')
    assert.equal(teams.length, 0)
    assert.equal(starters.length, starterProjects.length)
    assert.equal(new Set(starters.map(item => item.id)).size, starters.length)
    for (const item of starters) assert.ok(item.title.length <= 120 && item.roles.length <= 350 && item.capacity >= 2 && item.tasks.every(task => task.length <= 180))
    const [idea] = starters
    const team = { title: 'Finders', description: idea.description, roles: idea.roles, capacity: 3 }
    await call('teams', 'new', 'POST', { ...team, starter: 'unknown' }, 400)
    const { id } = await call('teams', 'new', 'POST', { ...team, starter: idea.id }, 201)
    const opened = await call('teams/' + id, 'new')
    assert.deepEqual(opened.tasks.map(task => task.title), idea.tasks)
    assert.equal(opened.members[0].role, 'Lead')
    assert.equal((await call('teams', 'ada')).teams[0].starter, idea.id)
    await call(`teams/${id}/requests`, 'ada', 'POST', { decision: 'join' })
    const plain = await call('teams', 'ada', 'POST', team, 201)
    assert.deepEqual((await call('teams/' + plain.id, 'ada')).tasks, [])
    assert.equal((await call('teams?workspace=1', 'ada')).starters, undefined)
  } finally { await DB.close() }
})

const now = new Date('2026-12-16')
const resume = `RAVI KUMAR REDDY
Hyderabad, India | +91 90000 00000 | ravi@example.com
linkedin.com/in/ravi-kumar-12 | github.com/ravikumar | https://ravi.dev

CAREER OBJECTIVE
Second-hand phone fixer turned web developer. I like building useful things.

EDUCATION
B.Tech in Computer Science and Engineering (AI & ML)
Chaitanya Deemed to be University, Hyderabad   2024 - 2028
CGPA: 8.4
Intermediate, Narayana Junior College   2022 - 2024

TECHNICAL SKILLS
Languages: Python, Java, C++
Frameworks: React, Node.js
Databases: MySQL, MongoDB

PROJECTS
• Bus Tracker – live map of college buses built with React and Firebase
• Expense splitter for hostel rooms

CERTIFICATIONS
• AWS Cloud Practitioner

HOBBIES
Cricket, Chess`

test('a resume fills in the profile form', async () => {
  const found = parseResume(resume, [], now)
  assert.equal(found.name, 'Ravi Kumar Reddy')
  assert.equal(found.college, 'Chaitanya Deemed to be University')
  assert.equal(found.branch, 'Computer Science (AI & ML)')
  assert.equal(found.year, '3rd year')
  assert.equal(found.skills, 'Python, Java, C++')
  assert.equal(found.technologies, 'React, Node.js, MySQL, MongoDB')
  assert.equal(found.github, 'https://github.com/ravikumar')
  assert.equal(found.linkedin, 'https://www.linkedin.com/in/ravi-kumar-12')
  assert.equal(found.portfolio, 'https://ravi.dev')
  assert.match(found.bio, /^Second-hand phone fixer/)
  assert.match(found.experience, /^Bus Tracker/)
  assert.equal(found.achievements, 'AWS Cloud Practitioner')
  assert.equal(found.interests, 'Cricket, Chess')
  assert.ok(found.domains.includes('Web development'))
  assert.equal(JSON.stringify(found).includes('90000'), false)
  assert.equal(JSON.stringify(found).includes('ravi@example.com'), false)

  // No skills section, links only behind words, graduation year only, one-line sections.
  const other = parseResume(`Resume\nPriya S\nFinal project student at NIAT\nEducation: B.Sc Data Science, Osmania University, expected 2027\nWorked on a Flask API with Python and Docker`,
    ['https://github.com/priya-s/chat-app', 'mailto:p@example.com'], now)
  assert.equal(other.name, 'Priya S')
  assert.equal(other.college, 'Osmania University')
  assert.equal(other.branch, 'Data Science')
  assert.equal(other.year, '3rd year')
  assert.equal(other.github, 'https://github.com/priya-s')
  assert.equal(other.skills, 'Python')
  assert.equal(other.technologies, 'Flask, Docker')
  assert.equal(parseResume('Asha Rao\nEducation\nB.Tech ECE, JNTU College of Engineering, 2018 - 2022', [], now).year, undefined)
  // Never longer than the form allows.
  const long = parseResume('Asha Rao\nProjects\n' + 'Built a thing that works well. '.repeat(200) + '\nSkills\n' + Array.from({ length: 200 }, (_, i) => 'Skill' + i).join(', '), [], now)
  assert.ok(long.experience.length <= 750 && long.skills.length <= 300)
  assert.deepEqual(parseResume('', [], now), {})
})

test('a Word resume is read without a library', async () => {
  const files = [['word/document.xml', '<w:document><w:p><w:r><w:t>Asha &amp; Co</w:t></w:r></w:p><w:p><w:t>Skills</w:t></w:p></w:document>'],
    ['word/_rels/document.xml.rels', '<Relationships><Relationship Target="https://github.com/asha"/></Relationships>']]
  const locals = [], directory = []
  let offset = 0
  for (const [name, content] of files) {
    const data = deflateRawSync(Buffer.from(content)), title = Buffer.from(name)
    const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50); local.writeUInt16LE(8, 8); local.writeUInt16LE(title.length, 26)
    const entry = Buffer.alloc(46); entry.writeUInt32LE(0x02014b50); entry.writeUInt16LE(8, 10); entry.writeUInt32LE(data.length, 20); entry.writeUInt16LE(title.length, 28); entry.writeUInt32LE(offset, 42)
    locals.push(local, title, data); directory.push(entry, title); offset += 30 + title.length + data.length
  }
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(offset, 16)
  const { text, links } = await docxText(new Uint8Array(Buffer.concat([...locals, ...directory, end])))
  assert.equal(text.trim(), 'Asha & Co\nSkills')
  assert.deepEqual(links, ['https://github.com/asha'])
})
