import test from 'node:test'
import assert from 'node:assert/strict'
import { api } from '../worker.js'
import { testDatabase } from './database.mjs'
import { drainMessageOutbox } from '../message-outbox.mjs'
import { deliverDigests, deliverInstant } from '../notification-delivery.mjs'

test('team admission, task permissions, chat, and matching use actual student records', async context => {
  const DB = await testDatabase()
  const origin = 'https://campus.example'
  async function call(path, student, method = 'GET', input, expected = 200, env = {}) {
    const response = await api(new Request(origin + '/api/' + path, {
      method, headers: { origin, 'x-campus-account-id': student },
      body: input === undefined ? undefined : JSON.stringify(input),
    }), DB, env)
    const result = await response.json()
    assert.equal(response.status, expected, JSON.stringify(result))
    return result
  }
  try {
    for (const [id, college, matching] of [['a','Campus A','no'], ['b','Campus A','yes'], ['c','Campus A','no'], ['d','Campus B','yes']]) {
      await call('profile', id, 'PUT', {
        name: id.toUpperCase(), college, matching, branch: 'Design', year: '2nd year', skills: 'Figma, React',
        availability: 'Open to collaboration',
      })
    }
    assert.deepEqual((await call('matching', 'a', 'POST', { prompt: 'Need someone with Figma' })).people.map(person => person.id), ['b'])
    await call('matching', 'a', 'POST', { prompt: 'Figma', useAI: true }, 503)
    const provider = context.mock.method(globalThis, 'fetch', async (url, options) => {
      const request = JSON.parse(options.body)
      if (String(url).includes('googleapis.com')) {
        assert.equal(options.headers['x-goog-api-key'], 'local-test')
        assert.equal(JSON.parse(request.contents[0].parts[0].text).project, 'Find a designer')
        return Response.json({ candidates: [{ content: { parts: [{ text: '["Figma"]' }] } }] })
      }
      assert.equal(options.headers.Authorization, 'Bearer test-service-token')
      if (String(url).endsWith('/index')) {
        assert.match(request.profile, /Skills: Figma/)
        assert.deepEqual(Object.keys(request), ['profile'])
        return new Response(null, { status: 204 })
      }
      assert.deepEqual(request.candidates.map(candidate => candidate.id), ['b'])
      assert.match(request.candidates[0].profile, /Skills: Figma/)
      return Response.json({ scores: { b: .76, d: 1 } })
    })
    try {
      const env = {
        GEMINI_API_KEY: 'local-test', GEMINI_MODEL: 'mock-model',
        MATCHING_SERVICE_URL: 'https://ranker.example', MATCHING_SERVICE_TOKEN: 'test-service-token',
      }
      await call('profile', 'b', 'PUT', {
        name: 'B', college: 'Campus A', matching: 'yes', branch: 'Design', year: '2nd year',
        skills: 'Figma, React', availability: 'Open to collaboration',
      }, 200, env)
      assert.equal(provider.mock.calls.filter(call => String(call.arguments[0]).endsWith('/index')).length, 1)
      const matched = await call('matching', 'a', 'POST', { prompt: 'Find a designer', useAI: true }, 200, env)
      assert.equal(matched.ai, true)
      assert.equal(matched.semantic, true)
      assert.deepEqual(matched.people.map(person => person.id), ['b'])
    } finally { provider.mock.restore() }
    const unavailable = context.mock.method(globalThis, 'fetch', async () => { throw new Error('Unavailable') })
    try {
      const fallback = await call('matching', 'a', 'POST', { prompt: 'Figma' }, 200, {
        MATCHING_SERVICE_URL:'https://ranker.example', MATCHING_SERVICE_TOKEN:'test-service-token',
      })
      assert.equal(fallback.semantic, false)
      assert.deepEqual(fallback.people.map(person => person.id), ['b'])
    } finally { unavailable.mock.restore() }
    await call('matching/b/feedback', 'a', 'POST', { helpful: true })
    const jam = { title: 'Campus Jam', description: 'Build a map', date: '2027-01-10' }
    await call('hackathons', 'a', 'POST', jam, 403)
    await call('hackathons', 'a', 'POST', jam, 403, { PLATFORM_ADMIN_IDS: 'someone-else' })
    assert.equal((await call('hackathons', 'a')).hackathons.length, 0)
    const { id: event } = await call('hackathons', 'a', 'POST', jam, 201, { PLATFORM_ADMIN_IDS: 'x, a' })
    const { id } = await call('teams', 'a', 'POST', {
      title: 'Team Map', description: 'Build a student map', roles: 'Designer', capacity: 2, hackathon: event, repository: 'https://example.com/private',
    }, 201)
    assert.equal((await call('teams/' + id, 'b')).team.repository, undefined)
    assert.equal((await call('teams?event=' + event, 'b')).teams[0].repository, undefined)
    await call('teams/' + id + '/tasks', 'b', 'POST', { title: 'Read me' }, 403)
    await call('messages/' + id + '?kind=team', 'b', 'GET', undefined, 403)
    await call('teams/' + id + '/requests', 'b', 'POST', { decision: 'join', role: 'Designer' })
    await call('teams/' + id + '/requests', 'b', 'POST', { decision: 'accepted' }, 409)
    await call('teams/' + id + '/requests', 'a', 'POST', { decision: 'invite', student: 'c' })
    const { notifications, unread } = await call('notifications', 'c')
    assert.equal(unread, 1)
    assert.equal(notifications[0].kind, 'team_invite')
    await call('notifications/preferences', 'c', 'PUT', { mode: 'instant', quietStart: 5 }, 400)
    await call('notifications/preferences', 'c', 'PUT', { mode: 'daily' })
    const notices = []
    const emit = (students, type) => notices.push({ students, type })
    await deliverInstant(DB, ['a', 'c'], emit)
    assert.deepEqual(notices, [{ students: ['a'], type: 'notifications' }])
    await deliverDigests(DB, emit)
    await deliverDigests(DB, emit)
    assert.deepEqual(notices[1], { students: ['c'], type: 'notification-digest' })
    assert.equal(notices.length, 2)
    await call('notifications', 'b', 'PUT', { through: notifications[0].id })
    assert.equal((await call('notifications', 'c')).unread, 1)
    await call('teams/' + id + '/requests', 'a', 'POST', { decision: 'accepted', student: 'b' })
    await call('teams/' + id + '/requests', 'c', 'POST', { decision: 'accepted' }, 409)
    assert.equal((await call('teams/' + id, 'b')).members.length, 2)
    assert.equal((await call('invitations', 'c')).invitations.length, 1)
    await call('teams/' + id + '/tasks/plan', 'a', 'POST', { titles: ['Create wireframes', 'Collect feedback'] })
    const { tasks } = await call('teams/' + id, 'b')
    await call('teams/' + id + '/tasks', 'b', 'PUT', { task: tasks[0].id, done: true })
    const clientId = crypto.randomUUID()
    const chatMessage = { body: 'We can start with the UI.', clientId }
    await Promise.all([
      call('messages/' + id + '?kind=team', 'a', 'POST', chatMessage, 200, { messageOutbox: true }),
      call('messages/' + id + '?kind=team', 'a', 'POST', chatMessage, 200, { messageOutbox: true }),
    ])
    await assert.rejects(drainMessageOutbox(DB, async () => { throw new Error('delivery unavailable') }), /unavailable/)
    const delivered = []
    assert.equal(await drainMessageOutbox(DB, async recipients => delivered.push(recipients.sort())), 1)
    assert.deepEqual(delivered, [['a', 'b']])
    assert.equal(await drainMessageOutbox(DB, async () => assert.fail('duplicate delivery')), 0)
    const typing = []
    const typingEnv = { emitTyping: (recipients, detail) => typing.push({ recipients, detail }) }
    await call('messages/' + id + '/typing?kind=team', 'c', 'POST', {}, 403, typingEnv)
    await call('messages/' + id + '/typing?kind=team', 'a', 'POST', {}, 200, typingEnv)
    assert.deepEqual(typing, [{ recipients: ['b'], detail: { kind: 'team', id, name: 'A' } }])
    await call('messages/' + id + '?kind=team', 'a', 'POST', { ...chatMessage, body: 'Different body' }, 409)
    assert.equal((await call('messages', 'b')).teams[0].unread, 1)
    const { messages } = await call('messages/' + id + '?kind=team', 'b')
    assert.equal(messages[0].body, 'We can start with the UI.')
    assert.equal((await call('messages', 'b')).teams[0].unread, 0)
    await call('messages/' + id + '/report?kind=team', 'b', 'POST', { message: messages[0].id, reason: 'Example report' })
    const privateSpace = await call('teams', 'a', 'POST', {
      title: 'Study group', description: 'Private design study', roles: 'Figma', capacity: 3,
      privateWorkspace: true, meetingUrl: 'https://example.com/meeting',
    }, 201)
    const space = 'teams/' + privateSpace.id
    const chat = 'messages/' + privateSpace.id + '?kind=team'
    assert.equal((await call('teams?workspace=1', 'a')).teams[0].id, privateSpace.id)
    assert.equal((await call('teams?workspace=1', 'b')).teams.length, 0)
    assert.ok((await call('teams', 'b')).teams.every(team => team.id !== privateSpace.id))
    assert.ok(!(await call('growth/assistant', 'b', 'POST', {prompt: 'Figma'})).sources.some(source => source.id === privateSpace.id))
    await call(space, 'b', 'GET', undefined, 404)
    await call(chat, 'b', 'GET', undefined, 403)
    await call(space + '/requests', 'a', 'POST', { decision: 'invite', student: 'b' })
    assert.equal((await call('invitations', 'b')).invitations[0].private_workspace, true)
    assert.equal((await call(space, 'b')).team.meeting_url, undefined)
    await call(space + '/requests', 'b', 'POST', { decision: 'join' }, 403)
    await call(space + '/requests', 'b', 'POST', { decision: 'accepted' })
    assert.equal((await call(space, 'b')).team.meeting_url, 'https://example.com/meeting')
    await call(chat, 'b', 'POST', { body: 'https://example.com/demo-video' })
    assert.equal((await call(chat, 'a')).messages[0].body, 'https://example.com/demo-video')
    const channels = space + '/channels'
    const privateChannel = await call(channels, 'a', 'POST', { name:'Maintainers', kind:'private' }, 201)
    const announcement = await call(channels, 'a', 'POST', { name:'Announcements', kind:'announcement' }, 201)
    const channelChat = chat + '&channel=' + privateChannel.id
    const announcementChat = chat + '&channel=' + announcement.id
    await call(channels, 'b', 'POST', { name:'Unapproved', kind:'text' }, 403)
    assert.deepEqual((await call(channels, 'b')).channels.map(item => item.name), ['announcements'])
    await call(channelChat, 'b', 'GET', undefined, 404)
    await call(channelChat, 'c', 'GET', undefined, 403)
    await call(announcementChat, 'b', 'POST', { body:'Member cannot publish' }, 403)
    await call(announcementChat, 'a', 'POST', { body:'New release' })
    const bulletin = await call(announcementChat, 'b')
    assert.equal(bulletin.readOnly, true)
    assert.equal(bulletin.messages[0].body, 'New release')
    await call(channels + '/' + privateChannel.id, 'a', 'PUT', { student:'b', enabled:true })
    await call(channelChat, 'a', 'POST', { body:'Private channel message' }, 200, { messageOutbox: true })
    assert.ok((await call('messages', 'b')).teams.find(team => team.id===privateSpace.id).unread >= 1)
    assert.equal((await call(channelChat, 'b')).messages[0].body, 'Private channel message')
    assert.equal((await call(chat, 'a')).messages.length, 1)
    await call(channels + '/' + privateChannel.id, 'a', 'PUT', { student:'b', enabled:false })
    await call(channelChat, 'b', 'GET', undefined, 404)
    const channelAudience = []
    await drainMessageOutbox(DB, async recipients => channelAudience.push(recipients))
    assert.deepEqual(channelAudience, [['a']])
    const objects = new Map()
    const storage = {
      async upload(path, bytes) { objects.set(path, bytes) },
      async download(path) { return new Response(objects.get(path)) },
      async remove(path) { objects.delete(path) },
    }
    const fileBase = 'workspace-files/' + privateSpace.id
    const media = (path, student, method = 'GET', payload) => api(new Request(origin + '/api/' + path, {
      method, headers: { origin, 'x-campus-account-id': student }, body: payload,
    }), DB, { WORKSPACE_STORAGE: storage })
    assert.equal((await media(fileBase, 'c')).status, 404)
    assert.equal((await media(fileBase + '?name=notes.pdf', 'b', 'POST', 'not a PDF')).status, 400)
    const uploaded = await media(fileBase + '?name=notes.pdf', 'b', 'POST', '%PDF-1.5 example')
    assert.equal(uploaded.status, 201)
    const { id: fileId } = await uploaded.json()
    const download = await media(fileBase + '/' + fileId, 'a')
    assert.equal(download.headers.get('content-disposition'), 'attachment; filename="notes.pdf"')
    assert.equal(await download.text(), '%PDF-1.5 example')
    assert.equal((await media(fileBase + '/' + fileId, 'c')).status, 404)
    const meetingBase = space + '/meetings'
    const plannedMeeting = {
      title: 'Sprint planning', agenda: 'Review tasks',
      starts: new Date(Date.now() + 3600_000).toISOString(),
      ends: new Date(Date.now() + 5400_000).toISOString(),
    }
    await call(meetingBase, 'b', 'POST', plannedMeeting, 403)
    const meeting = await call(meetingBase, 'a', 'POST', plannedMeeting, 201)
    await call(meetingBase + '/' + meeting.id, 'b', 'PUT', { status:'going' })
    assert.equal((await call(meetingBase, 'b')).meetings[0].rsvp, 'going')
    assert.equal((await call(meetingBase, 'b')).meetings[0].url, 'https://example.com/meeting')
    await call(meetingBase, 'c', 'GET', undefined, 404)
    await call(meetingBase + '/' + meeting.id, 'a', 'DELETE', {})
    assert.equal((await call(meetingBase, 'b')).meetings.length, 0)
    await call(space + '/members', 'a', 'DELETE', { student: 'b' })
    assert.equal((await media(fileBase + '/' + fileId, 'b')).status, 404)
    await call(space, 'b', 'GET', undefined, 404)
    await call(chat, 'b', 'GET', undefined, 403)
    await call('messages/b?kind=direct', 'a', 'GET', undefined, 403)
    await call('connections/b', 'a', 'POST', { decision: 'request' })
    await call('connections/a', 'b', 'POST', { decision: 'accepted' })
    await call('messages/b?kind=direct', 'a', 'POST', { body: 'Hello' })
    assert.equal((await call('messages', 'b')).contacts[0].unread, 1)
    await call('messages/a/block?kind=direct', 'b', 'POST', {})
    await call('messages/b?kind=direct', 'a', 'POST', { body: 'Blocked' }, 403)
    await call('teams/' + id + '/members', 'a', 'DELETE', { student: 'b' })
    await call('messages/' + id + '?kind=team', 'b', 'GET', undefined, 403)
    assert.equal((await call('notifications', 'b')).notifications[0].kind, 'team_removed')
  } finally { await DB.close() }
})
