export async function opportunities({app,params,show,api,safe,part,submit,openDialog,modal,notify,upload}) {
  const base = '/?page=opportunities'
  const current = params.get('view') || 'browse'
  const id = params.get('id')
  const modes = ['remote','hybrid','onsite']
  const route = (view,id) => base + (view ? '&view=' + part(view) : '') + (id ? '&id=' + part(id) : '')
  const path = (id,action) => 'opportunities' + (id ? '/' + part(id) : '') + (action ? '/' + action : '')
  const error = '<p class="error" role="alert"></p>'
  const link = (href,label) => `<a class="button" href="${safe(href)}">${safe(label)}</a>`
  const control = label => `<button class="primary">${safe(label)}</button>`
  const text = (name,label,type='text',max=120,required=false) => `<label>${label}<input name="${name}" type="${type}" maxlength="${max}" ${required ? 'required' : ''}></label>`
  const area = (name,label,max,required=false) => `<label>${label}<textarea name="${name}" maxlength="${max}" ${required ? 'required' : ''}></textarea></label>`
  const select = (name,label,options,current='',placeholder='Any') => `<label>${label}<select name="${name}">${placeholder ? `<option value="">${safe(placeholder)}</option>` : ''}
    ${options.map(option => `<option value="${safe(option)}" ${current===option?'selected':''}>${safe(option)}</option>`).join('')}</select></label>`
  const heading = (title,intro) => `<section class="hero"><h1>${safe(title)}</h1><p>${safe(intro)}</p></section>`
  const empty = message => `<p class="notice muted">${safe(message)}</p>`
  const navigation = admin => `<nav aria-label="Opportunities" class="subnav">
    ${[['browse','Browse'],['mine','My applications'],['alerts','Alerts'],['preferences','Preferences'],...(admin?[['review','Review submissions']]:[])]
      .map(([view,label])=>`<a class="button" href="${safe(view==='browse'?base:route(view))}" ${current===view||(view==='browse'&&current==='listing')?'aria-current="page"':''}>${safe(label)}</a>`).join('')}</nav>`
  const display = (title,intro,content,admin=false) => show(`<div class="opportunity-page">${heading(title,intro)}${navigation(admin)}
    <div class="stack opportunity-content">${content}</div></div>`)
  const payload = data => Object.fromEntries(data)
  const drawDate = date => { const text = String(date || '').slice(0, 10); const day = new Date(text + 'T00:00:00')
    return safe(Number.isNaN(day.valueOf()) ? text : day.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: day.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })) }
  const reload = () => location.reload()

  function dialog(title,fields,label,callback) {
    openDialog(title,`<form class="stack">${fields}<div>${control(label)}</div>${error}</form>`)
    submit(modal.querySelector('form'), data => callback(payload(data)))
  }
  function summary(listing) {
    const pay = listing.stipend===null ? '' : `${safe(listing.currency)} ${safe(Number(listing.stipend).toLocaleString())}`
    const days = listing.deadline ? Math.ceil((new Date(String(listing.deadline).slice(0,10)+'T23:59:59') - Date.now()) / 864e5) : null
    const due = days === null ? '' : days < 0 ? 'Closed' : days === 0 ? 'Closes today' : days <= 7 ? `${days} day${days===1?'':'s'} left` : `Apply by ${drawDate(listing.deadline)}`
    const meta = [listing.work_mode, listing.location].filter(Boolean).map(safe).join(' · ')
    return `<a class="opp-card" href="${route('listing',listing.id)}">
      <div class="opp-top"><span class="opp-logo" aria-hidden="true">${safe((listing.organization || '?').trim()[0].toUpperCase())}</span>
        <div class="opp-who"><strong>${safe(listing.title)}</strong><small>${safe(listing.organization)}</small></div></div>
      <div class="opp-meta">${meta ? `<span>${meta}</span>` : ''}${pay ? `<span class="opp-pay">${pay}/mo</span>` : ''}</div>
      <p class="opp-desc">${safe(listing.description)}</p>
      <div class="opp-foot"><span class="opp-cat">${safe(listing.category)}</span>
        ${due ? `<span class="opp-due${days !== null && days <= 7 ? ' is-soon' : ''}">${due}</span>` : ''}
        ${listing.status!=='published' ? `<span class="opp-cat">${safe(listing.status)}</span>` : ''}
        ${listing.match?.hasProfileSignals && listing.match?.eligibility!==false ? `<span class="opp-match">${listing.match.score}% match</span>` : ''}</div></a>`
  }
  function list(items,message) { return items.length ? `<div class="opp-grid">${items.map(summary).join('')}</div>` : empty(message) }
  function toBrowse(filters) {
    const query = new URLSearchParams({page:'opportunities'})
    for(const [key,value] of Object.entries(filters)) if (value!==null && value!==undefined && value!=='') query.set(key,value)
    return '/?' + safe(query.toString())
  }

  if (current === 'mine') {
    const {saved,applications,submissions} = await api(path('mine'))
    display('My applications','Track application progress and revisit saved opportunities.',
      `<section class="panel stack"><h2>Application tracker</h2>${applications.map(entry=>`<div class="heading">
        <div><strong>${safe(entry.title)}</strong><p class="muted">${safe(entry.organization)} · ${safe(entry.status)}</p></div>${link(route('listing',entry.opportunity),'Update')}</div>`).join('') || empty('You haven’t tracked any applications yet.')}</section>
      <h2>Saved opportunities</h2>${list(saved,'You haven’t saved an opportunity yet.')}
      <section class="panel stack"><h2>Your submissions</h2>${submissions.map(entry=>`<div class="heading"><strong>${safe(entry.title)}</strong><span class="badge">${safe(entry.status)}</span></div>`).join('') || empty('You haven’t submitted an opportunity yet.')}</section>`)
    return
  }
  if (current === 'preferences') {
    const {preferences,categories}=await api(path('preferences'))
    display('Opportunity preferences','Choose the categories and frequency for your in-app opportunity alerts.',`<form id="preferences" class="panel stack">
      <fieldset><legend>Categories</legend><div class="form-grid">${categories.map(category=>`<label><span><input type="checkbox" name="categories" value="${safe(category)}"
        ${preferences.categories.includes(category)?'checked':''}> ${safe(category)}</span></label>`).join('')}</div></fieldset>
      ${select('mode','Preferred work mode',modes,preferences.work_mode)}
      ${select('alerts','Recommendation frequency',['daily','weekly','off'],preferences.alerts,null)}
      <label><span><input type="checkbox" name="deadlines" ${preferences.deadlines?'checked':''}> Saved opportunity deadlines and status changes</span></label>
      <div>${control('Save preferences')}</div>${error}</form>`)
    submit(app.querySelector('#preferences'),async data=>{
      await api(path('preferences'),'PUT',{...payload(data),categories:data.getAll('categories'),deadlines:data.has('deadlines')})
      notify('Preferences saved.')
    })
    return
  }
  if (current === 'alerts') {
    const {alerts}=await api(path('alerts'))
    const labels={deadline:'Deadline approaching',expired:'Listing expired',withdrawn:'Listing withdrawn',recommended:'Matches your alert preferences'}
    display('Opportunity alerts','Reminders and recommendations based on your preferences.',`<section class="panel stack">
      ${alerts.some(alert=>!alert.read_at)?'<div><button id="mark-alerts">Mark all as read</button></div>':''}
      ${alerts.map(alert=>`<div class="heading"><div><h2>${safe(alert.title)}</h2><p class="muted">${safe(labels[alert.kind])} · ${drawDate(alert.created_at)}${alert.read_at?'':' · Unread'}</p></div>
        ${link(route('listing',alert.opportunity),'View listing')}</div>`).join('') || empty('You’re all caught up.')}</section>`)
    app.querySelector('#mark-alerts')?.addEventListener('click',async()=>{
      try { await api(path('alerts'),'PUT',{}); reload() } catch(problem) { notify(problem.message) }
    })
    return
  }
  if (current === 'review') {
    const {listings,reports}=await api(path('review'))
    display('Opportunity review','Check the original source before publishing.',`
      <h2>Pending submissions</h2>${listings.map(listing=>`<article class="panel stack">
        <h2>${safe(listing.title)}</h2><p class="muted">${safe(listing.organization)} · ${safe(listing.category)}</p>
        <p class="preserve">${safe(listing.description)}</p>
        ${listing.risk_flags.map(flag=>`<p class="error">${safe(flag)}</p>`).join('')}
        <div class="actions">${listing.urls.map(url=>`<a class="button" href="${safe(url)}" target="_blank" rel="noopener noreferrer">Source</a>`).join('')}
        ${listing.screenshots.map(image=>`<a href="/api/images/${part(image)}" target="_blank" rel="noopener">Screenshot</a>`).join('')}</div>
        <div class="actions"><button class="primary" data-review="published" data-id="${safe(listing.id)}">${listing.status==='published'?'Approve sources':'Publish'}</button>
        <button data-review="${listing.status==='published'?'dismissed':'rejected'}" data-sources="true" data-id="${safe(listing.id)}">${listing.status==='published'?'Reject sources':'Reject'}</button></div></article>`).join('') || empty('There are no pending listings.')}
      <h2>Reported listings</h2>${reports.map(report=>`<article class="panel"><h2>${safe(report.title)}</h2><p>${safe(report.reason)}</p>
        <div class="actions">${link(route('listing',report.opportunity),'Open listing')}<button data-review="dismissed" data-id="${safe(report.opportunity)}">Resolve report</button>
        <button data-review="withdrawn" data-id="${safe(report.opportunity)}">Withdraw listing</button></div></article>`).join('') || empty('There are no open reports.')}`,true)
    for (const button of app.querySelectorAll('[data-review]')) button.addEventListener('click',()=>dialog('Review decision',
      text('note','Review note', 'text',500),'Confirm decision',async fields=>{
        await api(path(button.dataset.id,'review'),'PUT',{...fields,status:button.dataset.review,sources:button.dataset.sources==='true'}); reload()
      }))
    return
  }
  if (id) {
    const {listing,sources,tracking,history,saved,analysis,ai}=await api(path(id))
    const labels={true:'Your year matches the stated requirement.',false:'Your year falls outside the stated requirement.',null:'Academic year eligibility is unknown.'}
    display(listing.title,`${listing.organization} · ${listing.category}`,`<section class="panel stack">
      <div class="chips">${[listing.work_mode,listing.location,listing.deadline ? 'Apply by '+drawDate(listing.deadline) : '',
        listing.event_date ? 'Event '+drawDate(listing.event_date) : '',listing.stipend===null?'':listing.currency+' '+listing.stipend,
        listing.duration_months ? listing.duration_months+' months':'',listing.status==='published'?'':listing.status].filter(Boolean).map(item=>`<span class="badge">${safe(item)}</span>`).join('')}</div>
      <p class="preserve">${safe(listing.description)}</p>${listing.risk_flags.map(flag=>`<p class="error">${safe(flag)}</p>`).join('')}
      <div class="actions">${sources.map(source=>`<a class="button" href="${safe(source.url)}" target="_blank" rel="noopener noreferrer">${safe(source.label)} source</a>`).join('')}
        ${listing.status==='published' || saved ? `<button id="save-opportunity">${saved?'Remove saved bookmark':'Save opportunity'}</button>` : ''}
        ${listing.category==='Hackathons' && listing.event_date && listing.status==='published' ? '<button id="find-hackathon-team" class="primary">Find or create a team</button>':''}
        <button id="report-opportunity">Report listing</button></div></section>
      <section class="panel stack"><h2>Profile compatibility</h2><p>${labels[analysis.eligibility]}</p>
        ${listing.eligible_years ? `<p>Eligible academic years: ${safe(listing.eligible_years.join(', '))}</p>` : ''}
        <p>Prior experience: ${listing.experience_required===null?'Unknown':listing.experience_required?'Required':'Not required'}</p>
        ${analysis.hasProfileSignals && analysis.eligibility!==false ? `<p>Profile match: ${analysis.score}%</p>`:''}
        ${analysis.matched.length?`<p>Matched skills: ${safe(analysis.matched.join(', '))}</p>`:''}
        ${analysis.missing.length?`<p>Skills to review: ${safe(analysis.missing.join(', '))}</p>`:''}
        ${ai?'<div><button id="analyze-opportunity">Ask Gemini for preparation steps</button></div>':''}
        <div id="analysis-result" aria-live="polite"></div>
        <div class="actions"><button data-feedback="yes">Helpful</button><button data-feedback="no">Not helpful</button></div></section>
      <form class="panel stack" id="track-application"><h2>Application tracking</h2>
        ${select('status','Status',['saved','applied','interview','selected','rejected','withdrawn'],tracking?.status || 'saved',null)}
        <label>Private notes<textarea name="notes" maxlength="1000">${safe(tracking?.notes)}</textarea></label><div>${control('Update application')}</div>${error}
        ${history.length?`<details><summary>Status history</summary><ul>${history.map(event=>`<li>${drawDate(event.changed_at)} · ${safe(event.status)}</li>`).join('')}</ul></details>`:''}</form>`)
    function click(selector,work) {
      app.querySelector(selector)?.addEventListener('click',async event=>{
        const button=event.currentTarget
        button.disabled=true
        try { await work() } catch(problem) { notify(problem.message) }
        finally {button.disabled=false}
      })
    }
    click('#save-opportunity',async()=>{ await api(path(id,'save'),saved?'DELETE':'PUT'); reload() })
    click('#find-hackathon-team',async()=>{ await api(path(id,'hackathon'),'POST',{}); location.assign('/?page=hackathons&id='+part(id)) })
    click('#report-opportunity',()=>dialog('Report listing',area('reason','Why are you reporting this opportunity?',500,true),'Submit report',async fields=>{
      await api(path(id,'report'),'POST',fields); modal.close(); notify('Report submitted for review.')
    }))
    click('#analyze-opportunity',async()=>{
      const result=await api(path(id,'analysis'),'POST',{})
      app.querySelector('#analysis-result').innerHTML=`<p>${safe(result.summary)}</p><ol>${result.steps.map(step=>`<li>${safe(step)}</li>`).join('')}</ol>`
    })
    for (const control of app.querySelectorAll('[data-feedback]')) control.addEventListener('click',async()=>{
      try { await api(path(id,'feedback'),'POST',{helpful:control.dataset.feedback==='yes'}); notify('Feedback saved.') }
      catch(problem){notify(problem.message)}
    })
    submit(app.querySelector('#track-application'),async data=>{ await api(path(id,'application'),'PUT',payload(data)); reload() })
    return
  }

  const filters = Object.fromEntries(params)
  delete filters.page
  const {listings,categories,ai,admin,more}=await api(path()+'?'+new URLSearchParams(filters))
  const offset=Math.max(0,Number.parseInt(filters.offset,10)||0)
  display('Opportunity Hub','Find internships, hackathons, scholarships, and more.',`
    <aside class="panel opportunity-source heading"><div><h2>Internships from Unstop</h2>
      <p class="muted">Open Unstop internships are added here automatically every few hours. Spotted one we missed? Submit its link.</p></div>
      <div class="actions"><a class="button" href="https://unstop.com/internships" target="_blank" rel="noopener noreferrer">Browse Unstop ↗</a>
      <button type="button" id="share-unstop">Submit an Unstop link</button></div></aside>
    <form class="panel opportunity-filters filter-panel" action="/"><input type="hidden" name="page" value="opportunities"><div class="filter-bar">
      <label class="span-2">Search listings<input name="q" maxlength="120" value="${safe(filters.q)}" placeholder="Role, skill, or organization"></label>
      ${select('category','Category',categories,filters.category)}${select('sort','Sort',['newest','match'],filters.sort || 'newest',null)}</div>
      <details class="more-filters" ${['mode','year','minimum','experience'].some(key => filters[key]) ? 'open' : ''}><summary>More filters</summary><div class="filter-bar">
      ${select('mode','Work mode',modes,filters.mode)}
      ${select('year','Eligible academic year',['1','2','3','4','5','6','7','8'],filters.year)}
      <label>Minimum stipend<input name="minimum" type="number" min="0" max="100000000" value="${safe(filters.minimum)}"></label>
      <label>Stipend currency<input name="currency" maxlength="3" pattern="[A-Za-z]{3}" value="${safe(filters.currency || 'INR')}"></label>
      ${select('experience','Prior experience',['no'],filters.experience,'Any')}</div></details>
      <div class="actions">${control('Search')}${link(base,'Clear filters')}</div></form>
    <nav class="category-tabs" aria-label="Categories">${['', ...categories].map(category => {
      const next = { ...filters, category }; delete next.offset; if (!category) delete next.category
      return `<a href="${safe(toBrowse(next))}" ${(filters.category || '') === category ? 'aria-current="page"' : ''}>${safe(category || 'All')}</a>`
    }).join('')}</nav>
    <div class="actions"><button class="primary" id="new-opportunity">Submit an opportunity</button>
      ${ai?'<button id="natural-search">Search in plain language</button>':''}</div>
    <section id="opportunity-results" class="stack" aria-label="Listings">${list(listings,'No active opportunities match this search.')}
      <div class="pager">${offset ? `<a class="button" href="${toBrowse({...filters,offset:Math.max(0,offset-24)})}">Previous</a>`:''}
      ${more?`<a class="button" href="${toBrowse({...filters,offset:offset+24})}">Next</a>`:''}</div></section>`,admin)
  app.querySelector('#natural-search')?.addEventListener('click',()=>dialog('Search in plain language',
    area('prompt','Describe what you want to find',650,true),'Search with Gemini',async fields=>{
      const result=await api(path('search'),'POST',fields)
      modal.close()
      const {q,category,mode,year,minimum,currency,experience}=result.filters
      const extracted=[q,category,mode,year ? 'Year '+year : '',minimum!==null ? `${currency} ${minimum} minimum` : '',
        experience==='no' ? 'No prior experience required' : ''].filter(Boolean)
      app.querySelector('#opportunity-results').innerHTML=`<h2>Search results</h2><div class="chips">${extracted.map(term=>`<span class="badge">${safe(term)}</span>`).join('')}</div>
        <div><a class="button" href="${toBrowse(result.filters)}">Open with extracted filters</a></div>${list(result.listings,'No active opportunities match those requirements.')}`
    }))
  function submitListing(fromUnstop = false) {
    let screenshot=''
    let uploadedFile
    openDialog(fromUnstop ? 'Submit an Unstop internship' : 'Submit an opportunity',`<form class="stack">
      ${fromUnstop ? '<p class="muted">Paste the original listing URL and summarize the role in your own words.</p>' : ''}
      ${text('url','Original source link','url',1200,true)}
      <label>Screenshot (optional)<input name="screenshot" type="file" accept="image/png,image/jpeg,image/webp"></label>
      ${area('description','Description',6500,true)}
      ${ai?'<div><button type="button" id="draft-extraction">Extract a draft with Gemini</button></div>':''}
      ${text('title','Title','text',150,true)}${text('organization','Organization','text',150,true)}
      ${select('category','Category',categories,fromUnstop ? categories.find(category => /internship/i.test(category)) : '','Choose a category')}${select('mode','Work mode',modes,'','Unknown')}
      ${text('location','Location','text',140)}${text('deadline','Application deadline','date')}${text('eventDate','Event date','date')}
      ${text('stipend','Stipend amount','number')}${text('currency','Three-letter currency (e.g. INR)','text',3)}
      ${text('duration','Duration in months','text',12)}${text('years','Eligible year numbers, comma-separated')}${text('skills','Required skills, comma-separated', 'text',1500)}
      ${select('experience','Prior experience required',['yes','no'],'','Unknown')}
      ${admin?'<label><span><input type="checkbox" name="publish"> Publish immediately if there are no risk flags</span></label>':''}
      <div>${control('Submit listing')}</div>${error}</form>`)
    const form=modal.querySelector('form')
    async function getPicture(data) {
      const file=data.get('screenshot')
      if (!file?.size) {screenshot=''; uploadedFile=undefined; return ''}
      if (uploadedFile !== file) { screenshot=await upload(file,'opportunity'); uploadedFile=file }
      return screenshot
    }
    form.querySelector('#draft-extraction')?.addEventListener('click',async event=>{
      const button=event.currentTarget
      button.disabled=true
      button.setAttribute('aria-busy', 'true')
      try {
        const data=new FormData(form)
        let result=await api(path('extract'),'POST',{description:data.get('description'),screenshot:await getPicture(data)},
          { Prefer: 'respond-async' })
        if (result.job) {
          const job = result.job
          for (let attempt = 0; attempt < 32 && result.state === 'processing'; attempt++) {
            await new Promise(resolve => setTimeout(resolve, 1000))
            if (!modal.open || !form.isConnected) return
            result = await api(path('extract', part(job)))
          }
        }
        if (!result.draft) throw new Error('Draft extraction did not complete. Try again.')
        for (const [key,value] of Object.entries(result.draft)) {
          if (value===null || !form.elements.namedItem(key)) continue
          form.elements.namedItem(key).value=Array.isArray(value) ? value.join(', ') : typeof value==='boolean' ? (value?'yes':'no') : value
        }
        notify('Draft ready. Check the fields against the original source.')
      } catch(problem){form.querySelector('.error').textContent=problem.message}
      finally {button.disabled=false; button.removeAttribute('aria-busy')}
    })
    submit(form,async data=>{
      const fields=payload(data)
      if (fromUnstop) {
        const source = URL.parse(fields.url)
        if (source?.protocol !== 'https:' || !['unstop.com', 'www.unstop.com'].includes(source.hostname) || source.username || source.password) {
          throw new Error('Use the original HTTPS link from unstop.com.')
        }
      }
      await api(path(),'POST',{...fields,publish:data.has('publish'),screenshot:await getPicture(data)})
      modal.close()
      location.assign(route('mine'))
    })
  }
  app.querySelector('#new-opportunity').addEventListener('click', () => submitListing())
  app.querySelector('#share-unstop').addEventListener('click', () => submitListing(true))
}
