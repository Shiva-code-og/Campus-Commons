let activeView
let navigationInstalled = false

export async function collaboration(context) {
  const { app, params, page, show, safe, part, submit, openDialog, modal, notify, realtime, me, operator, pushControls } = context
  activeView?.abort()
  const controller = new AbortController()
  activeView = controller
  const { signal } = controller
  const api = async (...args) => {
    signal.throwIfAborted()
    const response = await context.api(...args)
    signal.throwIfAborted()
    return response
  }
  const id = params.get('id') || ''
  const url = (page, id = '') => `/?page=${page}${id ? '&id=' + part(id) : ''}`
  const teamURL = id => url('team', id)
  const error = '<p class="error" role="alert"></p>'
  const title = (heading, intro) => `<section class="hero"><h1>${safe(heading)}</h1><p>${safe(intro)}</p></section>`
  const text = (name, label, limit, required = false, initial = '') =>
    `<label>${label}<input name="${name}" maxlength="${limit}" value="${safe(initial)}" ${required ? 'required' : ''}></label>`
  const area = (name, label, limit, required = false, initial = '') =>
    `<label>${label}<textarea name="${name}" maxlength="${limit}" ${required ? 'required' : ''}>${safe(initial)}</textarea></label>`
  const button = label => `<div><button class="primary">${label}</button></div>`
  const data = form => Object.fromEntries(form)
  const link = (href, label) => `<a class="button" href="${safe(href)}">${safe(label)}</a>`
  const reload = () => location.reload()
  const empty = message => `<p class="muted">${safe(message)}</p>`
  const ago = value => {
    const date = new Date(String(value).replace(' ', 'T') + (String(value).endsWith('Z') ? '' : 'Z'))
    const minutes = Math.round((Date.now() - date) / 60000)
    if (Number.isNaN(minutes)) return String(value)
    return minutes < 1 ? 'Just now' : minutes < 60 ? minutes + 'm ago' : minutes < 1440 ? Math.round(minutes / 60) + 'h ago'
      : minutes < 10080 ? Math.round(minutes / 1440) + 'd ago' : date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
  }
  const eventDate = value => {
    const date = new Date(String(value) + 'T00:00:00')
    if (Number.isNaN(date.valueOf())) return safe(value)
    const days = Math.round((date - new Date().setHours(0, 0, 0, 0)) / 864e5)
    const when = days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : days > 1 ? `In ${days} days` : 'Ended'
    return `<time datetime="${safe(value)}">${safe(date.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }))}</time>
      <span class="badge${days < 0 ? ' badge-muted' : ''}">${when}</span>`
  }
  const workspaceChat = (workspace, channel = '') => url('messages', workspace) + '&kind=team' + (channel ? '&channel=' + part(channel) : '')
  const initials = name => name.trim().split(/\s+/u).slice(0, 2).map(word => Array.from(word)[0]).join('').toUpperCase()
  const iconPaths = {
    home: 'M3 10l9-7 9 7v10H3z M9 20v-6h6v6',
    grid: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
    projects: 'M3 7h6l2 2h10v10H3z',
    add: 'M12 5v14M5 12h14',
    forward: 'M5 12h14m-6-6 6 6-6 6',
    messages: 'M4 5h16v12H9l-5 4z',
    chat: 'M9 3L6 21 M18 3l-3 18 M4 9h17 M3 15h17',
    lock: 'M6 10h12v10H6z M8 10V7a4 4 0 0 1 8 0v3',
    announcement: 'M3 10v4h5l8 4V6l-8 4z M8 14l2 6 M20 9v6',
    overview: 'M4 4h16v16H4z M8 8h8 M8 12h8 M8 16h5',
    tasks: 'M4 5h16v15H4z M8 12l3 3 5-6',
    members: 'M3 20v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2 M21 20v-2a5 5 0 0 0-3-4.6 M13 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0 M17 4a3 3 0 0 1 0 6',
    meeting: 'M3 6h12v12H3z M15 10l6-4v12l-6-4',
    meetings: 'M4 6h16v14H4z M4 10h16 M8 3v5 M16 3v5',
    files: 'M3 7h6l2 2h10v10H3z',
    menu: 'M4 6h16 M4 12h16 M4 18h16',
    send: 'M3 11l18-7-7 17-3-7z M11 14l5-5',
  }
  const icon = name => `<svg class="nav-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${iconPaths[name]}"/></svg>`
  const workspaceViews = { chat: 'General chat', overview: 'Overview', tasks: 'Tasks', members: 'Members', files: 'Files', meetings: 'Meetings' }

  function workspaceShell(team, workspaces, view, content, conversations = '', heading = '', channels = {}) {
    const label = heading || workspaceViews[view] || 'Direct messages'
    const workspaceUrl = section => section === 'chat' ? workspaceChat(team.id) : teamURL(team.id) + '&view=' + section
    const mobileMenuOpen = view === 'direct' && !params.has('id')
    document.body.classList.add('community-mode')
    show(`<div class="community-shell${mobileMenuOpen ? ' sections-open' : ''}" data-view="${view}">
      <nav class="community-switcher" aria-label="Switch workspace">
        <a class="community-home" href="/" aria-label="Campus Commons home" title="Campus Commons home">${icon('home')}</a>
        <a data-community-route href="/?page=messages" aria-label="Direct messages" title="Direct messages" ${!team ? 'aria-current="true"' : ''}>${icon('messages')}</a>
        <div class="community-rail-divider" aria-hidden="true"></div>
        ${workspaces.map(space => `<a data-community-route href="${workspaceChat(space.id)}" aria-label="${safe(space.title)}${space.unread ? `, ${space.unread} unread` : ''}" title="${safe(space.title)}"
          ${space.id === team?.id ? 'aria-current="true"' : ''}>${safe(initials(space.title))}${space.unread && !(view === 'chat' && space.id === team?.id) ? '<span class="community-unread" aria-hidden="true"></span>' : ''}</a>`).join('')}
        <a href="/?page=workspaces" aria-label="All workspaces" title="All workspaces">${icon('grid')}</a>
      </nav>
      <aside class="community-sidebar" id="community-sidebar">
        ${team ? `<div class="community-banner"><span class="community-emblem" aria-hidden="true">${safe(initials(team.title))}</span>
          <div><strong>${safe(team.title)}</strong><span>Invite-only workspace</span></div></div>
        <nav class="community-sections" aria-label="Workspace sections">
          <div class="community-channel-heading"><p>Channels</p>
            ${channels.owner ? `<button type="button" id="create-channel" aria-label="Create channel" title="Create channel">${icon('add')}</button>` : ''}</div>
          <a data-community-route href="${workspaceUrl('chat')}" ${view === 'chat' && !params.has('channel') ? 'aria-current="page"' : ''}>${icon('chat')} General chat</a>
          ${(channels.channels || []).map(channel => `<a data-community-route href="${workspaceChat(team.id, channel.id)}"
            ${view === 'chat' && channel.id === params.get('channel') ? 'aria-current="page"' : ''}>
            ${icon({private:'lock',announcement:'announcement',resource:'projects'}[channel.kind] || 'chat')}
            <span>${safe(channel.name)}</span>${channel.unread && channel.id !== params.get('channel') ? `<small>${safe(channel.unread)}</small>` : ''}</a>`).join('')}
          <p>Workspace</p>
          ${['overview','tasks','members','files','meetings'].map(section => `<a data-community-route href="${workspaceUrl(section)}" ${view === section ? 'aria-current="page"' : ''}>
            ${icon(section)} ${workspaceViews[section]}</a>`).join('')}
        </nav>` : `<div class="community-banner"><span class="community-emblem">${icon('messages')}</span><strong>Direct messages</strong></div>${conversations}`}
      </aside>
      <section class="community-main" aria-labelledby="community-title">
        <header class="community-toolbar">
          <button type="button" id="community-menu" aria-label="Toggle sidebar" aria-controls="community-sidebar" aria-expanded="${Boolean(mobileMenuOpen)}">${icon('menu')}</button>
          <h1 id="community-title" tabindex="-1">${icon(view === 'direct' ? 'messages' : view)} ${safe(label)}</h1>
          ${channels.owner && channels.selected?.kind === 'private' ? '<button type="button" id="channel-access">Channel access</button>' : ''}
          ${team?.meeting_url ? `<a class="button" href="${safe(team.meeting_url)}" target="_blank" rel="noopener noreferrer">${icon('meeting')} Join meeting</a>` : ''}
        </header>
        ${content}
      </section>
    </div>`)
    const shell = app.querySelector('.community-shell')
    const menu = app.querySelector('#community-menu')
    menu.addEventListener('click', () => menu.setAttribute('aria-expanded', shell.classList.toggle('sections-open')))
    shell.querySelector('#create-channel')?.addEventListener('click', () => dialog('Create channel',
      text('name', 'Channel name', 40, true) + `<label>Channel type<select name="kind">
      <option value="text">Text</option><option value="resource">Resources</option>
      <option value="announcement">Announcements</option><option value="private">Private</option></select></label>`,
    'Create channel', async fields => {
      const result = await api('teams/' + part(team.id) + '/channels', 'POST', fields)
      location.assign(workspaceChat(team.id, result.id))
    }))
    shell.querySelector('#channel-access')?.addEventListener('click', async () => {
      try {
        const path = 'teams/' + part(team.id) + '/channels/' + part(channels.selected.id)
        const { members } = await api(path)
        const granted = new Set(members.map(member => member.student))
        const choices = channels.members.filter(member => member.id !== team.owner)
        if (!choices.length) { notify('Invite someone to the workspace first.'); return }
        dialog('Private channel access', `<label>Workspace member<select name="student">${choices.map(member =>
          `<option value="${safe(member.id)}">${safe(member.name)} · ${granted.has(member.id) ? 'Has access' : 'No access'}</option>`).join('')}</select></label>
          <label>Action<select name="access"><option value="grant">Grant access</option><option value="remove">Remove access</option></select></label>`,
        'Update access', async fields => {
          await api(path, 'PUT', { student: fields.student, enabled: fields.access === 'grant' })
          modal.close()
          notify('Channel access updated.')
        })
      } catch (problem) { notify(problem.message) }
    })
    installCommunityNavigation()
  }

  function installCommunityNavigation() {
    if (navigationInstalled) return
    navigationInstalled = true
    let navigationVersion = 0
    async function navigate(destination, push) {
      const next = new URL(destination, location.href)
      const nextPage = next.searchParams.get('page')
      if (!['messages', 'team'].includes(nextPage)) {
        location.reload()
        return
      }
      if (push && next.href === location.href && !app.querySelector('.community-route-loading')) return
      const version = ++navigationVersion
      const current = app.querySelector('.community-main')
      if (current && !current.querySelector('.community-route-loading')) {
        current.classList.add('community-route-pending')
        current.setAttribute('aria-busy', 'true')
        current.insertAdjacentHTML('beforeend', '<div class="community-route-loading" role="status"><span class="loading-spinner" aria-hidden="true"></span>Loading conversation…</div>')
      }
      const previous = activeView
      try {
        if (push && next.href !== location.href) window.history.pushState(null, '', next)
        await collaboration({ ...context, page: nextPage, params: next.searchParams })
        if (activeView !== previous && location.href === next.href) app.querySelector('#community-title')?.focus({ preventScroll: true })
      } catch (error) {
        if (error.name !== 'AbortError') notify(error.message)
      } finally {
        if (version === navigationVersion) {
          current?.classList.remove('community-route-pending')
          current?.removeAttribute('aria-busy')
          current?.querySelector('.community-route-loading')?.remove()
        }
      }
    }
    app.addEventListener('click', event => {
      const target = event.target.closest('a[data-community-route]')
      if (!target || event.button > 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      event.preventDefault()
      navigate(target.href, true)
    })
    addEventListener('popstate', () => navigate(location.href, false))
  }

  if (page === 'notifications') {
    const descriptions = {
      team_invite: 'You were invited to join',
      team_join: 'New join request for',
      team_accepted: 'Membership approved for',
      team_declined: 'Request declined for',
      team_removed: 'Membership ended for',
      connection_request: 'Connection request from',
      connection_accepted: 'Connection accepted by',
    }
    // Opening Updates counts as reading them: the badge clears at once, and this visit still marks what is new.
    let quietUntil = 0
    const clearBadges = () => { for (const badge of document.querySelectorAll('#notifications-count, [data-count="notifications"]')) { badge.hidden = true; badge.textContent = '' } }
    async function refreshUpdates() {
      const [{ notifications, unread }, { connections }, { invitations }] = await Promise.all([api('notifications'), api('connections'), api('invitations')])
      if (unread && notifications.length) {
        quietUntil = Date.now() + 4000
        api('notifications', 'PUT', { through: notifications[0].id }).then(clearBadges).catch(() => {})
      } else clearBadges()
      const pendingFrom = new Set(connections.filter(item => item.status === 'pending' && item.sender !== me).map(item => item.id))
      const invitedTo = new Set(invitations.map(item => item.id))
      const quickActions = item => item.kind === 'connection_request' && pendingFrom.has(item.subject)
        ? `<button class="primary" data-quick="connection" data-target="${safe(item.subject)}" data-answer="accepted">Accept</button><button data-quick="connection" data-target="${safe(item.subject)}" data-answer="declined">Decline</button>`
        : item.kind === 'team_invite' && invitedTo.has(item.subject)
        ? `<button class="primary" data-quick="team" data-target="${safe(item.subject)}" data-answer="accepted">Join</button><button data-quick="team" data-target="${safe(item.subject)}" data-answer="declined">Decline</button>`
        : ''
      show(`${title('Updates', 'Team and connection activity.')}<div id="push-card"></div><section class="panel stack">
        <div class="actions"><button id="notification-settings" type="button">Delivery preferences</button></div>
        ${notifications.map(item => `<article class="heading">
          <div><h2>${safe(descriptions[item.kind])} ${safe(item.label || 'a workspace')}</h2>
          <p class="muted">${safe(ago(item.created))}${item.seen ? '' : ' · <b class="unread-dot">New</b>'}</p></div>
          <div class="actions update-actions">${quickActions(item)}${link(item.kind.startsWith('team_') ? teamURL(item.subject) : item.kind.startsWith('connection') ? url('profile', item.subject) : url('network'), 'Open')}</div></article>`).join('') ||
          empty('You’re all caught up.')}</section>`)
      pushControls?.render(app.querySelector('#push-card'))
      for (const control of app.querySelectorAll('[data-quick]')) control.addEventListener('click', async () => {
        for (const sibling of control.parentElement.querySelectorAll('[data-quick]')) sibling.disabled = true
        try {
          if (control.dataset.quick === 'connection') await api('connections/' + part(control.dataset.target), 'POST', { decision: control.dataset.answer })
          else await api('teams/' + part(control.dataset.target) + '/requests', 'POST', { decision: control.dataset.answer })
          notify(control.dataset.answer === 'accepted' ? (control.dataset.quick === 'team' ? 'You joined the team.' : 'Connection accepted.') : 'Declined.')
          await refreshUpdates()
        } catch (error) {
          notify(error.message)
          for (const sibling of control.parentElement.querySelectorAll('[data-quick]')) sibling.disabled = false
        }
      })
      app.querySelector('#notification-settings').addEventListener('click', async () => {
        try {
          const { preferences } = await api('notifications/preferences')
          const modes = [['instant', 'Instant'], ['daily', 'Daily summary'], ['off', 'Inbox only']]
          const hour = (name, label, initial) => `<label>${label}<input type="number" min="0" max="23" name="${name}" value="${safe(initial)}"></label>`
          dialog('Delivery preferences', `<p class="muted">Updates stay in your inbox. Use UTC hours from 0 to 23, or leave both quiet hours blank.</p>
            <label>Delivery<select name="mode">${modes.map(([value,label]) => `<option value="${value}" ${preferences.mode === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
            <div class="form-grid">${hour('quietStart', 'Quiet hours start', preferences.quiet_start)}${hour('quietEnd', 'Quiet hours end', preferences.quiet_end)}</div>`,
          'Save preferences', async fields => {
            const toHour = value => value === '' ? null : Number(value)
            await api('notifications/preferences', 'PUT', { mode: fields.mode, quietStart: toHour(fields.quietStart), quietEnd: toHour(fields.quietEnd) })
            modal.close()
            notify('Delivery preferences saved.')
          })
        } catch (error) { notify(error.message) }
      })
    }
    await refreshUpdates()
    const socket = await realtime
    socket?.on('workspace-update', type => {
      if ((type === 'notifications' || type === 'notification-digest') && Date.now() > quietUntil) refreshUpdates().catch(error => notify(error.message))
    })
    return
  }

  function dialog(heading, fields, label, callback) {
    openDialog(heading, `<form class="stack">${fields}${button(label)}${error}</form>`)
    submit(modal.querySelector('form'), form => callback(data(form)))
  }
  function requestButton(label, decision, student = '') {
    return `<button type="button" data-decision="${decision}" data-student="${safe(student)}">${label}</button>`
  }
  function teamList(teams) {
    return teams.length ? teams.map(team => `<article class="panel">
      <div class="heading"><div><h2>${safe(team.title)}</h2><p class="muted">${safe(team.event_title || 'Project team')} · ${team.member_count}/${team.capacity} members</p></div>
      ${link(teamURL(team.id), 'View team')}</div>
      <p class="preserve">${safe(team.description)}</p>${team.roles ? `<p class="muted">Recruiting for ${safe(team.roles)}</p>` : ''}</article>`).join('') : empty('There are no teams here yet.')
  }
  // starter: a ready-made project idea that fills in the form for a new team.
  function listing(team, starter) {
    const workspace = team?.private_workspace || page === 'workspaces'
    const visibility = team ? '' : `<div><p class="scheduler-label" id="team-visibility">Who can join?</p>
      <div class="visibility-options" role="radiogroup" aria-labelledby="team-visibility">
        <label class="visibility-option"><input type="radio" name="visibility" value="public" ${workspace ? '' : 'checked'}>
          <span><b>🌐 Public</b><small>Anyone can find it and request to join. You approve requests.</small></span></label>
        <label class="visibility-option"><input type="radio" name="visibility" value="private" ${workspace ? 'checked' : ''}>
          <span><b>🔒 Private</b><small>Hidden from others. People join only when you invite them. Gets channels, files and meetings.</small></span></label>
      </div></div>`
    dialog(team ? 'Edit workspace' : starter ? 'Start this project' : 'Create a team or workspace',
      (team ? '' : visibility + text('title', 'Name', 120, true, starter?.title) +
        `<label>Maximum team size<input name="capacity" type="number" min="2" max="25" value="${starter?.capacity || 4}" required></label>`) +
      area('description', 'Project or problem statement', 1800, true, (team || starter)?.description) +
      text('roles', 'Roles you are recruiting for', 350, false, (team || starter)?.roles) +
      text('repository', 'Repository HTTPS link', 500, false, team?.repository) +
      (team ? (team.private_workspace ? text('meetingUrl', 'External meeting URL (optional)', 500, false, team?.meeting_url) : '')
        : `<div data-private-only ${workspace ? '' : 'hidden'}>${text('meetingUrl', 'External meeting URL (optional)', 500, false, '')}</div>`),
      team ? 'Save' : 'Create',
      async fields => {
        const isPrivate = team ? team.private_workspace : fields.visibility === 'private'
        const { visibility: _, ...rest } = fields
        const result = await api(team ? 'teams/' + part(team.id) : 'teams', team ? 'PUT' : 'POST', {
          ...rest, hackathon: page === 'hackathons' ? id : undefined, privateWorkspace: isPrivate, starter: starter?.id,
        })
        if (team) reload()
        else location.assign(teamURL(result.id))
      })
    for (const option of modal.querySelectorAll('[name="visibility"]')) option.addEventListener('change', () => {
      modal.querySelector('[data-private-only]').hidden = modal.querySelector('[name="visibility"]:checked').value !== 'private'
    })
  }
  if (page === 'matching') {
    const { ai } = await api('matching')
    const quick = ['React', 'Python', 'Machine learning', 'UI/UX design', 'Node.js', 'Flutter', 'Data analysis', 'IoT']
    show(`${title('Find collaborators', 'Describe what you are building and get students ranked by how well their skills fill your gaps.')}
      <div class="match-layout"><form class="panel stack match-form" id="match-form">
        <div><p class="scheduler-label" id="match-mode">Looking for</p><div class="segmented" role="radiogroup" aria-labelledby="match-mode">
          <label><input type="radio" name="mode" value="people" checked><span>Collaborators</span></label>
          <label><input type="radio" name="mode" value="team"><span>Hackathon teammates</span></label></div></div>
        <label>Skills you need or project brief<textarea name="prompt" maxlength="1800" required rows="4"
          placeholder="e.g. Building an AI study planner for SIH. Need a React developer and someone who knows ML."></textarea></label>
        <div class="chips quick-skills" aria-label="Add a skill">${quick.map(skill => `<button type="button" data-skill="${safe(skill)}">+ ${safe(skill)}</button>`).join('')}</div>
        <div class="match-row">${text('covered', 'Skills your team already has', 400)}
          <label>Members now<input name="members" type="number" min="1" max="25" value="1" required></label>
          <label>Team size<input name="capacity" type="number" min="2" max="25" value="4" required></label></div>
        ${ai ? '<label class="check"><span><input type="checkbox" name="useAI"> Use Gemini to read the brief and extract requirements</span></label>' : ''}
        <div><button class="primary">Find students</button></div>${error}</form>
        <aside class="panel match-tips"><h2>How matching works</h2><ol>
          <li>We pull skills out of your brief${ai ? ' (optionally with Gemini)' : ''}.</li>
          <li>Skills your team already has are skipped.</li>
          <li>Students who opted into recommendations are ranked by the gaps they fill.</li></ol>
          <p class="muted">${ai ? 'AI extraction is available.' : 'Tip: connect a Gemini key in AI settings for smarter extraction from long briefs.'}</p></aside></div>
      <section class="stack" id="matching-results" aria-live="polite"></section>`)
    const results = app.querySelector('#matching-results')
    const matchForm = app.querySelector('#match-form')
    matchForm.querySelector('.quick-skills').addEventListener('click', event => {
      const chip = event.target.closest('[data-skill]')
      if (!chip) return
      const brief = matchForm.elements.prompt
      if (!brief.value.toLowerCase().includes(chip.dataset.skill.toLowerCase())) brief.value = (brief.value.trim() ? brief.value.trim() + ', ' : '') + chip.dataset.skill
      chip.setAttribute('aria-pressed', 'true')
      brief.focus()
    })
    const initialsOf = name => String(name || '?').trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase()
    submit(matchForm, async form => {
      const result = await api('matching', 'POST', { ...data(form), useAI: form.has('useAI') })
      results.innerHTML = `<div class="match-summary"><span class="muted">${result.ai ? 'Gemini extracted' : 'Searching for'}</span>
        ${result.requirements.length ? result.requirements.map(skill => `<span class="badge">${safe(skill)}</span>`).join('') : '<span class="muted">no specific skills</span>'}
        <span class="muted">· ${result.people.length} ${result.people.length === 1 ? 'student' : 'students'} found</span></div>
        ${result.people.length ? `<div class="match-grid">${result.people.map(person => `<article class="panel match-card">
          <div class="network-person"><span class="avatar network-avatar" aria-hidden="true">${safe(initialsOf(person.name))}</span>
            <span><strong>${safe(person.name)}</strong><small>${safe(person.college || '')}</small></span></div>
          <div class="chips">${person.matched.length ? person.matched.map(skill => `<span class="badge">✓ ${safe(skill)}</span>`).join('') : '<span class="muted">Similar project or skills background</span>'}</div>
          ${person.skills ? `<p class="muted match-skills">${safe(person.skills)}</p>` : ''}
          <div class="actions">${link(url('profile', person.id), 'View profile')}
            <button data-feedback="yes" data-person="${safe(person.id)}" aria-label="Helpful match">👍</button>
            <button data-feedback="no" data-person="${safe(person.id)}" aria-label="Not a good match">👎</button></div></article>`).join('')}</div>`
          : `<section class="empty-state"><h2>No matches yet</h2><p class="muted">Try fewer or broader skills, or browse everyone in Discover.</p>${link(url('people'), 'Open Discover')}</section>`}`
      results.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
    results.addEventListener('click', async event => {
      const control = event.target.closest('[data-feedback]')
      if (!control) return
      try {
        await api('matching/' + part(control.dataset.person) + '/feedback', 'POST', { helpful: control.dataset.feedback === 'yes' })
        notify('Feedback saved.')
      } catch (error) { notify(error.message) }
    })
    return
  }
  if (page === 'workspaces' || page === 'projects') {
    const workspace = page === 'workspaces'
    const label = workspace ? 'Workspaces' : 'Projects'
    const [{ teams, starters = [] }, { invitations }] = await Promise.all([api(workspace ? 'teams?workspace=1' : 'teams'), api('invitations')])
    const visibleTeams = teams.filter(team => workspace || !team.hackathon)
    const pending = invitations.filter(item => Boolean(item.private_workspace) === workspace)
    show(`<div class="build-directory"><header class="section-intro heading"><div><h1>${label}</h1>
      <p class="muted">${workspace ? 'Private spaces for study groups, clubs, and projects.' : 'Find project teams and recruit student collaborators.'}</p></div>
      <button class="primary" id="new-team">${icon('add')} ${workspace ? 'Create workspace' : 'Create a team'}</button></header>
      ${pending.length ? `<section class="build-invitations stack"><h2>Invitations</h2>${pending.map(item => `<article class="panel heading">
        <strong>${safe(item.title)}</strong>${link(teamURL(item.id), 'Review invitation')}</article>`).join('')}</section>` : ''}
      ${visibleTeams.length ? `<section class="workspace-directory" aria-label="${label}">${visibleTeams.map(team => `<article class="panel build-tile">
        <div class="build-tile-header"><span class="build-tile-icon" aria-hidden="true">${workspace ? safe(initials(team.title)) : icon('projects')}</span>
          <div><h2>${safe(team.title)}</h2><p class="muted">${team.member_count} of ${team.capacity} members</p></div></div>
        <p class="preserve build-tile-description">${safe(team.description)}</p>
        ${!workspace && team.roles ? `<p class="muted build-tile-roles">Recruiting for ${safe(team.roles)}</p>` : ''}
        <div class="build-tile-footer">${workspace ? '<span class="badge">Invite only</span>' : ''}
          <a href="${workspace ? workspaceChat(team.id) : teamURL(team.id)}" aria-label="${workspace ? 'Open workspace' : 'View team'}: ${safe(team.title)}">
            ${workspace ? 'Open workspace' : 'View team'} ${icon('forward')}</a></div></article>`).join('')}</section>` :
        `<section class="panel build-empty"><span class="build-tile-icon">${icon(workspace ? 'grid' : 'projects')}</span>
          <h2>${workspace ? 'No workspaces yet' : 'No project teams yet'}</h2><p class="muted">
          ${workspace ? 'Create a workspace to invite members, chat, and organize tasks.' : 'Create a team to share your project and give students a way to join.'}</p></section>`}
      ${starters.length ? `<section class="starter-projects" aria-labelledby="starter-heading"><h2 id="starter-heading">Project ideas to start with</h2>
        <p class="muted">No idea yet? Pick one, start a team, and other students can ask to join. The first tasks are added for you.</p>
        <div class="workspace-directory">${starters.map(item => {
          const open = visibleTeams.filter(team => team.starter === item.id && team.member_count < team.capacity)
          return `<article class="panel build-tile starter-tile"><div><span class="badge">${safe(item.level)}</span><h3>${safe(item.title)}</h3></div>
            <div class="stack"><p>${safe(item.description)}</p>
              <div class="chips">${item.skills.map(skill => `<span class="badge">${safe(skill)}</span>`).join('')}</div>
              ${open.length ? `<p class="muted">Teams looking for members: ${open.slice(0, 3).map(team => `<a href="${teamURL(team.id)}">${safe(team.title)} (${team.member_count}/${team.capacity})</a>`).join(', ')}</p>` : ''}</div>
            <div class="build-tile-footer"><span class="muted">Team of ${item.capacity}</span><button type="button" data-starter="${safe(item.id)}" aria-label="Start a team: ${safe(item.title)}">Start a team</button></div></article>`
        }).join('')}</div></section>` : ''}
    </div>`)
    app.querySelector('#new-team').addEventListener('click', () => listing())
    for (const control of app.querySelectorAll('[data-starter]')) {
      control.addEventListener('click', () => listing(null, starters.find(item => item.id === control.dataset.starter)))
    }
    return
  }
  if (page === 'hackathons') {
    const [events, { teams }, { invitations }] = await Promise.all([
      api('hackathons'),
      api('teams' + (id ? '?event=' + part(id) : '')),
      api('invitations'),
    ])
    const event = events.hackathons.find(event => event.id === id)
    if (id && !event) throw new Error('Hackathon unavailable.')
    show(`${title(event ? event.title : 'Hackathon hub',
      event ? event.description : 'Find an event and form a team. Hackathons are added by the Campus Commons admin.')}
      <div class="stack">
      ${invitations.filter(invite => !invite.private_workspace).map(invite => `<div class="panel heading"><div><h2>Team invitation</h2><p>${safe(invite.title)} · ${safe(invite.role)}</p></div>
        ${link(teamURL(invite.id), 'Review invitation')}</div>`).join('')}
      <div class="actions">${event ? '<button class="primary" id="new-team">Create a team</button>' : operator ? '<button class="primary" id="new-event">Add a hackathon</button>' : ''}
      ${event?.url ? `<a class="button" href="${safe(event.url)}" target="_blank" rel="noopener noreferrer">Event website</a>` : ''}
      ${event ? link(url('hackathons'), 'All hackathons') : ''}</div>
      ${event ? teamList(teams) :
        events.hackathons.length ? events.hackathons.map(event => `<article class="panel">
          <div class="heading"><div><h2>${safe(event.title)}</h2><p class="event-meta">${eventDate(event.event_date)}</p></div>
            ${link(url('hackathons', event.id), 'View hackathon')}</div><p class="preserve">${safe(event.description)}</p></article>`).join('') :
          empty('There are no hackathons here yet.')}</div>`)
    app.querySelector('#new-team')?.addEventListener('click', () => listing())
    app.querySelector('#new-event')?.addEventListener('click', () => dialog('Add a hackathon',
      text('title', 'Event name', 120, true) + area('description', 'About the event', 1600, true) +
      '<label>Event date<input type="date" name="date" required></label>' + text('url', 'Event HTTPS link', 500),
      'Publish event', async fields => location.assign(url('hackathons', (await api('hackathons', 'POST', fields)).id))))
    return
  }

  if (page === 'team') {
    const [{ team, ownRequest, memberCount, members, tasks, requests, owner }, { ai }] =
      await Promise.all([api('teams/' + part(id)), api('matching')])
    const base = 'teams/' + part(id)
    if (team.private_workspace) {
      document.querySelector('.app-rail [aria-current]')?.removeAttribute('aria-current')
      document.querySelector('.app-rail a[href="/?page=workspaces"]')?.setAttribute('aria-current', 'page')
      document.querySelector('.workspace-location strong').textContent = 'Workspaces'
    }
    const invite = ownRequest?.status === 'pending' && ownRequest.direction === 'invite'
    const pending = ownRequest?.status === 'pending' && ownRequest.direction === 'join'
    const details = `<div class="stack community-details"><section class="panel" data-workspace-section="overview"><h2>${team.private_workspace ? 'About this workspace' : 'Project details'}</h2><p class="preserve">${safe(team.description)}</p>
      ${team.roles ? `<p class="muted">Recruiting for ${safe(team.roles)}</p>` : ''}
      <div class="actions">${team.repository ? `<a href="${safe(team.repository)}" target="_blank" rel="noopener noreferrer">Project repository</a>` : ''}
      ${members && team.meeting_url ? `<a class="button" href="${safe(team.meeting_url)}" target="_blank" rel="noopener noreferrer">Open external meeting ↗</a>` : ''}
      ${members ? link(url('messages', id) + '&kind=team', team.private_workspace ? 'Workspace chat' : 'Team chat') : invite ? requestButton('Accept invitation', 'accepted') + requestButton('Decline invitation', 'declined') :
        pending ? '<span class="badge">Join request sent</span>' : memberCount < team.capacity ? '<button class="primary" id="join-team">Request to join</button>' : '<span class="badge">Team full</span>'}
      ${owner ? '<button id="edit-team">Edit workspace</button><button id="invite-team">Invite a student</button>' : ''}
      ${owner && members.length > 1 ? '<button id="handover-team">Hand over leadership</button>' : ''}
      ${owner && members.length === 1 ? '<button id="delete-team" class="danger">Delete team</button>' : ''}
      ${members && !owner ? '<button id="leave-team">Leave team</button>' : ''}</div></section>
      ${members ? `<section class="panel" data-workspace-section="members"><h2>Members <small>${memberCount}/${team.capacity}</small></h2>
        ${members.map(member => `<p><a href="${url('profile', member.id)}">${safe(member.name)}</a> · ${safe(member.role)}
          ${owner ? `<button data-role-for="${safe(member.id)}" data-role="${safe(member.role)}">Edit role</button>
          ${member.id === team.owner ? '' : `<button data-remove="${safe(member.id)}" data-name="${safe(member.name)}">Remove</button>`}` : ''}</p>`).join('')}</section>
        ${requests.length ? `<section class="panel" data-workspace-section="members"><h2>Pending requests</h2>${requests.map(request => `<p>${safe(request.name)} · ${safe(request.role)}
          ${request.direction === 'join' ? requestButton('Accept', 'accepted', request.student) + requestButton('Decline', 'declined', request.student) : ' · Invitation sent'}</p>`).join('')}</section>` : ''}
        <section class="panel" data-workspace-section="tasks"><h2>Tasks</h2>${tasks.length ? tasks.map(task => `<div class="actions"><label><span><input type="checkbox" data-task="${safe(task.id)}" ${task.done ? 'checked' : ''}> ${safe(task.title)}</span></label>
          <button type="button" data-edit-task="${safe(task.id)}" data-title="${safe(task.title)}">Edit</button></div>`).join('') : empty('No tasks yet.')}
        ${ai ? '<button type="button" id="draft-plan">Draft plan with Gemini</button>' : ''}
        <form class="stack" id="task-form">${text('title', 'New task', 180, true)}${button('Add task')}${error}</form></section>` : ''}</div>`
    if (team.private_workspace && members) {
      const [{ teams }, channels] = await Promise.all([api('messages'), api(base + '/channels')])
      const requested = params.get('view')
      const section = ['tasks', 'members', 'files', 'meetings'].includes(requested) ? requested : 'overview'
      if (section === 'meetings') {
        const meetingPath = base + '/meetings'
        const { meetings } = await api(meetingPath)
        const clock = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
        workspaceShell(team, teams.filter(space => space.private_workspace), section,
          `<div class="community-details stack">${owner ? '<div><button class="primary" id="schedule-meeting">Schedule meeting</button></div>' : ''}
          ${meetings.map(meeting => `<section class="panel stack meeting-card"><div class="meeting-head">
            <span class="date-tile"><small>${safe(new Date(meeting.starts).toLocaleDateString(undefined, { month: 'short' }))}</small><b>${new Date(meeting.starts).getDate()}</b></span>
            <div><h2>${safe(meeting.title)}</h2><p class="muted">${safe(clock.format(new Date(meeting.starts)))} – ${safe(new Date(meeting.ends).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }))}</p></div></div>
            ${meeting.agenda ? `<p class="preserve">${safe(meeting.agenda)}</p>` : ''}
            <div class="actions">
            ${meeting.url ? `<a class="button" href="${safe(meeting.url)}" target="_blank" rel="noopener noreferrer">Open meeting link</a>` : ''}
            ${[['going','Going'],['maybe','Maybe'],['declined','Decline']].map(([status,label]) =>
              `<button data-meeting="${safe(meeting.id)}" data-rsvp="${status}" aria-pressed="${meeting.rsvp === status}">${label}</button>`).join('')}
            ${owner ? `<button data-cancel-meeting="${safe(meeting.id)}">Cancel meeting</button>` : ''}</div></section>`).join('') ||
            '<section class="panel"><h2>No upcoming meetings</h2><p class="muted">Scheduled meetings appear here in your local time.</p></section>'}</div>`,
          '', '', { ...channels, members })
        app.querySelector('#schedule-meeting')?.addEventListener('click', () => {
          dialog('Schedule meeting', text('title', 'Meeting title', 120, true) +
            `<div class="scheduler"><div class="scheduler-calendar" id="sched-calendar"></div>
              <div class="scheduler-side"><p class="scheduler-label">Start time</p><div class="scheduler-slots" id="sched-slots"></div>
              <p class="scheduler-label">Duration</p><div class="scheduler-durations" id="sched-durations">
              ${[[30,'30 min'],[60,'1 hour'],[90,'1.5 hours'],[120,'2 hours']].map(([minutes,label]) => `<button type="button" data-duration="${minutes}" aria-pressed="${minutes === 60}">${label}</button>`).join('')}</div></div></div>
            <p class="scheduler-summary" id="sched-summary" role="status">Pick a day and a start time.</p>
            <input type="hidden" name="starts" required><input type="hidden" name="ends" required>` +
            area('agenda', 'Agenda (optional)', 2000) + text('url', 'Meeting link (optional, e.g. Google Meet)', 500), 'Schedule meeting', async fields => {
              if (!fields.starts) throw new Error('Pick a day and a start time.')
              await api(meetingPath, 'POST', { ...fields })
              reload()
            })
          const form = modal.querySelector('form')
          const today = new Date(); today.setHours(0, 0, 0, 0)
          let month = new Date(today.getFullYear(), today.getMonth(), 1)
          let day = null, time = null, duration = 60
          const calendar = form.querySelector('#sched-calendar'), slots = form.querySelector('#sched-slots')
          const dayFormat = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
          const timeFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })
          const startOf = () => day && time !== null ? new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(time / 60), time % 60) : null
          function update() {
            const start = startOf()
            const end = start && new Date(start.getTime() + duration * 60000)
            form.elements.starts.value = start ? start.toISOString() : ''
            form.elements.ends.value = end ? end.toISOString() : ''
            form.querySelector('#sched-summary').textContent = start
              ? `${dayFormat.format(start)} · ${timeFormat.format(start)} – ${timeFormat.format(end)} (your local time)` : 'Pick a day and a start time.'
          }
          function drawCalendar() {
            const first = (month.getDay() + 6) % 7
            const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
            const cells = Array.from({ length: first }, () => '<span></span>').concat(Array.from({ length: days }, (_, index) => {
              const date = new Date(month.getFullYear(), month.getMonth(), index + 1)
              const past = date < today
              return `<button type="button" data-day="${index + 1}" ${past ? 'disabled' : ''} aria-pressed="${Boolean(day && date.getTime() === day.getTime())}"
                class="${date.getTime() === today.getTime() ? 'is-today' : ''}">${index + 1}</button>`
            }))
            calendar.innerHTML = `<div class="scheduler-month"><button type="button" data-month="-1" aria-label="Previous month" ${month <= new Date(today.getFullYear(), today.getMonth(), 1) ? 'disabled' : ''}>‹</button>
              <strong>${safe(month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }))}</strong><button type="button" data-month="1" aria-label="Next month">›</button></div>
              <div class="scheduler-grid">${['Mo','Tu','We','Th','Fr','Sa','Su'].map(name => `<abbr>${name}</abbr>`).join('')}${cells.join('')}</div>`
          }
          function drawSlots() {
            const now = new Date()
            slots.innerHTML = Array.from({ length: 33 }, (_, index) => 7 * 60 + index * 30).map(minutes => {
              const sample = new Date(2000, 0, 1, Math.floor(minutes / 60), minutes % 60)
              const gone = day && day.getTime() === today.getTime() && minutes <= now.getHours() * 60 + now.getMinutes()
              return `<button type="button" data-time="${minutes}" ${gone ? 'disabled' : ''} aria-pressed="${time === minutes}">${safe(timeFormat.format(sample))}</button>`
            }).join('')
          }
          form.addEventListener('click', event => {
            const target = event.target.closest('button[type="button"]')
            if (!target || target.disabled) return
            if (target.dataset.month) { month = new Date(month.getFullYear(), month.getMonth() + Number(target.dataset.month), 1); drawCalendar() }
            else if (target.dataset.day) {
              day = new Date(month.getFullYear(), month.getMonth(), Number(target.dataset.day)); drawCalendar(); drawSlots()
              if (time !== null && slots.querySelector(`[data-time="${time}"]`)?.disabled) time = null
            }
            else if (target.dataset.time) { time = Number(target.dataset.time); drawSlots() }
            else if (target.dataset.duration) {
              duration = Number(target.dataset.duration)
              for (const option of form.querySelectorAll('[data-duration]')) option.setAttribute('aria-pressed', option === target)
            }
            update()
          })
          drawCalendar(); drawSlots()
        })
        for (const control of app.querySelectorAll('[data-rsvp]')) {
          control.addEventListener('click', async () => {
            try {
              await api(meetingPath + '/' + part(control.dataset.meeting), 'PUT', { status: control.dataset.rsvp })
              for (const option of control.closest('.actions').querySelectorAll('[data-rsvp]')) option.setAttribute('aria-pressed', option === control)
              notify('RSVP saved.')
            } catch (problem) { notify(problem.message) }
          })
        }
        for (const control of app.querySelectorAll('[data-cancel-meeting]')) {
          control.addEventListener('click', () => dialog('Cancel meeting', '<p>Remove this meeting from the upcoming schedule?</p>',
            'Cancel meeting', async () => { await api(meetingPath + '/' + part(control.dataset.cancelMeeting), 'DELETE', {}); reload() }))
        }
        return
      }
      if (section === 'files') {
        const path = 'workspace-files/' + part(id)
        const { files, uploadAvailable } = await api(path)
        workspaceShell(team, teams.filter(space => space.private_workspace), section, `<div class="community-details stack">
          <section class="panel stack"><h2>Shared files</h2>
          ${uploadAvailable ? `<form class="stack" id="workspace-file-form"><label>PDF, ZIP, or image up to 5 MB
          <input type="file" name="file" accept=".pdf,.zip,.jpg,.jpeg,.png,.gif,.webp" required></label>
          ${button('Upload file')}${error}</form>` : empty('Uploads are available when private workspace storage is configured.')}
          ${files.map(file => `<div class="heading"><div><strong>${safe(file.filename)}</strong>
            <p class="muted">${safe(file.uploader)} · ${Math.ceil(file.size / 1024)} KB</p></div>
            <a class="button" href="/api/${path}/${part(file.id)}" download>Download</a></div>`).join('') || empty('No files have been shared yet.')}
          </section></div>`, '', '', { ...channels, members })
        const form = app.querySelector('#workspace-file-form')
        if (form) submit(form, async fields => {
          const file = fields.get('file')
          if (file.size > 5 * 1024 * 1024) throw new Error('Workspace files must be 5 MB or smaller.')
          const response = await fetch('/api/' + path + '?name=' + part(file.name), { method: 'POST', body: file })
          const result = await response.json()
          if (!response.ok) throw new Error(result.error)
          reload()
        })
        return
      }
      workspaceShell(team, teams.filter(space => space.private_workspace), section, details, '', '', { ...channels, members })
    } else show(title(team.title, `${team.event_title || (team.private_workspace ? 'Private workspace' : 'Project team')} · ${memberCount}/${team.capacity} members`) + details)
    app.querySelector('#join-team')?.addEventListener('click', () => dialog('Request to join', text('role', 'Role you can fill', 80), 'Send request',
      async fields => { await api(base + '/requests', 'POST', { ...fields, decision: 'join' }); reload() }))
    app.querySelector('#edit-team')?.addEventListener('click', () => listing(team))
    app.querySelector('#invite-team')?.addEventListener('click', async () => {
      const memberIds = new Set(members.map(member => member.id))
      const pendingIds = new Set(requests.filter(request => request.direction === 'invite').map(request => request.student))
      openDialog(team.private_workspace ? 'Invite to this private workspace' : 'Invite to this team', `<div class="stack invite-picker">
        <input type="search" id="invite-search" placeholder="Search by name, college or skill" maxlength="120" aria-label="Search students">
        <label>Proposed role<input id="invite-role" maxlength="80" placeholder="Member"></label>
        <p class="pilot-label" id="invite-heading">Your connections</p>
        <div id="invite-results" class="invite-results" role="list"><p class="muted">Loading…</p></div></div>`)
      const results = modal.querySelector('#invite-results'), heading = modal.querySelector('#invite-heading')
      const initialsOf = name => String(name || '?').trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase()
      const render = people => {
        results.innerHTML = people.map(person => {
          const state = memberIds.has(person.id) ? 'Member' : pendingIds.has(person.id) ? 'Invited' : ''
          return `<div class="invite-row" role="listitem"><span class="avatar network-avatar" aria-hidden="true">${safe(initialsOf(person.name))}</span>
            <span class="invite-who"><strong>${safe(person.name)}</strong><small>${safe(person.college || '')}</small></span>
            ${state ? `<span class="badge badge-muted">${state}</span>` : `<button type="button" class="primary" data-invite="${safe(person.id)}">Invite</button>`}</div>`
        }).join('') || '<p class="muted">No students found. Try another name.</p>'
      }
      const connections = (await api('connections').catch(() => ({ connections: [] }))).connections.filter(item => item.status === 'accepted')
      render(connections)
      if (!connections.length) heading.textContent = 'Search for a student to invite'
      let timer
      modal.querySelector('#invite-search').addEventListener('input', event => {
        clearTimeout(timer)
        const query = event.target.value.trim()
        timer = setTimeout(async () => {
          if (!query) { heading.textContent = 'Your connections'; render(connections); return }
          heading.textContent = 'Search results'
          try { render((await api('people?q=' + part(query))).people) } catch (error) { results.innerHTML = `<p class="muted">${safe(error.message)}</p>` }
        }, 300)
      })
      let sent = 0
      results.addEventListener('click', async event => {
        const button = event.target.closest('[data-invite]')
        if (!button) return
        button.disabled = true
        try {
          await api(base + '/requests', 'POST', { decision: 'invite', student: button.dataset.invite, role: modal.querySelector('#invite-role').value.trim() || 'Member' })
          pendingIds.add(button.dataset.invite)
          sent++
          button.replaceWith(Object.assign(document.createElement('span'), { className: 'badge', textContent: 'Invited ✓' }))
          notify('Invitation sent.')
        } catch (error) { notify(error.message); button.disabled = false }
      })
      modal.addEventListener('close', () => { if (sent) reload() }, { once: true })
      modal.querySelector('#invite-search').focus()
    })
    for (const control of app.querySelectorAll('[data-decision]')) control.addEventListener('click', async () => {
      control.disabled = true
      try {
        await api(base + '/requests', 'POST', { decision: control.dataset.decision, student: control.dataset.student })
        if (team.private_workspace && invite && control.dataset.decision === 'declined') location.assign(url('workspaces'))
        else reload()
      }
      catch (error) { notify(error.message); control.disabled = false }
    })
    for (const control of app.querySelectorAll('[data-role-for]')) control.addEventListener('click', () =>
      dialog('Assign a role', text('role', 'Role', 80, true, control.dataset.role), 'Save role', async fields => {
        await api(base + '/members', 'PUT', { ...fields, student: control.dataset.roleFor }); reload()
      }))
    app.querySelector('#leave-team')?.addEventListener('click', () =>
      dialog('Leave team', `<p>Leave ${safe(team.title)}? You'll lose access to its chat${team.private_workspace ? ', tasks and files' : ''} until you're invited again.</p>`, 'Leave team', async () => {
        await api(base + '/members', 'DELETE', { student: me })
        location.assign(url(team.private_workspace ? 'workspaces' : 'projects'))
      }))
    app.querySelector('#handover-team')?.addEventListener('click', () =>
      dialog('Hand over leadership', `<label>New team lead<select name="student" required>${members.filter(member => member.id !== me)
        .map(member => `<option value="${safe(member.id)}">${safe(member.name)}</option>`).join('')}</select></label>
        <p class="muted">You'll stay on the team as a member.</p>`, 'Hand over', async fields => {
        await api(base + '/owner', 'PUT', { student: fields.student }); reload()
      }))
    app.querySelector('#delete-team')?.addEventListener('click', () =>
      dialog('Delete team', `<p>Permanently delete ${safe(team.title)} with its chat, tasks and meetings? This can't be undone.</p>`, 'Delete team', async () => {
        await api(base, 'DELETE', {})
        location.assign(url(team.private_workspace ? 'workspaces' : 'projects'))
      }))
    for (const control of app.querySelectorAll('[data-remove]')) control.addEventListener('click', () =>
      dialog('Remove team member', `<p>Remove ${safe(control.dataset.name)} from this workspace?</p>`, 'Remove member', async () => {
        await api(base + '/members', 'DELETE', { student: control.dataset.remove }); reload()
      }))
    for (const task of app.querySelectorAll('[data-task]')) task.addEventListener('change', async () => {
      task.disabled = true
      try { await api(base + '/tasks', 'PUT', { task: task.dataset.task, done: task.checked }) }
      catch (error) { task.checked = !task.checked; notify(error.message) }
      finally { task.disabled = false }
    })
    for (const control of app.querySelectorAll('[data-edit-task]')) control.addEventListener('click', () =>
      dialog('Edit task', text('title', 'Task', 180, true, control.dataset.title), 'Save task', async fields => {
        await api(base + '/tasks', 'PUT', { ...fields, task: control.dataset.editTask }); reload()
      }))
    app.querySelector('#draft-plan')?.addEventListener('click', () =>
      dialog('Draft an execution plan', area('prompt', 'Project brief sent to Gemini', 1800, true, team.description), 'Generate draft', async fields => {
        const { tasks } = await api('matching', 'POST', { ...fields, mode: 'plan', useAI: true, capacity: team.capacity, members: memberCount })
        dialog('Review draft', tasks.map((task, index) => text('task' + index, 'Task ' + (index + 1), 180, false, task)).join(''),
          'Add reviewed tasks', async fields => {
            const titles = Object.values(fields).map(title => title.trim()).filter(Boolean)
            if (!titles.length) { modal.close(); return }
            await api(base + '/tasks/plan', 'POST', { titles }); reload()
          })
      }))
    const taskForm = app.querySelector('#task-form')
    if (taskForm) submit(taskForm, async form => { await api(base + '/tasks', 'POST', data(form)); reload() })
    return
  }

  const kind = params.get('kind') === 'team' ? 'team' : 'direct'
  const { contacts, teams } = await api('messages')
  const thread = id ? (kind === 'team' ? teams : contacts).find(entry => entry.id === id) : null
  const threadURL = (id, kind) => url('messages', id) + '&kind=' + kind
  const channelId = kind === 'team' ? params.get('channel') || '' : ''
  const messagePath = (action = '') => `messages/${part(id)}${action ? '/' + action : ''}?kind=${kind}${channelId ? '&channel=' + part(channelId) : ''}`
  const privateThread = kind === 'team' && thread?.private_workspace
  const [workspace, channels] = privateThread
    ? await Promise.all([api('teams/' + part(id)), api('teams/' + part(id) + '/channels')])
    : [null, {}]
  const team = workspace?.team
  const selectedChannel = channels.channels?.find(channel => channel.id === channelId)
  const available = thread && (!channelId || selectedChannel)
  const threadName = team ? selectedChannel?.name || (channelId ? 'Channel unavailable' : 'General chat') : thread?.name || thread?.title || 'Direct messages'
  const convoLink = (entry, entryKind, name) => `<a data-community-route href="${threadURL(entry.id, entryKind)}"
    ${thread?.id === entry.id && entryKind === kind ? 'aria-current="page"' : ''}>
    ${icon(entryKind === 'direct' ? 'messages' : 'members')} <span>${safe(name)}</span>
    ${entry.unread ? `<small>${entry.unread}</small>` : ''}</a>`
  const conversations = !team ? `<nav class="community-sections" aria-label="Conversations">
    <p>People</p>${contacts.map(person => convoLink(person, 'direct', person.name)).join('') || empty('No direct conversations yet.')}
    ${teams.some(space => !space.private_workspace) ? '<p>Project teams</p>' : ''}
    ${teams.filter(space => !space.private_workspace).map(space => convoLink(space, 'team', space.title)).join('')}
  </nav>` : ''
  const content = available ? `
    <div class="community-chat-scroll" tabindex="0" aria-label="Chat history">
      <button type="button" id="more-messages" hidden>Load earlier messages</button>
      <div id="message-history" class="community-history" role="log" aria-label="Messages" aria-busy="true">
        <p role="status" class="community-chat-loading"><span class="loading-spinner" aria-hidden="true"></span> Loading messages…</p>
      </div>
    </div>
    <form class="community-composer" id="message-form" ${selectedChannel?.kind === 'announcement' && !channels.owner ? 'hidden' : ''}>
      <div class="chat-reply-bar" id="reply-bar" hidden><div><strong id="reply-name"></strong><span id="reply-text"></span></div>
        <button type="button" id="reply-cancel" aria-label="Cancel reply">✕</button></div>
      <button type="button" class="chat-tool" id="attach-photo" aria-label="Send a photo" title="Send a photo"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-8 8"/></svg></button>
      <button type="button" class="chat-tool" id="attach-gif" aria-label="Send a GIF" title="Send a GIF"><span>GIF</span></button>
      <input type="file" id="photo-input" accept="image/png,image/jpeg,image/webp,image/gif" hidden>
      <textarea name="body" rows="1" maxlength="2000" aria-label="Message ${safe(threadName)}" placeholder="Message ${safe(threadName)}"></textarea>
      <button class="primary">${icon('send')} Send</button>
      ${error}
    </form>
    <div class="community-chat-actions"><span id="conversation-typing" class="muted" role="status" hidden></span>
      ${kind === 'direct' ? '<span id="conversation-presence" class="muted" hidden></span><button id="block-person" type="button">Block conversation</button>' : ''}
      <p class="muted" id="message-blocked" hidden>This conversation is blocked.</p>
      <p class="muted" id="announcement-readonly" hidden>Only the workspace lead can post announcements.</p></div>` :
    `<div class="community-no-thread">${icon('messages')}<h2>${id ? 'Conversation unavailable' : 'Select a conversation'}</h2>
      <p class="muted">${id ? 'Choose another conversation or workspace from the sidebar.' : 'Pick a person in the sidebar or open a workspace from the rail.'}</p></div>`
  workspaceShell(team, teams.filter(space => space.private_workspace), team ? 'chat' : 'direct', content, conversations, threadName,
    { ...channels, selected: selectedChannel, members: workspace?.members || [] })
  if (!available) return
  const history = app.querySelector('#message-history')
  const messageForm = app.querySelector('#message-form')
  const blockButton = app.querySelector('#block-person')
  const typing = app.querySelector('#conversation-typing')
  const presence = app.querySelector('#conversation-presence')
  const moreButton = app.querySelector('#more-messages')
  const chatScroll = app.querySelector('.community-chat-scroll')
  const messages = new Map()
  let cursor
  let loadedHistory = false
  const reactionChoices = ['👍', '❤️', '😂', '😮', '😢', '🙏']
  const editWindow = 15 * 60 * 1000
  const sentAt = message => new Date(message.sent.replace(' ', 'T') + 'Z')
  const version = message => JSON.stringify([message.body, message.edited, message.deleted, message.reactions, message.seen, message.attachment])
  const messageHTML = message => {
    const text = message.body.trim()
    const sharedLink = /^https:\/\/\S+$/i.test(text) ? URL.parse(text) : null
    const body = message.deleted ? '<em class="chat-deleted">This message was deleted</em>'
      : sharedLink && !sharedLink.username && !sharedLink.password
        ? `<a href="${safe(sharedLink.href)}" target="_blank" rel="noopener noreferrer">${safe(text)}</a>` : safe(message.body)
    const date = sentAt(message)
    const timestamp = Number.isNaN(date.valueOf()) ? '' :
      `<time datetime="${date.toISOString()}" title="${safe(date.toLocaleString())}">${safe(date.toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'}))}</time>`
    const media = message.attachment ? `<a class="chat-media" href="${safe(message.attachment)}" target="_blank" rel="noopener noreferrer">
      <img src="${safe(message.attachment)}" alt="${message.attachment_kind === 'gif' ? 'GIF' : 'Photo'} from ${safe(message.name)}" loading="lazy"></a>` : ''
    const reply = message.reply_to && message.reply_name ? `<button type="button" class="chat-quote" data-jump="${message.reply_to}">
      <strong>${safe(message.reply_name)}</strong><span>${safe(message.reply_body)}</span></button>` : ''
    const reactions = message.reactions?.length ? `<div class="chat-reactions">${message.reactions.map(r =>
      `<button type="button" data-react="${message.id}" data-emoji="${safe(r.emoji)}" aria-pressed="${r.mine}" title="${r.mine ? 'Remove your reaction' : 'React'}">${safe(r.emoji)} ${r.count}</button>`).join('')}</div>` : ''
    const status = message.own && typeof message.seen === 'boolean'
      ? `<span class="chat-ticks${message.seen ? ' seen' : ''}" title="${message.seen ? 'Seen' : 'Sent'}" aria-label="${message.seen ? 'Seen' : 'Sent'}">${message.seen ? '✓✓' : '✓'}</span>` : ''
    const canEdit = message.own && !message.deleted && message.body && Date.now() - date < editWindow
    const actions = message.deleted ? '' : `<div class="chat-actions">
      <button type="button" data-reply="${message.id}" title="Reply" aria-label="Reply">↩</button>
      <button type="button" data-react-menu="${message.id}" title="React" aria-label="React">☺</button>
      ${canEdit ? `<button type="button" data-edit="${message.id}" title="Edit" aria-label="Edit">✎</button>` : ''}
      ${message.own ? `<button type="button" data-delete="${message.id}" title="Delete for everyone" aria-label="Delete">🗑</button>`
        : `<button type="button" data-report="${message.id}" title="Report" aria-label="Report">⚑</button>`}
      <div class="chat-react-menu" hidden>${reactionChoices.map(emoji => `<button type="button" data-react="${message.id}" data-emoji="${emoji}">${emoji}</button>`).join('')}</div></div>`
    return `<div class="community-message" data-message-id="${safe(message.id)}"><span class="community-avatar" aria-hidden="true">${safe(initials(message.name))}</span>
      <div><div class="community-message-heading"><strong>${safe(message.name)}</strong>${timestamp}${message.edited ? '<span class="chat-edited">edited</span>' : ''}${status}</div>
      ${reply}${body ? `<p class="preserve">${body}</p>` : ''}${media}${reactions}</div>${actions}</div>`
  }
  function showHistory(items, position) {
    if (items.length) {
      if (!history.querySelector('[data-message-id]')) history.replaceChildren()
      history.insertAdjacentHTML(position, items.map(messageHTML).join(''))
    } else if (!history.querySelector('[data-message-id]')) history.innerHTML = empty('No messages yet.')
    history.removeAttribute('aria-busy')
  }
  let last = ''
  let blockedByYou = false
  let refreshing = false
  let refreshAgain = false
  async function refresh() {
    if (refreshing) { refreshAgain = true; return }
    refreshing = true
    try {
      const result = await api(messagePath())
      const key = JSON.stringify(result.messages.map(message => [message.id, version(message)]))
      if (key !== last) {
        for (const message of result.messages) {
          const known = messages.get(message.id)
          if (known && version(known) !== version(message)) {
            messages.set(message.id, message)
            history.querySelector(`[data-message-id="${message.id}"]`)?.replaceWith(document.createRange().createContextualFragment(messageHTML(message)))
          }
        }
        const follow = chatScroll && (!last || chatScroll.scrollHeight - chatScroll.clientHeight - chatScroll.scrollTop < 72)
        const additions = result.messages.filter(message => !messages.has(message.id))
        for (const message of additions) messages.set(message.id, message)
        if (!loadedHistory) {
          cursor = result.messages[0]?.id
          moreButton.hidden = !result.more
        }
        showHistory(additions, 'beforeend')
        if (follow) chatScroll.scrollTop = chatScroll.scrollHeight
        last = key
      }
      messageForm.hidden = result.blocked || result.readOnly
      app.querySelector('#announcement-readonly').hidden = !result.readOnly
      app.querySelector('#message-blocked').hidden = !result.blocked
      blockedByYou = result.blockedByYou
      if (blockButton) blockButton.textContent = blockedByYou ? 'Unblock conversation' : 'Block conversation'
      if (presence) {
        presence.hidden = typeof result.online !== 'boolean'
        presence.textContent = result.online ? 'Online' : 'Offline'
      }
    } catch (error) {
      if (error.status === 403 || error.status === 404) {
        last = ''
        messages.clear()
        loadedHistory = false
        history.textContent = error.message
        history.removeAttribute('aria-busy')
        messageForm.hidden = true
        typing.hidden = true
        moreButton.hidden = true
      }
      throw error
    } finally {
      refreshing = false
      if (refreshAgain) {
        refreshAgain = false
        if (!signal.aborted) refresh().catch(error => { if (!signal.aborted) notify(error.message) })
      }
    }
  }
  try { await refresh() }
  catch (error) {
    if (signal.aborted) return
    history.textContent = error.message
    history.removeAttribute('aria-busy')
  }
  moreButton.addEventListener('click', async () => {
    moreButton.disabled = true
    try {
      const result = await api(messagePath() + '&before=' + part(cursor))
      const additions = result.messages.filter(message => !messages.has(message.id))
      for (const message of additions) messages.set(message.id, message)
      cursor = result.messages[0]?.id
      loadedHistory = true
      moreButton.hidden = !result.more
      const oldHeight = chatScroll?.scrollHeight
      showHistory(additions, 'afterbegin')
      if (chatScroll) chatScroll.scrollTop += chatScroll.scrollHeight - oldHeight
    } catch (error) { notify(error.message) }
    finally { moreButton.disabled = false }
  })
  const socket = await realtime
  if (signal.aborted) return
  const refreshThread = () => refresh().catch(error => { if (!signal.aborted) notify(error.message) })
  const onWorkspaceUpdate = type => { if (type === 'messages') refreshThread() }
  let typingTimeout
  const onTyping = detail => {
    if (detail.kind !== kind || detail.id !== id || (detail.channel || '') !== channelId || messageForm.hidden) return
    typing.textContent = detail.name + ' is typing…'
    typing.hidden = false
    clearTimeout(typingTimeout)
    typingTimeout = setTimeout(() => { typing.hidden = true }, 4000)
  }
  socket?.on('connect', refreshThread)
  socket?.on('workspace-update', onWorkspaceUpdate)
  socket?.on('conversation-typing', onTyping)
  let lastCheck = Date.now()
  const timer = setInterval(() => {
    if (document.hidden || socket?.connected && Date.now() - lastCheck < 15_000) return
    lastCheck = Date.now()
    refreshThread()
  }, 3500)
  signal.addEventListener('abort', () => {
    clearInterval(timer)
    clearTimeout(typingTimeout)
    socket?.off('connect', refreshThread)
    socket?.off('workspace-update', onWorkspaceUpdate)
    socket?.off('conversation-typing', onTyping)
  }, { once: true })
  let pendingMessage
  let typingSent = 0
  messageForm.elements.body.addEventListener('input', event => {
    if (!socket?.connected || !event.target.value.trim() || Date.now() - typingSent < 2500) return
    typingSent = Date.now()
    api(messagePath('typing'), 'POST', {}).catch(() => {})
  })
  const replyBar = app.querySelector('#reply-bar')
  let replyTo = null
  const setReply = message => {
    replyTo = message?.id ?? null
    replyBar.hidden = !message
    if (!message) return
    app.querySelector('#reply-name').textContent = 'Replying to ' + message.name
    app.querySelector('#reply-text').textContent = message.body || (message.attachment_kind === 'gif' ? 'GIF' : 'Photo')
    messageForm.elements.body.focus()
  }
  app.querySelector('#reply-cancel').addEventListener('click', () => setReply(null))
  async function sendAttachment(attachment) {
    await api(messagePath(), 'POST', { body: '', attachment, replyTo, clientId: crypto.randomUUID() })
    setReply(null)
    await refresh()
    if (chatScroll) chatScroll.scrollTop = chatScroll.scrollHeight
  }
  submit(messageForm, async form => {
    const body = form.get('body')
    if (!body.trim()) return
    if (pendingMessage?.body !== body) pendingMessage = { body, clientId: crypto.randomUUID() }
    await api(messagePath(), 'POST', { ...pendingMessage, replyTo })
    pendingMessage = undefined
    if (messageForm.elements.body.value === body) messageForm.reset()
    setReply(null)
    await refresh()
  })
  const photoInput = app.querySelector('#photo-input')
  app.querySelector('#attach-photo').addEventListener('click', () => photoInput.click())
  photoInput.addEventListener('change', async () => {
    const file = photoInput.files[0]
    photoInput.value = ''
    if (!file) return
    const tool = app.querySelector('#attach-photo')
    tool.disabled = true
    try { await sendAttachment({ kind: 'image', path: await uploadChatPhoto(file) }) }
    catch (error) { notify(error.message) }
    finally { tool.disabled = false }
  })
  app.querySelector('#attach-gif').addEventListener('click', () => {
    openDialog('Send a GIF', `<div class="stack"><input type="search" id="gif-query" placeholder="Search GIFs" maxlength="50" aria-label="Search GIFs">
      <div class="gif-grid" id="gif-results" role="list"><p class="muted">Loading…</p></div><p class="muted gif-credit">Powered by GIPHY</p></div>`)
    const results = modal.querySelector('#gif-results')
    const query = modal.querySelector('#gif-query')
    let searchTimer
    const search = async () => {
      try {
        const { gifs } = await api('messages/gifs' + (query.value.trim() ? '?q=' + part(query.value.trim()) : ''))
        results.innerHTML = gifs.map(gif => `<button type="button" role="listitem" data-gif="${safe(gif.url)}" aria-label="${safe(gif.title || 'GIF')}">
          <img src="${safe(gif.preview)}" alt="" loading="lazy"></button>`).join('') || '<p class="muted">No GIFs found.</p>'
      } catch (error) { results.innerHTML = `<p class="muted">${safe(error.message)}</p>` }
    }
    query.addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(search, 350) })
    results.addEventListener('click', async event => {
      const choice = event.target.closest('[data-gif]')
      if (!choice) return
      modal.close()
      try { await sendAttachment({ kind: 'gif', path: choice.dataset.gif }) } catch (error) { notify(error.message) }
    })
    search()
    query.focus()
  })
  messageForm.elements.body.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return
    event.preventDefault()
    const send = messageForm.querySelector('button')
    if (!send.disabled && messageForm.elements.body.value.trim()) messageForm.requestSubmit(send)
  })
  blockButton?.addEventListener('click', async () => {
    try { await api(messagePath(blockedByYou ? 'unblock' : 'block'), 'POST', {}); await refresh() }
    catch (error) { notify(error.message) }
  })
  history.addEventListener('click', async event => {
    const find = attribute => event.target.closest(`[${attribute}]`)
    const messageFor = element => messages.get(Number(element.getAttribute(element.getAttributeNames().find(name => name.startsWith('data-') && /^\d+$/.test(element.getAttribute(name))))))
    try {
      if (find('data-react')) {
        const target = find('data-react')
        const message = messages.get(Number(target.dataset.react))
        const mine = message?.reactions?.find(reaction => reaction.mine)
        target.closest('.chat-react-menu')?.setAttribute('hidden', '')
        await api(messagePath('react'), 'POST', { message: target.dataset.react, emoji: mine?.emoji === target.dataset.emoji ? null : target.dataset.emoji })
        await refresh()
      } else if (find('data-react-menu')) {
        const menu = find('data-react-menu').parentElement.querySelector('.chat-react-menu')
        for (const open of history.querySelectorAll('.chat-react-menu:not([hidden])')) if (open !== menu) open.hidden = true
        menu.hidden = !menu.hidden
      } else if (find('data-reply')) {
        setReply(messageFor(find('data-reply')))
      } else if (find('data-jump')) {
        const target = history.querySelector(`[data-message-id="${find('data-jump').dataset.jump}"]`)
        if (!target) return notify('That message is further back in the conversation.')
        target.scrollIntoView({ behavior: 'smooth', block: 'center' })
        target.classList.add('chat-highlight')
        setTimeout(() => target.classList.remove('chat-highlight'), 1600)
      } else if (find('data-edit')) {
        const message = messageFor(find('data-edit'))
        dialog('Edit message', area('body', 'Message', 2000, true, message.body), 'Save', async fields => {
          await api(messagePath('edit'), 'POST', { message: message.id, body: fields.body })
          modal.close()
          await refresh()
        })
      } else if (find('data-delete')) {
        const message = messageFor(find('data-delete'))
        dialog('Delete message?', '<p>This removes the message for everyone in the conversation.</p>', 'Delete for everyone', async () => {
          await api(messagePath('delete'), 'POST', { message: message.id })
          modal.close()
          await refresh()
        })
      } else if (find('data-report')) {
        const target = find('data-report')
        dialog('Report message', area('reason', 'Reason', 500, true), 'Submit report', async fields => {
          await api(messagePath('report'), 'POST', { ...fields, message: target.dataset.report })
          modal.close()
          notify('Report submitted.')
        })
      }
    } catch (error) { notify(error.message) }
  })
}

// Chat photos are resized and re-encoded in the browser so each one fits the 256 KB image limit.
// GIF files are sent as they are, to keep their animation.
async function uploadChatPhoto(file) {
  const send = async blob => {
    const bytes = new Uint8Array(await blob.arrayBuffer())
    let binary = ''
    for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000))
    const response = await fetch('/api/images', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: btoa(binary), purpose: 'message' }),
    })
    const result = await response.json()
    if (!response.ok) throw new Error(result.error)
    return result.path
  }
  if (file.type === 'image/gif') {
    if (file.size > 256 * 1024) throw new Error('GIF files must be under 256 KB. Try the GIF search instead.')
    return send(file)
  }
  const image = await createImageBitmap(file).catch(() => { throw new Error('Choose a JPEG, PNG, WebP or GIF image.') })
  try {
    const canvas = document.createElement('canvas')
    const scale = Math.min(1, 1280 / Math.max(image.width, image.height))
    canvas.width = Math.max(1, Math.round(image.width * scale))
    canvas.height = Math.max(1, Math.round(image.height * scale))
    const context = canvas.getContext('2d', { alpha: false })
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    for (const quality of [.82, .66, .5, .35]) {
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality))
      if (blob?.size && blob.size <= 256 * 1024) return await send(blob)
    }
    throw new Error('This photo is too large to send.')
  } finally { image.close() }
}
