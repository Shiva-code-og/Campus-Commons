// The public landing page: a dark, animated hero with a live product collage, then features, the Git Rush
// showcase, how it works, and a final call to action. Motion respects "reduce motion".
const ICON = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18"/>',
  board: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 9h18M9 21V9"/>',
  flag: '<path d="M4 21V4M4 4h12l-2 4 2 4H4"/>',
  case: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18"/>',
  chat: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/>',
  play: '<path d="M7 4l13 8-13 8z"/>',
}
const svg = name => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[name]}</svg>`
const WORDS = ['hackathon team', 'co-founder', 'study partner', 'project crew', 'collaborator']
const IDEAS = ['AI study planner', 'Campus air-quality sensors', 'Smart India Hackathon', 'Hostel energy dashboard', 'Placement prep bot', 'Open-source club', 'College fest app',
  'Robotics team', 'Startup weekend', 'ML research group', 'Alumni mentor finder', 'Lost & found for campus']

export function renderLanding({ show, joinHref, joinLabel, signupOpen, signIn }) {
  const ideas = IDEAS.map(text => `<span>${text}</span>`).join('')
  show(`<section class="lx-hero">
    <div class="lx-aurora" aria-hidden="true"><i></i><i></i><i></i></div>
    <div class="lx-grid-bg" aria-hidden="true"></div>
    <div class="lp-inner lx-hero-grid">
      <div class="lx-copy">
        <a class="lx-pill" href="${joinHref}"><span class="lx-dot"></span>New: learn Git by playing <b>Git Rush</b><span aria-hidden="true">→</span></a>
        <h1><span class="lx-nowrap">Find your next</span><br><span class="lx-rotator"><span class="lx-word" id="lx-word">${WORDS[0]}</span></span><br>on campus.</h1>
        <p class="lx-lead">Meet students by skill, team up for hackathons and projects, build together in private workspaces, and level up with games that teach real developer skills.</p>
        <div class="lx-ctas"><a class="lx-btn lx-btn-glow" href="${joinHref}">${joinLabel} <span aria-hidden="true">→</span></a><a class="lx-btn lx-btn-glass" href="#features">Explore features</a></div>
        ${signupOpen === false ? '<p class="lx-note">New accounts are paused during the pilot.</p>' : ''}
        <ul class="lx-proof"><li>Free for every student</li><li>Any college</li><li>Built by students</li></ul>
      </div>
      <div class="lx-visual" id="lx-visual" aria-hidden="true">
        <div class="lx-shot"><img src="/landing/rush-build.webp" alt="" width="1698" height="1290"><span class="lx-shot-tag"><i></i>Git Rush · runs in your browser</span></div>
        <div class="lx-float lx-f1"><span class="lx-ava">AR</span><div><b>Aisha R.</b><small>CSE · 3rd year · Looking for a React dev</small></div></div>
        <div class="lx-float lx-f2"><small>Teammate match</small><div class="lx-match"><span class="lx-ava lx-ava-solid">DK</span><b>Dev K.</b><em>92%</em></div><div class="lx-bar"><i></i></div></div>
        <div class="lx-float lx-f3"><small>#hackathon-team</small><p>Kickoff at 6? I'll share the repo 🚀</p><span class="lx-typing"><i></i><i></i><i></i></span></div>
        <div class="lx-float lx-f4">🏆 <b>You win the race!</b></div>
      </div>
    </div>
    <div class="lx-marquee" aria-hidden="true"><div>${ideas}${ideas}</div></div>
  </section>

  <section class="lx-section lx-features" id="features"><div class="lp-inner">
    <header class="lx-heading lx-reveal"><p class="lx-kicker">Everything in one place</p><h2>From first hello to <span class="lx-grad">final demo</span></h2>
      <p>One home to meet collaborators, form a team, learn the tools and ship the project.</p></header>
    <div class="lx-bento">
      <article class="lx-tile lx-span2 lx-reveal"><span class="lx-icon">${svg('search')}</span><h3>Discover by skill</h3><p>Search students across colleges by technologies, interests, experience and availability.</p>
        <div class="lx-mock lx-search"><div class="lx-input">React<span></span></div>
          <div class="lx-row"><span class="lx-ava">MI</span><b>Meera I.</b><em>React</em><em>Figma</em></div>
          <div class="lx-row"><span class="lx-ava">RN</span><b>Rahul N.</b><em>React</em><em>Node</em></div>
          <div class="lx-row"><span class="lx-ava">SK</span><b>Sana K.</b><em>React</em><em>IoT</em></div></div></article>
      <article class="lx-tile lx-reveal"><span class="lx-icon">${svg('spark')}</span><h3>Smart matching</h3><p>Describe your project; get teammates ranked by the skills you're missing.</p>
        <div class="lx-ring"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="50"/><circle class="lx-ring-fill" cx="60" cy="60" r="50"/></svg><b>92%</b></div></article>
      <article class="lx-tile lx-reveal"><span class="lx-icon">${svg('board')}</span><h3>Private workspaces</h3><p>Chat channels, tasks, files and meetings for every team.</p>
        <div class="lx-mock lx-kanban"><div><small>To do</small><i></i><i></i></div><div><small>Doing</small><i class="hot"></i></div><div><small>Done</small><i class="ok"></i><i class="ok"></i></div></div></article>
      <article class="lx-tile lx-span2 lx-dark lx-reveal" id="learn"><div class="lx-learn">
        <div><span class="lx-icon lx-icon-amber">${svg('play')}</span><h3>Learn Git by playing</h3>
          <p>Git Rush: build each command piece by piece, then run through the right door before the wall reaches you. Real Git behaviour, eight levels, and online races against friends.</p>
          <ul class="lx-ticks"><li>Commands explained as you play</li><li>Race a friend with a code</li><li>Works on phones too</li></ul></div>
        <img src="/landing/rush-wall.webp" alt="Git Rush: a runner on a stone bridge over lava, heading to a wall with four command doors" width="1698" height="1290" loading="lazy"></div></article>
      <article class="lx-tile lx-reveal"><span class="lx-icon">${svg('flag')}</span><h3>Hackathons</h3><p>Create events, recruit for open roles, manage invitations.</p></article>
      <article class="lx-tile lx-reveal"><span class="lx-icon">${svg('case')}</span><h3>Opportunities</h3><p>Internships and programs matched to your profile, with reminders.</p></article>
      <article class="lx-tile lx-reveal"><span class="lx-icon">${svg('chat')}</span><h3>Messages</h3><p>Connect with students and keep conversations going in real time.</p></article>
    </div>
  </div></section>

  <section class="lx-section lx-how" id="how"><div class="lp-inner">
    <header class="lx-heading lx-reveal"><p class="lx-kicker">How it works</p><h2>Three steps to your team</h2></header>
    <ol class="lx-steps">
      <li class="lx-reveal"><span>1</span><h3>Build your profile</h3><p>Add your skills, interests and what you want to work on.</p></li>
      <li class="lx-reveal"><span>2</span><h3>Find your people</h3><p>Discover students, browse team posts, or let matching suggest teammates.</p></li>
      <li class="lx-reveal"><span>3</span><h3>Ship together</h3><p>Move into a private workspace with chat, tasks, files and meetings.</p></li>
    </ol>
  </div></section>

  <section class="lx-section lx-final"><div class="lp-inner"><div class="lx-cta lx-reveal">
    <div class="lx-aurora lx-aurora-small" aria-hidden="true"><i></i><i></i></div>
    <h2>Your next project starts with the right people.</h2>
    <p>Join Campus Commons free with your student email.</p>
    <a class="lx-btn lx-btn-light" href="${joinHref}">${joinLabel} <span aria-hidden="true">→</span></a>
  </div></div></section>
  <footer class="lp-footer"><div class="lp-inner"><span>© 2026 Campus Commons · Built by students, for students</span>
    <nav aria-label="Account"><a href="/privacy.html">Privacy</a><a href="${signIn}">Sign in</a><a href="/account/sign-up">Create account</a><a href="/account/recover">Recover account</a></nav></div></footer>`)

  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  // Rotating word in the headline.
  const word = document.getElementById('lx-word')
  let index = 0, rotator = null
  if (word && !calm) rotator = setInterval(() => {
    if (!word.isConnected) return clearInterval(rotator)
    word.classList.add('is-out')
    setTimeout(() => { index = (index + 1) % WORDS.length; word.textContent = WORDS[index]; word.classList.remove('is-out'); word.classList.add('is-in'); setTimeout(() => word.classList.remove('is-in'), 450) }, 300)
  }, 2400)
  // The product collage tilts gently toward the pointer.
  const visual = document.getElementById('lx-visual')
  if (visual && !calm && matchMedia('(pointer: fine)').matches) {
    const hero = visual.closest('.lx-hero')
    hero.addEventListener('pointermove', event => {
      const r = hero.getBoundingClientRect()
      visual.style.setProperty('--mx', ((event.clientX - r.left) / r.width - .5).toFixed(3))
      visual.style.setProperty('--my', ((event.clientY - r.top) / r.height - .5).toFixed(3))
    })
    hero.addEventListener('pointerleave', () => { visual.style.setProperty('--mx', 0); visual.style.setProperty('--my', 0) })
  }
  // Sections rise in as they scroll into view.
  const items = document.querySelectorAll('.lx-reveal')
  if (calm || !('IntersectionObserver' in window)) items.forEach(item => item.classList.add('is-in'))
  else {
    const seen = new IntersectionObserver(entries => entries.forEach(entry => { if (entry.isIntersecting) { entry.target.classList.add('is-in'); seen.unobserve(entry.target) } }), { threshold: .12 })
    items.forEach((item, i) => { item.style.setProperty('--delay', `${(i % 4) * 70}ms`); seen.observe(item) })
  }
}
