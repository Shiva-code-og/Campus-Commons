export async function campuses({app,params,show,api,safe,part,submit,openDialog,modal,notify}) {
  const root='/?page=campuses'
  const id=params.get('id')
  const club=params.get('club')
  const route=(id,club)=>root+(id?'&id='+part(id):'')+(club?'&club='+part(club):'')
  const apiPath=(...parts)=>['campuses',...parts].map(part).join('/')
  const button=label=>`<button class="primary">${label}</button>`
  const link=(href,label)=>`<a class="button" href="${safe(href)}">${safe(label)}</a>`
  const error='<p class="error" role="alert"></p>'
  const form=(fields,label)=>`<form class="stack">${fields}<div>${button(label)}</div>${error}</form>`
  const input=(name,label,max)=>`<label>${label}<input name="${name}" maxlength="${max}" required></label>`
  const area=(name,label,max)=>`<label>${label}<textarea name="${name}" maxlength="${max}" required></textarea></label>`
  const checked=label=>`<label><span><input type="checkbox" name="verified" required> ${label}</span></label>`
  const heading=(title,description,body)=>show(`<section class="hero"><h1>${safe(title)}</h1><p>${safe(description)}</p></section>
    <div class="actions">${link(root,'Campuses')}${link(route('directory'),'Intercollege directory')}</div><div class="stack opportunity-content">${body}</div>`)
  function dialog(title,content,label,callback) {
    openDialog(title,form(content,label))
    submit(modal.querySelector('form'),async data=>{await callback(Object.fromEntries(data));location.reload()})
  }
  function clicks(selector,callback) {
    for(const control of app.querySelectorAll(selector))control.addEventListener('click',async()=>{
      control.disabled=true
      try{await callback(control)}catch(error){notify(error.message)}
      finally{control.disabled=false}
    })
  }
  if(id==='directory'){
    try {
      const {students}=await api('campuses/directory?q='+part(params.get('q')||''))
      heading('Intercollege directory','Find verified students and faculty who opted to appear here.',
        `<form action="/" method="get" class="panel stack"><input type="hidden" name="page" value="campuses"><input type="hidden" name="id" value="directory">
        <label>Search by name, institution, or skill<input name="q" maxlength="120" value="${safe(params.get('q'))}"></label><div>${button('Search')}</div></form>
        ${students.map(student=>`<article class="panel"><h2>${safe(student.name)}</h2><p>${safe(student.institution)} · ${safe(student.role.replaceAll('_',' '))}</p>
          <p>${safe(student.skills)}</p></article>`).join('')||'<p>No matching directory entries.</p>'}`)
    } catch(error) { heading('Intercollege directory','Verified campus membership required.',`<p class="notice">${safe(error.message)}</p>`) }
    return
  }
  if(id&&club){
    const result=await api(apiPath(id,'clubs',club))
    heading(result.club.title,result.club.description,`${link(route(id),'Back to campus')}<section class="panel stack"><h2>Members</h2>
      ${result.members.map(member=>`<p>${safe(member.name)} · ${safe(member.role.replaceAll('_',' '))}</p>`).join('')}</section>
      <section class="panel stack"><h2>Club feed</h2>${result.posts.map(post=>`<article><strong>${safe(post.name)}</strong><p class="preserve">${safe(post.body)}</p></article>`).join('')||'<p>No club posts yet.</p>'}</section>
      <section class="panel">${form(area('body','Write a club post',2400),'Publish post')}</section>`)
    submit(app.querySelector('form'),async fields=>{await api(apiPath(id,'clubs',club),'POST',Object.fromEntries(fields));location.reload()})
    return
  }
  if(id){
    const result=await api(apiPath(id))
    heading(result.name,'Browse and join clubs at your verified campus.',`<div><button id="new-club" class="primary">Create club</button></div>
      ${result.clubs.map(item=>`<article class="panel heading"><div><h2>${safe(item.title)}</h2><p class="preserve">${safe(item.description)}</p></div>
        ${item.joined?link(route(id,item.id),'Open club'):`<button data-join-club="${safe(item.id)}">Join club</button>`}</article>`).join('')||'<p>No clubs yet.</p>'}
      ${result.role==='campus_admin'?`<section class="panel stack"><h2>Campus membership review</h2>
        ${result.applicants.map(item=>`<div class="heading"><div><strong>${safe(item.name||item.email)}</strong><p>${safe(item.email)} · ${safe(item.role)} · ${safe(item.state)}</p></div>
          <div class="actions">${item.state==='pending'?`<button data-member="${safe(item.student)}" data-decision="verified">Verify</button>
          <button data-member="${safe(item.student)}" data-decision="declined">Decline</button>`:`<button data-member="${safe(item.student)}" data-decision="revoked">Revoke membership</button>`}</div></div>`).join('')||'<p>No membership requests.</p>'}</section>`:''}`)
    clicks('#new-club',()=>dialog('Create a club',input('title','Club name',100)+area('description','Description',1000),'Create club',fields=>api(apiPath(id,'clubs'),'POST',fields)))
    clicks('[data-join-club]',async control=>{await api(apiPath(id,'clubs',control.dataset.joinClub),'PUT');location.assign(route(id,control.dataset.joinClub))})
    clicks('[data-member]',control=>{
      const decision=control.dataset.decision
      dialog('Membership review',decision==='verified' ?
        checked('I independently verified this person’s institutional identity and role.'):'<p>Confirm the membership decision.</p>',
      'Confirm decision',fields=>api(apiPath(id,'membership',control.dataset.member),'PUT',{decision,verified:fields.verified==='on'}))
    })
    return
  }
  // Campus onboarding (requests, membership, approval) is paused: the API still has it, the page only names the first campus.
  show(`<section class="hero"><h1>Campuses</h1><p>The colleges on Campus Commons.</p></section>
    <article class="panel"><h2>NxtWave Innovation of Advanced Technologies</h2></article>`)
}
