import test from 'node:test'
import assert from 'node:assert/strict'
import { api } from '../worker.js'
import { testDatabase } from './database.mjs'

test('growth workflows enforce campus visibility, consent, and mentorship permissions', async context => {
  const db=await testDatabase()
  const env={COMMUNITY_ADMIN_IDS:'reviewer',GEMINI_API_KEY:'test-key',GEMINI_MODEL:'mock'}
  const origin='https://campus.example'
  async function call(path,user,method='GET',input,status=200) {
    const response=await api(new Request(origin+'/api/'+path,{
      method,headers:{origin,'x-campus-account-id':user},
      body:input===undefined?undefined:JSON.stringify(input),
    }),db,env)
    const result=await response.json()
    assert.equal(response.status,status,JSON.stringify(result))
    return result
  }
  try {
    for(const [id,college] of [['ada','Campus A'],['ben','Campus A'],['outside','Campus B'],['reviewer','Campus A']]) {
      await call('profile',id,'PUT',{name:id,college,branch:'Engineering',year:'2nd year',skills:'Robotics'})
    }
    const idea={kind:'idea',category:'Research ideas',title:'Robotics prototype',body:'Build an autonomous line follower',visibility:'campus',tags:'robotics'}
    const {id}=await call('growth/entries','ada','POST',idea,201)
    const hidden=await call('growth/entries','ada','POST',{...idea,title:'Robotics private memo',visibility:'private'},201)
    assert.equal((await call('growth/entries?kind=idea&q=robotics','ben')).entries.length,1)
    await call('growth/entries/'+id,'outside','GET',undefined,404)
    await call('growth/entries/'+hidden.id,'ben','GET',undefined,404)
    assert.equal((await call('growth/assistant','ben','POST',{prompt:'robotics'})).sources.length,0)
    await call('growth/consent','ada','PUT',{knowledge:true})
    const source=await call('growth/assistant','ben','POST',{prompt:'robotics'})
    assert.ok(source.sources.some(item=>item.id===id))
    assert.ok(source.sources.every(item=>item.id!==hidden.id))
    const projects = await call('growth/assistant','ben','POST',{prompt:'robotics',scope:'projects'})
    assert.ok(projects.sources.some(item=>item.id===id))
    assert.equal((await call('growth/assistant','ben','POST',{prompt:'robotics',scope:'opportunities'})).sources.length,0)
    await call('growth/assistant','ben','POST',{prompt:'robotics',scope:'private'},400)
    assert.equal((await call('growth/assistant','outside','POST',{prompt:'robotics'})).sources.length,0)
    let generated = 'See the campus source [1].'
    const fetchMock=context.mock.method(globalThis,'fetch',async (url,options)=>{
      assert.match(String(url),/generativelanguage/)
      const request=JSON.parse(JSON.parse(options.body).contents[0].parts[0].text)
      assert.ok(request.sources.every(item=>!item.title.includes('private')))
      return Response.json({candidates:[{content:{parts:[{text:JSON.stringify({answer:generated})}]}}]})
    })
    try {
      assert.match((await call('growth/assistant','ben','POST',{prompt:'robotics',generate:true})).answer,/\[1\]/)
      generated = 'Unverifiable answer [99].'
      const fallback = await call('growth/assistant','ben','POST',{prompt:'robotics',generate:true})
      assert.equal(fallback.answer, '')
      assert.equal(fallback.answerStatus, 'sources-only')
      assert.ok(fallback.sources.some(item => item.id === id))
    } finally {fetchMock.mock.restore()}
    const related = await call('growth/entries','ben','POST',{...idea,title:'Robotics test plan'},201)
    await call('growth/entries/'+id+'/analyze','ben','POST',{},403)
    await call('growth/consent','ben','PUT',{knowledge:true})
    const planningMock = context.mock.method(globalThis,'fetch',async (_url,options)=>{
      const request = JSON.parse(JSON.parse(options.body).contents[0].parts[0].text)
      assert.deepEqual(request.related.map(item=>item.title),['Robotics test plan'])
      return Response.json({candidates:[{content:{parts:[{text:'{"summary":"Test with students first.","steps":["Run a pilot"]}'}]}}]})
    })
    try {
      const planned = await call('growth/entries/'+id+'/analyze','ada','POST',{})
      assert.deepEqual(planned.related,[{id:related.id,title:'Robotics test plan'}])
    } finally {
      planningMock.mock.restore()
      await call('growth/entries/'+related.id,'ben','DELETE')
    }
    await call('growth/entries/'+id+'/react','ben','PUT',{active:true})
    await call('growth/entries/'+id+'/comment','ben','POST',{body:'I can help with the sensors.'})
    const team=await call('growth/entries/'+id+'/project','ada','POST',{})
    assert.equal((await call('growth/entries/'+id+'/project','ada','POST',{})).id,team.id)
    await call('growth/entries/'+id+'/report','ben','POST',{reason:'Check this claim.'})
    await call('growth/review','ben','GET',undefined,403)
    const review=(await call('growth/review','reviewer')).cases[0]
    await call('growth/review/'+review.id,'reviewer','PUT',{decision:'hidden'})
    assert.ok((await call('growth/assistant','ben','POST',{prompt:'robotics'})).sources.every(item=>item.id!==id))
    await call('growth/entries/'+id+'/appeal','ada','POST',{reason:'The claim was corrected.'})
    await call('growth/review/'+review.id,'reviewer','PUT',{decision:'restored'})
    await call('growth/entries/'+id,'ada','PUT',{...idea,visibility:'private'})
    assert.ok((await call('growth/assistant','ben','POST',{prompt:'robotics'})).sources.every(item=>item.id!==id))
    await call('growth/mentors/settings','ada','PUT',{enabled:true,skills:'Robotics and sensors',availability:'Weekends'})
    assert.equal((await call('growth/mentors?q=robotics','ben')).mentors.length,1)
    assert.equal((await call('growth/mentors?q=robotics','outside')).mentors.length,0)
    await call('growth/mentors/ada/request','ben','POST',{category:'Technical skills',objective:'Learn about robotics sensors.'})
    const request=(await call('growth/mentors','ada')).requests[0]
    await call('growth/mentors/'+request.id+'/status','ben','PUT',{status:'accepted'},403)
    await call('growth/mentors/'+request.id+'/status','ada','PUT',{status:'accepted'})
    await call('growth/mentors/'+request.id+'/session','ben','POST',{note:'Private objectives.'})
    await call('growth/mentors/'+request.id,'reviewer','GET',undefined,404)
    await call('messages/ada?kind=direct','ben','POST',{body:'Good morning!'})
    await call('growth/mentors/'+request.id+'/status','ben','PUT',{status:'completed'})
    assert.equal((await call('growth/pulse','ada')).recognition.mentor,true)
    await call('growth/block/ben','ada','PUT',{blocked:true})
    await call('messages/ada?kind=direct','ben','POST',{body:'Blocked message'},403)
    await call('growth/goals','ben','POST',{title:'Learn robotics'})
    assert.equal((await call('growth/goals','ben')).goals.length,1)
    assert.equal((await call('growth/goals','ada')).goals.length,0)
  } finally {await db.close()}
})
