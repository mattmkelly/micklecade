// Jelly Galaxy: build a solar system with real gravity, then zoom in to squish a planet's jelly world.
// Screens: title (a live demo system behind glass menus) -> SPACE (sandbox) / STAR SCHOOL (missions)
// -> JELLY (one planet's raymarched world, jelly.js). Physics in physics.js, sound in audio.js.
(function () {
  'use strict';
  const P = window.GalaxyPhys, JW = window.JellyWorld, AU = window.GalaxyAudio;
  const W = 480, H = 270;
  const stage = document.getElementById('stage');
  const cvSpace = document.getElementById('space'), cvJelly = document.getElementById('jelly'), cvOver = document.getElementById('over');
  const ui = document.getElementById('ui'), flashEl = document.getElementById('flash');
  const ctx = HiRes.setup(cvSpace, W, H, null, { maxScale: 3 });
  const octx = HiRes.setup(cvOver, W, H, null, { maxScale: 3 });
  const isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
  if (isTouch) document.documentElement.classList.add('fast');      // backdrop blur is slow on tablets
  JW.init(cvJelly, isTouch ? 1 : 0);

  // ---------- save (nothing important: Amazon Kids wipes it anyway) ----------
  const SAVE_KEY = 'jellyGalaxy.save';
  let save = { stars: {}, learned: [], helper: true, read: false, trails: true };
  try { Object.assign(save, JSON.parse(localStorage.getItem(SAVE_KEY) || '{}')); } catch (e) { /* storage can be off */ }
  function store() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* storage can be off */ } }

  // ---------- state ----------
  const S = {
    screen: 'title', bodies: [], tool: 'planet', kinds: { star: 'sun', planet: 'rocky' }, paused: false, speed: 1,
    cam: { x: 0, y: 0, zoom: 0.75 }, camGoal: null, aim: null, grab: null, parts: [], pops: [], shake: 0,
    mission: null, demo: false, toast: null, toastQ: [], jellyFrom: null, cursor: { x: 240, y: 135, show: 0 },
    jellyTool: 'spin', time: 0, starsBg: [],
  };
  const SPEEDS = [0.5, 1, 2, 4];
  for (let i = 0; i < 170; i++) S.starsBg.push({ x: Math.random() * 2 - 1, y: Math.random() * 2 - 1, z: 0.15 + Math.random() * 0.85, tw: Math.random() * 6 });

  // ---------- world <-> screen ----------
  const toScreen = (x, y) => ({ x: W / 2 + (x - S.cam.x) * S.cam.zoom, y: H / 2 + (y - S.cam.y) * S.cam.zoom });
  const toWorld = (sx, sy) => ({ x: S.cam.x + (sx - W / 2) / S.cam.zoom, y: S.cam.y + (sy - H / 2) / S.cam.zoom });
  const VK = 2.4;   // speed per space-step of drag

  // ---------- Pip, the friendly guide ----------
  const PIP = '<svg class="pip" viewBox="0 0 64 64"><defs><radialGradient id="pg" cx=".35" cy=".3"><stop offset="0" stop-color="#e0fff6"/><stop offset="1" stop-color="#3fd6b0"/></radialGradient></defs>' +
    '<circle cx="32" cy="34" r="26" fill="rgba(200,240,255,.25)" stroke="#cfefff" stroke-width="2.5"/>' +
    '<path d="M14 42 Q14 18 32 18 Q50 18 50 42 Q46 50 32 50 Q18 50 14 42Z" fill="url(#pg)"/>' +
    '<ellipse cx="25" cy="33" rx="4.5" ry="5.5" fill="#fff"/><ellipse cx="39" cy="33" rx="4.5" ry="5.5" fill="#fff"/>' +
    '<circle cx="26" cy="34" r="2.6" fill="#1a1030"/><circle cx="40" cy="34" r="2.6" fill="#1a1030"/>' +
    '<path d="M27 42 Q32 46 37 42" stroke="#1a1030" stroke-width="2" fill="none" stroke-linecap="round"/>' +
    '<line x1="32" y1="8" x2="32" y2="2" stroke="#cfefff" stroke-width="2"/><circle cx="32" cy="2" r="2.5" fill="#ffd34d"/>' +
    '<ellipse cx="20" cy="22" rx="5" ry="3" fill="rgba(255,255,255,.5)" transform="rotate(-30 20 22)"/></svg>';

  // ---------- learn moments ----------
  const FACTS = {
    pull: { t: 'GRAVITY PULLS!', p: 'Everything pulls on everything else. Big heavy stars pull the hardest, so things fall toward them.' },
    fall: { t: 'GOBBLED UP!', p: 'With no sideways push, gravity just pulls a planet straight in. Planets need to move sideways, fast, to keep missing the star. That is an orbit!' },
    orbit: { t: 'ONE WHOLE YEAR!', p: 'That planet went all the way around its star. One trip around is one YEAR for that planet. Earth takes 365 days.' },
    ellipse: { t: 'ORBITS ARE OVALS!', p: 'Most orbits are not perfect circles. They are stretched ovals called ELLIPSES. Push a bit faster or slower than the green dot and the oval gets longer.' },
    fast: { t: 'FASTER WHEN CLOSER!', p: 'Watch: near the star the planet zooms, far away it slows down. Gravity speeds it up as it falls in and slows it down as it climbs back out.' },
    escape: { t: 'ESCAPE VELOCITY!', p: 'It was going so fast that gravity could never pull it back. That speed is called ESCAPE VELOCITY. It is past the dashed ring when you aim.' },
    moon: { t: 'A MOON!', p: 'Moons orbit planets while the planets orbit the star. Moons have to stay close, or the star tugs them away.' },
    crash: { t: 'CRASH!', p: 'When things crash, their push (MOMENTUM) adds together. The planet keeps the rock and gets a new crater. Tap the planet to see it!' },
    smash: { t: 'BIG SMASH!', p: 'Two planets crashed and became one bigger planet. Scientists think our Moon was made by a crash like this!' },
    binary: { t: 'TWO SUNS!', p: 'Lots of real stars come in pairs that orbit each other. A planet there could see two sunsets!' },
    hole: { t: 'BLACK HOLE!', p: 'A black hole squeezes so much stuff into such a tiny space that not even light can escape once it gets too close.' },
    jelly: { t: 'A JELLY WORLD!', p: 'Gravity pulls everything toward the middle of the planet, so down is always toward the ground, wherever you stand.' },
  };
  function learn(id, force) {
    if (S.demo) return;
    const known = save.learned.includes(id);
    if (known && !force) return;
    if (!known) { save.learned.push(id); store(); }
    if (S.toast && S.toast.id === id) return;
    if (S.toastQ.some((q) => q.id === id)) return;
    S.toastQ.push({ id, ...FACTS[id] });
    if (!S.toast) nextToast();
  }
  function nextToast() {
    S.toast = S.toastQ.shift() || null;
    renderToast();
    if (S.toast) { AU.sfx('learn'); S.toast.until = S.time + 11; if (save.read) say(S.toast.t + '. ' + S.toast.p); }
  }
  function say(t) { if (window.MickleVoice && MickleVoice.can) { MickleVoice.cancel(); MickleVoice.speak(t.replace(/[A-Z]{2,}/g, (w) => w.toLowerCase())); } }
  let toastEl = null;
  function renderToast() {
    if (toastEl) { toastEl.remove(); toastEl = null; }
    if (!S.toast) return;
    toastEl = document.createElement('div');
    toastEl.className = 'toast glass';
    toastEl.innerHTML = PIP + '<div class="tx"><b>' + S.toast.t + '</b><p>' + S.toast.p + '</p></div><div class="col">' +
      '<button class="btn small" data-act="say">🔊</button><button class="btn small primary" data-act="toastok">OK</button></div>';
    ui.appendChild(toastEl);
  }

  // ---------- making things ----------
  // every planet and moon gets a made-up name; its age (in its own years) shows under the name
  const NAMES = ['ZOOBA', 'PLINK', 'MOOFY', 'GLORP', 'BIMBLE', 'ZINKO', 'WUMPUS', 'TUFFLE', 'QUIBBY', 'SPLOOT', 'NUBBIN', 'FIZZLE',
    'JUJU', 'BOPPO', 'KAZOO', 'WIBBLE', 'NOODLE', 'PIPPIN', 'ZORBLE', 'GUMDROP', 'SNORKEL', 'TWINKLE', 'BLOOP', 'DOODLE',
    'MUFFIN', 'ZAPPO', 'PUDDLE', 'WIGGLE', 'FLUMP', 'YOYO', 'BIBBO', 'CRUMPET', 'MARBLO', 'TOFFEE', 'SQUIDGE', 'BUBBA'];
  function nameFor(b) {
    if (b.title || (b.group !== 'planet' && b.group !== 'moon')) return;
    const used = new Set(S.bodies.map((c) => c.title));
    const free = NAMES.filter((n) => !used.has(n));
    b.title = free.length ? free[Math.floor(Math.random() * free.length)] : NAMES[b.id % NAMES.length] + ' ' + (Math.floor(b.id / NAMES.length) + 1);
  }
  function ageText(b) { const y = b.years || 0; return y === 0 ? 'BRAND NEW' : y === 1 ? '1 YEAR OLD' : y + ' YEARS OLD'; }
  function addBody(kind, x, y, vx, vy) {
    const b = P.makeBody(kind, x, y, vx, vy);
    nameFor(b);
    const h = P.hostOf(b, S.bodies); b.host = h ? h.id : null;   // who it orbits matters to the gravity (physics.js accel)
    S.bodies.push(b);
    if (b.group === 'star') {
      AU.sfx('star');
      if (S.bodies.filter((c) => c.group === 'star').length === 2) learn('binary');
      if (kind === 'hole') learn('hole');
    } else AU.sfx(b.group === 'small' ? 'fling' : 'place');
    return b;
  }
  function stars() { return S.bodies.filter((b) => b.group === 'star'); }
  function hostAt(x, y, m) { return P.hostOf({ x, y, m, r: 1 }, S.bodies); }

  // ready-made systems
  function circleAround(host, kind, dist, ang, dir) {
    const x = host.x + Math.cos(ang) * dist, y = host.y + Math.sin(ang) * dist;
    const v = P.circleVel(host, x, y, dir);
    return addBody(kind, x, y, v.vx, v.vy);
  }
  const PRESETS = {
    mini: { name: 'MINI SOLAR SYSTEM', blurb: 'A yellow star, four planets and a giant with a moon.', make() {
      const s = addBody('sun', 0, 0);
      circleAround(s, 'lava', 60, 0.5); circleAround(s, 'rocky', 115, 2.4); circleAround(s, 'ocean', 165, 4.1);
      const g = circleAround(s, 'giant', 290, 1.2); circleAround(g, 'moon', 22, 0);
      circleAround(s, 'ice', 440, 3.3);
    } },
    binary: { name: 'TWO SUNS', blurb: 'Two stars dancing round each other, and planets far out.', make() {
      const a = addBody('sun', -45, 0, 0, 0), b = addBody('red', 45, 0, 0, 0);
      // stars orbit their shared middle
      const M = a.m + b.m, d = 90, v = Math.sqrt(M / d);
      a.vy = -v * b.m / M; b.vy = v * a.m / M; a.x = -d * b.m / M; b.x = d * a.m / M;
      const fake = { x: 0, y: 0, vx: 0, vy: 0, m: M };
      [['rocky', 260, 0.3], ['ocean', 340, 3]].forEach(([k, r, an]) => { const x = Math.cos(an) * r, y = Math.sin(an) * r, vv = P.circleVel(fake, x, y); addBody(k, x, y, vv.vx, vv.vy); });
    } },
    hole: { name: 'BLACK HOLE', blurb: 'A black hole with a ring of rocks and a brave planet.', make() {
      const h = addBody('hole', 0, 0);
      for (let i = 0; i < 14; i++) circleAround(h, 'rock', 70 + Math.random() * 25, i / 14 * Math.PI * 2);
      circleAround(h, 'rocky', 170, 1); circleAround(h, 'ice', 260, 4);
    } },
    storm: { name: 'COMET STORM', blurb: 'Lots of comets swooping past the planets. Crash time!', make() {
      const s = addBody('sun', 0, 0);
      circleAround(s, 'rocky', 100, 0.3); circleAround(s, 'ocean', 175, 2.5); circleAround(s, 'giant', 310, 4.4);
      for (let i = 0; i < 8; i++) { const a = Math.random() * 6.28, r = 300 + Math.random() * 100, x = Math.cos(a) * r, y = Math.sin(a) * r, v = P.circleVel(s, x, y); addBody('comet', x, y, v.vx * 0.45, v.vy * 0.45); }
    } },
  };

  // ---------- Star School missions ----------
  // check(ev) gets events: { type: 'lap'|'fall'|'escape'|'crash'|'moonlap'|'jelly', body, ... }
  const MISSIONS = [
    { id: 'drop', name: 'LET IT GO', goal: 'Tap near the star to drop a planet with NO push. What happens?', tools: ['planet'], helper: false,
      setup() { addBody('sun', 0, 0); }, check: (e) => e.type === 'fall' && e.body.group === 'planet', fact: 'fall' },
    { id: 'orbit', name: 'AROUND WE GO', goal: 'Press, then drag SIDEWAYS to push a planet. Make it go all the way around!', tools: ['planet'], helper: false,
      setup() { addBody('sun', 0, 0); }, check: (e) => e.type === 'lap' && e.body.group === 'planet', fact: 'orbit' },
    { id: 'oval', name: 'OVAL ORBIT', goal: 'Make a long OVAL orbit: push a bit slower than the green dot.', tools: ['planet'], helper: false,
      setup() { addBody('sun', 0, 0); }, check: (e) => e.type === 'lap' && e.body.group === 'planet' && e.e >= 0.4, fact: 'ellipse' },
    { id: 'fast', name: 'NEAR AND FAR', goal: 'Where will this planet go FASTEST?', tools: [], predict: true,
      setup() { const s = addBody('sun', 0, 0); const b = addBody('ocean', 260, 0, 0, -0.55 * Math.sqrt(s.m / 260)); b.showSpeed = true; },
      check: (e) => e.type === 'lap', fact: 'fast' },
    { id: 'escape', name: 'BREAK FREE', goal: 'Push a planet so fast it ESCAPES the star: past the dashed ring!', tools: ['planet'], helper: false,
      setup() { addBody('sun', 0, 0); }, check: (e) => e.type === 'escape' && e.body.group === 'planet', fact: 'escape' },
    { id: 'moon', name: 'MAKE A MOON', goal: 'Put a MOON close to the giant planet so it goes all the way around it.', tools: ['moon'], helper: true,
      setup() { const s = addBody('sun', 0, 0); const g = circleAround(s, 'giant', 190, -0.3); g.m = 6e5; S.camGoal = { follow: g.id, zoom: 2.2 }; },
      check: (e) => e.type === 'moonlap', fact: 'moon' },
    { id: 'crash', name: 'SPACE CRASH', goal: 'Fling an ASTEROID or COMET to hit the planet. Then tap the planet!', tools: ['rock', 'comet'], helper: false,
      setup() { const s = addBody('sun', 0, 0); circleAround(s, 'rocky', 140, 2); }, check: (e) => e.type === 'crash', fact: 'crash' },
    { id: 'jelly', name: 'JELLY WORLD', goal: 'Dig a crater, squish up a hill and add a jelling!', tools: [], jelly: true,
      setup() { const s = addBody('sun', 0, 0); circleAround(s, 'rocky', 140, 2); }, check: (e) => e.type === 'jelly', fact: 'jelly' },
    { id: 'two', name: 'TWO SUNS', goal: 'Make a planet orbit BOTH stars. Start far out, and push sideways.', tools: ['planet'], helper: false,
      setup() { PRESETS.binary.make(); S.bodies = S.bodies.filter((b) => b.group === 'star'); S.cam.zoom = 0.5; S.camGoal = { zoom: 0.5 }; },
      check: (e) => e.type === 'binlap', fact: 'binary' },
    { id: 'smash', name: 'PLANET SMASH', goal: 'Crash a planet into another planet to make one bigger planet!', tools: ['planet'], helper: true,
      setup() { const s = addBody('sun', 0, 0); circleAround(s, 'ocean', 150, 0); }, check: (e) => e.type === 'smash', fact: 'smash' },
  ];

  function missionEvent(e) {
    const m = S.mission; if (!m || m.won) return;
    if (m.def.check(e)) winMission();
  }
  function winMission() {
    const m = S.mission; m.won = true;
    save.stars[m.def.id] = 1; store();
    AU.sfx('win'); burstScreen(240, 135, '#ffd34d', 40);
    setTimeout(() => { if (S.mission === m) showScreen('won'); }, m.def.id === 'jelly' ? 600 : 1300);
  }

  // ---------- simulation ----------
  let acc = 0;
  function simulate(dt) {
    acc += dt * S.speed;
    let n = 0;
    while (acc >= P.STEP && n < 40) {
      acc -= P.STEP; n++;
      P.step(S.bodies, P.STEP);
      const crashes = P.findCrashes(S.bodies);
      for (const c of crashes) crash(c);
    }
    if (n >= 40) acc = 0;
    // keep the whole system from drifting off (moving the camera's frame changes no physics)
    let px = 0, py = 0, m = 0;
    for (const b of S.bodies) { px += b.vx * b.m; py += b.vy * b.m; m += b.m; }
    if (m > 0 && stars().length) { px /= m; py /= m; for (const b of S.bodies) { b.vx -= px; b.vy -= py; } }
    // gone to deep space?
    for (const b of S.bodies) if (Math.hypot(b.x - S.cam.x, b.y - S.cam.y) > P.FAR && b.group !== 'star') b.gone = true;
    for (const b of S.bodies) if (b.gone) {
      if (b.group === 'planet' || b.group === 'moon') { learn('escape'); if (!S.demo) AU.sfx('escape'); }
      missionEvent({ type: 'escape', body: b });
    }
    S.bodies = S.bodies.filter((b) => !b.gone && !b.eaten);
  }

  function crash(c) {
    const { big, small, vRel } = c;
    const ang = Math.atan2(c.ny, c.nx);
    const ix = big.x + Math.cos(ang) * big.r, iy = big.y + Math.sin(ang) * big.r;
    small.eaten = true;
    if (big.group === 'star') {
      P.merge(big, small);
      big.flash = 1;
      burst(ix, iy, '#ffcf6b', 14, 50);
      AU.sfx('gulp');
      if (small.group !== 'small') learn('fall');
      missionEvent({ type: 'fall', body: small });
      if (S.screen === 'jelly' && JW.state.body === small) leaveJelly();
      return;
    }
    const E = 0.5 * small.m * vRel * vRel;
    const size = Math.max(0.1, Math.min(0.42, 0.1 + 0.055 * Math.log10(Math.max(1, E / 1e5))));
    const ratio = small.m / big.m;
    big.craters.push({ ang, lat: (Math.random() - 0.5) * 0.9, size: ratio > 0.25 ? 0.45 : size, t: S.time });
    if (big.world) JW.syncCraters(big);
    // the smaller one's craters and jellings are lost in the crash, the bigger keeps its own
    P.merge(big, small);
    big.flash = 1;
    S.shake = Math.min(6, 1.5 + size * 10);
    burst(ix, iy, '#ffd9a0', 18 + Math.round(size * 30), 40 + size * 140);
    AU.sfx('boom', { size: size * 2 });
    if (ratio > 0.25 && small.group === 'planet') {
      learn('smash');
      // a few rocks fly off
      for (let i = 0; i < 4; i++) {
        const a = ang + (Math.random() - 0.5) * 2, sp = 30 + Math.random() * 40;
        const r = big.r + 4;
        S.bodies.push(P.makeBody('rock', big.x + Math.cos(a) * r, big.y + Math.sin(a) * r, big.vx + Math.cos(a) * sp, big.vy + Math.sin(a) * sp));
      }
      missionEvent({ type: 'smash', body: big });
    } else learn('crash');
    missionEvent({ type: 'crash', body: big, by: small });
    popText(ix, iy, 'CRATER!');
    if (S.screen === 'jelly' && JW.state.body === small) leaveJelly();
  }

  // orbit tracking for learn moments + missions (a few times a second)
  let trackT = 0;
  function track(dt) {
    trackT += dt * S.speed; if (trackT < 0.05) return; const step = trackT; trackT = 0;
    const st = stars();
    for (const b of S.bodies) {
      if (b.group === 'star') continue;
      b.age += step;
      const host = P.hostOf(b, S.bodies);
      if (!host) { b.host = null; continue; }
      if (b.host !== host.id) { b.host = host.id; b.angSum = 0; b.lastAng = null; b.near = Infinity; b.far = 0; b.vNear = 0; b.vFar = 0; b.periSeen = 0; b.eMax = 0; }
      const o = P.orbitOf(b, host);
      b.orbit = o;
      const a = Math.atan2(b.y - host.y, b.x - host.x);
      if (b.lastAng !== null) { let d = a - b.lastAng; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; b.angSum += d; }
      b.lastAng = a;
      if (o.r < b.near) { b.near = o.r; b.vNear = o.v; }
      if (o.r > b.far) { b.far = o.r; b.vFar = o.v; }
      if (o.bound) b.eMax = Math.max(b.eMax || 0, o.e);
      // passing the closest point (moving in -> moving out)
      if (b.lastRV < 0 && o.rv >= 0 && o.bound && o.e > 0.3 && Math.abs(b.angSum) > Math.PI) {
        if (b.vFar > 0 && b.vNear / b.vFar > 1.5) { learn('fast'); popText(b.x, b.y - 12, 'ZOOM! ' + (b.vNear / b.vFar).toFixed(1) + 'x FASTER'); }
      }
      b.lastRV = o.rv;
      if (o.bound && o.e > 0.35 && Math.abs(b.angSum) > Math.PI) learn('ellipse');
      if (Math.abs(b.angSum) >= Math.PI * 2) {
        b.angSum = 0; b.years = (b.years || 0) + 1; b.near = Infinity; b.far = 0;
        if (host.group === 'star') {
          if (b.group === 'planet') learn('orbit');   // (no sound or pop each year: the label above it counts the years)
          missionEvent({ type: 'lap', body: b, e: b.eMax || 0 });
        } else if (b.group === 'moon') {
          learn('moon');
          missionEvent({ type: 'moonlap', body: b });
        }
        b.eMax = 0;
      }
      if (!o.bound && host.group === 'star' && o.r > 700 && o.rv > 0 && !b.escSaid && b.group !== 'small') { b.escSaid = true; learn('escape'); if (!S.demo) AU.sfx('escape'); missionEvent({ type: 'escape', body: b }); }
      // around both stars of a pair
      if (st.length === 2 && b.group === 'planet') {
        const mx = (st[0].x * st[0].m + st[1].x * st[1].m) / (st[0].m + st[1].m), my = (st[0].y * st[0].m + st[1].y * st[1].m) / (st[0].m + st[1].m);
        const sep = Math.hypot(st[0].x - st[1].x, st[0].y - st[1].y), r = Math.hypot(b.x - mx, b.y - my);
        const ba = Math.atan2(b.y - my, b.x - mx);
        if (r > sep * 1.3) {
          if (b.binLast != null) { let d = ba - b.binLast; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; b.binSum = (b.binSum || 0) + d; }
          if (Math.abs(b.binSum || 0) >= Math.PI * 2) { b.binSum = 0; missionEvent({ type: 'binlap', body: b }); popText(b.x, b.y - 12, 'AROUND BOTH!'); }
        } else b.binSum = 0;
        b.binLast = ba;
      }
    }
  }

  // ---------- effects ----------
  function burst(x, y, col, n, sp) {
    for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, s = (0.3 + Math.random()) * sp; S.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.6 + Math.random() * 0.6, t: 0, col, world: true }); }
  }
  function burstScreen(x, y, col, n) {
    for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, s = 40 + Math.random() * 140; S.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1 + Math.random() * 0.6, t: 0, col, world: false, star: true }); }
  }
  function popText(x, y, text) { if (!S.demo) S.pops.push({ x, y, text, t: 0 }); }
  function flash() { flashEl.classList.add('on'); requestAnimationFrame(() => requestAnimationFrame(() => flashEl.classList.remove('on'))); }

  // ---------- drawing the space view ----------
  function drawSpace(dt) {
    const c = ctx;
    c.save();
    if (S.shake > 0) { c.translate((Math.random() - 0.5) * S.shake, (Math.random() - 0.5) * S.shake); S.shake *= Math.pow(0.02, dt); if (S.shake < 0.2) S.shake = 0; }
    const bg = c.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#0d0628'); bg.addColorStop(1, '#170a3a');
    c.fillStyle = bg; c.fillRect(-10, -10, W + 20, H + 20);
    // faint nebula
    const neb = c.createRadialGradient(360, 70, 10, 360, 70, 220); neb.addColorStop(0, 'rgba(160,70,255,.16)'); neb.addColorStop(1, 'rgba(160,70,255,0)');
    c.fillStyle = neb; c.fillRect(0, 0, W, H);
    const neb2 = c.createRadialGradient(90, 220, 10, 90, 220, 200); neb2.addColorStop(0, 'rgba(40,180,255,.12)'); neb2.addColorStop(1, 'rgba(40,180,255,0)');
    c.fillStyle = neb2; c.fillRect(0, 0, W, H);
    // background stars, a little parallax
    for (const s of S.starsBg) {
      const x = ((s.x * 300 - S.cam.x * s.z * 0.15) % 300 + 300) % 300 * 1.6, y = ((s.y * 170 - S.cam.y * s.z * 0.15) % 170 + 170) % 170 * 1.6;
      c.globalAlpha = 0.35 + 0.45 * s.z * (0.7 + 0.3 * Math.sin(S.time * 1.5 + s.tw));
      c.fillStyle = '#fff'; c.fillRect(x, y, s.z * 1.3, s.z * 1.3);
    }
    c.globalAlpha = 1;
    const z = S.cam.zoom;
    // trails
    if (save.trails) for (const b of S.bodies) {
      if (b.trail.length < 2 || b.group === 'star') continue;
      c.lineWidth = b.group === 'small' ? 0.8 : 1.2;
      const n = b.trail.length;
      for (let seg = 0; seg < 4; seg++) {
        const i0 = Math.floor(n * seg / 4), i1 = Math.min(n - 1, Math.floor(n * (seg + 1) / 4) + 1);
        c.globalAlpha = 0.1 + 0.15 * seg; c.strokeStyle = b.col === '#000000' ? '#b06bff' : b.col;
        c.beginPath();
        for (let i = i0; i <= i1; i++) { const p = toScreen(b.trail[i][0], b.trail[i][1]); if (i === i0) c.moveTo(p.x, p.y); else c.lineTo(p.x, p.y); }
        c.stroke();
      }
    }
    c.globalAlpha = 1;
    // bodies
    for (const b of S.bodies) drawBody(c, b, z);
    // particles
    for (const p of S.parts) {
      const q = p.world ? toScreen(p.x, p.y) : p;
      const f = p.t / p.life;
      c.globalAlpha = 1 - f; c.fillStyle = p.col;
      const r = p.star ? 2.2 * (1 - f) + 0.6 : 1.4 * (1 - f) + 0.4;
      c.fillRect(q.x - r / 2, q.y - r / 2, r, r);
    }
    c.globalAlpha = 1;
    // pop-up words
    c.textAlign = 'center'; c.textBaseline = 'middle';
    for (const p of S.pops) {
      const q = toScreen(p.x, p.y); const f = p.t / 1.6;
      c.globalAlpha = Math.min(1, (1 - f) * 2); c.font = '900 10px system-ui, sans-serif';
      c.lineWidth = 3; c.strokeStyle = 'rgba(20,8,50,.9)'; c.strokeText(p.text, q.x, q.y - f * 16);
      c.fillStyle = '#ffe680'; c.fillText(p.text, q.x, q.y - f * 16);
    }
    c.globalAlpha = 1;
    drawAim(c);
    // speed meter for the NEAR AND FAR mission
    for (const b of S.bodies) if (b.showSpeed && b.orbit) {
      const q = toScreen(b.x, b.y);
      c.font = '800 9px system-ui, sans-serif'; c.fillStyle = '#fff'; c.strokeStyle = 'rgba(0,0,0,.7)'; c.lineWidth = 3;
      const txt = 'SPEED ' + Math.round(b.orbit.v);
      c.strokeText(txt, q.x, q.y - b.r * z - 9); c.fillText(txt, q.x, q.y - b.r * z - 9);
      const w = Math.min(60, b.orbit.v / 6);
      c.fillStyle = 'rgba(255,255,255,.2)'; c.fillRect(q.x - 30, q.y + b.r * z + 6, 60, 4);
      c.fillStyle = '#4ade80'; c.fillRect(q.x - 30, q.y + b.r * z + 6, w, 4);
    }
    // controller cursor
    if (S.cursor.show > 0) {
      c.globalAlpha = Math.min(1, S.cursor.show);
      c.strokeStyle = '#67e8f9'; c.lineWidth = 1.5;
      c.beginPath(); c.arc(S.cursor.x, S.cursor.y, 6, 0, Math.PI * 2); c.stroke();
      c.beginPath(); c.moveTo(S.cursor.x - 10, S.cursor.y); c.lineTo(S.cursor.x - 4, S.cursor.y); c.moveTo(S.cursor.x + 4, S.cursor.y); c.lineTo(S.cursor.x + 10, S.cursor.y);
      c.moveTo(S.cursor.x, S.cursor.y - 10); c.lineTo(S.cursor.x, S.cursor.y - 4); c.moveTo(S.cursor.x, S.cursor.y + 4); c.lineTo(S.cursor.x, S.cursor.y + 10); c.stroke();
      c.globalAlpha = 1;
    }
    c.restore();
  }

  function drawBody(c, b, z) {
    if (!b.title) nameFor(b);
    const q = toScreen(b.x, b.y);
    const r = Math.max(b.group === 'small' ? 1.2 : 2, b.r * z);
    if (q.x < -60 || q.x > W + 60 || q.y < -60 || q.y > H + 60) return;
    if (b.group === 'star') {
      const pulse = 1 + Math.sin(S.time * 2 + b.id) * 0.04 + b.flash * 0.3;
      if (b.kind === 'hole') {
        const g = c.createRadialGradient(q.x, q.y, r * 0.8, q.x, q.y, r * 4.5);
        g.addColorStop(0, 'rgba(176,107,255,.9)'); g.addColorStop(0.35, 'rgba(255,140,60,.35)'); g.addColorStop(1, 'rgba(176,107,255,0)');
        c.fillStyle = g; c.beginPath(); c.arc(q.x, q.y, r * 4.5, 0, Math.PI * 2); c.fill();
        // swirling disk
        c.save(); c.translate(q.x, q.y); c.rotate(S.time * 0.8); c.scale(1, 0.45);
        c.strokeStyle = 'rgba(255,190,110,.75)'; c.lineWidth = r * 0.5; c.beginPath(); c.arc(0, 0, r * 2.1, 0, Math.PI * 1.6); c.stroke();
        c.restore();
        c.fillStyle = '#000'; c.beginPath(); c.arc(q.x, q.y, r, 0, Math.PI * 2); c.fill();
        c.strokeStyle = 'rgba(255,220,180,.8)'; c.lineWidth = 1; c.stroke();
      } else {
        const g = c.createRadialGradient(q.x, q.y, r * 0.3, q.x, q.y, r * 3.4 * pulse);
        g.addColorStop(0, b.col); g.addColorStop(0.3, hexA(b.glow, 0.55)); g.addColorStop(1, hexA(b.glow, 0));
        c.fillStyle = g; c.beginPath(); c.arc(q.x, q.y, r * 3.4 * pulse, 0, Math.PI * 2); c.fill();
        const g2 = c.createRadialGradient(q.x - r * 0.3, q.y - r * 0.3, r * 0.1, q.x, q.y, r);
        g2.addColorStop(0, '#ffffff'); g2.addColorStop(0.5, b.col); g2.addColorStop(1, b.glow);
        c.fillStyle = g2; c.beginPath(); c.arc(q.x, q.y, r * pulse, 0, Math.PI * 2); c.fill();
      }
      b.flash *= 0.95;
      return;
    }
    if (b.kind === 'comet') {
      // tail points away from the nearest star, longer when close
      const st = nearestStar(b);
      if (st) {
        const dx = b.x - st.x, dy = b.y - st.y, d = Math.hypot(dx, dy) || 1;
        const len = Math.min(60, 4000 / d) * z + 6;
        const tx = q.x + dx / d * len, ty = q.y + dy / d * len;
        const g = c.createLinearGradient(q.x, q.y, tx, ty); g.addColorStop(0, 'rgba(200,240,255,.9)'); g.addColorStop(1, 'rgba(120,200,255,0)');
        c.strokeStyle = g; c.lineWidth = Math.max(2, r * 1.6); c.lineCap = 'round';
        c.beginPath(); c.moveTo(q.x, q.y); c.lineTo(tx, ty); c.stroke();
      }
      c.fillStyle = '#ffffff'; c.beginPath(); c.arc(q.x, q.y, r, 0, Math.PI * 2); c.fill();
      return;
    }
    if (b.kind === 'rock') {
      c.fillStyle = b.col; c.beginPath();
      for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + b.id, rr = r * (0.75 + 0.35 * Math.sin(i * 3.1 + b.seed)); c.lineTo(q.x + Math.cos(a) * rr, q.y + Math.sin(a) * rr); }
      c.closePath(); c.fill();
      return;
    }
    // planets and moons: shaded ball, lit from the nearest star
    const st = nearestStar(b);
    let lx = -0.5, ly = -0.5;
    if (st) { const dx = st.x - b.x, dy = st.y - b.y, d = Math.hypot(dx, dy) || 1; lx = dx / d; ly = dy / d; }
    if (b.kind === 'giant' && !b.noRing) {
      c.save(); c.translate(q.x, q.y); c.rotate(-0.35); c.scale(1, 0.3);
      c.strokeStyle = 'rgba(255,225,170,.55)'; c.lineWidth = r * 0.35; c.beginPath(); c.arc(0, 0, r * 1.7, Math.PI, Math.PI * 2); c.stroke(); c.restore();
    }
    const g = c.createRadialGradient(q.x + lx * r * 0.5, q.y + ly * r * 0.5, r * 0.1, q.x, q.y, r * 1.05);
    g.addColorStop(0, lighten(b.col, 0.45)); g.addColorStop(0.6, b.col); g.addColorStop(1, darken(b.col, 0.55));
    c.fillStyle = g; c.beginPath(); c.arc(q.x, q.y, r, 0, Math.PI * 2); c.fill();
    if (b.kind === 'giant') {
      c.save(); c.beginPath(); c.arc(q.x, q.y, r, 0, Math.PI * 2); c.clip();
      c.fillStyle = 'rgba(160,80,30,.3)'; c.fillRect(q.x - r, q.y - r * 0.35, r * 2, r * 0.25); c.fillRect(q.x - r, q.y + r * 0.2, r * 2, r * 0.18);
      c.restore();
      c.save(); c.translate(q.x, q.y); c.rotate(-0.35); c.scale(1, 0.3);
      c.strokeStyle = 'rgba(255,225,170,.7)'; c.lineWidth = r * 0.35; c.beginPath(); c.arc(0, 0, r * 1.7, 0, Math.PI); c.stroke(); c.restore();
    }
    if (b.kind === 'ocean' && r > 3) { c.fillStyle = 'rgba(90,210,110,.8)'; c.beginPath(); c.arc(q.x - r * 0.3, q.y - r * 0.1, r * 0.35, 0, Math.PI * 2); c.arc(q.x + r * 0.35, q.y + r * 0.35, r * 0.22, 0, Math.PI * 2); c.fill(); }
    // craters from crashes show as dark dots (on the side facing us)
    if (r > 3) for (const cr of b.craters.slice(-8)) {
      const cx = q.x + Math.cos(cr.ang) * r * 0.62 * Math.cos(cr.lat), cy = q.y + Math.sin(cr.ang) * r * 0.62 * Math.cos(cr.lat);
      c.fillStyle = 'rgba(30,15,20,.4)'; c.beginPath(); c.arc(cx, cy, Math.max(0.6, r * cr.size * 0.6), 0, Math.PI * 2); c.fill();
    }
    // night side
    c.save(); c.beginPath(); c.arc(q.x, q.y, r, 0, Math.PI * 2); c.clip();
    c.fillStyle = 'rgba(5,2,20,.45)'; c.beginPath(); c.arc(q.x - lx * r * 1.25, q.y - ly * r * 1.25, r * 1.15, 0, Math.PI * 2); c.fill();
    c.restore();
    if (b.flash > 0.02) { c.globalAlpha = b.flash; c.fillStyle = '#fff6d0'; c.beginPath(); c.arc(q.x, q.y, r * 1.6, 0, Math.PI * 2); c.fill(); c.globalAlpha = 1; b.flash *= 0.93; }
    // name + age label (moons only when zoomed in, so it doesn't get crowded)
    if (!S.demo && b.title && (b.group === 'planet' || z >= 1.4)) {
      const ty = q.y - r - (b.kind === 'giant' ? 6 : 4);
      c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.lineJoin = 'round';
      const small = b.group === 'moon';
      c.font = '900 ' + (small ? 5.5 : 7) + 'px system-ui, sans-serif';
      c.lineWidth = 2.5; c.strokeStyle = 'rgba(12,6,34,.85)'; c.strokeText(b.title, q.x, ty - (small ? 5 : 6));
      c.fillStyle = '#ffffff'; c.fillText(b.title, q.x, ty - (small ? 5 : 6));
      c.font = '800 ' + (small ? 4.5 : 5.5) + 'px system-ui, sans-serif';
      c.strokeText(ageText(b), q.x, ty); c.fillStyle = '#ffd34d'; c.fillText(ageText(b), q.x, ty);
    }
    // "tap me" ring for planets when nothing else is happening
    if ((b.group === 'planet') && !S.demo && !S.aim && r > 2.5) {
      c.globalAlpha = 0.18 + 0.12 * Math.sin(S.time * 3 + b.id); c.strokeStyle = '#fff'; c.lineWidth = 0.8;
      c.beginPath(); c.arc(q.x, q.y, r + 3, 0, Math.PI * 2); c.stroke(); c.globalAlpha = 1;
    }
  }
  function nearestStar(b) { let best = null, bd = Infinity; for (const s of S.bodies) if (s.group === 'star') { const d = (s.x - b.x) ** 2 + (s.y - b.y) ** 2; if (d < bd) { bd = d; best = s; } } return best; }
  function hexRGB(h) { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
  function hexA(h, a) { const [r, g, b] = hexRGB(h); return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')'; }
  function lighten(h, f) { const c = hexRGB(h).map((v) => Math.round(v + (255 - v) * f)); return 'rgb(' + c + ')'; }
  function darken(h, f) { const c = hexRGB(h).map((v) => Math.round(v * (1 - f))); return 'rgb(' + c + ')'; }

  // ---------- aiming: drag from where it goes, the arrow is its push ----------
  function aimVelocity(a) {
    const host = a.host;
    const dvx = (a.x2 - a.x) * VK, dvy = (a.y2 - a.y) * VK;
    return { vx: (host ? host.vx : 0) + dvx, vy: (host ? host.vy : 0) + dvy };
  }
  function updateAim() {
    const a = S.aim; if (!a) return;
    a.host = hostAt(a.x, a.y, P.KINDS[a.kind].m);
    // the green dots: a push that makes a circle (either way round)
    a.dots = [];
    if (a.host) {
      const s = P.speeds(a.host, a.x, a.y);
      const nx = (a.x - a.host.x) / s.r, ny = (a.y - a.host.y) / s.r;
      a.dots = [[a.x + ny * s.circle / VK, a.y - nx * s.circle / VK], [a.x - ny * s.circle / VK, a.y + nx * s.circle / VK]];
      a.escR = s.escape / VK;
      a.circR = s.circle / VK;
      // snap to a dot when close (in screen pixels)
      for (const d of a.dots) { const ds = Math.hypot((d[0] - a.x2) * S.cam.zoom, (d[1] - a.y2) * S.cam.zoom); if (ds < 9) { a.x2 = d[0]; a.y2 = d[1]; a.snapped = true; } }
    }
    const v = aimVelocity(a);
    const k = P.KINDS[a.kind];
    a.pred = P.predict(S.bodies, { x: a.x, y: a.y, vx: v.vx, vy: v.vy, m: k.m, r: k.r, group: k.group }, a.kind === 'comet' || a.kind === 'rock' ? 8 : 12, 1 / 50);
  }
  function drawAim(c) {
    const a = S.aim; if (!a) return;
    const p0 = toScreen(a.x, a.y), p1 = toScreen(a.x2, a.y2);
    const z = S.cam.zoom;
    if (a.host && a.moved) {
      // dashed ESCAPE ring: push past it and it never comes back
      c.setLineDash([3, 4]); c.strokeStyle = 'rgba(255,120,120,.55)'; c.lineWidth = 1;
      c.beginPath(); c.arc(p0.x, p0.y, a.escR * z, 0, Math.PI * 2); c.stroke(); c.setLineDash([]);
      c.font = '800 7px system-ui, sans-serif'; c.fillStyle = 'rgba(255,150,150,.85)'; c.textAlign = 'center';
      c.fillText('ESCAPE', p0.x, p0.y - a.escR * z - 4);
      for (const d of a.dots) { const q = toScreen(d[0], d[1]); c.fillStyle = 'rgba(74,222,128,.9)'; c.beginPath(); c.arc(q.x, q.y, 3.2, 0, Math.PI * 2); c.fill(); c.strokeStyle = '#eafff0'; c.lineWidth = 0.8; c.stroke(); }
    }
    // the path it will take
    if (a.pred && a.moved) {
      const pts = a.pred.pts;
      for (let i = 0; i < pts.length; i += 2) {
        const q = toScreen(pts[i][0], pts[i][1]);
        c.globalAlpha = 0.9 * (1 - i / pts.length) + 0.15;
        c.fillStyle = a.pred.end === 'escape' ? '#ff9a9a' : '#ffffff';
        c.fillRect(q.x - 0.8, q.y - 0.8, 1.6, 1.6);
      }
      c.globalAlpha = 1;
      const last = toScreen(pts[pts.length - 1][0], pts[pts.length - 1][1]);
      c.font = '900 8px system-ui, sans-serif'; c.textAlign = 'center';
      if (a.pred.end === 'crash') { c.fillStyle = '#ffb347'; c.fillText('✸ CRASH', last.x, last.y - 6); }
      else if (a.pred.end === 'loop') { c.fillStyle = '#4ade80'; c.fillText(a.snapped ? 'CIRCLE ORBIT!' : 'ORBIT!', p0.x, p0.y + 14); }
    }
    // the push arrow
    const k = P.KINDS[a.kind];
    if (a.moved) {
      c.strokeStyle = a.snapped ? '#4ade80' : '#ffd34d'; c.fillStyle = c.strokeStyle; c.lineWidth = 2;
      c.beginPath(); c.moveTo(p0.x, p0.y); c.lineTo(p1.x, p1.y); c.stroke();
      const an = Math.atan2(p1.y - p0.y, p1.x - p0.x);
      c.beginPath(); c.moveTo(p1.x, p1.y); c.lineTo(p1.x - Math.cos(an - 0.5) * 6, p1.y - Math.sin(an - 0.5) * 6); c.lineTo(p1.x - Math.cos(an + 0.5) * 6, p1.y - Math.sin(an + 0.5) * 6); c.fill();
    }
    c.globalAlpha = 0.85; c.fillStyle = k.col === '#000000' ? '#333' : k.col;
    c.beginPath(); c.arc(p0.x, p0.y, Math.max(2, k.r * z), 0, Math.PI * 2); c.fill(); c.globalAlpha = 1;
  }

  // ---------- pointer input ----------
  const pointers = new Map();
  let pinch = null;
  function stagePt(e) { const r = stage.getBoundingClientRect(); return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height }; }
  function onUIEvent(e) { return e.target.closest && (e.target.closest('button') || e.target.closest('.glass') || e.target.closest('#howto')); }

  stage.addEventListener('pointerdown', (e) => {
    AU.unlock();
    if (onUIEvent(e)) return;
    e.preventDefault();
    try { stage.setPointerCapture(e.pointerId); } catch (er) { /* fine */ }
    const p = stagePt(e);
    pointers.set(e.pointerId, p);
    S.cursor.show = 0;
    if (pointers.size === 2) { cancelAim(); startPinch(); return; }
    down(p.x, p.y);
  });
  stage.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    const p = stagePt(e); pointers.set(e.pointerId, p);
    if (pinch) { movePinch(); return; }
    move(p.x, p.y);
  });
  function endPointer(e) {
    if (!pointers.has(e.pointerId)) return;
    const p = stagePt(e); pointers.delete(e.pointerId);
    if (pinch) { if (pointers.size < 2) pinch = null; return; }
    up(p.x, p.y);
  }
  stage.addEventListener('pointerup', endPointer);
  stage.addEventListener('pointercancel', (e) => { pointers.delete(e.pointerId); pinch = null; cancelAim(); S.grab = null; jellyDrag = null; });
  stage.addEventListener('wheel', (e) => { e.preventDefault(); const f = Math.exp(-e.deltaY * 0.0012); if (S.screen === 'jelly') JW.zoom(1 / f); else zoomAt(stagePt(e), f); }, { passive: false });

  function startPinch() {
    const [a, b] = [...pointers.values()];
    pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
  }
  function movePinch() {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    if (S.screen === 'jelly') { JW.zoom(pinch.d / d); JW.spin((mx - pinch.mx) * 0.012, (my - pinch.my) * 0.012); }
    else { zoomAt({ x: mx, y: my }, d / pinch.d); S.cam.x -= (mx - pinch.mx) / S.cam.zoom; S.cam.y -= (my - pinch.my) / S.cam.zoom; S.camGoal = null; }
    pinch.d = d; pinch.mx = mx; pinch.my = my;
  }
  function zoomAt(p, f) {
    const before = toWorld(p.x, p.y);
    S.cam.zoom = Math.max(0.18, Math.min(4, S.cam.zoom * f));
    const after = toWorld(p.x, p.y);
    S.cam.x += before.x - after.x; S.cam.y += before.y - after.y;
    if (S.camGoal) S.camGoal.zoom = null;
  }

  function bodyAt(sx, sy, slack) {
    let best = null, bd = Infinity;
    for (const b of S.bodies) {
      const q = toScreen(b.x, b.y), r = Math.max(b.r * S.cam.zoom, 2) + (slack == null ? 7 : slack);
      const d = Math.hypot(q.x - sx, q.y - sy);
      if (d < r && d < bd) { bd = d; best = b; }
    }
    return best;
  }
  function spaceActive() { return (S.screen === 'space' || S.screen === 'mission') && !document.getElementById('howto').hidden === false ? true : (S.screen === 'space' || S.screen === 'mission'); }

  let downAt = null, jellyDrag = null;
  function down(sx, sy) {
    if (S.screen === 'jelly') { jellyDown(sx, sy); return; }
    if (S.screen !== 'space' && S.screen !== 'mission') return;
    const hit = bodyAt(sx, sy);
    downAt = { sx, sy, hit, t: S.time };
    const tool = S.tool;
    if (tool === 'grab') {
      if (hit) { S.grab = { b: hit, last: toWorld(sx, sy), vx: 0, vy: 0, t: performance.now() }; }
      else S.grab = { pan: true, sx, sy };
      return;
    }
    if (tool === 'zap') return;
    if (hit && hit.group !== 'small') return;         // a tap on a planet visits it (on release)
    if (!toolAllowed(tool)) return;
    const w = toWorld(sx, sy);
    const kind = tool === 'star' ? S.kinds.star : tool === 'planet' ? S.kinds.planet : tool === 'moon' ? 'moon' : tool === 'rock' ? 'rock' : 'comet';
    S.aim = { kind, x: w.x, y: w.y, x2: w.x, y2: w.y, moved: false };
    updateAim();
  }
  function move(sx, sy) {
    if (S.screen === 'jelly') { jellyMove(sx, sy); return; }
    if (S.grab) {
      if (S.grab.pan) { S.cam.x -= (sx - S.grab.sx) / S.cam.zoom; S.cam.y -= (sy - S.grab.sy) / S.cam.zoom; S.grab.sx = sx; S.grab.sy = sy; S.camGoal = null; return; }
      const w = toWorld(sx, sy), now = performance.now(), dt = Math.max(1, now - S.grab.t) / 1000;
      const b = S.grab.b;
      S.grab.vx = S.grab.vx * 0.5 + (w.x - S.grab.last.x) / dt * 0.5; S.grab.vy = S.grab.vy * 0.5 + (w.y - S.grab.last.y) / dt * 0.5;
      b.x = w.x; b.y = w.y; b.vx = 0; b.vy = 0; b.trail.length = 0;
      S.grab.last = w; S.grab.t = now;
      return;
    }
    const a = S.aim; if (!a) return;
    const w = toWorld(sx, sy);
    a.x2 = w.x; a.y2 = w.y; a.snapped = false;
    if (Math.hypot(sx - downAt.sx, sy - downAt.sy) > 5) a.moved = true;
    updateAim();
  }
  function up(sx, sy) {
    if (S.screen === 'jelly') { jellyUp(sx, sy); return; }
    if (S.grab) {
      if (!S.grab.pan) { const b = S.grab.b; b.vx = S.grab.vx * 0.6; b.vy = S.grab.vy * 0.6; AU.sfx('fling'); }
      S.grab = null; return;
    }
    const tapped = downAt && Math.hypot(sx - downAt.sx, sy - downAt.sy) < 6;
    if (S.tool === 'zap' && downAt) {
      const b = bodyAt(sx, sy);
      if (b) { b.eaten = true; burst(b.x, b.y, '#c4b5fd', 16, 40); AU.sfx('poof'); }
      downAt = null; return;
    }
    if (!S.aim && tapped && downAt.hit) {
      const b = downAt.hit;
      if (b.group === 'planet' || b.group === 'moon') enterJelly(b);
      else if (b.group === 'star') { learn('pull', true); AU.sfx('tap'); }
      downAt = null; return;
    }
    const a = S.aim;
    if (a) {
      let v;
      if (!a.moved) {
        // a tap: with ORBIT HELP, a circle orbit; without, just let go (no push)
        if (helperOn() && a.host && P.KINDS[a.kind].group !== 'star') v = P.circleVel(a.host, a.x, a.y, 1);
        else v = { vx: a.host ? a.host.vx : 0, vy: a.host ? a.host.vy : 0 };
      } else v = aimVelocity(a);
      const b = addBody(a.kind, a.x, a.y, v.vx, v.vy);
      if (a.host && b.group !== 'star' && b.group !== 'small') { if (!save.learned.includes('pull')) learn('pull'); }
      S.aim = null;
    }
    downAt = null;
  }
  function cancelAim() { S.aim = null; downAt = null; }
  function helperOn() { return S.mission ? !!S.mission.def.helper : save.helper; }
  function toolAllowed(t) { return !S.mission || S.mission.def.tools.includes(t) || t === 'grab'; }

  // ---------- the jelly planet view ----------
  let jellyLast = null;
  function enterJelly(b, fromMission) {
    S.jellyFrom = S.screen;
    S.screen = 'jelly';
    S.aim = null;
    const st = nearestStar(b);
    // the star's direction from the planet, as seen in the space view
    const ang = st ? Math.atan2(st.y - b.y, st.x - b.x) : -0.6;
    JW.open(b, ang);
    stage.classList.add('jelly-mode');
    AU.sfx('zoom'); flash();
    S.jellyTool = 'spin';
    S.jellyChecks = S.jellyChecks || {};
    renderScreen();
    if (!fromMission) learn('jelly');
  }
  function closeJellyView() { if (!stage.classList.contains('jelly-mode')) return; JW.close(); stage.classList.remove('jelly-mode'); octx.clearRect(0, 0, W, H); }
  function leaveJelly() {
    closeJellyView();
    S.screen = S.jellyFrom || 'space';
    if (S.mission && S.mission.def.jelly) { showScreen('school'); return; }
    renderScreen();
  }
  const JTOOLS = [
    { id: 'spin', label: 'SPIN', icon: 'spin' }, { id: 'dig', label: 'DIG', icon: 'dig' }, { id: 'squish', label: 'SQUISH UP', icon: 'hill' },
    { id: 'poke', label: 'WOBBLE', icon: 'poke' }, { id: 'jelling', label: 'JELLING', icon: 'jelling' }, { id: 'rockj', label: 'ROCK', icon: 'rock' },
    { id: 'meteor', label: 'METEOR', icon: 'comet' },
  ];
  function jellyDown(sx, sy) {
    const d = JW.pick(sx, sy);
    jellyDrag = { sx, sy, lx: sx, ly: sy, t: performance.now(), onPlanet: !!d, vx: 0, vy: 0, dab: 0 };
    const tool = S.jellyTool;
    if (!d || tool === 'spin') { JW.fling(0, 0); return; }
    useJellyTool(d, true);
  }
  function jellyMove(sx, sy) {
    const j = jellyDrag; if (!j) return;
    const tool = S.jellyTool;
    if (!j.onPlanet || tool === 'spin' || tool === 'poke' || tool === 'jelling' || tool === 'rockj' || tool === 'meteor') {
      if (!j.onPlanet || tool === 'spin') {
        const dx = sx - j.lx, dy = sy - j.ly; const now = performance.now(), dt = Math.max(1, now - j.t) / 1000;
        JW.spin(dx * 0.012, dy * 0.012);
        j.vx = j.vx * 0.5 + dx * 0.012 / dt * 0.5; j.vy = j.vy * 0.5 + dy * 0.012 / dt * 0.5; j.t = now;
      }
    } else {
      const d = JW.pick(sx, sy); if (d) useJellyTool(d, false);
    }
    j.lx = sx; j.ly = sy;
  }
  function jellyUp() {
    const j = jellyDrag; jellyDrag = null; if (!j) return;
    if (!j.onPlanet || S.jellyTool === 'spin') JW.fling(j.vx, j.vy);
  }
  function useJellyTool(d, first) {
    const t = S.jellyTool;
    if (t === 'dig') { JW.brush('dig', d, 0.012); AU.sfx('dig'); jellyCheck('dig'); }
    else if (t === 'squish') { JW.brush('squish', d, 0.012); AU.sfx('squish'); jellyCheck('hill'); }
    else if (!first) return;
    else if (t === 'poke') { JW.poke(d); AU.sfx('boing'); }
    else if (t === 'jelling') { JW.addThing('jelling', d); AU.sfx('boing'); jellyCheck('jelling'); }
    else if (t === 'rockj') { JW.addThing('rock', d); AU.sfx('place'); }
    else if (t === 'meteor') { JW.dropMeteor(d); AU.sfx('fling'); }
  }
  JW.onImpact = (d) => {
    AU.sfx('boom', { size: 0.5 }); jellyCheck('dig');
    // the space view keeps the crater too (so the planet shows a dot)
    const b = JW.state.body; if (b) { b.craters.push({ ang: Math.atan2(d[2], d[0]), lat: Math.asin(d[1]), size: 0.15, t: S.time, local: true }); b.world.applied = b.craters.length; }
  };
  function jellyCheck(what) {
    if (!S.mission || !S.mission.def.jelly) return;
    if (S.jellyChecks[what]) return;
    S.jellyChecks[what] = true;
    renderChecks();
    if (S.jellyChecks.dig && S.jellyChecks.hill && S.jellyChecks.jelling) missionEvent({ type: 'jelly' });
  }
  function renderChecks() {
    const el = ui.querySelector('.checks'); if (!el) return;
    const c = S.jellyChecks;
    el.innerHTML = ['dig:DIG', 'hill:HILL', 'jelling:JELLING'].map((s) => { const [k, l] = s.split(':'); return '<span class="' + (c[k] ? 'ok' : '') + '">' + (c[k] ? '✔' : '○') + ' ' + l + '</span>'; }).join('');
  }

  // ---------- icons (drawn, no image files) ----------
  const ICONS = {
    star: '<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="13" fill="rgba(255,190,60,.25)"/><circle cx="16" cy="16" r="8" fill="#ffd34d"/></svg>',
    planet: '<svg viewBox="0 0 32 32"><ellipse cx="16" cy="16" rx="14" ry="4.5" fill="none" stroke="#f0c48a" stroke-width="2" transform="rotate(-20 16 16)"/><circle cx="16" cy="16" r="8" fill="#5fd38a"/></svg>',
    moon: '<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="9" fill="#d8d4e8"/><circle cx="13" cy="13" r="2" fill="#a9a4bf"/><circle cx="19" cy="19" r="1.5" fill="#a9a4bf"/></svg>',
    rock: '<svg viewBox="0 0 32 32"><path d="M8 18 L11 9 L20 7 L26 13 L24 23 L14 26Z" fill="#a08c78" stroke="#5e4f42" stroke-width="1.5"/></svg>',
    comet: '<svg viewBox="0 0 32 32"><path d="M22 10 L4 26" stroke="#7fd3ff" stroke-width="5" stroke-linecap="round" opacity=".55"/><circle cx="23" cy="9" r="5" fill="#fff"/></svg>',
    grab: '<svg viewBox="0 0 32 32"><path d="M10 17 V9 a2 2 0 0 1 4 0 V15 V7 a2 2 0 0 1 4 0 V15 V9 a2 2 0 0 1 4 0 V19 q0 8 -7 8 q-5 0 -8 -5 l-3 -5 a2 2 0 0 1 3 -2Z" fill="#ffe0bd" stroke="#8a5a3c" stroke-width="1.4"/></svg>',
    zap: '<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="11" fill="none" stroke="#c4b5fd" stroke-width="2.5"/><path d="M11 11 L21 21 M21 11 L11 21" stroke="#c4b5fd" stroke-width="3" stroke-linecap="round"/></svg>',
    spin: '<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="9" fill="#5fd38a"/><path d="M4 14 a12 12 0 0 1 22 -5 M28 18 a12 12 0 0 1 -22 5" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/><path d="M26 4 v6 h-6 M6 28 v-6 h6" fill="none" stroke="#fff" stroke-width="2.4"/></svg>',
    dig: '<svg viewBox="0 0 32 32"><path d="M4 22 Q16 32 28 22" fill="#5a3a2a"/><path d="M4 22 Q16 12 28 22" fill="none" stroke="#7bdc8a" stroke-width="3"/><path d="M20 4 L14 16" stroke="#ddd" stroke-width="3" stroke-linecap="round"/></svg>',
    hill: '<svg viewBox="0 0 32 32"><path d="M2 26 Q16 0 30 26Z" fill="#73d36a"/><path d="M16 22 V12 M12 15 L16 11 L20 15" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round"/></svg>',
    poke: '<svg viewBox="0 0 32 32"><circle cx="16" cy="18" r="9" fill="#ff9ad5"/><path d="M5 9 q3 -4 6 0 M21 9 q3 -4 6 0 M3 18 h-2 M31 18 h-2" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round"/></svg>',
    jelling: '<svg viewBox="0 0 32 32"><path d="M6 24 Q6 8 16 8 Q26 8 26 24Z" fill="#7af0c8"/><circle cx="12.5" cy="17" r="2.6" fill="#fff"/><circle cx="19.5" cy="17" r="2.6" fill="#fff"/><circle cx="13" cy="17.5" r="1.3" fill="#1a1030"/><circle cx="20" cy="17.5" r="1.3" fill="#1a1030"/></svg>',
  };
  const TOOLS = [
    { id: 'star', label: 'STAR', key: '1' }, { id: 'planet', label: 'PLANET', key: '2' }, { id: 'moon', label: 'MOON', key: '3' },
    { id: 'rock', label: 'ASTEROID', key: '4' }, { id: 'comet', label: 'COMET', key: '5' }, { id: 'grab', label: 'GRAB', key: '6' }, { id: 'zap', label: 'ZAP', key: '7' },
  ];
  const SUBKINDS = { star: ['sun', 'red', 'blue', 'hole'], planet: ['rocky', 'ocean', 'lava', 'ice', 'giant'] };

  // ---------- screens ----------
  function showScreen(s) {
    if (s === 'title') { S.mission = null; startDemo(); }
    if (s === 'space') { S.demo = false; S.mission = null; if (S.screen === 'title' || S.screen === 'ready' || !S.bodies.length) newSandbox(); }
    if (s === 'school') { S.mission = null; startDemo(); }
    if (s !== 'won') closeJellyView();
    S.screen = s;
    renderScreen();
  }
  function newSandbox(preset) {
    S.bodies = []; S.parts = []; S.pops = []; S.cam = { x: 0, y: 0, zoom: 0.75 }; S.camGoal = null; S.paused = false; S.demo = false;
    if (preset) PRESETS[preset].make(); else addBody('sun', 0, 0);
    if (!save.learned.includes('pull') && !preset) S.tool = 'planet';
  }
  function startDemo() {
    S.demo = true; S.bodies = []; S.parts = []; S.pops = []; S.paused = false; S.speed = 1; S.aim = null;
    PRESETS.mini.make();
    S.cam = { x: 0, y: 0, zoom: 0.62 }; S.camGoal = null;
    demoT = 4;
  }
  let demoT = 0;
  function demoTick(dt) {
    // now and then a comet flies in and makes a crash
    demoT -= dt;
    if (demoT <= 0) {
      demoT = 5 + Math.random() * 5;
      const s = stars()[0]; if (!s) return;
      const targets = S.bodies.filter((b) => b.group === 'planet');
      const tg = targets[Math.floor(Math.random() * targets.length)];
      if (!tg) return;
      const a = Math.random() * Math.PI * 2, r = 380;
      const x = tg.x + Math.cos(a) * r, y = tg.y + Math.sin(a) * r;
      const sp = 160;
      const lead = r / sp;
      const tx = tg.x + tg.vx * lead, ty = tg.y + tg.vy * lead, d = Math.hypot(tx - x, ty - y);
      S.bodies.push(P.makeBody('comet', x, y, (tx - x) / d * sp, (ty - y) / d * sp));
    }
    if (S.bodies.filter((b) => b.group === 'planet').length < 3 || S.bodies.length > 30) startDemo();
  }

  function startMission(i) {
    const def = MISSIONS[i];
    closeJellyView();
    S.mission = { def, i, won: false, guess: null };
    S.demo = false; S.bodies = []; S.parts = []; S.pops = []; S.cam = { x: 0, y: 0, zoom: 0.75 }; S.camGoal = null; S.paused = false; S.speed = 1; S.aim = null;
    S.jellyChecks = {};
    def.setup();
    S.tool = def.tools[0] || 'grab';
    S.screen = 'mission';
    if (def.predict) S.paused = true;
    renderScreen();
    if (save.read) say(def.goal);
    if (def.jelly) { const b = S.bodies.find((x) => x.group === 'planet'); enterJelly(b, true); }
  }

  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  function renderScreen() {
    const keepToast = toastEl;
    let h = '';
    const s = S.screen;
    if (s === 'title') {
      h = '<div class="scr"><div class="veil"></div><div class="title-wrap">' +
        '<div class="logo"><span class="l1">JELLY</span><span class="l2">GALAXY</span></div>' +
        '<div class="tagline">MAKE A SOLAR SYSTEM &middot; SQUISH A JELLY PLANET</div>' +
        '<div class="menu-row glass"><button class="btn primary big" data-act="play">🪐 MAKE A SOLAR SYSTEM</button>' +
        '<button class="btn hot" data-act="school">⭐ STAR SCHOOL</button><button class="btn" data-act="ready">READY-MADE</button>' +
        '<button class="btn" data-act="howto">? HOW TO PLAY</button></div>' +
        '</div><div class="credit">MADE BY THE MICKLEKIDS</div></div>';
    } else if (s === 'space' || s === 'mission') {
      const m = S.mission;
      h = '<div class="scr">';
      if (m) h += '<div class="goal glass"><b>' + (m.def.predict ? 'GUESS' : 'GOAL') + '</b><span>' + esc(m.def.goal) + '</span></div>';
      h += '<div class="hud-top">';
      if (m) h += '<button class="btn small" data-act="reset">↺ RESET</button><button class="btn small" data-act="school">✕ MISSIONS</button>';
      else h += '<button class="btn small' + (save.helper ? ' on' : '') + '" data-act="helper">ORBIT HELP: ' + (save.helper ? 'ON' : 'OFF') + '</button>' +
        '<button class="btn small' + (save.trails ? ' on' : '') + '" data-act="trails">TRAILS</button>' +
        '<button class="btn small" data-act="ready">READY-MADE</button><button class="btn small" data-act="clear">CLEAR</button><button class="btn small" data-act="home">⌂</button>';
      h += '</div>';
      if (!(m && m.def.predict)) {
        const tools = TOOLS.filter((t) => !m || m.def.tools.includes(t.id) || t.id === 'grab');
        h += '<div class="tools glass">' + tools.map((t) => '<button class="tool' + (S.tool === t.id ? ' on' : '') + '" data-act="tool" data-v="' + t.id + '">' + ICONS[t.id] + '<span>' + t.label + '</span></button>').join('') + '</div>';
        const sub = SUBKINDS[S.tool];
        if (sub && (!m || m.def.tools.includes(S.tool))) h += '<div class="kinds glass">' + sub.map((k) => { const K = P.KINDS[k]; return '<button class="kind' + (S.kinds[S.tool] === k ? ' on' : '') + '" data-act="kind" data-v="' + k + '"><i style="background:' + (k === 'hole' ? 'radial-gradient(#000 45%, #b06bff)' : K.col) + '"></i>' + K.name + '</button>'; }).join('') + '</div>';
      } else if (!m.guess) {
        h += '<div class="center"><div class="panel glass"><h2>WHERE IS IT FASTEST?</h2><p>This planet goes round on a long oval. Make a guess, then watch its speed!</p>' +
          '<div class="row"><button class="btn primary" data-act="guess" data-v="near">NEAR THE STAR</button><button class="btn hot" data-act="guess" data-v="far">FAR FROM THE STAR</button></div></div></div>';
      }
      h += '<div class="side"><button class="btn" data-act="pause">' + (S.paused ? '▶' : '❚❚') + '</button><button class="btn" data-act="speed">' + S.speed + 'x</button>' +
        '<button class="btn" data-act="zin">+</button><button class="btn" data-act="zout">&minus;</button></div>';
      h += '</div>';
    } else if (s === 'jelly') {
      const b = JW.state.body;
      const m = S.mission;
      h = '<div class="scr">';
      if (m && m.def.jelly) h += '<div class="goal glass"><b>GOAL</b><span>' + esc(m.def.goal) + '</span><div class="checks"></div></div>';
      h += '<div class="hud-top"><span class="lbl">' + esc(b ? (b.title ? b.title + ' · ' : '') + b.name + (b.title ? ' · ' + ageText(b) : '') : '') + '</span><span class="sp"></span><button class="btn small primary" data-act="backspace">🚀 BACK TO SPACE</button></div>';
      h += '<div class="tools glass">' + JTOOLS.map((t) => '<button class="tool' + (S.jellyTool === t.id ? ' on' : '') + '" data-act="jtool" data-v="' + t.id + '">' + ICONS[t.icon] + '<span>' + t.label + '</span></button>').join('') + '</div>';
      h += '<div class="side"><button class="btn" data-act="jzin">+</button><button class="btn" data-act="jzout">&minus;</button></div>';
      if (!JW.ok) h += '<div class="center"><div class="panel glass"><h2>NO JELLY HERE</h2><p>This browser can\'t draw the jelly world (it needs WebGL).</p><button class="btn primary" data-act="backspace">BACK TO SPACE</button></div></div>';
      h += '</div>';
    } else if (s === 'school') {
      const got = MISSIONS.filter((m) => save.stars[m.id]).length;
      h = '<div class="scr"><div class="veil"></div><div class="center"><div class="panel glass" style="width:86%">' +
        '<h2>⭐ STAR SCHOOL <span style="color:var(--gold);font-size:.7em">' + got + ' / ' + MISSIONS.length + '</span></h2>' +
        '<div class="grid">' + MISSIONS.map((m, i) => '<button class="mcard" data-act="mission" data-v="' + i + '"><span class="n">MISSION ' + (i + 1) + '</span><b>' + m.name + '</b><small>' + esc(m.goal.split('.')[0].split('!')[0]) + '</small><span class="st' + (save.stars[m.id] ? '' : ' no') + '">★</span></button>').join('') + '</div>' +
        '<div class="row"><button class="btn" data-act="facts">📖 THINGS I LEARNED (' + save.learned.length + ')</button><button class="btn" data-act="home">⌂ HOME</button></div></div></div></div>';
    } else if (s === 'facts') {
      h = '<div class="scr"><div class="veil"></div><div class="center"><div class="panel glass" style="width:80%"><h2>📖 THINGS I LEARNED</h2>' +
        (save.learned.length ? '<ul class="fact-list">' + save.learned.map((id) => FACTS[id] ? '<li><b style="color:var(--gold)">' + FACTS[id].t + '</b> ' + FACTS[id].p + '</li>' : '').join('') + '</ul>' : '<p>Nothing yet! Play and Pip will tell you cool space facts.</p>') +
        '<div class="row"><button class="btn primary" data-act="school">BACK</button></div></div></div></div>';
    } else if (s === 'ready') {
      h = '<div class="scr"><div class="veil"></div><div class="center"><div class="panel glass" style="width:84%"><h2>READY-MADE SYSTEMS</h2><div class="grid four">' +
        Object.keys(PRESETS).map((k) => '<button class="mcard" data-act="preset" data-v="' + k + '"><b>' + PRESETS[k].name + '</b><small>' + PRESETS[k].blurb + '</small></button>').join('') +
        '</div><div class="row"><button class="btn" data-act="' + (S.readyFrom === 'space' ? 'play' : 'home') + '">BACK</button></div></div></div></div>';
    } else if (s === 'won') {
      const m = S.mission, f = FACTS[m.def.fact];
      const next = m.i + 1 < MISSIONS.length;
      h = '<div class="scr"><div class="center"><div class="panel glass"><div class="stars-earned">★</div><h2>MISSION DONE!</h2>' +
        (m.def.predict ? '<p><b>' + (m.guess === 'near' ? 'YOU GOT IT!' : 'GOOD GUESS!') + '</b> It goes fastest NEAR the star.</p>' : '') +
        '<p><b style="color:var(--gold)">' + f.t + '</b> ' + f.p + '</p><div class="row">' +
        (m.def.id === 'crash' ? '<button class="btn hot" data-act="seecrater">🔍 SEE THE CRATER</button>' : '') +
        '<button class="btn" data-act="mission" data-v="' + m.i + '">↺ AGAIN</button>' +
        (next ? '<button class="btn primary" data-act="mission" data-v="' + (m.i + 1) + '">NEXT ▶</button>' : '<button class="btn primary" data-act="school">ALL MISSIONS</button>') +
        '</div></div></div></div>';
    }
    ui.innerHTML = h;
    if (keepToast && S.toast) ui.appendChild(keepToast);
    if (s === 'jelly') renderChecks();
    padSel = null;
  }

  // ---------- buttons ----------
  ui.addEventListener('click', (e) => {
    const btn = e.target.closest('button'); if (!btn) return;
    AU.unlock();
    act(btn.dataset.act, btn.dataset.v, btn);
  });
  function act(a, v) {
    switch (a) {
      case 'play': AU.sfx('tool'); showScreen('space'); break;
      case 'school': AU.sfx('tool'); showScreen('school'); break;
      case 'facts': AU.sfx('tool'); S.screen = 'facts'; renderScreen(); break;
      case 'home': AU.sfx('tool'); showScreen('title'); break;
      case 'ready': AU.sfx('tool'); S.readyFrom = S.screen; S.screen = 'ready'; renderScreen(); break;
      case 'preset': AU.sfx('star'); newSandbox(v); S.screen = 'space'; S.mission = null; renderScreen(); break;
      case 'howto': openHowto(); break;
      case 'mission': AU.sfx('tool'); startMission(+v); break;
      case 'reset': AU.sfx('tool'); startMission(S.mission.i); break;
      case 'tool': AU.sfx('tool'); S.tool = v; renderScreen(); break;
      case 'kind': AU.sfx('tool'); S.kinds[S.tool] = v; renderScreen(); break;
      case 'jtool': AU.sfx('tool'); S.jellyTool = v; renderScreen(); break;
      case 'helper': save.helper = !save.helper; store(); AU.sfx('tool'); renderScreen(); break;
      case 'trails': save.trails = !save.trails; store(); AU.sfx('tool'); if (!save.trails) S.bodies.forEach((b) => { b.trail.length = 0; }); renderScreen(); break;
      case 'clear': AU.sfx('poof'); newSandbox(); renderScreen(); break;
      case 'pause': S.paused = !S.paused; AU.sfx('tap'); renderScreen(); break;
      case 'speed': S.speed = SPEEDS[(SPEEDS.indexOf(S.speed) + 1) % SPEEDS.length]; AU.sfx('tap'); renderScreen(); break;
      case 'zin': zoomAt({ x: 240, y: 135 }, 1.3); break;
      case 'zout': zoomAt({ x: 240, y: 135 }, 1 / 1.3); break;
      case 'jzin': JW.zoom(1 / 1.15); break;
      case 'jzout': JW.zoom(1.15); break;
      case 'backspace': AU.sfx('zoom'); leaveJelly(); break;
      case 'guess': S.mission.guess = v; S.paused = false; AU.sfx('tool'); renderScreen(); break;
      case 'seecrater': { const b = S.bodies.find((x) => x.group === 'planet'); if (b) { S.screen = 'mission'; enterJelly(b); const c = b.craters[b.craters.length - 1]; if (c) JW.state.R && faceCrater(c); } break; }
      case 'say': if (S.toast) say(S.toast.t + '. ' + S.toast.p); break;
      case 'toastok': AU.sfx('tap'); if (window.MickleVoice) MickleVoice.cancel(); nextToast(); break;
    }
  }
  function faceCrater(c) { const d = JW.craterDir(c); JW.open(JW.state.body, Math.atan2(d[2], d[0]), { look: d }); }

  // HOW TO PLAY + topbar buttons (menu.js moves these into the ☰ panel)
  const howto = document.getElementById('howto');
  function openHowto() { howto.hidden = false; S.wasPaused = S.paused; S.paused = true; }
  function closeHowto() { howto.hidden = true; S.paused = !!S.wasPaused; }
  document.getElementById('btn-howto').addEventListener('click', () => { if (window.MickleMenu) MickleMenu.close(); openHowto(); });
  document.getElementById('btn-howto-close').addEventListener('click', closeHowto);
  const musicBtn = document.getElementById('btn-music'), readBtn = document.getElementById('btn-read');
  function showToggles() { musicBtn.textContent = 'MUSIC: ' + (AU.musicOn ? 'ON' : 'OFF'); readBtn.textContent = 'READ ALOUD: ' + (save.read ? 'ON' : 'OFF'); }
  musicBtn.addEventListener('click', () => { AU.unlock(); AU.toggleMusic(); });
  readBtn.addEventListener('click', () => { save.read = !save.read; store(); showToggles(); if (!save.read && window.MickleVoice) MickleVoice.cancel(); });
  AU.onChange(showToggles); showToggles();

  // ---------- keyboard ----------
  document.addEventListener('keydown', (e) => {
    AU.unlock();
    const k = e.key;
    if (!howto.hidden) { if (k === 'Escape' || k === 'Enter' || k === ' ') { closeHowto(); e.preventDefault(); } return; }
    if (k === 'm' || k === 'M') { AU.toggleMusic(); return; }
    if (S.screen === 'space' || S.screen === 'mission') {
      const t = TOOLS.find((x) => x.key === k); if (t && toolAllowed(t.id)) { act('tool', t.id); return; }
      if (k === ' ') { act('pause'); e.preventDefault(); return; }
      if (k === '+' || k === '=') { act('zin'); return; }
      if (k === '-' || k === '_') { act('zout'); return; }
      if (k === 'Escape') { if (S.aim) cancelAim(); else act(S.mission ? 'school' : 'home'); return; }
    } else if (S.screen === 'jelly') {
      const i = parseInt(k, 10); if (i >= 1 && i <= JTOOLS.length) { act('jtool', JTOOLS[i - 1].id); return; }
      if (k === 'Escape') { act('backspace'); return; }
      if (k === '+' || k === '=') { act('jzin'); return; }
      if (k === '-' || k === '_') { act('jzout'); return; }
    } else if (k === 'Escape' && S.screen !== 'title') { act(S.screen === 'facts' ? 'school' : 'home'); }
  });

  // ---------- Xbox 360 controller ----------
  let padSel = null, padDown = false;
  function padButtons() { return [...ui.querySelectorAll('button')].filter((b) => b.offsetParent !== null && !b.disabled); }
  function padNav(dx, dy) {
    const list = padButtons(); if (!list.length) return;
    if (!padSel || !list.includes(padSel)) { padSel = list[0]; markSel(); return; }
    const r0 = padSel.getBoundingClientRect(), c0 = { x: r0.left + r0.width / 2, y: r0.top + r0.height / 2 };
    let best = null, bs = Infinity;
    for (const b of list) {
      if (b === padSel) continue;
      const r = b.getBoundingClientRect(), c = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      const ddx = c.x - c0.x, ddy = c.y - c0.y;
      const along = ddx * dx + ddy * dy; if (along <= 4) continue;
      const side = Math.abs(ddx * dy) + Math.abs(ddy * dx);
      const sc = along + side * 2.5;
      if (sc < bs) { bs = sc; best = b; }
    }
    if (best) { padSel = best; markSel(); AU.sfx('tap'); }
  }
  function markSel() { ui.querySelectorAll('.sel').forEach((b) => b.classList.remove('sel')); if (padSel) padSel.classList.add('sel'); }
  function pollPad(dt) {
    if (!window.Pad360) return;
    Pad360.poll();
    if (!Pad360.connected()) return;
    const B = Pad360.BTN;
    const anyBtn = [B.A, B.B, B.X, B.Y, B.LB, B.RB, B.START].some((i) => Pad360.pressed(i));
    if (anyBtn) AU.unlock();
    if (!howto.hidden) { if (Pad360.pressed(B.A) || Pad360.pressed(B.B)) closeHowto(); return; }
    const playing = S.screen === 'space' || S.screen === 'mission' || S.screen === 'jelly';
    const hasOverlay = ui.querySelector('.center .panel');
    if (S.toast && Pad360.pressed(B.Y) && !playing) { nextToast(); return; }
    if (!playing || hasOverlay) {
      if (Pad360.dxPressed()) padNav(Pad360.dxPressed(), 0);
      if (Pad360.dyPressed()) padNav(0, Pad360.dyPressed());
      if (Pad360.pressed(B.A)) { if (padSel) padSel.click(); else padNav(0, 1); }
      if (Pad360.pressed(B.B)) act(S.screen === 'facts' ? 'school' : S.screen === 'title' ? 'none' : 'home');
      return;
    }
    // pointer for playing screens: left stick
    const lx = Pad360.axis(0), ly = Pad360.axis(1), rx = Pad360.axis(2), ry = Pad360.axis(3);
    const cur = S.cursor;
    if (lx || ly) { cur.x = Math.max(0, Math.min(W, cur.x + lx * 220 * dt)); cur.y = Math.max(0, Math.min(H, cur.y + ly * 220 * dt)); cur.show = 3; if (padDown) move(cur.x, cur.y); }
    if (cur.show > 0) cur.show -= dt * 0.3;
    if (Pad360.pressed(B.A)) { cur.show = 3; padDown = true; down(cur.x, cur.y); }
    if (Pad360.released(B.A) && padDown) { padDown = false; up(cur.x, cur.y); }
    if (S.toast && Pad360.pressed(B.START)) nextToast();
    if (S.screen === 'jelly') {
      if (rx || ry) JW.spin(rx * 2.2 * dt, ry * 2.2 * dt);
      const lt = Pad360.down(B.LT), rt = Pad360.down(B.RT);
      if (rt) JW.zoom(Math.pow(0.5, dt)); if (lt) JW.zoom(Math.pow(2, dt));
      if (Pad360.pressed(B.LB) || Pad360.pressed(B.RB)) { const i = JTOOLS.findIndex((t) => t.id === S.jellyTool); const n = (i + (Pad360.pressed(B.RB) ? 1 : -1) + JTOOLS.length) % JTOOLS.length; act('jtool', JTOOLS[n].id); }
      if (Pad360.pressed(B.B)) act('backspace');
      return;
    }
    if (rx || ry) { S.cam.x += rx * 260 * dt / S.cam.zoom; S.cam.y += ry * 260 * dt / S.cam.zoom; S.camGoal = null; }
    if (Pad360.down(B.RT)) zoomAt({ x: 240, y: 135 }, Math.pow(2, dt)); if (Pad360.down(B.LT)) zoomAt({ x: 240, y: 135 }, Math.pow(0.5, dt));
    if (Pad360.pressed(B.LB) || Pad360.pressed(B.RB)) {
      const tools = TOOLS.filter((t) => toolAllowed(t.id)); const i = tools.findIndex((t) => t.id === S.tool);
      const n = (i + (Pad360.pressed(B.RB) ? 1 : -1) + tools.length) % tools.length; act('tool', tools[n].id);
    }
    if (Pad360.pressed(B.X)) act('pause');
    if (Pad360.pressed(B.Y)) { const b = bodyAt(cur.x, cur.y, 14); if (b && (b.group === 'planet' || b.group === 'moon')) enterJelly(b); else if (S.toast) nextToast(); }
    if (Pad360.pressed(B.B)) { if (S.aim) { cancelAim(); padDown = false; } else act(S.mission ? 'school' : 'home'); }
    if (Pad360.pressed(B.BACK)) { const sub = SUBKINDS[S.tool]; if (sub) { const i = sub.indexOf(S.kinds[S.tool]); act('kind', sub[(i + 1) % sub.length]); } }
  }

  // ---------- stage sizing: the UI's font follows the frame ----------
  function fitUI() { ui.style.fontSize = Math.max(8, stage.clientWidth / 62) + 'px'; }
  if (window.ResizeObserver) new ResizeObserver(fitUI).observe(stage); else window.addEventListener('resize', fitUI);
  fitUI();

  // ---------- main loop ----------
  let last = performance.now(), trailT = 0;
  function loop(now) {
    const frameMs = now - last;
    const dt = Math.min(0.05, frameMs / 1000); last = now;
    S.time += dt;
    pollPad(dt);
    AU.tick();
    if (S.toast && S.time > S.toast.until && !(window.speechSynthesis && speechSynthesis.speaking)) nextToast();
    const running = S.screen !== 'jelly';
    if (!S.paused && howto.hidden && (running || S.screen === 'jelly')) {
      simulate(dt);
      if (S.screen !== 'title' && S.screen !== 'school' && S.screen !== 'facts' && S.screen !== 'ready') track(dt);
      else if (S.demo) { track(dt); demoTick(dt); }
      trailT += dt * S.speed;
      if (trailT > 0.05) { trailT = 0; for (const b of S.bodies) { if (b.group === 'star') continue; b.trail.push([b.x, b.y]); if (b.trail.length > 140) b.trail.shift(); } }
      if (S.aim && S.aim.moved && (Math.floor(S.time * 10) !== Math.floor((S.time - dt) * 10))) updateAim();
    }
    for (const p of S.parts) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.97; p.vy *= 0.97; }
    S.parts = S.parts.filter((p) => p.t < p.life);
    for (const p of S.pops) p.t += dt;
    S.pops = S.pops.filter((p) => p.t < 1.6);
    // camera: the title drifts gently; missions can follow a planet
    if (S.demo) { S.cam.zoom += (0.62 + Math.sin(S.time * 0.07) * 0.08 - S.cam.zoom) * dt * 0.5; }
    if (S.camGoal) {
      const g = S.camGoal;
      if (g.follow) { const b = S.bodies.find((x) => x.id === g.follow); if (b) { S.cam.x += (b.x - S.cam.x) * Math.min(1, dt * 3); S.cam.y += (b.y - S.cam.y) * Math.min(1, dt * 3); } }
      if (g.zoom) S.cam.zoom += (g.zoom - S.cam.zoom) * Math.min(1, dt * 2);
    }
    if (S.screen === 'jelly' || (S.screen === 'won' && JW.state.body)) {
      JW.update(S.paused ? 0 : dt, frameMs);
      JW.render();
      octx.clearRect(0, 0, W, H);
      JW.drawOver(octx);
      if (S.cursor.show > 0) { octx.strokeStyle = '#67e8f9'; octx.lineWidth = 1.5; octx.beginPath(); octx.arc(S.cursor.x, S.cursor.y, 6, 0, Math.PI * 2); octx.stroke(); }
    } else {
      drawSpace(dt);
    }
    requestAnimationFrame(loop);
  }

  // ---------- go ----------
  showScreen('title');
  requestAnimationFrame(loop);

  window.JellyGalaxyDebug = { S, P, JW, act, startMission, enterJelly, leaveJelly, MISSIONS, PRESETS, learn, save };
})();
