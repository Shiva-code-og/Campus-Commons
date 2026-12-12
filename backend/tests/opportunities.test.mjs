import test from 'node:test'
import assert from 'node:assert/strict'
import { api } from '../worker.js'
import { ingestGitHub, ingestOpportunities } from '../opportunity-ingestion.mjs'
import { testDatabase } from './database.mjs'

test('opportunity review, matching, tracking, alerts and source imports preserve student permissions', async context => {
  const db=await testDatabase()
  const env={OPPORTUNITY_ADMIN_IDS:'admin',GEMINI_API_KEY:'test-key',GEMINI_MODEL:'mock'}
  const origin='https://campus.example'
  async function call(path,user='student',method='GET',input,status=200) {
    const response=await api(new Request(origin+'/api/'+path,{
      method,headers:{origin,'x-campus-account-id':user},
      body:input===undefined ? undefined : JSON.stringify(input),
    }),db,env)
    const type=response.headers.get('content-type') || ''
    const result=type.includes('json') ? await response.json() : null
    assert.equal(response.status,status,JSON.stringify(result))
    return result
  }
  try {
    for (const id of ['student','peer','admin']) {
      await db.prepare('INSERT INTO accounts VALUES (?,?,?,?,?)').bind(id,id+'@example.org','test','test','test').run()
      await call('profile',id,'PUT',{name:id,college:'Campus',branch:'CS',year:id==='peer'?'1st year':'2nd year',skills:'Python',interests:'GenAI'})
    }
    const image=await call('images','student','POST',{purpose:'opportunity',content:'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'},201)
    await call(image.path.slice(5),'peer','GET',undefined,404)
    await call(image.path.slice(5),'admin')
    const today=new Date().toISOString().slice(0,10)
    const base={title:'GenAI Internship',organization:'Research Lab',category:'Internships',description:'Python research opportunity. No prior experience.',
      mode:'remote',deadline:today,stipend:15000,currency:'INR',skills:'Python,Docker',years:'2,3',experience:'no',url:'https://example.org/opportunity?utm_source=test',screenshot:image.path}
    await call('opportunities','student','POST',{...base,deadline:'2027-02-30'},400)
    const {id}=await call('opportunities','student','POST',{...base,publish:true},201)
    assert.equal((await call('opportunities','peer')).listings.length,0)
    await call('opportunities/'+id,'peer','GET',undefined,404)
    await call('opportunities/review','peer','GET',undefined,403)
    assert.equal((await call('opportunities/review','admin')).listings[0].id,id)
    await call('opportunities/'+id+'/review','admin','PUT',{status:'published'})
    assert.equal((await call('opportunities?category=Internships&minimum=10000&year=2&experience=no')).listings[0].id,id)
    assert.equal((await call('opportunities?year=1','peer')).listings.length,0)
    assert.equal((await call('opportunities?sort=match','peer')).listings[0].match.eligibility,false)
    assert.equal((await call('opportunities/'+id)).analysis.matched[0],'Python')
    const duplicate=await call('opportunities','peer','POST',{...base,screenshot:'',url:'https://example.org/secondary'},201)
    assert.equal(duplicate.id,id)
    assert.equal(duplicate.duplicate,true)
    assert.equal((await call('opportunities/'+id)).sources.length,1)
    assert.equal((await call('opportunities/review','admin')).listings[0].id,id)
    await call('opportunities/'+id+'/review','admin','PUT',{status:'published'})
    assert.equal((await call('opportunities/'+id)).sources.length,2)
    await call('opportunities/'+id+'/save','student','PUT')
    await call('opportunities/'+id+'/application','student','PUT',{status:'applied',notes:'private note'})
    await call('opportunities/'+id+'/application','student','PUT',{status:'interview',notes:'new private note'})
    assert.equal((await call('opportunities/'+id,'peer')).tracking,null)
    assert.equal((await call('opportunities/'+id)).history.length,2)
    assert.equal((await call('opportunities/mine')).saved.length,1)
    assert.equal((await call('opportunities/alerts')).alerts[0].kind,'deadline')
    await call('opportunities/alerts','student','PUT',{})
    assert.ok((await call('opportunities/alerts')).alerts[0].read_at)
    await call('opportunities/'+id+'/report','peer','POST',{reason:'Please check the application fee.'})
    assert.equal((await call('opportunities/review','admin')).reports[0].opportunity,id)

    const mock=context.mock.method(globalThis,'fetch',async (url,options)=>{
      if (String(url).startsWith('https://api.github.com/')) return Response.json([
        {title:'Contributor task',body:'Help with the developer documentation.',state:'open',html_url:'https://github.com/test/repo/issues/1'},
        {title:'A pull request',state:'open',html_url:'https://github.com/test/repo/issues/2',pull_request:{}},
      ])
      if (String(url).startsWith('https://boards-api.greenhouse.io/')) return Response.json({jobs:[
        {title:'Research Intern',absolute_url:'https://jobs.example.org/1',location:{name:'Campus'}},
        {title:'Design Intern',absolute_url:'https://jobs.example.org/2',location:{name:'Campus'}},
        {title:'Staff Engineer',absolute_url:'https://jobs.example.org/3',location:{name:'Campus'}},
      ]})
      const request=JSON.parse(options.body)
      const fields=request.generationConfig.responseJsonSchema.properties
      const result='year' in fields ? {category:'Internships',mode:'remote',year:2,minimum:10000,currency:'INR',experience:false,q:'Python'} :
        'summary' in fields ? {summary:'Review the stated skills.',steps:['Practice Docker.']} : {title:'New listing',deadline:null}
      return Response.json({candidates:[{content:{parts:[{text:JSON.stringify(result)}]}}]})
    })
    try {
      const natural=await call('opportunities/search','student','POST',{prompt:'Remote second-year Python internships'})
      assert.equal(natural.listings[0].id,id)
      assert.equal((await call('opportunities/'+id+'/analysis','student','POST',{})).steps[0],'Practice Docker.')
      assert.equal((await call('opportunities/extract','student','POST',{screenshot:image.path})).draft.deadline,null)
      const options={OPPORTUNITY_GITHUB_REPOS:'test/repo',OPPORTUNITY_GITHUB_AUTOPUBLISH:'true'}
      assert.equal((await ingestGitHub(db,options))[0].discovered,1)
      await ingestGitHub(db,options)
      assert.equal((await call('opportunities?category=Open+source')).listings.length,1)
      assert.equal((await ingestOpportunities(db,{OPPORTUNITY_GREENHOUSE_BOARDS:'test-board=Employer'}))[0].discovered,2)
      assert.equal((await call('opportunities/review','admin')).listings.filter(listing=>listing.organization==='Employer').length,2)
    } finally { mock.mock.restore() }
    const event=await call('opportunities','admin','POST',{...base,title:'Campus Jam',category:'Hackathons',eventDate:today,description:'Build a map together.',
      skills:'',screenshot:'',url:'https://example.org/campus-jam',publish:true},201)
    assert.equal((await call('opportunities/'+event.id+'/hackathon','student','POST',{})).id,event.id)
    assert.equal((await call('hackathons')).hackathons[0].title,'Campus Jam')
  } finally { await db.close() }
})
