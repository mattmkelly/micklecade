// Jelly Galaxy: build a solar system with real gravity, then zoom in to squish a planet's jelly world.
// Screens: title (a live demo system behind glass menus) -> SPACE (sandbox) / STAR SCHOOL (missions)
// -> JELLY (one planet's raymarched world, jelly.js). Physics in physics.js, sound in audio.js.
(function () {
  'use strict';
  const P = window.GalaxyPhys, JW = window.JellyWorld, AU = window.GalaxyAudio;
  let W = 480, H = 270;           // the 2D frame: sideways 480 x 270, upright (html.tall) 270 x 480
  const TILT = 0.95, TOP = 1.55;   // camera pitch: tilted 3D view / straight down
  const stage = document.getElementById('stage');
  const cvSpace = document.getElementById('space'), cvJelly = document.getElementById('jelly'), cvOver = document.getElementById('over');
  const ui = document.getElementById('ui'), flashEl = document.getElementById('flash');
  Space3D.init(cvSpace, { touch: ('ontouchstart' in window) || navigator.maxTouchPoints > 0 });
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
    cam: { x: 0, y: 0, zoom: 0.75, yaw: 0, pitch: TILT }, pitchGoal: null, camGoal: null, aim: null, grab: null, parts: [], pops: [], shake: 0,
    mission: null, demo: false, toast: null, toastQ: [], jellyFrom: null, cursor: { x: 240, y: 135, show: 0 },
    jellyTool: 'spin', time: 0, starsBg: [], size: { planet: 2, moon: 2, star: 2 }, edit: null, follow: null, followPick: false, cine: null,
  };
  const SPEEDS = [0.5, 1, 2, 4];
  for (let i = 0; i < 170; i++) S.starsBg.push({ x: Math.random() * 2 - 1, y: Math.random() * 2 - 1, z: 0.15 + Math.random() * 0.85, tw: Math.random() * 6 });

  // ---------- world <-> screen ----------
  // through the 3D camera: physics plane point -> frame point { x, y, k (pixels per step), behind }, and back
  const toScreen = (x, y) => Space3D.project(x, y, 0);
  const toWorld = (sx, sy) => Space3D.pick(sx, sy) || { x: S.cam.x, y: S.cam.y };
  function camAt(zoom) { S.cam = { x: 0, y: 0, zoom, yaw: S.cam ? S.cam.yaw : 0, pitch: S.cam ? S.cam.pitch : TILT }; }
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
    size: { t: 'BIGGER PULLS HARDER!', p: 'A bigger planet has more stuff in it, so its gravity pulls harder. Shrink a planet that has a moon and the moon might drift away!' },
    wells: { t: 'GRAVITY WELLS!', p: 'Heavy things bend space, like a bowling ball on a trampoline. Things roll down into the dips: that is gravity! Stars make deep wells, and bigger planets make deeper dimples.' },
    starsize: { t: 'STAR SIZES!', p: 'Red dwarfs are small and cool. Blue giants are huge and super hot. A bigger star is heavier and pulls harder, so its planets may swing onto new ovals!' },
    starmerge: { t: 'TWO STARS BECAME ONE!', p: 'When stars crash, the smaller one sinks into the bigger, puffier one, and they turn into one bigger, heavier star. Astronomers have found real stars made this way!' },
    holestar: { t: 'A BLACK HOLE ATE A STAR!', p: 'Even the biggest star cannot escape a black hole. It gets pulled apart and swallowed, and the black hole grows a little.' },
    gas: { t: 'NO GROUND ON A GAS GIANT!', p: 'A gas giant is a huge ball of gas and clouds with no solid ground, so nothing can make a crater. In 1994 a comet hit Jupiter and left dark spots bigger than Earth that slowly swirled away.' },
    sol: { t: 'OUR SOLAR SYSTEM!', p: 'This is our Sun, SOL, and its 8 planets, each where it really is today. To fit, they are squeezed close and made big. Each one shows its real age: about 4.5 BILLION years! The biggest moons are here too (Saturn has more than 270 moons and Jupiter more than 90). Triton goes round Neptune BACKWARDS! Tap REAL SCALE to see how far apart they really are.' },
    solreal: { t: 'SPACE IS HUGE!', p: 'This is the REAL size and the REAL distance. The planets are so tiny next to the gaps between them that you cannot even see them, so rings show where they are. Zoom out to find Jupiter, then all the way to Neptune!' },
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
  // stars get names too, and a star's name names its whole solar system ("THE SUNNY SYSTEM")
  const STAR_NAMES = ['SUNNY', 'BLAZE', 'GLOWY', 'SPARKLE', 'TOASTY', 'GOLDIE', 'FLARE', 'BEAMO', 'SIZZLE', 'DAZZLE', 'EMBER', 'TWINKLE TOES',
    'SUNBUN', 'LUMI', 'RADIA', 'HOTCAKE', 'NOVA', 'GLIMMER', 'SOLLY', 'BRIGHTY'];
  function nameFor(b) {
    if (b.title || (b.group !== 'planet' && b.group !== 'moon' && b.group !== 'star')) return;
    const list = b.group === 'star' ? STAR_NAMES : NAMES;
    const used = new Set(S.bodies.map((c) => c.title));
    const free = list.filter((n) => !used.has(n));
    b.title = free.length ? free[Math.floor(Math.random() * free.length)] : list[b.id % list.length] + ' ' + (Math.floor(b.id / list.length) + 1);
  }
  // the system is named after its heaviest star
  function sysName() {
    let best = null; for (const b of S.bodies) if (b.group === 'star' && (!best || b.m > best.m)) best = b;
    if (best && !best.title) nameFor(best);
    return best ? 'THE ' + best.title + ' SYSTEM' : '';
  }
  // the real ones (OUR SOLAR SYSTEM) show their true age: about 4.5 billion years, from rocks and meteorites
  function ageText(b) { if (b.solAge) return b.solAge + ' BILLION YEARS OLD'; const y = b.years || 0; return y === 0 ? 'BRAND NEW' : y === 1 ? '1 YEAR OLD' : y + ' YEARS OLD'; }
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
  // sizes: radius times s, and mass times s cubed (a bigger ball holds a lot more stuff), so a bigger planet pulls harder
  const SIZES = [{ n: 'TINY', s: 0.6 }, { n: 'SMALL', s: 0.8 }, { n: 'MEDIUM', s: 1 }, { n: 'BIG', s: 1.3 }, { n: 'HUGE', s: 1.6 }];
  function sizeOf(b) { return b.sizeI == null ? 2 : b.sizeI; }
  // real stars are different: a star twice as wide is only a bit over twice as heavy (mass ~ radius^1.25)
  function massF(group, f) { return group === 'star' ? Math.pow(f, 1.25) : f * f * f; }
  function setSize(b, i) {
    i = Math.max(0, Math.min(SIZES.length - 1, i));
    const f = SIZES[i].s / SIZES[sizeOf(b)].s;
    b.r = Math.min(b.group === 'star' ? 70 : 22, b.r * f); b.m *= massF(b.group, f); b.sizeI = i;
  }
  function placeSize(kind) { const g = P.KINDS[kind].group; return S.mission || S.size[g] == null ? 2 : S.size[g]; }
  function stars() { return S.bodies.filter((b) => b.group === 'star'); }
  function hostAt(x, y, m) { return P.hostOf({ x, y, m, r: 1 }, S.bodies); }

  // ready-made systems
  function circleAround(host, kind, dist, ang, dir) {
    const x = host.x + Math.cos(ang) * dist, y = host.y + Math.sin(ang) * dist;
    const v = P.circleVel(host, x, y, dir);
    return addBody(kind, x, y, v.vx, v.vy);
  }

  // ---------- OUR SOLAR SYSTEM: the real planets, each where it really is today ----------
  // a = distance from the Sun (AU, Earth's distance), e = how oval, L0 + Lr = where it was in 2000 and how far it goes
  // each century (degrees), w = where its closest point is, R = size (Earths), Mm = mass (Earths).
  // fd / fr = its spot and size on the squeezed-up FUN SCALE.
  const SOL = [
    { t: 'MERCURY', age: 4.5, kind: 'rocky', paint: { land: 8, sea: 'none' }, col: '#a8a4bc', a: 0.387, e: 0.2056, L0: 252.2503, Lr: 149472.6741, w: 77.4578, R: 0.383, Mm: 0.0553, fd: 36, fr: 4 },
    { t: 'VENUS', age: 4.5, kind: 'rocky', paint: { land: 3, sea: 'none' }, col: '#f0c070', a: 0.7233, e: 0.0068, L0: 181.9791, Lr: 58517.8154, w: 131.6025, R: 0.949, Mm: 0.815, fd: 54, fr: 6.5 },
    { t: 'EARTH', age: 4.54, kind: 'ocean', col: '#4aa8ff', a: 1, e: 0.0167, L0: 100.4646, Lr: 35999.3724, w: 102.9377, R: 1, Mm: 1, fd: 80, fr: 7 },
    { t: 'MARS', age: 4.6, kind: 'rocky', paint: { land: 4, sea: 'none' }, col: '#d8402e', a: 1.5237, e: 0.0934, L0: -4.5534, Lr: 19140.3027, w: -23.9433, R: 0.532, Mm: 0.107, fd: 112, fr: 5 },
    { t: 'JUPITER', age: 4.6, kind: 'giant', paint: { ring: false }, col: '#f0b46a', a: 5.2029, e: 0.0484, L0: 34.3964, Lr: 3034.7461, w: 14.7284, R: 11.21, Mm: 317.8, fd: 165, fr: 18 },
    { t: 'SATURN', age: 4.5, kind: 'giant', paint: { land: 6, ring: true }, col: '#ffd34d', a: 9.5367, e: 0.0539, L0: 49.9542, Lr: 1222.4936, w: 92.5989, R: 9.45, Mm: 95.2, fd: 215, fr: 15 },
    { t: 'URANUS', age: 4.5, kind: 'giant', paint: { land: 7, style: 'plain', ring: false }, col: '#7af0c8', a: 19.189, e: 0.0473, L0: 313.2381, Lr: 428.482, w: 170.9543, R: 4.01, Mm: 14.5, fd: 260, fr: 10 },
    { t: 'NEPTUNE', age: 4.5, kind: 'giant', paint: { land: 5, style: 'plain', ring: false }, col: '#4aa8ff', a: 30.07, e: 0.0086, L0: -55.12, Lr: 218.4595, w: 44.9648, R: 3.88, Mm: 17.1, fd: 300, fr: 10 },
  ];
  // the big named moons (FUN SCALE only: at real scale they are far too small and close to see). d = distance from
  // the planet, r = size, dir -1 = goes round backwards (Triton!), land = its colour (jelly.js LAND)
  const SOL_MOONS = {
    EARTH: [{ t: 'THE MOON', d: 12, r: 2.5, age: 4.51 }],
    MARS: [{ t: 'PHOBOS', d: 7.5, r: 1.2, land: 3 }, { t: 'DEIMOS', d: 10, r: 1, land: 8 }],
    JUPITER: [{ t: 'IO', d: 24, r: 2.2, land: 6 }, { t: 'EUROPA', d: 29, r: 2, land: 8 }, { t: 'GANYMEDE', d: 34, r: 2.7 }, { t: 'CALLISTO', d: 39, r: 2.5, land: 9 }],
    SATURN: [{ t: 'RHEA', d: 36, r: 1.6 }, { t: 'TITAN', d: 43, r: 2.6, land: 3 }],
    URANUS: [{ t: 'TITANIA', d: 16, r: 1.6 }, { t: 'OBERON', d: 20, r: 1.5, land: 8 }],
    NEPTUNE: [{ t: 'TRITON', d: 16, r: 1.8, land: 1, dir: -1 }],
  };
  // and each planet heavy enough to hold its moons close (nothing else feels a planet's pull here)
  const SOL_FUN_M = { EARTH: 1.2e6, MARS: 2e5, JUPITER: 6e6, SATURN: 3e6, URANUS: 2e5, NEPTUNE: 1.2e5 };
  // REAL SCALE: 1 AU = 80 space steps, and one Earth year takes SOL_YEAR seconds (at 1x)
  const SOL_AU = 80, SOL_YEAR = 12, SOL_SUN_R = 109.2, AU_IN_EARTHS = 23455;
  const SOL_M = 4 * Math.PI * Math.PI * Math.pow(SOL_AU, 3) / (SOL_YEAR * SOL_YEAR);
  const jdNow = () => Date.now() / 86400000 + 2440587.5;
  // where a planet is on day jd: its angle round the Sun (true longitude) and how far (AU)
  function solWhere(p, jd) {
    const T = (jd - 2451545) / 36525, d = Math.PI / 180;
    const L = (p.L0 + p.Lr * T) * d, w = p.w * d, M = L - w, e = p.e;
    const nu = M + (2 * e - e * e * e / 4) * Math.sin(M) + 1.25 * e * e * Math.sin(2 * M);
    return { th: nu + w, nu, r: p.a * (1 - e * e) / (1 + e * Math.cos(nu)) };
  }
  function makeSol(real, jd) {
    S.bodies = [];
    const sun = addBody('sun', 0, 0); sun.title = 'SOL'; sun.sol = true; sun.solAge = 4.6;
    if (real) { sun.m = SOL_M; sun.r = SOL_SUN_R * SOL_AU / AU_IN_EARTHS; }
    for (const p of SOL) {
      const q = solWhere(p, jd);
      let b;
      if (real) {
        // the real oval orbit: position and speed from Kepler (y is flipped so they go round the usual way on screen)
        const r = q.r * SOL_AU, x = Math.cos(q.th) * r, y = -Math.sin(q.th) * r;
        const h = Math.sqrt(SOL_M / (p.a * SOL_AU * (1 - p.e * p.e))), vr = h * p.e * Math.sin(q.nu), vt = h * (1 + p.e * Math.cos(q.nu));
        b = addBody(p.kind, x, y, vr * Math.cos(q.th) - vt * Math.sin(q.th), -(vr * Math.sin(q.th) + vt * Math.cos(q.th)));
        b.r = p.R * SOL_AU / AU_IN_EARTHS; b.m = SOL_M * p.Mm / 333000;
      } else {
        b = circleAround(sun, p.kind, p.fd, -q.th);
        b.r = p.fr; if (SOL_FUN_M[p.t]) b.m = SOL_FUN_M[p.t];
      }
      b.title = p.t; b.col = p.col; b.sol = true; b.host = b.solHost = sun.id; b.solAge = p.age; if (p.paint) b.paint = Object.assign({}, p.paint);
      if (!real) (SOL_MOONS[p.t] || []).forEach((q, k) => {
        const mo = circleAround(b, 'moon', q.d, k * 2.1 + 0.4, q.dir || 1);
        mo.r = q.r; mo.title = q.t; mo.sol = true; mo.host = mo.solHost = b.id; mo.solAge = q.age || 4.5;
        if (q.land != null) mo.paint = { land: q.land, sea: 'none' };
      });
    }
    S.sol = { real, jd0: jd, t: 0, year: real ? SOL_YEAR : 2 * Math.PI * Math.sqrt(Math.pow(SOL[2].fd, 3) / sun.m) };
    camAt(real ? 0.9 : 0.5); S.cam.pitch = TILT; S.camGoal = null;
    learn(real ? 'solreal' : 'sol', true);
  }
  function solDay() { return S.sol ? S.sol.jd0 + S.sol.t / S.sol.year * 365.25 : 0; }
  function solDateText() {
    if (!S.sol) return '';
    const d = new Date((solDay() - 2440587.5) * 86400000), days = Math.round(S.sol.t / S.sol.year * 365.25);
    return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) + (days ? ' · +' + days.toLocaleString() + ' DAYS' : ' · TODAY');
  }
  const PRESETS = {
    sol: { name: '☀️ OUR SOLAR SYSTEM', blurb: 'The real Sun and 8 planets, each where it is today. Try REAL SCALE!', make() { makeSol(false, jdNow()); } },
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
    AU.sfx('win'); burstScreen(W / 2, H / 2, '#ffd34d', 40);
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
      if (S.sol) S.sol.t += P.STEP;
      const crashes = P.findCrashes(S.bodies);
      for (const c of crashes) crash(c);
    }
    if (n >= 40) acc = 0;
    // keep the whole system from drifting off (moving the camera's frame changes no physics)
    let px = 0, py = 0, m = 0;
    if (!S.sol) for (const b of S.bodies) { px += b.vx * b.m; py += b.vy * b.m; m += b.m; }      // (OUR SOLAR SYSTEM's Sun stays put)
    if (m > 0 && stars().length) { px /= m; py /= m; for (const b of S.bodies) { b.vx -= px; b.vy -= py; } }
    // gone to deep space?
    for (const b of S.bodies) if (!b.sol && Math.hypot(b.x - S.cam.x, b.y - S.cam.y) > P.FAR && b.group !== 'star') b.gone = true;
    for (const b of S.bodies) if (b.gone) {
      if (b.group === 'planet' || b.group === 'moon') { learn('escape'); if (!S.demo) AU.sfx('escape'); }
      missionEvent({ type: 'escape', body: b });
    }
    S.bodies = S.bodies.filter((b) => !b.gone && !b.eaten);
  }

  function crash(c) {
    const { big, small, vRel } = c;
    const ang = Math.atan2(c.ny, c.nx);
    if (S.follow && S.follow.id === small.id) S.follow.id = big.id;   // keep riding with whoever swallowed it
    const ix = big.x + Math.cos(ang) * big.r, iy = big.y + Math.sin(ang) * big.r;
    small.eaten = true;
    if (big.group === 'star') {
      P.merge(big, small);
      big.flash = 1;
      burst(ix, iy, '#ffcf6b', 14, 50);
      AU.sfx('gulp');
      if (small.group === 'star') learn(big.kind === 'hole' ? 'holestar' : 'starmerge', true);
      else if (small.group !== 'small') learn('fall');
      missionEvent({ type: 'fall', body: small });
      if (S.screen === 'jelly' && JW.state.body === small) leaveJelly();
      return;
    }
    const E = 0.5 * small.m * vRel * vRel;
    const size = Math.max(0.1, Math.min(0.42, 0.1 + 0.055 * Math.log10(Math.max(1, E / 1e5))));
    const ratio = small.m / big.m;
    // the planet is turning: store the crater in the planet's own frame (three's rotation.y = spinA)
    big.craters.push({ ang: ang + (big.spinA || 0), lat: (Math.random() - 0.5) * 0.9, size: ratio > 0.25 ? 0.45 : size, t: S.time });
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
    } else learn(big.kind === 'giant' ? 'gas' : 'crash');
    missionEvent({ type: 'crash', body: big, by: small });
    popText(ix, iy, big.kind === 'giant' ? 'SPLOOSH!' : 'CRATER!');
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
      // OUR SOLAR SYSTEM keeps its real hosts: every planet goes round the Sun, the Moon round Earth
      const host = b.solHost ? S.bodies.find((x) => x.id === b.solHost) || P.hostOf(b, S.bodies) : P.hostOf(b, S.bodies);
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
  // three.js (space3d.js) draws the stars, planets (their real jelly worlds), rings and trails;
  // this 2D canvas on top draws labels, sparks, comet tails, the aim arrow and the path preview.
  function drawSpace(dt) {
    if (S.shake > 0) {
      S.cam.sx = (Math.random() - 0.5) * S.shake / S.cam.zoom; S.cam.sy = (Math.random() - 0.5) * S.shake / S.cam.zoom;
      S.shake *= Math.pow(0.02, dt); if (S.shake < 0.2) S.shake = 0;
    } else { S.cam.sx = 0; S.cam.sy = 0; }
    Space3D.updateCamera(S.cam);
    Space3D.sync(S.bodies, dt, { trails: save.trails, wells: save.wells && !S.demo ? S.cam : null });
    Space3D.render();
    const c = octx;
    c.clearRect(0, 0, W, H);
    for (const b of S.bodies) drawBodyOver(c, b);
    // particles
    for (const p of S.parts) {
      const q = p.world ? toScreen(p.x, p.y) : p;
      if (q.behind) continue;
      const f = p.t / p.life;
      c.globalAlpha = 1 - f; c.fillStyle = p.col;
      const r = p.star ? 2.2 * (1 - f) + 0.6 : 1.4 * (1 - f) + 0.4;
      c.fillRect(q.x - r / 2, q.y - r / 2, r, r);
    }
    c.globalAlpha = 1;
    // pop-up words
    c.textAlign = 'center'; c.textBaseline = 'middle';
    for (const p of S.pops) {
      const q = toScreen(p.x, p.y); if (q.behind) continue; const f = p.t / 1.6;
      c.globalAlpha = Math.min(1, (1 - f) * 2); c.font = '900 10px system-ui, sans-serif';
      c.lineWidth = 3; c.strokeStyle = 'rgba(20,8,50,.9)'; c.strokeText(p.text, q.x, q.y - f * 16);
      c.fillStyle = '#ffe680'; c.fillText(p.text, q.x, q.y - f * 16);
    }
    c.globalAlpha = 1;
    drawAim(c);
    // speed meter for the NEAR AND FAR mission
    for (const b of S.bodies) if (b.showSpeed && b.orbit) {
      const q = toScreen(b.x, b.y); if (q.behind) continue; const rr = b.r * q.k;
      c.font = '800 9px system-ui, sans-serif'; c.fillStyle = '#fff'; c.strokeStyle = 'rgba(0,0,0,.7)'; c.lineWidth = 3; c.textAlign = 'center';
      const txt = 'SPEED ' + Math.round(b.orbit.v);
      c.strokeText(txt, q.x, q.y - rr - 9); c.fillText(txt, q.x, q.y - rr - 9);
      const w = Math.min(60, b.orbit.v / 6);
      c.fillStyle = 'rgba(255,255,255,.2)'; c.fillRect(q.x - 30, q.y + rr + 6, 60, 4);
      c.fillStyle = '#4ade80'; c.fillRect(q.x - 30, q.y + rr + 6, w, 4);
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
  }

  // the 2D extras for one body: comet tail, crash flash, name + age label, the "tap me" ring
  function drawBodyOver(c, b) {
    if (!b.title) nameFor(b);
    if (b.flash > 0.01) b.flash *= b.group === 'star' ? 0.95 : 0.93;
    const q = toScreen(b.x, b.y);
    if (q.behind || q.x < -60 || q.x > W + 60 || q.y < -60 || q.y > H + 60) return;
    const r = Math.max(b.group === 'small' ? 1.2 : 2, b.r * q.k);
    // REAL SCALE: the planets are far too small to see, so a ring in each one's colour shows where it is
    if (b.sol && S.sol && S.sol.real && b.r * q.k < 3) {
      c.globalAlpha = 0.55 + 0.25 * Math.sin(S.time * 3 + b.id); c.strokeStyle = b.group === 'star' ? '#ffd34d' : b.col; c.lineWidth = 1.1;
      c.beginPath(); c.arc(q.x, q.y, b.group === 'star' ? 6 : 4.5, 0, Math.PI * 2); c.stroke(); c.globalAlpha = 1;
      c.fillStyle = b.group === 'star' ? '#fff3c0' : b.col; c.fillRect(q.x - 0.6, q.y - 0.6, 1.2, 1.2);
    }
    if (b.kind === 'comet') {
      // tail points away from the nearest star, longer when close
      const st = nearestStar(b);
      if (st) {
        const dx = b.x - st.x, dy = b.y - st.y, d = Math.hypot(dx, dy) || 1;
        const len = Math.min(60, 4000 / d) + 6 / Math.max(0.2, q.k);
        const t = toScreen(b.x + dx / d * len, b.y + dy / d * len);
        if (!t.behind) {
          const g = c.createLinearGradient(q.x, q.y, t.x, t.y); g.addColorStop(0, 'rgba(200,240,255,.9)'); g.addColorStop(1, 'rgba(120,200,255,0)');
          c.strokeStyle = g; c.lineWidth = Math.max(2, r * 1.6); c.lineCap = 'round';
          c.beginPath(); c.moveTo(q.x, q.y); c.lineTo(t.x, t.y); c.stroke();
        }
      }
      return;
    }
    if (b.group === 'star' && !S.demo && !S.cine && b.title) {
      const ty = q.y - r * 1.25 - 5;
      c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.lineJoin = 'round';
      c.font = '900 7.5px system-ui, sans-serif'; c.lineWidth = 2.5; c.strokeStyle = 'rgba(12,6,34,.85)';
      c.strokeText('★ ' + b.title, q.x, ty); c.fillStyle = b.kind === 'hole' ? '#d8b4fe' : '#ffe9a0'; c.fillText('★ ' + b.title, q.x, ty);
      if (b.solAge) { c.font = '800 5.5px system-ui, sans-serif'; c.strokeText(ageText(b), q.x, ty + 7); c.fillStyle = '#ffd34d'; c.fillText(ageText(b), q.x, ty + 7); }
    }
    if (b.group === 'star' && S.edit && S.edit.b === b) {
      c.strokeStyle = '#67e8f9'; c.lineWidth = 1.4; c.setLineDash([3, 2.5]); c.lineDashOffset = -S.time * 8;
      c.beginPath(); c.arc(q.x, q.y, r + 5, 0, Math.PI * 2); c.stroke(); c.setLineDash([]);
    }
    if (b.group !== 'planet' && b.group !== 'moon') return;
    if (b.flash > 0.02) { c.globalAlpha = b.flash; c.fillStyle = '#fff6d0'; c.beginPath(); c.arc(q.x, q.y, r * 1.6, 0, Math.PI * 2); c.fill(); c.globalAlpha = 1; }
    // name + age label (moons only when zoomed in, so it doesn't get crowded)
    if (!S.demo && !S.cine && b.title && (b.group === 'planet' || q.k >= 1.4)) {
      const ty = q.y - r * (b.kind === 'giant' ? 1.5 : 1.1) - 3;
      c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.lineJoin = 'round';
      const small = b.group === 'moon';
      c.font = '900 ' + (small ? 5.5 : 7) + 'px system-ui, sans-serif';
      c.lineWidth = 2.5; c.strokeStyle = 'rgba(12,6,34,.85)'; c.strokeText(b.title, q.x, ty - (small ? 5 : 6));
      c.fillStyle = '#ffffff'; c.fillText(b.title, q.x, ty - (small ? 5 : 6));
      c.font = '800 ' + (small ? 4.5 : 5.5) + 'px system-ui, sans-serif';
      c.strokeText(ageText(b), q.x, ty); c.fillStyle = '#ffd34d'; c.fillText(ageText(b), q.x, ty);
    }
    if (S.edit && S.edit.b === b) {
      c.strokeStyle = '#67e8f9'; c.lineWidth = 1.4; c.setLineDash([3, 2.5]); c.lineDashOffset = -S.time * 8;
      c.beginPath(); c.arc(q.x, q.y, r + 4.5, 0, Math.PI * 2); c.stroke(); c.setLineDash([]);
    }
    // "tap me" ring for planets when nothing else is happening
    if (b.group === 'planet' && !S.demo && !S.cine && !S.aim && r > 2.5) {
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
      const q2 = toScreen(a.x2, a.y2);
      for (const d of a.dots) { const qd = toScreen(d[0], d[1]); if (Math.hypot(qd.x - q2.x, qd.y - q2.y) < 9) { a.x2 = d[0]; a.y2 = d[1]; a.snapped = true; } }
    }
    const v = aimVelocity(a);
    const k = P.KINDS[a.kind], sz = SIZES[placeSize(a.kind)].s;
    a.pred = P.predict(S.bodies, { x: a.x, y: a.y, vx: v.vx, vy: v.vy, m: k.m * massF(k.group, sz), r: k.r * sz, group: k.group }, a.kind === 'comet' || a.kind === 'rock' ? 8 : 12, 1 / 50);
  }
  function drawAim(c) {
    const a = S.aim; if (!a) return;
    const p0 = toScreen(a.x, a.y), p1 = toScreen(a.x2, a.y2);
    if (a.host && a.moved) {
      // dashed ESCAPE ring: push past it and it never comes back
      c.setLineDash([3, 4]); c.strokeStyle = 'rgba(255,120,120,.55)'; c.lineWidth = 1;
      // (a circle in the orbital plane, so it looks like an oval when the view is tilted)
      c.beginPath(); let top = null;
      for (let i = 0; i <= 48; i++) { const an = i / 48 * Math.PI * 2, q = toScreen(a.x + Math.cos(an) * a.escR, a.y + Math.sin(an) * a.escR); if (i === 0) c.moveTo(q.x, q.y); else c.lineTo(q.x, q.y); if (!top || q.y < top.y) top = q; }
      c.stroke(); c.setLineDash([]);
      c.font = '800 7px system-ui, sans-serif'; c.fillStyle = 'rgba(255,150,150,.85)'; c.textAlign = 'center';
      c.fillText('ESCAPE', top.x, top.y - 4);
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
    c.beginPath(); c.arc(p0.x, p0.y, Math.max(2, k.r * p0.k), 0, Math.PI * 2); c.fill(); c.globalAlpha = 1;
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
    if (pointers.size === 2) { cancelAim(); S.grab = null; startPinch(); return; }
    // right / middle mouse button turns the view, whatever tool is picked
    if (e.button === 1 || e.button === 2) { if (S.screen === 'space' || S.screen === 'mission') S.grab = { look: true, sx: p.x, sy: p.y }; return; }
    down(p.x, p.y);
  });
  stage.addEventListener('contextmenu', (e) => e.preventDefault());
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
    else { zoomAt({ x: mx, y: my }, d / pinch.d); if (!S.follow) panBy(pinch.mx, pinch.my, mx, my); }
    pinch.d = d; pinch.mx = mx; pinch.my = my;
  }
  function zoomAt(p, f) {
    Space3D.updateCamera(S.cam);
    const before = Space3D.pick(p.x, p.y);
    S.cam.zoom = Math.max(S.sol && S.sol.real ? 0.035 : 0.18, Math.min(S.sol && S.sol.real ? 400 : 10, S.cam.zoom * f));
    Space3D.updateCamera(S.cam);
    const after = Space3D.pick(p.x, p.y);
    if (before && after) { S.cam.x += before.x - after.x; S.cam.y += before.y - after.y; }
    if (S.camGoal) S.camGoal.zoom = null;
  }
  // drag the view: the plane point under (x0, y0) moves to under (x1, y1)
  function panBy(x0, y0, x1, y1) {
    Space3D.updateCamera(S.cam);
    const a = Space3D.pick(x0, y0), b = Space3D.pick(x1, y1);
    if (a && b) { S.cam.x += a.x - b.x; S.cam.y += a.y - b.y; }
    S.camGoal = null;
    if (S.follow) stopFollow();      // sliding the view lets go of the planet
  }
  // turn the view around the middle of the screen
  function turnBy(dx, dy) {
    if (S.follow) S.follow.off -= dx; else S.cam.yaw -= dx;
    S.cam.pitch = Math.max(0.15, Math.min(TOP, S.cam.pitch + dy)); S.pitchGoal = null;
  }

  // ---------- FOLLOW camera: rides along with one body, turning with it as it goes round ----------
  // The camera sits on the far side of the body from whatever it orbits (b.host, else the nearest star), so the
  // star (or the moon's planet) stays in the same place behind it; TURN adds an offset (S.follow.off) to that.
  const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  function followHost(b) { return (b.host != null && S.bodies.find((x) => x.id === b.host && x !== b)) || (b.group !== 'star' ? nearestStar(b) : null); }
  function followYaw(b) { const h = followHost(b); return h ? Math.atan2(b.x - h.x, b.y - h.y) : S.cam.yaw; }
  function startFollow(b) {
    const f = { id: b.id, off: 0, ease: 0, ox: S.cam.x - b.x, oy: S.cam.y - b.y, oz: S.cam.zoom };
    f.yo = wrapA(S.cam.yaw - followYaw(b));
    f.zoom = Math.max(S.cam.zoom, b.group === 'star' ? 1 : b.group === 'planet' ? 2.2 : 3.2);
    // tip down low, so the planet is up front and its star hangs behind it (put back on stop)
    f.pitch0 = S.cam.pitch; if (S.cam.pitch > 0.55) S.pitchGoal = 0.42;
    S.follow = f; S.followPick = false; S.camGoal = null;
    AU.sfx('zoom'); renderScreen();
  }
  function stopFollow() {
    if (!S.follow && !S.followPick) return;
    if (S.follow && S.follow.pitch0 > 0.55 && S.cam.pitch < 0.6) S.pitchGoal = S.follow.pitch0;
    S.follow = null; S.followPick = false; renderScreen(); }
  function followTick(dt) {
    const f = S.follow; if (!f) return;
    const b = S.bodies.find((x) => x.id === f.id);
    if (!b) { stopFollow(); return; }
    const e0 = f.ease; f.ease = Math.min(1, f.ease + dt / 0.8);
    const k = 1 - Math.pow(1 - f.ease, 3);               // ease out
    S.cam.x = b.x + f.ox * (1 - k); S.cam.y = b.y + f.oy * (1 - k);
    S.cam.yaw = followYaw(b) + f.off + f.yo * (1 - k);
    if (e0 < 1) S.cam.zoom = f.oz + (f.zoom - f.oz) * k;
  }

  // ---------- CINEMA camera: a little film director picks pretty shots and cuts between them ----------
  // Each shot moves slowly (a push in, a drift round, riding along with a planet); between shots the picture dips
  // to black. Labels hide, black bars slide in, a caption names the shot. Any tap (or Esc / C) ends it.
  const fadeEl = document.createElement('div'); fadeEl.id = 'cinefade'; stage.appendChild(fadeEl);
  function sysCenter() {
    const st = stars(); if (!st.length) return { x: 0, y: 0 };
    let m = 0, x = 0, y = 0; for (const b of st) { m += b.m; x += b.x * b.m; y += b.y * b.m; } return { x: x / m, y: y / m };
  }
  function sysFitZoom(c) {
    let far = 60; for (const b of S.bodies) if (b.group === 'planet') far = Math.max(far, Math.min(900, Math.hypot(b.x - c.x, b.y - c.y)));
    return Math.max(0.2, Math.min(2, 120 / far));
  }
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  function makeShot(last) {
    const planets = S.bodies.filter((b) => b.group === 'planet'), moons = S.bodies.filter((b) => b.group === 'moon');
    const smalls = S.bodies.filter((b) => b.group === 'small' && Math.hypot(b.x, b.y) < 900), st = stars();
    const types = ['wide', 'top'];
    if (planets.length) types.push('ride', 'ride', 'flyby', 'flyby');
    if (moons.length) types.push('moon');
    if (st.length) types.push('star');
    if (smalls.length) types.push('chase', 'chase');
    let type = pick(types); if (type === last && types.length > 2) type = pick(types.filter((t) => t !== last));
    const sh = { type, t: 0, dur: rnd(7, 10.5), a0: rnd(0, Math.PI * 2), dir: Math.random() < 0.5 ? -1 : 1 };
    const nm = (b) => b.title || b.name;
    if (type === 'ride') { sh.b = pick(planets); sh.pitch = rnd(0.22, 0.4); sh.zoom = rnd(2, 3); sh.off = rnd(-0.5, 0.5); sh.cap = nm(sh.b) + ' GOES ROUND'; }
    if (type === 'flyby') { sh.b = pick(planets); sh.pitch = rnd(0.3, 0.95); sh.zoom = rnd(3.5, 5); sh.cap = 'CLOSE TO ' + nm(sh.b); }
    if (type === 'moon') { sh.b = pick(moons); sh.pitch = rnd(0.25, 0.5); sh.zoom = rnd(3.5, 5.5); sh.off = rnd(-0.6, 0.6); sh.cap = nm(sh.b) + ', A MOON'; }
    if (type === 'star') { sh.b = pick(st); sh.pitch = rnd(0.16, 0.32); sh.zoom = rnd(1.4, 2.2); sh.cap = (sh.b.title ? sh.b.title + ', ' : '') + 'THE ' + sh.b.name; }
    if (type === 'chase') { sh.b = pick(smalls); sh.pitch = rnd(0.25, 0.45); sh.zoom = rnd(2.2, 3.4); sh.off = rnd(-0.4, 0.4); sh.cap = 'A ' + sh.b.name + ' ZOOMS BY'; }
    if (type === 'wide') { sh.pitch = rnd(0.45, 0.85); sh.cap = sysName() || 'THE WHOLE SYSTEM'; }
    if (type === 'top') { sh.pitch = 1.5; sh.cap = (sysName() || 'THE SYSTEM') + ' FROM ABOVE'; }
    return sh;
  }
  function startCine() {
    if (S.follow || S.followPick) { S.follow = null; S.followPick = false; }
    S.edit = null; S.aim = null; S.paused = false;
    S.cine = { shot: makeShot(null), fade: 0, speed0: S.speed };
    S.speed = 0.5;                       // movies always run in slow motion (speed goes back on stop)
    fadeEl.classList.add('on'); setTimeout(() => fadeEl.classList.remove('on'), 60);
    AU.sfx('zoom'); renderScreen();
  }
  function stopCine() {
    if (!S.cine) return;
    S.speed = S.cine.speed0; S.cine = null; fadeEl.classList.remove('on');
    S.cam.pitch = Math.max(0.5, Math.min(TOP, S.cam.pitch)); S.pitchGoal = TILT;
    renderScreen();
  }
  function cineTick(dt) {
    const c = S.cine; if (!c) return;
    let sh = c.shot;
    if (sh.b && !S.bodies.includes(sh.b)) sh.t = Math.max(sh.t, sh.dur - 0.45);   // its star (or a crash) took it: cut soon
    sh.t += dt;
    if (sh.t > sh.dur - 0.45 && !c.fading) { c.fading = true; fadeEl.classList.add('on'); }
    if (sh.t > sh.dur) { sh = c.shot = makeShot(sh.type); c.fading = false; fadeEl.classList.remove('on'); renderScreen(); }
    const t = sh.t, cam = S.cam, b = sh.b && S.bodies.includes(sh.b) ? sh.b : null;
    S.pitchGoal = null; S.camGoal = null;
    if (sh.type === 'wide' || sh.type === 'top' || !b) {
      const cc = sysCenter(), z = sysFitZoom(cc);
      cam.x = cc.x; cam.y = cc.y; cam.pitch = sh.pitch || 0.6;
      cam.yaw = sh.a0 + t * 0.05 * sh.dir;
      cam.zoom = sh.type === 'top' ? z * (1.35 - t * 0.025) : z * (0.95 + t * 0.012);
      return;
    }
    cam.x = b.x; cam.y = b.y; cam.pitch = sh.pitch;
    if (sh.type === 'flyby') { cam.yaw = sh.a0 + t * 0.13 * sh.dir; cam.zoom = Math.min(9, sh.zoom * (1 + t * 0.05)); }
    else if (sh.type === 'star') { cam.yaw = sh.a0 + t * 0.04 * sh.dir; cam.zoom = sh.zoom * (1 - t * 0.015); }
    else { cam.yaw = followYaw(b) + sh.off + t * 0.025 * sh.dir; cam.zoom = sh.zoom * (1 + t * 0.012); }   // ride, moon, chase
  }
  function cineHTML() {
    const sh = S.cine.shot;
    return '<div class="scr cine"><div class="lb top"></div><div class="lb bot"></div>' +
      '<div class="cap" key="' + sh.a0 + '">' + esc(sh.cap || '') + '</div>' +
      '<button class="btn small cinex" data-act="cine">🎬 TAP TO STOP</button></div>';
  }

  function bodyAt(sx, sy, slack) {
    let best = null, bd = Infinity;
    for (const b of S.bodies) {
      const q = toScreen(b.x, b.y); if (q.behind) continue; const r = Math.max(b.r * q.k, 2) + (slack == null ? 7 : slack);
      const d = Math.hypot(q.x - sx, q.y - sy);
      if (d < r && d < bd) { bd = d; best = b; }
    }
    return best;
  }
  function spaceActive() { return (S.screen === 'space' || S.screen === 'mission') && !document.getElementById('howto').hidden === false ? true : (S.screen === 'space' || S.screen === 'mission'); }

  let downAt = null, jellyDrag = null;
  function down(sx, sy) {
    if (S.cine) { stopCine(); return; }     // any tap ends the movie
    if (S.screen === 'jelly') { jellyDown(sx, sy); return; }
    if (S.screen !== 'space' && S.screen !== 'mission') return;
    const hit = bodyAt(sx, sy);
    downAt = { sx, sy, hit, t: S.time };
    if (S.followPick) return;
    const tool = S.tool;
    if (tool === 'look') { S.grab = { look: true, sx, sy }; return; }
    if (tool === 'grab') {
      if (hit) { S.grab = { b: hit, last: toWorld(sx, sy), vx: 0, vy: 0, t: performance.now() }; }
      else S.grab = { pan: true, sx, sy };
      return;
    }
    if (tool === 'zap' || tool === 'paint') return;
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
      if (S.grab.look) { turnBy((sx - S.grab.sx) * 0.012, (sy - S.grab.sy) * 0.01); S.grab.sx = sx; S.grab.sy = sy; return; }
      if (S.grab.pan) { panBy(S.grab.sx, S.grab.sy, sx, sy); S.grab.sx = sx; S.grab.sy = sy; return; }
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
    if (S.followPick && downAt && !S.grab) {
      const b = Math.hypot(sx - downAt.sx, sy - downAt.sy) < 8 ? bodyAt(sx, sy, 10) : null;
      S.aim = null; downAt = null;
      if (b) startFollow(b); else stopFollow();
      return;
    }
    if (S.grab) {
      if (!S.grab.pan && !S.grab.look) { const b = S.grab.b; b.vx = S.grab.vx * 0.6; b.vy = S.grab.vy * 0.6; AU.sfx('fling'); }
      S.grab = null; return;
    }
    const tapped = downAt && Math.hypot(sx - downAt.sx, sy - downAt.sy) < 6;
    if (S.tool === 'paint' && downAt) {
      const b = tapped ? bodyAt(sx, sy, 10) : null;
      if (b && (b.group === 'planet' || b.group === 'moon' || b.group === 'star')) openEdit(b);
      else if (tapped && S.edit) closeEdit();
      downAt = null; return;
    }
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
      if (placeSize(a.kind) !== 2) setSize(b, placeSize(a.kind));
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
    JW.open(b, ang + (b.spinA || 0));   // (in the turning planet's own frame)
    stage.classList.add('jelly-mode');
    AU.sfx('zoom'); flash();
    S.jellyTool = 'spin';
    S.jellyChecks = S.jellyChecks || {};
    renderScreen();
    if (!fromMission) { learn('jelly'); if (b.kind === 'giant') learn('gas'); }
  }
  function closeJellyView() { if (!stage.classList.contains('jelly-mode')) return; JW.close(); stage.classList.remove('jelly-mode'); octx.clearRect(0, 0, W, H); }
  function leaveJelly() {
    closeJellyView();
    S.edit = null;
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
    else if (t === 'meteor') { JW.dropMeteor(d); AU.sfx('fling'); if (S.paused) { S.paused = false; renderScreen(); } }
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
    paint: '<svg viewBox="0 0 32 32"><circle cx="13" cy="17" r="10" fill="#ff8ad0"/><circle cx="9" cy="14" r="2.4" fill="#ffd34d"/><circle cx="14" cy="11" r="2.4" fill="#67e8f9"/><circle cx="10" cy="20" r="2.4" fill="#4ade80"/><path d="M19 22 L29 6" stroke="#fff" stroke-width="3" stroke-linecap="round"/><path d="M19 22 l-2 4 l4 -2z" fill="#ffd34d"/></svg>',
    star: '<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="13" fill="rgba(255,190,60,.25)"/><circle cx="16" cy="16" r="8" fill="#ffd34d"/></svg>',
    planet: '<svg viewBox="0 0 32 32"><ellipse cx="16" cy="16" rx="14" ry="4.5" fill="none" stroke="#f0c48a" stroke-width="2" transform="rotate(-20 16 16)"/><circle cx="16" cy="16" r="8" fill="#5fd38a"/></svg>',
    moon: '<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="9" fill="#d8d4e8"/><circle cx="13" cy="13" r="2" fill="#a9a4bf"/><circle cx="19" cy="19" r="1.5" fill="#a9a4bf"/></svg>',
    rock: '<svg viewBox="0 0 32 32"><path d="M8 18 L11 9 L20 7 L26 13 L24 23 L14 26Z" fill="#a08c78" stroke="#5e4f42" stroke-width="1.5"/></svg>',
    comet: '<svg viewBox="0 0 32 32"><path d="M22 10 L4 26" stroke="#7fd3ff" stroke-width="5" stroke-linecap="round" opacity=".55"/><circle cx="23" cy="9" r="5" fill="#fff"/></svg>',
    grab: '<svg viewBox="0 0 32 32"><path d="M10 17 V9 a2 2 0 0 1 4 0 V15 V7 a2 2 0 0 1 4 0 V15 V9 a2 2 0 0 1 4 0 V19 q0 8 -7 8 q-5 0 -8 -5 l-3 -5 a2 2 0 0 1 3 -2Z" fill="#ffe0bd" stroke="#8a5a3c" stroke-width="1.4"/></svg>',
    look: '<svg viewBox="0 0 32 32"><ellipse cx="16" cy="18" rx="13" ry="5" fill="none" stroke="#67e8f9" stroke-width="2"/><circle cx="16" cy="18" r="5" fill="#ffd34d"/><path d="M6 8 a12 12 0 0 1 20 0" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/><path d="M26 3 v5 h-5" fill="none" stroke="#fff" stroke-width="2.2"/></svg>',
    zap: '<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="11" fill="none" stroke="#c4b5fd" stroke-width="2.5"/><path d="M11 11 L21 21 M21 11 L11 21" stroke="#c4b5fd" stroke-width="3" stroke-linecap="round"/></svg>',
    spin: '<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="9" fill="#5fd38a"/><path d="M4 14 a12 12 0 0 1 22 -5 M28 18 a12 12 0 0 1 -22 5" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/><path d="M26 4 v6 h-6 M6 28 v-6 h6" fill="none" stroke="#fff" stroke-width="2.4"/></svg>',
    dig: '<svg viewBox="0 0 32 32"><path d="M4 22 Q16 32 28 22" fill="#5a3a2a"/><path d="M4 22 Q16 12 28 22" fill="none" stroke="#7bdc8a" stroke-width="3"/><path d="M20 4 L14 16" stroke="#ddd" stroke-width="3" stroke-linecap="round"/></svg>',
    hill: '<svg viewBox="0 0 32 32"><path d="M2 26 Q16 0 30 26Z" fill="#73d36a"/><path d="M16 22 V12 M12 15 L16 11 L20 15" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round"/></svg>',
    poke: '<svg viewBox="0 0 32 32"><circle cx="16" cy="18" r="9" fill="#ff9ad5"/><path d="M5 9 q3 -4 6 0 M21 9 q3 -4 6 0 M3 18 h-2 M31 18 h-2" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round"/></svg>',
    jelling: '<svg viewBox="0 0 32 32"><path d="M6 24 Q6 8 16 8 Q26 8 26 24Z" fill="#7af0c8"/><circle cx="12.5" cy="17" r="2.6" fill="#fff"/><circle cx="19.5" cy="17" r="2.6" fill="#fff"/><circle cx="13" cy="17.5" r="1.3" fill="#1a1030"/><circle cx="20" cy="17.5" r="1.3" fill="#1a1030"/></svg>',
  };
  const TOOLS = [
    { id: 'star', label: 'STAR', key: '1' }, { id: 'planet', label: 'PLANET', key: '2' }, { id: 'moon', label: 'MOON', key: '3' },
    { id: 'rock', label: 'ASTEROID', key: '4' }, { id: 'comet', label: 'COMET', key: '5' }, { id: 'grab', label: 'GRAB', key: '6' }, { id: 'zap', label: 'ZAP', key: '7' }, { id: 'look', label: 'TURN', key: '8' },
    { id: 'paint', label: 'CHANGE', key: '9' },
  ];
  const SUBKINDS = { star: ['sun', 'red', 'blue', 'hole'], planet: ['rocky', 'ocean', 'lava', 'ice', 'giant'] };

  // ---------- screens ----------
  function showScreen(s) {
    if (s === 'title') { S.mission = null; startDemo(); }
    if (s === 'space') { S.demo = false; S.mission = null; if (S.screen === 'title' || S.screen === 'ready' || !S.bodies.length) newSandbox(); }
    if (s === 'school') { S.mission = null; startDemo(); }
    if (s !== 'won') closeJellyView();
    S.edit = null; if (s !== 'won' && s !== 'mission' && s !== 'space') { S.follow = null; S.followPick = false; if (S.cine) { S.speed = S.cine.speed0; S.cine = null; fadeEl.classList.remove('on'); } }
    S.screen = s;
    renderScreen();
  }
  function newSandbox(preset) {
    S.edit = null; S.follow = null; S.followPick = false; if (S.cine) S.speed = S.cine.speed0; S.cine = null; fadeEl.classList.remove('on');
    S.bodies = []; S.parts = []; S.pops = []; camAt(0.75); S.camGoal = null; S.paused = false; S.demo = false; S.sol = null;
    if (preset) PRESETS[preset].make(); else addBody('sun', 0, 0);
    if (!save.learned.includes('pull') && !preset) S.tool = 'planet';
  }
  function startDemo() {
    S.demo = true; S.bodies = []; S.parts = []; S.pops = []; S.paused = false; S.speed = 1; S.aim = null; S.sol = null;
    PRESETS.mini.make();
    camAt(0.62); S.cam.pitch = TILT; S.camGoal = null;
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
    S.mission = { def, i, won: false, guess: null }; S.edit = null; S.follow = null; S.followPick = false; if (S.cine) S.speed = S.cine.speed0; S.cine = null; fadeEl.classList.remove('on');
    S.demo = false; S.bodies = []; S.parts = []; S.pops = []; camAt(0.75); S.camGoal = null; S.paused = false; S.speed = 1; S.aim = null;
    S.jellyChecks = {};
    def.setup();
    S.tool = def.tools[0] || 'grab';
    S.screen = 'mission';
    if (def.predict) S.paused = true;
    renderScreen();
    if (save.read) say(def.goal);
    if (def.jelly) { const b = S.bodies.find((x) => x.group === 'planet'); enterJelly(b, true); }
  }

  // ---------- the CHANGE panel: name, size, paint, craters for one planet or moon ----------
  const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
  function openEdit(b) { S.edit = { b, kb: false }; AU.sfx('tool'); renderScreen(); }
  function closeEdit() { if (!S.edit) return; S.edit = null; renderScreen(); }
  function paintOf(b) { return b.paint || (b.paint = {}); }
  function swatch(cols) { return 'background:linear-gradient(135deg,' + cols.join(',') + ')'; }
  function editHTML() {
    const e = S.edit, b = e.b;
    if (e.kb) {
      return '<div class="edit kb glass"><div class="eh"><b class="nm">' + esc(e.text || '') + '<i class="caret"></i></b></div>' +
        '<div class="keys">' + LETTERS.map((L) => '<button class="key" data-act="key" data-v="' + L + '">' + L + '</button>').join('') +
        '<button class="key wide" data-act="key" data-v=" ">SPACE</button><button class="key wide" data-act="kback">⌫</button><button class="key wide" data-act="kdice">🎲</button>' +
        '<button class="key wide go" data-act="kdone">✓ DONE</button></div></div>';
    }
    if (b.group === 'star') {
      return '<div class="edit glass"><div class="eh"><b class="nm">★ ' + esc(b.title || b.name) + '</b><button class="btn small" data-act="ename">✏️ NAME IT</button><span class="sp"></span><button class="btn small" data-act="eclose">✕</button></div>' +
        '<div class="er"><span>' + esc(b.name) + ' &middot; its name names the whole solar system:</span></div>' +
        '<div class="er"><b class="sysn">' + esc(sysName()) + '</b></div>' +
        '<div class="er"><span class="el">SIZE</span><button class="btn small" data-act="esize" data-v="-1"' + (sizeOf(b) === 0 ? ' disabled' : '') + '>− SHRINK</button>' +
        '<span class="szn">' + SIZES[sizeOf(b)].n + '</span><button class="btn small" data-act="esize" data-v="1"' + (sizeOf(b) === SIZES.length - 1 ? ' disabled' : '') + '>+ GROW</button></div>' +
        (S.screen === 'jelly' ? '' : '<div class="er"><button class="btn small" data-act="efollow">🎥 FOLLOW</button></div>') + '</div>';
    }
    const p = b.paint || {}, L = JW.LOOKS[b.kind] || JW.LOOKS.rocky, look = JW.lookFor(b), si = sizeOf(b);
    const style = p.style || (L.bands ? 'stripes' : L.glow ? 'glow' : 'plain');
    const ring = p.ring != null ? p.ring : b.kind === 'giant';
    let h = '<div class="edit glass">';
    h += '<div class="eh"><b class="nm">' + esc(b.title || b.name) + '</b><button class="btn small" data-act="ename">✏️ NAME IT</button><span class="sp"></span><button class="btn small" data-act="eclose">✕</button></div>';
    h += '<div class="er"><span class="el">SIZE</span><button class="btn small" data-act="esize" data-v="-1"' + (si === 0 ? ' disabled' : '') + '>− SHRINK</button>' +
      '<span class="szn">' + SIZES[si].n + '</span><button class="btn small" data-act="esize" data-v="1"' + (si === SIZES.length - 1 ? ' disabled' : '') + '>+ GROW</button></div>';
    h += '<div class="er"><span class="el">LAND</span><button class="sw' + (p.land == null ? ' on' : '') + '" data-act="eland" data-v="-1" style="' + swatch([L.c0, L.c1, L.c2]) + '">↺</button>' +
      JW.LAND.map((c, i) => '<button class="sw' + (p.land === i ? ' on' : '') + '" data-act="eland" data-v="' + i + '" style="' + swatch(c) + '"></button>').join('') + '</div>';
    if (b.kind !== 'giant') {
      h += '<div class="er"><span class="el">SEA</span><button class="sw none' + (p.sea === 'none' || (p.sea == null && look.wl <= -1) ? ' on' : '') + '" data-act="esea" data-v="none">NO SEA</button>' +
        JW.SEA.map((c, i) => '<button class="sw' + (p.sea === i || (p.sea == null && look.wl > -1 && look.w === c) ? ' on' : '') + '" data-act="esea" data-v="' + i + '" style="background:' + c + '"></button>').join('') + '</div>';
    }
    h += '<div class="er"><span class="el">LOOK</span>' + [['plain', 'PLAIN'], ['stripes', 'STRIPES'], ['spots', 'SPOTS'], ['glow', 'GLOWY']].map((x) => '<button class="btn small' + (style === x[0] ? ' on' : '') + '" data-act="estyle" data-v="' + x[0] + '">' + x[1] + '</button>').join('') +
      '<button class="btn small' + (ring ? ' on' : '') + '" data-act="ering">💍 RING</button></div>';
    h += '<div class="er"><button class="btn small hot" data-act="ecrater">' + (b.kind === 'giant' ? '☄️ SPLOOSH IT' : '☄️ MAKE A CRATER') + '</button>' + (S.screen === 'jelly' ? '' : '<button class="btn small primary" data-act="evisit">🔍 VISIT</button><button class="btn small" data-act="efollow">🎥 FOLLOW</button>') + '</div>';
    return h + '</div>';
  }
  function editAct(a, v) {
    const e = S.edit; if (!e) return;
    const b = e.b;
    switch (a) {
      case 'eclose': AU.sfx('tap'); closeEdit(); return;
      case 'ename': AU.sfx('tool'); e.kb = true; e.text = ''; break;
      case 'key': if ((e.text || '').length < 10) e.text = (e.text || '') + v; AU.sfx('tap'); break;
      case 'kback': e.text = (e.text || '').slice(0, -1); AU.sfx('tap'); break;
      case 'kdice': { const used = new Set(S.bodies.map((c) => c.title)); const free = (b.group === 'star' ? STAR_NAMES : NAMES).filter((n) => !used.has(n)); e.text = free[Math.floor(Math.random() * free.length)] || 'ZOOBA'; AU.sfx('boing'); break; }
      case 'kdone':
        if (e.text && e.text.trim()) b.title = e.text.trim();
        e.kb = false; AU.sfx('place');
        if (b.group === 'star' && sysName().indexOf(b.title) >= 0) popText(b.x, b.y, 'WELCOME TO ' + sysName() + '!');
        break;
      case 'esize': {
        const was = sizeOf(b); setSize(b, was + (+v)); if (sizeOf(b) === was) return;
        b.flash = 1; AU.sfx(+v > 0 ? 'squish' : 'dig'); burst(b.x, b.y, '#bfe9ff', 10, 30);
        learn(b.group === 'star' ? 'starsize' : 'size'); break;
      }
      case 'eland': paintOf(b).land = +v < 0 ? null : +v; JW.repaint(b); AU.sfx('squish'); break;
      case 'esea': paintOf(b).sea = v === 'none' ? 'none' : +v; JW.repaint(b); AU.sfx('boing'); break;
      case 'estyle': paintOf(b).style = v; JW.repaint(b); AU.sfx('tool'); break;
      case 'ering': { const p = paintOf(b); p.ring = !(p.ring != null ? p.ring : b.kind === 'giant'); JW.repaint(b); AU.sfx('tool'); break; }
      case 'ecrater': makeCrater(b); return;
      case 'evisit': S.edit = null; enterJelly(b); return;
      case 'efollow': S.edit = null; startFollow(b); return;
    }
    renderScreen();
  }
  // a little asteroid flies in and hits it (it moves along with the planet, so it can't miss)
  function makeCrater(b) {
    if (S.screen === 'jelly') {
      const d = JW.pick(W / 2 + (Math.random() - 0.5) * 60, H / 2 + (Math.random() - 0.5) * 40) || JW.pick(W / 2, H / 2);
      if (d) { JW.dropMeteor(d); AU.sfx('fling'); if (S.paused) { S.paused = false; renderScreen(); } }
      return;
    }
    const a = Math.random() * Math.PI * 2, d = b.r * 6 + 16, sp = 130;
    S.bodies.push(P.makeBody('rock', b.x + Math.cos(a) * d, b.y + Math.sin(a) * d, b.vx - Math.cos(a) * sp, b.vy - Math.sin(a) * sp));
    S.paused = false; AU.sfx('fling'); renderScreen();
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
        '<button class="btn hot" data-act="school">⭐ STAR SCHOOL</button><button class="btn sun" data-act="sol">☀️ OUR SOLAR SYSTEM</button><button class="btn" data-act="ready">READY-MADE</button>' +
        '<button class="btn" data-act="howto">? HOW TO PLAY</button></div>' +
        '</div><div class="credit">MADE BY THE MICKLEKIDS</div></div>';
    } else if (s === 'space' || s === 'mission') {
      const m = S.mission;
      h = '<div class="scr">';
      if (m) h += '<div class="goal glass"><b>' + (m.def.predict ? 'GUESS' : 'GOAL') + '</b><span>' + esc(m.def.goal) + '</span></div>';
      h += '<div class="hud-top">';
      if (!m) { const sn = sysName(); if (sn) h += '<span class="sysname">☀ ' + esc(sn) + (S.sol ? '<small class="soldate">' + esc(solDateText()) + '</small>' : '') + '</span>'; }
      if (!m && S.sol) h += '<button class="btn small hot" data-act="solscale">' + (S.sol.real ? '🎈 FUN SCALE' : '🔭 REAL SCALE') + '</button>' +
        (S.sol.real ? '<button class="btn small" data-act="solfit">🔍 SEE IT ALL</button>' : '') + '<button class="btn small" data-act="soltoday">📅 TODAY</button>';
      if (m) h += '<button class="btn small" data-act="reset">↺ RESET</button><button class="btn small" data-act="school">✕ MISSIONS</button>';
      else h += '<button class="btn small' + (save.helper ? ' on' : '') + '" data-act="helper">ORBIT HELP: ' + (save.helper ? 'ON' : 'OFF') + '</button>' +
        '<button class="btn small' + (save.trails ? ' on' : '') + '" data-act="trails">TRAILS</button>' +
        '<button class="btn small' + (save.wells ? ' on' : '') + '" data-act="wells">GRAVITY WELLS</button>' +
        '<button class="btn small" data-act="ready">READY-MADE</button><button class="btn small" data-act="clear">CLEAR</button><button class="btn small" data-act="home">⌂</button>';
      h += '</div>';
      if (!(m && m.def.predict)) {
        const tools = TOOLS.filter((t) => !m || m.def.tools.includes(t.id) || t.id === 'grab');
        h += '<div class="tools glass' + (tools.length > 5 ? ' two' : '') + '">' + tools.map((t) => '<button class="tool' + (S.tool === t.id ? ' on' : '') + '" data-act="tool" data-v="' + t.id + '">' + ICONS[t.id] + '<span>' + t.label + '</span></button>').join('') + '</div>';
        const sub = SUBKINDS[S.tool], sized = !m && (S.tool === 'planet' || S.tool === 'moon' || S.tool === 'star');
        let kh = '';
        if (sub && (!m || m.def.tools.includes(S.tool))) kh += sub.map((k) => { const K = P.KINDS[k]; return '<button class="kind' + (S.kinds[S.tool] === k ? ' on' : '') + '" data-act="kind" data-v="' + k + '"><i style="background:' + (k === 'hole' ? 'radial-gradient(#000 45%, #b06bff)' : K.col) + (K.group === 'star' ? ';width:' + (0.55 + K.r / 36 * 0.95).toFixed(2) + 'em;height:' + (0.55 + K.r / 36 * 0.95).toFixed(2) + 'em' : '') + '"></i>' + K.name + '</button>'; }).join('');
        let sh = '';
        if (sized) sh = '<span class="klbl">SIZE: ' + SIZES[S.size[S.tool]].n + '</span>' + SIZES.map((z, i) => '<button class="kind dot' + (S.size[S.tool] === i ? ' on' : '') + '" data-act="psize" data-v="' + i + '" title="' + z.n + '"><i style="width:' + (0.45 + i * 0.22) + 'em;height:' + (0.45 + i * 0.22) + 'em;background:#fff"></i></button>').join('');
        if (kh) h += '<div class="kinds glass">' + kh + '</div>';
        if (sh) h += '<div class="kinds sizes glass' + (kh ? '' : ' low') + '">' + sh + '</div>';
        if (S.edit) h += editHTML();
      } else if (!m.guess) {
        h += '<div class="center"><div class="panel glass"><h2>WHERE IS IT FASTEST?</h2><p>This planet goes round on a long oval. Make a guess, then watch its speed!</p>' +
          '<div class="row"><button class="btn primary" data-act="guess" data-v="near">NEAR THE STAR</button><button class="btn hot" data-act="guess" data-v="far">FAR FROM THE STAR</button></div></div></div>';
      }
      h += '<div class="side"><button class="btn" data-act="pause">' + (S.paused ? '▶' : '❚❚') + '</button><button class="btn" data-act="speed">' + S.speed + 'x</button>' +
        '<button class="btn" data-act="view" style="font-size:.75em">' + (S.cam.pitch > 1.3 && S.pitchGoal == null || S.pitchGoal === TOP ? '3D' : 'TOP') + '</button>' +
        '<button class="btn' + (S.follow || S.followPick ? ' on' : '') + '" data-act="follow" title="FOLLOW">🎥</button>' +
        '<button class="btn" data-act="cine" title="CINEMA">🎬</button>' +
        '<button class="btn" data-act="zin">+</button><button class="btn" data-act="zout">&minus;</button></div>';
      if (S.followPick) h += '<div class="follow glass"><span>🎥 TAP SOMETHING TO FOLLOW IT</span><button class="btn small" data-act="follow">✕</button></div>';
      else if (S.follow) { const fb = S.bodies.find((x) => x.id === S.follow.id); h += '<div class="follow glass"><span>🎥 FOLLOWING ' + esc(fb ? fb.title || fb.name : '') + '</span><button class="btn small" data-act="follow">✕ STOP</button></div>'; }
      h += '</div>';
    } else if (s === 'jelly') {
      const b = JW.state.body;
      const m = S.mission;
      h = '<div class="scr">';
      if (m && m.def.jelly) h += '<div class="goal glass"><b>GOAL</b><span>' + esc(m.def.goal) + '</span><div class="checks"></div></div>';
      h += '<div class="hud-top"><span class="lbl">' + esc(b ? (b.title ? b.title + ' · ' : '') + b.name + (b.title ? ' · ' + ageText(b) : '') : '') + '</span><span class="sp"></span>' + (S.mission ? '' : '<button class="btn small" data-act="echange">🎨 CHANGE</button>') + '<button class="btn small primary" data-act="backspace">🚀 BACK TO SPACE</button></div>';
      const gas = b && b.world && b.world.look.gas, GASL = { dig: 'STIR', squish: 'SWIRL' };
      h += '<div class="tools glass' + (JTOOLS.length > 5 ? ' two' : '') + '">' + JTOOLS.map((t) => '<button class="tool' + (S.jellyTool === t.id ? ' on' : '') + '" data-act="jtool" data-v="' + t.id + '">' + ICONS[t.icon] + '<span>' + (gas && GASL[t.id] || t.label) + '</span></button>').join('') + '</div>';
      if (S.edit) h += editHTML();
      h += '<div class="side"><button class="btn" data-act="pause">' + (S.paused ? '▶' : '❚❚') + '</button><button class="btn" data-act="speed">' + S.speed + 'x</button>' +
        '<button class="btn" data-act="jzin">+</button><button class="btn" data-act="jzout">&minus;</button></div>';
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
      h = '<div class="scr"><div class="veil"></div><div class="center"><div class="panel glass" style="width:90%"><h2>READY-MADE SYSTEMS</h2><div class="grid">' +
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
    if (S.cine && (s === 'space' || s === 'mission')) h = cineHTML();
    ui.innerHTML = h;
    ui.classList.toggle('editing', !!S.edit);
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
    if (a && a[0] === 'e' && a !== 'echange' && S.edit || a === 'key' || a === 'kback' || a === 'kdice' || a === 'kdone') { editAct(a, v); return; }
    switch (a) {
      case 'cine': AU.sfx('tap'); if (S.cine) stopCine(); else startCine(); break;
      case 'follow': AU.sfx('tap'); if (S.follow || S.followPick) stopFollow(); else { S.followPick = true; S.aim = null; renderScreen(); } break;
      case 'echange': if (JW.state.body) openEdit(JW.state.body); break;
      case 'psize': AU.sfx('tool'); S.size[S.tool] = +v; renderScreen(); break;
      case 'play': AU.sfx('tool'); showScreen('space'); break;
      case 'school': AU.sfx('tool'); showScreen('school'); break;
      case 'facts': AU.sfx('tool'); S.screen = 'facts'; renderScreen(); break;
      case 'home': AU.sfx('tool'); showScreen('title'); break;
      case 'ready': AU.sfx('tool'); S.readyFrom = S.screen; S.screen = 'ready'; renderScreen(); break;
      case 'sol': AU.sfx('star'); showScreen('space'); newSandbox('sol'); renderScreen(); break;
      case 'solscale': if (S.sol) { AU.sfx('zoom'); const jd = solDay(), real = !S.sol.real; S.follow = null; S.edit = null; makeSol(real, jd); renderScreen(); } break;
      case 'soltoday': if (S.sol) { AU.sfx('tool'); S.follow = null; S.edit = null; makeSol(S.sol.real, jdNow()); renderScreen(); } break;
      case 'solfit': if (S.sol) { AU.sfx('zoom'); S.follow = null; S.cam.x = 0; S.cam.y = 0; S.camGoal = { zoom: 0.05 }; } break;
      case 'preset': AU.sfx('star'); newSandbox(v); S.screen = 'space'; S.mission = null; renderScreen(); break;
      case 'howto': openHowto(); break;
      case 'mission': AU.sfx('tool'); startMission(+v); break;
      case 'reset': AU.sfx('tool'); startMission(S.mission.i); break;
      case 'tool': AU.sfx('tool'); S.tool = v; if (v !== 'paint') S.edit = null; renderScreen(); break;
      case 'kind': AU.sfx('tool'); S.kinds[S.tool] = v; renderScreen(); break;
      case 'jtool': AU.sfx('tool'); S.jellyTool = v; renderScreen(); break;
      case 'helper': save.helper = !save.helper; store(); AU.sfx('tool'); renderScreen(); break;
      case 'trails': save.trails = !save.trails; store(); AU.sfx('tool'); if (!save.trails) S.bodies.forEach((b) => { b.trail.length = 0; }); renderScreen(); break;
      case 'wells': save.wells = !save.wells; store(); AU.sfx('tool'); if (save.wells) learn('wells'); renderScreen(); break;
      case 'clear': AU.sfx('poof'); newSandbox(); renderScreen(); break;
      case 'pause': S.paused = !S.paused; AU.sfx('tap'); renderScreen(); break;
      case 'speed': S.speed = SPEEDS[(SPEEDS.indexOf(S.speed) + 1) % SPEEDS.length]; AU.sfx('tap'); renderScreen(); break;
      case 'zin': zoomAt({ x: W / 2, y: H / 2 }, 1.3); break;
      case 'zout': zoomAt({ x: W / 2, y: H / 2 }, 1 / 1.3); break;
      case 'view': S.pitchGoal = S.cam.pitch > 1.3 ? TILT : TOP; AU.sfx('tap'); renderScreen(); break;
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
    if (S.edit && S.edit.kb) {   // typing a planet's name
      if (/^[a-zA-Z]$/.test(k)) editAct('key', k.toUpperCase());
      else if (k === ' ') { if (S.edit.text && S.edit.text.length < 10 && !/ $/.test(S.edit.text)) { S.edit.text += ' '; renderScreen(); } }
      else if (k === 'Backspace') editAct('kback');
      else if (k === 'Enter') editAct('kdone');
      else if (k === 'Escape') { S.edit.kb = false; renderScreen(); }
      e.preventDefault(); return;
    }
    if (S.edit && k === 'Escape') { closeEdit(); return; }
    if (k === 'm' || k === 'M') { AU.toggleMusic(); return; }
    if (S.screen === 'space' || S.screen === 'mission') {
      const t = TOOLS.find((x) => x.key === k); if (t && toolAllowed(t.id)) { act('tool', t.id); return; }
      if (k === ' ') { act('pause'); e.preventDefault(); return; }
      if (k === 'q' || k === 'Q') { turnBy(-0.15, 0); return; }
      if (k === 'e' || k === 'E') { turnBy(0.15, 0); return; }
      if (k === 'w' || k === 'W') { turnBy(0, 0.1); return; }
      if (k === 's' || k === 'S') { turnBy(0, -0.1); return; }
      if (k === 't' || k === 'T') { act('view'); return; }
      if (k === 'f' || k === 'F') { act('follow'); return; }
      if (k === 'c' || k === 'C') { act('cine'); return; }
      if (k === '+' || k === '=') { act('zin'); return; }
      if (k === '-' || k === '_') { act('zout'); return; }
      if (S.cine && k !== 'c' && k !== 'C' && k !== 'm' && k !== 'M') { stopCine(); return; }
      if (k === 'Escape') { if (S.aim) cancelAim(); else if (S.follow || S.followPick) stopFollow(); else act(S.mission ? 'school' : 'home'); return; }
    } else if (S.screen === 'jelly') {
      const i = parseInt(k, 10); if (i >= 1 && i <= JTOOLS.length) { act('jtool', JTOOLS[i - 1].id); return; }
      if (k === 'Escape') { act('backspace'); return; }
      if (k === ' ') { act('pause'); e.preventDefault(); return; }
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
    if (rx || ry) turnBy(rx * 2 * dt, ry * 1.5 * dt);
    // pointer pushed against the edge of the screen: slide the view
    const ex = cur.x <= 2 ? -1 : cur.x >= W - 2 ? 1 : 0, ey = cur.y <= 2 ? -1 : cur.y >= H - 2 ? 1 : 0;
    if ((ex || ey) && (lx || ly)) panBy(W / 2, H / 2, W / 2 - ex * 200 * dt, H / 2 - ey * 200 * dt);
    if (Pad360.down(B.RT)) zoomAt({ x: W / 2, y: H / 2 }, Math.pow(2, dt)); if (Pad360.down(B.LT)) zoomAt({ x: W / 2, y: H / 2 }, Math.pow(0.5, dt));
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
  // Sideways: a 16:9 stage, 62em wide. Upright (a screen taller than wide): a 9:16 stage (html.tall), 36em wide,
  // and the 2D frame turns to 270 x 480 so space, the jelly world and every tap line up with what you see.
  let tallNow = null;
  function fitShape() {
    const tall = window.innerHeight > window.innerWidth * 1.05;
    document.documentElement.classList.toggle('tall', tall);
    if (tall === tallNow) return;
    tallNow = tall; W = tall ? 270 : 480; H = tall ? 480 : 270;
    octx.setFrame(W, H); Space3D.setSize(W, H); JW.setFrame(W, H);
    S.cursor.x = Math.min(S.cursor.x, W); S.cursor.y = Math.min(S.cursor.y, H);
  }
  function fitUI() { fitShape(); ui.style.fontSize = Math.max(8, (tallNow ? Math.min(stage.clientWidth, stage.clientHeight * 9 / 16) / 36 : Math.min(stage.clientWidth, stage.clientHeight * 16 / 9) / 62)) + 'px'; }   // (capped: the stage fills the window)
  if (window.ResizeObserver) new ResizeObserver(fitUI).observe(stage);
  window.addEventListener('resize', fitUI);
  fitUI();

  // ---------- main loop ----------
  let last = performance.now(), trailT = 0;
  let relaxT = 0;
  function loop(now) {
    const frameMs = now - last;
    const dt = Math.min(0.05, frameMs / 1000); last = now;
    S.time += dt;
    pollPad(dt);
    AU.tick();
    if (S.toast && S.time > S.toast.until && !(window.speechSynthesis && speechSynthesis.speaking)) nextToast();
    if (S.edit && !S.bodies.includes(S.edit.b)) closeEdit();   // it crashed or was zapped
    const running = S.screen !== 'jelly';
    if (!S.paused && howto.hidden && (running || S.screen === 'jelly')) {
      simulate(dt);
      if (S.screen !== 'title' && S.screen !== 'school' && S.screen !== 'facts' && S.screen !== 'ready') track(dt);
      else if (S.demo) { track(dt); demoTick(dt); }
      for (const b of S.bodies) if (b.group === 'planet' || b.group === 'moon') b.spinA = (b.spinA || 0) + dt * S.speed * 0.45;
      trailT += dt * S.speed;
      if (trailT > 0.05) { trailT = 0; for (const b of S.bodies) { if (b.group === 'star') continue; b.trail.push([b.x, b.y]); if (b.trail.length > 140) b.trail.shift(); } }
      if (S.aim && S.aim.moved && (Math.floor(S.time * 10) !== Math.floor((S.time - dt) * 10))) updateAim();
    }
    for (const p of S.parts) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.97; p.vy *= 0.97; }
    S.parts = S.parts.filter((p) => p.t < p.life);
    for (const p of S.pops) p.t += dt;
    S.pops = S.pops.filter((p) => p.t < 1.6);
    // camera: the title drifts gently; missions can follow a planet
    if (S.demo) { S.cam.zoom += (0.62 + Math.sin(S.time * 0.07) * 0.08 - S.cam.zoom) * dt * 0.5; S.cam.yaw += dt * 0.06; }
    if (S.pitchGoal != null) { S.cam.pitch += (S.pitchGoal - S.cam.pitch) * Math.min(1, dt * 5); if (Math.abs(S.pitchGoal - S.cam.pitch) < 0.002) S.pitchGoal = null; }
    followTick(dt);
    if (S.cine && (S.screen === 'space' || S.screen === 'mission')) cineTick(dt);
    relaxT += dt;
    if (relaxT > 0.5) { const step = relaxT * (S.paused ? 0 : S.speed); relaxT = 0; if (step) for (const b of S.bodies) if (b.world && b.world.h0) JW.relax(b.world, step); }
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
    // OUR SOLAR SYSTEM: the date ticks along as the planets go round
    if (S.sol && Math.floor(S.time * 4) !== Math.floor((S.time - dt) * 4)) { const el = ui.querySelector('.soldate'); if (el) el.textContent = solDateText(); }
    requestAnimationFrame(loop);
  }

  // ---------- go ----------
  showScreen('title');
  requestAnimationFrame(loop);

  window.JellyGalaxyDebug = { S, P, JW, act, startMission, enterJelly, leaveJelly, MISSIONS, PRESETS, learn, save };
})();
