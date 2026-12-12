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

// Unstop has no official API, but its robots.txt allows automated access to /api/public/. We keep only the listing
// summary (title, company, deadline, stipend, skills, short excerpt) and send students to Unstop to read and apply.
const unstopModes = { in_office: 'onsite', wfh: 'remote', remote: 'remote', work_from_home: 'remote', hybrid: 'hybrid' }
const plain = html => String(html || '').replace(/<(?:br|\/p|\/li|\/h\d)[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;|&rsquo;/g, "'").replace(/&quot;/g, '"')
  .replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim()
export function unstopListing(item, today = new Date().toISOString().slice(0, 10)) {
  const url = String(item?.seo_url || item?.public_url || '')
  const deadline = String(item?.regnRequirements?.end_regn_dt || item?.end_date || '').slice(0, 10)
  const organization = String(item?.organisation?.name || '').trim()
  if (!item?.title || !organization || !/^https:\/\/unstop\.com\/internships\//.test(url) || !/^\d{4}-\d{2}-\d{2}$/.test(deadline) || deadline < today) return null
  const job = item.jobDetail || {}
  const salary = job.paid_unpaid === 'paid' && job.show_salary ? Number(job.max_salary || job.min_salary) : null
  const excerpt = plain(item.details).slice(0, 700)
  return {
    title: String(item.title).slice(0, 150), organization: organization.slice(0, 150), category: 'Internships',
    description: (excerpt ? excerpt + (plain(item.details).length > 700 ? '…' : '') + '\n\n' : '') + 'Read the full listing and apply on Unstop.',
    mode: unstopModes[job.type] || null, deadline,
    location: [...new Set((item.locations || []).map(place => place?.city).filter(Boolean))].join(', ').slice(0, 140),
    stipend: Number.isFinite(salary) && salary > 0 ? salary : null, currency: Number.isFinite(salary) && salary > 0 ? 'INR' : null,
    skills: (item.required_skills || []).map(skill => skill?.skill_name || skill?.skill).filter(Boolean).slice(0, 12).join(','),
    url,
  }
}
function unstopSources(env) {
  if (env.OPPORTUNITY_UNSTOP !== 'true') return []
  return [{
    label: 'Unstop · internships', publish: env.OPPORTUNITY_UNSTOP_AUTOPUBLISH !== 'false',
    async load() {
      const listings = []
      for (const page of [1, 2]) {
        const url = new URL('https://unstop.com/api/public/opportunity/search-result')
        url.search = new URLSearchParams({ opportunity: 'internships', page: String(page), per_page: '30', oppstatus: 'open' })
        const result = await getJson(url, { 'User-Agent': 'CampusCommonsBot/1.0 (student community; links back to Unstop)', Accept: 'application/json' })
        const items = result?.data?.data
        if (!Array.isArray(items)) throw new Error('Unexpected Unstop response')
        listings.push(...items.map(item => unstopListing(item)).filter(Boolean))
        if (items.length < 30) break
      }
      return listings
    },
  }]
}

export function ingestGitHub(db,env,options={}) {
  return runSources(db,env,githubSources(env),options)
}

export function ingestOpportunities(db,env,options={}) {
  return runSources(db,env,[...githubSources(env),...greenhouseSources(env),...unstopSources(env)],options)
}

export function scheduleOpportunityIngestion(db, env) {
  if (!configuredRepos(env).length && !greenhouseBoards(env).length && env.OPPORTUNITY_UNSTOP !== 'true') return
  const tick = () => ingestOpportunities(db,env,{scheduled:true})
    .then(results => { for (const result of results) console.log(`Opportunity import · ${result.source}: ${result.status}, ${result.discovered} listings`) })
    .catch(() => console.error('Scheduled opportunity import failed.'))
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
