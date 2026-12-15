const app = document.querySelector('#app')
const nav = document.querySelector('#nav')
const modal = document.querySelector('#modal')
const status = document.querySelector('#status')
const safe = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]))
const part = encodeURIComponent
const signIn = '/account/sign-in'
const signOut = '/account/sign-out'
const motionPreference = matchMedia('(prefers-reduced-motion: reduce)')
const motion = import('/motion.js').catch(() => null)
const params = new URLSearchParams(location.search)
// If Supabase falls back to the Site URL (callback missing from its Redirect URLs), finish Google sign-in anyway.
// The server still requires the PKCE verifier cookie from this browser, so a forged link cannot sign anyone in.
if (location.pathname === '/' && (params.has('code') || params.has('error_description')) && !params.has('page')) {
  location.replace('/account/google/callback' + location.search)
}
const page = params.get('page') || 'feed'
const offset = Math.max(0, Number.parseInt(params.get('offset'), 10) || 0)
let session
let noticeTimer
let realtime

const navIcons = {
  'git-lab': 'M6 3v12 M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M18 9a9 9 0 0 1-9 9',
  moderation: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z M9 12l2 2 4-4',
  feed: 'M4 4h16v16H4z M8 8h8 M8 12h8 M8 16h5',
  people: 'M21 21l-5-5 M18 11a7 7 0 1 1-14 0 7 7 0 0 1 14 0',
  campuses: 'M3 9l9-5 9 5 M5 10h14 M7 10v8 M12 10v8 M17 10v8 M4 20h16',
  network: 'M7 12h10 M7 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0 M23 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  hackathons: 'M5 21V4 M5 5h14l-3 5 3 5H5',
  projects: 'M3 7h6l2 2h10v10H3z',
  workspaces: 'M4 4h16v16H4z M4 9h16 M9 9v11',
  opportunities: 'M3 7h18v13H3z M8 7V4h8v3 M3 12h18 M10 12v2h4v-2',
  matching: 'M12 3l2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5z',
  pilot: 'M12 3v18 M3 12h18 M6 6l12 12 M18 6 6 18',
  growth: 'M4 19h16 M7 15v-4 M12 15V7 M17 15V4',
  messages: 'M4 5h16v12H9l-5 4z',
  notifications: 'M5 17h14l-2-3V9a5 5 0 0 0-10 0v5z M10 21h4',
  saved: 'M6 4h12v16l-6-4-6 4z',
  profile: 'M5 21v-2a7 7 0 0 1 14 0v2 M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
}

function navIcon(key) {
  return `<svg class="nav-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${navIcons[key]}"/></svg>`
}

function workspaceNavigation() {
  // Five sections instead of a long list. Only the open section shows its pages (also as tabs above the page).
  const sections = [
    ['Home', [['feed', 'Feed'], ['saved', 'Saved']]],
    ['People', [['people', 'Discover'], ['network', 'Network'], ['campuses', 'Campuses']]],
    ['Build', [['projects', 'Projects'], ['workspaces', 'Workspaces'], ['hackathons', 'Hackathons'], ['matching', 'Matching']]],
    ['Opportunities', [['opportunities', 'Opportunities'], ['growth', 'Growth']]],
    ['Learn', [['git-lab', 'Learn Git'], ['git-rush', 'Git Rush']]],
  ]
  const you = [['messages', 'Messages'], ['notifications', 'Updates'], ['profile', 'Profile']]
  const more = [['pilot', 'Campus pilot'], ...(session.moderator ? [['moderation', 'Moderation']] : [])]
  const active = { edit: 'profile', team: 'projects', 'git-quest': 'git-lab', gitcraft: 'git-rush' }[page] || page
  const section = sections.find(([, links]) => links.some(([key]) => key === active))
  const label = [...sections.flatMap(([, links]) => links), ...you, ...more].find(([key]) => key === active)?.[1] || 'AI settings'
  const href = key => key === 'feed' ? '/' : '/?page=' + key
  const link = ([key, name], extra = '') => `<a href="${href(key)}" ${active === key ? 'aria-current="page"' : ''} ${extra}>${navIcon(key)}${name}${['messages', 'notifications'].includes(key) ? `<small id="${key}-count" hidden></small>` : ''}</a>`
  const brand = document.querySelector('.brand')
  const search = document.querySelector('#quick-search')

  app.insertAdjacentHTML('beforebegin', `<aside class="workspace-sidebar">
    <div class="workspace-brand"></div><div class="workspace-search"></div>
    <nav class="app-rail" id="workspace-navigation" aria-label="Workspace">
      <div class="nav-group nav-sections">${sections.map(([name, links]) => {
        const open = section?.[0] === name
        return `<a href="${href(links[0][0])}" class="nav-section${open ? ' is-open' : ''}" ${open && links[0][0] === active ? 'aria-current="page"' : ''}>${navIcon(links[0][0])}${name}</a>
          ${open && links.length > 1 ? `<div class="nav-sub">${links.map(item => `<a href="${href(item[0])}" ${active === item[0] ? 'aria-current="page"' : ''}>${item[1]}</a>`).join('')}</div>` : ''}`
      }).join('')}</div>
      <div class="nav-group"><p>You</p>${you.map(item => link(item)).join('')}</div>
      <div class="nav-group nav-more"><p>More</p>${more.map(item => link(item)).join('')}</div>
      <div class="nav-group nav-account"><p>Account</p></div>
    </nav></aside>
    <div class="drawer-backdrop" hidden></div>
    <nav class="mobile-tabs" aria-label="Quick navigation">${[['feed', 'Home'], ['people', 'People'], ['git-lab', 'Learn'], ['messages', 'Messages'], ['notifications', 'Updates']]
      .map(([key, name]) => `<a href="${href(key)}" ${active === key || (key !== 'feed' && sections.find(([, l]) => l.some(([k]) => k === key))?.[1].some(([k]) => k === active)) ? 'aria-current="page"' : ''}>${navIcon(key)}<span>${name}</span>
        ${['messages', 'notifications'].includes(key) ? `<small data-count="${key}" hidden></small>` : ''}</a>`).join('')}</nav>`)
  document.querySelector('.workspace-brand').append(brand)
  document.querySelector('.workspace-search').append(search)
  search.hidden = false
  search.querySelector('button').innerHTML = navIcon('people')
  nav.insertAdjacentHTML('beforebegin', `<div class="workspace-location">
    <button type="button" class="workspace-menu" aria-controls="workspace-sidebar" aria-expanded="false" aria-label="Open menu"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button>
    <span class="workspace-section">${section?.[0] || 'You'}</span><span class="workspace-divider" aria-hidden="true">/</span><strong>${label}</strong>
  </div>`)
  if (section && section[1].length > 1 && !['git-rush', 'git-quest'].includes(page)) document.querySelector('.workspace-location').insertAdjacentHTML('beforeend', `<nav class="section-tabs" aria-label="${section[0]}">${section[1].map(([key, name]) =>
    `<a href="${href(key)}" ${active === key ? 'aria-current="page"' : ''}>${name}</a>`).join('')}</nav>`)
  const sidebar = document.querySelector('.workspace-sidebar')
  sidebar.id = 'workspace-sidebar'
  const menu = document.querySelector('.workspace-menu')
  const backdrop = document.querySelector('.drawer-backdrop')
  const setDrawer = open => {
    sidebar.classList.toggle('is-open', open)
    backdrop.hidden = !open
    document.body.classList.toggle('drawer-open', open)
    menu.setAttribute('aria-expanded', open)
  }
  menu.addEventListener('click', () => setDrawer(!sidebar.classList.contains('is-open')))
  backdrop.addEventListener('click', () => setDrawer(false))
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && sidebar.classList.contains('is-open')) setDrawer(false) })
}

async function api(path, method = 'GET', data, requestHeaders) {
  const headers = new Headers(requestHeaders)
  if (data !== undefined) headers.set('Content-Type', 'application/json')
  const response = await fetch('/api/' + path, {
    method, headers,
    body: data === undefined ? undefined : JSON.stringify(data),
  })
  const result = await response.json().catch(() => null)
  if (!result) throw Object.assign(new Error(response.status >= 500 || response.status === 0
    ? 'Campus Commons is restarting. Try again in a few seconds.' : 'Something went wrong. Please try again.'), { status: response.status })
  if (!response.ok) throw Object.assign(new Error(result.error), { status: response.status })
  return result
}
// "5m ago", "3h ago", "2d ago", then a short date. Timestamps are stored in UTC.
function timeAgo(value) {
  const date = new Date(String(value).replace(' ', 'T') + (String(value).endsWith('Z') ? '' : 'Z'))
  if (Number.isNaN(date.valueOf())) return String(value).slice(0, 10)
  const minutes = Math.round((Date.now() - date) / 60000)
  if (minutes < 1) return 'Just now'
  if (minutes < 60) return minutes + 'm ago'
  if (minutes < 60 * 24) return Math.round(minutes / 60) + 'h ago'
  if (minutes < 60 * 24 * 7) return Math.round(minutes / 1440) + 'd ago'
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })
}
// ---------- Installable app and push notifications ----------
const pushSupported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
const workerReady = 'serviceWorker' in navigator
  ? navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready).catch(() => null) : Promise.resolve(null)
let installPrompt = null
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault()
  installPrompt = event
  for (const control of document.querySelectorAll('.install-app')) control.removeAttribute('hidden')
})
window.addEventListener('appinstalled', () => { installPrompt = null; for (const control of document.querySelectorAll('.install-app')) control.setAttribute('hidden', '') })
async function installApp() {
  if (!installPrompt) return
  installPrompt.prompt()
  await installPrompt.userChoice.catch(() => null)
  installPrompt = null
  for (const control of document.querySelectorAll('.install-app')) control.setAttribute('hidden', '')
}
// Mobile install banner: one-tap install on Android/Chrome, step-by-step help on iPhone (Safari has no install prompt).
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const isMobile = matchMedia('(max-width: 760px), (pointer: coarse)').matches
function installBanner() {
  if (standalone || !isMobile || Number(localStorage.getItem('install-dismissed') || 0) > Date.now()) return
  if (document.querySelector('.install-banner')) return
  const canPrompt = Boolean(installPrompt)
  if (!canPrompt && !isIOS) return  // other browsers: wait for beforeinstallprompt, which calls this again
  const banner = document.createElement('aside')
  banner.className = 'install-banner'
  banner.setAttribute('aria-label', 'Install Campus Commons')
  banner.innerHTML = `<img src="/icons/icon-192.png" alt="" width="44" height="44">
    <div><strong>Get the Campus Commons app</strong><small>${canPrompt ? 'Faster, full screen, with notifications.' : 'Opens full screen from your home screen, with notifications.'}</small></div>
    <button type="button" class="primary" data-install>${canPrompt ? 'Install' : 'How?'}</button>
    <button type="button" class="install-close" data-dismiss aria-label="Not now">✕</button>`
  document.body.append(banner)
  document.body.classList.add('has-install-banner')
  const close = days => { localStorage.setItem('install-dismissed', String(Date.now() + days * 864e5)); banner.remove(); document.body.classList.remove('has-install-banner') }
  banner.querySelector('[data-dismiss]').addEventListener('click', () => close(14))
  banner.querySelector('[data-install]').addEventListener('click', async () => {
    if (installPrompt) { await installApp(); close(60); return }
    openDialog('Add to your home screen', `<ol class="ios-steps">
      <li>Tap the <b>Share</b> button <span class="ios-share" aria-hidden="true">⬆</span> at the bottom of Safari.</li>
      <li>Scroll down and tap <b>Add to Home Screen</b> <span aria-hidden="true">＋</span>.</li>
      <li>Tap <b>Add</b>. Open Campus Commons from your home screen, then turn on notifications in Updates.</li></ol>
      <p class="muted">Using Chrome on iPhone? Open this page in Safari first.</p>`)
  })
}
window.addEventListener('beforeinstallprompt', () => setTimeout(installBanner, 0))
const urlKey = base64 => Uint8Array.from(atob((base64 + '='.repeat((4 - base64.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0))
const pushControls = {
  async state() {
    if (!pushSupported) return 'unsupported'
    if (Notification.permission === 'denied') return 'blocked'
    const registration = await workerReady
    return registration && await registration.pushManager.getSubscription() ? 'on' : 'off'
  },
  async enable() {
    const registration = await workerReady
    if (!registration) throw new Error('Notifications are unavailable in this browser.')
    if (await Notification.requestPermission() !== 'granted') throw new Error('Notifications were not allowed. You can change this in your browser settings.')
    const { publicKey } = await api('push/key')
    const subscription = await registration.pushManager.getSubscription() ||
      await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlKey(publicKey) })
    await api('push/subscription', 'POST', subscription.toJSON())
  },
  async disable() {
    const registration = await workerReady
    const subscription = await registration?.pushManager.getSubscription()
    if (!subscription) return
    await api('push/subscription', 'DELETE', { endpoint: subscription.endpoint }).catch(() => {})
    await subscription.unsubscribe()
  },
  async render(host) {
    if (!host) return
    const state = await this.state()
    const ios = /iphone|ipad/i.test(navigator.userAgent) && !matchMedia('(display-mode: standalone)').matches
    const copy = {
      on: ['Notifications are on', 'This device gets a notification for new messages, requests and invitations.', 'Turn off'],
      off: ['Get notified on this device', 'Messages, connection requests and team invitations, even when Campus Commons is closed.', 'Turn on notifications'],
      blocked: ['Notifications are blocked', 'Allow notifications for this site in your browser settings, then reload.', ''],
      unsupported: ['Notifications need the app', ios ? 'On iPhone: tap Share → Add to Home Screen, open Campus Commons from there, then turn notifications on.' : 'This browser does not support notifications.', ''],
    }[state]
    host.innerHTML = `<section class="panel push-card${state === 'on' ? ' is-on' : ''}"><span class="push-icon" aria-hidden="true">🔔</span>
      <div><h2>${copy[0]}</h2><p class="muted">${copy[1]}</p></div>${copy[2] ? `<button type="button" class="${state === 'off' ? 'primary' : ''}">${copy[2]}</button>` : ''}</section>`
    host.querySelector('button')?.addEventListener('click', async event => {
      event.currentTarget.disabled = true
      try {
        if (state === 'on') { await this.disable(); notify('Notifications turned off on this device.') }
        else { await this.enable(); notify('Notifications are on. 🎉') }
      } catch (error) { notify(error.message) }
      await this.render(host)
    })
  },
}

function notify(message) {
  clearTimeout(noticeTimer)
  status.textContent = message
  noticeTimer = setTimeout(() => { status.textContent = '' }, 4500)
}
function show(html) {
  // Animate only real page arrivals (after the startup loader or a skeleton), never in-place refreshes.
  const arriving = Boolean(app.querySelector('.page-skeleton, .startup-loader'))
  app.innerHTML = html
  if (arriving && !motionPreference.matches) {
    app.classList.remove('page-enter')
    void app.offsetWidth
    app.classList.add('page-enter')
  }
  app.setAttribute('aria-busy', 'false')
  document.body.classList.remove('app-starting', 'app-opening-chat')
}

function showPageSkeleton() {
  let layout = 'list'
  if (page === 'ai-settings' || page === 'edit' || !session.profile) layout = 'form'
  else if (page === 'feed' || page === 'saved') layout = 'feed'
  else if (page === 'messages') layout = 'messages'

  const row = `<div class="skeleton-row">
    <span class="skeleton-block skeleton-avatar"></span>
    <div><span class="skeleton-block skeleton-line short"></span><span class="skeleton-block skeleton-line"></span></div>
  </div>`
  const card = `<div class="skeleton-card">${row}<span class="skeleton-block skeleton-line"></span><span class="skeleton-block skeleton-line short"></span></div>`
  const items = layout === 'feed' ? card.repeat(3)
    : layout === 'form' ? `<div class="skeleton-card">${'<span class="skeleton-block skeleton-field"></span>'.repeat(3)}</div>`
    : `<div class="skeleton-card">${row.repeat(5)}</div>`

  app.innerHTML = `<div class="page-skeleton skeleton-${layout}" aria-hidden="true">
    <div class="skeleton-content"><span class="skeleton-block skeleton-title"></span>
    <span class="skeleton-block skeleton-line skeleton-summary"></span>${items}</div>
    ${['feed', 'messages'].includes(layout) ? `<div class="skeleton-card skeleton-aside">${row}<span class="skeleton-block skeleton-field"></span></div>` : ''}
  </div>`
}
async function aiSettings() {
  const settings = await api('ai-settings')
  show(`<section class="panel narrow stack"><h1>AI settings</h1>
    <p>Connect your own Gemini API key to use AI matching, opportunity analysis, and Campus Assistant answers.</p>
    <p class="muted">Your Google project supplies the quota. Use a free-tier project if you want to avoid charges.</p>
    <p><a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer">Get a Gemini API key in Google AI Studio</a></p>
    <p id="ai-key-status" role="status">${settings.connected ? 'Gemini connected' : 'Gemini disconnected'}</p>
    <form class="stack" id="ai-key-form">
      <label>Gemini API key<input type="password" name="key" minlength="20" maxlength="200" autocomplete="off" required></label>
      <p class="muted">The key is kept in server memory for this signed-in session, for up to 12 hours. Signing out or restarting the server clears the connection.</p>
      <div class="actions"><button class="primary">${settings.connected ? 'Replace key' : 'Connect Gemini'}</button>
      ${settings.connected ? '<button id="remove-ai-key" type="button">Disconnect</button>' : ''}</div><p class="error" role="alert"></p>
    </form></section>`)
  const form = app.querySelector('#ai-key-form')
  submit(form, async fields => {
    await api('ai-settings', 'PUT', { key: fields.get('key') })
    form.reset()
    await aiSettings()
    notify('Gemini connected.')
  })
  const disconnect = app.querySelector('#remove-ai-key')
  disconnect?.addEventListener('click', async () => {
    disconnect.disabled = true
    try {
      await api('ai-settings', 'DELETE')
      await aiSettings()
      notify('Gemini disconnected.')
    } catch (error) { notify(error.message) }
    finally { disconnect.disabled = false }
  })
}
async function operations() {
  const status = await api('operations/jobs')
  show(`<section class="panel stack"><div><h1>Background jobs</h1>
    <p class="muted">Redis status: ${safe(status.redis)}</p></div>
    ${status.counts ? `<dl class="form-grid">${Object.entries(status.counts).map(([name,count]) =>
      `<div class="notice"><dt>${safe(name[0].toUpperCase() + name.slice(1))}</dt><dd>${safe(count)}</dd></div>`).join('')}</dl>` : ''}
    <div class="actions"><a class="button" href="/?page=operations">Refresh queue counts</a>
    ${status.redis === 'ready' ? '<a class="button" href="/operations/queues">Open queue dashboard</a>' : ''}</div></section>`)
}
function empty(message) { return `<p class="notice muted">${safe(message)}</p>` }
function avatar(student) {
  return student.photo ? `<img class="avatar" src="${safe(student.photo)}" alt="">` :
    `<span class="avatar" aria-hidden="true">${safe((student.name || '?').charAt(0).toUpperCase())}</span>`
}
function pager(more, size) {
  const url = next => {
    const copy = new URLSearchParams(params)
    copy.set('offset', next)
    return '/?' + safe(copy.toString())
  }
  return `<div class="pager">${offset ? `<a class="button" href="${url(Math.max(0, offset - size))}">Previous</a>` : ''}
    ${more ? `<a class="button" href="${url(offset + size)}">Next</a>` : ''}</div>`
}
function openDialog(title, content) {
  modal.innerHTML = `<div class="heading"><h2 id="dialog-title">${safe(title)}</h2>
    <button type="button" data-close>Close</button></div>${content}`
  if (!modal.open) modal.showModal()
  if (!motionPreference.matches) motion.then(module => { if (modal.open) module?.enter(modal) })
}
modal.addEventListener('click', event => { if (event.target.closest('[data-close]')) modal.close() })

function submit(form, perform) {
  form.addEventListener('submit', async event => {
    event.preventDefault()
    const button = event.submitter
    const error = form.querySelector('.error')
    if (button) button.disabled = true
    if (button) button.setAttribute('aria-busy', 'true')
    if (error) error.textContent = ''
    try { await perform(new FormData(form)) }
    catch (problem) { if (error) error.textContent = problem.message; else notify(problem.message) }
    finally {
      if (button) {
        button.disabled = false
        button.removeAttribute('aria-busy')
      }
    }
  })
}

async function upload(file,purpose) {
  if (!file?.size) return ''
  if (file.size > 256 * 1024) throw new Error('Choose an image under 256 KB.')
  const bytes = new Uint8Array(await file.arrayBuffer())
  const content = btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(''))
  return (await api('images', 'POST', { content,purpose })).path
}
const steps = [
  ['Introduce yourself', [['name','Full name',100,true],['photo','Profile picture'],['cover','Cover photo'],['bio','Bio',750]]],
  ['Your college and skills', [['college','College',120,true],['branch','Branch',100,true],['year','Academic year',30,true],['skills','Skills',300],['technologies','Technologies',300],['domains','Domains',300]]],
  ['What you’re interested in', [['interests','Interests',300],['experience','Project experience',750],['availability','Availability']]],
  ['Links and achievements', [['github','GitHub',500],['linkedin','LinkedIn',500],['portfolio','Portfolio',500],['achievements','Achievements',750],['matching','Include my profile in collaborator recommendations']]],
]
function field([key, label, max, required], draft) {
  const content = safe(draft[key])
  if (key === 'matching') return `<label class="span">${label}<select name="matching"><option value="no">No</option><option value="yes" ${draft.matching === 'yes' ? 'selected' : ''}>Yes</option></select></label>`
  if (key === 'photo') return `<label class="span">${label}<input type="file" name="photo" accept="image/png,image/jpeg,image/webp,image/gif"></label>
    ${content ? `<div class="span"><img class="avatar" src="${content}" alt="Current profile picture"><label><span><input name="removePhoto" type="checkbox"> Remove photo</span></label></div>` : ''}`
  if (key === 'cover') return `<label class="span">${label}<input type="file" name="cover" accept="image/png,image/jpeg,image/webp"><small>Choose a wide image for the top of your profile.</small></label>
    ${content ? `<div class="span"><img class="profile-edit-cover" src="${content}" alt="Current cover photo"><label><span><input name="removeCover" type="checkbox"> Remove cover</span></label></div>` : ''}`
  if (key === 'year' || key === 'availability') {
    const options = key === 'year' ? ['1st year','2nd year','3rd year','4th year','5th year','Postgraduate','Other'] :
      ['Open to collaboration','Open to mentorship','Open to collaboration and mentorship','Unavailable']
    return `<label>${label}<select name="${key}" ${required ? 'required' : ''}><option value="">Select</option>
      ${options.map(option => `<option ${draft[key] === option ? 'selected' : ''}>${option}</option>`).join('')}</select></label>`
  }
  if (['skills','technologies','domains','interests'].includes(key)) {
    return `<label>${label}<textarea name="${key}" maxlength="${max}">${content}</textarea><small>Separate items with commas. Put each named group on its own line.</small></label>`
  }
  if (max > 500) return `<label class="span">${label}<textarea name="${key}" maxlength="${max}">${content}</textarea></label>`
  const type = ['github','linkedin','portfolio'].includes(key) ? 'url' : 'text'
  const placeholder = key === 'interests' ? 'Hackathons, internships, projects' : ''
  return `<label>${label}<input type="${type}" name="${key}" value="${content}" placeholder="${placeholder}" maxlength="${max}" ${required ? 'required' : ''}></label>`
}
async function uploadCover(file) {
  const image = await createImageBitmap(file).catch(() => { throw new Error('Choose a JPEG, PNG, or WebP cover photo.') })
  try {
    const canvas = document.createElement('canvas')
    const scale = Math.min(1, 1400 / image.width, 720 / image.height)
    canvas.width = Math.max(1, Math.round(image.width * scale))
    canvas.height = Math.max(1, Math.round(image.height * scale))
    const context = canvas.getContext('2d', { alpha: false })
    context.fillStyle = '#e1e8f9'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    for (const quality of [.84, .68, .48, .3]) {
      const compressed = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality))
      if (compressed?.size && compressed.size <= 256 * 1024) return await upload(compressed)
    }
    throw new Error('Choose a smaller cover photo.')
  } finally { image.close() }
}
function editProfile(existing) {
  const draft = { ...existing }
  let step = 0
  let picture
  let coverPicture
  function saveStep(form) {
    for (const [key, value] of form) {
      if (key === 'photo') { if (value.size) picture = value }
      else if (key === 'cover') { if (value.size) coverPicture = value }
      else if (key === 'removePhoto') { draft.photo = ''; picture = undefined }
      else if (key === 'removeCover') { draft.cover = ''; coverPicture = undefined }
      else draft[key] = value
    }
  }
  function render() {
    const [title, current] = steps[step]
    const last = existing || step === steps.length - 1
    show(`<section class="panel ${existing ? 'profile-edit' : 'narrow'}"><div class="heading"><h1>${existing ? 'Edit profile' : 'Create your profile'}</h1>
      ${existing ? '<a class="button" href="/?page=profile">Cancel</a>' : ''}</div>
      ${existing ? '' : `<p class="muted">Step ${step + 1} of 4</p><progress value="${step + 1}" max="4" aria-label="Profile setup progress"></progress><h2>${title}</h2>`}
      <p class="muted">Profile details are visible to signed-in members. Your sign-in email stays private.</p>
      <form id="profile-form">${existing ? steps.map(([heading, group]) => `<fieldset class="profile-edit-group"><legend>${heading}</legend>
        <div class="form-grid">${group.map(item => field(item, draft)).join('')}</div></fieldset>`).join('') :
        `<div class="form-grid">${current.map(item => field(item, draft)).join('')}</div>`}
        <div class="actions">${step ? '<button type="button" id="back">Back</button>' : ''}
          <button class="primary">${last ? 'Save profile' : 'Continue'}</button></div><p class="error" role="alert"></p>
      </form></section>`)
    const form = document.querySelector('#profile-form')
    document.querySelector('#back')?.addEventListener('click', () => { saveStep(new FormData(form)); step--; render() })
    submit(form, async data => {
      saveStep(data)
      if (!last) { step++; render(); return }
      if (picture) { draft.photo = await upload(picture); picture = undefined }
      if (coverPicture) { draft.cover = await uploadCover(coverPicture); coverPicture = undefined }
      await api('profile', 'PUT', draft)
      location.assign(existing ? '/?page=profile' : '/?page=pilot')
    })
  }
  render()
}

async function compose() {
  const current = params.get('category')
  const {institutions} = await api('campuses')
  const campuses = institutions.filter(campus=>campus.state==='approved' && campus.membership==='verified')
  const me = session.profile || {}
  const chosen = current && session.categories.includes(current) ? current : session.categories[0]
  openDialog('Create a post', `<form id="compose" class="composer">
    <div class="composer-author">${me.photo ? `<img class="avatar" src="${safe(me.photo)}" alt="">` : `<span class="avatar">${safe(String(me.name || '?').trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase())}</span>`}
      <div><strong>${safe(me.name || 'You')}</strong>${campuses.length ? `<select name="institution" class="composer-audience" aria-label="Audience">
        <option value="">🌐 All members</option>${campuses.map(campus => `<option value="${safe(campus.id)}">🎓 ${safe(campus.name)} only</option>`).join('')}</select>`
        : '<small>Visible to all members</small>'}</div></div>
    <div class="composer-categories" role="radiogroup" aria-label="Category">${session.categories.map(category => `<label class="composer-chip">
      <input type="radio" name="category" value="${safe(category)}" ${category === chosen ? 'checked' : ''}><span>${safe(category)}</span></label>`).join('')}</div>
    <textarea name="body" maxlength="4000" required rows="5" class="composer-text" placeholder="Share what you're building, ask for help, or find teammates…"></textarea>
    <div class="composer-preview" hidden><img alt="Selected image"><button type="button" class="composer-remove" aria-label="Remove image">✕</button></div>
    <label class="composer-link" hidden><span class="sr-only">Link</span><input type="url" name="attachment" maxlength="1000" placeholder="Paste a link (https://…)"></label>
    <input type="file" name="image" accept="image/png,image/jpeg,image/webp,image/gif" hidden>
    <div class="composer-bar"><div class="composer-tools">
      <button type="button" class="chat-tool" data-tool="image" title="Add an image" aria-label="Add an image"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-8 8"/></svg></button>
      <button type="button" class="chat-tool" data-tool="link" title="Add a link" aria-label="Add a link"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/></svg></button></div>
      <span class="composer-count" aria-live="polite">0 / 4000</span><button class="primary">Post</button></div>
    <p class="error" role="alert"></p></form>`)
  const composer = modal.querySelector('#compose')
  const text = composer.elements.body, fileInput = composer.elements.image
  const preview = composer.querySelector('.composer-preview'), linkField = composer.querySelector('.composer-link')
  text.addEventListener('input', () => { composer.querySelector('.composer-count').textContent = `${text.value.length} / 4000` })
  composer.querySelector('[data-tool="image"]').addEventListener('click', () => fileInput.click())
  composer.querySelector('[data-tool="link"]').addEventListener('click', () => { linkField.hidden = !linkField.hidden; if (!linkField.hidden) linkField.querySelector('input').focus() })
  fileInput.addEventListener('change', () => {
    const file = fileInput.files[0]
    if (!file) return
    if (file.size > 256 * 1024) { fileInput.value = ''; notify('Choose an image under 256 KB.'); return }
    URL.revokeObjectURL(preview.querySelector('img').src)
    preview.querySelector('img').src = URL.createObjectURL(file)
    preview.hidden = false
    linkField.hidden = true; linkField.querySelector('input').value = ''
  })
  composer.querySelector('.composer-remove').addEventListener('click', () => { fileInput.value = ''; preview.hidden = true })
  text.focus()
  submit(modal.querySelector('form'), async form => {
    const image = form.get('image')
    if (image.size && form.get('attachment').trim()) throw new Error('Choose one attachment.')
    const institution = form.get('institution') || ''
    await api('posts', 'POST', { body: form.get('body'), category: form.get('category'), institution,
      attachment: image.size ? await upload(image,institution ? 'campus_post' : 'community') : form.get('attachment') })
    modal.close()
    if (offset || page === 'saved' || (current && current !== form.get('category'))) {
      location.assign('/?category=' + part(form.get('category')))
    } else { await feed(); notify('Post published.') }
  })
}
async function comments(id) {
  const { comments: list } = await api(`posts/${part(id)}/comments`)
  openDialog('Comments', `<div class="comments">${list.length ? list.map(comment => `<div class="comment"><strong>${safe(comment.name)}</strong><p class="preserve">${safe(comment.body)}</p></div>`).join('') : '<p class="muted">Start the conversation.</p>'}</div>
    <form class="stack"><label>Add a comment<textarea name="body" maxlength="1200" required></textarea></label>
    <div><button class="primary">Post comment</button></div><p class="error" role="alert"></p></form>`)
  submit(modal.querySelector('form'), async form => {
    await api(`posts/${part(id)}/comments`, 'POST', { body: form.get('body') })
    const count = app.querySelector(`[data-action="comments"][data-id="${CSS.escape(id)}"]`)
    if (count) count.textContent = `Comments (${Number(count.dataset.count) + 1})`
    if (count) count.dataset.count = Number(count.dataset.count) + 1
    await comments(id)
  })
}
function managePost(action, button, id) {
  const editing = action === 'edit-post'
  const currentBody = button.closest('.post').querySelector('.post-body').textContent
  openDialog(editing ? 'Edit post' : 'Delete post', `<form class="stack">
    ${editing ? `<label>Post text<textarea name="body" maxlength="4000" required>${safe(currentBody)}</textarea></label>` :
      '<p>This will remove the post and its comments from the community.</p>'}
    <div class="actions"><button type="button" data-close>Cancel</button>
      <button class="${editing ? 'primary' : 'danger'}">${editing ? 'Save changes' : 'Delete post'}</button></div>
    <p class="error" role="alert"></p></form>`)
  modal.querySelector(editing ? 'textarea' : 'form [data-close]').focus()
  submit(modal.querySelector('form'), async data => {
    await api('posts/' + part(id), editing ? 'PATCH' : 'DELETE', editing ? { body: data.get('body') } : undefined)
    modal.close()
    notify(editing ? 'Post updated.' : 'Post deleted.')
    try {
      await feed()
      const editButton = editing ? app.querySelector(`[data-action="edit-post"][data-id="${CSS.escape(id)}"]`) : null
      const nextFocus = editButton || app.querySelector('.feed-heading h1')
      nextFocus?.focus({ preventScroll: true })
    } catch (error) { notify(error.message) }
  })
}

async function feed() {
  const current = params.get('category') || ''
  const saved = page === 'saved'
  const { posts, more } = await api(`posts?category=${part(current)}&saved=${Number(saved)}&offset=${offset}&id=${part(params.get('post') || '')}`)
  show(`<div class="layout"><section class="panel feed" aria-label="Posts"><div class="heading feed-heading">
      <div><h1 tabindex="-1">${safe(saved ? 'Saved posts' : current || 'Community feed')}</h1>
      <p class="muted">${saved ? 'Revisit the posts you bookmarked.' : 'See what students are building and join the conversation.'}</p></div>
      ${saved ? '' : '<button class="primary" data-action="compose"><span aria-hidden="true">＋</span> Create post</button>'}</div>
      ${!saved && !current && !offset && localStorage.getItem('start-here') !== 'hidden' ? `<section class="start-here" aria-label="Start here"><header><b>👋 Start here</b><button type="button" class="start-hide" aria-label="Hide this">✕</button></header>
        <ol>${[[Boolean(session.profile?.bio), '/?page=edit', 'Add a short bio and your skills'],
          [false, '/?page=people', 'Find students from your college'], [false, '/?page=hackathons', 'Join a hackathon or project team'], [false, '/?page=git-lab', 'Learn Git in 2 minutes']]
          .map(([ok, link, text]) => `<li class="${ok ? 'is-done' : ''}"><a href="${link}">${ok ? '✓ ' : ''}${text}</a></li>`).join('')}</ol></section>` : ''}
      <nav class="sidebar" aria-label="Post categories">
      ${['', ...session.categories].map(category => `<a href="${category ? '/?category=' + part(category) : '/'}" ${!saved && category === current ? 'aria-current="page"' : ''}>${safe(category || 'All posts')}</a>`).join('')}
      </nav>
      ${posts.length ? posts.map(post => `<article class="post"><div class="post-head">${avatar(post)}<div>
        <a href="/?page=profile&id=${part(post.author)}"><strong>${safe(post.name)}</strong></a>
        <p class="meta">${safe(post.college)} · <time datetime="${safe(post.created.replace(' ', 'T'))}Z" title="${safe(new Date(post.created.replace(' ', 'T') + 'Z').toLocaleString())}">${safe(timeAgo(post.created))}</time></p></div><span class="badge">${safe(post.category)}</span></div>
        ${post.campus_name ? `<p><span class="badge">${safe(post.campus_name)} · Campus only</span></p>` : ''}
        <p class="post-body">${safe(post.body)}</p>
        ${post.edited_at ? '<p class="meta post-edited">Edited</p>' : ''}
        ${post.attachment ? post.attachment.startsWith('/api/images/') ? `<a href="${safe(post.attachment)}" target="_blank" rel="noopener"><img class="post-image" src="${safe(post.attachment)}" alt="Image attached to post" loading="lazy"></a>` :
          `<a href="${safe(post.attachment)}" target="_blank" rel="noopener noreferrer">Open attachment</a>` : ''}
        <div class="actions"><button data-action="like" data-id="${safe(post.id)}" aria-pressed="${Boolean(post.liked)}">Like (${post.likes})</button>
        <button data-action="comments" data-id="${safe(post.id)}" data-count="${post.comments}">Comments (${post.comments})</button>
        <button data-action="save" data-id="${safe(post.id)}" aria-pressed="${Boolean(post.saved)}">${post.saved ? 'Saved' : 'Save'}</button>
        ${post.author === session.profile.id ? `<div class="post-owner actions">
          <button data-action="edit-post" data-id="${safe(post.id)}">Edit</button>
          <button data-action="delete-post" data-id="${safe(post.id)}">Delete</button></div>`
          : `<button class="post-report" data-action="report-post" data-id="${safe(post.id)}" title="Report this post">Report</button>`}</div></article>`).join('') :
        `<div class="feed-empty">
          <span class="feed-empty-icon">${navIcon(saved ? 'saved' : 'feed')}</span>
          <h2>${saved ? 'No saved posts yet' : 'No posts here yet'}</h2>
          <p class="muted">${saved ? 'Bookmark a post to find it here later.' : 'Share what you’re building or ask the community a question.'}</p>
          ${saved ? '<a class="button" href="/">Browse feed</a>' : '<button type="button" class="button" data-action="compose">Write a post</button>'}
        </div>`}
      ${pager(more, 20)}</section>
      <aside class="panel feed-side"><h2>Find a collaborator</h2><p class="muted">Search the student directory by skill, project experience, or availability.</p>
      <form action="/" method="get"><input type="hidden" name="page" value="people"><label for="feed-skill">Technical skill</label>
      <input id="feed-skill" name="skill" maxlength="120" placeholder="e.g. Python"><button class="button">Search students</button></form>
      <div class="feed-shortcuts">
        <a href="/?page=projects">${navIcon('projects')} Browse projects <span aria-hidden="true">→</span></a>
        <a href="/?page=opportunities">${navIcon('opportunities')} Explore opportunities <span aria-hidden="true">→</span></a>
      </div></aside></div>`)
}

function studentRow(student) {
  const skills = (student.skills || '').split(',').map(skill => skill.trim()).filter(Boolean)
  return `<article class="person"><div class="person-head">${avatar(student)}<div><h3>${safe(student.name)}</h3>
    <p class="muted">${safe(student.college)} · ${safe(student.branch)} · ${safe(student.year)}</p></div></div>
    <div class="chips">${skills.slice(0, 6).map(skill => `<span class="badge">${safe(skill)}</span>`).join('')}</div>
    <p class="muted">${safe(student.availability)}</p>
    <a class="button" href="/?page=profile&id=${part(student.id)}" aria-label="View ${safe(student.name)}’s profile">View profile</a></article>`
}
async function people() {
  const { people: list, more } = await api('people?' + params.toString())
  const filters = [['q','Search'],['skill','Technical skill'],['branch','Branch'],['year','Academic year'],
    ['interest','Shared interest'],['experience','Project experience'],['availability','Availability']]
  show(`<section class="hero"><h1>Discover students</h1><p>Find people to learn with, build with, or invite to your next project.</p></section>
    <form class="panel filter-panel"><input type="hidden" name="page" value="people"><div class="filter-bar">
      ${filters.filter(([key]) => ['q','skill','year','availability'].includes(key)).map(([key, label]) => stepFilter(key, label)).join('')}</div>
      <details class="more-filters" ${['branch','interest','experience'].some(key => params.get(key)) ? 'open' : ''}><summary>More filters</summary><div class="filter-bar">
      ${filters.filter(([key]) => ['branch','interest','experience'].includes(key)).map(([key, label]) => stepFilter(key, label)).join('')}</div></details>
      <div class="actions"><button class="primary">Search students</button><a class="button" href="/?page=people">Clear filters</a></div></form>
    <section aria-label="Search results" class="panel people-grid">${list.length ? `<div class="directory-head" aria-hidden="true"><span>Student</span><span>Skills</span><span>Availability</span><span></span></div>${list.map(studentRow).join('')}` : empty('No students match these filters.')}</section>
    ${pager(more, 24)}`)
}
function stepFilter(key, label) {
  if (key === 'year' || key === 'availability') return field([key, label], { [key]: params.get(key) })
  return `<label>${label}<input name="${key}" maxlength="120" value="${safe(params.get(key))}"></label>`
}
function connectionActions(student, connection) {
  if (!connection) return `<button class="primary" data-action="request" data-id="${safe(student.id)}">Connect</button>`
  if (connection.status === 'pending' && connection.sender !== session.profile.id) {
    return `<button class="primary" data-action="accepted" data-id="${safe(student.id)}">Accept</button>
      <button data-action="declined" data-id="${safe(student.id)}">Decline</button>`
  }
  // Whoever declined can still reach out later; the original sender cannot re-request.
  if (connection.status === 'declined' && connection.sender !== session.profile.id) {
    return `<button data-action="request" data-id="${safe(student.id)}">Connect</button>`
  }
  const labels = { pending: 'Request sent', accepted: 'Connected', declined: 'Request closed' }
  return `<span class="badge">${labels[connection.status]}</span>${connection.status === 'accepted'
    ? `<button data-action="disconnect" data-id="${safe(student.id)}" data-name="${safe(student.name)}">Remove connection</button>` : ''}`
}
function profileTopics(student) {
  const groups = new Map()
  const seen = new Set()
  const labels = /(^|[\s,;])(?:((?:frontend\s*&\s*backend|front[ -]?end|back[ -]?end|tools\s*&\s*security|ai\s*\/\s*llm|languages|databases|frameworks|libraries|tools|platforms|devops|security|cloud|technologies|skills|domains|interests))):\s*/gi
  for (const [key, fallback] of [['skills','Skills'],['technologies','Technologies'],['domains','Domains'],['interests','Interests']]) {
    const source = student[key] || ''
    let group = fallback
    let start = 0
    const add = text => {
      const bucket = groups.get(group) || []
      for (const value of text.split(/[,;\n]/).map(item => item.trim()).filter(Boolean)) {
        const normalized = value.toLowerCase()
        if (!seen.has(normalized)) {
          seen.add(normalized)
          bucket.push(value)
        }
      }
      if (bucket.length) groups.set(group, bucket)
    }
    for (const match of source.matchAll(labels)) {
      add(source.slice(start, match.index))
      group = [...groups.keys()].find(label => label.toLowerCase() === match[2].toLowerCase()) ||
        match[2].replace(/^./, letter => letter.toUpperCase())
      start = match.index + match[0].length
    }
    add(source.slice(start))
  }
  return groups
}

function profileIcon(key) {
  const paths = {
    github: '<path fill="currentColor" stroke="none" d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.87c-2.78.6-3.37-1.18-3.37-1.18-.45-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.61.07-.61 1 .07 1.53 1.03 1.53 1.03.89 1.53 2.34 1.09 2.91.83.09-.65.35-1.09.64-1.34-2.22-.25-4.56-1.11-4.56-4.94 0-1.09.39-1.99 1.03-2.69-.1-.25-.45-1.27.1-2.65 0 0 .84-.27 2.75 1.02a9.58 9.58 0 0 1 5 0c1.9-1.29 2.74-1.02 2.74-1.02.55 1.38.2 2.4.1 2.65.64.7 1.03 1.6 1.03 2.69 0 3.84-2.34 4.69-4.57 4.94.36.31.68.92.68 1.85v2.76c0 .26.18.57.69.47A10 10 0 0 0 12 2Z"/>',
    linkedin: '<rect x="3" y="3" width="18" height="18" rx="3" fill="currentColor" stroke="none"/><path d="M8 10v7m4-7v7m0-4c0-4 5-4 5 0v4" stroke="white"/><circle cx="8" cy="7" r="1" fill="white" stroke="none"/>',
    portfolio: '<rect x="3" y="6" width="18" height="14" rx="2"/><path d="M8 6V4h8v2M3 12h18m-11 0v2h4v-2"/>',
    edit: '<path d="m4 16 11-11 4 4L8 20H4zM13 7l4 4"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18m-13 5h2m4 0h2m-8 3h2"/>',
    external: '<path d="M8 16 17 7M9 7h8v8"/>',
  }
  return `<svg class="nav-icon profile-icon-${key}" viewBox="0 0 24 24" aria-hidden="true">${paths[key]}</svg>`
}

function profileCalendar(studentId) {
  const panel = app.querySelector('#profile-activity')
  const yearSelect = panel.querySelector('[name="activity-year"]')
  const monthSelect = panel.querySelector('[name="activity-month"]')
  const display = panel.querySelector('.profile-calendar-result')
  const summary = panel.querySelector('.profile-activity-summary')
  const today = new Date().toISOString().slice(0, 10)
  const currentYear = Number(today.slice(0, 4))
  const cache = new Map()
  const getMonth = new Intl.DateTimeFormat(undefined, {month:'short', timeZone:'UTC'})
  const getDate = new Intl.DateTimeFormat(undefined, {dateStyle:'medium', timeZone:'UTC'})
  let loadVersion = 0
  yearSelect.innerHTML = Array.from({ length: currentYear - 1999 }, (_, index) =>
    `<option>${currentYear - index}</option>`).join('')
  monthSelect.innerHTML = '<option value="">Full year</option>' + Array.from({length:12}, (_, index) =>
    `<option value="${index}">${getMonth.format(new Date(Date.UTC(currentYear, index, 1)))}</option>`).join('')

  function details(button) {
    display.querySelector('.profile-calendar-detail').textContent = button.getAttribute('aria-label')
    display.querySelector('[tabindex="0"]')?.setAttribute('tabindex', '-1')
    button.tabIndex = 0
  }
  async function render() {
    const version = ++loadVersion
    const year = Number(yearSelect.value)
    const fullYear = monthSelect.value === ''
    const month = fullYear ? 0 : Number(monthSelect.value)
    if (!cache.has(year)) {
      display.setAttribute('aria-busy', 'true')
      display.innerHTML = '<div class="profile-calendar-loading"><span class="skeleton-block skeleton-line"></span><span class="skeleton-block skeleton-line"></span></div>'
      summary.textContent = 'Loading activity…'
      try {
        const { days } = await api(`people/${part(studentId)}/activity?year=${year}`)
        cache.set(year, days)
      } catch (error) {
        if (version === loadVersion && panel.isConnected) {
          summary.textContent = ''
          display.innerHTML = `<p role="alert" class="error">${safe(error.message)}</p><button type="button">Retry</button>`
          display.querySelector('button').addEventListener('click', render)
          display.removeAttribute('aria-busy')
        }
        return
      }
    }
    if (version !== loadVersion || !panel.isConnected) return
    const counts = new Map(cache.get(year).map(day => [day.day, day]))
    const firstDay = new Date(Date.UTC(year, month, 1))
    const end = Date.UTC(year, fullYear ? 12 : month + 1, 1)
    const padding = (firstDay.getUTCDay() + 6) % 7
    const cells = Array(padding).fill('<span aria-hidden="true"></span>')
    const months = []
    let total = 0
    let active = 0
    for (let date = firstDay; date.valueOf() < end; date.setUTCDate(date.getUTCDate() + 1)) {
      const day = date.toISOString().slice(0, 10)
      if (date.getUTCDate() === 1) months.push({ label: getMonth.format(date), column: Math.floor(cells.length / 7) + 1 })
      if (day > today) {
        cells.push('<span class="profile-calendar-future" aria-hidden="true"></span>')
        continue
      }
      const { posts = 0, comments = 0 } = counts.get(day) || {}
      const count = posts + comments
      const label = `${getDate.format(date)} · ${posts} ${posts === 1 ? 'post' : 'posts'}, ${comments} ${comments === 1 ? 'comment' : 'comments'}`
      total += count
      active += Number(count > 0)
      cells.push(`<button type="button" class="profile-day" tabindex="-1" data-level="${Math.min(count, 4)}" aria-label="${safe(label)}" title="${safe(label)}"></button>`)
    }
    summary.textContent = `${total} ${total === 1 ? 'contribution' : 'contributions'} · ${active} active ${active === 1 ? 'day' : 'days'}`
    const monthHeaders = new Map(months.map(item => [item.column, item.label]))
    const weekCount = Math.ceil(cells.length / 7)
    display.innerHTML = `<div class="profile-calendar-scroll"><div class="profile-calendar-chart ${fullYear ? 'profile-calendar-year' : ''}">
      <div class="profile-calendar-months" aria-hidden="true">${Array.from({length:weekCount}, (_, index) =>
        `<span>${safe(monthHeaders.get(index + 1))}</span>`).join('')}</div>
      <div class="profile-calendar-weekdays" aria-hidden="true"><span>Mon</span><span>Wed</span><span>Fri</span><span>Sun</span></div>
      <div class="profile-calendar-grid" role="group" aria-label="Activity by day">${cells.join('')}</div></div></div>
      <div class="profile-calendar-footer"><p class="profile-calendar-detail muted" aria-live="polite">No days in this period yet.</p>
      <div class="profile-calendar-key" aria-label="Activity scale from less to more">Less ${[0,1,2,3,4].map(level => `<i data-level="${level}"></i>`).join('')} More</div></div>`
    display.removeAttribute('aria-busy')
    const buttons = [...display.querySelectorAll('.profile-day')]
    if (buttons.length) details(buttons.at(-1))
    display.querySelector('.profile-calendar-grid').addEventListener('focusin', event => {
      if (event.target.matches('.profile-day')) details(event.target)
    })
    display.querySelector('.profile-calendar-grid').addEventListener('keydown', event => {
      const delta = { ArrowUp:-1, ArrowDown:1, ArrowLeft:-7, ArrowRight:7 }[event.key]
      if (!delta || !event.target.matches('.profile-day')) return
      event.preventDefault()
      buttons[Math.max(0, Math.min(buttons.length - 1, buttons.indexOf(event.target) + delta))]?.focus()
    })
  }
  panel.addEventListener('change', render)
  render()
}

async function studentProfile() {
  const id = params.get('id') || session.profile.id
  const own = id === session.profile.id
  const [{ student }, { connections }, git] = await Promise.all([api('people/' + part(id)), api('connections'), api('git-lab/badges/' + part(id)).catch(() => ({ badges: [] }))])
  const relation = connections.find(connection => connection.id === student.id)
  const topics = profileTopics(student)
  const links = [['github','GitHub'],['linkedin','LinkedIn'],['portfolio','Portfolio']].filter(([key]) => student[key])
  show(`<div class="student-profile"><header class="profile-header">
    <div class="profile-cover">${student.cover ? `<img src="${safe(student.cover)}" alt="">` : ''}</div>
    <div class="profile-identity">${avatar(student)}<div class="profile-name"><h1>${safe(student.name)}</h1>
      <p>${[student.college, student.branch, student.year].map(safe).join(' · ')}</p>
      ${student.availability ? `<span class="badge">${safe(student.availability)}</span>` : ''}</div>
      <div class="actions">${own ? `<a class="button primary" href="/?page=edit">${profileIcon('edit')} Edit profile</a>` : connectionActions(student, relation)}
      ${!own && relation?.status === 'accepted' ? `<a class="button" href="/?page=messages&id=${part(student.id)}">Message</a>` : ''}</div>
    </div>
    ${links.length ? `<div class="profile-links actions">${links.map(([key,label]) => `<a class="button" href="${safe(student[key])}" target="_blank" rel="noopener noreferrer">${profileIcon(key)} ${label} ${profileIcon('external')}</a>`).join('')}</div>` : ''}
    </header>
    <div class="profile-content">
      <section class="panel profile-activity" id="profile-activity"><div class="heading"><div><h2>${profileIcon('calendar')} Activity calendar</h2>
        <p class="muted">Posts and comments shared with all members · UTC</p></div>
        <div class="actions profile-calendar-controls"><label>Period<select name="activity-month"></select></label>
          <label>Year<select name="activity-year"></select></label></div></div>
        <p class="profile-activity-summary muted" role="status"></p><div class="profile-calendar-result"></div></section>
      <div class="profile-columns">
        <div class="stack"><section class="panel"><h2>About</h2><p class="preserve">${safe(student.bio || 'No bio added yet.')}</p></section>
          ${git.badges.length ? `<section class="panel profile-git"><h2>Git Lab</h2><p class="muted">${git.xp} XP · ${git.badges.length} badge${git.badges.length === 1 ? '' : 's'}</p><ul class="profile-git-badges">${git.badges.map(badge => `<li><span aria-hidden="true">${badge.emoji}</span>${safe(badge.title)}</li>`).join('')}</ul></section>` : ''}
          ${[['experience','Project experience'],['achievements','Achievements']].filter(([key]) => student[key]).map(([key,label]) =>
            `<section class="panel"><h2>${label}</h2><p class="preserve">${safe(student[key])}</p></section>`).join('')}</div>
        <section class="panel profile-topics"><h2>Skills &amp; interests</h2>
          ${topics.size ? [...topics].map(([label, tags]) => `<div><h3>${safe(label)}</h3><div class="chips">${tags.map(tag => `<span class="badge">${safe(tag)}</span>`).join('')}</div></div>`).join('') :
          '<p class="muted">No skills or interests added yet.</p>'}</section>
      </div>
    </div></div>`)
  profileCalendar(student.id)
}
async function accountPage() {
  show(`<section class="hero"><h1>Account</h1><p>Your data, your choice. <a href="/privacy.html">Read how Campus Commons handles your data</a>.</p></section>
    <div class="stack">
      <section class="panel account-row"><div><h2>Download my data</h2>
        <p class="muted">A file with your profile, posts, comments, messages you sent, connections, teams, applications and notifications.</p></div>
        <a class="button" href="/api/account/export" download>Download (.json)</a></section>
      <section class="panel account-row danger-zone"><div><h2>Delete my account</h2>
        <p class="muted">Permanently erases your profile, posts, comments, messages, photos, connections and applications, and signs you out everywhere.
        Things other students rely on, like tasks you added to a team, stay but show as “Deleted student”. If you lead a team with other members, hand it over first.</p></div>
        <button class="danger" id="delete-account">Delete account</button></section>
    </div>`)
  app.querySelector('#delete-account').addEventListener('click', () => {
    openDialog('Delete your account?', `<form class="stack"><p>This cannot be undone. Download your data first if you want a copy.</p>
      <label>Type <b>DELETE</b> to confirm<input name="confirm" autocomplete="off" required pattern="DELETE"></label>
      <div><button class="danger">Permanently delete my account</button></div><p class="error" role="alert"></p></form>`)
    submit(modal.querySelector('form'), async form => {
      await api('account/delete', 'POST', { confirm: form.get('confirm') })
      location.replace('/?deleted=1')
    })
  })
}

let moderationBound = false
async function moderation() {
  const { reports, suspended } = await api('moderation')
  const when = value => new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
  show(`<section class="hero"><h1>Moderation</h1><p>Review reported posts and messages. Removing content hides it for everyone; suspending also signs the author out and blocks sign-in.</p></section>
    <div class="stat-grid mod-stats"><article class="panel stat"><span class="stat-value">${reports.length}</span><span class="stat-label">Open reports</span></article>
      <article class="panel stat"><span class="stat-value">${suspended.length}</span><span class="stat-label">Suspended accounts</span></article></div>
    <h2 class="mod-heading">Report queue</h2>
    ${reports.length ? `<div class="stack">${reports.map(report => `<article class="panel mod-card">
      <div class="mod-meta"><span class="badge">${report.kind === 'post' ? 'Feed post' : 'Message'}</span>
        <span class="mod-count${report.reports > 1 ? ' is-hot' : ''}">${report.reports} ${report.reports === 1 ? 'report' : 'reports'}</span>
        <span class="muted">by <a href="/?page=profile&id=${part(report.author)}">${safe(report.author_name)}</a>${report.author_suspended ? ' · <b>suspended</b>' : ''} · ${safe(when(report.last_report))}</span></div>
      <blockquote class="mod-content preserve">${safe(report.body || (report.attachment ? '[image]' : '[empty]'))}</blockquote>
      <div class="chips">${[...new Set(report.reasons)].map(reason => `<span class="badge badge-muted">${safe(reason)}</span>`).join('')}</div>
      <div class="actions"><button data-mod="dismiss" data-kind="${report.kind}" data-id="${safe(report.id)}">Dismiss</button>
        <button data-mod="remove" data-kind="${report.kind}" data-id="${safe(report.id)}">Remove content</button>
        <button class="danger" data-mod="suspend" data-kind="${report.kind}" data-id="${safe(report.id)}" data-name="${safe(report.author_name)}">Remove & suspend author</button></div></article>`).join('')}</div>`
      : '<section class="empty-state"><h2>All clear</h2><p class="muted">There are no open reports right now.</p></section>'}
    ${suspended.length ? `<h2 class="mod-heading">Suspended accounts</h2><div class="network-grid">${suspended.map(user => `<article class="network-card">
      <div><strong>${safe(user.name)}</strong><p class="muted">${safe(user.suspension_reason || '')} · ${safe(when(user.suspended_at))}</p></div>
      <div class="actions"><button data-unsuspend="${safe(user.id)}">Lift suspension</button></div></article>`).join('')}</div>` : ''}`)
  if (moderationBound) return
  moderationBound = true
  app.addEventListener('click', async event => {
    const control = event.target.closest('[data-mod], [data-unsuspend]')
    if (!control || control.disabled || page !== 'moderation') return
    if (control.dataset.unsuspend) {
      control.disabled = true
      try { await api('moderation/users/' + part(control.dataset.unsuspend), 'POST', { action: 'unsuspend' }); await moderation(); notify('Suspension lifted.') }
      catch (error) { notify(error.message); control.disabled = false }
      return
    }
    const run = async reason => {
      await api(`moderation/${control.dataset.kind}/${part(control.dataset.id)}`, 'POST', { action: control.dataset.mod, reason })
      await moderation()
      notify({ dismiss: 'Report dismissed.', remove: 'Content removed.', suspend: 'Content removed and author suspended.' }[control.dataset.mod])
    }
    if (control.dataset.mod === 'suspend') {
      openDialog('Suspend ' + control.dataset.name, `<form class="stack"><p>This removes the content, signs ${safe(control.dataset.name)} out everywhere and blocks sign-in until you lift it.</p>
        <label>Reason (shown in your records)<input name="reason" maxlength="300" value="Community guidelines" required></label>
        <div><button class="danger">Suspend account</button></div><p class="error" role="alert"></p></form>`)
      submit(modal.querySelector('form'), async form => { await run(form.get('reason')); modal.close() })
      return
    }
    control.disabled = true
    try { await run() } catch (error) { notify(error.message); control.disabled = false }
  })
}

async function network() {
  const { connections } = await api('connections')
  const me = session.profile.id
  const tabs = [
    ['connections', 'Connections', item => item.status === 'accepted', 'No connections yet', 'Find students who share your skills and interests, then send them a request.'],
    ['requests', 'Requests', item => item.status === 'pending' && item.sender !== me, 'No pending requests', 'When someone wants to connect with you, it shows up here.'],
    ['sent', 'Sent', item => item.status === 'pending' && item.sender === me, 'No sent requests', 'Requests you send stay here until the other student responds.'],
  ]
  const counts = Object.fromEntries(tabs.map(([key, , filter]) => [key, connections.filter(filter).length]))
  const view = tabs.some(([key]) => key === params.get('view')) ? params.get('view') : counts.requests ? 'requests' : 'connections'
  const [, , filter, emptyTitle, emptyText] = tabs.find(([key]) => key === view)
  const list = connections.filter(filter)
  const initials = name => String(name || '?').trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase()
  show(`<section class="hero"><h1>My network</h1><p>Manage your requests and keep track of your student connections.</p></section>
    <nav class="subnav" aria-label="Network">${tabs.map(([key, label]) => `<a class="button" href="/?page=network&view=${key}" ${key === view ? 'aria-current="page"' : ''}>
      ${label}${counts[key] ? ` <span class="count-pill${key === 'requests' ? ' is-alert' : ''}">${counts[key]}</span>` : ''}</a>`).join('')}</nav>
    ${list.length ? `<div class="network-grid">${list.map(student => `<article class="network-card">
      <a class="network-person" href="/?page=profile&id=${part(student.id)}"><span class="avatar network-avatar" aria-hidden="true">${safe(initials(student.name))}</span>
        <span><strong>${safe(student.name)}</strong><small>${safe(student.college)}</small></span></a>
      <div class="actions">${view === 'connections' ? `<a class="button primary" href="/?page=messages&id=${part(student.id)}&kind=direct">Message</a>` : ''}
        ${connectionActions(student, student)}</div></article>`).join('')}</div>`
      : `<section class="empty-state"><h2>${emptyTitle}</h2><p class="muted">${emptyText}</p><a class="button primary" href="/?page=people">Discover students</a></section>`}`)
}

app.addEventListener('click', async event => {
  const button = event.target.closest('[data-action]')
  if (!button || button.disabled) return
  const { action, id } = button.dataset
  button.disabled = true
  try {
    if (action === 'compose') await compose()
    if (action === 'comments') await comments(id)
    if (['edit-post', 'delete-post'].includes(action)) managePost(action, button, id)
    if (['like', 'save'].includes(action)) {
      await api(`posts/${part(id)}/${action}`, button.getAttribute('aria-pressed') === 'true' ? 'DELETE' : 'PUT')
      await feed()
      app.querySelector(`[data-action="${action}"][data-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true })
    }
    if (action === 'report-post') {
      openDialog('Report post', `<form class="stack"><p class="muted">Moderators will review this post. The author is not told who reported it.</p>
        <label>Reason<select name="reason" required><option value="">Choose a reason</option>${['Spam or scam', 'Harassment or bullying', 'Hate speech', 'Inappropriate content', 'Misinformation', 'Other']
          .map(reason => `<option>${reason}</option>`).join('')}</select></label>
        <div><button class="primary">Submit report</button></div><p class="error" role="alert"></p></form>`)
      submit(modal.querySelector('form'), async form => {
        await api(`posts/${part(id)}/report`, 'POST', { reason: form.get('reason') })
        modal.close()
        notify('Thanks — a moderator will review it.')
      })
    }
    if (action === 'disconnect') {
      if (!confirm(`Remove ${button.dataset.name || 'this student'} from your connections? You won't be able to message each other until you reconnect.`)) return
      await api('connections/' + part(id), 'DELETE')
      await (page === 'network' ? network() : studentProfile())
      notify('Connection removed.')
    }
    if (['request', 'accepted', 'declined'].includes(action)) {
      await api('connections/' + part(id), 'POST', { decision: action })
      await (page === 'network' ? network() : studentProfile())
      notify({request:'Connection request sent.',accepted:'Connection accepted.',declined:'Connection declined.'}[action])
    }
  } catch (error) { notify(error.message) }
  finally { button.disabled = false }
})

// The free server sleeps and restarts now and then. Instead of failing, show a friendly screen and retry.
async function loadSession() {
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch('/api/session', { cache: 'no-store' })
      if (response.status >= 500) throw new Error('unavailable')
      return await response.json()
    } catch {
      if (attempt === 0) {
        app.innerHTML = `<div class="waking" role="status"><span class="loading-spinner" aria-hidden="true"></span>
          <h1>Waking up Campus Commons…</h1><p class="muted">This can take up to a minute after a quiet period or an update. We'll connect automatically.</p></div>`
        document.body.classList.remove('app-starting')
      }
      if (attempt >= 20) throw new Error('Campus Commons is taking too long to respond. Check your internet connection and reload the page.')
      await new Promise(resolve => setTimeout(resolve, Math.min(1500 * 1.4 ** attempt, 6000)))
    }
  }
}

setTimeout(installBanner, 2500)
try {
  session = await loadSession()
  if (!session.signedIn) {
    document.body.classList.add('public-theme')
    app.classList.add('welcome')
    if (params.get('deleted') === '1') setTimeout(() => notify('Your account has been deleted.'), 300)
    const joinHref = session.signupOpen === false ? signIn : '/account/sign-up'
    const joinLabel = session.signupOpen === false ? 'Sign in' : 'Create a student account'
    nav.innerHTML = `<div class="lp-links"><a href="#features">Features</a><a href="#how">How it works</a></div>
      <a href="${signIn}" target="_top">Sign in</a>${session.signupOpen === false ? '' : '<a class="button primary lp-nav-cta" href="/account/sign-up">Get started</a>'}`
    show(`<section class="lp-hero"><div class="lp-inner lp-hero-grid">
      <div class="lp-copy">
        <p class="lp-eyebrow"><span></span>Open to students from any college</p>
        <h1>Find your next <em>collaborator.</em></h1>
        <p class="lp-intro">Meet students by skill and interest, form teams for hackathons and projects, and build together in private workspaces with chat, tasks and files.</p>
        <div class="lp-ctas"><a class="button primary" href="${joinHref}">${joinLabel}</a><a class="button" href="#how">See how it works</a></div>
        ${session.signupOpen === false ? '<p class="muted landing-signup-note">New accounts are paused during the pilot.</p>' : ''}
        <ul class="lp-trust"><li>Free for students</li><li>Campus-verified profiles</li><li>Private team workspaces</li></ul>
      </div>
      <div class="lp-stage" aria-hidden="true">
        <div class="lp-card lp-post"><div class="lp-person"><span class="lp-avatar">AR</span><div><strong>Aisha R.</strong><small>CSE · 3rd year</small></div></div>
          <span class="lp-badge">Looking for team</span><p>Building an AI study planner for the Smart India Hackathon. Need a React dev and a designer.</p>
          <div class="lp-chips"><span>React</span><span>Figma</span><span>Python</span></div></div>
        <div class="lp-card lp-match"><small class="lp-kicker">Suggested teammate</small><div class="lp-person"><span class="lp-avatar lp-avatar-solid">DK</span><div><strong>Dev K.</strong><small>React · Node.js</small></div></div>
          <div class="lp-meter"><i></i></div><small>Strong skill match for your project</small></div>
        <div class="lp-card lp-chat"><small>Team chat</small><p>Kickoff call at 6? I’ll share the repo 🚀</p></div>
      </div>
    </div></section>
    <section class="lp-section lp-features" id="features"><div class="lp-inner">
      <header class="lp-heading lp-center"><p class="lp-kicker">Everything your team needs</p><h2>From first hello to final demo</h2>
        <p>One place to meet collaborators, form a team and ship the project.</p></header>
      <div class="lp-grid"><article class="lp-feature"><span class="lp-icon"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg></span><h3>Discover by skill</h3><p>Search students across colleges by technologies, interests, experience and availability.</p></article><article class="lp-feature"><span class="lp-icon"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18"/></svg></span><h3>Smart matching</h3><p>Describe your project and get teammates ranked by how well their skills fill your gaps.</p></article><article class="lp-feature"><span class="lp-icon"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 9h18M9 21V9"/></svg></span><h3>Private workspaces</h3><p>Every team gets chat channels, tasks, files and meetings in one private space.</p></article><article class="lp-feature"><span class="lp-icon"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 21V4M4 4h12l-2 4 2 4H4"/></svg></span><h3>Hackathons</h3><p>Create events, recruit for open roles and manage team capacity and invitations.</p></article><article class="lp-feature"><span class="lp-icon"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18"/></svg></span><h3>Opportunities</h3><p>Internships and programs matched to your profile, with deadline reminders.</p></article><article class="lp-feature"><span class="lp-icon"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg></span><h3>Direct messages</h3><p>Connect with students and keep conversations going in real time.</p></article></div>
    </div></section>
    <section class="lp-section" id="how"><div class="lp-inner">
      <header class="lp-heading"><p class="lp-kicker">How it works</p><h2>Three steps to your team</h2></header>
      <ol class="lp-steps"><li><span class="lp-step-num">01</span><h3>Build your profile</h3><p>Add your skills, interests and what you want to work on.</p></li><li><span class="lp-step-num">02</span><h3>Find your people</h3><p>Discover students, browse team posts or let matching suggest teammates.</p></li><li><span class="lp-step-num">03</span><h3>Ship together</h3><p>Move into a private workspace with chat, tasks, files and meetings.</p></li></ol>
    </div></section>
    <section class="lp-section lp-cta-wrap"><div class="lp-inner"><div class="lp-cta">
      <h2>Your next project starts with the right people.</h2>
      <p>Join Campus Commons free with your student email.</p>
      <a class="button" href="${joinHref}">${joinLabel}</a>
    </div></div></section>
    <footer class="lp-footer"><div class="lp-inner"><span>© 2026 Campus Commons · Built by students, for students</span>
      <nav aria-label="Account"><a href="/privacy.html">Privacy</a><a href="${signIn}">Sign in</a><a href="/account/sign-up">Create account</a><a href="/account/recover">Recover account</a></nav></div></footer>`)
  } else {
    realtime = session.profile && session.realtime
      ? import('/vendor/socket.io.js').then(({ io }) => io(session.socketOrigin || undefined, {
          transports: ['websocket'],
          auth: callback => api('socket-ticket').then(callback).catch(() => callback({})),
        })).catch(() => null)
      : Promise.resolve(null)
    if (session.profile) {
      if (page === 'messages' || (page === 'team' && params.has('view'))) document.body.classList.add('app-opening-chat')
      document.body.classList.add('workspace')
      workspaceNavigation()
      // Several realtime events can arrive together; coalesce them into one badge refresh.
      let countsTimer
      const scheduleCounts = () => { clearTimeout(countsTimer); countsTimer = setTimeout(updateCounts, 400) }
      const updateCounts = async () => {
        try {
          const counts = await api('badges')
          for (const [key, count] of [['notifications', counts.notifications], ['messages', counts.messages]]) {
            for (const badge of document.querySelectorAll(`#${key}-count, [data-count="${key}"]`)) {
              badge.textContent = count > 99 ? '99+' : count
              badge.hidden = !count
            }
          }
        } catch (error) { console.warn('Workspace counts unavailable.', error) }
      }
      updateCounts()
      realtime.then(socket => {
        socket?.on('workspace-update', type => {
          scheduleCounts()
          if (type === 'notification-digest') notify('Your daily summary is ready. Open Updates to see unread activity.')
        })
        socket?.on('connect', scheduleCounts)
      })
    }
    nav.innerHTML =
      `${session.platformOperator ? `<a href="/?page=operations" ${page === 'operations' ? 'aria-current="page"' : ''}>Background jobs</a>` : ''}
      <button type="button" id="install-app" class="install-app" ${installPrompt ? '' : 'hidden'}>Install app</button>
      <a href="/?page=ai-settings" ${page === 'ai-settings' ? 'aria-current="page"' : ''}>AI settings</a>
      <a href="/?page=account" ${page === 'account' ? 'aria-current="page"' : ''}>Account</a><a href="${signOut}" target="_top">Sign out</a>`
    const drawerAccount = document.querySelector('.nav-account')
    if (drawerAccount) {
      for (const item of nav.children) {
        const copy = item.cloneNode(true)
        copy.removeAttribute('id')
        drawerAccount.append(copy)
      }
    }
    for (const control of document.querySelectorAll('.install-app')) control.addEventListener('click', installApp)
    showPageSkeleton()
    document.body.classList.remove('app-starting')
    if (page === 'account') await accountPage()
    else if (page === 'moderation') await moderation()
    else if (page === 'operations') await operations()
    else if (page === 'ai-settings') await aiSettings()
    else if (!session.profile || page === 'edit') editProfile(session.profile)
    else if (page === 'profile') await studentProfile()
    else if (page === 'people') await people()
    else if (page === 'network') await network()
    else if (page === 'campuses') {
      const { campuses } = await import('/campuses-client.js')
      await campuses({app,params,show,api,safe,part,submit,openDialog,modal,notify})
    }
    else if (page === 'git-rush' || page === 'gitcraft') {
      const { gitRush } = await import('/rush-client.js')
      await gitRush({show,safe,api,notify,session})
    }
    else if (page === 'git-lab' || page === 'git-quest') {
      const { learn } = await import('/learn-client.js')
      await learn({params,show,safe,api,notify,session})
    }
    else if (page === 'pilot') {
      const { pilot } = await import('/pilot-client.js')
      await pilot({app,params,show,api,safe,part,submit,notify,operator:session.platformOperator})
    }
    else if (page === 'growth') {
      const { growth } = await import('/growth-client.js')
      await growth({app,params,show,api,safe,part,submit,openDialog,modal,notify})
    }
    else if (page === 'opportunities') {
      const { opportunities } = await import('/opportunities-client.js')
      await opportunities({app,params,show,api,safe,part,submit,openDialog,modal,notify,upload})
    }
    else if (['hackathons','projects','workspaces','team','messages','matching','notifications'].includes(page)) {
      const { collaboration } = await import('/collaboration-client.js')
      await collaboration({ app, params, page, show, api, safe, part, submit, openDialog, modal, notify, realtime, me: session.profile?.id, pushControls })
    }
    else await feed()
    if (session.profile && Object.hasOwn(navIcons, page)) {
      // The server keeps one activity row per feature per day, so send each feature once per day per tab.
      const feature = {saved:'feed',notifications:'messages'}[page] || page
      const seenKey = 'activity:' + new Date().toISOString().slice(0, 10) + ':' + feature
      if (!sessionStorage.getItem(seenKey)) {
        sessionStorage.setItem(seenKey, '1')
        api('pilot/activity', 'PUT', { feature }).catch(() => sessionStorage.removeItem(seenKey))
      }
    }
  }
} catch (error) { show(empty(error.message || 'Campus Commons could not load. Reload to try again.')) }

// The feed's "Start here" card can be hidden for good.
document.addEventListener('click', event => {
  if (!event.target.closest('.start-hide')) return
  localStorage.setItem('start-here', 'hidden')
  event.target.closest('.start-here')?.remove()
})
