(() => {
  const canvas = document.getElementById('game');

  const W = 480, H = 270;
  // Draw in 480x270 coordinates; HiRes gives the canvas a screen-sized pixel buffer so it stays sharp.
  let ctx = HiRes.setup(canvas, W, H);
  // the menus have a race going on behind them, drawn on its own full-window canvas
  const actx = HiRes.setup(document.getElementById('attract'), W, H, null, { maxScale: 2 });

  // ---------- Isometric view ----------
  // The world is a flat map (x right, y down, z up). The race is drawn from up high at an
  // angle, like an old radio-control racing game: world x runs down-right on screen and
  // world y runs down-left, and height lifts things straight up.
  const S = 0.62;             // screen pixels per world unit
  const C = Math.SQRT1_2;
  const KART_M = 1.35;        // karts are drawn a bit bigger than life so they read well
  const VIEW_Y = H / 2 + 12;  // a little below the middle
  let camX = 0, camY = 0, shake = 0;
  function P(x, y, z = 0) {
    const dx = x - camX, dy = y - camY;
    return { x: W / 2 + (dx - dy) * C * S, y: VIEW_Y + (dx + dy) * C * S * 0.5 - z * S };
  }
  P.k = S;
  const onScreen = (p, m = 50) => p.x > -m && p.x < W + m && p.y > -m - 30 && p.y < H + m;

  const LAPS = 3;
  const SAVE_KEY = 'freddyBearRacing.save';
  const BEST_BONUS = 5;
  const PLACE_BONUS = [8, 5, 3, 2];
  const PLACE_NAMES = ['1ST', '2ND', '3RD', '4TH'];
  const PLACE_COLORS = ['#ffd23f', '#e6eef5', '#ff9d3f', '#4ff0ff'];

  const RAMP_LEN = 2, RAMP_H = 16, POOL_LEN = 3, NITRO_MAX = 3;
  const MAX_SPEED = 265, OFFROAD_SPEED = 120, BOOST_SPEED = 410, POOL_SPEED = 125;
  const ACCEL = 170, BRAKE = 340, TURN_RATE = 2.6, GRAVITY = 1000;
  const RAMP_PITCH = Math.atan2(RAMP_H, RAMP_LEN * 30); // nose-up angle going up a ramp

  // ---------- Progression ----------
  // paint jobs: the free colours first, then patterns you unlock with coins
  const SKINS = [
    { id: 'classic', name: 'CLASSIC', cost: 0 },
    { id: 'cherry', name: 'CHERRY', cost: 0, paint: { body: '#e8323c', stripe: '#ffffff' } },
    { id: 'ocean', name: 'OCEAN', cost: 0, paint: { body: '#1f7ae0', stripe: '#9fe8ff' } },
    { id: 'lime', name: 'LIME', cost: 0, paint: { body: '#7fdc2a', stripe: '#1f5a10' } },
    { id: 'grape', name: 'GRAPE', cost: 0, paint: { body: '#8a4ae0', stripe: '#ffd23f' } },
    { id: 'sunny', name: 'SUNSHINE', cost: 0, paint: { body: '#ffd23f', stripe: '#ff6a2b' } },
    { id: 'midnight', name: 'MIDNIGHT', cost: 0, paint: { body: '#25233a', stripe: '#4ff0ff' } },
    { id: 'bubblegum', name: 'BUBBLEGUM', cost: 10, paint: { body: '#ff8fd0', pattern: 'dots', p1: '#ffffff' } },
    { id: 'flames', name: 'HOT FLAMES', cost: 20, paint: { body: '#1c1c24', pattern: 'flames', p1: '#ff5a1f', p2: '#ffd23f' } },
    { id: 'checks', name: 'CHECKERED', cost: 25, paint: { body: '#ffffff', pattern: 'checks', p1: '#1c1c24' } },
    { id: 'hearts', name: 'HEARTS', cost: 30, paint: { body: '#ffd0e6', pattern: 'hearts', p1: '#ff3f7f' } },
    { id: 'camo', name: 'CAMO', cost: 35, paint: { body: '#6b7a3a', pattern: 'camo', p1: '#3e4a22', p2: '#a39a5c' } },
    { id: 'candy', name: 'CANDY CANE', cost: 40, paint: { body: '#ffffff', pattern: 'stripes', p1: '#e0202a' } },
    { id: 'tiger', name: 'TIGER', cost: 50, paint: { body: '#ff8a1e', pattern: 'stripes', p1: '#1c1c24' } },
    { id: 'zebra', name: 'ZEBRA', cost: 55, paint: { body: '#f4f4f4', pattern: 'zebra', p1: '#1c1c24' } },
    { id: 'stars', name: 'SUPERSTAR', cost: 60, paint: { body: '#1f3fa0', pattern: 'stars', p1: '#ffd23f' } },
    { id: 'ice', name: 'ICE CRYSTAL', cost: 70, paint: { body: '#8fd8ff', pattern: 'ice', p1: 'rgba(255,255,255,.85)' } },
    { id: 'lava', name: 'LAVA', cost: 80, paint: { body: '#2b1a15', pattern: 'lava', p1: '#ff6a2b', p2: '#ffd23f' } },
    { id: 'rainbow', name: 'RAINBOW', cost: 90, paint: { body: '#ffffff', pattern: 'rainbow' } },
    { id: 'galaxy', name: 'GALAXY', cost: 120, paint: { body: '#1a1040', pattern: 'galaxy', p1: '#b06aff', p2: '#ff4fd8' } },
    { id: 'chrome', name: 'CHROME', cost: 130, paint: { body: '#c9d2dc', stripe: '#ffffff', pattern: 'chrome' } },
    { id: 'golden', name: 'SOLID GOLD', cost: 150 },
  ];
  const HATS = [
    { id: 'cap', name: 'RACING CAP', cost: 0 },
    { id: 'none', name: 'NO HAT', cost: 0 },
    { id: 'pirate', name: 'PIRATE HAT', cost: 20 },
    { id: 'beanie', name: 'SNOW BEANIE', cost: 40 },
    { id: 'helmet', name: 'RACING HELMET', cost: 70 },
    { id: 'crown', name: 'GOLD CROWN', cost: 110 },
  ];

  const defaultSave = { coins: 0, bestTimes: {}, isoGhosts: {}, trophies: {}, skin: 'classic', hat: 'cap', driver: 'freddy', steer: 'screen', my: null };
  let save = loadSave();

  function loadSave() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return { ...defaultSave };
      const s = { ...defaultSave, ...JSON.parse(raw) };
      delete s.ghosts; // the old top-down ghosts (no jumps in them) aren't used any more
      if (s.driver === 'bunny') s.driver = 'snowbell'; // the white bunny got her real name
      return s;
    } catch { return { ...defaultSave }; }
  }
  function writeSave() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch {}
  }
  const isUnlocked = (item) => save.coins >= item.cost;

  // ---------- Audio ----------
  let audioCtx = null;
  function ensureAudio() {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
  }
  function beep(freq, duration, type = 'square', vol = 0.12, delay = 0) {
    if (!audioCtx || muted) return;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type; osc.frequency.value = freq; gain.gain.value = vol;
    osc.connect(gain); gain.connect(audioCtx.destination);
    const t0 = audioCtx.currentTime + delay;
    osc.start(t0);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + duration);
    osc.stop(t0 + duration);
  }
  const sfxCoin = () => { beep(1000, 0.07, 'square', 0.1); beep(1400, 0.07, 'square', 0.08, 0.05); };
  const sfxCrash = () => beep(120, 0.3, 'sawtooth', 0.16);
  const sfxBump = () => beep(200, 0.08, 'square', 0.08);
  const sfxLap = () => { beep(600, 0.1, 'triangle', 0.14); beep(900, 0.14, 'triangle', 0.14, 0.09); };
  const sfxCount = () => beep(500, 0.15, 'square', 0.14);
  const sfxGo = () => { beep(800, 0.2, 'square', 0.16); beep(1200, 0.25, 'square', 0.14, 0.12); };
  const sfxWin = () => { [523, 659, 784, 1047].forEach((f, i) => beep(f, 0.22, 'triangle', 0.15, i * 0.13)); };
  const sfxDone = () => { [523, 659, 784].forEach((f, i) => beep(f, 0.2, 'triangle', 0.13, i * 0.12)); };
  const sfxBoost = () => { beep(330, 0.12, 'sawtooth', 0.07); beep(520, 0.14, 'sawtooth', 0.07, 0.06); beep(780, 0.2, 'sawtooth', 0.06, 0.12); };
  const sfxNitro = () => { [400, 600, 800, 1100].forEach((f, i) => beep(f, 0.1, 'square', 0.08, i * 0.04)); };
  const sfxJump = () => { beep(420, 0.1, 'triangle', 0.14); beep(700, 0.16, 'triangle', 0.12, 0.07); };
  const sfxLand = () => beep(90, 0.16, 'square', 0.14);
  const sfxSplash = () => { beep(300, 0.08, 'triangle', 0.08); beep(220, 0.1, 'triangle', 0.07, 0.05); };

  // ---------- Math helpers ----------
  function catmull(p0, p1, p2, p3, t) {
    const t2 = t * t, t3 = t2 * t;
    return {
      x: 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
      y: 0.5 * ((2 * p1.y) + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
    };
  }
  function smoothLoop(pts, per = 14) {
    const out = [], n = pts.length;
    for (let i = 0; i < n; i++) {
      const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
      for (let s = 0; s < per; s++) out.push(catmull(p0, p1, p2, p3, s / per));
    }
    return out;
  }
  function distToSeg(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy || 1;
    let t = ((px - ax) * dx + (py - ay) * dy) / len2;
    t = Math.max(0, Math.min(1, t));
    const cx = ax + t * dx, cy = ay + t * dy;
    return Math.hypot(px - cx, py - cy);
  }
  function makeRng(seed) {
    let s = seed >>> 0;
    return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
  // signed distance in road segments from b to a, in [-n/2, n/2)
  const cyc = (a, b, n) => ((((a - b) % n) + n + n / 2) % n) - n / 2;
  const fmtTime = (s) => {
    if (s == null) return '--:--.--';
    const m = Math.floor(s / 60), sec = s - m * 60;
    return `${m}:${sec.toFixed(2).padStart(5, '0')}`;
  };
  function shade(hex, f) {
    const v = parseInt(hex.slice(1), 16);
    const r = Math.round(((v >> 16) & 255) * f), g = Math.round(((v >> 8) & 255) * f), b = Math.round((v & 255) * f);
    return `rgb(${Math.min(255, r)},${Math.min(255, g)},${Math.min(255, b)})`;
  }

  // ---------- Tracks ----------
  const TRACK_DEFS = [
    {
      id: 'meadow',
      name: 'SUNNY MEADOW',
      sub: 'Hop the hills &amp; squelch through the mud',
      theme: 'meadow',
      hazards: ['haybale', 'scarecrow', 'haybale'],
      width: 160,
      ground: '#7ccf5a', groundAlt: '#72c450',
      road: '#b98f5c', roadEdge: '#6e5232', curb: ['#ffffff', '#e0402a'],
      pool: 'mud', dust: '#c8a878',
      seed: 5,
      points: [ {x:300,y:600},{x:500,y:300},{x:900,y:220},{x:1300,y:220},{x:1700,y:300},{x:1950,y:600},{x:1800,y:950},{x:1450,y:1050},{x:1150,y:850},{x:850,y:1050},{x:500,y:1050},{x:320,y:880} ],
      obstacle: 'hay',
      obstacleCount: 8,
    },
    {
      id: 'treasure',
      name: 'TREASURE COVE',
      sub: 'Pirate gold, sandy jumps &amp; splashy puddles',
      theme: 'treasure',
      hazards: ['crab', 'sandcastle', 'crab'],
      width: 150,
      ground: '#e8c86a', groundAlt: '#dfbd5c',
      road: '#c9a24a', roadEdge: '#8a6b25', curb: ['#e0402a', '#ffffff'],
      pool: 'water', sea: true,
      seed: 11,
      points: [ {x:300,y:760},{x:430,y:400},{x:800,y:250},{x:1180,y:310},{x:1500,y:200},{x:1860,y:360},{x:1960,y:720},{x:1740,y:1060},{x:1380,y:1160},{x:1040,y:1000},{x:740,y:1160},{x:400,y:1090} ],
      obstacle: 'crate',
      obstacleCount: 10,
      dust: '#d8c8a0',
    },
    {
      id: 'snowbeach',
      name: 'SNOW TO SURF',
      sub: 'Jump the snow drifts down to a sunny beach',
      theme: 'snowbeach',
      hazards: ['snowball', 'blizzard', 'snowball', 'crab'],
      width: 155,
      ground: '#f2f7fb', groundAlt: '#e6eef5',
      road: '#b9c6d2', roadEdge: '#8fa0b0', curb: ['#2f6fd8', '#ffffff'],
      pool: 'snow', sea: true,
      seed: 27,
      points: [ {x:350,y:300},{x:720,y:180},{x:1100,y:260},{x:1460,y:190},{x:1830,y:330},{x:1960,y:660},{x:1700,y:920},{x:1300,y:870},{x:1010,y:1060},{x:1260,y:1270},{x:880,y:1370},{x:500,y:1260},{x:290,y:940},{x:250,y:600} ],
      obstacle: 'ice',
      obstacleCount: 12,
      dust: '#ffffff',
    },
    {
      id: 'jungle',
      name: 'JUNGLE JUMPS',
      sub: 'Twisty vines, big jumps &amp; river splashes',
      theme: 'jungle',
      hazards: ['boulder', 'tornado', 'boulder'],
      width: 152,
      ground: '#3f9a48', groundAlt: '#38903f',
      road: '#a07f4e', roadEdge: '#5a4022', curb: ['#ffd23f', '#2f8f45'],
      pool: 'water', dust: '#b89a68',
      seed: 61,
      points: [ {x:300,y:400},{x:650,y:220},{x:1000,y:380},{x:1350,y:220},{x:1750,y:350},{x:1900,y:700},{x:1600,y:850},{x:1250,y:750},{x:950,y:900},{x:1250,y:1100},{x:1700,y:1150},{x:1500,y:1450},{x:900,y:1450},{x:400,y:1250},{x:250,y:850} ],
      obstacle: 'rock',
      obstacleCount: 10,
    },
    {
      id: 'candy',
      name: 'CANDY CANYON',
      sub: 'Chocolate roads, gumdrops &amp; sticky syrup',
      theme: 'candy',
      hazards: ['gumball', 'gumdrop', 'gumball'],
      width: 156,
      ground: '#ffc4e1', groundAlt: '#ffb6d9',
      road: '#7a4a2a', roadEdge: '#4a2a14', curb: ['#ffffff', '#ff3f7f'],
      pool: 'syrup', dust: '#ffe0f0',
      seed: 73,
      points: [ {x:250,y:300},{x:700,y:200},{x:1000,y:450},{x:1300,y:200},{x:1800,y:250},{x:1950,y:650},{x:1650,y:900},{x:1900,y:1200},{x:1400,y:1400},{x:900,y:1250},{x:550,y:1400},{x:220,y:1100},{x:400,y:750} ],
      obstacle: 'gumdrop',
      obstacleCount: 10,
    },
    {
      id: 'spooky',
      name: 'SPOOKY HOLLOW',
      sub: 'Pumpkins, gravestones &amp; green slime',
      theme: 'spooky',
      hazards: ['rollpumpkin', 'scarecrow', 'rollpumpkin'],
      width: 154,
      ground: '#3e3a56', groundAlt: '#38344e',
      road: '#5e5870', roadEdge: '#22202c', curb: ['#ff8a2b', '#222222'],
      pool: 'goo', dust: '#8a8499', outer: ['#1a1726', '#1f1b2e'],
      seed: 89,
      points: [ {x:400,y:250},{x:900,y:300},{x:1200,y:200},{x:1650,y:300},{x:1900,y:600},{x:1700,y:850},{x:1900,y:1150},{x:1500,y:1350},{x:1100,y:1150},{x:750,y:1350},{x:350,y:1200},{x:450,y:850},{x:250,y:550} ],
      obstacle: 'pumpkin',
      obstacleCount: 10,
    },
    {
      id: 'moon',
      name: 'MOON BOUNCE',
      sub: 'Low gravity: the jumps go WAY up!',
      theme: 'moon',
      hazards: ['meteor', 'asteroid', 'meteor'],
      width: 162,
      ground: '#b9b6c8', groundAlt: '#aeaabf',
      road: '#4a4660', roadEdge: '#2a2640', curb: ['#4ff0ff', '#ff4fd8'],
      pool: 'goo', dust: '#d8d6e4', outer: ['#0b0820', '#100c2a'],
      gravity: 0.5,
      seed: 97,
      points: [ {x:300,y:500},{x:700,y:250},{x:1300,y:250},{x:1850,y:400},{x:1950,y:800},{x:1700,y:1150},{x:1150,y:1050},{x:700,y:1250},{x:350,y:1100},{x:220,y:800} ],
      obstacle: 'rock', rockCols: ['#5a566a', '#8a869a'],
      obstacleCount: 9,
    },
    {
      id: 'volcano',
      name: 'VOLCANO PASS',
      sub: 'Jump the lava &amp; dodge the lava bombs!',
      theme: 'volcano',
      hazards: ['boulder', 'meteor', 'boulder'],
      width: 158,
      ground: '#4a2f28', groundAlt: '#42291f',
      road: '#5c5148', roadEdge: '#2e2620', curb: ['#ffd23f', '#222222'],
      pool: 'lava',
      seed: 43,
      points: [ {x:1100,y:250},{x:1520,y:300},{x:1810,y:560},{x:1860,y:910},{x:1550,y:1210},{x:1100,y:1310},{x:640,y:1210},{x:340,y:900},{x:380,y:540},{x:700,y:290} ],
      obstacle: 'rock',
      obstacleCount: 9,
      volcano: { x: 1100, y: 780, r: 190 },
      lavaBombs: true,
    },
    {
      id: 'west',
      name: 'DUSTY GULCH',
      sub: 'Tumbleweeds, cactus &amp; twirly tornadoes',
      theme: 'west',
      width: 158,
      ground: '#e2ad6e', groundAlt: '#d9a263',
      road: '#a8683a', roadEdge: '#6a3a1c', curb: ['#ffffff', '#c0392b'],
      pool: 'mud', dust: '#e8c48c', outer: ['#c9824a', '#c07a42'],
      seed: 131,
      points: [ {x:260,y:700},{x:420,y:360},{x:820,y:230},{x:1240,y:300},{x:1620,y:210},{x:1950,y:420},{x:1920,y:800},{x:1580,y:930},{x:1420,y:1200},{x:1040,y:1330},{x:640,y:1260},{x:340,y:1040} ],
      obstacle: 'crate',
      obstacleCount: 8,
      hazards: ['tumbleweed', 'cactus', 'tornado', 'tumbleweed'],
    },
  ];
  const trackDef = (id) => TRACK_DEFS.find((d) => d.id === id);
  // the builder's name for each world
  const WORLD_NAMES = { meadow: 'MEADOW', treasure: 'PIRATE BEACH', snowbeach: 'SNOW', jungle: 'JUNGLE', candy: 'CANDY', spooky: 'SPOOKY', moon: 'MOON', volcano: 'VOLCANO', west: 'WILD WEST' };

  // Grand Prix: race every track in a cup; points for every finish, a trophy for the top 3
  const CUPS = [
    { id: 'sunny', name: 'SUNNY CUP', tracks: ['meadow', 'treasure', 'snowbeach', 'jungle'] },
    { id: 'wild', name: 'WILD CUP', tracks: ['candy', 'spooky', 'moon', 'volcano'] },
  ];
  const GP_POINTS = [10, 7, 5, 3];
  const GP_TROPHY_COINS = [30, 20, 10, 0];
  const TROPHY_NAMES = ['GOLD', 'SILVER', 'BRONZE'];
  const TROPHY_COLORS = ['#ffd23f', '#e6eef5', '#ff9d3f'];

  // what each kind of puddle looks like (and says when you drive in)
  const POOLS = {
    water: { fill: '#2f9fe0', edge: '#1f6fb8', blob: 'rgba(255,255,255,.55)', say: 'SPLASH!', spray: '#8fe0ff' },
    snow: { fill: '#ffffff', edge: '#b9d0e0', blob: '#eef6fc', say: 'POOF!', spray: '#ffffff' },
    lava: { fill: '#ff5a1f', edge: '#ffd23f', blob: '#ffd23f', say: 'HOT HOT!', spray: '#ffb13f' },
    mud: { fill: '#6e4a2a', edge: '#4a3018', blob: '#8a6040', say: 'SQUELCH!', spray: '#8a6040' },
    syrup: { fill: '#ff5fa8', edge: '#c0306a', blob: '#ffc4dc', say: 'STICKY!', spray: '#ff9fd0' },
    goo: { fill: '#5fdc3a', edge: '#2e8a1a', blob: '#c8ff8a', say: 'SLIMED!', spray: '#a8ff6a' },
  };
  const OBST_PUFF = { crate: '#b07a3a', hay: '#f0c850', gumdrop: '#ff9fd0', pumpkin: '#ff8a1f' };
  const CANDY_COLS = ['#ff3f7f', '#4ff0ff', '#ffd23f', '#7fff6a', '#b06aff'];
  const candyCol = (x, y) => CANDY_COLS[Math.floor(Math.abs(x * 7 + y * 13)) % CANDY_COLS.length];

  // point at float position s along the road (in segments), lat units right of the middle
  function tp(t, s, lat) {
    const n = t.n;
    const i0 = Math.floor(s), f = s - i0;
    const i = ((i0 % n) + n) % n, j = (i + 1) % n;
    const a = t.center[i], b = t.center[j], na = t.N[i], nb = t.N[j];
    const nx = na.x + (nb.x - na.x) * f, ny = na.y + (nb.y - na.y) * f;
    return { x: a.x + (b.x - a.x) * f + nx * lat, y: a.y + (b.y - a.y) * f + ny * lat };
  }

  // nearest spot on the road: segment, how far along it, and signed distance to the right
  // (`near`: on a built track with crossroads, stay on the bit of road the kart was already on)
  function locate(t, x, y, near) {
    if (near != null) {
      const l = locateIn(t, x, y, near - 12, near + 12);
      if (l.dist < t.width / 2 + 8) return l;
    }
    return locateIn(t, x, y, 0, t.n - 1);
  }
  function locateIn(t, x, y, from, to) {
    let best = 1e18, bi = 0, bf = 0, side = 1;
    for (let q = from; q <= to; q++) {
      const i = ((q % t.n) + t.n) % t.n;
      const a = t.center[i], b = t.center[(i + 1) % t.n];
      const dx = b.x - a.x, dy = b.y - a.y;
      const L2 = dx * dx + dy * dy || 1;
      let f = ((x - a.x) * dx + (y - a.y) * dy) / L2;
      f = f < 0 ? 0 : f > 1 ? 1 : f;
      const ex = x - (a.x + dx * f), ey = y - (a.y + dy * f);
      const d2 = ex * ex + ey * ey;
      if (d2 < best) { best = d2; bi = i; bf = f; side = ((x - a.x) * -dy + (y - a.y) * dx) >= 0 ? 1 : -1; }
    }
    const dist = Math.sqrt(best);
    return { idx: bi, f: bf, dist, lat: dist * side };
  }

  // ---------- Hazards: each world's own things in the road (the same ones as Kart 3D) ----------
  // post: stands still, a pair a little apart, one each side (steer round them)
  // roller: rolls (or scuttles) from one side of the road to the other and back
  // twister: wanders from side to side; drive in and it whirls you up and drops you further on
  // dropper: a glowing ring on the road shows where a meteor is about to land
  // Hitting one is a gentle spin-out. `w` is how quickly a roller goes back and forth.
  const HAZARDS = {
    haybale:    { type: 'roller', r: 17, w: 0.62, name: 'HAY BALE' },
    scarecrow:  { type: 'post', r: 11, tall: 46, name: 'SCARECROW' },
    crab:       { type: 'roller', r: 14, w: 0.55, name: 'CRAB' },
    sandcastle: { type: 'post', r: 18, tall: 40, name: 'SANDCASTLE' },
    snowball:   { type: 'roller', r: 20, w: 0.66, name: 'SNOWBALL' },
    blizzard:   { type: 'twister', r: 22, cols: ['#d4ebff', '#6fa8e0'], name: 'BLIZZARD' },
    gumball:    { type: 'roller', r: 16, w: 0.72, name: 'GUMBALL' },
    gumdrop:    { type: 'post', r: 17, tall: 26, name: 'GUMDROP' },
    meteor:     { type: 'dropper', r: 38, name: 'METEOR' },
    asteroid:   { type: 'roller', r: 18, w: 0.48, float: 8, name: 'ASTEROID' },
    tumbleweed: { type: 'roller', r: 16, w: 0.76, name: 'TUMBLEWEED' },
    cactus:     { type: 'post', r: 12, tall: 48, name: 'CACTUS' },
    tornado:    { type: 'twister', r: 22, cols: ['#d8b890', '#a88a6c'], name: 'TORNADO' },
    // two of our own, for the worlds Kart 3D doesn't have
    boulder:    { type: 'roller', r: 19, w: 0.6, name: 'BOULDER' },
    rollpumpkin: { type: 'roller', r: 17, w: 0.64, name: 'PUMPKIN' },
  };
  // each world's hazards, in the order of the builder's cards. A built track keeps a slot
  // (hazA = the world's first one...), so changing its world swaps in that world's own
  const THEME_HAZ = {
    meadow: ['haybale', 'scarecrow'], treasure: ['crab', 'sandcastle'], snowbeach: ['snowball', 'blizzard', 'crab'],
    jungle: ['boulder', 'tornado'], candy: ['gumball', 'gumdrop'], spooky: ['rollpumpkin', 'scarecrow'],
    moon: ['meteor', 'asteroid'], volcano: ['boulder', 'meteor'], west: ['tumbleweed', 'cactus', 'tornado'],
  };
  const HAZ_SLOTS = ['hazA', 'hazB', 'hazC'];
  const slotHaz = (theme, slot) => (THEME_HAZ[theme] || [])[HAZ_SLOTS.indexOf(slot)] || null;
  const SPIN_T = 0.9, DROP_T = 3.8, TWIST_T = 1.25;

  // put a hazard on the road around float position s
  function addHazard(t, kind, s, n) {
    const H = HAZARDS[kind], hw = t.width / 2, side = n % 2 ? 1 : -1;
    const add = (ds, lat, phase) => {
      const h = { kind, type: H.type, r: H.r, s: s + ds, i: s + ds, lat, phase, t: 0, c: 0, x: 0, y: 0, z: 0, rot: 0, n: t.hazards.length, boom: false };
      const p = tp(t, h.s, lat);
      h.x = p.x; h.y = p.y;
      t.hazards.push(h);
    };
    if (H.type === 'post') { add(-2, side * hw * 0.5, 0); add(2, -side * hw * 0.5, 0); }
    else if (H.type === 'roller') { add(-2.5, 0, 0); add(2.5, 0, Math.PI); }
    else if (H.type === 'dropper') { add(-2.5, 0, 0); add(2.5, 0, 1.8); }
    else add(0, 0, n * 1.3);
  }

  // the built-in tracks: spread round the lap, clear of the start, jumps, pads and cans
  function scatterHazards(t, kinds, used) {
    const n = t.n;
    const free = (i, m) => {
      if (i < 16 || i > n - 14 || t.hazards.some((h) => Math.abs(cyc(h.i, i, n)) < 12)) return false;
      for (let j = i - m; j <= i + m; j++) if (used[((j % n) + n) % n]) return false;
      return true;
    };
    kinds.forEach((kind, k) => {
      const want = Math.round(n * (k + 0.5) / kinds.length);
      for (const m of [5, 3]) {
        for (let o = 0; o < n / 2; o++) {
          const i = free(want + o, m) ? want + o : free(want - o, m) ? want - o : -1;
          if (i >= 0) { addHazard(t, kind, i, k); return; }
        }
      }
    });
    t.obstacles = t.obstacles.filter((o) => !t.hazards.some((h) => Math.abs(cyc(o.i, h.i, n)) < 3.5));
  }

  function resetHazards(t) {
    for (const h of t.hazards) { h.t = 0; h.c = 0; h.rot = 0; h.boom = false; }
    moveHazards(t, 0);
  }

  function moveHazards(t, dt) {
    const hw = t.width / 2;
    for (const h of t.hazards) {
      const H = HAZARDS[h.kind];
      h.t += dt;
      if (h.type === 'post') continue;
      if (h.type === 'dropper') {
        // rest, the ring shows, it falls, BOOM, rest
        const was = h.c;
        h.c = (h.t + h.phase) % DROP_T;
        if (h.c >= 1.4 && was < 1.4) h.lat = (Math.random() - 0.5) * hw * 1.4;
        h.boom = was < 3 && h.c >= 3;
        h.z = h.c >= 2.3 && h.c < 3 ? (3 - h.c) / 0.7 * 330 : -1; // -1: nothing in the sky
      } else if (h.type === 'twister') {
        h.lat = hw * 0.62 * Math.sin(h.t * 0.55 + h.phase);
      } else {
        const a = h.t * H.w + h.phase, amp = hw + 34, vl = amp * H.w * Math.cos(a);
        h.lat = amp * Math.sin(a);
        const N = t.N[((Math.floor(h.s) % t.n) + t.n) % t.n];
        h.rot += (N.x - N.y) * vl * dt / h.r * 1.2;
        h.z = H.float ? H.float + Math.sin(h.t * 1.6) * 3
          : h.kind === 'tumbleweed' ? Math.abs(Math.sin(h.t * 4.5 + h.phase)) * 12
          : h.kind === 'gumball' ? Math.abs(Math.sin(h.t * 6 + h.phase)) * 5 : 0;
      }
      const p = tp(t, h.s, h.lat);
      h.x = p.x; h.y = p.y;
      if (h.boom && dt && onScreen(P(h.x, h.y), 60)) {
        puff(h.x, h.y, 4, '#ff8a2e', 12, 130, 170, 0.6, 3.5);
        puff(h.x, h.y, 4, '#ffe14f', 8, 90, 130, 0.5, 3);
        beep(80, 0.25, 'sawtooth', 0.09);
      }
      if (h.type === 'twister' && dt && Math.random() < dt * 14 && onScreen(P(h.x, h.y))) puff(h.x, h.y, 3, H.cols[h.n % 2], 1, 60, 90, 0.6, 2.5);
    }
  }

  // a gentle spin-out
  function spinOut(k, name) {
    if (k.bumpCd > 0 || k.twist) return;
    k.speed = Math.max(45, k.speed * 0.35); k.boost = 0;
    k.spin = SPIN_T; k.bump = 0.5; k.bumpCd = 1.6;
    k.rollV += 5; k.leanV += 4;
    puff(k.x, k.y, 8, '#ffffff', 8, 60, 90, 0.5);
    if (k === kart) { sfxCrash(); shake = 0.2; popup(k.x, k.y, name + '!', '#ff9d3f'); }
  }

  function hitHazards(k) {
    if (k.twist) return;
    for (const h of track.hazards) {
      const H = HAZARDS[h.kind], dx = k.x - h.x, dy = k.y - h.y, d = Math.hypot(dx, dy) || 0.001;
      if (h.type === 'dropper') {
        if (h.boom && d < h.r + 8 && k.z < 20) spinOut(k, H.name);
        continue;
      }
      if (d > h.r + 12) continue;
      if (h.type === 'twister') {
        if (k.z > 60 || k.bumpCd > 0) continue;
        k.twist = { t: 0, s: k.idx + k.f, lat: k.lat };
        k.ramp = null; k.boost = 0; k.spin = 0;
        if (k === kart) { [300, 420, 560, 740, 980].forEach((f, i) => beep(f, 0.18, 'triangle', 0.09, i * 0.12)); popup(k.x, k.y, 'WHEEEE!', '#4ff0ff'); }
        return;
      }
      if (h.type === 'roller' ? k.z > h.z + h.r * 1.6 : k.z > H.tall) continue; // flew right over it
      if (h.type === 'post') { k.x = h.x + dx / d * (h.r + 12); k.y = h.y + dy / d * (h.r + 12); } // solid
      spinOut(k, H.name);
    }
  }

  // up in the twister: carried a little way along the road, round and round, then dropped
  function stepTwist(k, dt) {
    const w = k.twist, t = track;
    w.t += dt;
    const f = Math.min(1, w.t / TWIST_T), s = w.s + 7 * f, lat = w.lat * (1 - f);
    const p = tp(t, s, lat), n = t.n, i = Math.floor(s);
    k.x = p.x; k.y = p.y; k.z = Math.sin(f * Math.PI) * 78;
    k.idx = ((i % n) + n) % n; k.f = s - i; k.lat = lat;
    k.a = t.headingAt(k.idx); k.groundZ = 0; k.onRoad = true; k.inPool = false; k.speed = 150;
    k.arms = 1; k.drop = 2.5; k.pitch *= 0.9;
    if (Math.random() < dt * 30) puff(k.x, k.y, Math.max(0, k.z - 10), '#ffffff', 1, 40, 20, 0.4, 2);
    if (f >= 1) {
      k.twist = null; k.z = 0; k.vz = 0; k.air = 0; k.spin = 0.5; k.bumpCd = 2; k.sqV -= 5; k.pitchV = 0;
      puff(k.x, k.y, 0, t.dust || '#d8c8a0', 10, 70, 60, 0.45);
      if (k === kart) { sfxLand(); shake = 0.2; }
    }
  }


  function buildTrack(def) {
    const center = def.center || smoothLoop(def.points);
    const n = center.length;
    const wrap = (i) => ((i % n) + n) % n;
    const headingAt = (i) => {
      const a = center[wrap(i)], b = center[wrap(i + 1)];
      return Math.atan2(b.y - a.y, b.x - a.x);
    };
    const N = center.map((_, i) => {
      const a = center[wrap(i - 1)], b = center[wrap(i + 1)];
      const h = Math.atan2(b.y - a.y, b.x - a.x);
      return { x: -Math.sin(h), y: Math.cos(h) };
    });
    const segLen = center.map((a, i) => { const b = center[wrap(i + 1)]; return Math.hypot(b.x - a.x, b.y - a.y); });
    const t = { ...def, center, n, N, segLen, headingAt, roadAlt: shade(def.road, 0.92), grav: GRAVITY * (def.gravity || 1), hazards: [], blockKind: def.theme === 'snowbeach' ? 'rock' : def.obstacle };
    const hw = def.width / 2;
    const rng = makeRng(def.seed);

    // s + d world units further along the road
    const along = (s, d) => {
      let i = Math.floor(s), f = s - i;
      for (;;) {
        const L = segLen[wrap(i)] || 1, left = (1 - f) * L;
        if (d <= left) return i + f + d / L;
        d -= left; i++; f = 0;
      }
    };

    const pieces = def.custom ? placePieces(t, def.custom, def.cellAt) : autoPieces();

    function autoPieces() {
    // ---- jumps go on the straightest bits of road ----
    const turnAt = (i) => Math.abs(angDiff(headingAt(i + 3), headingAt(i - 3)));
    const roughAt = (i) => { let m = 0; for (let j = i - 3; j <= i + 10; j++) m = Math.max(m, turnAt(j)); return m; };
    const used = new Uint8Array(n);
    const block = (a, b) => { for (let j = a; j <= b; j++) used[wrap(j)] = 1; };
    const free = (a, b) => { for (let j = a; j <= b; j++) if (used[wrap(j)]) return false; return true; };
    const cands = [];
    for (let i = 14; i < n - 14; i++) cands.push({ i, r: roughAt(i) });
    cands.sort((p, q) => p.r - q.r);
    block(n - 9, 5); // keep the starting grid clear

    const ramps = [];
    const wantRamps = n > 180 ? 3 : 2;
    for (const lim of [0.3, 0.5, 0.9]) {
      for (const c of cands) {
        if (ramps.length >= wantRamps) break;
        if (c.r > lim || !free(c.i - 8, c.i + 11)) continue;
        if (ramps.some((r) => Math.abs(cyc(r.i, c.i, n)) < n / 5)) continue;
        ramps.push({ i: c.i });
        block(c.i - 8, c.i + 11);
      }
    }
    ramps.sort((a, b) => a.i - b.i);
    const pools = ramps.map((r) => ({ i: r.i + RAMP_LEN + 1 }));

    // boost pads: a wide one in front of the first jump (big air!), plus two side ones
    const boosts = [];
    if (ramps.length) boosts.push({ i: ramps[0].i - 5, lat: 0, hw: hw * 0.55 });
    for (const c of cands) {
      if (boosts.length >= 3) break;
      if (!free(c.i - 3, c.i + 3)) continue;
      if (boosts.some((b) => Math.abs(cyc(b.i, c.i, n)) < n / 6)) continue;
      boosts.push({ i: c.i, lat: (boosts.length % 2 ? 1 : -1) * hw * 0.42, hw: 30 });
      block(c.i - 3, c.i + 3);
    }

    // nitro cans: pick one up, press BOOST to zoom
    const nitros = [];
    for (const c of cands) {
      if (nitros.length >= 2) break;
      if (!free(c.i - 2, c.i + 2)) continue;
      if (nitros.some((q) => Math.abs(cyc(q.i, c.i, n)) < n / 5)) continue;
      const p = tp(t, c.i + 0.5, 0);
      nitros.push({ i: c.i, x: p.x, y: p.y, respawn: 0 });
      block(c.i - 2, c.i + 2);
    }

    // coins weave along the road; a rainbow of coins hangs over every jump
    const coins = [];
    for (let i = 6; i < n; i += 7) {
      if (used[i] && !boosts.some((b) => b.i === i)) continue;
      const off = Math.sin(i * 0.7) * (hw * 0.56);
      const p = tp(t, i, off);
      coins.push({ x: p.x, y: p.y, z: 0, taken: false });
    }
    const vz = 200 + 0.45 * MAX_SPEED, g = t.grav;
    const flight = (vz + Math.sqrt(vz * vz + 2 * g * RAMP_H)) / g;
    const nArc = def.gravity ? 6 : 4;
    for (const r of ramps) {
      for (let c = 1; c <= nArc; c++) {
        const time = flight * (0.1 + 0.62 * c / nArc);
        const p = tp(t, along(r.i + RAMP_LEN, time * MAX_SPEED), 0);
        coins.push({ x: p.x, y: p.y, z: RAMP_H + vz * time - 0.5 * g * time * time, taken: false });
      }
    }

    // obstacles: near the edges of the road so there's a clean line through, never on a jump
    const obstacles = [];
    for (let tries = 0; obstacles.length < def.obstacleCount && tries < def.obstacleCount * 8; tries++) {
      const i = Math.floor(8 + rng() * (n - 16));
      const side = rng() < 0.5 ? -1 : 1;
      const lat = side * (def.width * (0.26 + rng() * 0.14));
      if (used[i] || obstacles.some((o) => Math.abs(cyc(o.i, i, n)) < 4)) continue;
      const p = tp(t, i, lat);
      obstacles.push({ x: p.x, y: p.y, i, lat, a: headingAt(i), r: def.obstacle === 'ice' ? 38 : 20, kind: def.obstacle });
    }
    Object.assign(t, { obstacles });
    scatterHazards(t, def.hazards || [], used);
    return { ramps, pools, boosts, nitros, coins, obstacles: t.obstacles };
    }

    // scenery, scattered off-road
    const decor = [];
    const bounds = center.reduce((b, p) => ({
      minX: Math.min(b.minX, p.x), maxX: Math.max(b.maxX, p.x),
      minY: Math.min(b.minY, p.y), maxY: Math.max(b.maxY, p.y),
    }), { minX: 1e9, maxX: -1e9, minY: 1e9, maxY: -1e9 });
    const pad = 260;
    for (let k = 0; k < 170; k++) {
      const x = bounds.minX - pad + rng() * (bounds.maxX - bounds.minX + pad * 2);
      const y = bounds.minY - pad + rng() * (bounds.maxY - bounds.minY + pad * 2);
      if (distToCenter(center, x, y) < def.width * 0.75 + 40) continue;
      if (def.custom && Object.keys(def.custom.props).some((k) => { const c = k.split(','); return Math.hypot(x - c[0] * CELL, y - c[1] * CELL) < 70; })) continue;
      if (def.volcano && Math.hypot(x - def.volcano.x, y - def.volcano.y) < def.volcano.r + 40) continue;
      decor.push({ x, y, kind: pickDecor(def.theme, y, bounds, rng), s: 0.8 + rng() * 0.6 });
    }

    if (def.custom) {
      const kinds = DECOR[def.theme];
      for (const key in def.custom.props) { const c = key.split(','); decor.push({ x: c[0] * CELL, y: c[1] * CELL, kind: kinds[def.custom.props[key] % kinds.length], s: 1.9 }); }
    }
    return Object.assign(t, pieces, { decor, bounds });
  }

  function pickDecor(theme, y, bounds, rng) {
    const r = rng();
    if (theme === 'treasure') return r < 0.45 ? 'palm' : r < 0.7 ? 'chest' : r < 0.85 ? 'barrel' : 'rockS';
    if (theme === 'snowbeach') {
      const frac = (y - bounds.minY) / (bounds.maxY - bounds.minY || 1);
      if (frac < 0.5) return r < 0.7 ? 'pine' : 'snowrock';   // mountain half
      return r < 0.55 ? 'palm' : r < 0.8 ? 'umbrella' : 'rockS'; // beach half
    }
    if (theme === 'west') return r < 0.4 ? 'cactus' : r < 0.6 ? 'rockS' : r < 0.78 ? 'mesa' : r < 0.9 ? 'skull' : 'barrel';
    if (theme === 'meadow') return r < 0.35 ? 'tree' : r < 0.65 ? 'flower' : r < 0.8 ? 'bush' : 'hay';
    if (theme === 'jungle') return r < 0.3 ? 'palm' : r < 0.55 ? 'tree' : r < 0.85 ? 'bush' : 'flower';
    if (theme === 'candy') return r < 0.35 ? 'lollipop' : r < 0.65 ? 'candycane' : 'gumdrop';
    if (theme === 'moon') return r < 0.45 ? 'crater' : r < 0.75 ? 'crystal' : 'moonrock';
    if (theme === 'spooky') return r < 0.35 ? 'deadtree' : r < 0.65 ? 'grave' : r < 0.85 ? 'pumpkin' : 'ghostie';
    return r < 0.5 ? 'lavarock' : r < 0.8 ? 'deadtree' : 'rockS';
  }

  function distToCenter(center, x, y) {
    let best = 1e9;
    for (let i = 0; i < center.length; i++) {
      const a = center[i], b = center[(i + 1) % center.length];
      best = Math.min(best, distToSeg(x, y, a.x, a.y, b.x, b.y));
    }
    return best;
  }

  const DECOR = {
    meadow: ['tree', 'flower', 'bush', 'hay'], treasure: ['palm', 'chest', 'barrel', 'rockS'], snowbeach: ['pine', 'snowrock', 'palm', 'umbrella'],
    jungle: ['palm', 'tree', 'bush', 'flower'], candy: ['lollipop', 'candycane', 'gumdrop'], spooky: ['deadtree', 'grave', 'pumpkin', 'ghostie'],
    moon: ['crystal', 'crater', 'moonrock'], volcano: ['lavarock', 'deadtree', 'rockS'], west: ['cactus', 'mesa', 'skull', 'barrel'],
  };
  const tracks = TRACK_DEFS.map(buildTrack);
  const trackById = (id) => tracks.find((t) => t.id === id);

  // ---------- Tracks you build ----------
  // A drawing is squares on a GW x GH grid (cells, in driving order from the flag), one piece
  // per road square (extras, by square number) and big things on empty squares (props).
  const GW = 11, GH = 7, CELL = 260, MIN_CELLS = 8, PER = 9;
  const blankTrack = () => ({ name: '', theme: 'meadow', cells: [[2, 5]], closed: false, extras: {}, props: {} });
  const cleanName = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9 !?.\-]/g, '').slice(0, 16);
  function goodTrack(m) {
    const ok = m && Array.isArray(m.cells) && m.cells.length && trackDef(m.theme) &&
      m.cells.every((c) => Array.isArray(c) && c[0] >= 0 && c[0] < GW && c[1] >= 0 && c[1] < GH);
    return ok ? { ...blankTrack(), ...m, name: cleanName(m.name), extras: m.extras || {}, props: m.props || {} } : blankTrack();
  }
  save.my = [0, 1, 2].map((i) => goodTrack((save.my || [])[i]));
  const sameCell = (a, b) => a[0] === b[0] && a[1] === b[1];
  const cellIdx = (m, x, y) => m.cells.findIndex((c) => c[0] === x && c[1] === y);
  const isCross = (m, i) => m.cells.some((c, j) => j !== i && sameCell(c, m.cells[i]));
  const isStraight = (m, i) => { const a = m.cells[i - 1], b = m.cells[i + 1]; return !!a && !!b && (a[0] === b[0] || a[1] === b[1]); };
  const myName = (slot) => save.my[slot].name || 'MY TRACK ' + (slot + 1);

  // the middle of the road through the squares: straight runs and round corners, evened out
  function roadLine(cells) {
    const n = cells.length, raw = [];
    for (let i = 0; i < n; i++) {
      const p = cells[(i - 1 + n) % n], c = cells[i], q = cells[(i + 1) % n];
      const a = { x: (p[0] + c[0]) / 2, y: (p[1] + c[1]) / 2 }, b = { x: (c[0] + q[0]) / 2, y: (c[1] + q[1]) / 2 };
      const straight = p[0] === q[0] || p[1] === q[1], o = { x: a.x + b.x - c[0], y: a.y + b.y - c[1] };
      for (let k = 0; k < PER; k++) {
        const f = k / PER, th = f * Math.PI / 2;
        raw.push(straight ? { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f }
          : { x: o.x + (c[0] - b.x) * Math.cos(th) + (c[0] - a.x) * Math.sin(th), y: o.y + (c[1] - b.y) * Math.cos(th) + (c[1] - a.y) * Math.sin(th) });
      }
    }
    let pts = raw;
    for (let pass = 0; pass < 8; pass++) {
      pts = pts.map((p, i) => {
        const a = pts[(i - 1 + pts.length) % pts.length], b = pts[(i + 1) % pts.length];
        return { x: p.x / 2 + (a.x + b.x) / 4, y: p.y / 2 + (a.y + b.y) / 4 };
      });
    }
    return pts;
  }
  // the same line in the world, in even steps, starting on the flag; cellAt[i] = where square i is
  function customLine(my) {
    const line = roadLine(my.cells).map((p) => ({ x: p.x * CELL, y: p.y * CELL })), m = line.length, cum = [0];
    for (let i = 0; i < m; i++) cum.push(cum[i] + Math.hypot(line[(i + 1) % m].x - line[i].x, line[(i + 1) % m].y - line[i].y));
    const total = cum[m], n = Math.round(total / 29), half = PER >> 1, start = cum[half], center = [];
    let j = 0;
    for (let i = 0; i < n; i++) {
      const d = (start + i * total / n) % total;
      if (d < cum[j]) j = 0;
      while (cum[j + 1] < d) j++;
      const f = (d - cum[j]) / (cum[j + 1] - cum[j] || 1), a = line[j], b = line[(j + 1) % m];
      center.push({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });
    }
    return { center, cellAt: my.cells.map((_, i) => (cum[i * PER + half] - start) / total * n) };
  }
  // the pieces the builder put on the road
  function placePieces(t, my, cellAt) {
    const hw = t.width / 2, n = t.n;
    const out = { ramps: [], pools: [], boosts: [], nitros: [], coins: [], obstacles: [] };
    const block = (kind, s, lat, r) => {
      const p = tp(t, s, lat), i = ((Math.round(s) % n) + n) % n;
      out.obstacles.push({ x: p.x, y: p.y, i, lat, a: t.headingAt(i), r, kind });
    };
    t.hazards = [];
    for (const key of Object.keys(my.extras).sort((a, b) => a - b)) {
      const i = +key, kind = my.extras[key], c = Math.round(cellAt[i]);
      if (!canPut(my, kind, i)) continue;
      if (kind === 'jump') out.ramps.push({ i: c - 1 });
      else if (kind === 'puddle') out.pools.push({ i: c - 1 });
      else if (kind === 'boost') out.boosts.push({ i: c - 1, lat: 0, hw: hw * 0.55 });
      else if (kind === 'nitro') { const p = tp(t, c, 0); out.nitros.push({ i: c, x: p.x, y: p.y, respawn: 0 }); }
      else if (kind === 'coins') for (let k = -2; k <= 2; k++) { const p = tp(t, c + k * 1.8, Math.sin(k + i) * hw * 0.35); out.coins.push({ x: p.x, y: p.y, z: 0, taken: false }); }
      else if (kind === 'ice') for (let k = -1; k <= 1; k++) block('ice', c + k * 2.6, k * hw * 0.42, 38);
      else if (kind === 'block') { block(t.blockKind, c - 2, hw * 0.55, 20); block(t.blockKind, c + 2, -hw * 0.55, 20); }
      else { const hz = slotHaz(t.theme, kind); if (hz) addHazard(t, hz, c, i); }
    }
    return out;
  }
  // may this piece go on road square i? (the squares at the start stay clear for the grid)
  const canPut = (m, kind, i) => i >= 1 && i <= m.cells.length - 2 && !isCross(m, i) && (kind !== 'jump' || isStraight(m, i));

  const myCache = [null, null, null];
  function customTrack(slot) {
    const my = save.my[slot];
    if (!my.closed) return null;
    const sig = JSON.stringify(my);
    if (myCache[slot] && myCache[slot].sig === sig) return myCache[slot].t;
    const base = trackDef(my.theme), line = customLine(my);
    const def = { ...base, ...line, id: 'my' + slot, order: 20 + slot, name: myName(slot), sub: 'You built this one!', custom: my, width: 150, seed: base.seed + slot };
    if (my.theme === 'snowbeach') def.rockCols = ['#8fa0b0', '#ffffff'];
    if (base.volcano) def.volcano = volcanoSpot(line.center, base.volcano.r);
    const t = buildTrack(def);
    myCache[slot] = { sig, t };
    return t;
  }
  // the volcano goes in the roomiest gap inside the loop, or behind the far corner
  function volcanoSpot(center, r) {
    let best = null, bd = r + 110;
    for (let x = 0; x < GW; x++) for (let y = 0; y < GH; y++) {
      const d = distToCenter(center, x * CELL, y * CELL);
      if (d > bd) { bd = d; best = { x: x * CELL, y: y * CELL, r }; }
    }
    return best || { x: Math.min(...center.map((p) => p.x)) - r - 80, y: Math.min(...center.map((p) => p.y)) - r - 80, r };
  }
  // every track you can pick: the built-in ones, then your finished ones
  const pickList = () => [...tracks, ...[0, 1, 2].map(customTrack).filter(Boolean)];

  // ---------- Racers ----------
  // pick any of them in the garage; the other three are your rivals
  const DRIVERS = [
    { id: 'freddy', name: 'FREDDY', look: { body: '#2f8fe0', stripe: '#ffd23f', fur: '#9b9ba3', furDark: '#6e6e78', belly: '#c9c9d1', ears: 'round', hat: 'cap' } },
    // the same friends as the other MickleCade games
    { id: 'snowbell', name: 'SNOWBELL', look: { body: '#ff7ab8', stripe: '#ffffff', fur: '#ffffff', furDark: '#dfe6f2', belly: '#eef2fa', earIn: '#ffb3c8', nose: '#ff8fb0', ears: 'long' } },
    { id: 'bowie', name: 'BOWIE', look: { body: '#35c46a', stripe: '#ffd83d', fur: '#ff8a1e', furDark: '#e8452c', belly: '#ff8a1e', muzzle: '#ffd84a', earIn: '#e8452c', nose: '#ff7aa8', ears: 'long', bolt: '#ffd83d' } },
    { id: 'phineas', name: 'PHINEAS', look: { body: '#ffd23f', stripe: '#3a8a2e', fur: '#5cc84a', furDark: '#3a8a2e', belly: '#d8f0a0', ears: 'none', frog: true } },
    { id: 'rita', name: 'RITA', look: { body: '#a05cff', stripe: '#ffffff', fur: '#c99a6a', furDark: '#9a6e44', belly: '#ecd2ae', ears: 'round', bow: '#ff5fa8' } },
    { id: 'squabble', name: 'SQUABBLE', look: { body: '#4ff0ff', stripe: '#ffffff', fur: '#2a2f45', furDark: '#1a1d2c', belly: '#ffffff', muzzle: '#ff9f1a', nose: '#ff9f1a', ears: 'none', face: '#ffffff' } },
    { id: 'max', name: 'MAX', look: { body: '#e0453a', stripe: '#ffffff', fur: '#c99a6a', furDark: '#9a6e44', belly: '#ecd2ae', ears: 'round' } },
    { id: 'foxy', name: 'FOXY', look: { body: '#ff8a2b', stripe: '#222222', fur: '#ff9440', furDark: '#b8520e', belly: '#fff2e0', ears: 'pointy' } },
    { id: 'panda', name: 'PANDA', look: { body: '#3ccf6a', stripe: '#ffffff', fur: '#ffffff', furDark: '#222222', belly: '#ffffff', ears: 'round', patches: true } },
  ];
  const RIVAL_SKILL = [0.93, 0.89, 0.85];
  // three of the other drivers, picked at random (a Grand Prix keeps the same three all cup)
  function pickRivals() {
    const ids = DRIVERS.filter((d) => d.id !== save.driver).map((d) => d.id);
    for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
    return ids.slice(0, 3);
  }
  const driverOf = (id) => DRIVERS.find((d) => d.id === id) || DRIVERS[0];
  function playerLook(skinId = save.skin, hatId = save.hat, driverId = save.driver) {
    const look = { ...driverOf(driverId).look, hat: hatId };
    const paint = (SKINS.find((sk) => sk.id === skinId) || {}).paint;
    if (paint) Object.assign(look, { stripe: paint.pattern ? null : look.stripe }, paint);
    // SOLID GOLD: gold kart, gold fur, a glow and twinkly sparkles -- whoever is driving
    if (skinId === 'golden') {
      Object.assign(look, { body: '#f5b800', stripe: '#fff6c8', fur: '#ffd23f', furDark: '#c99400', belly: '#fff2b8',
        earIn: '#fff2b8', patchCol: '#a87800', gold: true, shine: true });
    }
    return look;
  }
  const GHOST_LOOK = { body: '#8a8a99', stripe: null, fur: '#b0b0bb', furDark: '#7a7a88', belly: '#c9c9d1', ears: 'round' };

  // ---------- Game state ----------
  let screen = 'tracks';
  let track = null;
  // 'race' (quick race), 'time' (best time: just you and your ghost) or 'gp' (grand prix)
  let menuMode = 'race', raceMode = 'race', gp = null;
  // demo: the race behind the menus is running (it never saves, scores or makes a sound)
  let demo = false, muted = false, demoCamT = 0, demoFocus = 0;
  let raceFrom = 'tracks'; // where RACE was pressed: the track cards or the builder
  let realTrack = null, realMode = 'race'; // the last race you actually drove
  let kart, rivals = [], karts = [], ghost, race, minimap;
  let particles = [], popups = [];
  const keys = {};
  const touch = { left: false, right: false };

  function makeKart(t, s, latF, rival) {
    const p = tp(t, s, latF * t.width);
    return {
      x: p.x, y: p.y, z: 0, vz: 0, groundZ: 0, a: t.headingAt(s), speed: 0,
      boost: 0, bump: 0, bumpCd: 0, grip: 1, idx: s, f: 0, lat: 0, onRoad: true, inPool: false,
      lap: 0, cp: [true, true, true], done: false, finishTime: 0, ramp: null, air: 0,
      nitro: rival ? 0 : 1, capMul: 1, spin: 0, twist: null, rival, look: rival ? rival.look : null,
      lane: latF * t.width, laneTimer: 2 + Math.random() * 2, steerCmd: 0, brakeCmd: false,
      pitch: 0, pitchV: 0, roll: 0, rollV: 0, sq: 1, sqV: 0, lean: 0, leanV: 0, side: 0, arms: 0, drop: 0,
    };
  }

  function newRace(t, mode = 'race', rivalIds = pickRivals(), isDemo = false) {
    track = t;
    if (!isDemo) { raceMode = mode; realTrack = t; realMode = mode; demo = false; }
    const n = t.n;
    const grid = [[n - 3, -0.22], [n - 3, 0.22], [n - 6, -0.22], [n - 6, 0.22]];
    rivals = mode === 'time' ? [] : rivalIds.map(driverOf)
      .map((d, k) => makeKart(t, grid[k][0], grid[k][1], { ...d, skill: RIVAL_SKILL[k] }));
    kart = mode === 'time' ? makeKart(t, n - 4, 0, null) : makeKart(t, grid[3][0], grid[3][1], null);
    karts = [...rivals, kart];
    t.coins.forEach((c) => c.taken = false);
    t.nitros.forEach((q) => q.respawn = 0);
    resetHazards(t);
    race = {
      state: 'countdown', countdown: 3.999, time: 0, coinsGot: 0, order: [],
      bombs: [], bombTimer: 2.5, trail: [], wrongWay: 0, finishT: 0, result: null, lapStart: 0, lapTimes: [],
    };
    particles = []; popups = []; shake = 0;
    ghost = { data: isDemo ? null : save.isoGhosts[t.id] || null, x: 0, y: 0, a: 0, z: 0, visible: false };
    camX = kart.x; camY = kart.y;
    minimap = buildMinimap(t);
  }

  // the race behind the menus: four karts driving themselves, the camera hopping between them
  function startDemo(t) {
    if (!t) {
      const others = tracks.filter((x) => x !== track);
      t = others[Math.floor(Math.random() * others.length)];
    }
    newRace(t, 'race', pickRivals(), true);
    demo = true;
    race.state = 'racing'; race.countdown = 0;
    for (const k of karts) k.speed = 160;
    demoCamT = 0; demoFocus = karts.length - 1;
  }
  function renderDemo() {
    const real = ctx;
    ctx = actx;
    try { drawWorld(); } finally { ctx = real; }
  }

  // ---------- Input ----------
  window.addEventListener('keydown', (e) => {
    if (e.target && e.target.tagName === 'INPUT') { // typing a track's name
      if (['Enter', 'NumpadEnter', 'Escape'].includes(e.code)) { e.preventDefault(); e.target.blur(); grid.focus({ preventScroll: true }); }
      return;
    }
    if (['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', 'Space'].includes(e.code)) e.preventDefault();
    keys[e.code] = true;
    if (howtoOpen) {
      if (['Escape', 'Enter', 'Space', 'NumpadEnter'].includes(e.code)) { e.preventDefault(); closeHowto(); }
      return;
    }
    if (screen === 'race' || e.repeat) return;
    if (e.code === 'ArrowLeft') menuNav(-1, 0);
    else if (e.code === 'ArrowRight') menuNav(1, 0);
    else if (e.code === 'ArrowUp') menuNav(0, -1);
    else if (e.code === 'ArrowDown') menuNav(0, 1);
    else if (e.code === 'Escape' && !(window.MickleMenu && MickleMenu.isOpen())) menuBack();
    else if ((e.code === 'Enter' || e.code === 'Space') && document.activeElement && (document.activeElement.classList.contains('card') || document.activeElement === grid)) {
      ensureAudio();
      document.activeElement.click();
    }
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  // optional thumbstick (left thumb) + BOOST and BRAKE (right thumb); they only show during
  // a race, so they never sit on top of the menus' cards
  const pad = MickleTouch.create({
    buttons: [{ id: 'boost', label: 'BOOST' }, { id: 'brake', label: 'BRAKE' }],
    onPress() { ensureAudio(); },
  });
  pad.show(screen === 'race');

  // steering by tapping the left/right half of the canvas itself
  // (or, pointing to go: hold a finger where you want to drive)
  const canvasTouch = { id: null, side: null, pt: null };
  const touchPoint = (e) => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height }; };
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault(); ensureAudio();
    const r = canvas.getBoundingClientRect();
    canvasTouch.id = e.pointerId; canvasTouch.pt = touchPoint(e);
    canvasTouch.side = (e.clientX - r.left) < r.width / 2 ? 'left' : 'right';
    touch[canvasTouch.side] = true;
  });
  const endCanvasTouch = (e) => {
    if (canvasTouch.id !== null && e.pointerId !== canvasTouch.id) return;
    if (canvasTouch.side) touch[canvasTouch.side] = false;
    canvasTouch.id = null; canvasTouch.side = null; canvasTouch.pt = null;
  };
  canvas.addEventListener('pointermove', (e) => { if (e.pointerId === canvasTouch.id) canvasTouch.pt = touchPoint(e); });
  canvas.addEventListener('pointerup', endCanvasTouch);
  canvas.addEventListener('pointercancel', endCanvasTouch);

  const padReady = () => typeof Pad360 !== 'undefined';
  const steerInput = () => {
    const left = keys['ArrowLeft'] || keys['KeyA'] || touch.left || pad.dx() < 0 || (padReady() && Pad360.dx() < 0);
    const right = keys['ArrowRight'] || keys['KeyD'] || touch.right || pad.dx() > 0 || (padReady() && Pad360.dx() > 0);
    return (left ? -1 : 0) + (right ? 1 : 0);
  };
  const brakeInput = () => keys['ShiftLeft'] || keys['ShiftRight'] || (!screenSteering() && (keys['ArrowDown'] || keys['KeyS'])) || pad.down('brake') ||
    (padReady() && (Pad360.down(Pad360.BTN.B) || Pad360.down(Pad360.BTN.LT) || Pad360.down(Pad360.BTN.RT)));
  let boostWasDown = false;
  function nitroPressed() {
    const down = !!(keys['Space'] || (!screenSteering() && (keys['ArrowUp'] || keys['KeyW'])) || pad.down('boost') ||
      (padReady() && (Pad360.down(Pad360.BTN.A) || Pad360.down(Pad360.BTN.X) || Pad360.down(Pad360.BTN.RB))));
    const pressed = down && !boostWasDown;
    boostWasDown = down;
    return pressed;
  }

  // ---- steering ----
  // 'screen' (the default): point where you want to go on the screen and the kart turns that
  // way. 'kart': left and right turn the kart, like sitting in it.
  const screenSteering = () => save.steer !== 'kart';
  // a direction on the screen (right, down) as a heading on the map (the way back through P)
  const screenHeading = (sx, sy) => Math.atan2(2 * sy - sx, sx + 2 * sy);
  // the direction being pointed at right now: { h: heading, digital } or null
  function steerWish() {
    const K = (a, b) => (keys[a] || keys[b] ? 1 : 0);
    let dx = K('ArrowRight', 'KeyD') - K('ArrowLeft', 'KeyA'), dy = K('ArrowDown', 'KeyS') - K('ArrowUp', 'KeyW');
    if (!dx && !dy) {
      if (Math.hypot(pad.ax(), pad.ay()) > 0.3) return { h: screenHeading(pad.ax(), pad.ay()), digital: false };
      if (padReady() && Pad360.connected()) {
        const gp0 = [...navigator.getGamepads()].find(Boolean), ax = gp0 ? gp0.axes : [];
        if (Math.hypot(ax[0] || 0, ax[1] || 0) > 0.4) return { h: screenHeading(ax[0], ax[1]), digital: false };
        dx = Pad360.dx(); dy = Pad360.dy();
      }
    }
    // the eight arrow directions are spread evenly over the map, so they line up with it
    if (dx || dy) return { h: Math.atan2(dy, dx) - Math.PI / 4, digital: true };
    if (canvasTouch.pt && !pad.enabled()) {
      // a finger (or the mouse) held on the track: drive toward it
      const p = P(kart.x, kart.y, kart.z + 10), sx = canvasTouch.pt.x - p.x, sy = canvasTouch.pt.y - p.y;
      if (Math.hypot(sx, sy) > 10) return { h: screenHeading(sx, sy), digital: false };
    }
    return null;
  }
  function screenDrive() {
    const w = steerWish();
    if (!w) return { steer: 0, brake: false };
    let h = w.h;
    if (kart.onRoad) {
      // pointing roughly along the road? follow it, so eight directions are plenty for any bend
      const hw = track.width / 2, p = tp(track, kart.idx + kart.f + 3 + kart.speed / 90, clamp(kart.lat, 18 - hw, hw - 18));
      const d = angDiff(Math.atan2(p.y - kart.y, p.x - kart.x), h);
      if (Math.abs(d) < (w.digital ? 0.5 : 0.4)) h += d * (w.digital ? 1 : 0.6);
    }
    const diff = angDiff(h, kart.a);
    // pointing back the other way slows down first, for a tight turn round
    return { steer: clamp(diff * 3.5, -1, 1), brake: Math.abs(diff) > 1.9 && kart.speed > 110 };
  }
  function setSteer(mode) {
    save.steer = mode; writeSave();
    renderSteer();
  }
  function renderSteer() {
    const scr = screenSteering();
    el('btn-steer').textContent = scr ? 'STEERING: POINT TO GO' : 'STEERING: TURN LEFT / RIGHT';
    el('home-steer-text').textContent = scr ? 'POINT TO GO' : 'TURN LEFT / RIGHT';
    el('how-steer').textContent = scr ? 'Point where you want to go on the screen. Your kart drives all by itself!' : 'Your kart drives all by itself. You just turn it left and right!';
    el('how-steer-keys').innerHTML = scr
      ? '<span>KEYS <kbd>&larr; &uarr; &darr; &rarr;</kbd></span><span>PAD <kbd>STICK</kbd></span><span>TOUCH <kbd>HOLD WHERE TO GO</kbd></span>'
      : '<span>KEYS <kbd>&larr; &rarr;</kbd></span><span>PAD <kbd>STICK</kbd></span><span>TOUCH <kbd>TAP LEFT / RIGHT</kbd></span>';
    el('how-brake-key').innerHTML = scr ? 'SHIFT' : '&darr;';
  }

  // Menus (Xbox 360 controller or arrow keys): the arrows move to the nearest thing in that
  // direction (a card carousel counts as its middle card; left / right spins it first),
  // A / Enter presses, B / Esc goes back. Card buttons have tabindex -1 -- the card itself
  // is what gets focus, and pressing it presses them.
  function navTargets() {
    const active = document.querySelector('.screen.active');
    if (!active) return [];
    return [...active.querySelectorAll('button:not([tabindex="-1"]), a.link, .card[tabindex="0"], #build-grid')]
      .filter((f) => !f.disabled && f.offsetParent !== null)
      .filter((f) => { const sh = MickleCarousel.of(f); return !sh || sh.items()[sh.selected()] === f; });
  }
  function menuNav(dx, dy) {
    const cur = document.activeElement;
    if (cur === grid && screen === 'build') { gridNav(dx, dy); return; }
    const shelf = MickleCarousel.of(cur);
    if (dx && shelf) {
      const before = shelf.selected();
      shelf.step(dx);
      if (shelf.selected() !== before) return;
    }
    const list = navTargets();
    if (!list.includes(cur)) { if (list[0]) list[0].focus({ preventScroll: true }); return; }
    const r = cur.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    let best = null, bestScore = Infinity;
    for (const f of list) {
      if (f === cur) continue;
      const q = f.getBoundingClientRect();
      const ex = q.left + q.width / 2 - cx, ey = q.top + q.height / 2 - cy;
      const along = dx ? ex * dx : ey * dy;
      if (along <= 4) continue;
      const score = along + (dx ? Math.abs(ey) : Math.abs(ex)) * 2.5;
      if (score < bestScore) { bestScore = score; best = f; }
    }
    if (best) {
      best.focus({ preventScroll: true });
      if (best.closest('.grid')) best.scrollIntoView({ block: 'nearest' });
    }
  }
  function menuBack() {
    // off the grid first, onto its buttons
    if (screen === 'build' && document.activeElement === grid) { document.querySelector('.brush.on').focus({ preventScroll: true }); return; }
    const back = document.querySelector('.screen.active .back');
    if (back) { ensureAudio(); back.click(); }
    else if (screen === 'home') el('back').click();
  }
  function pollMenuGamepad() {
    const dx = Pad360.dxPressed(), dy = Pad360.dyPressed();
    if (dx || dy) menuNav(dx, dy);
    if (Pad360.pressed(Pad360.BTN.A)) {
      const focused = document.activeElement;
      if (focused && focused.closest && focused.closest('.screen.active')) { ensureAudio(); focused.click(); }
    }
    if (Pad360.pressed(Pad360.BTN.B)) menuBack();
    if (screen === 'build') { if (Pad360.pressed(Pad360.BTN.LB)) stepBrush(-1); if (Pad360.pressed(Pad360.BTN.RB)) stepBrush(1); }
  }

  // ---------- Effects ----------
  function puff(x, y, z, col, count, spread = 60, up = 80, life = 0.5, size = 2.5) {
    for (let i = 0; i < count && particles.length < 360; i++) {
      const a = Math.random() * Math.PI * 2, sp = Math.random() * spread;
      particles.push({ x, y, z, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: Math.random() * up,
        life: life * (0.6 + Math.random() * 0.6), max: life, col, size: size * (0.7 + Math.random() * 0.6) });
    }
  }
  function popup(x, y, text, col = '#ffe14f') { if (demo) return; popups.push({ x, y, z: 30, text, col, life: 1.1 }); }

  // ---------- Physics ----------
  function stepKart(k, steer, brake, dt) {
    const t = track, n = t.n, hw = t.width / 2, isMe = k === kart;
    if (k.spin > 0) k.spin -= dt;
    if (k.twist) { if (k.bumpCd > 0) k.bumpCd -= dt; stepTwist(k, dt); return; }
    const loc = locate(t, k.x, k.y, t.custom ? k.idx : null);
    k.idx = loc.idx; k.f = loc.f; k.lat = loc.lat;
    k.onRoad = loc.dist < hw + 8;
    if (k.bump > 0) k.bump -= dt;
    if (k.bumpCd > 0) k.bumpCd -= dt;

    // jump ramps: drive up the wedge, fly off the top
    let ramp = null, rampH = 0;
    for (const r of t.ramps) {
      const rel = cyc(k.idx, r.i, n) + k.f;
      if (rel >= 0 && rel < RAMP_LEN && Math.abs(k.lat) < hw) { ramp = r; rampH = rel / RAMP_LEN * RAMP_H; break; }
    }
    k.groundZ = ramp ? rampH : 0;
    if (ramp && k.z <= rampH + 4 && k.vz <= 0) {
      k.z = rampH; k.vz = 0; k.ramp = ramp;
    } else if (k.ramp) {
      const rel = cyc(k.idx, k.ramp.i, n) + k.f;
      if (rel >= RAMP_LEN - 0.3) {
        k.vz = 200 + 0.45 * k.speed; k.air = 0;
        k.leanV -= 5; k.sqV += 3; // whoosh: driver thrown back, kart stretches
        if (isMe) sfxJump();
      }
      k.ramp = null;
    }
    const airborne = !k.ramp && (k.z > 0 || k.vz > 0);
    if (airborne) {
      k.air += dt;
      k.vz -= t.grav * dt;
      k.z += k.vz * dt;
      if (k.z <= 0) {
        const hard = k.vz < -180, hit = -k.vz;
        // thump: the kart squashes, the driver pitches forward, the nose bounces
        k.sqV -= clamp(hit / 55, 0.5, 8); k.leanV += clamp(hit / 60, 0.5, 6); k.pitchV += clamp(hit / 110, 0, 3.5);
        k.z = 0; k.vz = 0;
        if (hard) {
          puff(k.x, k.y, 0, t.dust || '#d8c8a0', 10, 70, 60, 0.45);
          if (isMe) {
            sfxLand(); shake = 0.22;
            if (k.air > 0.55 && race.state === 'racing') { race.coinsGot++; popup(k.x, k.y, 'BIG AIR! +1'); sfxCoin(); }
          }
        }
        k.air = 0;
      }
    }
    const grounded = k.z < 1;

    // what's under the wheels
    const wasInPool = k.inPool;
    k.inPool = false; k.grip = 1;
    if (grounded) {
      for (const p of t.pools) {
        const rel = cyc(k.idx, p.i, n) + k.f;
        if (rel >= 0 && rel < POOL_LEN && Math.abs(k.lat) < hw - 6) k.inPool = true;
      }
      for (const b of t.boosts) {
        const rel = cyc(k.idx, b.i, n) + k.f;
        if (rel >= 0 && rel < 1.5 && Math.abs(k.lat - b.lat) < b.hw) {
          if (k.boost < 0.3 && isMe) sfxBoost();
          k.boost = Math.max(k.boost, 1.0);
        }
      }
    }
    if (k.inPool && !wasInPool && isMe) {
      sfxSplash();
      popup(k.x, k.y, POOLS[t.pool].say, '#4ff0ff');
    }
    for (const o of t.obstacles) {
      const dx = k.x - o.x, dy = k.y - o.y;
      const d = Math.hypot(dx, dy) || 0.001;
      if (o.kind === 'ice') {
        if (d < o.r && grounded) k.grip = 0.35;
        continue;
      }
      const hitR = o.r + 12;
      if (d < hitR && k.z < 14) {
        // shove clear of the obstacle, so a slow kart can never wedge inside it
        k.x += (dx / d) * (hitR - d);
        k.y += (dy / d) * (hitR - d);
        if (k.bumpCd <= 0) {
          k.speed = Math.max(45, k.speed * 0.35);
          k.bump = 0.35; k.bumpCd = 0.8;
          k.rollV += (Math.random() < 0.5 ? -1 : 1) * 6; k.pitchV += 2.5; k.leanV += 4;
          if (isMe) { sfxCrash(); shake = 0.2; }
          puff(o.x, o.y, 10, OBST_PUFF[o.kind] || (t.rockCols ? t.rockCols[1] : '#6a4a3a'), 8, 60, 90, 0.5);
        }
      }
    }

    // driving -- karts always accelerate; you steer (and brake if you like)
    let cap = (k.onRoad ? MAX_SPEED : OFFROAD_SPEED) * k.capMul;
    if (k.inPool) cap = Math.min(cap, POOL_SPEED);
    if (k.boost > 0) {
      k.boost -= dt;
      cap = Math.max(cap, BOOST_SPEED * (k.inPool ? 0.6 : 1));
      k.speed = Math.min(cap, k.speed + 520 * dt);
    }
    if (!airborne) {
      if (brake) k.speed = Math.max(0, k.speed - BRAKE * dt);
      else k.speed += ACCEL * dt;
    }
    if (k.speed > cap) k.speed = Math.max(cap, k.speed - (airborne ? 60 : 300) * dt);

    const agility = Math.min(1, k.speed / 90) * k.grip * (airborne ? 0.35 : 1) * (k.spin > 0 ? 0.4 : 1);
    k.a += steer * TURN_RATE * agility * dt;
    // lost in the grass and not steering? Freddy gently heads back to the road
    if (isMe && !k.onRoad && steer === 0 && !airborne) {
      const p = tp(t, k.idx + k.f + 3, 0);
      k.a += clamp(angDiff(Math.atan2(p.y - k.y, p.x - k.x), k.a), -1, 1) * 1.4 * dt;
    }
    k.x += Math.cos(k.a) * k.speed * dt;
    k.y += Math.sin(k.a) * k.speed * dt;

    // pose: tip the kart and the driver so jumps, landings and turns feel real
    const spr = (key, vkey, target, K, D) => { k[vkey] += ((target - k[key]) * K - k[vkey] * D) * dt; k[key] += k[vkey] * dt; };
    const flying = !k.ramp && k.z > 0.5;
    const pitchT = k.ramp ? RAMP_PITCH : flying ? clamp(Math.atan2(k.vz, Math.max(80, k.speed)) * 1.05, -0.6, 0.5) : 0;
    spr('pitch', 'pitchV', pitchT, 90, 11);
    spr('roll', 'rollV', flying ? steer * 0.08 : -steer * 0.13 * Math.min(1, k.speed / 200), 80, 10);
    spr('lean', 'leanV', flying ? (k.vz > 0 ? -0.8 : 0.7) : brake ? 0.7 : k.boost > 0 ? -0.8 : 0, 60, 9);
    spr('sq', 'sqV', 1, 260, 10);
    k.sq = clamp(k.sq, 0.6, 1.3);
    k.side += ((flying ? 0 : steer) - k.side) * Math.min(1, dt * 8);
    k.arms += ((flying && k.air > 0.15 ? 1 : 0) - k.arms) * Math.min(1, dt * 9);
    k.drop += ((flying ? 2.5 : 0) - k.drop) * Math.min(1, dt * 10);

    // little effects
    const bx = k.x - Math.cos(k.a) * 18, by = k.y - Math.sin(k.a) * 18;
    if (k.boost > 0 && Math.random() < dt * 50) puff(bx, by, k.z + 8, Math.random() < 0.5 ? '#ffd23f' : '#ff6a2b', 1, 25, 30, 0.3, 3);
    if (grounded && !k.onRoad && k.speed > 60 && Math.random() < dt * 20) puff(bx, by, 2, t.theme === 'snowbeach' || t.theme === 'moon' ? '#ffffff' : shade(t.ground, 0.8), 1, 20, 30, 0.4, 3);
    if (k.inPool && k.speed > 40 && Math.random() < dt * 30) {
      puff(k.x, k.y, 4, POOLS[t.pool].spray, 2, 50, 110, 0.45, 2.5);
    }
  }

  function aiDrive(k, dt) {
    const t = track, hw = t.width / 2;
    k.laneTimer -= dt;
    if (k.laneTimer <= 0) { k.laneTimer = 2 + Math.random() * 3; k.lane = (Math.random() * 2 - 1) * hw * 0.45; }
    let target = k.lane;
    for (const o of t.obstacles) {
      if (o.kind === 'ice') continue;
      const d = cyc(o.i, k.idx, t.n);
      if (d > 0 && d < 8 && Math.abs(o.lat - target) < 44) target = o.lat > 0 ? o.lat - 50 : o.lat + 50;
    }
    for (const h of t.hazards) {
      const d = cyc(h.i, k.idx, t.n), m = h.r + 30;
      if (d <= 0 || d > 9 || (h.type === 'dropper' && (h.c < 1.4 || h.c > 3.1)) || Math.abs(h.lat - target) > m) continue;
      target = h.lat > 0 ? h.lat - m : h.lat + m;
    }
    target = clamp(target, -hw + 18, hw - 18);
    const p = tp(t, k.idx + k.f + 3 + k.speed / 90, target);
    const d = angDiff(Math.atan2(p.y - k.y, p.x - k.x), k.a);
    k.steerCmd = clamp(d * 3, -1, 1);
    k.brakeCmd = Math.abs(d) > 1.0 && k.speed > 140;
    if (k.rival) {
      // stay close to Freddy: ease off when ahead, push a bit when behind
      const gap = prog(k) - prog(kart);
      const band = gap > 0 ? Math.max(0.78, 1 - gap * 0.008) : Math.min(1.18, 1 - gap * 0.006);
      k.capMul = k.rival.skill * band;
    }
  }

  const prog = (k) => k.done ? 1e6 - k.finishTime : (k.lap - 1) * track.n + k.idx + k.f;
  const livePlace = () => 1 + rivals.filter((r) => prog(r) > prog(kart)).length;

  function lapCheck(k) {
    const frac = k.idx / track.n;
    if (frac > 0.25 && frac < 0.45) k.cp[0] = true;
    if (frac > 0.5 && frac < 0.7 && k.cp[0]) k.cp[1] = true;
    if (frac > 0.75 && frac < 0.95 && k.cp[1]) k.cp[2] = true;
    if (frac < 0.08 && k.cp[2]) {
      k.cp = [false, false, false];
      if (k.lap >= LAPS) {
        if (!k.done) { k.done = true; k.finishTime = race.time; race.order.push(k); }
      } else k.lap++;
      return true;
    }
    return false;
  }

  function updateRace(dt) {
    if (shake > 0) shake = Math.max(0, shake - dt);
    moveHazards(track, dt);
    if (race.state === 'countdown') {
      const prev = Math.ceil(race.countdown);
      race.countdown -= dt;
      const now = Math.ceil(race.countdown);
      if (now !== prev) { if (now > 0) sfxCount(); else sfxGo(); }
      if (race.countdown <= 0) race.state = 'racing';
      return;
    }

    const racing = race.state === 'racing';
    if (racing) {
      race.time += dt;
      // Sample the ghost on a fixed 15Hz grid derived from race time (not an
      // accumulator) so playback indexes line up exactly with what was recorded.
      const wantSamples = Math.floor(race.time * 15);
      while (!demo && race.trail.length / 4 < wantSamples) {
        race.trail.push(Math.round(kart.x), Math.round(kart.y), Math.round(kart.a * 100) / 100, Math.round(kart.z));
      }
    } else race.time += dt; // rivals still finishing

    // Freddy: you steer; after the finish line he drives himself
    let steer, brake;
    if (racing && !demo) {
      if (screenSteering()) { const d = screenDrive(); steer = d.steer; brake = d.brake || brakeInput(); }
      else { steer = steerInput(); brake = brakeInput(); }
      if (nitroPressed() && kart.nitro > 0 && kart.boost < 0.3 && !kart.twist) {
        kart.nitro--; kart.boost = 1.6; sfxNitro();
        popup(kart.x, kart.y, 'NITRO!', '#4ff0ff');
      }
    } else { aiDrive(kart, dt); steer = kart.steerCmd; brake = false; kart.capMul = demo ? 0.92 : 0.8; }
    for (const r of rivals) aiDrive(r, dt);
    for (const r of rivals) stepKart(r, r.steerCmd, r.brakeCmd, dt);
    stepKart(kart, steer, brake, dt);
    for (const k of karts) hitHazards(k);

    // karts bump each other
    for (let i = 0; i < karts.length; i++) {
      for (let j = i + 1; j < karts.length; j++) {
        const a = karts[i], b = karts[j];
        if (Math.abs(a.z - b.z) > 14 || a.twist || b.twist) continue;
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
        if (d > 0.01 && d < 26) {
          const push = (26 - d) / 2;
          a.x -= dx / d * push; a.y -= dy / d * push;
          b.x += dx / d * push; b.y += dy / d * push;
          if ((a === kart || b === kart) && kart.bumpCd <= 0) { sfxBump(); kart.bumpCd = 0.3; }
        }
      }
    }

    // coins and nitro cans (Freddy only)
    for (const c of track.coins) {
      if (c.taken) continue;
      if (Math.hypot(kart.x - c.x, kart.y - c.y) < 28 && Math.abs(kart.z - c.z) < 26) {
        c.taken = true; race.coinsGot++; sfxCoin();
        puff(c.x, c.y, c.z + 10, '#ffd23f', 6, 50, 60, 0.4, 2);
      }
    }
    for (const q of track.nitros) {
      if (q.respawn > 0) { q.respawn -= dt; continue; }
      if (kart.nitro < NITRO_MAX && Math.hypot(kart.x - q.x, kart.y - q.y) < 30 && kart.z < 24) {
        kart.nitro++; q.respawn = 6; sfxNitro();
        popup(q.x, q.y, 'NITRO +1', '#4ff0ff');
      }
    }

    // lava bombs
    if (track.lavaBombs) {
      race.bombTimer -= dt;
      if (race.bombTimer <= 0) {
        race.bombTimer = 1.6 + Math.random() * 1.6;
        const ahead = kart.idx + 14 + Math.floor(Math.random() * 26);
        const p = tp(track, ahead, (Math.random() - 0.5) * track.width * 0.7);
        race.bombs.push({ x: p.x, y: p.y, warn: 1.3, blast: 0, r: 52 });
      }
      for (const b of race.bombs) {
        if (b.warn > 0) {
          b.warn -= dt;
          if (b.warn <= 0) {
            b.blast = 0.45;
            puff(b.x, b.y, 4, '#ff6a2b', 16, 120, 160, 0.6, 3.5);
            for (const k of karts) {
              if (Math.hypot(k.x - b.x, k.y - b.y) < b.r && k.z < 20 && k.bumpCd <= 0) {
                k.speed = Math.max(30, k.speed * 0.25);
                k.bump = 0.5; k.bumpCd = 0.8; k.sqV -= 5; k.rollV += 6;
                if (k === kart) { sfxCrash(); shake = 0.3; }
              }
            }
          }
        } else if (b.blast > 0) b.blast -= dt;
      }
      race.bombs = race.bombs.filter((b) => b.warn > 0 || b.blast > 0);
    }

    // laps
    for (const r of rivals) lapCheck(r);
    const lapped = lapCheck(kart);
    if (lapped && demo && kart.done) { startDemo(); return; }
    if (lapped && racing && !demo) {
      if (kart.lap >= 2 || kart.done) race.lapTimes.push(race.time - race.lapStart);
      race.lapStart = race.time;
      if (kart.done) startFinish();
      else {
        sfxLap();
        popup(kart.x, kart.y, kart.lap === LAPS ? 'FINAL LAP!' : 'LAP ' + kart.lap, '#4fff8f');
      }
    }

    // ghost playback
    ghost.visible = false;
    if (ghost.data && ghost.data.length >= 4 && racing) {
      const i4 = Math.floor(race.time * 15) * 4;
      if (i4 + 3 < ghost.data.length) {
        ghost.x = ghost.data[i4]; ghost.y = ghost.data[i4 + 1]; ghost.a = ghost.data[i4 + 2]; ghost.z = ghost.data[i4 + 3];
        ghost.visible = true;
      }
    }

    // wrong way?
    if (racing && kart.speed > 40 && Math.abs(angDiff(kart.a, track.headingAt(kart.idx))) > 2.0) race.wrongWay += dt;
    else race.wrongWay = Math.max(0, race.wrongWay - dt * 2);

    // particles + popups
    for (const p of particles) {
      p.x += p.vx * dt; p.y += p.vy * dt; p.vz -= 300 * dt; p.z += p.vz * dt;
      if (p.z < 0) { p.z = 0; p.vz = 0; p.vx *= 0.8; p.vy *= 0.8; }
      p.life -= dt;
    }
    particles = particles.filter((p) => p.life > 0);
    for (const p of popups) { p.z += 40 * dt; p.life -= dt; }
    popups = popups.filter((p) => p.life > 0);

    // camera leads ahead of Freddy so you can see what's coming
    if (demo && (demoCamT += dt) > 9) { demoCamT = 0; demoFocus = (demoFocus + 1) % karts.length; }
    const ck = demo ? karts[demoFocus % karts.length] : kart;
    const lead = Math.min(ck.speed, 300) * 0.38;
    const tx = ck.x + Math.cos(ck.a) * lead, ty = ck.y + Math.sin(ck.a) * lead;
    camX += (tx - camX) * Math.min(1, dt * (demo ? 2.5 : 4));
    camY += (ty - camY) * Math.min(1, dt * (demo ? 2.5 : 4));

    if (race.state === 'finish') {
      race.finishT -= dt;
      if (race.finishT <= 0) showResults(race.result);
    }
  }

  function startFinish() {
    race.state = 'finish';
    race.finishT = 3;
    const place = race.order.indexOf(kart) + 1;
    const prevBest = save.bestTimes[track.id] ?? null;
    const isBest = prevBest === null || kart.finishTime < prevBest;
    const coinsBefore = save.coins;
    const bonus = (raceMode === 'time' ? 0 : PLACE_BONUS[place - 1]) + (isBest ? BEST_BONUS : 0);

    save.coins += race.coinsGot + bonus;
    if (isBest) {
      save.bestTimes[track.id] = kart.finishTime;
      save.isoGhosts[track.id] = race.trail;
    }
    writeSave();
    if (window.MickleScores) {
      MickleScores.record('freddy-bear-kart', kart.finishTime, {
        category: track.name, order: track.order != null ? track.order : TRACK_DEFS.findIndex((d) => d.id === track.id),
        lowerIsBetter: true, format: 'time',
      });
    }
    if (place === 1) sfxWin(); else sfxDone();
    for (let i = 0; i < 4; i++) puff(kart.x, kart.y, 30, PLACE_COLORS[i], 10, 120, 200, 1, 3);
    race.result = { place, isBest, prevBest, time: kart.finishTime, coinsGot: race.coinsGot, bonus, coinsBefore, lapTimes: race.lapTimes.slice() };
  }

  // ---------- Drawing helpers ----------
  function poly(g, pts, fill, stroke, lw = 1) {
    g.beginPath();
    pts.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y));
    g.closePath();
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
  }
  // a box standing on 4 ground corners (world x, y) from height z0 to z1; only the sides
  // that face the camera are drawn, then the lid
  function drawBox(g, pj, pts, z0, z1, top, sideA, sideB, edge) {
    const cx = (pts[0].x + pts[1].x + pts[2].x + pts[3].x) / 4;
    const cy = (pts[0].y + pts[1].y + pts[2].y + pts[3].y) / 4;
    for (let j = 0; j < 4; j++) {
      const p = pts[j], q = pts[(j + 1) % 4];
      let nx = q.y - p.y, ny = -(q.x - p.x);
      if (nx * ((p.x + q.x) / 2 - cx) + ny * ((p.y + q.y) / 2 - cy) < 0) { nx = -nx; ny = -ny; }
      if (nx + ny <= 0) continue;
      poly(g, [pj(p.x, p.y, z0), pj(q.x, q.y, z0), pj(q.x, q.y, z1), pj(p.x, p.y, z1)], nx > ny ? sideA : sideB, edge, 0.6);
    }
    poly(g, pts.map((p) => pj(p.x, p.y, z1)), top, edge, 0.6);
  }
  const ellipse = (g, x, y, rx, ry, fill) => { g.beginPath(); g.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, Math.PI * 2); g.fillStyle = fill; g.fill(); };
  const groundShadow = (x, y, z, r, a = 0.22) => { const p = P(x, y, z); ellipse(ctx, p.x, p.y, r * S, r * S * 0.5, `rgba(0,0,0,${a})`); };

  // ---------- The kart, drawn in 3D ----------
  // pj projects world (x, y, z) to the screen and carries its scale in pj.k, so the race and
  // the garage previews share this. (x, y, z) is where the kart sits, a its heading.
  // pose: how the kart is tipped right now (set by the physics in stepKart) --
  //   pitch  nose up (+) / down (-), radians      roll  lean to its right (+) / left (-)
  //   sq     squash (1 = normal, < 1 squashed)    lean  driver leans forward (+) / back (-)
  //   side   driver leans into a turn             arms  0 hands on the wheel .. 1 arms up
  //   drop   wheels hanging down in the air
  const REST_POSE = { pitch: 0, roll: 0, sq: 1, lean: 0, side: 0, arms: 0, drop: 0 };
  // a box in the kart's own frame (u forward, v right, h up), already bent by the pose;
  // its 8 corners go through T, and only faces turned toward the camera are drawn
  const BOX_FACES = [[4, 5, 7, 6, 0], [0, 2, 3, 1, 3], [1, 3, 7, 5, 1], [0, 4, 6, 2, 1], [2, 6, 7, 3, 2], [0, 1, 5, 4, 2]];
  function drawBox3(g, T, u0, u1, v0, v1, h0, h1, top, sideU, sideV, edge) {
    const c = [];
    for (let i = 0; i < 8; i++) c.push(T(i & 1 ? u1 : u0, i & 2 ? v1 : v0, i & 4 ? h1 : h0));
    const fills = [top, sideU, sideV, '#111'];
    for (const f of BOX_FACES) {
      const A = c[f[0]], B = c[f[1]], Cc = c[f[2]];
      if ((B.x - A.x) * (Cc.y - A.y) - (Cc.x - A.x) * (B.y - A.y) <= 0.01) continue;
      poly(g, [A, B, Cc, c[f[3]]], fills[f[4]], edge, 0.6);
    }
  }

  // pj projects world (x, y, z) to the screen and carries its scale in pj.k, so the race and
  // the garage previews share this. (x, y, z) is where the kart sits, a its heading.
  function drawIsoKart(g, pj, x, y, z, a, look, alpha = 1, pose = REST_POSE) {
    const m = KART_M;
    const fx = Math.cos(a), fy = Math.sin(a), rx = -fy, ry = fx;
    const cp = Math.cos(pose.pitch), sp = Math.sin(pose.pitch), cr = Math.cos(pose.roll), sr = Math.sin(pose.roll);
    const wide = 1 + (1 - pose.sq) * 0.6; // squashing makes it a little wider too
    const T = (u, v, h) => {
      u *= wide; v *= wide; h = (h - 2) * pose.sq;
      const u1 = u * cp - h * sp, h1 = u * sp + h * cp;
      const v2 = v * cr + h1 * sr, h2 = -v * sr + h1 * cr;
      return pj(x + (fx * u1 + rx * v2) * m, y + (fy * u1 + ry * v2) * m, z + (h2 + 2) * m);
    };
    // the driver bends at the seat (h 12): leaning tips everything above it
    const D3 = (u, v, h) => { const up = (h - 12) / 12; return T(u + pose.lean * up * 4.5, v + pose.side * up * 3, h); };
    const R = pj.k * m;
    const depthOf = (u, v) => (fx * u + rx * v) + (fy * u + ry * v); // + = nearer the camera
    const facing = fx + fy; // > 0: the kart is driving toward the camera

    g.save();
    g.globalAlpha = alpha;
    if (look.gold) { g.shadowColor = 'rgba(255,214,60,.95)'; g.shadowBlur = 3 * R; }
    const wheels = [[10, 11], [10, -11], [-10, 11], [-10, -11]].sort((p, q) => depthOf(...p) - depthOf(...q));
    const nearV = depthOf(0, 1) > 0 ? 1 : -1; // which side of the kart faces the camera
    const wheel = ([u, v]) => {
      const r = 3.7, hc = 3.7 - pose.drop, N = 14;
      const ring = (vv, rr) => {
        const pts = [];
        for (let i = 0; i < N; i++) { const t = (i / N) * Math.PI * 2; pts.push(T(u + Math.cos(t) * rr, vv, hc + Math.sin(t) * rr)); }
        return pts;
      };
      const far = ring(v - nearV * 2.5, r), near = ring(v + nearV * 2.5, r);
      poly(g, far, '#121212');
      for (let i = 0; i < N; i++) {
        const j = (i + 1) % N;
        poly(g, [far[i], far[j], near[j], near[i]], i % 2 ? '#1e1e1e' : '#262626');
      }
      poly(g, near, '#2c2c2c');
      poly(g, ring(v + nearV * 2.55, r * 0.5), look.gold ? '#ffe36a' : '#c9c9d1');
      poly(g, ring(v + nearV * 2.6, r * 0.18), '#555');
    };
    wheels.filter((w) => depthOf(...w) < 0).forEach(wheel);

    // body, racing stripe, engine
    drawBox3(g, T, -15, 15, -9, 9, 3, 9, look.body, shade(look.body, 0.62), shade(look.body, 0.8), 'rgba(0,0,0,.25)');
    if (look.stripe) poly(g, [T(-15, -2.2, 9.05), T(15, -2.2, 9.05), T(15, 2.2, 9.05), T(-15, 2.2, 9.05)], look.stripe);
    if (look.gold) {
      // shiny streaks across the gold paint
      poly(g, [T(-11, 3.5, 9.1), T(9, 5.5, 9.1), T(10, 7, 9.1), T(-10, 5, 9.1)], 'rgba(255,255,255,.75)');
      poly(g, [T(-6, -7, 9.1), T(4, -6, 9.1), T(5, -5, 9.1), T(-5, -6, 9.1)], 'rgba(255,255,255,.55)');
    }
    if (look.pattern) drawPaintJob(g, T, look, R);
    const drawEngine = () => drawBox3(g, T, -15, -9, -7, 7, 9, 13, look.gold ? '#e0a800' : '#555', look.gold ? '#8a6400' : '#2a2a2a', look.gold ? '#b08000' : '#3a3a3a', null);
    if (facing >= 0) drawEngine();

    wheels.filter((w) => depthOf(...w) >= 0).forEach(wheel);

    // the driver: steering wheel, arms (hands on the wheel, or up in the air -- wheee!)
    const wheelAt = T(6.5, 0, 14);
    const drawWheel = () => ellipse(g, wheelAt.x, wheelAt.y, 2.6 * R, 1.6 * R, '#222');
    const arm = (side) => {
      const sh = D3(-1, side * 5.5, 18.5);
      const k = pose.arms;
      const hu = 5.5 + (-1.5 - 5.5) * k, hv = side * (3 + 5 * k), hh = 14.5 + (32 - 14.5) * k;
      const hand = k > 0.01 ? D3(hu, hv, hh) : T(hu, hv, hh);
      g.lineCap = 'round'; g.strokeStyle = look.fur; g.lineWidth = 2.6 * R;
      g.beginPath(); g.moveTo(sh.x, sh.y); g.lineTo(hand.x, hand.y); g.stroke();
      ellipse(g, hand.x, hand.y, 1.5 * R, 1.5 * R, look.furDark);
    };
    const nearSide = nearV;
    if (facing < 0) drawWheel();
    arm(-nearSide);
    const torso = D3(-2, 0, 15), head = D3(-2, 0, 24);
    ellipse(g, torso.x, torso.y, 6.2 * R, 5.6 * R * pose.sq, look.fur);
    const tum = D3(2.6, 0, 14.6), frontShows = facing > -0.35;
    if (look.bolt && frontShows) {
      // a zig-zag lightning bolt across the tummy
      const bx = tum.x, by = tum.y, q = R * pose.sq;
      poly(g, [{ x: bx + 1.6 * R, y: by - 4 * q }, { x: bx - 2.2 * R, y: by + 0.6 * q }, { x: bx - 0.1 * R, y: by + 0.6 * q },
        { x: bx - 1.6 * R, y: by + 4.2 * q }, { x: bx + 2.4 * R, y: by - 0.8 * q }, { x: bx + 0.3 * R, y: by - 0.8 * q }], look.bolt);
    } else if (frontShows) ellipse(g, tum.x, tum.y + 0.6 * R, 3.6 * R, 3.4 * R * pose.sq, look.belly);
    if (facing >= 0) drawWheel();
    arm(nearSide);
    if (facing < 0) drawEngine();

    const longEars = () => {
      for (const side of [-1, 1]) {
        // bunny ears flop back when the kart flies up, forward when it lands
        const flop = clamp(-pose.lean * 3 - pose.pitch * 6, -6, 6);
        const b = D3(-3, side * 3, 28), tip = D3(-4.5 - flop, side * 4, 41 - Math.abs(flop) * 0.6);
        g.lineCap = 'round';
        g.strokeStyle = look.fur; g.lineWidth = 3.4 * R;
        g.beginPath(); g.moveTo(b.x, b.y); g.lineTo(tip.x, tip.y); g.stroke();
        g.strokeStyle = look.earIn || '#ffb0cc'; g.lineWidth = 1.4 * R;
        g.beginPath(); g.moveTo(b.x, b.y); g.lineTo(tip.x, tip.y); g.stroke();
      }
    };
    if (look.ears === 'long' && facing >= 0) longEars();
    for (const side of [-1, 1]) {
      if (look.ears === 'long') {
        // drawn by longEars()
      } else if (look.ears === 'pointy') {
        const tip = D3(-2, side * 5.5, 35);
        poly(g, [D3(-2, side * 2.5, 27), D3(-2, side * 7.5, 27), tip], look.fur);
        poly(g, [D3(-2, side * 4, 28.5), D3(-2, side * 6.5, 28.5), tip], look.furDark);
      } else if (look.ears !== 'none') {
        const e = D3(-2, side * 5.2, 29);
        ellipse(g, e.x, e.y, 2.9 * R, 2.9 * R, look.furDark);
        ellipse(g, e.x, e.y, 1.4 * R, 1.4 * R, look.belly);
      }
    }

    const snout = D3(3.5, 0, 22.5);
    const drawSnout = () => {
      if (look.frog) {
        // a big froggy smile instead of a snout
        const l = D3(4.6, -3.6, 21.6), mid = D3(6.4, 0, 20.4), r = D3(4.6, 3.6, 21.6);
        g.strokeStyle = '#1f4f1a'; g.lineWidth = 0.8 * R; g.lineCap = 'round';
        g.beginPath(); g.moveTo(l.x, l.y); g.quadraticCurveTo(mid.x, mid.y + 1.2 * R, r.x, r.y); g.stroke();
        if (pose.arms > 0.5 && facing >= -0.2) ellipse(g, mid.x, mid.y, 1.6 * R, 1 * R, '#7a1f2a');
        return;
      }
      ellipse(g, snout.x, snout.y, 3 * R, 2.4 * R, look.muzzle || look.belly);
      const nose = D3(6.2, 0, 23.5);
      ellipse(g, nose.x, nose.y, 1.2 * R, 0.9 * R, look.nose || '#2b2b2b');
      // a big happy open mouth while flying
      if (pose.arms > 0.5 && facing >= -0.2) { const mo = D3(5.4, 0, 20.8); ellipse(g, mo.x, mo.y, 1.3 * R, 1.1 * R, '#7a1f2a'); }
    };
    if (facing < -0.2) drawSnout();
    ellipse(g, head.x, head.y, 6.6 * R, 6.3 * R, look.fur);
    if (look.shine) ellipse(g, head.x - 2.2 * R, head.y - 2.6 * R, 1.6 * R, 1.2 * R, 'rgba(255,255,255,.5)');
    if (look.face && facing >= -0.2) {
      // a penguin's white face
      const fc = D3(3, 0, 24.5);
      ellipse(g, fc.x, fc.y, 4.6 * R, 4.4 * R, look.face);
    }
    if (look.frog) {
      if (facing >= -0.2) { const ch = D3(3.4, 0, 21.8); ellipse(g, ch.x, ch.y, 4 * R, 2 * R, look.belly); drawSnout(); }
    } else if (facing >= -0.2) {
      for (const side of [-1, 1]) {
        const e = D3(4.2, side * 2.5, 25.8);
        if (look.patches) ellipse(g, e.x, e.y, 1.9 * R, 1.6 * R, look.patchCol || '#222');
        ellipse(g, e.x, e.y, 0.95 * R, 0.95 * R, look.patches ? '#fff' : '#222');
        if (look.patches) ellipse(g, e.x, e.y, 0.5 * R, 0.5 * R, '#222');
      }
      drawSnout();
    }
    if (look.bow && (!look.hat || look.hat === 'none')) {
      // a bow on top of the head
      const c = D3(-3, 3.5, 30);
      poly(g, [c, { x: c.x - 3.2 * R, y: c.y - 2 * R }, { x: c.x - 3.2 * R, y: c.y + 2 * R }], look.bow);
      poly(g, [c, { x: c.x + 3.2 * R, y: c.y - 2 * R }, { x: c.x + 3.2 * R, y: c.y + 2 * R }], look.bow);
      ellipse(g, c.x, c.y, 1.1 * R, 1.1 * R, shade(look.bow, 0.75));
    }
    // frog eyes bulge up on top of the front of the head: in front of the hat when he faces
    // us, behind it when he drives away; the far eye always goes first
    const frogEyes = () => {
      const sides = [-1, 1].sort((p, q) => depthOf(1.5, p * 3.6) - depthOf(1.5, q * 3.6));
      for (const side of sides) {
        const e = D3(1.5, side * 3.6, 30.5);
        ellipse(g, e.x, e.y, 2.6 * R, 2.5 * R, look.fur);
        if (facing < -0.2) continue; // from behind you only see the green bumps
        const w = D3(2.3, side * 3.6, 30.7), pu = D3(3.1, side * 3.6, 30.8);
        ellipse(g, w.x, w.y, 1.7 * R, 1.7 * R, '#fff');
        ellipse(g, pu.x, pu.y, 0.85 * R, 0.85 * R, '#222');
      }
    };
    if (look.frog && facing < 0) frogEyes();
    drawIsoHat(g, D3, R, look.hat, facing);
    if (look.ears === 'long' && facing < 0) longEars();
    if (look.frog && facing >= 0) frogEyes();
    g.shadowBlur = 0;
    if (look.gold) {
      // twinkling sparkles around a golden racer
      const now = performance.now() / 1000;
      for (let i = 0; i < 4; i++) {
        const ang = now * 1.6 + i * (Math.PI / 2);
        const tw = Math.abs(Math.sin(now * 4 + i * 1.7));
        if (tw < 0.25) continue;
        const sp = T(Math.cos(ang) * 17, Math.sin(ang) * 17, 14 + Math.sin(now * 3 + i) * 10);
        const r = tw * 3.2 * R, w = r * 0.28;
        g.fillStyle = i % 2 ? '#ffffff' : '#fff2a0';
        g.beginPath();
        g.moveTo(sp.x, sp.y - r); g.lineTo(sp.x + w, sp.y - w); g.lineTo(sp.x + r, sp.y); g.lineTo(sp.x + w, sp.y + w);
        g.lineTo(sp.x, sp.y + r); g.lineTo(sp.x - w, sp.y + w); g.lineTo(sp.x - r, sp.y); g.lineTo(sp.x - w, sp.y - w);
        g.closePath(); g.fill();
      }
    }
    g.restore();
  }

  // patterns are drawn on the top of the kart body (u -15..15, v -9..9), clipped to it
  const RAINBOW = ['#ff3f4f', '#ff9f1a', '#ffe14f', '#4fdc5a', '#3fa0ff', '#9a5cff'];
  const CAMO_SPOTS = [[-11, -5, 4], [-4, 4, 4.5], [5, -4, 4], [11, 5, 3.5], [0, -7, 3], [-12, 6, 3], [9, 0, 2.6]];
  function drawPaintJob(g, T, look, R) {
    const top = (u, v) => T(u, v, 9.06);
    const blob = (u, v, r, col, n = 10) => {
      const pts = [];
      for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; pts.push(top(u + Math.cos(a) * r, v + Math.sin(a) * r)); }
      poly(g, pts, col);
    };
    const star = (u, v, r, col) => {
      const pts = [];
      for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2, rr = i % 2 ? r * 0.45 : r; pts.push(top(u + Math.cos(a) * rr, v + Math.sin(a) * rr)); }
      poly(g, pts, col);
    };
    const now = performance.now() / 1000;
    g.save();
    g.beginPath();
    [top(-15, -9), top(15, -9), top(15, 9), top(-15, 9)].forEach((q, i) => (i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)));
    g.closePath();
    g.clip();
    switch (look.pattern) {
      case 'dots':
        for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) blob(-12.5 + i * 5 + (j % 2) * 2.5, -6.75 + j * 4.5, 1.3, look.p1, 8);
        break;
      case 'flames':
        for (const sd of [-1, 1]) {
          poly(g, [top(16, sd * 0.5), top(16, sd * 9), top(6, sd * 9), top(2, sd * 6), top(-4, sd * 8), top(-1, sd * 4), top(-8, sd * 4.5), top(2, sd * 0.5)], look.p1);
          poly(g, [top(16, sd * 2), top(16, sd * 7.5), top(8, sd * 7.5), top(5, sd * 5), top(0, sd * 6), top(4, sd * 2)], look.p2);
        }
        break;
      case 'checks':
        for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) {
          if ((i + j) % 2) poly(g, [top(-15 + i * 5, -9 + j * 4.5), top(-10 + i * 5, -9 + j * 4.5), top(-10 + i * 5, -4.5 + j * 4.5), top(-15 + i * 5, -4.5 + j * 4.5)], look.p1);
        }
        break;
      case 'hearts':
        for (const [u, v] of [[-11, -5], [-4, 4], [4, -4], [11, 4], [-12, 5], [10, -5]]) {
          blob(u + 1, v - 1, 1.5, look.p1, 8); blob(u + 1, v + 1, 1.5, look.p1, 8);
          poly(g, [top(u + 1.8, v - 2.4), top(u - 2.4, v), top(u + 1.8, v + 2.4)], look.p1);
        }
        break;
      case 'camo':
        CAMO_SPOTS.forEach(([u, v, r], i) => blob(u, v, r, i % 2 ? look.p2 : look.p1, 7));
        break;
      case 'stripes':
        for (let i = -6; i < 7; i++) { const u = i * 5; poly(g, [top(u, -10), top(u + 2.2, -10), top(u + 8.2, 10), top(u + 6, 10)], look.p1); }
        break;
      case 'zebra':
        for (let i = -4; i < 5; i++) {
          const u = i * 4;
          poly(g, [top(u, -10), top(u + 1.6, -10), top(u + 3, -3), top(u + 1, 2), top(u + 3, 10), top(u + 1.2, 10), top(u - 0.6, 2), top(u + 1.2, -3)], look.p1);
        }
        break;
      case 'stars':
        star(9, 0, 5, look.p1); star(-3, -5, 3, look.p1); star(-2, 5, 2.6, look.p1); star(-11, 0, 2.2, look.p1);
        break;
      case 'ice':
        for (const [u, v, w] of [[-10, -4, 4], [-2, 3, 5], [7, -3, 4], [12, 5, 3], [-12, 6, 2.5]]) {
          poly(g, [top(u - w, v), top(u, v - w * 0.6), top(u + w, v), top(u, v + w * 0.6)], look.p1);
        }
        break;
      case 'lava': {
        g.lineCap = 'round'; g.lineJoin = 'round';
        const glow = 0.6 + 0.4 * Math.sin(now * 3);
        g.strokeStyle = look.p1; g.lineWidth = 1.2 * R; g.globalAlpha *= 0.6 + glow * 0.4;
        g.beginPath();
        for (const pts of [[[-15, -2], [-8, 1], [-3, -4], [4, -1], [9, -6], [15, -4]], [[-6, 9], [-4, 3], [2, 4], [6, 9]], [[5, -1], [10, 4], [15, 3]]]) {
          pts.forEach(([u, v], i) => { const q = top(u, v); if (i) g.lineTo(q.x, q.y); else g.moveTo(q.x, q.y); });
        }
        g.stroke();
        g.strokeStyle = look.p2; g.lineWidth = 0.4 * R; g.stroke();
        break;
      }
      case 'rainbow':
        RAINBOW.forEach((c, i) => poly(g, [top(-15, -9 + i * 3), top(15, -9 + i * 3), top(15, -6 + i * 3), top(-15, -6 + i * 3)], c));
        break;
      case 'galaxy':
        blob(-5, 2, 6, look.p1 + '66', 12); blob(6, -3, 5, look.p2 + '55', 12);
        for (let i = 0; i < 14; i++) {
          const u = -14 + ((i * 7.3) % 28), v = -8 + ((i * 5.1) % 16), tw = 0.3 + 0.7 * Math.abs(Math.sin(now * 2 + i));
          blob(u, v, 0.35 + tw * 0.35, 'rgba(255,255,255,' + tw.toFixed(2) + ')', 5);
        }
        break;
      case 'chrome':
        poly(g, [top(-15, 2), top(15, 6), top(15, 8.5), top(-15, 4.5)], 'rgba(255,255,255,.85)');
        poly(g, [top(-15, -7), top(15, -3), top(15, -2), top(-15, -6)], 'rgba(255,255,255,.6)');
        poly(g, [top(-15, -1), top(15, 1), top(15, 1.6), top(-15, -0.4)], 'rgba(120,135,150,.5)');
        break;
    }
    g.restore();
  }

  function drawIsoHat(g, W3, R, hat, facing) {
    const top = W3(-2, 0, 25);
    switch (hat) {
      case 'cap': {
        const brim = W3(3.5, 0, 28.5);
        if (facing < 0) ellipse(g, brim.x, brim.y, 4.4 * R, 2.2 * R, '#ffd23f');
        g.fillStyle = '#2f8fe0';
        g.beginPath(); g.ellipse(top.x, top.y, 6.9 * R, 6.6 * R, 0, Math.PI, Math.PI * 2); g.fill();
        ellipse(g, top.x, top.y - 6.4 * R, 1.3 * R, 1 * R, '#ffd23f');
        if (facing >= 0) ellipse(g, brim.x, brim.y, 4.4 * R, 2.2 * R, '#ffd23f');
        break;
      }
      case 'pirate': {
        const c = W3(-2, 0, 30);
        ellipse(g, c.x, c.y, 9 * R, 3.2 * R, '#1c1c22');
        g.fillStyle = '#1c1c22';
        g.beginPath(); g.ellipse(c.x, c.y, 6 * R, 6 * R, 0, Math.PI, Math.PI * 2); g.fill();
        ellipse(g, c.x, c.y - 2.8 * R, 1.6 * R, 1.6 * R, '#f2f2f2');
        break;
      }
      case 'beanie': {
        g.fillStyle = '#2f6fd8';
        g.beginPath(); g.ellipse(top.x, top.y, 6.9 * R, 7.2 * R, 0, Math.PI, Math.PI * 2); g.fill();
        g.fillStyle = '#eaf6ff';
        g.fillRect(top.x - 6.9 * R, top.y - 1.4 * R, 13.8 * R, 2.2 * R);
        ellipse(g, top.x, top.y - 7.6 * R, 2.2 * R, 2.2 * R, '#eaf6ff');
        break;
      }
      case 'helmet': {
        const c = W3(-2, 0, 24);
        ellipse(g, c.x, c.y, 7.6 * R, 7.3 * R, '#e03a3a');
        g.fillStyle = '#fff'; g.fillRect(c.x - 1.2 * R, c.y - 7.3 * R, 2.4 * R, 7 * R);
        if (facing >= -0.2) { const v = W3(4.5, 0, 24.5); ellipse(g, v.x, v.y, 4.6 * R, 2.4 * R, '#1a2a44'); }
        break;
      }
      case 'crown': {
        const c = W3(-2, 0, 29.5);
        const w = 5.5 * R, h = 6 * R;
        g.fillStyle = '#ffd23f';
        g.beginPath();
        g.moveTo(c.x - w, c.y); g.lineTo(c.x - w, c.y - h); g.lineTo(c.x - w / 2, c.y - h * 0.5);
        g.lineTo(c.x, c.y - h * 1.2); g.lineTo(c.x + w / 2, c.y - h * 0.5); g.lineTo(c.x + w, c.y - h); g.lineTo(c.x + w, c.y);
        g.closePath(); g.fill();
        ellipse(g, c.x, c.y - h * 0.35, 1.3 * R, 1.3 * R, '#ff4f6d');
        break;
      }
      default:
    }
  }

  // ---------- The world ----------
  function drawGround() {
    const t = track;
    const outer = t.outer || (t.sea ? ['#2f9fd8', '#3aaee6'] : t.theme === 'volcano' ? ['#2a1712', '#331c15'] : null);
    ctx.fillStyle = outer ? outer[0] : t.ground;
    ctx.fillRect(0, 0, W, H);
    // the screen corners back on the ground, to know which tiles to draw
    const back = (sx, sy) => {
      const A = (sx - W / 2) / (C * S), B = (sy - VIEW_Y) / (C * S * 0.5);
      return { x: camX + (A + B) / 2, y: camY + (B - A) / 2 };
    };
    const cs = [back(0, -40), back(W, -40), back(W, H + 40), back(0, H + 40)];
    const T = 220;
    const gx0 = Math.floor(Math.min(...cs.map((c) => c.x)) / T), gx1 = Math.ceil(Math.max(...cs.map((c) => c.x)) / T);
    const gy0 = Math.floor(Math.min(...cs.map((c) => c.y)) / T), gy1 = Math.ceil(Math.max(...cs.map((c) => c.y)) / T);
    const b = t.bounds, margin = 340;
    const byColor = {};
    for (let gx = gx0; gx < gx1; gx++) {
      for (let gy = gy0; gy < gy1; gy++) {
        const cx = (gx + 0.5) * T, cy = (gy + 0.5) * T;
        const odd = (gx + gy) & 1;
        let col;
        const out = cx < b.minX - margin || cx > b.maxX + margin || cy < b.minY - margin || cy > b.maxY + margin;
        if (out) col = outer ? outer[odd] : (odd ? t.ground : t.groundAlt);
        else if (t.theme === 'snowbeach') {
          const frac = (cy - b.minY) / (b.maxY - b.minY);
          col = frac < 0.5 ? (odd ? '#f2f7fb' : '#e6eef5') : frac < 0.62 ? (odd ? '#cfe6f0' : '#c2dde9') : (odd ? '#f2dfa8' : '#e8d295');
        } else col = odd ? t.ground : t.groundAlt;
        (byColor[col] = byColor[col] || []).push([P(gx * T, gy * T), P((gx + 1) * T, gy * T), P((gx + 1) * T, (gy + 1) * T), P(gx * T, (gy + 1) * T)]);
      }
    }
    for (const col in byColor) {
      ctx.beginPath();
      for (const q of byColor[col]) { ctx.moveTo(q[0].x, q[0].y); ctx.lineTo(q[1].x, q[1].y); ctx.lineTo(q[2].x, q[2].y); ctx.lineTo(q[3].x, q[3].y); ctx.closePath(); }
      ctx.fillStyle = col; ctx.fill();
    }
    if (t.theme === 'moon') {
      // stars out in space (they drift with the camera a little, far away)
      for (let i = 0; i < 40; i++) {
        const sx = ((i * 97.3 - camX * 0.05) % W + W) % W, sy = ((i * 53.7 - camY * 0.03) % H + H) % H;
        const tw = 0.4 + 0.6 * Math.abs(Math.sin(performance.now() / 700 + i));
        const pt = back(sx, sy), bb = t.bounds, mg = margin;
        if (pt.x > bb.minX - mg && pt.x < bb.maxX + mg && pt.y > bb.minY - mg && pt.y < bb.maxY + mg) continue;
        ctx.fillStyle = `rgba(255,255,255,${tw})`; ctx.fillRect(sx, sy, 1.5, 1.5);
      }
    }
  }

  function strip(A, B, keep, color) {
    const n = A.length;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      if (keep && !keep(i)) continue;
      const j = (i + 1) % n;
      let q = [A[i], A[j], B[j], B[i]];
      // same winding for every quad, so a tight corner never punches a hole in the road
      const area = (q[1].x - q[0].x) * (q[2].y - q[0].y) - (q[2].x - q[0].x) * (q[1].y - q[0].y);
      if (area < 0) q = q.reverse();
      ctx.moveTo(q[0].x, q[0].y); ctx.lineTo(q[1].x, q[1].y); ctx.lineTo(q[2].x, q[2].y); ctx.lineTo(q[3].x, q[3].y); ctx.closePath();
    }
    ctx.fillStyle = color; ctx.fill();
  }

  function drawRoad() {
    const t = track, hw = t.width / 2;
    const ring = (lat) => t.center.map((c, i) => P(c.x + t.N[i].x * lat, c.y + t.N[i].y * lat, 0));
    // only the bits you can see (a built track can be very long)
    const vis = t.center.map((c) => onScreen(P(c.x, c.y), 130));
    const oL = ring(-hw - 16), oR = ring(hw + 16), cL = ring(-hw - 9), cR = ring(hw + 9), rL = ring(-hw), rR = ring(hw);
    strip(oL, oR, (i) => vis[i], t.roadEdge);
    strip(cL, rL, (i) => vis[i] && i % 2 === 0, t.curb[0]); strip(rR, cR, (i) => vis[i] && i % 2 === 0, t.curb[0]);
    strip(cL, rL, (i) => vis[i] && i % 2 === 1, t.curb[1]); strip(rR, cR, (i) => vis[i] && i % 2 === 1, t.curb[1]);
    strip(rL, rR, (i) => vis[i] && (i >> 2) % 2 === 0, t.road);
    strip(rL, rR, (i) => vis[i] && (i >> 2) % 2 === 1, t.roadAlt);

    // start / finish checkers
    for (let c = 0; c < 8; c++) {
      for (let r = 0; r < 2; r++) {
        const l0 = -hw + c * (hw / 4), l1 = l0 + hw / 4, s0 = r * 0.25, s1 = s0 + 0.25;
        poly(ctx, [tp(t, s0, l0), tp(t, s1, l0), tp(t, s1, l1), tp(t, s0, l1)].map((p) => P(p.x, p.y)), (c + r) % 2 ? '#fff' : '#222');
      }
    }
  }

  function drawBoostPad(b) {
    const t = track, s0 = b.i, s1 = b.i + 1.5;
    const corners = [tp(t, s0, b.lat - b.hw), tp(t, s1, b.lat - b.hw), tp(t, s1, b.lat + b.hw), tp(t, s0, b.lat + b.hw)].map((p) => P(p.x, p.y));
    if (!corners.some((p) => onScreen(p))) return;
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 120);
    poly(ctx, corners, '#14306a', `rgba(79,240,255,${0.6 + pulse * 0.4})`, 2);
    const phase = (performance.now() / 500) % 1;
    ctx.lineWidth = 2.5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (let c = 0; c < 3; c++) {
      const s = s0 + ((c + phase) / 3) * 1.1;
      const a = P(...xy(tp(t, s, b.lat - b.hw * 0.7))), tip = P(...xy(tp(t, s + 0.35, b.lat))), z = P(...xy(tp(t, s, b.lat + b.hw * 0.7)));
      ctx.strokeStyle = c === 1 ? '#ffffff' : '#4ff0ff';
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(tip.x, tip.y); ctx.lineTo(z.x, z.y); ctx.stroke();
    }
  }
  const xy = (p) => [p.x, p.y];

  function drawPool(p) {
    const t = track, hw = t.width / 2 - 8;
    const L = [], R = [];
    for (let k = 0; k <= 6; k++) {
      const s = p.i + (k / 6) * POOL_LEN;
      L.push(P(...xy(tp(t, s, -hw)))); R.push(P(...xy(tp(t, s, hw))));
    }
    if (![...L, ...R].some((q) => onScreen(q))) return;
    const pts = [...L, ...R.reverse()];
    const now = performance.now();
    if (t.pool === 'water') {
      poly(ctx, pts, '#2f9fe0', '#1f6fb8', 2);
      for (let k = 0; k < 5; k++) {
        const q = P(...xy(tp(t, p.i + 0.4 + k * 0.5, Math.sin(now / 400 + k * 2) * hw * 0.6)));
        ellipse(ctx, q.x, q.y, 7, 2, 'rgba(255,255,255,.55)');
      }
    } else if (t.pool === 'snow') {
      poly(ctx, pts, '#ffffff', '#b9d0e0', 2);
      for (let k = 0; k < 6; k++) {
        const q = P(...xy(tp(t, p.i + 0.3 + (k % 3) * 0.9, (k < 3 ? -0.35 : 0.35) * hw)), 3);
        ellipse(ctx, q.x, q.y, 10, 4, '#eef6fc');
      }
    } else {
      const look = POOLS[t.pool];
      poly(ctx, pts, look.fill, look.edge, 2);
      for (let k = 0; k < 5; k++) {
        const q = P(...xy(tp(t, p.i + 0.4 + k * 0.5, Math.cos(now / 500 + k * 1.7) * hw * 0.6)));
        ellipse(ctx, q.x, q.y, 5 + Math.sin(now / 200 + k) * 2, 2.5, look.blob);
      }
    }
  }

  function drawRamp(r) {
    const t = track, hw = t.width / 2 - 2;
    const steps = 8;
    const Lg = [], Rg = [], Lt = [], Rt = [];
    for (let k = 0; k <= steps; k++) {
      const s = r.i + (k / steps) * RAMP_LEN, h = (k / steps) * RAMP_H;
      const l = tp(t, s, -hw), rr = tp(t, s, hw);
      Lg.push(P(l.x, l.y, 0)); Rg.push(P(rr.x, rr.y, 0));
      Lt.push(P(l.x, l.y, h)); Rt.push(P(rr.x, rr.y, h));
    }
    if (![...Lg, ...Rg].some((q) => onScreen(q))) return;
    const side = '#a0521e', front = '#c7652a';
    poly(ctx, [...Lg, ...Lt.slice().reverse()], side);
    poly(ctx, [...Rg, ...Rt.slice().reverse()], side);
    poly(ctx, [Lg[steps], Rg[steps], Rt[steps], Lt[steps]], front);
    for (let k = 0; k < steps; k++) {
      poly(ctx, [Lt[k], Lt[k + 1], Rt[k + 1], Rt[k]], k % 2 ? '#ff6a2b' : '#ffd23f');
    }
    poly(ctx, [...Lt, ...Rt.slice().reverse()], null, '#6a3410', 1);
  }

  function gumdropAt(x, y, r, col) {
    ellipse(ctx, x, y, r * 1.2, r * 0.55, 'rgba(0,0,0,.22)');
    ellipse(ctx, x, y - r * 0.3, r, r * 0.45, shade(col, 0.75));
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.ellipse(x, y - r * 0.3, r, r * 1.15, 0, Math.PI, 0); ctx.fill();
    ellipse(ctx, x - r * 0.35, y - r * 0.95, r * 0.25, r * 0.35, 'rgba(255,255,255,.7)');
    for (let k = 0; k < 4; k++) ctx.fillRect(x - r * 0.6 + k * r * 0.4, y - r * (0.5 + (k % 2) * 0.4), 1, 1);
  }
  function pumpkinAt(x, y, r) {
    ellipse(ctx, x, y, r * 1.4, r * 0.6, 'rgba(0,0,0,.25)');
    ellipse(ctx, x - r * 0.55, y - r * 0.8, r * 0.7, r * 0.85, '#e0701a');
    ellipse(ctx, x + r * 0.55, y - r * 0.8, r * 0.7, r * 0.85, '#e0701a');
    ellipse(ctx, x, y - r * 0.85, r * 0.75, r * 0.9, '#ff8a1f');
    ctx.fillStyle = '#3a7a2a'; ctx.fillRect(x - r * 0.12, y - r * 1.95, r * 0.24, r * 0.4);
    // a glowing jack-o'-lantern face
    ctx.fillStyle = '#ffe14f';
    poly(ctx, [{ x: x - r * 0.55, y: y - r * 0.95 }, { x: x - r * 0.2, y: y - r * 0.95 }, { x: x - r * 0.37, y: y - r * 1.25 }], '#ffe14f');
    poly(ctx, [{ x: x + r * 0.2, y: y - r * 0.95 }, { x: x + r * 0.55, y: y - r * 0.95 }, { x: x + r * 0.37, y: y - r * 1.25 }], '#ffe14f');
    ctx.beginPath(); ctx.ellipse(x, y - r * 0.6, r * 0.5, r * 0.22, 0, 0, Math.PI); ctx.fill();
  }

  function cactusAt(x, y, u) {
    ellipse(ctx, x, y, 9 * u, 4.5 * u, 'rgba(0,0,0,.2)');
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const limbs = () => {
      ctx.beginPath(); ctx.moveTo(x, y - 3 * u); ctx.lineTo(x, y - 40 * u);
      ctx.moveTo(x, y - 16 * u); ctx.lineTo(x - 11 * u, y - 16 * u); ctx.lineTo(x - 11 * u, y - 29 * u);
      ctx.moveTo(x, y - 21 * u); ctx.lineTo(x + 11 * u, y - 21 * u); ctx.lineTo(x + 11 * u, y - 34 * u); ctx.stroke();
    };
    ctx.strokeStyle = '#2f6a34'; ctx.lineWidth = 9 * u; limbs();
    ctx.strokeStyle = '#58a852'; ctx.lineWidth = 5.5 * u; limbs();
    ellipse(ctx, x, y - 45 * u, 3.4 * u, 2.6 * u, '#ff7ab8');
  }

  function drawHazard(h) {
    const H = HAZARDS[h.kind], g = ctx, u = S, r = h.r * S;
    const p = P(h.x, h.y), now = performance.now() / 1000;
    if (h.type === 'dropper') {
      if (h.z < 0) return;
      const q = P(h.x, h.y, h.z + 14), qx = q.x + h.z * 0.18;
      for (let i = 5; i > 0; i--) ellipse(g, qx + i * 2.4, q.y - i * 6, (9 - i) * u * 1.5, (9 - i) * u * 1.5, i % 2 ? 'rgba(255,138,46,.5)' : 'rgba(255,225,79,.45)');
      ellipse(g, qx, q.y, 15 * u, 14 * u, '#ff8a2e');
      ellipse(g, qx, q.y, 12 * u, 11 * u, '#5a3a2c');
      ellipse(g, qx - 4 * u, q.y - 3 * u, 3.4 * u, 3 * u, '#3a241a');
      ellipse(g, qx + 4 * u, q.y + 3 * u, 2.6 * u, 2.2 * u, '#3a241a');
      return;
    }
    if (h.type === 'twister') {
      ellipse(g, p.x, p.y, r * 1.3, r * 0.65, 'rgba(0,0,0,.2)');
      for (let i = 0; i < 9; i++) {
        const w = (7 + i * 3.6) * u, x = p.x + Math.sin(h.t * 3 + i * 0.6) * i * 0.7, y = p.y - (2 + i * 10) * u;
        g.globalAlpha = 0.5;
        ellipse(g, x, y, w, w * 0.42, H.cols[i % 2]);
        g.globalAlpha = 0.95;
        g.strokeStyle = i % 2 ? '#ffffff' : shade(H.cols[1], 0.8); g.lineWidth = 1.3;
        const a = h.t * 9 + i * 1.1;
        g.beginPath(); g.ellipse(x, y, w, w * 0.42, 0, a, a + 2.2); g.stroke();
      }
      g.globalAlpha = 1;
      return;
    }
    if (h.kind === 'cactus') { cactusAt(p.x, p.y, u * 1.1); return; }
    if (h.kind === 'gumdrop') { gumdropAt(p.x, p.y, r * 1.25, CANDY_COLS[h.n % CANDY_COLS.length]); return; }
    if (h.kind === 'scarecrow') {
      ellipse(g, p.x, p.y, 10 * u, 5 * u, 'rgba(0,0,0,.2)');
      g.fillStyle = '#8a5a3a'; g.fillRect(p.x - 1.5 * u, p.y - 34 * u, 3 * u, 34 * u); g.fillRect(p.x - 17 * u, p.y - 32 * u, 34 * u, 2.6 * u);
      g.fillStyle = '#3a7fd0'; g.fillRect(p.x - 6 * u, p.y - 20 * u, 12 * u, 8 * u);
      g.fillStyle = '#d0453a'; g.fillRect(p.x - 7 * u, p.y - 35 * u, 14 * u, 16 * u); g.fillRect(p.x - 14 * u, p.y - 34 * u, 28 * u, 6 * u);
      for (const sd of [-1, 1]) ellipse(g, p.x + sd * 16 * u, p.y - 31 * u, 3 * u, 3 * u, '#f0d060');
      ellipse(g, p.x, p.y - 42 * u, 7 * u, 7 * u, '#f0dca0');
      ellipse(g, p.x - 2.6 * u, p.y - 42 * u, 1.1 * u, 1.3 * u, '#222'); ellipse(g, p.x + 2.6 * u, p.y - 42 * u, 1.1 * u, 1.3 * u, '#222');
      poly(g, [{ x: p.x - u, y: p.y - 40.5 * u }, { x: p.x + u, y: p.y - 40.5 * u }, { x: p.x, y: p.y - 36.5 * u }], '#ff8a1e');
      ellipse(g, p.x, p.y - 47 * u, 11 * u, 3.4 * u, '#c89a4a');
      poly(g, [{ x: p.x - 6 * u, y: p.y - 47 * u }, { x: p.x + 6 * u, y: p.y - 47 * u }, { x: p.x, y: p.y - 57 * u }], '#d8b060');
      return;
    }
    if (h.kind === 'sandcastle') {
      const b = (cx, cy, s, z0, z1, top, a, c) => drawBox(g, P, [{ x: cx - s, y: cy - s }, { x: cx + s, y: cy - s }, { x: cx + s, y: cy + s }, { x: cx - s, y: cy + s }], z0, z1, top, a, c, 'rgba(90,60,20,.35)');
      groundShadow(h.x, h.y, 0, h.r * 1.4);
      b(h.x - 13, h.y - 13, 5, 0, 24, '#f6dca4', '#c89a58', '#dcb472');
      b(h.x, h.y, 14, 0, 14, '#f2d69a', '#c2944f', '#d8ae6a');
      b(h.x, h.y, 7, 14, 32, '#f6dca4', '#c89a58', '#dcb472');
      b(h.x + 13, h.y - 13, 5, 0, 24, '#f6dca4', '#c89a58', '#dcb472'); b(h.x - 13, h.y + 13, 5, 0, 24, '#f6dca4', '#c89a58', '#dcb472');
      b(h.x + 13, h.y + 13, 5, 0, 24, '#f6dca4', '#c89a58', '#dcb472');
      const f = P(h.x, h.y, 32);
      g.fillStyle = '#ffffff'; g.fillRect(f.x - 0.5, f.y - 9, 1, 9);
      poly(g, [{ x: f.x + 0.5, y: f.y - 9 }, { x: f.x + 8, y: f.y - 6.5 + Math.sin(now * 6) }, { x: f.x + 0.5, y: f.y - 4 }], '#ff5c5c');
      return;
    }
    // the rollers: a shadow on the road, then the thing itself, turning as it goes
    groundShadow(h.x, h.y, 0, h.r * 1.05 / (1 + h.z / 60), 0.25);
    const c = P(h.x, h.y, h.z + h.r);
    if (h.kind === 'crab') {
      const by = c.y + Math.sin(h.t * 16) * 0.8, red = '#e8452c';
      g.strokeStyle = '#b83018'; g.lineWidth = 1.6; g.lineCap = 'round';
      for (const sd of [-1, 1]) for (let l = 0; l < 3; l++) {
        const w = Math.sin(h.t * 16 + l * 2) * 1.5;
        g.beginPath(); g.moveTo(c.x + sd * r * 0.7, by + 1 + l); g.lineTo(c.x + sd * r * 1.45, by + 1 + l * 2); g.lineTo(c.x + sd * r * (1.5 + w * 0.06), by + r * 0.95 + w * 0.5); g.stroke();
      }
      for (const sd of [-1, 1]) {
        g.strokeStyle = red; g.lineWidth = 2.2; g.beginPath(); g.moveTo(c.x + sd * r * 0.8, by); g.lineTo(c.x + sd * r * 1.45, by - r * 0.6); g.stroke();
        ellipse(g, c.x + sd * r * 1.5, by - r * 0.9, r * 0.45, r * 0.4, red);
        poly(g, [{ x: c.x + sd * r * 1.5, y: by - r * 0.9 }, { x: c.x + sd * r * 1.25, y: by - r * 1.5 }, { x: c.x + sd * r * 1.75, y: by - r * 1.5 }], track.road);
      }
      ellipse(g, c.x, by, r * 1.15, r * 0.75, red);
      ellipse(g, c.x, by - r * 0.2, r * 0.8, r * 0.35, '#ff7350');
      for (const sd of [-1, 1]) {
        g.strokeStyle = red; g.lineWidth = 1.5; g.beginPath(); g.moveTo(c.x + sd * r * 0.35, by - r * 0.5); g.lineTo(c.x + sd * r * 0.4, by - r * 1.05); g.stroke();
        ellipse(g, c.x + sd * r * 0.4, by - r * 1.15, 2.2, 2.2, '#fff'); ellipse(g, c.x + sd * r * 0.4, by - r * 1.1, 1.1, 1.1, '#222');
      }
      return;
    }
    const lump = (n, wob, col) => { const pts = []; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, q = r * (1 - ((i * 7) % 3) * wob); pts.push({ x: Math.cos(a) * q, y: Math.sin(a) * q }); } poly(g, pts, col, 'rgba(0,0,0,.3)', 1); };
    g.save();
    g.translate(c.x, c.y);
    if (h.kind === 'haybale') ellipse(g, 3.5, -2.5, r, r, '#b08a3a'); // the far end of the bale
    g.rotate(h.rot);
    switch (h.kind) {
      case 'haybale':
        ellipse(g, 0, 0, r, r, '#f0d070');
        g.strokeStyle = '#b08a3a'; g.lineWidth = 1.2;
        g.beginPath(); for (let a = 0; a < 17; a += 0.4) g.lineTo(Math.cos(a) * r * a / 17.5, Math.sin(a) * r * a / 17.5); g.stroke();
        g.fillStyle = '#c0392b'; g.fillRect(-r, -0.9, r * 2, 1.8);
        break;
      case 'snowball':
        ellipse(g, 0, 0, r, r, '#ffffff'); g.strokeStyle = '#9fc0dc'; g.lineWidth = 1.2; g.stroke();
        ellipse(g, r * 0.45, r * 0.2, r * 0.25, r * 0.18, '#cfe2f2'); ellipse(g, -r * 0.4, r * 0.4, r * 0.2, r * 0.16, '#cfe2f2'); ellipse(g, -r * 0.1, -r * 0.55, r * 0.26, r * 0.16, '#cfe2f2');
        break;
      case 'gumball': {
        const col = CANDY_COLS[h.n % CANDY_COLS.length];
        ellipse(g, 0, 0, r, r, col); g.strokeStyle = shade(col, 0.6); g.lineWidth = 1.2; g.stroke();
        g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 2;
        for (let i = 0; i < 3; i++) { g.save(); g.rotate(i * 2.09); g.beginPath(); g.arc(r * 0.45, 0, r * 0.45, Math.PI, Math.PI * 1.9); g.stroke(); g.restore(); }
        break;
      }
      case 'asteroid':
        lump(9, 0.09, '#8a8094');
        ellipse(g, r * 0.35, -r * 0.2, r * 0.26, r * 0.22, '#5e5470'); ellipse(g, -r * 0.4, r * 0.25, r * 0.2, r * 0.17, '#5e5470'); ellipse(g, -r * 0.15, -r * 0.5, r * 0.14, r * 0.12, '#5e5470');
        break;
      case 'tumbleweed':
        ellipse(g, 0, 0, r, r, 'rgba(74,44,14,.6)');
        g.lineWidth = 1.5;
        for (let i = 0; i < 7; i++) { g.strokeStyle = i % 2 ? '#c08a3e' : '#f2cf86'; g.beginPath(); g.ellipse(0, 0, r * (1 - (i % 3) * 0.1), r * (0.3 + (i % 4) * 0.18), i * 0.9, 0, Math.PI * 2); g.stroke(); }
        break;
      case 'rollpumpkin': {
        ellipse(g, 0, 0, r, r * 0.92, '#e0701a'); ellipse(g, 0, 0, r * 0.5, r * 0.92, '#ff8a1f');
        g.fillStyle = '#3a7a2a'; g.fillRect(-1.2, -r * 1.2, 2.4, r * 0.35);
        for (const sd of [-1, 1]) poly(g, [{ x: sd * r * 0.55, y: -r * 0.05 }, { x: sd * r * 0.15, y: -r * 0.05 }, { x: sd * r * 0.35, y: -r * 0.42 }], '#ffe14f');
        g.fillStyle = '#ffe14f'; g.beginPath(); g.ellipse(0, r * 0.25, r * 0.5, r * 0.28, 0, 0, Math.PI); g.fill();
        break;
      }
      default: { // boulder
        const hot = track.theme === 'volcano';
        lump(10, 0.07, hot ? '#7a5a4c' : '#8a8a80');
        ellipse(g, -r * 0.25, -r * 0.3, r * 0.4, r * 0.28, hot ? '#94705e' : '#a8a89c');
        g.strokeStyle = hot ? '#ff6a2b' : '#5a5a52'; g.lineWidth = 1.4;
        g.beginPath(); g.moveTo(r * 0.1, -r * 0.7); g.lineTo(r * 0.3, 0); g.lineTo(0, r * 0.3); g.lineTo(r * 0.2, r * 0.7); g.stroke();
      }
    }
    g.restore();
    if (h.kind === 'gumball' || h.kind === 'snowball') ellipse(g, c.x - r * 0.35, c.y - r * 0.45, r * 0.24, r * 0.17, 'rgba(255,255,255,.85)');
  }
  // where a meteor is about to land
  function drawDropRing(h) {
    if (h.c < 1.4 || h.c >= 3) return;
    const p = P(h.x, h.y), pulse = 0.5 + 0.5 * Math.sin(h.t * 14), rx = h.r * S * (1 + pulse * 0.08);
    ellipse(ctx, p.x, p.y, rx, rx * 0.5, `rgba(255,92,46,${0.18 + pulse * 0.2})`);
    ctx.strokeStyle = `rgba(255,225,79,${0.55 + pulse * 0.45})`; ctx.lineWidth = 2.2; ctx.stroke();
  }

  function drawDecor(d, p) {
    const u = S * d.s, t = track;
    const shadowAt = (r) => ellipse(ctx, p.x, p.y, r * u, r * u * 0.5, 'rgba(0,0,0,.18)');
    switch (d.kind) {
      case 'palm': {
        shadowAt(12);
        ctx.strokeStyle = '#7a5228'; ctx.lineWidth = 4 * u; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.quadraticCurveTo(p.x + 7 * u, p.y - 22 * u, p.x + 3 * u, p.y - 40 * u); ctx.stroke();
        const tx = p.x + 3 * u, ty = p.y - 40 * u;
        ctx.fillStyle = '#2f8f45';
        for (let k = 0; k < 6; k++) {
          const ang = (k / 6) * Math.PI * 2 + 0.3;
          ctx.beginPath(); ctx.ellipse(tx + Math.cos(ang) * 9 * u, ty + Math.sin(ang) * 4 * u + 2 * u, 10 * u, 3.4 * u, ang, 0, Math.PI * 2); ctx.fill();
        }
        ellipse(ctx, tx, ty, 4 * u, 3 * u, '#3fae58');
        break;
      }
      case 'pine': {
        shadowAt(11);
        ctx.fillStyle = '#5a3a1a'; ctx.fillRect(p.x - 2 * u, p.y - 8 * u, 4 * u, 8 * u);
        for (let k = 0; k < 3; k++) {
          const by = p.y - 6 * u - k * 10 * u, w = (12 - k * 3) * u;
          poly(ctx, [{ x: p.x, y: by - 16 * u }, { x: p.x - w, y: by }, { x: p.x + w, y: by }], k % 2 ? '#2a7448' : '#1f5f3a');
        }
        poly(ctx, [{ x: p.x, y: p.y - 42 * u }, { x: p.x - 4 * u, y: p.y - 34 * u }, { x: p.x + 4 * u, y: p.y - 34 * u }], '#eaf6ff');
        break;
      }
      case 'chest': {
        const hw = 9 * d.s, hh = 6 * d.s;
        drawBox(ctx, P, [{ x: d.x - hw, y: d.y - hh }, { x: d.x + hw, y: d.y - hh }, { x: d.x + hw, y: d.y + hh }, { x: d.x - hw, y: d.y + hh }],
          0, 12 * d.s, '#a0662a', '#5a3a1a', '#7a4a1e', 'rgba(0,0,0,.3)');
        const a = P(d.x - hw, d.y + hh, 8 * d.s), b = P(d.x + hw, d.y + hh, 8 * d.s), c = P(d.x + hw, d.y - hh, 8 * d.s);
        ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.stroke();
        break;
      }
      case 'barrel': {
        shadowAt(8);
        ctx.fillStyle = '#8a5a2a'; ctx.fillRect(p.x - 6 * u, p.y - 16 * u, 12 * u, 16 * u);
        ellipse(ctx, p.x, p.y, 6 * u, 3 * u, '#8a5a2a');
        ellipse(ctx, p.x, p.y - 16 * u, 6 * u, 3 * u, '#a87038');
        ctx.fillStyle = '#5a3a1a'; ctx.fillRect(p.x - 6 * u, p.y - 11 * u, 12 * u, 1.5 * u); ctx.fillRect(p.x - 6 * u, p.y - 5 * u, 12 * u, 1.5 * u);
        break;
      }
      case 'umbrella': {
        shadowAt(14);
        ctx.strokeStyle = '#eee'; ctx.lineWidth = 1.5 * u;
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - 28 * u); ctx.stroke();
        for (let k = 0; k < 6; k++) {
          ctx.fillStyle = k % 2 ? '#fff' : '#ff4f6d';
          ctx.beginPath(); ctx.moveTo(p.x, p.y - 34 * u);
          ctx.ellipse(p.x, p.y - 28 * u, 16 * u, 6 * u, 0, Math.PI * (k / 6), Math.PI * ((k + 1) / 6), false);
          ctx.closePath(); ctx.fill();
        }
        ctx.fillStyle = '#ff4f6d';
        ctx.beginPath(); ctx.ellipse(p.x, p.y - 28 * u, 16 * u, 8 * u, 0, Math.PI, Math.PI * 2); ctx.fill();
        break;
      }
      case 'snowrock':
        shadowAt(10);
        ellipse(ctx, p.x, p.y - 4 * u, 10 * u, 6 * u, '#9fb0bd');
        ellipse(ctx, p.x - 1 * u, p.y - 7 * u, 7 * u, 4 * u, '#ffffff');
        break;
      case 'lavarock':
        shadowAt(10);
        ellipse(ctx, p.x, p.y - 4 * u, 10 * u, 7 * u, '#2b1a15');
        ctx.fillStyle = '#ff6a2b'; ctx.fillRect(p.x - 4 * u, p.y - 5 * u, 8 * u, 1.6 * u);
        break;
      case 'deadtree':
        shadowAt(8);
        ctx.strokeStyle = '#3a2a22'; ctx.lineWidth = 3 * u; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - 26 * u);
        ctx.moveTo(p.x, p.y - 14 * u); ctx.lineTo(p.x - 8 * u, p.y - 22 * u);
        ctx.moveTo(p.x, p.y - 18 * u); ctx.lineTo(p.x + 8 * u, p.y - 28 * u);
        ctx.stroke();
        break;
      case 'tree':
        shadowAt(13);
        ctx.fillStyle = '#6a4424'; ctx.fillRect(p.x - 2.5 * u, p.y - 14 * u, 5 * u, 14 * u);
        ellipse(ctx, p.x, p.y - 24 * u, 13 * u, 12 * u, t.theme === 'jungle' ? '#1f6f2a' : '#2f8f3a');
        ellipse(ctx, p.x - 3 * u, p.y - 28 * u, 7 * u, 6 * u, t.theme === 'jungle' ? '#2f8a38' : '#46b04e');
        break;
      case 'bush':
        shadowAt(11);
        ellipse(ctx, p.x - 5 * u, p.y - 5 * u, 8 * u, 6 * u, '#2a7a34');
        ellipse(ctx, p.x + 5 * u, p.y - 5 * u, 8 * u, 6 * u, '#2a7a34');
        ellipse(ctx, p.x, p.y - 9 * u, 8 * u, 7 * u, '#3a9a44');
        break;
      case 'flower':
        for (let k = 0; k < 3; k++) {
          const fx = p.x + (k - 1) * 6 * u, fy = p.y + (k % 2) * 3 * u;
          ctx.strokeStyle = '#2f7a2f'; ctx.lineWidth = 1.2 * u;
          ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx, fy - 7 * u); ctx.stroke();
          ellipse(ctx, fx, fy - 8 * u, 3 * u, 2.4 * u, ['#ff4f6d', '#ffd23f', '#ffffff', '#b06aff'][(Math.floor(d.x) + k) & 3]);
          ellipse(ctx, fx, fy - 8 * u, 1.1 * u, 1 * u, '#ffb300');
        }
        break;
      case 'hay':
        shadowAt(10);
        ellipse(ctx, p.x, p.y - 7 * u, 10 * u, 8 * u, '#e0b84a');
        ellipse(ctx, p.x + 4 * u, p.y - 7 * u, 5 * u, 6.5 * u, '#c99a30');
        ellipse(ctx, p.x + 4 * u, p.y - 7 * u, 2.5 * u, 3.2 * u, '#e8c860');
        break;
      case 'lollipop':
        shadowAt(8);
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2 * u;
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - 26 * u); ctx.stroke();
        ellipse(ctx, p.x, p.y - 34 * u, 10 * u, 10 * u, candyCol(d.x, d.y));
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2 * u;
        ctx.beginPath(); ctx.arc(p.x, p.y - 34 * u, 5 * u, 0, Math.PI * 1.5); ctx.stroke();
        break;
      case 'candycane': {
        shadowAt(7);
        ctx.lineCap = 'round'; ctx.lineWidth = 4 * u;
        const cane = () => { ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - 26 * u); ctx.arc(p.x + 6 * u, p.y - 26 * u, 6 * u, Math.PI, 0); };
        ctx.strokeStyle = '#ffffff'; cane(); ctx.stroke();
        ctx.strokeStyle = '#e0202a'; ctx.setLineDash([3 * u, 3 * u]); cane(); ctx.stroke(); ctx.setLineDash([]);
        break;
      }
      case 'gumdrop':
        gumdropAt(p.x, p.y, 8 * u, candyCol(d.x, d.y));
        break;
      case 'crater':
        ellipse(ctx, p.x, p.y, 17 * u, 8.5 * u, '#d4d2e2');
        ellipse(ctx, p.x + 1.5 * u, p.y + 0.8 * u, 13 * u, 6 * u, '#8e8aa0');
        ellipse(ctx, p.x + 2.5 * u, p.y + 1.6 * u, 9 * u, 3.6 * u, '#9e9ab0');
        break;
      case 'crystal': {
        shadowAt(9);
        const gem = (x, h, w) => {
          poly(ctx, [{ x, y: p.y - h }, { x: x + w, y: p.y - h * 0.3 }, { x, y: p.y }, { x: x - w, y: p.y - h * 0.3 }], '#c88aff');
          poly(ctx, [{ x, y: p.y - h }, { x: x + w, y: p.y - h * 0.3 }, { x, y: p.y }], '#8a4ae0');
        };
        gem(p.x + 6 * u, 16 * u, 4 * u); gem(p.x, 28 * u, 6 * u);
        break;
      }
      case 'moonrock':
        shadowAt(8);
        ellipse(ctx, p.x, p.y - 3 * u, 8 * u, 5 * u, '#6a667a');
        ellipse(ctx, p.x - 1.5 * u, p.y - 5 * u, 5 * u, 3 * u, '#8a869a');
        break;
      case 'cactus':
        cactusAt(p.x, p.y, u);
        break;
      case 'mesa': {
        // a stripy red rock
        shadowAt(20);
        const cols = ['#a8502c', '#c96a3c', '#a8502c', '#d98850'];
        cols.forEach((c, i) => { const y0 = p.y - i * 9 * u, a = (19 - i * 2.2) * u, b = (17.4 - i * 2.2) * u; poly(ctx, [{ x: p.x - a, y: y0 }, { x: p.x + a, y: y0 }, { x: p.x + b, y: y0 - 9.4 * u }, { x: p.x - b, y: y0 - 9.4 * u }], c); });
        ellipse(ctx, p.x, p.y - 36 * u, 11 * u, 3.4 * u, '#eaa468');
        break;
      }
      case 'skull':
        // an old cow skull in the sand
        shadowAt(8);
        ctx.strokeStyle = '#e8dcc0'; ctx.lineWidth = 2.4 * u; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(p.x - 12 * u, p.y - 13 * u); ctx.quadraticCurveTo(p.x - 9 * u, p.y - 8 * u, p.x, p.y - 8 * u); ctx.quadraticCurveTo(p.x + 9 * u, p.y - 8 * u, p.x + 12 * u, p.y - 13 * u); ctx.stroke();
        ellipse(ctx, p.x, p.y - 7 * u, 5 * u, 4.4 * u, '#fff6e0'); ellipse(ctx, p.x, p.y - 2.5 * u, 2.8 * u, 3.4 * u, '#fff6e0');
        ellipse(ctx, p.x - 2.2 * u, p.y - 7 * u, 1.3 * u, 1.5 * u, '#5a4030'); ellipse(ctx, p.x + 2.2 * u, p.y - 7 * u, 1.3 * u, 1.5 * u, '#5a4030');
        break;
      case 'grave':
        shadowAt(8);
        ctx.fillStyle = '#8a8698';
        ctx.beginPath(); ctx.moveTo(p.x - 6 * u, p.y); ctx.lineTo(p.x - 6 * u, p.y - 14 * u);
        ctx.arc(p.x, p.y - 14 * u, 6 * u, Math.PI, 0); ctx.lineTo(p.x + 6 * u, p.y); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#5e5a6c'; ctx.fillRect(p.x - 0.8 * u, p.y - 17 * u, 1.6 * u, 9 * u); ctx.fillRect(p.x - 3.5 * u, p.y - 14.5 * u, 7 * u, 1.6 * u);
        break;
      case 'pumpkin':
        pumpkinAt(p.x, p.y, 7 * u);
        break;
      case 'ghostie': {
        // a friendly little ghost bobbing about
        const now = performance.now() / 1000, bob = Math.sin(now * 2 + d.x) * 4 * u, gy = p.y - 22 * u + bob;
        ellipse(ctx, p.x, p.y, 7 * u, 3 * u, 'rgba(0,0,0,.18)');
        ctx.fillStyle = 'rgba(240,240,255,.85)';
        ctx.beginPath(); ctx.arc(p.x, gy, 8 * u, Math.PI, 0); ctx.lineTo(p.x + 8 * u, gy + 10 * u);
        for (let k = 3; k >= 0; k--) ctx.lineTo(p.x - 8 * u + k * (16 / 3) * u, gy + (k % 2 ? 7 : 10) * u);
        ctx.closePath(); ctx.fill();
        ellipse(ctx, p.x - 3 * u, gy - 1 * u, 1.4 * u, 2 * u, '#222');
        ellipse(ctx, p.x + 3 * u, gy - 1 * u, 1.4 * u, 2 * u, '#222');
        break;
      }
      default:
        shadowAt(8);
        ellipse(ctx, p.x, p.y - 3 * u, 8 * u, 5 * u, '#8a8a8a');
        ellipse(ctx, p.x - 1.5 * u, p.y - 5 * u, 5 * u, 3 * u, '#a8a8a8');
    }
  }

  function drawObstacle(o, p) {
    if (o.kind === 'gumdrop') { gumdropAt(p.x, p.y, o.r * S * 1.1, candyCol(o.x, o.y)); return; }
    if (o.kind === 'pumpkin') { pumpkinAt(p.x, p.y, o.r * S * 0.85); return; }
    if (o.kind === 'crate' || o.kind === 'hay') {
      const bc = o.kind === 'hay' ? ['#f0c850', '#b08a20', '#d0a838', '#8a6a10'] : ['#c08a44', '#7a4c1e', '#9a6630', '#5a3a1a'];
      const h = o.r * 0.8, fx = Math.cos(o.a), fy = Math.sin(o.a);
      const pt = (u, v) => ({ x: o.x + fx * u - fy * v, y: o.y + fy * u + fx * v });
      groundShadow(o.x, o.y, 0, o.r * 1.1);
      drawBox(ctx, P, [pt(-h, -h), pt(h, -h), pt(h, h), pt(-h, h)], 0, o.r * 1.4, bc[0], bc[1], bc[2], bc[3]);
      const a = P(...xy(pt(-h, -h)), o.r * 1.4), b = P(...xy(pt(h, h)), o.r * 1.4), c = P(...xy(pt(h, -h)), o.r * 1.4), d = P(...xy(pt(-h, h)), o.r * 1.4);
      ctx.strokeStyle = bc[1]; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.moveTo(c.x, c.y); ctx.lineTo(d.x, d.y); ctx.stroke();
    } else {
      const r = o.r * S, rc = track.rockCols || (track.theme === 'jungle' ? ['#4a4a44', '#7a7a70'] : ['#2b1a15', '#6a4a3a']);
      ellipse(ctx, p.x, p.y, r * 1.2, r * 0.6, 'rgba(0,0,0,.25)');
      ellipse(ctx, p.x, p.y - r * 0.6, r * 1.05, r * 0.85, rc[0]);
      ellipse(ctx, p.x - r * 0.3, p.y - r * 0.95, r * 0.5, r * 0.35, rc[1]);
    }
  }

  function drawVolcano(v) {
    const b = P(v.x, v.y, 0), rx = v.r * S, ry = rx * 0.5, hz = v.r * 0.75 * S, tr = 0.32;
    ellipse(ctx, b.x, b.y, rx * 1.05, ry * 1.05, '#2a1712');
    ctx.fillStyle = '#4e2e25';
    ctx.beginPath();
    ctx.moveTo(b.x - rx, b.y); ctx.lineTo(b.x - rx * tr, b.y - hz); ctx.lineTo(b.x + rx * tr, b.y - hz); ctx.lineTo(b.x + rx, b.y);
    ctx.ellipse(b.x, b.y, rx, ry, 0, 0, Math.PI);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,.25)';
    ctx.beginPath();
    ctx.moveTo(b.x, b.y - hz); ctx.lineTo(b.x + rx * tr, b.y - hz); ctx.lineTo(b.x + rx, b.y);
    ctx.ellipse(b.x, b.y, rx, ry, 0, 0, Math.PI / 2); ctx.closePath(); ctx.fill();
    // lava running down
    ctx.strokeStyle = '#ff6a2b'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(b.x - rx * 0.1, b.y - hz); ctx.quadraticCurveTo(b.x - rx * 0.3, b.y - hz * 0.5, b.x - rx * 0.45, b.y + ry * 0.4);
    ctx.moveTo(b.x + rx * 0.12, b.y - hz); ctx.quadraticCurveTo(b.x + rx * 0.2, b.y - hz * 0.4, b.x + rx * 0.3, b.y + ry * 0.6);
    ctx.stroke();
    ellipse(ctx, b.x, b.y - hz, rx * tr, ry * tr, '#ff6a2b');
    ellipse(ctx, b.x, b.y - hz, rx * tr * 0.6 + Math.sin(performance.now() / 220) * 1.5, ry * tr * 0.6, '#ffd23f');
    const now = performance.now() / 1000;
    for (let k = 0; k < 4; k++) {
      const ph = (now * 0.4 + k / 4) % 1;
      ellipse(ctx, b.x + Math.sin(ph * 6 + k) * 8, b.y - hz - ph * 70, 6 + ph * 14, 4 + ph * 9, `rgba(90,80,80,${0.5 * (1 - ph)})`);
    }
  }

  function drawCoin(c, p) {
    const wob = Math.abs(Math.cos(performance.now() / 300 + c.x * 0.01));
    groundShadow(c.x, c.y, 0, 7, 0.15);
    const q = P(c.x, c.y, c.z + 12);
    ellipse(ctx, q.x, q.y, 6 * wob + 1.5, 6, '#a86800');
    ellipse(ctx, q.x, q.y, 4.6 * wob + 1, 4.6, '#ffd23f');
    if (wob > 0.55) {
      ellipse(ctx, q.x - 2, q.y - 2, 1.2, 1.2, '#a86800');
      ellipse(ctx, q.x + 2, q.y - 2, 1.2, 1.2, '#a86800');
      ellipse(ctx, q.x, q.y + 0.6, 1.3, 1.3, '#a86800');
    }
  }

  function drawNitro(q) {
    groundShadow(q.x, q.y, 0, 9, 0.2);
    const bob = Math.sin(performance.now() / 250 + q.i) * 3;
    const p = P(q.x, q.y, 14 + bob);
    ctx.save();
    ctx.shadowColor = '#4ff0ff'; ctx.shadowBlur = 10;
    ctx.fillStyle = '#1f6fe0'; ctx.fillRect(p.x - 4.5, p.y - 8, 9, 14);
    ctx.restore();
    ctx.fillStyle = '#e03a3a'; ctx.fillRect(p.x - 2.5, p.y - 11, 5, 3);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 8px monospace'; ctx.textAlign = 'center';
    ctx.fillText('N', p.x, p.y + 3);
  }

  function drawSprites() {
    const list = [];
    const t = track;
    for (const d of t.decor) { const p = P(d.x, d.y); if (onScreen(p)) list.push({ d: d.x + d.y, f: () => drawDecor(d, p) }); }
    for (const o of t.obstacles) { if (o.kind === 'ice') continue; const p = P(o.x, o.y); if (onScreen(p)) list.push({ d: o.x + o.y, f: () => drawObstacle(o, p) }); }
    for (const c of t.coins) { if (c.taken) continue; const p = P(c.x, c.y, c.z); if (onScreen(p)) list.push({ d: c.x + c.y, f: () => drawCoin(c, p) }); }
    for (const q of t.nitros) { if (q.respawn > 0) continue; const p = P(q.x, q.y); if (onScreen(p)) list.push({ d: q.x + q.y, f: () => drawNitro(q) }); }
    for (const h of t.hazards) { const p = P(h.x, h.y); if (onScreen(p, h.type === 'dropper' ? 200 : 60)) list.push({ d: h.x + h.y, f: () => drawHazard(h) }); }
    if (t.volcano) list.push({ d: t.volcano.x + t.volcano.y, f: () => drawVolcano(t.volcano) });
    for (const b of race.bombs) {
      if (b.warn <= 0) continue;
      list.push({ d: b.x + b.y, f: () => {
        const p = P(b.x, b.y, b.warn * 480);
        ctx.save(); ctx.shadowColor = '#ff6a2b'; ctx.shadowBlur = 10;
        ellipse(ctx, p.x, p.y, 6, 6, '#2b1a15');
        ctx.restore();
        ellipse(ctx, p.x - 1.5, p.y - 1.5, 2, 2, '#ff6a2b');
      } });
    }
    if (ghost.visible) list.push({ d: ghost.x + ghost.y, f: () => drawIsoKart(ctx, P, ghost.x, ghost.y, ghost.z, ghost.a, GHOST_LOOK, 0.35) });
    const me = playerLook();
    for (const k of karts) {
      const p = P(k.x, k.y, k.z);
      if (!onScreen(p, 80)) continue;
      const blink = k.bump > 0 && Math.floor(performance.now() / 70) % 2 === 0;
      list.push({ d: k.x + k.y, f: () => drawIsoKart(ctx, P, k.x, k.y, k.z, k.a + (k.spin > 0 ? k.spin / SPIN_T * Math.PI * 2 : 0) + (k.twist ? k.twist.t * 13 : 0), k === kart ? me : k.look, blink ? 0.45 : 1, k) });
    }
    list.sort((a, b) => a.d - b.d);
    for (const s of list) s.f();
  }

  function drawWorld() {
    const t = track;
    drawGround();
    drawRoad();
    // (on top of the road: it used to be hidden under it)
    for (const o of t.obstacles) {
      if (o.kind !== 'ice') continue;
      const p = P(o.x, o.y);
      if (!onScreen(p)) continue;
      ellipse(ctx, p.x, p.y, o.r * S, o.r * S * 0.5, 'rgba(180,235,255,.7)');
      ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 1; ctx.stroke();
    }
    for (const h of t.hazards) if (h.type === 'dropper') drawDropRing(h);
    t.boosts.forEach(drawBoostPad);
    t.pools.forEach(drawPool);
    t.ramps.forEach(drawRamp);
    for (const b of race.bombs) {
      const p = P(b.x, b.y);
      const rx = b.r * S, ry = rx * 0.5;
      if (b.warn > 0) {
        const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 70);
        ellipse(ctx, p.x, p.y, rx, ry, `rgba(255,106,43,${0.15 + pulse * 0.15})`);
        ctx.strokeStyle = `rgba(255,80,40,${0.5 + pulse * 0.5})`; ctx.lineWidth = 2; ctx.stroke();
      } else if (b.blast > 0) {
        const k = b.blast / 0.45;
        ellipse(ctx, p.x, p.y, rx * (1.2 - k * 0.2), ry * (1.2 - k * 0.2), `rgba(255,${Math.round(120 + 100 * k)},40,${k})`);
      }
    }
    // shadows on whatever is under the kart (the ramp, or the ground)
    for (const k of karts) groundShadow(k.x, k.y, k.groundZ, 17 / (1 + Math.max(0, k.z - k.groundZ) / 90), 0.28);
    if (ghost.visible) groundShadow(ghost.x, ghost.y, 0, 15, 0.1);
    drawSprites();
    for (const p of particles) {
      const q = P(p.x, p.y, p.z);
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.col;
      ctx.fillRect(q.x - p.size / 2, q.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center';
    ctx.font = 'bold 11px monospace';
    for (const p of popups) {
      const q = P(p.x, p.y, p.z + 20);
      ctx.globalAlpha = Math.min(1, p.life * 2);
      ctx.fillStyle = '#000'; ctx.fillText(p.text, q.x + 1, q.y + 1);
      ctx.fillStyle = p.col; ctx.fillText(p.text, q.x, q.y);
    }
    ctx.globalAlpha = 1;
  }

  // ---------- HUD ----------
  function buildMinimap(t) {
    const raw = t.center.map((c) => ({ x: (c.x - c.y) * C, y: (c.x + c.y) * C * 0.5 }));
    const minX = Math.min(...raw.map((p) => p.x)), maxX = Math.max(...raw.map((p) => p.x));
    const minY = Math.min(...raw.map((p) => p.y)), maxY = Math.max(...raw.map((p) => p.y));
    const bw = 76, bh = 46, bx = W - 8 - bw, by = 54;
    const s = Math.min(bw / (maxX - minX), bh / (maxY - minY));
    const ox = bx + (bw - (maxX - minX) * s) / 2, oy = by + (bh - (maxY - minY) * s) / 2;
    const map = (x, y) => ({ x: ox + ((x - y) * C - minX) * s, y: oy + ((x + y) * C * 0.5 - minY) * s });
    return { map, pts: t.center.map((c) => map(c.x, c.y)), box: [bx - 4, by - 4, bw + 8, bh + 8] };
  }

  function drawMinimap() {
    const mm = minimap;
    ctx.fillStyle = 'rgba(10,6,24,.45)';
    ctx.fillRect(...mm.box);
    ctx.lineJoin = 'round';
    ctx.beginPath(); mm.pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.closePath();
    ctx.strokeStyle = '#000'; ctx.lineWidth = 4; ctx.stroke();
    ctx.strokeStyle = '#e6eef5'; ctx.lineWidth = 2; ctx.stroke();
    const st = mm.pts[0];
    ctx.fillStyle = '#ffe14f'; ctx.fillRect(st.x - 1.5, st.y - 1.5, 3, 3);
    for (const r of rivals) { const p = mm.map(r.x, r.y); ellipse(ctx, p.x, p.y, 2.4, 2.4, r.look.body); }
    const p = mm.map(kart.x, kart.y);
    ellipse(ctx, p.x, p.y, 3.4, 3.4, '#fff');
    ellipse(ctx, p.x, p.y, 2.4, 2.4, playerLook().body);
  }

  function drawHUD() {
    ctx.save();
    ctx.shadowColor = '#000'; ctx.shadowBlur = 4;
    ctx.textAlign = 'left';
    ctx.font = 'bold 12px monospace';
    ctx.fillStyle = '#fff';
    ctx.fillText(`LAP ${Math.max(1, Math.min(LAPS, kart.lap))}/${LAPS}`, 10, 20);
    ctx.font = 'bold 14px monospace';
    ctx.fillStyle = '#ffe14f';
    ctx.fillText(fmtTime(kart.done ? kart.finishTime : race.time), 10, 38);
    ctx.font = '9px monospace';
    ctx.fillStyle = '#4ff0ff';
    ctx.fillText('BEST ' + fmtTime(save.bestTimes[track.id]), 10, 51);

    // nitro cans
    ctx.fillStyle = '#fff'; ctx.fillText('NITRO', 10, 66);
    for (let i = 0; i < NITRO_MAX; i++) {
      const x = 44 + i * 11, full = i < kart.nitro;
      ctx.fillStyle = full ? '#1f6fe0' : 'rgba(255,255,255,.18)';
      ctx.fillRect(x, 57, 8, 11);
      ctx.fillStyle = full ? '#e03a3a' : 'rgba(255,255,255,.18)';
      ctx.fillRect(x + 2, 55, 4, 2);
    }

    // coins + place
    ctx.textAlign = 'right';
    ctx.font = 'bold 13px monospace';
    ctx.fillStyle = '#ffd23f';
    ctx.fillText('* ' + race.coinsGot, W - 10, 20);
    if (raceMode === 'time') {
      // best time mode: no places, just your lap times
      ctx.font = '9px monospace'; ctx.fillStyle = '#fff';
      ctx.fillText('LAST LAP', W - 10, 32);
      ctx.font = 'bold 12px monospace'; ctx.fillStyle = '#4fff8f';
      ctx.fillText(race.lapTimes.length ? fmtTime(race.lapTimes[race.lapTimes.length - 1]) : '--:--.--', W - 10, 45);
    } else {
      const place = kart.done ? race.order.indexOf(kart) + 1 : livePlace();
      ctx.font = 'bold 20px monospace';
      ctx.fillStyle = PLACE_COLORS[place - 1];
      ctx.fillText(PLACE_NAMES[place - 1], W - 26, 43);
      ctx.font = '9px monospace'; ctx.fillStyle = '#fff';
      ctx.fillText('/4', W - 10, 43);
    }
    if (raceMode !== 'race') {
      ctx.textAlign = 'left';
      ctx.font = 'bold 9px monospace'; ctx.fillStyle = '#ff9fe8';
      ctx.fillText(raceMode === 'time' ? 'BEST TIME MODE' : `${gp.cup.name}  RACE ${gp.round + 1}/${gp.cup.tracks.length}`, 10, 82);
    }

    // speedometer
    ctx.textAlign = 'center';
    ctx.font = '9px monospace';
    ctx.fillStyle = kart.boost > 0 ? '#4ff0ff' : kart.onRoad ? '#fff' : '#ff8f4f';
    ctx.fillText(kart.boost > 0 ? 'BOOST! ' + Math.round(kart.speed) + ' KPH' : kart.onRoad ? Math.round(kart.speed) + ' KPH' : 'OFF ROAD!', W / 2, H - 8);
    ctx.restore();
    drawMinimap();
  }

  function bigText(text, color, y = H / 2 + 14, size = 48) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = `bold ${size}px monospace`;
    ctx.fillStyle = color;
    ctx.shadowColor = color; ctx.shadowBlur = 14;
    ctx.fillText(text, W / 2, y);
    ctx.restore();
  }

  function render() {
    if (!track) return;
    ctx.save();
    if (shake > 0) ctx.translate((Math.random() - 0.5) * shake * 20, (Math.random() - 0.5) * shake * 20);
    drawWorld();
    ctx.restore();
    drawHUD();
    if (race.state === 'countdown') {
      const n = Math.ceil(race.countdown);
      bigText(n > 0 ? String(n) : 'GO!', n > 0 ? '#ffe14f' : '#4fff8f');
      bigText(screenSteering() ? 'POINT WHERE YOU WANT TO GO!' : 'LEFT AND RIGHT TURN YOUR KART', '#ffffff', H - 28, 13);
    } else if (race.state === 'racing' && race.time < 0.8) {
      bigText('GO!', '#4fff8f');
    } else if (race.state === 'finish' && race.result) {
      const pl = race.result.place;
      if (raceMode === 'time') bigText(race.result.isBest ? 'NEW BEST!' : 'FINISHED!', race.result.isBest ? '#ffd23f' : '#4ff0ff', H / 2, 36);
      else bigText(PLACE_NAMES[pl - 1] + ' PLACE!', PLACE_COLORS[pl - 1], H / 2, 36);
    }
    if (race.wrongWay > 0.8 && race.state === 'racing') {
      bigText('WRONG WAY! TURN AROUND', '#ff6a6a', H / 2 + 40, 16);
    }
  }

  // ---------- Screens / UI ----------
  const el = (id) => document.getElementById(id);
  const SCREENS = ['home', 'garage', 'tracks', 'race', 'results', 'build'];
  function show(name) {
    screen = name;
    pad.show(name === 'race');
    document.body.classList.toggle('racing', name === 'race');
    SCREENS.forEach((s) => el('screen-' + s).classList.toggle('active', s === name));
    document.querySelectorAll('.coin-count').forEach((c) => { c.textContent = save.coins; });
    if (name === 'race') { demo = false; return; }
    // a live race runs behind every menu (on the track you just raced, after a race)
    if (!demo) startDemo(name === 'results' ? realTrack : null);
    if (name === 'home') renderHome();
    if (name === 'tracks') renderTrackCards();
    if (name === 'garage') renderGarage();
    if (name === 'build') { renderBuild(); grid.focus({ preventScroll: true }); return; }
    focusFirst();
  }
  function focusFirst() {
    const list = navTargets();
    const first = list.find((f) => f.classList.contains('selected') && MickleCarousel.of(f)) ||
      list.find((f) => f.classList.contains('tile') && f.classList.contains('on')) ||
      list.find((f) => f.classList.contains('primary')) || list[0];
    if (first) {
      first.focus({ preventScroll: true });
      if (first.closest('.grid')) first.scrollIntoView({ block: 'nearest' });
    }
  }

  // ---- kart pictures for the menus ----
  // canvases are laid out in 120-unit-wide space, whatever their real pixel size
  function drawPreview(c, look, opts = {}) {
    const g = c.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, c.width, c.height);
    const s = c.width / 120, k = opts.k || 1.45, heading = opts.heading ?? Math.PI * 0.32;
    g.setTransform(s, 0, 0, s, 0, 0);
    const cx = 60, cy = (c.height / s) * 0.77;
    const pj = (x, y, z) => ({ x: cx + (x - y) * C * k, y: cy + (x + y) * C * k * 0.5 - z * k });
    pj.k = k;
    g.fillStyle = 'rgba(0,0,0,.35)';
    g.beginPath(); g.ellipse(cx, cy, 18 * k, 7.6 * k, 0, 0, Math.PI * 2); g.fill();
    drawIsoKart(g, pj, 0, 0, opts.z || 0, heading, look, 1, opts.pose || REST_POSE);
  }
  function itemPreview(skinId, hatId, driverId) {
    const c = document.createElement('canvas');
    c.width = 240; c.height = 192;
    drawPreview(c, playerLook(skinId, hatId, driverId));
    return c;
  }

  function trackThumb(t) {
    const c = document.createElement('canvas');
    c.width = 160; c.height = 100;
    const g = c.getContext('2d');
    // the same angled view as the race, squeezed onto the card
    const raw = t.center.map((p) => ({ x: (p.x - p.y) * C, y: (p.x + p.y) * C * 0.5 }));
    const minX = Math.min(...raw.map((p) => p.x)), maxX = Math.max(...raw.map((p) => p.x));
    const minY = Math.min(...raw.map((p) => p.y)), maxY = Math.max(...raw.map((p) => p.y));
    const pad = 14;
    const s = Math.min((c.width - pad * 2) / (maxX - minX), (c.height - pad * 2) / (maxY - minY));
    const ox = (c.width - (maxX - minX) * s) / 2, oy = (c.height - (maxY - minY) * s) / 2;
    const Pm = (x, y, z = 0) => ({ x: ox + ((x - y) * C - minX) * s, y: oy + ((x + y) * C * 0.5 - minY) * s - z * s });

    g.fillStyle = t.outer ? t.outer[0] : t.sea ? '#2f9fd8' : t.theme === 'volcano' ? '#2a1712' : t.ground;
    g.fillRect(0, 0, c.width, c.height);
    const b = t.bounds, m = 200;
    poly(g, [Pm(b.minX - m, b.minY - m), Pm(b.maxX + m, b.minY - m), Pm(b.maxX + m, b.maxY + m), Pm(b.minX - m, b.maxY + m)], t.theme === 'snowbeach' ? '#f2f7fb' : t.ground);
    if (t.volcano) {
      const v = Pm(t.volcano.x, t.volcano.y);
      g.fillStyle = '#3a221c';
      g.beginPath(); g.ellipse(v.x, v.y, t.volcano.r * s, t.volcano.r * s * 0.5, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ff6a2b';
      g.beginPath(); g.ellipse(v.x, v.y - 8, t.volcano.r * s * 0.35, t.volcano.r * s * 0.18, 0, 0, Math.PI * 2); g.fill();
    }
    g.lineJoin = 'round'; g.lineCap = 'round';
    g.beginPath();
    t.center.forEach((pt, i) => { const p = Pm(pt.x, pt.y); i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y); });
    g.closePath();
    g.strokeStyle = t.roadEdge; g.lineWidth = t.width * s * 0.8 + 3; g.stroke();
    g.strokeStyle = t.road; g.lineWidth = t.width * s * 0.8; g.stroke();
    for (const r of t.ramps) { const p = tp(t, r.i + 1, 0), q = Pm(p.x, p.y); g.fillStyle = '#ffd23f'; g.fillRect(q.x - 2.5, q.y - 2.5, 5, 5); }
    for (const bo of t.boosts) { const p = tp(t, bo.i, bo.lat), q = Pm(p.x, p.y); g.fillStyle = '#4ff0ff'; g.fillRect(q.x - 2, q.y - 2, 4, 4); }
    const st = Pm(t.center[0].x, t.center[0].y);
    g.fillStyle = '#fff'; g.fillRect(st.x - 3, st.y - 3, 6, 6);
    g.fillStyle = '#222'; g.fillRect(st.x - 3, st.y - 3, 3, 3); g.fillRect(st.x, st.y, 3, 3);
    return c;
  }
  // ---- how to play: its own page over everything (a race underneath waits) ----
  let howtoOpen = false;
  function openHowto() {
    ensureAudio();
    if (window.MickleMenu) MickleMenu.close();
    howtoOpen = true;
    el('howto').hidden = false;
    el('btn-howto-close').focus({ preventScroll: true });
  }
  function closeHowto() {
    if (!howtoOpen) return;
    howtoOpen = false;
    el('howto').hidden = true;
    if (screen !== 'race') focusFirst();
  }
  el('btn-howto').addEventListener('click', openHowto);
  el('btn-home-howto').addEventListener('click', openHowto);
  el('btn-howto-close').addEventListener('click', closeHowto);

  // ---- home ----
  function renderHome() {
    el('driver-name').textContent = driverOf(save.driver).name;
    drawPreview(el('driver-chip-cv'), playerLook(), { k: 1.6 });
    const won = CUPS.filter((c) => save.trophies[c.id]).length;
    el('gp-sub').textContent = won ? `${won} OF ${CUPS.length} TROPHIES WON` : '4 races. Win a trophy!';
    const bests = tracks.filter((t) => save.bestTimes[t.id] != null).length;
    el('time-sub').textContent = bests ? `${bests} OF ${tracks.length} TRACKS TIMED` : 'Just you and your ghost';
  }
  el('btn-steer').addEventListener('click', () => { ensureAudio(); setSteer(screenSteering() ? 'kart' : 'screen'); });
  el('btn-home-steer').addEventListener('click', () => { ensureAudio(); setSteer(screenSteering() ? 'kart' : 'screen'); beep(660, 0.07, 'triangle', 0.1); });
  // pick a mode: choose driver, paint and hat (three steps), then the track
  const pickMode = (m) => { ensureAudio(); menuMode = m; garageStep = 0; garageThen = 'tracks'; show('garage'); };
  el('mode-race').addEventListener('click', () => pickMode('race'));
  el('mode-gp').addEventListener('click', () => pickMode('gp'));
  el('mode-time').addEventListener('click', () => pickMode('time'));
  el('btn-garage').addEventListener('click', () => { ensureAudio(); garageStep = 0; garageThen = 'home'; show('garage'); });
  el('btn-driver').addEventListener('click', () => { ensureAudio(); garageStep = 0; garageThen = 'home'; show('garage'); });

  // ---- garage: DRIVER -> PAINT -> HAT ----
  const STEPS = [
    { kind: 'driver', title: 'CHOOSE YOUR DRIVER', items: () => DRIVERS.map((d) => ({ ...d, cost: 0 })) },
    { kind: 'skin', title: 'CHOOSE YOUR PAINT', items: () => SKINS },
    { kind: 'hat', title: 'CHOOSE YOUR HAT', items: () => HATS },
  ];
  let garageStep = 0, garageThen = 'home';
  function renderGarage() {
    const step = STEPS[garageStep];
    el('garage-title').textContent = step.title;
    document.querySelectorAll('.stepper li').forEach((li, i) => {
      li.classList.toggle('on', i === garageStep);
      li.classList.toggle('done', i < garageStep);
    });
    const grid = el('picker-grid');
    grid.innerHTML = '';
    grid.dataset.kind = step.kind;
    for (const item of step.items()) grid.appendChild(makeTile(item, step.kind));
    updateShowroomText();
    const last = garageStep === STEPS.length - 1;
    el('btn-garage-next').textContent = !last ? 'NEXT' : garageThen === 'tracks' ? (menuMode === 'gp' ? 'PICK A CUP' : 'PICK A TRACK') : 'DONE';
    el('btn-garage-back').textContent = garageStep === 0 ? 'BACK' : 'BACK';
  }
  function updateShowroomText() {
    el('show-name').textContent = driverOf(save.driver).name;
    const skin = SKINS.find((s) => s.id === save.skin) || SKINS[0], hat = HATS.find((h) => h.id === save.hat) || HATS[0];
    el('show-sub').textContent = `${skin.name} PAINT  ·  ${hat.name}`;
  }
  function makeTile(item, kind) {
    const unlocked = isUnlocked(item), on = save[kind] === item.id;
    const b = document.createElement('button');
    b.className = 'tile' + (on ? ' on' : '') + (unlocked ? '' : ' locked');
    b.appendChild(itemPreview(kind === 'skin' ? item.id : save.skin, kind === 'hat' ? item.id : save.hat, kind === 'driver' ? item.id : save.driver));
    const name = document.createElement('span');
    name.className = 't-name'; name.textContent = item.name;
    const tag = document.createElement('span');
    tag.className = 't-tag';
    if (!unlocked) tag.innerHTML = `<i class="coin"></i>${item.cost}`;
    else tag.textContent = on ? '✓ PICKED' : item.cost ? 'UNLOCKED' : ' ';
    b.append(name, tag);
    b.addEventListener('click', () => {
      ensureAudio();
      if (!unlocked) {
        // not enough coins yet: a little "nope" wiggle
        b.classList.remove('nope'); void b.offsetWidth; b.classList.add('nope');
        beep(160, 0.12, 'square', 0.08);
        return;
      }
      if (on) { garageNext(); return; } // tapping your pick again moves on
      save[kind] = item.id; writeSave(); sfxCoin();
      showroomHop = performance.now();
      const idx = [...b.parentNode.children].indexOf(b);
      renderGarage();
      el('picker-grid').children[idx].focus({ preventScroll: true });
    });
    return b;
  }
  function garageNext() {
    ensureAudio();
    if (garageStep < STEPS.length - 1) { garageStep++; renderGarage(); focusFirst(); return; }
    show(garageThen);
  }
  function garageBack() {
    if (garageStep > 0) { garageStep--; renderGarage(); focusFirst(); return; }
    show('home');
  }
  el('btn-garage-next').addEventListener('click', garageNext);
  el('btn-garage-back').addEventListener('click', garageBack);

  // the big turntable in the garage
  let showroomHop = 0;
  function drawShowroom(now) {
    const c = el('showroom'), dpr = window.devicePixelRatio || 1;
    const w = Math.round(c.clientWidth * dpr), h = Math.round(c.clientHeight * dpr);
    if (!w || !h) return;
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const g = c.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, w, h);
    const s = Math.min(w / 120, h / 100);
    g.setTransform(s, 0, 0, s, (w - 120 * s) / 2, (h - 100 * s) / 2);
    const t = now / 1000, cx = 60, cy = 70, k = 1.3;
    const glow = g.createRadialGradient(cx, cy, 2, cx, cy, 52);
    glow.addColorStop(0, 'rgba(255,79,216,.5)'); glow.addColorStop(1, 'rgba(255,79,216,0)');
    g.fillStyle = glow; g.beginPath(); g.ellipse(cx, cy, 56, 24, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#140c34'; g.beginPath(); g.ellipse(cx, cy + 3, 40, 15, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#2a1f5a'; g.beginPath(); g.ellipse(cx, cy, 40, 15, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(79,240,255,.85)'; g.lineWidth = 0.8; g.stroke();
    for (let i = 0; i < 12; i++) {
      const a = t * 0.7 + (i / 12) * Math.PI * 2;
      g.fillStyle = i % 3 ? 'rgba(79,240,255,.35)' : 'rgba(255,225,79,.9)';
      g.fillRect(cx + Math.cos(a) * 37 - 0.7, cy + Math.sin(a) * 13.5 - 0.7, 1.4, 1.4);
    }
    // a happy hop when you pick something
    const since = (now - showroomHop) / 1000, hop = since < 0.7 ? Math.sin((since / 0.7) * Math.PI) : 0;
    const pose = { ...REST_POSE, sq: 1 + Math.sin(t * 4) * 0.02 - (since < 0.12 ? 0.15 : 0), arms: hop > 0.2 ? 1 : 0, lean: -hop * 0.6, drop: hop * 2 };
    const pj = (x, y, z) => ({ x: cx + (x - y) * C * k, y: cy + (x + y) * C * k * 0.5 - z * k });
    pj.k = k;
    g.fillStyle = 'rgba(0,0,0,.35)';
    g.beginPath(); g.ellipse(cx, cy, 22 * (1 - hop * 0.3), 9 * (1 - hop * 0.3), 0, 0, Math.PI * 2); g.fill();
    drawIsoKart(g, pj, 0, 0, hop * 14, t * 0.7, playerLook(), 1, pose);
  }

  // ---- track / cup select ----
  const pressCardButton = (i, card) => {
    const btn = card.querySelector('button');
    if (btn && !btn.disabled) { ensureAudio(); btn.click(); }
  };
  // the race behind the menu switches to whichever track you're looking at
  let previewTimer = 0;
  const trackShelf = MickleCarousel.create(el('track-cards'), {
    onActivate: pressCardButton,
    onSelect(i) {
      clearTimeout(previewTimer);
      previewTimer = setTimeout(() => {
        if (screen !== 'tracks') return;
        const t = menuMode === 'gp' ? (CUPS[i] && trackById(CUPS[i].tracks[0])) : pickList()[i];
        if (t && t !== track) startDemo(t);
      }, 350);
    },
  });
  el('btn-tracks-back').addEventListener('click', () => { garageStep = STEPS.length - 1; garageThen = 'tracks'; show('garage'); });

  function cupThumb(cup) {
    const c = document.createElement('canvas');
    c.width = 160; c.height = 100;
    const g = c.getContext('2d');
    g.fillStyle = '#171030'; g.fillRect(0, 0, c.width, c.height);
    cup.tracks.forEach((id, i) => g.drawImage(trackThumb(trackById(id)), (i % 2) * 80 + 1, Math.floor(i / 2) * 50 + 1, 78, 48));
    const tr = save.trophies[cup.id];
    if (tr) {
      // the trophy you've won, sitting in the middle
      const x = 80, y = 50, col = TROPHY_COLORS[tr - 1];
      g.fillStyle = 'rgba(0,0,0,.55)'; g.beginPath(); g.arc(x, y, 17, 0, Math.PI * 2); g.fill();
      g.fillStyle = col;
      g.beginPath(); g.moveTo(x - 9, y - 10); g.lineTo(x + 9, y - 10); g.quadraticCurveTo(x + 9, y + 3, x, y + 3); g.quadraticCurveTo(x - 9, y + 3, x - 9, y - 10); g.fill();
      g.fillRect(x - 2, y + 2, 4, 6); g.fillRect(x - 6, y + 7, 12, 3);
      g.strokeStyle = col; g.lineWidth = 2;
      g.beginPath(); g.arc(x - 9, y - 5, 4, Math.PI * 0.5, Math.PI * 1.5); g.stroke();
      g.beginPath(); g.arc(x + 9, y - 5, 4, -Math.PI * 0.5, Math.PI * 0.5); g.stroke();
    }
    return c;
  }
  function startCup(cup) {
    raceFrom = 'tracks';
    const rivalIds = pickRivals();
    gp = {
      cup, round: 0, done: false, rivalIds,
      table: [save.driver, ...rivalIds].map((id) => ({ id, name: driverOf(id).name, me: id === save.driver, pts: 0, gained: 0 })),
    };
    newRace(trackById(cup.tracks[0]), 'gp', rivalIds);
    show('race');
  }
  function menuCard(thumb, name, sub, meta, metaCol, go, onGo) {
    const card = document.createElement('div');
    card.className = 'card';
    card.tabIndex = 0;
    card.appendChild(thumb);
    const body = document.createElement('div');
    body.className = 'c-body';
    body.innerHTML = `<div class="name">${name}</div><div class="sub">${sub}</div>`;
    const m = document.createElement('div');
    m.className = 'best'; m.textContent = meta;
    if (metaCol) m.style.color = metaCol;
    body.appendChild(m);
    const btn = document.createElement('button');
    btn.className = 'go'; btn.textContent = go; btn.tabIndex = -1;
    btn.addEventListener('click', onGo);
    card.append(body, btn);
    return card;
  }

  function renderTrackCards() {
    const wrap = el('track-cards');
    wrap.innerHTML = '';
    el('pick-title').textContent = menuMode === 'gp' ? 'CHOOSE A CUP' : menuMode === 'time' ? 'BEST TIME: CHOOSE A TRACK' : 'CHOOSE YOUR TRACK';
    if (menuMode === 'gp') {
      for (const cup of CUPS) {
        const tr = save.trophies[cup.id];
        wrap.appendChild(menuCard(cupThumb(cup), cup.name, cup.tracks.map((id) => trackDef(id).name).join(' · '),
          tr ? TROPHY_NAMES[tr - 1] + ' TROPHY WON!' : '4 RACES · WIN A TROPHY', tr ? TROPHY_COLORS[tr - 1] : null,
          'START CUP', () => { ensureAudio(); startCup(cup); }));
      }
      trackShelf.refresh(Math.max(0, CUPS.indexOf(gp && gp.cup)));
      return;
    }
    const list = pickList();
    for (const t of list) {
      const best = save.bestTimes[t.id];
      wrap.appendChild(menuCard(trackThumb(t), t.name, t.sub, best != null ? 'BEST  ' + fmtTime(best) : 'NO TIME YET', null,
        menuMode === 'time' ? 'GO FOR TIME' : 'RACE', () => { ensureAudio(); gp = null; raceFrom = 'tracks'; newRace(t, menuMode); show('race'); }));
    }
    // Open on the track you raced last.
    trackShelf.refresh(Math.max(0, list.indexOf(realTrack)));
  }

  // ---------- Track builder ----------
  // The grid is turned the same way as the race, so what you draw is what you'll drive (TIP: a
  // bit less flat than the race's 0.5, so the squares are big enough for small fingers).
  const TIP = 0.68;
  const BRUSHES = ['road', 'erase', 'decor', 'boost', 'nitro', 'coins', 'jump', 'puddle', 'ice', 'block', ...HAZ_SLOTS];
  const BLOCK_NAMES = { hay: 'HAY', crate: 'CRATES', rock: 'ROCKS', gumdrop: 'GUMDROPS', pumpkin: 'PUMPKINS' };
  const POOL_NAMES = { water: 'WATER', snow: 'SNOW PILE', lava: 'LAVA', mud: 'MUD', syrup: 'SYRUP', goo: 'SLIME' };
  const HAZ_DOES = {
    roller: 'It rolls across the road. Watch and steer round it!', post: 'Two stand in the road. Steer between them!',
    twister: 'It whirls you up and drops you further on!', dropper: 'A ring shows where it lands. Keep out!',
  };
  const blockKindOf = (theme) => theme === 'snowbeach' ? 'rock' : trackDef(theme).obstacle;
  const ed = { slot: 0, brush: 'road', decor: 0, cx: 2, cy: 5, down: false, last: '', undo: [], clearAt: 0, tip: '', tipAt: 0, sigDrawn: 0 };
  const edTrack = () => save.my[ed.slot];
  function brushName(b) {
    const m = edTrack(), hz = slotHaz(m.theme, b);
    return hz ? HAZARDS[hz].name : { road: 'ROAD', erase: 'RUB OUT', decor: 'BIG THINGS', boost: 'BOOST', nitro: 'NITRO', coins: 'COINS', jump: 'JUMP',
      ice: 'ICE', block: BLOCK_NAMES[blockKindOf(m.theme)], puddle: POOL_NAMES[trackDef(m.theme).pool] }[b];
  }
  function brushTip() {
    const m = edTrack(), hz = slotHaz(m.theme, ed.brush);
    if (hz) return HAZ_DOES[HAZARDS[hz].type];
    if (ed.brush === 'road') {
      if (m.closed) return 'Your loop is done! Pick a piece and tap the road.';
      return m.cells.length < MIN_CELLS ? 'Drag from the flag to draw your road.' : 'Bring the road back to the flag. Go straight over to make a crossroads!';
    }
    return { erase: 'Tap a piece to take it away.', decor: 'Tap empty ground. Tap again to change it.', boost: 'ZOOM! A burst of speed.', nitro: 'A can to grab. Press BOOST to use it.',
      coins: 'A line of coins to grab.', jump: 'Goes on straight road. Put a puddle after it to fly over!', puddle: 'Slows you right down. Splat!',
      ice: 'Slippy! Hard to turn on.', block: 'Two things to steer round.' }[ed.brush];
  }
  const say = (s) => { ed.tip = s; ed.tipAt = performance.now(); el('build-tip').textContent = s; beep(160, 0.12, 'square', 0.08); };

  function snapshot() {
    const s = JSON.stringify(edTrack());
    if (ed.undo[ed.undo.length - 1] !== s) { ed.undo.push(s); if (ed.undo.length > 80) ed.undo.shift(); }
  }
  function trackChanged() {
    // a different track now: its old best time and ghost don't count any more
    delete save.bestTimes['my' + ed.slot]; delete save.isoGhosts['my' + ed.slot];
    writeSave(); updateBuildText();
  }
  // can the road go straight over square `at`, heading dx, dy? that makes a crossroads
  function canCross(m, at, dx, dy) {
    const c = m.cells, n = c.length;
    if (at < 2 || at >= n - 2 || isCross(m, at)) return false;
    const a = c[at - 1], b = c[at + 1];
    if (!((a[0] === b[0] && dy === 0) || (a[1] === b[1] && dx === 0))) return false;
    const nx = c[n - 1][0] + dx * 2, ny = c[n - 1][1] + dy * 2;
    return nx >= 0 && ny >= 0 && nx < GW && ny < GH && cellIdx(m, nx, ny) === -1;
  }
  // try to move the end of the road onto the square next door
  function tryStep(x, y) {
    const m = edTrack(), c = m.cells, n = c.length, head = c[n - 1], dx = x - head[0], dy = y - head[1];
    if (m.closed || x < 0 || y < 0 || x >= GW || y >= GH || Math.abs(dx) + Math.abs(dy) !== 1) return false;
    const back = n >= 2 && sameCell(c[n - 2], [x, y]);
    if (!back && n >= 2 && isCross(m, n - 1) && (dx !== head[0] - c[n - 2][0] || dy !== head[1] - c[n - 2][1])) return false; // straight on over a crossroads
    if (back) {
      c.pop(); delete m.extras[c.length - 1]; delete m.extras[c.length]; beep(300, 0.05, 'triangle', 0.08);
    } else if (sameCell(c[0], [x, y])) {
      if (n < MIN_CELLS) { say('A bit longer! Make a bigger loop.'); return false; }
      m.closed = true; sfxWin();
    } else {
      const at = cellIdx(m, x, y);
      if (at === -1) { c.push([x, y]); delete m.props[x + ',' + y]; beep(420 + n * 8, 0.05, 'triangle', 0.09); }
      else if (canCross(m, at, dx, dy)) { delete m.extras[at]; c.push([x, y]); beep(700, 0.1, 'triangle', 0.1); }
      else return false;
      // a jump needs straight road, and this may have just made a corner of it
      if (m.extras[n - 1] === 'jump' && !isStraight(m, n - 1)) delete m.extras[n - 1];
    }
    const h = c[c.length - 1];
    ed.cx = h[0]; ed.cy = h[1];
    trackChanged();
    return true;
  }
  // head toward a square that may be a few squares away (a fast drag, or a tap)
  function stepToward(x, y) {
    for (let i = 0; i < 24; i++) {
      const m = edTrack(), head = m.cells[m.cells.length - 1], dx = Math.sign(x - head[0]), dy = Math.sign(y - head[1]);
      if (m.closed || (!dx && !dy)) return;
      if (!(dx && tryStep(head[0] + dx, head[1])) && !(dy && tryStep(head[0], head[1] + dy))) return;
    }
  }
  // use the brush on a square; `tap` = a fresh tap (taps toggle, drags only paint)
  function paintCell(x, y, tap) {
    const m = edTrack(), b = ed.brush, key = x + ',' + y, i = cellIdx(m, x, y);
    ed.cx = x; ed.cy = y;
    if (b === 'road') { stepToward(x, y); return; }
    if (b === 'erase') {
      if (i >= 0 && m.extras[i]) delete m.extras[i];
      else if (m.props[key] != null) delete m.props[key];
      else return;
      beep(300, 0.08, 'triangle', 0.1);
    } else if (b === 'decor') {
      if (i >= 0) { if (tap) say('Big things go on the empty ground.'); return; }
      const cur = m.props[key], N = DECOR[m.theme].length;
      if (cur == null) m.props[key] = ed.decor % N;
      else if (!tap) return;
      else if (cur % N === N - 1) { delete m.props[key]; ed.decor = 0; }
      else m.props[key] = ed.decor = cur % N + 1;
      beep(620, 0.07, 'triangle', 0.1);
    } else {
      if (!canPut(m, b, i)) {
        if (tap) say(i < 0 ? 'That piece goes on the road.' : isCross(m, i) ? 'Keep the crossroads clear.' : i < 1 || i > m.cells.length - 2 ? 'Keep the start and the end of the road clear.' : 'Jumps need straight road.');
        return;
      }
      if (m.extras[i] === b) { if (!tap) return; delete m.extras[i]; beep(300, 0.08, 'triangle', 0.1); }
      else { m.extras[i] = b; beep(740, 0.08, 'triangle', 0.1); }
    }
    trackChanged();
  }

  // ---- the grid's picture ----
  const grid = el('build-grid');
  let gridView = { hx: 30, ox: 0, oy: 0 };
  const cellPt = (gx, gy) => ({ x: gridView.ox + (gx - gy) * gridView.hx, y: gridView.oy + (gx + gy) * gridView.hx * TIP });
  // use the race's own drawing at (sx, sy) on another canvas: fn draws round the world's 0, 0
  function withArt(g, theme, sx, sy, k, fn) {
    const keep = [ctx, track, camX, camY];
    const def = trackDef(theme);
    ctx = g; camX = 0; camY = 0;
    track = { ...def, rockCols: theme === 'snowbeach' ? ['#8fa0b0', '#ffffff'] : def.rockCols };
    g.save(); g.translate(sx - W / 2 * k, sy - VIEW_Y * k); g.scale(k, k);
    try { fn(); } finally { g.restore(); [ctx, track, camX, camY] = keep; }
  }
  function drawPiece(g, theme, kind, sx, sy, k, n = 0) {
    const hz = slotHaz(theme, kind), t = performance.now() / 1000;
    withArt(g, theme, sx, sy, k, () => {
      const flat = (pts, fill, stroke, lw) => poly(ctx, pts.map(([x, y]) => P(x, y)), fill, stroke, lw);
      if (hz) {
        const H = HAZARDS[hz];
        const h = { kind: hz, type: H.type, r: H.r, x: 0, y: 0, z: H.float || 0, t: t + n, rot: t * 1.5, n, c: 2.4 };
        if (H.type === 'dropper') { h.z = 26; h.t = t; drawDropRing(h); }
        drawHazard(h);
      } else if (kind === 'boost') {
        flat([[-42, -42], [42, -42], [42, 42], [-42, 42]], '#14306a', '#4ff0ff', 3);
        ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        for (const o of [-22, 6]) { const a = P(o, -26), b = P(o + 24, 0), c = P(o, 26); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.stroke(); }
      } else if (kind === 'nitro') drawNitro({ x: 0, y: 0, i: n });
      else if (kind === 'coins') for (const [x, y] of [[-22, -8], [0, 0], [22, 8]]) drawCoin({ x, y, z: 0 });
      else if (kind === 'jump') {
        const A = P(-36, -34), B = P(-36, 34), c = P(36, 34, 34), d = P(36, -34, 34), e = P(36, 34), f = P(36, -34);
        poly(ctx, [B, c, e], '#a0521e'); poly(ctx, [f, d, c, e], '#c7652a'); poly(ctx, [A, B, c, d], '#ffd23f', '#6a3410', 1.5);
      } else if (kind === 'puddle') {
        const L = POOLS[track.pool], p = P(0, 0);
        ellipse(ctx, p.x, p.y, 36, 18, L.edge); ellipse(ctx, p.x, p.y, 32, 15, L.fill); ellipse(ctx, p.x - 9, p.y - 3, 9, 3.5, L.blob); ellipse(ctx, p.x + 11, p.y + 4, 6, 2.5, L.blob);
      } else if (kind === 'ice') { const p = P(0, 0); ellipse(ctx, p.x, p.y, 34, 17, 'rgba(180,235,255,.95)'); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5; ctx.stroke(); ellipse(ctx, p.x - 9, p.y - 4, 9, 2.5, '#ffffff'); }
      else if (kind === 'block') { const o = { x: 0, y: 0, r: 26, a: 0, kind: blockKindOf(theme) }; drawObstacle(o, P(0, 0)); }
      else drawDecor({ x: 1, y: 1, kind, s: 1 }, P(0, 0));
    });
  }
  // small things are drawn bigger on the map, so you can tell what they are
  const mapSize = (theme, b) => { const hz = slotHaz(theme, b); return hz ? (HAZARDS[hz].type === 'twister' ? 1.05 : HAZARDS[hz].type === 'dropper' ? 1.1 : 1.7) : b === 'nitro' || b === 'coins' ? 1.7 : 1; };
  function drawBuild(now) {
    const dpr = Math.min(2, window.devicePixelRatio || 1), cw = grid.clientWidth, ch = grid.clientHeight, m = edTrack(), th = trackDef(m.theme);
    if (!cw || !ch) return;
    const w = Math.round(cw * dpr), hh = Math.round(ch * dpr);
    if (grid.width !== w || grid.height !== hh) { grid.width = w; grid.height = hh; }
    const g = grid.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, cw, ch);
    const hx = Math.min((cw - 14) / (GW + GH), (ch - 44) / TIP / (GW + GH));
    gridView = { hx, ox: cw / 2 + (GH - GW) * hx / 2, oy: (ch - (GW + GH) * hx * TIP) / 2 + 12 };
    const quad = (x, y, fill, stroke, lw) => poly(g, [cellPt(x, y), cellPt(x + 1, y), cellPt(x + 1, y + 1), cellPt(x, y + 1)], fill, stroke, lw);
    for (let x = 0; x < GW; x++) for (let y = 0; y < GH; y++) quad(x, y, (x + y) % 2 ? th.ground : th.groundAlt, 'rgba(0,0,0,.12)', 1);

    // the road, drawn flat and tipped over to the grid's slant
    const n = m.cells.length;
    const pts = m.closed ? roadLine(m.cells) : m.cells.map((c) => ({ x: c[0], y: c[1] }));
    const road = (col, lw) => {
      g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p.x + 0.5, p.y + 0.5) : g.moveTo(p.x + 0.5, p.y + 0.5)));
      if (m.closed) g.closePath();
      g.strokeStyle = col; g.lineWidth = lw; g.lineJoin = 'round'; g.lineCap = 'round'; g.stroke();
    };
    g.save();
    g.transform(hx, hx * TIP, -hx, hx * TIP, gridView.ox, gridView.oy);
    road(th.roadEdge, 0.72); road(th.curb[0], 0.66); road(th.road, 0.58);
    g.setLineDash([0.12, 0.16]); road('rgba(255,255,255,.35)', 0.03); g.setLineDash([]);
    g.restore();
    // which way round: little arrows between the squares
    for (let i = 0; i < (m.closed ? n : n - 1); i++) {
      const a = m.cells[i], b = m.cells[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], cx = (a[0] + b[0]) / 2 + 0.5, cy = (a[1] + b[1]) / 2 + 0.5;
      poly(g, [cellPt(cx + dx * 0.12, cy + dy * 0.12), cellPt(cx - dx * 0.06 - dy * 0.1, cy - dy * 0.06 - dx * 0.1), cellPt(cx - dx * 0.06 + dy * 0.1, cy - dy * 0.06 + dx * 0.1)], 'rgba(255,255,255,.75)');
    }
    // squares this piece can go on light up
    if (!['road', 'erase', 'decor'].includes(ed.brush)) m.cells.forEach((c, i) => { if (canPut(m, ed.brush, i) && !m.extras[i]) quad(c[0], c[1], null, 'rgba(255,255,255,.55)', 1.5); });
    if (ed.brush === 'road' && !m.closed) {
      const c = m.cells[n - 1], p = cellPt(c[0] + 0.5, c[1] + 0.5), pulse = 0.5 + 0.5 * Math.sin(now / 200);
      g.strokeStyle = `rgba(255,225,79,${0.5 + pulse * 0.5})`; g.lineWidth = 3;
      g.beginPath(); g.ellipse(p.x, p.y, hx * (0.5 + pulse * 0.14), hx * TIP * (0.5 + pulse * 0.14), 0, 0, Math.PI * 2); g.stroke();
    }
    if (document.activeElement === grid) quad(ed.cx, ed.cy, 'rgba(255,255,255,.18)', '#ffffff', 2.5);

    // everything standing up, back to front
    const list = [], k = hx / 58;
    for (const key in m.props) { const [x, y] = key.split(',').map(Number); list.push([x + y, () => { const p = cellPt(x + 0.5, y + 0.55); drawPiece(g, m.theme, DECOR[m.theme][m.props[key] % DECOR[m.theme].length], p.x, p.y, k * 2); }]); }
    m.cells.forEach((c, i) => {
      if (m.extras[i]) list.push([c[0] + c[1], () => { const p = cellPt(c[0] + 0.5, c[1] + 0.5); drawPiece(g, m.theme, m.extras[i], p.x, p.y, k * mapSize(m.theme, m.extras[i]), i); }]);
    });
    const f = m.cells[0];
    list.push([f[0] + f[1], () => {
      const p = cellPt(f[0] + 0.5, f[1] + 0.5), s = hx / 30, top = p.y - 26 * s;
      ellipse(g, p.x, p.y, 5 * s, 2.5 * s, 'rgba(0,0,0,.3)');
      g.fillStyle = '#ffffff'; g.fillRect(p.x - s, top, 2 * s, 26 * s);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { g.fillStyle = (i + j) % 2 ? '#222' : '#fff'; g.fillRect(p.x + s + i * 4 * s, top + j * 4 * s, 4 * s, 4 * s); }
    }]);
    list.sort((a, b) => a[0] - b[0]).forEach((e) => e[1]());
  }
  function gridCell(e) {
    const r = grid.getBoundingClientRect(), a = (e.clientX - r.left - gridView.ox) / gridView.hx, b = (e.clientY - r.top - gridView.oy) / TIP / gridView.hx;
    const x = Math.floor((a + b) / 2), y = Math.floor((b - a) / 2);
    return x >= 0 && y >= 0 && x < GW && y < GH ? [x, y] : null;
  }
  grid.addEventListener('pointerdown', (e) => {
    e.preventDefault(); ensureAudio();
    const c = gridCell(e);
    if (!c || ed.down) return;
    el('build-name').blur();
    try { grid.setPointerCapture(e.pointerId); } catch {}
    ed.down = e.pointerId; ed.last = c.join();
    snapshot(); paintCell(c[0], c[1], true);
  });
  grid.addEventListener('pointermove', (e) => {
    if (ed.down !== e.pointerId) return;
    const c = gridCell(e);
    if (!c || c.join() === ed.last) return;
    ed.last = c.join(); paintCell(c[0], c[1], false);
  });
  for (const ev of ['pointerup', 'pointercancel']) grid.addEventListener(ev, (e) => { if (ed.down === e.pointerId) ed.down = false; });
  // arrows / D-pad on the grid: turned to match its slant (up = up and to the right)
  function gridNav(dx, dy) {
    const m = edTrack();
    if (ed.brush === 'road' && !m.closed) {
      const h = m.cells[m.cells.length - 1];
      snapshot(); if (!tryStep(h[0] + dx, h[1] + dy)) beep(160, 0.08, 'square', 0.06);
    } else { ed.cx = clamp(ed.cx + dx, 0, GW - 1); ed.cy = clamp(ed.cy + dy, 0, GH - 1); }
  }
  // Enter / A presses it (a finger or mouse goes through the pointer events instead)
  grid.addEventListener('click', (e) => { if (e.detail === 0) { snapshot(); paintCell(ed.cx, ed.cy, true); } });

  // ---- the buttons ----
  const usableBrushes = () => BRUSHES.filter((b) => !HAZ_SLOTS.includes(b) || slotHaz(edTrack().theme, b));
  function pickBrush(b) { ed.brush = b; ed.tipAt = 0; ensureAudio(); beep(560, 0.05, 'triangle', 0.08); updateBuildText(); }
  function stepBrush(d) { const l = usableBrushes(); pickBrush(l[(l.indexOf(ed.brush) + d + l.length) % l.length]); }
  function brushPicture(c, b) {
    const g = c.getContext('2d'), theme = edTrack().theme, th = trackDef(theme);
    g.setTransform(2, 0, 0, 2, 0, 0); g.clearRect(0, 0, 60, 44);
    if (b === 'road') { g.lineCap = 'round'; for (const [col, lw] of [[th.roadEdge, 19], [th.curb[0], 16], [th.road, 13]]) { g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); g.moveTo(14, 32); g.quadraticCurveTo(26, 12, 46, 14); g.stroke(); } return; }
    if (b === 'erase') { g.save(); g.translate(30, 23); g.rotate(-0.5); g.fillStyle = '#ff8fb8'; g.fillRect(-16, -8, 20, 16); g.fillStyle = '#4f8fe0'; g.fillRect(4, -8, 12, 16); g.restore(); return; }
    const hz = slotHaz(theme, b), type = hz && HAZARDS[hz].type;
    const k = type === 'twister' ? 0.62 : type === 'dropper' ? 0.7 : type === 'post' ? 0.95 : hz ? 1.25 : { nitro: 1.4, coins: 1.15, decor: 1, boost: 0.72, jump: 0.8, puddle: 0.78, ice: 0.8, block: 1.1 }[b];
    drawPiece(g, theme, b === 'decor' ? DECOR[theme][0] : b, 30, type === 'twister' || type === 'post' || b === 'decor' ? 38 : hz || b === 'nitro' || b === 'block' ? 33 : b === 'coins' ? 29 : 24, k);
  }
  function renderBrushes() {
    const wrap = el('build-brushes');
    wrap.innerHTML = '';
    if (!usableBrushes().includes(ed.brush)) ed.brush = 'hazA';
    for (const b of usableBrushes()) {
      const t = document.createElement('button'), c = document.createElement('canvas'), s = document.createElement('span');
      t.className = 'brush' + (HAZ_SLOTS.includes(b) ? ' haz' : ''); t.dataset.brush = b;
      c.width = 120; c.height = 88; brushPicture(c, b);
      s.textContent = brushName(b);
      t.append(c, s); t.addEventListener('click', () => pickBrush(b));
      wrap.appendChild(t);
    }
  }
  function updateBuildText() {
    const m = edTrack();
    document.querySelectorAll('.brush').forEach((b) => b.classList.toggle('on', b.dataset.brush === ed.brush));
    document.querySelectorAll('.slot').forEach((b, i) => { b.classList.toggle('on', i === ed.slot); b.classList.toggle('done', save.my[i].closed); });
    if (performance.now() - ed.tipAt > 2500 || !ed.tip) el('build-tip').textContent = brushTip();
    el('build-world').textContent = WORLD_NAMES[m.theme];
    el('btn-build-race').classList.toggle('primary', m.closed);
    el('btn-build-clear').textContent = ed.clearAt ? 'SURE?' : 'CLEAR';
  }
  function renderBuild() {
    const m = edTrack(), h = m.cells[m.cells.length - 1];
    ed.cx = h[0]; ed.cy = h[1]; ed.clearAt = 0; ed.tipAt = 0;
    el('build-name').value = m.name; el('build-name').placeholder = 'MY TRACK ' + (ed.slot + 1);
    renderBrushes(); updateBuildText();
  }
  function setWorld(d) {
    ensureAudio(); snapshot();
    const l = TRACK_DEFS.map((t) => t.id), m = edTrack();
    m.theme = l[(l.indexOf(m.theme) + d + l.length) % l.length];
    beep(660, 0.08, 'triangle', 0.1);
    trackChanged(); renderBrushes(); updateBuildText();
  }
  el('btn-world-prev').addEventListener('click', () => setWorld(-1));
  el('btn-world-next').addEventListener('click', () => setWorld(1));
  document.querySelectorAll('.slot').forEach((b, i) => b.addEventListener('click', () => { ensureAudio(); ed.slot = i; ed.undo = []; renderBuild(); }));
  el('build-name').addEventListener('input', (e) => {
    const v = cleanName(e.target.value);
    if (e.target.value !== v) e.target.value = v;
    edTrack().name = v; writeSave();
  });
  el('btn-build-undo').addEventListener('click', () => {
    ensureAudio();
    const now = JSON.stringify({ ...edTrack(), name: '' });
    let s = ed.undo.pop();
    while (s && JSON.stringify({ ...JSON.parse(s), name: '' }) === now) s = ed.undo.pop();
    if (!s) { beep(160, 0.12, 'square', 0.08); return; }
    save.my[ed.slot] = { ...JSON.parse(s), name: edTrack().name };
    beep(300, 0.08, 'triangle', 0.1);
    trackChanged(); renderBuild();
  });
  el('btn-build-clear').addEventListener('click', () => {
    ensureAudio();
    if (!ed.clearAt) { ed.clearAt = performance.now(); updateBuildText(); return; } // needs a second tap
    snapshot();
    const old = edTrack();
    save.my[ed.slot] = { ...blankTrack(), theme: old.theme, name: old.name };
    ed.brush = 'road';
    trackChanged(); renderBuild();
  });
  el('btn-build-race').addEventListener('click', () => {
    ensureAudio();
    const t = customTrack(ed.slot);
    if (!t) { ed.brush = 'road'; updateBuildText(); say('First bring the road back round to the flag!'); return; }
    gp = null; raceFrom = 'build';
    newRace(t, 'race'); show('race');
  });
  el('btn-build-back').addEventListener('click', () => show('home'));
  el('mode-build').addEventListener('click', () => { ensureAudio(); show('build'); });
  let buildDrawn = 0;
  function stepBuild(now) {
    if (ed.clearAt && now - ed.clearAt > 2500) { ed.clearAt = 0; updateBuildText(); }
    if (ed.tipAt && now - ed.tipAt > 2500) { ed.tipAt = 0; updateBuildText(); }
    if (now - buildDrawn > (ed.down ? 30 : 80)) { buildDrawn = now; drawBuild(now); }
  }

  // ---- results ----
  function podium(order) {
    const wrap = el('podium');
    wrap.innerHTML = '';
    const spots = order ? [1, 0, 2] : [0];
    for (const i of spots) {
      const k = order ? order[i] : kart;
      if (!k) continue;
      const col = document.createElement('div');
      col.className = 'pod p' + (i + 1) + (k === kart ? ' me' : '');
      const c = document.createElement('canvas');
      c.width = 240; c.height = 192;
      drawPreview(c, k === kart ? playerLook() : k.look, { heading: Math.PI * 0.25, pose: i === 0 ? { ...REST_POSE, arms: 1 } : REST_POSE });
      const nm = document.createElement('div');
      nm.className = 'pname'; nm.textContent = k === kart ? 'YOU' : k.rival.name;
      const block = document.createElement('div');
      block.className = 'block'; block.textContent = order ? String(i + 1) : '';
      col.append(c, nm, block);
      wrap.appendChild(col);
    }
  }

  function showResults(r) {
    const title = el('result-title');
    const body = el('result-body');
    const rows = [];
    let label = { again: 'RACE AGAIN', tracks: 'TRACKS', garage: true };
    if (raceFrom === 'build') label = { again: 'RACE AGAIN', tracks: 'BACK TO BUILDER', garage: false };
    let kicker = realTrack.name;
    const order = raceMode === 'time' ? null
      : [...race.order, ...karts.filter((k) => !race.order.includes(k)).sort((a, b) => prog(b) - prog(a))];

    rows.push(`<div class="result-big">${fmtTime(r.time)}</div>`);
    if (raceMode === 'time') {
      title.textContent = r.isBest ? 'NEW BEST TIME!' : 'FINISHED!';
      title.style.color = r.isBest ? '#ffd23f' : '#4ff0ff';
      kicker = 'BEST TIME  ·  ' + realTrack.name;
      const fast = Math.min(...r.lapTimes);
      rows.push(`<div class="result-line laps">${r.lapTimes.map((lt, i) =>
        `<span${lt === fast ? ' class="fast"' : ''}>LAP ${i + 1}  ${fmtTime(lt)}</span>`).join('')}</div>`);
      label.again = 'TRY AGAIN';
    } else {
      title.textContent = PLACE_NAMES[r.place - 1] + ' PLACE!';
      title.style.color = PLACE_COLORS[r.place - 1];
      rows.push(`<div class="unlock">${PLACE_NAMES[r.place - 1]} PLACE BONUS +${PLACE_BONUS[r.place - 1]} COINS</div>`);
    }
    if (r.isBest) {
      rows.push(`<div class="unlock">NEW BEST TIME! +${BEST_BONUS} BONUS COINS</div>`);
      if (r.prevBest != null) rows.push(`<div class="result-line dim">OLD BEST ${fmtTime(r.prevBest)}</div>`);
    } else {
      rows.push(`<div class="result-line dim">BEST ${fmtTime(r.prevBest)} &mdash; KEEP TRYING!</div>`);
    }

    if (raceMode === 'gp') {
      for (const row of gp.table) row.gained = 0;
      order.forEach((k, i) => {
        const row = gp.table.find((e) => e.id === (k === kart ? save.driver : k.rival.id));
        row.gained = GP_POINTS[i]; row.pts += GP_POINTS[i];
      });
      gp.round++;
      const standings = gp.table.slice().sort((a, b) => b.pts - a.pts || (b.me ? 1 : 0) - (a.me ? 1 : 0));
      const rank = standings.findIndex((e) => e.me) + 1;
      const last = gp.round >= gp.cup.tracks.length;
      kicker = `${gp.cup.name}  ·  RACE ${gp.round} OF ${gp.cup.tracks.length}`;
      rows.push(`<table class="standings">${standings.map((e, i) => {
        const col = e.me ? playerLook().body : driverOf(e.id).look.body;
        return `<tr class="${e.me ? 'me' : ''}"><td>${i + 1}</td><td><span class="sw" style="background:${col}"></span>${e.name}${e.me ? ' (YOU)' : ''}</td><td>+${e.gained}</td><td>${e.pts} PTS</td></tr>`;
      }).join('')}</table>`);
      if (last) {
        gp.done = true;
        const prize = GP_TROPHY_COINS[rank - 1];
        save.coins += prize;
        if (rank <= 3 && (!save.trophies[gp.cup.id] || rank < save.trophies[gp.cup.id])) save.trophies[gp.cup.id] = rank;
        writeSave();
        title.textContent = rank === 1 ? 'CUP CHAMPION!' : PLACE_NAMES[rank - 1] + ' OVERALL!';
        title.style.color = PLACE_COLORS[rank - 1];
        if (rank <= 3) {
          rows.push(`<div class="unlock" style="color:${TROPHY_COLORS[rank - 1]}">${TROPHY_NAMES[rank - 1]} TROPHY! +${prize} COINS</div>`);
          if (rank === 1) sfxWin();
        } else rows.push(`<div class="result-line dim">SO CLOSE! TRY THE CUP AGAIN FOR A TROPHY</div>`);
        label = { again: 'PLAY CUP AGAIN', tracks: 'CUPS', garage: true };
      } else {
        label = { again: 'NEXT: ' + trackDef(gp.cup.tracks[gp.round]).name, tracks: 'QUIT CUP', garage: false };
      }
    }

    rows.push(`<div class="result-line coins-line"><i class="coin"></i> +${r.coinsGot + r.bonus} THIS RACE &nbsp;·&nbsp; ${save.coins} TOTAL</div>`);
    const newly = [...SKINS, ...HATS].filter(i => i.cost > 0 && r.coinsBefore < i.cost && save.coins >= i.cost);
    for (const item of newly) rows.push(`<div class="unlock">UNLOCKED: ${item.name}!</div>`);

    el('result-kicker').textContent = kicker;
    podium(order);
    body.innerHTML = rows.join('');
    el('btn-again').textContent = label.again;
    el('btn-tracks').textContent = label.tracks;
    el('btn-results-garage').style.display = label.garage ? '' : 'none';
    show('results');
  }

  el('btn-results-garage').addEventListener('click', () => { gp = null; garageStep = 0; garageThen = 'tracks'; menuMode = realMode; show('garage'); });
  el('btn-tracks').addEventListener('click', () => {
    if (raceFrom === 'build') { show('build'); return; }
    if (gp && !gp.done) gp = null;
    menuMode = realMode;
    show('tracks');
  });
  el('btn-again').addEventListener('click', () => {
    if (realMode === 'gp' && gp) {
      if (gp.done) startCup(gp.cup);
      else { newRace(trackById(gp.cup.tracks[gp.round]), 'gp', gp.rivalIds); show('race'); }
      return;
    }
    newRace(realTrack, realMode); show('race');
  });

  // ---------- Loop ----------
  let lastT = performance.now();
  function loop(t) {
    const dt = Math.min(0.05, (t - lastT) / 1000);
    lastT = t;
    if (typeof Pad360 !== 'undefined') {
      Pad360.poll();
      if (howtoOpen) { if (Pad360.pressed(Pad360.BTN.A) || Pad360.pressed(Pad360.BTN.B)) closeHowto(); }
      else if (screen !== 'race') pollMenuGamepad();
    }
    if (howtoOpen) { requestAnimationFrame(loop); return; } // everything waits while you read
    if (screen === 'race') { updateRace(dt); if (screen === 'race') render(); }
    else if (screen === 'build') stepBuild(t); // (the race behind it waits, so drawing stays quick)
    else if (demo) {
      muted = true; updateRace(dt); muted = false;
      renderDemo();
      if (screen === 'garage') drawShowroom(t);
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  renderSteer();
  show('home');
})();
