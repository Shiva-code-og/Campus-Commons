import test from 'node:test'
import assert from 'node:assert/strict'
import { api } from '../worker.js'
import { testDatabase } from './database.mjs'

test('pilot keeps feedback and analytics private and records real participation', async () => {
  const db = await testDatabase()
  const origin = 'https://campus.example'
  const env = { PLATFORM_ADMIN_IDS: 'operator' }
  async function call(path, student, method = 'GET', input, status = 200) {
    const response = await api(new Request(origin + '/api/' + path, {
      method,
      headers: { origin, 'x-campus-account-id': student },
      body: input === undefined ? undefined : JSON.stringify(input),
    }), db, env)
    const result = await response.json()
    assert.equal(response.status, status, JSON.stringify(result))
    return result
  }
  try {
    for (const id of ['student','operator']) {
      await db.prepare('INSERT INTO accounts(id,email,password,recovery_hash,version) VALUES (?,?,?,?,?)')
        .bind(id,id+'@example.com','fixture','fixture','fixture').run()
      await call('profile',id,'PUT',{ name:id,college:'Campus',branch:'Engineering',year:'2nd year' })
    }
    await db.prepare("UPDATE accounts SET registered_at=now()-interval '8 days' WHERE id='student'").bind().run()
    await db.prepare("INSERT INTO product_events VALUES ('student','feed',(now() AT TIME ZONE 'UTC')::date-1)").bind().run()
    await call('pilot/goals','student','PUT',{goals:['internships','internships']})
    assert.deepEqual((await call('pilot','student')).preferences,['internships'])
    assert.deepEqual((await call('pilot','operator')).preferences,[])
    await call('pilot/feedback','student','POST',{category:'Bug',rating:3,details:'Private feedback'})
    await call('pilot/activity','student','PUT',{feature:'messages'})
    await call('pilot/activity','student','PUT',{feature:'messages'})
    await call('pilot/ambassadors','student','POST',{role:'Mentor',statement:'Help new students'})
    await call('pilot/analytics','student','GET',undefined,403)
    const challenge = {title:'Pilot challenge',details:'Build a prototype',endsOn:'2099-01-01'}
    await call('pilot/challenges','student','POST',challenge,403)
    await call('pilot/challenges','operator','POST',challenge)
    const [{id}] = (await call('pilot','student')).challenges
    await call('pilot/challenges/'+id,'student','PUT')
    assert.equal((await call('pilot','student')).challenges[0].joined,true)
    await call('pilot/challenges/'+id,'student','DELETE')
    assert.equal((await call('pilot','student')).challenges[0].joined,false)
    await call('pilot/recognition','operator','POST',{title:'Prototype',details:'Completed a first project',evidence:'https://example.com/project'})
    assert.equal((await call('pilot','student')).recognition[0].title,'Prototype')
    const report = await call('pilot/analytics','operator')
    assert.equal(report.cohorts.at(-1).day7,1)
    assert.equal(report.cohorts.at(-1).day30,null)
    assert.equal(report.adoption.find(item=>item.feature==='messages').students,1)
    assert.equal(report.feedback[0].details,'Private feedback')
    await call('pilot/review/'+report.feedback[0].id,'operator','PUT',{kind:'feedback'})
    await call('pilot/review/student','operator','PUT',{kind:'ambassador',decision:'accepted'})
    assert.equal((await call('pilot','student')).application.status,'accepted')
    assert.equal((await call('pilot/analytics','operator')).feedback.length,0)
  } finally { await db.close() }
})
