export async function pilot({ app, params, show, api, safe, part, submit, notify, operator }) {
  const root = '/?page=pilot'
  const analytics = params.get('view') === 'analytics'
  const error = '<p class="error" role="alert"></p>'
  const options = items => items.map(item => `<option>${safe(item)}</option>`).join('')
  const area = (name, label, size) => `<label>${label}<textarea name="${name}" maxlength="${size}" required></textarea></label>`
  const field = (name, label, type = 'text', attributes = '') =>
    `<label>${label}<input name="${name}" type="${type}" ${attributes} required></label>`
  const form = (id, fields, button) => `<form id="${id}" class="stack">${fields}<div class="actions"><button class="primary">${button}</button></div>${error}</form>`
  const bind = (id, endpoint, transform = fields => Object.fromEntries(fields), method = 'POST') =>
    submit(app.querySelector('#' + id), async fields => {
      await api('pilot/' + endpoint, method, transform(fields))
      await pilot({ app, params, show, api, safe, part, submit, notify, operator })
      notify('Saved.')
    })
  const refresh = () => pilot({ app, params, show, api, safe, part, submit, notify, operator })
  const actions = () => app.querySelectorAll('[data-pilot-action]').forEach(button => {
    button.addEventListener('click', async () => {
      button.disabled = true
      const { pilotAction, endpoint, decision } = button.dataset
      try {
        await api('pilot/' + endpoint, pilotAction === 'leave' ? 'DELETE' : 'PUT',
          decision ? { kind: pilotAction, decision } : { kind: pilotAction })
        await refresh()
        notify('Saved.')
      } catch (problem) { notify(problem.message); button.disabled = false }
    })
  })
  const header = title => `<section class="panel"><div class="heading"><h1>${title}</h1>
    ${operator ? `<a class="button" href="${analytics ? root : root + '&view=analytics'}">${analytics ? 'Campus pilot' : 'Pilot analytics'}</a>` : ''}
    </div></section>`
  if (analytics) {
    const { summary, adoption, cohorts, feedback, applications, themes } = await api('pilot/analytics')
    const labels = { registered: 'Registered accounts', profiles: 'Completed profiles', active: 'Active in the last 7 UTC days',
      connections: 'Accepted connections', projects: 'Project teams created', reported: 'Reported opportunity applications' }
    const rate = (count, total) => count === null ? 'Pending' : `${count} (${Math.round(count / total * 100)}%)`
    show(`<div class="stack">${header('Pilot analytics')}
      <section class="panel"><h2>Engagement</h2><dl>${Object.entries(labels).map(([key, label]) =>
        `<dt>${label}</dt><dd>${summary[key]}</dd>`).join('')}</dl>
        <h3>Feature adoption · last 7 UTC days</h3>
        ${adoption.length ? `<ul>${adoption.map(item => `<li>${safe(item.feature)} · ${item.students} students</li>`).join('')}</ul>` : '<p>No activity recorded yet.</p>'}</section>
      <section class="panel"><h2>Registration cohorts</h2>
        <p class="muted">Registration dates are available from the pilot update onward. Retention counts an app visit on the specified UTC day and waits until that day closes.</p>
        <div class="pilot-table"><table><thead><tr><th>UTC registration date</th><th>Registered</th><th>Profiles</th><th>Day 7</th><th>Day 30</th></tr></thead>
        <tbody>${cohorts.map(item => `<tr><td>${safe(item.day)}</td><td>${item.registered}</td><td>${rate(item.profiles,item.registered)}</td><td>${rate(item.day7,item.registered)}</td><td>${rate(item.day30,item.registered)}</td></tr>`).join('')}</tbody></table></div>
        ${cohorts.length ? '' : '<p>No dated registrations yet.</p>'}</section>
      <section class="panel stack"><h2>Feedback review</h2>
        ${themes.length ? `<ul>${themes.map(item => `<li>${safe(item.category)} · ${item.total}</li>`).join('')}</ul>` : ''}
        ${feedback.map(item => `<article><h3>${safe(item.category)} · ${item.rating}/5</h3><p>${safe(item.details)}</p>
          <button data-pilot-action="feedback" data-endpoint="review/${part(item.id)}">Mark reviewed</button></article>`).join('') || '<p>No feedback awaiting review.</p>'}</section>
      <section class="panel stack"><h2>Ambassador applications</h2>${applications.map(item => `<article><h3>${safe(item.name)} · ${safe(item.role)}</h3><p>${safe(item.statement)}</p>
        <div class="actions">${['accepted','declined'].map(decision => `<button data-pilot-action="ambassador" data-endpoint="review/${part(item.student)}" data-decision="${decision}">${decision === 'accepted' ? 'Accept' : 'Decline'}</button>`).join('')}</div></article>`).join('') || '<p>No applications awaiting review.</p>'}</section>
      <section class="panel"><h2>Publish a challenge</h2>${form('pilot-challenge',field('title','Title','text','maxlength="100"')+area('details','Details',1200)+field('endsOn','UTC end date','date'),'Publish challenge')}</section>
      <section class="panel"><h2>Recognize a contribution</h2>${form('pilot-recognition',field('title','Contribution or recipient','text','maxlength="100"')+area('details','Why it matters',1200)+field('evidence','Public evidence link','url','maxlength="500"'),'Publish recognition')}</section>
      </div>`)
    bind('pilot-challenge', 'challenges')
    bind('pilot-recognition', 'recognition')
    actions()
    return
  }
  const { goals, preferences, challenges, recognition, application, categories, roles } = await api('pilot')
  show(`<div class="stack">${header('Campus pilot')}
    <section class="panel"><h2>What brings you to Campus Commons?</h2>
      <p class="muted">Choose your goals to get shortcuts to the parts of Campus Commons you want to explore.</p>
      ${form('pilot-goals',`<fieldset class="form-grid"><legend>Your goals</legend>${Object.entries(goals).map(([key,[label]]) =>
        `<label><input type="checkbox" name="goal" value="${safe(key)}" ${preferences.includes(key) ? 'checked' : ''}> ${safe(label)}</label>`).join('')}</fieldset>`,'Save goals')}
      ${preferences.length ? `<div class="actions">${preferences.map(key => `<a class="button" href="/?page=${safe(goals[key][1])}">${safe(goals[key][0])}</a>`).join('')}</div>` : ''}
      <div class="actions"><a href="/?page=feed">Explore the feed</a><a href="/?page=campuses">Explore campus verification</a></div></section>
    <section class="panel stack"><h2>Community challenges</h2>${challenges.map(item => `<article><h3>${safe(item.title)}</h3><p>${safe(item.details)}</p>
      <p class="muted">Ends ${safe(item.ends_on)} UTC</p><button data-pilot-action="${item.joined ? 'leave' : 'join'}" data-endpoint="challenges/${part(item.id)}">${item.joined ? 'Leave challenge' : 'Join challenge'}</button></article>`).join('') || '<p>No active challenges yet.</p>'}</section>
    <section class="panel stack"><h2>Student recognition</h2>${recognition.map(item => `<article><h3>${safe(item.title)}</h3><p>${safe(item.details)}</p>
      <a href="${safe(item.evidence)}" target="_blank" rel="noopener noreferrer">View contribution</a></article>`).join('') || '<p>No contributions featured yet.</p>'}</section>
    <section class="panel"><h2>Become an ambassador</h2>${application ? `<p>${safe(application.role)} · ${safe(application.status)}</p>` :
      form('pilot-ambassador',`<label>Role<select name="role">${options(roles)}</select></label>`+area('statement','How would you help?',1200),'Apply')}</section>
    <section class="panel"><h2>Help improve Campus Commons</h2><p class="muted">Platform operators review your feedback. Please leave out private conversations and credentials.</p>
      ${form('pilot-feedback',`<label>Category<select name="category">${options(categories)}</select></label>
      <label>How useful is Campus Commons? <select name="rating">${options([1,2,3,4,5])}</select></label>`+area('details','What should we know?',1500),'Send feedback')}</section></div>`)
  bind('pilot-goals','goals',fields => ({ goals: fields.getAll('goal') }),'PUT')
  if (!application) bind('pilot-ambassador','ambassadors')
  bind('pilot-feedback','feedback',fields => ({ ...Object.fromEntries(fields),rating:Number(fields.get('rating')) }))
  actions()
}
