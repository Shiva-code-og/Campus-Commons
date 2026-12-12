import test from 'node:test'
import assert from 'node:assert/strict'
import { api } from '../worker.js'
import { testDatabase } from './database.mjs'

test('campus and club access require scoped approval, and intercollege listing is opt-in', async () => {
  const db=await testDatabase()
  const origin='https://campus.example'
  const env={PLATFORM_ADMIN_IDS:'platform'}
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
    for(const [id,domain] of [['platform','example.org'],['alice','a.example'],['ben','a.example'],['cora','b.example'],['dev','a.example']]){
      await db.prepare('INSERT INTO accounts VALUES (?,?,?,?,?)').bind(id,id+'@'+domain,'test','test','test').run()
      await call('profile',id,'PUT',{name:id,college:'Unverified Text',branch:'Engineering',year:'2nd year',skills:'Python'})
    }
    await call('campuses','alice','POST',{name:'Campus A',domain:'a.example'})
    await call('campuses','cora','POST',{name:'Campus B',domain:'b.example'})
    const pending=(await call('campuses','platform')).institutions
    const a=pending.find(item=>item.domain==='a.example').id
    const b=pending.find(item=>item.domain==='b.example').id
    await call('campuses/'+a+'/verify-institution','alice','PUT',{decision:'approved',verified:true,administrator:'alice'},403)
    await call('campuses/'+a+'/verify-institution','platform','PUT',{decision:'approved',verified:true,administrator:'cora'},400)
    await call('campuses/'+a+'/verify-institution','platform','PUT',{decision:'approved',verified:true,administrator:'alice'})
    await call('campuses/'+b+'/verify-institution','platform','PUT',{decision:'approved',verified:true,administrator:'cora'})
    await call('campuses/'+a+'/join','cora','POST',{role:'faculty'},403)
    await call('campuses/'+a+'/join','ben','POST',{role:'campus_admin'})
    await call('campuses/'+a+'/join','dev','POST',{role:'student'})
    await call('campuses/'+a,'ben','GET',undefined,403)
    await call('campuses/'+a+'/membership/ben','cora','PUT',{decision:'verified',verified:true},403)
    await call('campuses/'+a+'/membership/ben','alice','PUT',{decision:'verified',verified:true})
    assert.equal((await call('campuses/'+a,'ben')).role,'student')
    const post={body:'Quillforge robotics campus work',category:'Projects',institution:a}
    await call('posts','cora','POST',post,403)
    const image=await call('images','alice','POST',{purpose:'campus_post',content:'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'},201)
    await call('posts','alice','POST',{...post,institution:'',attachment:image.path},400)
    await call('posts','alice','POST',{...post,attachment:image.path},201)
    const postId=(await call('posts','ben')).posts[0].id
    assert.equal((await call('posts?id='+postId,'cora')).posts.length,0)
    assert.equal((await call('posts?id='+postId,'dev')).posts.length,0)
    assert.equal((await call('posts?id='+postId,'ben')).posts[0].id,postId)
    await call('posts/'+postId+'/comments','cora','GET',undefined,404)
    await call('posts/'+postId+'/like','cora','PUT',undefined,404)
    await call('posts/'+postId+'/comments','dev','POST',{body:'Unauthorized comment'},404)
    await call('posts/'+postId+'/save','ben','PUT')
    async function imageStatus(user) {
      return (await api(new Request(origin+image.path,{headers:{'x-campus-account-id':user}}),db,env)).status
    }
    assert.equal(await imageStatus('ben'),200)
    assert.equal(await imageStatus('cora'),404)
    assert.equal(await imageStatus('dev'),404)
    await call('growth/consent','alice','PUT',{knowledge:true})
    assert.ok((await call('growth/assistant','ben','POST',{prompt:'quillforge'})).sources.some(source=>source.id===postId))
    assert.ok((await call('growth/assistant','cora','POST',{prompt:'quillforge'})).sources.every(source=>source.id!==postId))
    assert.ok((await call('growth/assistant','dev','POST',{prompt:'quillforge'})).sources.every(source=>source.id!==postId))
    await call('posts','cora','POST',{...post,institution:b,body:'Campus B project'},201)
    assert.equal((await call('posts','alice')).posts.some(item=>item.institution===b), false)
    await call('posts','alice','POST',{category:'General',body:'Community-wide post'},201)
    assert.equal((await call('posts','cora')).posts.length,2)
    assert.equal((await call('campuses/directory','cora')).students.length,0)
    await call('campuses/'+a+'/visibility','ben','PUT',{discoverable:true})
    assert.equal((await call('campuses/directory','cora')).students[0].name,'ben')
    const club=await call('campuses/'+a+'/clubs','alice','POST',{title:'Builders',description:'Campus A projects'},201)
    const path='campuses/'+a+'/clubs/'+club.id
    await call(path,'ben','GET',undefined,403)
    await call(path,'cora','PUT',undefined,403)
    await call('campuses/'+b+'/clubs/'+club.id,'cora','PUT',undefined,404)
    await call(path,'ben','PUT')
    await call(path,'ben','POST',{body:'Campus members only.'})
    assert.equal((await call(path,'alice')).posts.length,1)
    await call('campuses/'+a+'/membership/ben','alice','PUT',{decision:'revoked'})
    await call(path,'ben','GET',undefined,403)
    assert.equal((await call('posts?saved=1','ben')).posts.length,0)
    assert.equal(await imageStatus('ben'),404)
    assert.ok((await call('growth/assistant','ben','POST',{prompt:'quillforge'})).sources.every(source=>source.id!==postId))
    assert.equal((await call('campuses/directory','cora')).students.length,0)
    const postPath='posts/'+postId
    await call(postPath,'cora','PATCH',{body:'Unauthorized edit'},404)
    await call(postPath,'cora','DELETE',undefined,404)
    await call(postPath,'alice','PATCH',{body:' '},400)
    await call(postPath,'alice','PATCH',{body:'Quillforge robotics updated'})
    const edited=(await call('posts?id='+postId,'alice')).posts[0]
    assert.equal(edited.body,'Quillforge robotics updated')
    assert.equal(edited.institution,a)
    assert.ok(edited.edited_at)
    await call(postPath+'/save','alice','PUT')
    assert.equal((await call('posts?saved=1','alice')).posts[0].id,postId)
    await call(postPath,'alice','DELETE')
    assert.equal((await call('posts?id='+postId,'alice')).posts.length,0)
    assert.equal((await call('posts?saved=1','alice')).posts.length,0)
    await call(postPath+'/comments','alice','GET',undefined,404)
    await call(postPath+'/like','alice','PUT',undefined,404)
    await call(postPath,'alice','DELETE',undefined,404)
    assert.equal(await imageStatus('alice'),404)
    assert.ok((await call('growth/assistant','alice','POST',{prompt:'quillforge'})).sources.every(source=>source.id!==postId))
  } finally { await db.close() }
})
