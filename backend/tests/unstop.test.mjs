import test from 'node:test'
import assert from 'node:assert/strict'
import { ingestOpportunities, unstopListing } from '../opportunity-ingestion.mjs'
import { testDatabase } from './database.mjs'

const future = new Date(Date.now() + 20 * 864e5).toISOString().slice(0, 10)
const sample = (id, extra = {}) => ({
  id, title: 'Frontend Intern ' + id, organisation: { name: 'Acme Labs' },
  seo_url: `https://unstop.com/internships/frontend-intern-acme-${id}`,
  regnRequirements: { end_regn_dt: future + 'T00:00:00+05:30' },
  details: '<p><strong>About</strong></p><p>Build React &amp; TypeScript features.</p>',
  jobDetail: { type: 'wfh', paid_unpaid: 'paid', show_salary: 1, min_salary: 10000, max_salary: 15000 },
  locations: [{ city: 'Bangalore' }, { city: 'Bangalore' }], required_skills: [{ skill_name: 'React' }, { skill: 'TypeScript' }],
  ...extra,
})

test('Unstop internships map to listings and import once, linking back to Unstop', async context => {
  const listing = unstopListing(sample(1))
  assert.equal(listing.mode, 'remote')
  assert.equal(listing.stipend, 15000)
  assert.equal(listing.location, 'Bangalore')
  assert.match(listing.description, /Build React & TypeScript features\.[\s\S]*apply on Unstop/)
  assert.equal(unstopListing(sample(2, { regnRequirements: { end_regn_dt: '2000-01-01T00:00:00' } })), null)
  assert.equal(unstopListing(sample(3, { seo_url: 'https://evil.example/x' })), null)

  const DB = await testDatabase()
  const fetch = context.mock.method(globalThis, 'fetch', async url => {
    assert.match(String(url), /^https:\/\/unstop\.com\/api\/public\/opportunity\/search-result\?opportunity=internships/)
    return Response.json({ data: { data: [sample(10), sample(11), sample(12, { seo_url: 'bad' })] } })
  })
  try {
    const env = { OPPORTUNITY_UNSTOP: 'true' }
    assert.deepEqual(await ingestOpportunities(DB, env), [{ source: 'Unstop · internships', status: 'succeeded', discovered: 2 }])
    const rows = (await DB.prepare("SELECT title,status,work_mode FROM opportunities ORDER BY title").bind().all()).results
    assert.deepEqual(rows.map(row => [row.title, row.status, row.work_mode]), [['Frontend Intern 10', 'published', 'remote'], ['Frontend Intern 11', 'published', 'remote']])
    await ingestOpportunities(DB, env)
    assert.equal((await DB.prepare('SELECT COUNT(*)::int AS n FROM opportunities').bind().first()).n, 2)
    assert.equal(fetch.mock.callCount(), 2)
  } finally { await DB.close() }
})
