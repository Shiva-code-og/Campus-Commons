export async function growth({app,params,show,api,safe,part,submit,openDialog,modal,notify}) {
  const view=params.get('view') || 'pulse'
  const id=params.get('id')
  const root='/?page=growth'
  const route=(view,id)=>root+'&view='+part(view)+(id?'&id='+part(id):'')
  const path=(section,id,action)=>['growth',section,id,action].filter(Boolean).map(part).join('/')
  const {topics,ai,admin}=await api('growth')
  const sections={pulse:'Campus Pulse',assistant:'Campus Assistant',idea:'Idea Lab',mentors:'Mentorship',goals:'Growth goals',journal:'Build in Public',resource:'Resource Exchange',review:'Moderation'}
  const nav=Object.entries(sections).filter(([name])=>name!=='review'||admin).map(([name,label])=>`<a class="button" href="${route(name)}" ${view===name?'aria-current="page"':''}>${label}</a>`).join('')
  const error='<p class="error" role="alert"></p>'
  const reload=()=>location.reload()
  const text=(name,label,max=150,value='',required=true)=>`<label>${label}<input name="${name}" maxlength="${max}" value="${safe(value)}" ${required?'required':''}></label>`
  const area=(name,label,max,value='')=>`<label>${label}<textarea name="${name}" maxlength="${max}" required>${safe(value)}</textarea></label>`
  const select=(name,label,values,value)=>`<label>${label}<select name="${name}">${values.map(option=>`<option ${option===value?'selected':''}>${safe(option)}</option>`).join('')}</select></label>`
  const empty=message=>`<p class="muted">${safe(message)}</p>`
  const button=label=>`<div><button class="primary">${label}</button></div>`
  const data=form=>Object.fromEntries(form)
  const url=(href,label)=>`<a class="button" href="${safe(href)}">${safe(label)}</a>`
  const toolbar=(title,intro,content)=>show(`<header class="hero"><h1>${safe(title)}</h1><p>${safe(intro)}</p></header><nav class="subnav" aria-label="Growth sections">${nav}</nav><div class="stack opportunity-content">${content}</div>`)
  function dialog(title,fields,label,callback) {
    openDialog(title,`<form class="stack">${fields}${button(label)}${error}</form>`)
    submit(modal.querySelector('form'),form=>callback(data(form)))
  }
  function clicks(selector,callback,root=app) {
    for(const control of root.querySelectorAll(selector))control.addEventListener('click',async()=>{
      control.disabled=true
      try{await callback(control)}catch(problem){notify(problem.message)}
      finally{control.disabled=false}
    })
  }
  const searchForm=(label)=>`<form class="panel"><input type="hidden" name="page" value="growth"><input type="hidden" name="view" value="${safe(view)}">
    ${text('q',label,160,params.get('q') || '',false)}<div class="actions">${button('Search')}${url(route(view),'Clear')}</div></form>`
  const fmt=date=>{ const text = String(date || '').slice(0, 10); const day = new Date(text + 'T00:00:00')
    return safe(Number.isNaN(day.valueOf()) ? text : day.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: day.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })) }
  const outcome=result=>`<p class="preserve">${safe(result.summary)}</p><ol>${result.steps.map(step=>`<li>${safe(step)}</li>`).join('')}</ol>`

  if(view==='pulse') {
    const {stats,recognition,activity,trends}=await api('growth/pulse')
    const scale=Math.max(1,...trends.flatMap(week=>[week.projects,week.teams]))
    const labels={projects:'Project posts',teams:'Teams formed',achievements:'Achievements shared',ideas:'Ideas shared',mentorship:'Mentorship connections'}
    const badges={builder:'First Builder',innovator:'Innovator',mentor:'Community Mentor',contributor:'Community Contributor',consistent:'Consistent Builder',hackathon:'Joined a hackathon team',collaborator:'Completed a team task board'}
    toolbar('Campus Pulse','Explore campus activity from the last seven days.',`<div class="stat-grid">${Object.entries(stats).map(([key,count])=>
      `<article class="panel stat"><span class="stat-value">${count}</span><span class="stat-label">${safe(labels[key])}</span></article>`).join('')}</div>
      <section class="panel stack"><h2>Projects and teams over six weeks</h2>${trends.map(week=>`<div class="form-grid">
        <label>Week of ${fmt(week.starts)} · ${week.projects} project ${week.projects===1?'post':'posts'}<meter min="0" max="${scale}" value="${week.projects}"></meter></label>
        <label>Week of ${fmt(week.starts)} · ${week.teams} ${week.teams===1?'team':'teams'} formed<meter min="0" max="${scale}" value="${week.teams}"></meter></label></div>`).join('')}</section>
      <section class="panel"><h2>Trending tags</h2>${activity.length?`<ul>${activity.map(item=>`<li>${safe(item.name)} · ${item.count} entries</li>`).join('')}</ul>`:empty('Campus tags appear as students share entries.')}</section>
      <section class="panel"><h2>Your recognitions</h2><div class="chips">${Object.keys(badges).filter(key=>recognition[key]).map(key=>`<span class="badge">${badges[key]}</span>`).join('') || empty('Share a project or contribute a resource to get started.')}</div></section>
      ${ai?'<section class="panel stack"><h2>Weekly summary</h2><div><button id="summarize-pulse">Summarize campus activity with Gemini</button></div><p id="pulse-summary" aria-live="polite"></p></section>':''}`)
    clicks('#summarize-pulse',async()=>{app.querySelector('#pulse-summary').textContent=(await api('growth/pulse','POST',{})).summary})
    return
  }
  if(view==='assistant') {
    const [{knowledge},{students:blocked}]=await Promise.all([api('growth/consent'),api('growth/block')])
    toolbar('Campus Assistant','Find campus knowledge and open the original sources.',`<form class="panel stack" id="ask">
      ${area('prompt','Question',750)}
      <label>Search in<select name="scope"><option value="all">All sources</option><option value="people">Students</option>
        <option value="projects">Projects and ideas</option><option value="resources">Resources</option>
        <option value="mentors">Mentors</option><option value="opportunities">Opportunities</option></select></label>
      <label><span><input type="checkbox" name="semantic" checked> Include semantic results when available</span></label>
      ${ai?'<label><span><input type="checkbox" name="generate"> Send the question and source excerpts to Gemini for a cited answer</span></label>':''}
      ${button('Search campus knowledge')}${error}</form><section id="answer" class="stack" aria-live="polite"></section>
      <form class="panel stack" id="knowledge"><label><span><input type="checkbox" name="knowledge" ${knowledge?'checked':''}> Include my campus entries, relevant community posts, and public profile skills in assistant results and AI answers</span></label>
      ${button('Save assistant preference')}${error}</form>${blocked.length?`<section class="panel stack"><h2>Blocked students</h2>
      ${blocked.map(student=>`<div class="heading"><strong>${safe(student.name)}</strong><button data-unblock="${safe(student.id)}">Unblock</button></div>`).join('')}</section>`:''}`)
    const result=app.querySelector('#answer')
    const sources={entry:source=>route('entry',source.id),post:source=>'/?post='+part(source.id),person:source=>'/?page=profile&id='+part(source.id),
      team:source=>'/?page=team&id='+part(source.id),opportunity:source=>'/?page=opportunities&view=listing&id='+part(source.id)}
    submit(app.querySelector('#ask'),async form=>{
      const answer=await api('growth/assistant','POST',{prompt:form.get('prompt'),scope:form.get('scope'),semantic:form.has('semantic'),generate:form.has('generate')})
      const cited = safe(answer.answer).replace(/\[(\d+)\]/g, (_, ref) =>
        `<a href="#assistant-source-${Number(ref)}" aria-label="Go to source ${Number(ref)}">[${Number(ref)}]</a>`)
      result.innerHTML=(answer.answer?`<div class="panel"><h2>Answer</h2><p class="preserve">${cited}</p>
        <div class="actions"><button data-answer-feedback="true">Helpful</button><button data-answer-feedback="false">Not helpful</button></div></div>`:'')+
        (answer.sources.map(source=>`<article class="panel" id="assistant-source-${source.ref}" tabindex="-1"><h2>[${source.ref}] ${safe(source.title)}</h2><p class="preserve">${safe(source.content)}</p>
          ${url(sources[source.kind](source),'Open original source')}</article>`).join('') || empty('No matching campus sources were found.'))
      clicks('[data-answer-feedback]',async control=>{await api('growth/feedback','POST',{helpful:control.dataset.answerFeedback==='true'});notify('Feedback saved.')},result)
    })
    submit(app.querySelector('#knowledge'),async form=>{await api('growth/consent','PUT',{knowledge:form.has('knowledge')});notify('Assistant preference saved.')})
    clicks('[data-unblock]',async control=>{await api(path('block',control.dataset.unblock),'PUT',{blocked:false});reload()})
    return
  }
  if(view==='goals') {
    const {goals,recommendations}=await api('growth/goals')
    const actionLinks={entry:item=>route('entry',item.id),mentor:item=>route('mentors')+'&q='+part(item.matched[0]),
      team:item=>'/?page=team&id='+part(item.id),opportunity:item=>'/?page=opportunities&view=listing&id='+part(item.id)}
    toolbar('Growth goals','Set private objectives and find campus contributions related to them.',`<form class="panel stack" id="new-goal">${text('title','New goal',170)}${button('Add goal')}${error}</form>
      <section class="panel stack"><h2>Your goals</h2>${goals.map(goal=>`<label><span><input type="checkbox" data-goal="${safe(goal.id)}" ${goal.done?'checked':''}> ${safe(goal.title)}</span></label>`).join('') || empty('No goals yet.')}</section>
      <section class="panel stack"><h2>Recommended next actions</h2>${recommendations.map(item=>url(actionLinks[item.kind](item),item.title)).join('') || empty('Recommendations appear when your goals or skills match available opportunities or campus activity.')}</section>`)
    submit(app.querySelector('#new-goal'),async form=>{await api('growth/goals','POST',data(form));reload()})
    for(const control of app.querySelectorAll('[data-goal]'))control.addEventListener('change',async()=>{
      control.disabled=true
      try{await api(path('goals',control.dataset.goal),'PUT',{done:control.checked})}
      catch(problem){control.checked=!control.checked;notify(problem.message)}
      finally{control.disabled=false}
    })
    return
  }
  if(view==='mentors') {
    if(id) {
      const {relationship,sessions,incoming,other}=await api(path('mentors',id))
      const active=relationship.status==='accepted'
      toolbar('Mentorship',relationship.category,`<section class="panel stack"><span class="badge">${safe(relationship.status)}</span><p class="preserve">${safe(relationship.objective)}</p>
        <div class="actions">${incoming&&relationship.status==='pending'?'<button data-mentor-status="accepted">Accept and open direct chat</button><button data-mentor-status="declined">Decline</button>':''}
        ${active?url('/?page=messages&id='+part(other),'Open direct chat')+'<button data-mentor-status="completed">Mark completed</button>':''}</div></section>
        <section class="panel stack"><h2>Private progress notes</h2>${sessions.map(note=>`<article><strong>${fmt(note.created_at)}</strong><p class="preserve">${safe(note.note)}</p></article>`).join('') || empty('No notes yet.')}
        ${active?`<form class="stack" id="mentor-note">${area('note','Progress note',1500)}${button('Add note')}${error}</form>`:''}</section>`)
      clicks('[data-mentor-status]',async control=>{await api(path('mentors',id,'status'),'PUT',{status:control.dataset.mentorStatus});reload()})
      const form=app.querySelector('#mentor-note')
      if(form)submit(form,async fields=>{await api(path('mentors',id,'session'),'POST',data(fields));reload()})
      return
    }
    const {mentors,requests,settings,categories}=await api('growth/mentors?q='+part(params.get('q') || ''))
    toolbar('Mentorship Hub','Find students who opted in to mentor people at your campus.',`${searchForm('Skills or mentorship goal')}
      <section class="panel stack"><h2>Your mentor listing</h2><form class="stack" id="mentor-settings">
        <label><span><input type="checkbox" name="enabled" ${settings?.enabled?'checked':''}> Appear as an available mentor</span></label>
        ${text('skills','Skills you can mentor',650,settings?.skills,false)}${text('availability','Availability',350,settings?.availability,false)}
        ${button('Save mentor preferences')}${error}</form></section>
      <section class="panel stack"><h2>Mentorship requests</h2>${requests.map(item=>`<div class="heading"><div><strong>${safe(item.other_name)}</strong>
        <p>${safe(item.category)} · ${safe(item.status)}</p></div>${url(route('mentors',item.id),'View request')}</div>`).join('') || empty('No mentorship requests yet.')}</section>
      ${mentors.map(mentor=>`<article class="panel"><div class="heading"><div><h2>${safe(mentor.name)}</h2><p>${safe(mentor.year)} · ${safe(mentor.availability)}</p></div>
        <button data-mentor="${safe(mentor.id)}">Request mentorship</button></div><p>${safe(mentor.skills)}</p></article>`).join('') || empty('No mentors match this search.')}`)
    submit(app.querySelector('#mentor-settings'),async form=>{await api('growth/mentors/settings','PUT',{...data(form),enabled:form.has('enabled')});reload()})
    clicks('[data-mentor]',control=>dialog('Request mentorship',select('category','Category',categories)+area('objective','What would you like help with?',1200),
      'Send request',async fields=>{await api(path('mentors',control.dataset.mentor,'request'),'POST',fields);reload()}))
    return
  }
  if(view==='review') {
    const {cases}=await api('growth/review')
    toolbar('Community moderation','Review student reports and appeals.',cases.map(item=>`<article class="panel stack"><h2>${safe(item.title)}</h2>
      <p class="preserve">${safe(item.body)}</p><p>Report: ${safe(item.reason)}</p>${item.appeal?`<p>Appeal: ${safe(item.appeal)}</p>`:''}
      <div class="actions"><button data-case="${safe(item.id)}" data-decision="hidden">Hide entry</button>
      <button data-case="${safe(item.id)}" data-decision="dismissed">Dismiss report</button>
      ${item.state==='appealed'?`<button data-case="${safe(item.id)}" data-decision="restored">Restore entry</button>`:''}
      ${ai?`<button data-triage="${safe(item.id)}">Request Gemini triage</button>`:''}</div></article>`).join('') || empty('No reports or appeals need review.'))
    clicks('[data-case]',async control=>{await api(path('review',control.dataset.case),'PUT',{decision:control.dataset.decision});reload()})
    clicks('[data-triage]',async control=>{const result=await api(path('review',control.dataset.triage,'triage'),'POST',{});openDialog('Triage for human review',`<p>${safe(result.summary)}</p>`)})
    return
  }
  function editor(kind,entry,parent) {
    const label={idea:'idea',resource:'resource',journal:'journal update'}[kind]
    dialog(entry?'Edit '+label:'Share '+label,text('title','Title',150,entry?.title)+select('category','Category',topics[kind],entry?.category)+
      area('body','Description',4500,entry?.body)+text('tags','Comma-separated tags',220,entry?.tags,false)+
      text('url','Related HTTPS link',650,entry?.url,false)+select('visibility','Visibility',['private','campus'],entry?.visibility || parent?.visibility)+
      (kind==='journal'?`<label>Progress (%)<input type="number" name="progress" min="0" max="100" value="${entry?.progress ?? parent?.progress ?? 0}" required></label>`:''),
      entry?'Save changes':'Save entry',async fields=>{
        const result=await api(path('entries',entry?.id),entry?'PUT':'POST',{...fields,kind,parent:parent?.parent || parent?.id})
        location.assign(route('entry',entry?.id || result.id))
      })
  }
  if(view==='entry' && id) {
    const {entry,own,comments,reaction,related}=await api(path('entries',id))
    const visible=entry.status==='active'
    toolbar(entry.title,`${entry.name} · ${entry.category} · ${entry.visibility}`,`<section class="panel stack">
      <p class="preserve">${safe(entry.body)}</p>${entry.progress!==null?`<label>Progress ${entry.progress}%<progress value="${entry.progress}" max="100"></progress></label>`:''}
      ${entry.url?`<div><a href="${safe(entry.url)}" rel="noopener noreferrer" target="_blank">Open related link</a></div>`:''}
      <div class="actions">${own&&visible?'<button id="edit-entry">Edit</button><button id="remove-entry">Remove</button>':''}
      ${own&&!visible?'<button id="appeal-entry">Appeal moderation decision</button>':''}
      ${own&&visible&&entry.kind==='journal'?'<button id="next-update">Add progress update</button>':''}
      ${own&&visible&&entry.kind==='idea'&&entry.visibility==='campus'&&!entry.team?'<button id="convert-idea">Create project team</button>':''}
      ${entry.team?url('/?page=team&id='+part(entry.team),'Open project team'):''}
      ${!own&&entry.kind!=='journal'? `<button id="react-entry">${reaction?'Remove reaction':entry.kind==='idea'?'I’m interested':'Upvote'}</button>`:''}
      ${!own?'<button id="report-entry">Report</button><button id="block-author">Block author</button>':''}
      ${ai&&own&&visible&&entry.kind!=='resource'?'<button id="analyze-entry">Ask Gemini for next steps</button>':''}</div>
      <div id="entry-analysis" aria-live="polite"></div></section>
      ${related.length?`<section class="panel stack"><h2>Journal updates</h2>${related.map(update=>url(route('entry',update.id),update.title)).join('')}</section>`:''}
      ${entry.visibility==='campus'&&visible?`<section class="panel stack"><h2>Discussion</h2>${comments.map(comment=>`<article><strong>${safe(comment.name)}</strong><p class="preserve">${safe(comment.body)}</p></article>`).join('')}
        <form class="stack" id="entry-comment">${area('body','Add a comment',1200)}${button('Post comment')}${error}</form></section>`:''}`)
    clicks('#edit-entry',()=>editor(entry.kind,entry))
    clicks('#next-update',()=>editor('journal',null,entry))
    clicks('#remove-entry',()=>dialog('Remove entry','<p>Remove this entry from the campus community?</p>','Remove entry',async()=>{await api(path('entries',id),'DELETE');location.assign(route(entry.kind))}))
    clicks('#convert-idea',async()=>{const team=await api(path('entries',id,'project'),'POST',{});location.assign('/?page=team&id='+part(team.id))})
    clicks('#react-entry',async()=>{await api(path('entries',id,'react'),'PUT',{active:!reaction});reload()})
    clicks('#analyze-entry',async()=>{
      const result=await api(path('entries',id,'analyze'),'POST',{})
      app.querySelector('#entry-analysis').innerHTML=outcome(result)+(result.related?.length ?
        `<h3>Related campus work</h3><ul>${result.related.map(item=>`<li>${url(route('entry',item.id),item.title)}</li>`).join('')}</ul>` : '')
    })
    for(const [selector,action,label] of [['#report-entry','report','Report entry'],['#appeal-entry','appeal','Appeal decision']]){
      clicks(selector,()=>dialog(label,area('reason','Reason',action==='report'?500:750),'Submit',async fields=>{await api(path('entries',id,action),'POST',fields);modal.close();notify('Submitted for review.')}))
    }
    clicks('#block-author',()=>dialog('Block author','<p>Hide this student in the growth hub and block new direct messages.</p>','Block student',async()=>{await api(path('block',entry.author),'PUT',{blocked:true});location.assign(route(entry.kind))}))
    const form=app.querySelector('#entry-comment')
    if(form)submit(form,async fields=>{await api(path('entries',id,'comment'),'POST',data(fields));reload()})
    return
  }
  const kind=['idea','resource','journal'].includes(view)?view:'idea'
  const {entries}=await api('growth/entries?kind='+kind+'&q='+part(params.get('q') || ''))
  const descriptions={idea:'Turn campus problems into projects.',resource:'Find and share useful learning resources and student experiences.',journal:'Share progress, blockers, and lessons as you build.'}
  toolbar(sections[kind],descriptions[kind],`${searchForm('Search entries')}<div><button class="primary" id="new-entry">Create entry</button></div>
    ${entries.map(item=>`<article class="panel"><div class="heading"><div><h2>${safe(item.title)}</h2><p>${safe(item.name)} · ${safe(item.category)}</p></div>
      ${url(route('entry',item.id),'Open entry')}</div><p class="preserve">${safe(item.body.slice(0,260))}</p>
      <div class="chips">${item.visibility==='private'?'<span class="badge">Private</span>':''}${item.status!=='active'?`<span class="badge">${safe(item.status)}</span>`:''}
      ${item.votes?`<span class="badge">${item.votes} ${kind==='idea'?'interested':'upvotes'}</span>`:''}</div></article>`).join('') || empty('No entries yet.')}`)
  clicks('#new-entry',()=>editor(kind))
}
