import { submitOpportunity } from './opportunities.js'
import { connectDatabase } from './database.mjs'
import { pathToFileURL } from 'node:url'

const binding = (db, sql, ...args) => db.prepare(sql).bind(...args)
export function configuredRepos(env) {
  return [...new Set(String(env.OPPORTUNITY_GITHUB_REPOS || '').split(',').map(repo => repo.trim())
    .filter(repo => /^[a-z0-9_.-]+\/[a-z0-9_.-]+$/i.test(repo) && !repo.split('/').some(part => part==='.' || part==='..')))].slice(0,12)
}

function greenhouseBoards(env) {
  return [...new Map(String(env.OPPORTUNITY_GREENHOUSE_BOARDS || '').split(',').flatMap(entry => {
    const [token,label]=entry.split('=').map(part=>part.trim())
    return /^[a-z0-9_-]{1,80}$/i.test(token) && label && label.length<=150 ? [[token,label]] : []
  })).entries()].slice(0,12)
}

async function runSources(db, env, sources, { scheduled = false, successWithinMinutes = 0 }) {
  const results = []
  for (const {label,load,publish} of sources) {
    const log = await db.transaction(async tx => {
      await binding(tx,'SELECT pg_advisory_xact_lock(hashtext(?))',label).first()
      const existing = await binding(tx,`SELECT id FROM ingestion_logs WHERE source=? AND (
        (status='running' AND started_at>now()-interval '10 minutes')
        OR (?::boolean AND status IN ('succeeded','failed') AND started_at>now()-interval '12 hours')
        OR (?::int>0 AND status='succeeded' AND started_at>now()-(?::int * interval '1 minute'))) LIMIT 1`,
        label,scheduled,successWithinMinutes,successWithinMinutes).first()
      if (existing) return null
      return binding(tx,"INSERT INTO ingestion_logs(source,status) VALUES (?,'running') RETURNING id",label).first()
    })
    if (!log) continue
    let discovered = 0
    try {
      for (const item of await load()) {
        await submitOpportunity(db,item,{source:label,publish,env})
        discovered++
      }
      await binding(db,"UPDATE ingestion_logs SET status='succeeded',discovered=?,finished_at=now() WHERE id=?",discovered,log.id).run()
      results.push({source:label,status:'succeeded',discovered})
    } catch (error) {
      const reason = /^Source HTTP \d+$/.test(error.message) ? error.message : 'Import failed'
      await binding(db,"UPDATE ingestion_logs SET status='failed',discovered=?,error=?,finished_at=now() WHERE id=?",discovered,reason,log.id).run()
      results.push({source:label,status:'failed',discovered})
    }
  }
  return results
}

async function getJson(url,headers={}) {
  const response=await fetch(url,{headers,redirect:'error',signal:AbortSignal.timeout(12000)})
  if (!response.ok) throw new Error('Source HTTP '+response.status)
  return response.json()
}

function githubSources(env) {
  return configuredRepos(env).map(repo=>({
    label:'GitHub · '+repo,publish:env.OPPORTUNITY_GITHUB_AUTOPUBLISH==='true',
    async load() {
      const url=new URL('/repos/'+repo+'/issues','https://api.github.com')
      url.search=new URLSearchParams({labels:'good first issue',state:'open',per_page:'30',sort:'updated'})
      const headers={Accept:'application/vnd.github+json','User-Agent':'Campus-Commons-Opportunity-Hub'}
      if(env.OPPORTUNITY_GITHUB_TOKEN) headers.Authorization='Bearer '+env.OPPORTUNITY_GITHUB_TOKEN
      const issues=await getJson(url,headers)
      if(!Array.isArray(issues)) throw new Error('Unexpected GitHub response')
      return issues.filter(item=>item.title && !item.pull_request && item.state==='open' && !item.assignee &&
        typeof item.html_url==='string' && item.html_url.toLowerCase().startsWith(('https://github.com/'+repo+'/issues/').toLowerCase()))
        .map(item=>({title:String(item.title).slice(0,150),organization:repo,category:'Open source',
          description:String(item.body || '').trim().slice(0,6500) || 'See the GitHub issue for contributor instructions.',mode:'remote',url:item.html_url}))
    },
  }))
}

function greenhouseSources(env) {
  return greenhouseBoards(env).map(([board,organization])=>({
    label:'Greenhouse · '+board,publish:false,
    async load() {
      const {jobs}=await getJson(new URL('/v1/boards/'+encodeURIComponent(board)+'/jobs','https://boards-api.greenhouse.io'))
      if(!Array.isArray(jobs)) throw new Error('Unexpected Greenhouse response')
      return jobs.filter(job=>typeof job.title==='string' && /\b(?:intern|internship|co[- ]op)\b/i.test(job.title)
        && typeof job.absolute_url==='string' && job.absolute_url.startsWith('https://')).slice(0,60)
        .map(job=>({title:job.title.slice(0,150),organization,category:'Internships',location:String(job.location?.name || '').slice(0,140),
          description:'See the original employer listing for requirements and application instructions.',url:job.absolute_url}))
    },
  }))
}

export function ingestGitHub(db,env,options={}) {
  return runSources(db,env,githubSources(env),options)
}

export function ingestOpportunities(db,env,options={}) {
  return runSources(db,env,[...githubSources(env),...greenhouseSources(env)],options)
}

export function scheduleOpportunityIngestion(db, env) {
  if (!configuredRepos(env).length && !greenhouseBoards(env).length) return
  const tick = () => ingestOpportunities(db,env,{scheduled:true}).catch(() => console.error('Scheduled opportunity import failed.'))
  tick()
  const interval = setInterval(tick, 60 * 60 * 1000).unref()
  return () => clearInterval(interval)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const db = await connectDatabase(process.env.DATABASE_URL)
  try {
    const results = await ingestOpportunities(db,process.env)
    console.log(JSON.stringify(results))
    if (results.some(result => result.status==='failed')) process.exitCode = 1
  } finally { await db.close() }
}
