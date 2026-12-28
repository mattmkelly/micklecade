// Marble Rumble -- build a 3D marble run out of snap-together pieces, then race your
// marble down it against three computer marbles. You steer the marble (it keeps its
// momentum), hop with jump, and get past spinners, sliding gates, bumpers and hammers --
// or ride a boost pad round a loop-de-loop and over a jump. STORY MODE is a run of made-up
// levels that get a little harder each time and unlock new marbles; BUILD YOUR OWN is the
// track builder.
// A MICKLEKIDS GAME. Drawn with three.js (shared/three.min.js); the HUD is a 2D canvas on top.
(() => {
  const view = document.getElementById('view');
  const hud = document.getElementById('hud');
  const hintEl = document.getElementById('hint');
  const stage = document.getElementById('stage');

  const W = 480, H = 270;
  // HUD draws in 480x270 coordinates; HiRes keeps it sharp.
  // tablets and phones get the lighter settings: a cheaper shadow filter, no glass blur, and a picture
  // that softens a little when the frame rate drops (see tuneQuality). index.html#lite forces it on.
  const LITE = /Android|Silk|KF[A-Z]{2,}|iPad|iPhone|Mobile/i.test(navigator.userAgent) || /lite/.test(location.hash) ||
    (navigator.maxTouchPoints > 1 && !(window.matchMedia && matchMedia('(pointer: fine)').matches));
  document.body.classList.toggle('lite', LITE);
  const textPix = new Map();     // the HUD's words, ready drawn (see text())
  const hctx = HiRes.setup(hud, W, H, (c) => { c.textBaseline = 'middle'; textPix.clear(); }, { maxScale: LITE ? 3 : 4 });

  // ---------- Track sizes (world units) ----------
  const S = 8;            // one grid cell
  const HW = 3;           // half the floor's width
  const WALL = 1.2;       // side wall height (taller than a jump, so you can't hop off)
  const LH = 3;           // height of one level; a ramp climbs or drops one level
  const R = 0.4;          // marble radius
  const START_LEVEL = 6;
  const MAX_LEVEL = 12;
  const MAX_PIECES = 60;
  const GRID_LIMIT = 25;  // cells from the start in any direction
  const GROUND_Y = -2.5;

  // ---------- Marble physics ----------
  const GRAVITY = 22;
  const ACCEL = 13;       // how hard you can push the marble while it touches the track
  const AIR_CONTROL = 0.35;
  const PUSH_MAX = 10;    // you can't push faster than this -- gravity can, downhill
  const MAX_SPEED = 26;   // boost pads need the head room
  const ROLL_DRAG = 0.25;
  const JUMP_V = 7;
  const COYOTE = 0.12;
  const STEP = 1 / 120;

  const SAVE_KEY = 'marbleRumble.save';

  const DIRS = [[0, 1], [1, 0], [0, -1], [-1, 0]];

  // turn: +1 bends toward the right, -1 toward the left. dl: levels climbed (+) or dropped (-).
  const PIECES = {
    start:    { name: 'START',      color: 0x3ddc84 },
    finish:   { name: 'FINISH',     color: 0xffffff },
    straight: { name: 'STRAIGHT',   color: 0x4fa8ff, star: true, tip: 'A nice straight run.' },
    left:     { name: 'LEFT TURN',  color: 0x6b8cff, star: true, turn: -1, tip: 'Curve to the left.' },
    right:    { name: 'RIGHT TURN', color: 0x6b8cff, star: true, turn: 1, tip: 'Curve to the right.' },
    down:     { name: 'RAMP DOWN',  color: 0x4fd1c5, star: true, dl: -1, tip: 'Downhill -- go faster!' },
    up:       { name: 'RAMP UP',    color: 0xf6ad55, star: true, dl: 1, tip: 'Uphill -- keep rolling!' },
    spinner:  { name: 'SPINNER',    color: 0xb794f4, tip: 'A spinning bar sweeps the track. Jump it!' },
    gates:    { name: 'GATES',      color: 0xf687b3, tip: 'Sliding walls. Roll through the gap!' },
    bumpers:  { name: 'BUMPERS',    color: 0xfc8181, tip: 'Boing! Bumpers bounce you around.' },
    hammer:   { name: 'HAMMER',     color: 0xf6e05e, tip: 'A swinging hammer. Time it right!' },
    boost:    { name: 'BOOST',      color: 0x63e6be, star: true, tip: 'Zoom! A speed pad shoots you forward.' },
    // len: grid spaces it fills in a row. tall: extra levels of head room it needs.
    loop:     { name: 'LOOP-DE-LOOP', color: 0xff9f43, star: true, len: 3, tall: 1,
                tip: 'A boost pad, then all the way round!' },
    jump:     { name: 'BOOST JUMP', color: 0x48dbfb, star: true, len: 3, dl: -1,
                tip: 'Launch pad, fly the gap, land one level down!' },
    spiral:   { name: 'SPIRAL', color: 0xa3e635, star: true, len: 2, dl: -1,
                tip: 'Round and round and down a level!' },
    tube:     { name: 'TUBE DROP', color: 0x94a3b8, star: true, len: 2, dl: -2,
                tip: 'A see-through pipe that drops two levels. Whoosh!' },
    trampoline: { name: 'TRAMPOLINE', color: 0xe879f9, star: true, len: 3, dl: 1,
                tip: 'BOING! Bounce over the gap, up a level!' },
    portal:   { name: 'PORTAL', color: 0x8b5cf6,
                tip: 'Add two! Roll into one, pop out of the next one.' },
    ice:      { name: 'ICE', color: 0xd8f3ff, star: true, ice: true,
                tip: 'Slippery! You can hardly steer on ice.' },
    corkscrew: { name: 'CORKSCREW', color: 0x65a30d, star: true, len: 2, dl: -2, turns: 2,
                tip: 'Twice round the post and down two levels!' },
    halfpipe: { name: 'HALF-PIPE', color: 0x38bdf8, star: true, len: 2,
                tip: 'Swoop up the sides! Grab the high star.' },
    conveyor: { name: 'CONVEYOR', color: 0xfbbf24, star: true, dl: 1,
                tip: 'A moving belt carries you up a level.' },
    flippers: { name: 'FLIPPERS', color: 0xf43f5e,
                tip: 'Pinball flippers! Time it and they whack you forward.' },
    fan:      { name: 'FAN', color: 0x67e8f9,
                tip: 'Whoosh! The wind blows you sideways. Steer against it!' },
    seesaw:   { name: 'SEESAW', color: 0xd97706,
                tip: 'Roll past the middle and it tips you down.' },
    tiles:    { name: 'FALLING TILES', color: 0x818cf8, star: true, len: 2,
                tip: 'Keep rolling! Tiles drop right after you cross them.' },
    plank:    { name: 'NARROW PLANK', color: 0xb7791f, star: true, len: 2,
                tip: 'A skinny bridge with no walls. Steady now!' },
    fork:     { name: 'FORK', color: 0x2dd4bf, star: true, len: 3,
                tip: 'Pick a path! Safe and bumpy, or a skinny shortcut with a boost.' },
    cannon:   { name: 'CANNON', color: 0x64748b, star: true, len: 4, tall: 1,
                tip: 'Roll in and... BOOM! Fly across to the landing deck.' },
    seals:    { name: 'CIRCUS SEALS', color: 0x4f8fd8, star: true, len: 4, tall: 1,
                tip: 'BOING! Three circus seals toss your marble from nose to nose!' },
    xylophone: { name: 'XYLOPHONE', color: 0xff5ab4, star: true, len: 2,
                tip: 'Rainbow bars! Every bar you roll on plays the next note of a song.' },
    whirlpool: { name: 'WHIRLPOOL', color: 0x3b82f6, star: true, len: 2, dl: -2,
                tip: 'Round and round the big bowl, faster and faster, then down the hole in the middle!' },
    drums:    { name: 'DRUMS', color: 0xf97316, star: true, len: 5,
                tip: 'BOOM! BOOM! Bounce from drum to drum. Big drums bounce you higher!' },
    elevator: { name: 'ELEVATOR', color: 0x22c3a6, star: true, len: 2, dl: 2, tall: 1,
                tip: 'Roll into the lift! A rope over a pulley and a heavy counterweight haul you up two levels.' },
  };
  // The builder's cards, sorted into labelled groups over two rows.
  const PIECE_GROUPS = [
    { name: 'BASICS',       color: '#9fd8ff', row: 0, pieces: ['straight', 'left', 'right', 'down', 'up'] },
    { name: 'DOWNHILL',     color: '#7ee08a', row: 0, pieces: ['spiral', 'corkscrew', 'tube', 'whirlpool'] },
    { name: 'UPHILL',       color: '#ffcc33', row: 0, pieces: ['conveyor', 'trampoline', 'elevator'] },
    { name: 'ZOOM & FLY',   color: '#5ff3ff', row: 0, pieces: ['boost', 'jump', 'loop', 'cannon', 'seals', 'portal'] },
    { name: 'TRICKY TRACK', color: '#c8a8ff', row: 1, pieces: ['fork', 'halfpipe', 'plank', 'ice', 'tiles', 'seesaw'] },
    { name: 'MUSIC',        color: '#ff8ad8', row: 1, pieces: ['xylophone', 'drums'] },
    { name: 'OBSTACLES',    color: '#ff8a8a', row: 1, pieces: ['spinner', 'gates', 'bumpers', 'hammer', 'flippers', 'fan'] },
  ];
  const PALETTE = PIECE_GROUPS.flatMap((g) => g.pieces);
  // the hard bits: story levels never start with one or put two in a row
  const OBSTACLE_TYPES = ['spinner', 'gates', 'bumpers', 'hammer', 'flippers', 'fan', 'seesaw', 'tiles', 'plank', 'cannon'];
  const DEFAULT_TRACK = ['straight', 'down', 'spinner', 'right', 'boost', 'loop', 'left', 'down',
    'gates', 'right', 'jump', 'bumpers', 'left', 'hammer', 'down', 'straight'];
  // the middle two sit a little off centre, so a marble rolling straight in glances off
  const BUMPERS = [[0.35, -2.4], [-2.2, 0.2], [2.2, 0.2], [-0.35, 2.8]];

  const RACERS = [
    { name: 'YOU',       color: '#ff6b2c', stripe: '#ffe14f' },
    { name: 'ZIPPY',     color: '#2f8cff', stripe: '#bfe3ff', speed: 9.6, accel: 1.0 },
    { name: 'PICKLE',    color: '#3ccf4e', stripe: '#e6ffb0', speed: 8.8, accel: 0.95 },
    { name: 'GRAPE',     color: '#9b5cff', stripe: '#f0d0ff', speed: 8.0, accel: 0.9 },
  ];
  const PLACE_POINTS = [1000, 600, 400, 250];

  // Marbles you can roll as. The first two are free; finishing story levels unlocks the rest.
  // `dot` is the colour used for your marble on the progress bar.
  const MARBLES = [
    { id: 'classic', name: 'CLASSIC', color: '#ff6b2c', stripe: '#ffe14f', dot: '#ff6b2c' },
    { id: 'cherry',  name: 'CHERRY',  color: '#e8253f', stripe: '#ffd0d8', dot: '#e8253f' },
    { id: 'pink',    name: 'PINK',    color: '#ff6fc8', stripe: '#ffe0f4', dot: '#ff6fc8', unlock: 2 },
    { id: 'yellow',  name: 'SUNNY',   color: '#ffd60a', stripe: '#fff6c0', dot: '#ffd60a', unlock: 4 },
    { id: 'rainbow', name: 'RAINBOW', kind: 'rainbow', dot: '#ff4fd8', unlock: 6 },
    { id: 'shinyred', name: 'SHINY RED', kind: 'shiny', dot: '#ff2a3a', unlock: 8 },
    { id: 'lava',    name: 'LAVA',    kind: 'lava',    dot: '#ff5a1f', unlock: 10 },
    { id: 'galaxy',  name: 'GALAXY',  kind: 'galaxy',  dot: '#7a6bff', unlock: 11 },
    { id: 'gold',    name: 'GOLD',    kind: 'gold',    dot: '#ffd23f', unlock: 12 },
  ];

  // Story levels. Each one brings in one new piece (its `feature`), is a little longer, and
  // the computer marbles get a little quicker -- slowly, so it never stops being fun.
  const LEVELS = [
    { name: 'FIRST ROLL',     len: 6,  ai: 0.72 },
    { name: 'BOUNCY HILLS',   len: 7,  ai: 0.75, feature: 'bumpers' },
    { name: 'ZOOM ZONE',      len: 8,  ai: 0.78, feature: 'boost' },
    { name: 'SPIN CITY',      len: 9,  ai: 0.80, feature: 'spinner' },
    { name: 'GATE CRASHERS',  len: 10, ai: 0.83, feature: 'gates' },
    { name: 'LOOPY LAND',     len: 11, ai: 0.85, feature: 'loop' },
    { name: 'HAMMER TIME',    len: 12, ai: 0.87, feature: 'hammer' },
    { name: 'SKY JUMPERS',    len: 13, ai: 0.90, feature: 'jump' },
    { name: 'UP AND OVER',    len: 14, ai: 0.92, feature: 'up' },
    { name: 'TWISTY TOWERS',  len: 15, ai: 0.94 },
    { name: 'MARBLE MADNESS', len: 17, ai: 0.97 },
    { name: 'CHAMPION RUN',   len: 19, ai: 1.00 },
    { name: 'SLIPPY SLIDE',   len: 15, ai: 1.00, feature: 'ice' },
    { name: 'TUBE TOWN',      len: 16, ai: 1.00, feature: 'tube' },
    { name: 'SPIRAL SKY',     len: 16, ai: 1.00, feature: 'spiral' },
    { name: 'BOING BOING',    len: 17, ai: 1.00, feature: 'trampoline' },
    { name: 'PORTAL PARTY',   len: 18, ai: 1.00, feature: 'portal' },
    { name: 'CORKSCREW CANYON', len: 16, ai: 1.00, feature: 'corkscrew' },
    { name: 'HALF-PIPE HEROES', len: 16, ai: 1.00, feature: 'halfpipe' },
    { name: 'CONVEYOR CLIMB', len: 17, ai: 1.00, feature: 'conveyor' },
    { name: 'FLIPPER FRENZY', len: 17, ai: 1.00, feature: 'flippers' },
    { name: 'WINDY WAY',      len: 17, ai: 1.00, feature: 'fan' },
    { name: 'SEESAW SUMMIT',  len: 18, ai: 1.00, feature: 'seesaw' },
    { name: 'TIGHTROPE TRAIL', len: 18, ai: 1.00, feature: 'plank' },
    { name: 'TUMBLE TILES',   len: 19, ai: 1.00, feature: 'tiles' },
    { name: 'FORK IN THE ROAD', len: 18, ai: 1.00, feature: 'fork' },
    { name: 'CANNON CRAZY',   len: 19, ai: 1.00, feature: 'cannon' },
    { name: 'DING DONG DASH', len: 18, ai: 1.00, feature: 'xylophone' },
    { name: 'WHIRLPOOL WAY',  len: 18, ai: 1.00, feature: 'whirlpool' },
    { name: 'BOOM BOOM BEND', len: 18, ai: 1.00, feature: 'drums' },
    { name: 'GOING UP!',      len: 19, ai: 1.00, feature: 'elevator' },
    { name: 'SEAL CIRCUS',    len: 19, ai: 1.00, feature: 'seals' },
    { name: 'HAZARD HIGHWAY', len: 22, ai: 1.00, wild: true },      // the grand finale: obstacles everywhere
  ];
  LEVELS.reduce((have, L) => {
    L.pieces = L.feature ? have.concat(L.feature) : have;
    return L.pieces;
  }, ['straight', 'left', 'right', 'down']);
  const MEDALS = [
    { name: 'GOLD', color: '#ffd23f' }, { name: 'SILVER', color: '#d8def0' },
    { name: 'BRONZE', color: '#e09050' }, { name: 'FINISHED', color: '#9fd8ff' },
  ];

  // ---------- Save ----------
  function loadSave() {
    try {
      const s = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
      if (s && Array.isArray(s.track)) {
        return { track: s.track.filter((t) => PALETTE.includes(t)), best: s.best || {}, marble: s.marble || 'classic',
          name: s.name || '', story: s.story || { done: 0, medals: {} }, world: s.world || 'park' };
      }
    } catch (e) {}
    return { track: DEFAULT_TRACK.slice(), best: {}, marble: 'classic', name: '', story: { done: 0, medals: {} }, world: 'park' };
  }
  function writeSave() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {}
  }
  const save = loadSave();

  // ---------- Sound ----------
  let audioCtx = null;
  function unlockAudio() {
    if (audioCtx) { if (audioCtx.state === 'suspended') audioCtx.resume(); return; }
    try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {}
  }
  function beep(freq, duration, type = 'square', vol = 0.12, delay = 0) {
    if (!audioCtx) return;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    osc.connect(gain); gain.connect(audioCtx.destination);
    const t0 = audioCtx.currentTime + delay;
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + duration);
    osc.start(t0); osc.stop(t0 + duration);
  }
  // a xylophone bar: a bright sine with a quick wooden "tock" overtone, ringing out
  const XYLO_NOTES = [261.63, 293.66, 329.63, 349.23, 392.0, 440.0, 493.88, 523.25];   // C D E F G A B C
  function xyloNote(i, vol = 0.24) {
    const f = XYLO_NOTES[i];
    beep(f, 0.9, 'sine', vol);
    beep(f * 3.93, 0.12, 'sine', vol * 0.35);
    beep(f * 2, 0.35, 'triangle', vol * 0.25);
  }
  // Old tunes the xylophone plays, one note per bar you roll onto (0 = low C ... 7 = high C).
  // A race picks one, and the song carries on from one xylophone to the next.
  const XYLO_SONGS = [
    { name: 'TWINKLE TWINKLE LITTLE STAR', notes: [0, 0, 4, 4, 5, 5, 4, 3, 3, 2, 2, 1, 1, 0,
      4, 4, 3, 3, 2, 2, 1, 4, 4, 3, 3, 2, 2, 1, 0, 0, 4, 4, 5, 5, 4, 3, 3, 2, 2, 1, 1, 0] },
    { name: 'MARY HAD A LITTLE LAMB', notes: [2, 1, 0, 1, 2, 2, 2, 1, 1, 1, 2, 4, 4,
      2, 1, 0, 1, 2, 2, 2, 2, 1, 1, 2, 1, 0] },
    { name: 'ODE TO JOY', notes: [2, 2, 3, 4, 4, 3, 2, 1, 0, 0, 1, 2, 2, 1, 1,
      2, 2, 3, 4, 4, 3, 2, 1, 0, 0, 1, 2, 1, 0, 0] },
    { name: 'ROW, ROW, ROW YOUR BOAT', notes: [0, 0, 0, 1, 2, 2, 1, 2, 3, 4,
      7, 7, 7, 4, 4, 4, 2, 2, 2, 0, 0, 0, 4, 3, 2, 1, 0] },
  ];
  // DRUMS: five drums down a long run. Each launch is exact, so a bounce always lands on the next
  // drum (and a miss just rolls into it). Bigger drums: a deeper BOOM and a higher bounce.
  const DRUM_GAP = 6, DRUM_B = [4, 10, 16, 22, 28], DRUM_VY = [8, 10, 12, 10, 8.5];
  const DRUM_R = [2.15, 2.35, 2.6, 2.35, 2.2], DRUM_COL = [0xff3b5c, 0x3b82ff, 0xffc21a, 0x22c55e, 0xa855f7];
  const drumHole = (k) => DRUM_R[k] * 2 + 0.5;     // how much track each drum takes
  // A little drum kit: snare, high tom, big bass drum, low tom, and a snare with a cymbal crash.
  let noiseBuf = null;
  function noise(dur, vol, filter, freq, q, delay = 0) {
    if (!noiseBuf) {
      noiseBuf = audioCtx.createBuffer(1, audioCtx.sampleRate, audioCtx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const src = audioCtx.createBufferSource(), f = audioCtx.createBiquadFilter(), g = audioCtx.createGain();
    src.buffer = noiseBuf; f.type = filter; f.frequency.value = freq; f.Q.value = q;
    src.connect(f); f.connect(g); g.connect(audioCtx.destination);
    const t0 = audioCtx.currentTime + delay;
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.start(t0, Math.random() * 0.5); src.stop(t0 + dur);
  }
  // a drum body: a sine that thumps down to its note (the skin stretching) and rings out
  function thump(f0, f1, dur, vol) {
    const osc = audioCtx.createOscillator(), g = audioCtx.createGain(), t0 = audioCtx.currentTime;
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f0, t0);
    osc.frequency.exponentialRampToValueAtTime(f1, t0 + 0.07);
    osc.connect(g); g.connect(audioCtx.destination);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.004);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.start(t0); osc.stop(t0 + dur);
  }
  function drumHit(k, vol = 0.32) {
    if (!audioCtx) return;
    if (k === 0 || k === 4) {
      // snare: a tight tone plus the rattle of the wires
      thump(330, 190, 0.16, vol * 0.8);
      noise(0.22, vol * 0.7, 'bandpass', 3200, 0.7);
      noise(0.08, vol * 0.5, 'highpass', 6000, 0.5);
      if (k === 4) { noise(1.3, vol * 0.35, 'highpass', 7000, 0.4, 0.01); noise(0.9, vol * 0.25, 'bandpass', 4500, 1.2, 0.01); }   // CRASH!
    } else if (k === 2) {
      // the big bass drum: a deep BOOM with a soft beater click
      thump(150, 48, 0.6, vol * 1.3);
      thump(90, 40, 0.35, vol * 0.6);
      noise(0.025, vol * 0.4, 'lowpass', 2500, 0.7);
    } else {
      // toms: round and pitched, the high one first
      const f = k === 1 ? 175 : 115;
      thump(f * 1.7, f, 0.45, vol);
      noise(0.05, vol * 0.3, 'bandpass', 1500, 0.8);
    }
  }
  // CIRCUS SEALS: a springy pad, three seals in a row and a target to land on (all along the piece), how
  // high a seal's nose is, how long one toss takes, and how fast you roll away at the end.
  const SEAL_PAD = 0, SEAL_B = [6.5, 13, 19.5], SEAL_LAND = 25, SEAL_K = 0.4, SEAL_NOSE = 11.2 * SEAL_K, SEAL_T = 0.85, SEAL_OUT = 10;
  const SEAL_STOPS = [[SEAL_PAD, 0], ...SEAL_B.map((b) => [b, SEAL_NOSE]), [SEAL_LAND, 0]];
  // where toss number `leg` is after a fraction u of it: a true fall under gravity (space's low gravity
  // just makes it slower, so the shape is the same in every world). Fills out = [b, y].
  function sealArc(from, leg, u, out) {
    const to = SEAL_STOPS[leg + 1];
    out[0] = from[0] + (to[0] - from[0]) * u;
    out[1] = from[1] + (to[1] - from[1]) * u + GRAVITY * SEAL_T * SEAL_T / 2 * u * (1 - u);
    return out;
  }
  // a boing for each seal, higher every time, and an "arf arf!"
  function sfxSeal(n, vol = 1) {
    const f = [1, 1.26, 1.5][n];
    sweep(200 * f, 800 * f, 0.26, 'sine', 0.14 * vol);
    for (const d of [0.1, 0.25]) sweep(520 * f, 270 * f, 0.1, 'sawtooth', 0.05 * vol, d);
  }
  const xylo = { song: 0, pos: 0, races: 0 };
  function xyloReset() { xylo.song = xylo.races++ % XYLO_SONGS.length; xylo.pos = 0; }
  function xyloNext() {
    const song = XYLO_SONGS[xylo.song];
    if (xylo.pos === 0) say('♪ ' + song.name + ' ♪', 3);
    const n = song.notes[xylo.pos % song.notes.length];
    xylo.pos++;
    return n;
  }
  function sweep(f1, f2, duration, type = 'square', vol = 0.1, delay = 0) {
    if (!audioCtx) return;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.connect(gain); gain.connect(audioCtx.destination);
    const t0 = audioCtx.currentTime + delay;
    osc.frequency.setValueAtTime(f1, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, f2), t0 + duration);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + duration);
    osc.start(t0); osc.stop(t0 + duration);
  }
  const sfxPlace  = () => { beep(520, 0.07, 'square', 0.09); beep(780, 0.09, 'square', 0.08, 0.06); };
  const sfxUndo   = () => sweep(500, 220, 0.14, 'triangle', 0.12);
  const sfxNope   = () => beep(160, 0.15, 'triangle', 0.12);
  const sfxSelect = () => beep(660, 0.04, 'square', 0.05);
  const sfxJump   = () => sweep(300, 600, 0.12, 'triangle', 0.1);
  const sfxStar   = () => { beep(988, 0.07, 'square', 0.07); beep(1319, 0.12, 'square', 0.07, 0.06); };
  const sfxBoing  = () => sweep(220, 660, 0.18, 'square', 0.08);
  const sfxBonk   = () => sweep(180, 90, 0.16, 'triangle', 0.14);
  const sfxBoost  = () => sweep(220, 1200, 0.35, 'sawtooth', 0.06);
  const sfxPoof   = () => sweep(700, 200, 0.25, 'triangle', 0.1);
  const sfxCount  = (go) => beep(go ? 880 : 440, go ? 0.35 : 0.15, 'square', 0.1);
  const sfxFinish = () => [523, 659, 784, 1047].forEach((f, i) => beep(f, 0.18, 'square', 0.09, i * 0.11));

  // ---------- three.js setup ----------
  // The kid's room is huge (walls and blocks hundreds of units away), so depth needs to be precise or
  // faces far off flicker through each other. A 24-bit depth buffer with the near plane at 0.6 is plenty.
  // Logarithmic depth is only the fallback for a coarse 16-bit buffer: it makes every pixel work out its own
  // depth, so a tablet can't skip the pixels hidden behind others, which is very slow.
  const glOpts = { alpha: true, depth: true, stencil: true, antialias: true, powerPreference: 'high-performance' };
  const gl = view.getContext('webgl2', glOpts) || undefined;
  const renderer = new THREE.WebGLRenderer(Object.assign({ canvas: view, context: gl,
    logarithmicDepthBuffer: !gl || gl.getParameter(gl.DEPTH_BITS) < 24 }, glOpts));
  const FULL_RATIO = Math.min(window.devicePixelRatio || 1, 1.5);
  renderer.setPixelRatio(FULL_RATIO);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  // Tablets: a smaller shadow map and a smooth 3x3 blend (9 lookups a pixel instead of about 25). The weights
  // slide with the pixel's place in the shadow map's grid, so slanting edges come out smooth, not saw-toothed.
  let SHADOW_N = 2048;
  if (LITE) {
    const hard = 'shadow = texture2DCompare( shadowMap, shadowCoord.xy, shadowCoord.z );', chunk = THREE.ShaderChunk.shadowmap_pars_fragment;
    if (chunk.includes(hard)) {
      THREE.ShaderChunk.shadowmap_pars_fragment = chunk.replace(hard, `
        vec2 st = shadowCoord.xy * shadowMapSize, c0 = floor( st ), f = st - c0, d1 = 1.0 / shadowMapSize;
        c0 = ( c0 + 0.5 ) * d1;
        vec3 wx = vec3( 0.5 * ( 1.0 - f.x ) * ( 1.0 - f.x ), 0.5 + f.x - f.x * f.x, 0.5 * f.x * f.x );
        vec3 wy = vec3( 0.5 * ( 1.0 - f.y ) * ( 1.0 - f.y ), 0.5 + f.y - f.y * f.y, 0.5 * f.y * f.y );
        #define SHADOW_ROW( y ) dot( wx, vec3( texture2DCompare( shadowMap, c0 + vec2( - d1.x, y ), shadowCoord.z ), texture2DCompare( shadowMap, c0 + vec2( 0.0, y ), shadowCoord.z ), texture2DCompare( shadowMap, c0 + vec2( d1.x, y ), shadowCoord.z ) ) )
        shadow = dot( wy, vec3( SHADOW_ROW( - d1.y ), SHADOW_ROW( 0.0 ), SHADOW_ROW( d1.y ) ) );`);
      renderer.shadowMap.type = THREE.BasicShadowMap;
      SHADOW_N = 1536;
    }
  }

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x8fd8ff);
  scene.fog = new THREE.Fog(0x8fd8ff, 90, 260);

  // near plane 0.6: depth precision is much better far away, so flat things laid on others don't flicker
  const camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.6, 900);

  const hemi = new THREE.HemisphereLight(0xffffff, 0x5a7a3a, 1.7);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(SHADOW_N, SHADOW_N);
  sun.shadow.camera.left = -40; sun.shadow.camera.right = 40;
  sun.shadow.camera.top = 40; sun.shadow.camera.bottom = -40;
  sun.shadow.camera.near = 20; sun.shadow.camera.far = 110;   // sun sits ~57 away: a tight depth range keeps precision
  // a big depth bias left a lit ring right under a marble resting on the floor (the shadow only
  // started a bias-width away); a tiny bias plus a normal offset keeps contact shadows and no acne
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = 0.06;
  scene.add(sun);
  scene.add(sun.target);
  // the sun follows the camera; snapping it to whole shadow-map texels stops shadows shimmering
  const SUN_TEXEL = 80 / SHADOW_N;
  function placeSun(at) {
    const sx = Math.round(at.x / SUN_TEXEL) * SUN_TEXEL, sy = Math.round(at.y / SUN_TEXEL) * SUN_TEXEL, sz = Math.round(at.z / SUN_TEXEL) * SUN_TEXEL;
    sun.position.set(sx + 20, sy + 50, sz + 14);
    sun.target.position.set(sx, sy, sz);
  }

  function canvasTexture(w, h, draw) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  // Grass with a soft checker, so you can feel the height of the run.
  const groundTex = canvasTexture(64, 64, (g) => {
    g.fillStyle = '#6cc04a'; g.fillRect(0, 0, 64, 64);
    g.fillStyle = '#62b442'; g.fillRect(0, 0, 32, 32); g.fillRect(32, 32, 32, 32);
  });
  const repeatTex = (tex, n, nearest) => {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(n, n);
    if (nearest) tex.magFilter = THREE.NearestFilter;
    return tex;
  };
  repeatTex(groundTex, 150, true);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1200, 1200),
    new THREE.MeshLambertMaterial({ map: groundTex }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = GROUND_Y;
  ground.receiveShadow = true;
  scene.add(ground);

  const checkerTex = canvasTexture(64, 16, (g) => {
    for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) {
      g.fillStyle = (i + j) % 2 ? '#111' : '#fff';
      g.fillRect(i * 4, j * 4, 4, 4);
    }
  });
  checkerTex.magFilter = THREE.NearestFilter;

  // chevrons for boost pads; the texture scrolls so they look like they're rushing forward
  const boostTex = canvasTexture(64, 64, (g) => {
    g.fillStyle = '#0fbf8f'; g.fillRect(0, 0, 64, 64);
    g.strokeStyle = '#eafff7'; g.lineWidth = 9; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(10, 46); g.lineTo(32, 22); g.lineTo(54, 46); g.stroke();
  });
  boostTex.wrapS = boostTex.wrapT = THREE.RepeatWrapping;
  boostTex.repeat.set(2, 2);

  // conveyor belt: dark rubber with yellow arrows, scrolling up the ramp
  const beltTex = canvasTexture(64, 64, (g) => {
    g.fillStyle = '#2e2e38'; g.fillRect(0, 0, 64, 64);
    g.fillStyle = '#3c3c48'; for (let i = 0; i < 8; i++) g.fillRect(0, i * 8, 64, 3);
    g.strokeStyle = '#ffcc33'; g.lineWidth = 6; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(16, 44); g.lineTo(32, 26); g.lineTo(48, 44); g.stroke();
  });
  beltTex.wrapS = beltTex.wrapT = THREE.RepeatWrapping;
  beltTex.repeat.set(2, 3);

  // brushed gold for the stars: fine scratches over a near-white base (the gold is in the star's own colours)
  const goldTex = canvasTexture(128, 128, (g) => {
    g.fillStyle = '#f4f4f4'; g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 260; i++) {
      g.fillStyle = i % 2 ? 'rgba(255,255,255,0.35)' : 'rgba(150,90,0,0.07)';
      g.fillRect((i * 47) % 128, (i * 83) % 128, 1, 8 + (i * 13) % 22);
    }
  });

  const MAT = {
    // forceSinglePass: three.js otherwise draws a two-sided see-through mesh twice and re-checks its whole
    // material both times, every frame -- by far the slowest thing on a tablet
    wall: new THREE.MeshStandardMaterial({ color: 0xcff6ff, transparent: true, opacity: 0.3,
      roughness: 0.1, side: THREE.DoubleSide, depthWrite: false, forceSinglePass: true }),
    rail: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4, side: THREE.DoubleSide }),
    pillar: new THREE.MeshStandardMaterial({ color: 0x9aa7c0, roughness: 0.7 }),
    red: new THREE.MeshStandardMaterial({ color: 0xff4a4a, roughness: 0.4 }),
    yellow: new THREE.MeshStandardMaterial({ color: 0xffd23f, roughness: 0.4 }),
    white: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x3a3f58, roughness: 0.6, side: THREE.DoubleSide }),
    boost: new THREE.MeshBasicMaterial({ map: boostTex, transparent: true, opacity: 0.9 }),
    star: new THREE.MeshStandardMaterial({ map: goldTex, vertexColors: true, emissive: 0x6b3d00, roughness: 0.3, metalness: 0.1 }),
    checker: new THREE.MeshStandardMaterial({ map: checkerTex, roughness: 0.6 }),
    ghostOk: new THREE.MeshBasicMaterial({ color: 0x5dff8a, transparent: true, opacity: 0.45,
      side: THREE.DoubleSide, depthWrite: false, forceSinglePass: true }),
    ghostBad: new THREE.MeshBasicMaterial({ color: 0xff5050, transparent: true, opacity: 0.45,
      side: THREE.DoubleSide, depthWrite: false, forceSinglePass: true }),
  };
  Object.assign(MAT, {
    blocks: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }),
    belt: new THREE.MeshBasicMaterial({ map: beltTex }),
    seesaw: new THREE.MeshStandardMaterial({ color: 0xc8843a, roughness: 0.7 }),
    cannon: new THREE.MeshStandardMaterial({ color: 0x3b4252, roughness: 0.35, metalness: 0.6 }),
    wheel: new THREE.MeshStandardMaterial({ color: 0x7a4a24, roughness: 0.8 }),
    tileA: new THREE.MeshStandardMaterial({ color: 0x818cf8, roughness: 0.5 }),
    tileB: new THREE.MeshStandardMaterial({ color: 0xa5b4fc, roughness: 0.5 }),
    wind: new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false }),
    // the tube is always see-through, whatever the world's walls are made of
    glass: new THREE.MeshStandardMaterial({ color: 0xcff6ff, transparent: true, opacity: 0.28,
      roughness: 0.1, side: THREE.DoubleSide, depthWrite: false, forceSinglePass: true }),
    tramp: new THREE.MeshStandardMaterial({ color: 0x23232e, roughness: 0.9 }),
    black: new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.4 }),
    cactus: new THREE.MeshStandardMaterial({ color: 0x4f8a3a, roughness: 0.8 }),
    duck: new THREE.MeshStandardMaterial({ color: 0xffd400, roughness: 0.35 }),
    beak: new THREE.MeshStandardMaterial({ color: 0xff8a00, roughness: 0.4 }),
    column: new THREE.MeshStandardMaterial({ color: 0x9aa7c0, roughness: 0.5 }),
  });
  const PLANET_MATS = [0xff8a3d, 0x6fc3ff, 0xc89bff, 0x7dff9a].map((c) =>
    new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, emissive: c, emissiveIntensity: 0.25 }));

  // ---------- World pictures (track floors, grounds, skies) ----------
  // Track floors get UVs: u runs across the floor, v along it (one tile every 6 units).
  const TEX = {
    // wooden planks laid across the track
    plank: repeatTex(canvasTexture(64, 64, (g) => {
      for (let i = 0; i < 4; i++) {
        g.fillStyle = ['#e2b07a', '#d6a26c', '#e8ba86', '#d09a62'][i]; g.fillRect(0, i * 16, 64, 16);
        g.fillStyle = 'rgba(120,70,30,0.25)';
        for (let k = 0; k < 3; k++) g.fillRect((i * 23 + k * 19) % 64, i * 16 + 4 + k * 4, 18, 1);
        g.fillStyle = '#7a4a22'; g.fillRect(0, i * 16 + 15, 64, 1);
        g.fillStyle = '#5a3416'; g.fillRect(5, i * 16 + 7, 2, 2); g.fillRect(57, i * 16 + 7, 2, 2);
      }
    }), 1),
    // a toy car track: light so the orange tint shows, with two lane grooves
    toyTrack: repeatTex(canvasTexture(64, 64, (g) => {
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, 64, 64);
      g.fillStyle = '#e6e6e6'; g.fillRect(17, 0, 6, 64); g.fillRect(41, 0, 6, 64);
      g.fillStyle = '#d0d0d0'; g.fillRect(0, 0, 3, 64); g.fillRect(61, 0, 3, 64);
    }), 1),
    // metal panels for space; the glow map lights the seams in the piece's colour
    panel: repeatTex(canvasTexture(64, 64, (g) => {
      g.fillStyle = '#c8cde0'; g.fillRect(0, 0, 64, 64);
      g.fillStyle = '#aab0c8'; g.fillRect(4, 4, 26, 26); g.fillRect(34, 34, 26, 26);
      g.fillStyle = '#ffffff'; g.fillRect(0, 31, 64, 2); g.fillRect(31, 0, 2, 64);
    }), 1),
    panelGlow: repeatTex(canvasTexture(64, 64, (g) => {
      g.fillStyle = '#000000'; g.fillRect(0, 0, 64, 64);
      g.fillStyle = '#ffffff'; g.fillRect(0, 31, 64, 2); g.fillRect(31, 0, 2, 64);
      g.fillRect(2, 0, 1, 64); g.fillRect(61, 0, 1, 64);
    }), 1),
    ice: repeatTex(canvasTexture(64, 64, (g) => {
      g.fillStyle = '#dff6ff'; g.fillRect(0, 0, 64, 64);
      g.strokeStyle = 'rgba(255,255,255,0.95)'; g.lineWidth = 1.5;
      for (const [x0, y0, x1, y1] of [[4, 10, 30, 22], [30, 22, 40, 50], [30, 22, 60, 16], [10, 40, 26, 60], [44, 4, 52, 28]]) {
        g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
      }
      g.fillStyle = 'rgba(140,200,255,0.35)';
      for (let i = 0; i < 6; i++) g.fillRect((i * 29) % 60, (i * 17) % 60, 10, 3);
    }), 1),
    portal: (() => {
      const t = canvasTexture(128, 128, (g) => {
        const gr = g.createRadialGradient(64, 64, 4, 64, 64, 64);
        gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.5, '#bbbbbb'); gr.addColorStop(1, '#666666');
        g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
        g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 5;
        for (let arm = 0; arm < 4; arm++) {
          g.beginPath();
          for (let k = 0; k <= 40; k++) {
            const r = k * 1.6, ang = arm * Math.PI / 2 + k * 0.12;
            const x = 64 + Math.cos(ang) * r, y = 64 + Math.sin(ang) * r;
            if (k === 0) g.moveTo(x, y); else g.lineTo(x, y);
          }
          g.stroke();
        }
      });
      t.center.set(0.5, 0.5);
      return t;
    })(),
  };
  const GROUND_TEX = {
    grass: groundTex,
    sand: repeatTex(canvasTexture(64, 64, (g) => {
      g.fillStyle = '#ecd2a4'; g.fillRect(0, 0, 64, 64);
      for (let i = 0; i < 90; i++) {
        g.fillStyle = i % 3 ? 'rgba(170,120,60,0.25)' : 'rgba(255,240,200,0.4)';
        g.fillRect((i * 37) % 64, (i * 53 + (i >> 3)) % 64, 2, 2);
      }
    }), 150),
    moon: repeatTex(canvasTexture(256, 256, (g) => {
      g.fillStyle = '#8d8d99'; g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 160; i++) {
        g.fillStyle = i % 2 ? 'rgba(60,60,75,0.18)' : 'rgba(200,200,215,0.18)';
        g.fillRect((i * 71) % 256, (i * 113) % 256, 3, 3);
      }
      for (const [x, y, r] of [[50, 60, 26], [170, 40, 16], [200, 170, 34], [80, 190, 18], [130, 120, 10], [30, 140, 8]]) {
        g.fillStyle = 'rgba(55,55,70,0.45)'; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
        g.strokeStyle = 'rgba(210,210,225,0.55)'; g.lineWidth = 3; g.beginPath(); g.arc(x + 1, y + 1, r, Math.PI * 0.8, Math.PI * 1.9); g.stroke();
      }
    }), 25),
    // giant floorboards -- the marbles are tiny toys on a bedroom floor
    woodfloor: repeatTex(canvasTexture(64, 64, (g) => {
      for (let i = 0; i < 4; i++) {
        g.fillStyle = ['#c98d55', '#bf8248', '#d29860', '#c4874e'][i]; g.fillRect(i * 16, 0, 16, 64);
        g.fillStyle = '#8a5a30'; g.fillRect(i * 16 + 15, 0, 1, 64);
        g.fillRect(i * 16, (i * 23) % 64, 16, 1);
      }
    }), 30),
  };
  const westSky = canvasTexture(2, 256, (g) => {
    const gr = g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, '#5a3d8a'); gr.addColorStop(0.45, '#e8708a'); gr.addColorStop(0.75, '#ffb46a'); gr.addColorStop(1, '#ffe0a0');
    g.fillStyle = gr; g.fillRect(0, 0, 2, 256);
  });

  const mixHex = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t);

  // Worlds dress the same track up as somewhere else. `gravity` scales how hard marbles fall
  // (space is floatier); jumps and launch pads scale with it so they still land in the same spot.
  const WORLDS = [
    { id: 'park', name: 'PARK', sky: 0x8fd8ff, fog: [0x8fd8ff, 90, 260], hemi: [0xffffff, 0x5a7a3a, 1.7],
      sun: [0xffffff, 2.2], ground: 'grass', wall: [0xcff6ff, 0.3], rail: 0xffffff, pillar: [0x9aa7c0, 0.22],
      obs: [0xff4a4a, 0xffd23f, 0xffffff, 0x3a3f58], ui: '#7ee08a',
      floor: (c) => ({ color: c }) },
    { id: 'west', name: 'WILD WEST', sky: 'west', fog: [0xf3a86c, 170, 620], hemi: [0xfff0dc, 0x9a7a5a, 1.5],
      sun: [0xffe0b8, 2.4], ground: 'sand', wall: [0x9a6a3a, 1], rail: 0x6b4423, pillar: [0x7a4f2a, 0.32],
      obs: [0xc0562a, 0xe8a33c, 0xf3e2c0, 0x5a3a20], ui: '#ffb46a',
      floor: (c) => ({ map: TEX.plank, color: mixHex(c, 0xffffff, 0.65), roughness: 0.85 }) },
    { id: 'toys', name: "KID'S ROOM", sky: 0xfff1d6, fog: [0xfff1d6, 380, 900], hemi: [0xfff6e8, 0x8a6a4a, 1.6],
      sun: [0xfff0d0, 2.0], ground: 'woodfloor', wall: [0xfff7a0, 0.35], rail: 0xff3b3b, pillar: 'blocks',
      obs: [0xff3030, 0xffd000, 0xffffff, 0x2f6bff], ui: '#ff9fbf',
      floor: (c) => ({ map: TEX.toyTrack, color: mixHex(c, 0xff7a10, 0.65), roughness: 0.35 }) },
    { id: 'space', name: 'OUTER SPACE', sky: 0x05040f, fog: [0x05040f, 300, 900], hemi: [0x9fa8ff, 0x302040, 1.1],
      sun: [0xffffff, 2.6], ground: 'moon', gravity: 0.7, wall: [0x5ff3ff, 0.22, 0x1890b0], rail: 0x5ff3ff,
      railGlow: true, pillar: [0x8890b0, 0.2], obs: [0xff3df0, 0x7dfcff, 0xe8ecff, 0x2a2d45], obsGlow: true, ui: '#c8a8ff',
      floor: (c) => ({ map: TEX.panel, color: mixHex(c, 0x9098b8, 0.55), emissive: c, emissiveMap: TEX.panelGlow,
        emissiveIntensity: 0.9, roughness: 0.45, metalness: 0.35 }) },
  ];
  // story levels go round the worlds
  const LEVEL_WORLDS = ['park', 'west', 'toys', 'space'];
  LEVELS.forEach((L, i) => { L.world = LEVEL_WORLDS[i % LEVEL_WORLDS.length]; });
  const worldById = (id) => WORLDS.find((w) => w.id === id) || WORLDS[0];
  let world = null;
  let gravScale = 1;

  const floorMats = {};
  function floorMat(type) {
    const key = world.id + ':' + type;
    if (!floorMats[key]) {
      const opts = PIECES[type].ice
        ? { map: TEX.ice, color: 0xffffff, roughness: 0.06, metalness: 0.15 }
        : world.floor(PIECES[type].color);
      floorMats[key] = new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.55, side: THREE.DoubleSide }, opts));
    }
    return floorMats[key];
  }

  // Swap the sky, ground, lights and shared materials over to another world.
  function setWorld(id) {
    const w = worldById(id);
    if (w === world) return;
    world = w;
    gravScale = w.gravity || 1;
    scene.background = w.sky === 'west' ? westSky : new THREE.Color(w.sky);
    scene.fog.color.setHex(w.fog[0]); scene.fog.near = w.fog[1]; scene.fog.far = w.fog[2];
    hemi.color.setHex(w.hemi[0]); hemi.groundColor.setHex(w.hemi[1]); hemi.intensity = w.hemi[2];
    sun.color.setHex(w.sun[0]); sun.intensity = w.sun[1];
    ground.material.map = GROUND_TEX[w.ground];
    ground.material.needsUpdate = true;
    const wall = MAT.wall, solid = w.wall[1] >= 1;
    wall.color.setHex(w.wall[0]); wall.opacity = w.wall[1];
    wall.transparent = !solid; wall.depthWrite = solid; wall.roughness = solid ? 0.8 : 0.1;
    wall.emissive.setHex(w.wall[2] || 0);
    wall.needsUpdate = true;
    MAT.rail.color.setHex(w.rail);
    MAT.rail.emissive.setHex(w.railGlow ? w.rail : 0);
    MAT.rail.emissiveIntensity = 0.7;
    MAT.pillar.color.setHex(w.pillar === 'blocks' ? 0x9aa7c0 : w.pillar[0]);
    MAT.pillar.metalness = w.id === 'space' ? 0.6 : 0;
    MAT.column.color.setHex(w.pillar === 'blocks' ? 0x4d9bff : w.pillar[0]);
    ['red', 'yellow', 'white', 'dark'].forEach((k, i) => {
      MAT[k].color.setHex(w.obs[i]);
      MAT[k].emissive.setHex(w.obsGlow && i < 2 ? w.obs[i] : 0);
      MAT[k].emissiveIntensity = 0.45;
      MAT[k].roughness = w.id === 'park' || w.id === 'toys' ? 0.85 : 0.45;   // soft and squishy-looking
    });
    MAT.rail.roughness = w.id === 'park' || w.id === 'toys' ? 0.9 : 0.4;
    // soft rails glow a touch from inside so the cushions stay bright, not grey, in shade
    if (!w.railGlow) { MAT.rail.emissive.setHex(w.id === 'park' || w.id === 'toys' ? w.rail : 0); MAT.rail.emissiveIntensity = w.id === 'park' ? 0.28 : w.id === 'toys' ? 0.18 : 0.7; }
    buildDecor();
  }

  const GEO = {
    box: new THREE.BoxGeometry(1, 1, 1),
    cyl: new THREE.CylinderGeometry(1, 1, 1, 20),
    marble: new THREE.SphereGeometry(R, 28, 18),
    // a chunky gold star: every arm folds along a ridge that runs up to a raised middle, front and back.
    // Each flat side has its own shade baked in (lit from the upper left), so the folds show in any light.
    star: (() => {
      const OUT = 0.42, IN = 0.19, DEEP = 0.15, TIP = 0.018;   // TIP: half the width of the blunted points
      const pos = [], col = [], uv = [];
      const a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3(), c = new THREE.Color();
      const lamp = new THREE.Vector3(-0.62, 0.55, 0.56).normalize();
      const dark = new THREE.Color(0xd98200), light = new THREE.Color(0xffe45c);
      for (const side of [1, -1]) {
        // x is mirrored on the back, so both sides look the same when they face you
        const tri = (p, q, r) => {
          n.crossVectors(a.subVectors(q, p), b.subVectors(r, p)).normalize();
          c.copy(dark).lerp(light, THREE.MathUtils.clamp(0.12 + n.dot(lamp) * 0.95, 0, 1));
          for (const v of [p, q, r]) {
            pos.push(v.x * side, v.y, v.z * side);
            col.push(c.r, c.g, c.b);
            uv.push(v.x + 0.5, v.y + 0.5);
          }
        };
        const mid = new THREE.Vector3(0, 0, DEEP);
        for (let i = 0; i < 5; i++) {
          const ang = Math.PI / 2 + i * Math.PI * 2 / 5, ux = Math.cos(ang), uy = Math.sin(ang);
          const at = (along, across, z) => new THREE.Vector3(ux * along - uy * across, uy * along + ux * across, z);
          const inX = IN * Math.cos(Math.PI / 5), inY = IN * Math.sin(Math.PI / 5);
          const ridge = at(OUT - TIP, 0, 0.02), end = at(OUT, 0, 0);
          for (const s of [1, -1]) {
            const notch = at(inX, inY * s, 0), corner = at(OUT - TIP, TIP * s, 0);
            const add = (p, q, r) => (s > 0 ? tri(p, q, r) : tri(p, r, q));
            add(mid, ridge, notch); add(ridge, corner, notch); add(ridge, end, corner);
          }
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.computeVertexNormals();   // no shared corners, so every side stays flat
      return g;
    })(),
    sphere: new THREE.SphereGeometry(1, 20, 14),
    bead: new THREE.SphereGeometry(1, 10, 6),                    // for tiny or far-off round things
    ball: new THREE.SphereGeometry(1, 14, 9),
    rod: new THREE.CylinderGeometry(1, 1, 1, 6, 1, true),
    pole: new THREE.CylinderGeometry(1, 1, 1, 14, 1, true),      // no ends: they're buried in the track and the ground
    torus: new THREE.TorusGeometry(1, 0.06, 8, 32),
    arch: new THREE.TorusGeometry(1, 0.1, 10, 32, Math.PI),
    halfDisc: new THREE.CircleGeometry(1, 32, 0, Math.PI),
    cone: new THREE.ConeGeometry(1, 1, 16),
  };

  // ---------- Joining still things together ----------
  // Every mesh is a separate order to the graphics chip, and a tablet can only take a couple of hundred a
  // frame. So whatever never moves is baked into a few big meshes: one per material (and per `chunkOf`
  // group, so parts out of view can still be skipped).
  const sharedGeo = new Set(Object.values(GEO));
  const still = (...ms) => { for (const m of ms) m.userData.still = true; return ms[0]; };
  function joinMeshes(list, chunkOf) {
    const bins = new Map(), nm = new THREE.Matrix3(), v = new THREE.Vector3();
    for (const m of list) {
      const key = [m.material.uuid, m.castShadow, m.receiveShadow, chunkOf(m)].join('|');
      if (!bins.has(key)) bins.set(key, []);
      bins.get(key).push(m);
    }
    const out = [];
    for (const ms of bins.values()) {
      const mat = ms[0].material;
      let nv = 0, ni = 0;
      for (const { geometry: g } of ms) { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
      if (!nv) continue;
      const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), idx = new (nv > 65535 ? Uint32Array : Uint16Array)(ni);
      const uv = mat.map || mat.emissiveMap ? new Float32Array(nv * 2) : null, col = mat.vertexColors ? new Float32Array(nv * 3) : null;
      let o = 0, k = 0;
      for (const m of ms) {
        const g = m.geometry, P = g.attributes.position, N = g.attributes.normal;
        nm.getNormalMatrix(m.matrixWorld);
        for (let i = 0; i < P.count; i++) {
          v.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld).toArray(pos, (o + i) * 3);
          v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize().toArray(nrm, (o + i) * 3);
        }
        if (uv && g.attributes.uv) uv.set(g.attributes.uv.array, o * 2);
        if (col) col.set(g.attributes.color.array, o * 3);
        if (g.index) for (let i = 0; i < g.index.count; i++) idx[k++] = o + g.index.array[i];
        else for (let i = 0; i < P.count; i++) idx[k++] = o + i;
        o += P.count;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
      if (uv) g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      if (col) g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.setIndex(new THREE.BufferAttribute(idx, 1));
      const big = new THREE.Mesh(g, mat);
      big.castShadow = ms[0].castShadow; big.receiveShadow = ms[0].receiveShadow;
      big.matrixAutoUpdate = false;
      out.push(big);
    }
    return out;
  }
  // bake a freshly built track: six pieces in a row to a chunk
  function joinTrack(group, starts) {
    const list = [], chunk = new Map();
    group.updateMatrixWorld(true);
    group.children.forEach((c, i) => {
      let n = 0;
      while (n + 1 < starts.length && starts[n + 1] <= i) n++;
      if (c.userData.still) { list.push(c); chunk.set(c, n / 6 | 0); }
    });
    const joined = joinMeshes(list, (m) => chunk.get(m));
    group.remove(...list);
    for (const m of list) if (!sharedGeo.has(m.geometry) && !m.userData.round) m.geometry.dispose();
    if (joined.length) group.add(...joined);
  }

  // ---------- Scenery round the track, per world ----------
  let decorGroup = null;
  let decorProps = [];      // { obj, r } -- hidden when it would poke through the track
  let decorAnim = [];       // things that move (tumbleweeds, the sky in space)
  let decorSrc = null, decorJoined = [], decorKey = null;   // the still scenery's own pieces, and the baked meshes on show
  function disposeTree(g) {
    g.traverse((o) => {
      if (o.geometry && !sharedGeo.has(o.geometry)) o.geometry.dispose();
      if (o.material && o.material.userData.decor) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); }
    });
  }
  function buildDecor() {
    if (decorGroup) { scene.remove(decorGroup); disposeTree(decorGroup); disposeTree(decorSrc); }
    decorGroup = new THREE.Group(); decorSrc = new THREE.Group();
    decorJoined = []; decorKey = null;
    decorProps = []; decorAnim = [];
    const rng = mulberry32(99 + world.id.charCodeAt(0) * 31);
    if (DECOR[world.id]) DECOR[world.id](decorSrc, rng);
    decorSrc.children.filter((o) => o.userData.moves).forEach((o) => decorGroup.add(o));
    scene.add(decorGroup);
  }
  const dmat = (opts) => {
    // fully matte things use the simpler material: they have no shine to lose
    const matte = opts.roughness >= 0.9, o = Object.assign({ roughness: 0.7 }, opts);
    if (matte) delete o.roughness;
    const m = matte ? new THREE.MeshLambertMaterial(o) : new THREE.MeshStandardMaterial(o);
    m.userData.decor = true;
    return m;
  };
  const dbasic = (opts) => {
    const m = new THREE.MeshBasicMaterial(opts);
    m.userData.decor = true;
    return m;
  };
  function mesh(geo, mat, x, y, z, sx, sy, sz) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.scale.set(sx, sy === undefined ? sx : sy, sz === undefined ? sx : sz);
    return m;
  }
  // somewhere on the ground round the track (r: how many grid cells it needs clear)
  function placeProp(g, obj, x, z, r) {
    obj.position.x = x; obj.position.z = z;
    g.add(obj);
    if (r !== undefined) decorProps.push({ obj, r });
    return obj;
  }
  const spot = (rng, spread = 215) => [(rng() * 2 - 1) * spread, (rng() * 2 - 1) * spread];

  // Hides scenery that would stick through the track or its pillars.
  function hideDecorOnTrack(pls) {
    const cells = [];
    for (const pl of pls) for (const c of cellKeys(pl).cells) cells.push(c);
    for (const p of decorProps) {
      const cx = Math.round(p.obj.position.x / S), cz = Math.round(p.obj.position.z / S);
      p.obj.visible = !cells.some(([x, z]) => Math.abs(x - cx) <= p.r && Math.abs(z - cz) <= p.r);
    }
    // bake what's left (again only when something different is hidden)
    const key = decorProps.map((p) => +p.obj.visible).join('');
    if (key === decorKey) return;
    decorKey = key;
    for (const m of decorJoined) { decorGroup.remove(m); m.geometry.dispose(); }
    decorSrc.updateMatrixWorld(true);
    const list = [];
    decorSrc.traverseVisible((o) => { if (o.isMesh) list.push(o); });
    decorJoined = joinMeshes(list, (m) => Math.floor(m.matrixWorld.elements[12] / 220) + ',' + Math.floor(m.matrixWorld.elements[14] / 220));
    if (decorJoined.length) decorGroup.add(...decorJoined);
  }

  const DECOR = {
    west(g, rng) {
      const G0 = GROUND_Y;
      const trunkGeo = new THREE.CylinderGeometry(1, 1, 1, 10);
      for (let i = 0; i < 45; i++) {
        const c = new THREE.Group(), h = 3 + rng() * 5, r = 0.5 + rng() * 0.3;
        c.add(mesh(trunkGeo, MAT.cactus, 0, G0 + h / 2, 0, r, h, r));
        c.add(mesh(GEO.ball, MAT.cactus, 0, G0 + h, 0, r));
        for (const s of [-1, 1]) {
          if (rng() < 0.25) continue;
          const ay = G0 + h * (0.35 + rng() * 0.3), al = 1 + rng() * 1.5;
          c.add(mesh(trunkGeo, MAT.cactus, s * (r + 0.45), ay, 0, r * 0.6, 0.9, r * 0.6).rotateZ(Math.PI / 2));
          c.add(mesh(trunkGeo, MAT.cactus, s * (r + 0.9), ay + al / 2, 0, r * 0.6, al, r * 0.6));
          c.add(mesh(GEO.ball, MAT.cactus, s * (r + 0.9), ay + al, 0, r * 0.6));
        }
        c.rotation.y = rng() * 6;
        const [x, z] = spot(rng);
        placeProp(g, c, x, z, 1);
      }
      const rockMat = dmat({ color: 0xa0603a, flatShading: true });
      const rockGeo = new THREE.DodecahedronGeometry(1);
      for (let i = 0; i < 25; i++) {
        const s = 1 + rng() * 2.5;
        const [x, z] = spot(rng);
        placeProp(g, mesh(rockGeo, rockMat, 0, G0 + s * 0.3, 0, s * 1.3, s * 0.7, s), x, z, 1);
      }
      // tumbleweeds roll across the desert
      const weedMat = dmat({ color: 0xa07a40, wireframe: true });
      const weedGeo = new THREE.IcosahedronGeometry(1, 1);
      for (let i = 0; i < 9; i++) {
        const r = 0.8 + rng() * 0.5, sp = 3 + rng() * 4, z = (rng() * 2 - 1) * 200;
        const w = mesh(weedGeo, weedMat, (rng() * 2 - 1) * 230, G0 + r, z, r);
        w.userData.moves = true;
        g.add(w);
        decorAnim.push((dt, t) => {
          w.position.x += sp * dt;
          if (w.position.x > 240) w.position.x = -240;
          w.position.y = G0 + r + Math.abs(Math.sin(t * sp * 0.5 + i)) * 0.8;
          w.rotation.z -= sp * dt / r;
        });
      }
      // big red mesas far away
      const mesaMat = dmat({ color: 0xb8562e, flatShading: true, roughness: 0.9 });
      for (let i = 0; i < 14; i++) {
        const ang = i / 14 * Math.PI * 2 + rng() * 0.3, d = 330 + rng() * 120;
        const r = 25 + rng() * 35, h = 30 + rng() * 50;
        const geo = new THREE.CylinderGeometry(r * 0.8, r, h, 7);
        g.add(mesh(geo, mesaMat, Math.cos(ang) * d, G0 + h / 2, Math.sin(ang) * d, 1));
      }
    },

    toys(g, rng) {
      const G0 = GROUND_Y;
      // a round rug in the middle of the floor
      const rug = new THREE.Mesh(new THREE.CircleGeometry(150, 48), dmat({ map: canvasTexture(256, 256, (c) => {
        ['#ff7aa8', '#ffd166', '#7ad3ff', '#9be37a', '#c9a0ff', '#ffffff'].forEach((col, i) => {
          c.fillStyle = col; c.beginPath(); c.arc(128, 128, 128 - i * 21, 0, Math.PI * 2); c.fill();
        });
      }), roughness: 1 }));
      rug.rotation.x = -Math.PI / 2;
      rug.position.y = G0 + 0.25;   // well clear of the floor so it doesn't flicker from far off
      rug.material.polygonOffset = true; rug.material.polygonOffsetFactor = -2; rug.material.polygonOffsetUnits = -2;
      rug.receiveShadow = true;
      g.add(rug);
      // the bedroom walls, with a window
      const paper = repeatTex(canvasTexture(64, 64, (c) => {
        c.fillStyle = '#bfe6ff'; c.fillRect(0, 0, 64, 64);
        c.fillStyle = '#e8f6ff'; c.fillRect(0, 0, 32, 64);
        c.fillStyle = '#ffe14f';
        c.beginPath(); c.arc(48, 16, 4, 0, Math.PI * 2); c.fill();
        c.beginPath(); c.arc(16, 48, 4, 0, Math.PI * 2); c.fill();
      }), 1);
      paper.repeat.set(14, 6);
      const wallMat = dmat({ map: paper, roughness: 0.9 });
      const ROOM = 340, WH = 280;
      for (let i = 0; i < 4; i++) {
        const wall = new THREE.Mesh(new THREE.PlaneGeometry(ROOM * 2, WH), wallMat);
        const ang = i * Math.PI / 2;
        wall.position.set(-Math.sin(ang) * ROOM, G0 + WH / 2, -Math.cos(ang) * ROOM);
        wall.rotation.y = ang;
        g.add(wall);
      }
      const win = new THREE.Mesh(new THREE.PlaneGeometry(160, 110), dbasic({ map: canvasTexture(64, 44, (c) => {
        c.fillStyle = '#8fd8ff'; c.fillRect(0, 0, 64, 44);
        c.fillStyle = '#ffffff';
        for (const [x, y, r] of [[14, 12, 6], [22, 10, 8], [30, 13, 5], [46, 26, 6], [53, 24, 7]]) { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); }
        c.fillStyle = '#ffe14f'; c.beginPath(); c.arc(54, 8, 5, 0, Math.PI * 2); c.fill();
      }) }));
      win.position.set(0, G0 + 150, -ROOM + 2.5);
      g.add(win);
      const frameMat = dmat({ color: 0xffffff });
      for (const [x, y, w, h] of [[0, 205, 170, 8], [0, 95, 170, 8], [-80, 150, 8, 118], [80, 150, 8, 118], [0, 150, 6, 110], [0, 150, 160, 6]]) {
        g.add(mesh(GEO.box, frameMat, x, G0 + y, -ROOM + 2, w, h, 4));
      }
      // a bed against the side wall
      const bed = new THREE.Group();
      bed.add(mesh(GEO.box, dmat({ color: 0x8a5a30 }), 0, G0 + 12, 0, 130, 24, 210));
      bed.add(mesh(GEO.box, dmat({ color: 0x5aa0ff }), 0, G0 + 30, 16.5, 134, 14, 183));   // overhangs the frame's foot: flush ends flickered
      bed.add(mesh(GEO.box, dmat({ color: 0xffffff }), 0, G0 + 32, -82, 90, 14, 34));
      bed.add(mesh(GEO.box, dmat({ color: 0x8a5a30 }), 0, G0 + 50, -106, 134, 100, 8));
      bed.rotation.y = Math.PI / 2;
      placeProp(g, bed, -ROOM + 106, 120, 15);
      // a big teddy bear in the corner
      const fur = dmat({ color: 0xb87a45, roughness: 1 }), snout = dmat({ color: 0xf0d2a8, roughness: 1 });
      const ted = new THREE.Group();
      ted.add(mesh(GEO.sphere, fur, 0, G0 + 24, 0, 24, 26, 22));
      ted.add(mesh(GEO.sphere, fur, 0, G0 + 60, 0, 17));
      for (const s of [-1, 1]) {
        ted.add(mesh(GEO.sphere, fur, s * 13, G0 + 74, 0, 7));
        ted.add(mesh(GEO.sphere, fur, s * 24, G0 + 30, 8, 8, 14, 8));
        ted.add(mesh(GEO.sphere, fur, s * 13, G0 + 6, 16, 9));
        ted.add(mesh(GEO.sphere, MAT.black, s * 6, G0 + 64, 15, 2));
      }
      ted.add(mesh(GEO.sphere, snout, 0, G0 + 56, 14, 7, 5, 5));
      ted.add(mesh(GEO.sphere, MAT.black, 0, G0 + 58, 19, 2));
      ted.rotation.y = -Math.PI * 0.75;
      placeProp(g, ted, ROOM - 60, ROOM - 60, 5);
      // giant alphabet blocks, crayons and balls all over the floor
      const blockMats = ['A', 'B', 'C', 'D', 'E', 'F'].map((ch, i) => dmat({ roughness: 0.5, map: canvasTexture(64, 64, (c) => {
        c.fillStyle = ['#ff4d4d', '#ffd23f', '#4d9bff', '#5dd36b', '#c084fc', '#ff9f43'][i]; c.fillRect(0, 0, 64, 64);
        c.strokeStyle = '#ffffff'; c.lineWidth = 6; c.strokeRect(5, 5, 54, 54);
        c.fillStyle = '#ffffff'; c.font = 'bold 40px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(ch, 32, 35);
      }) }));
      for (let i = 0; i < 26; i++) {
        const s = 5 + rng() * 6;
        const b = mesh(GEO.box, blockMats[i % 6], 0, G0 + s / 2, 0, s);
        b.rotation.y = rng() * 6;
        b.castShadow = true;
        const [x, z] = spot(rng, 230);
        placeProp(g, b, x, z, 1);
      }
      const crayonCols = [0xff3030, 0x2f6bff, 0x30c040, 0xffb000, 0xa040ff, 0xff70c0];
      const tubeGeo = new THREE.CylinderGeometry(1, 1, 1, 12);
      for (let i = 0; i < 12; i++) {
        const m = dmat({ color: crayonCols[i % 6], roughness: 0.6 });
        const c = new THREE.Group();
        c.add(mesh(tubeGeo, m, 0, 0, 0, 1.3, 14, 1.3));
        c.add(mesh(GEO.cone, m, 0, 8.5, 0, 1.3, 3, 1.3));
        c.add(mesh(tubeGeo, dmat({ color: 0xffffff }), 0, -2, 0, 1.35, 6, 1.35));
        c.rotation.z = Math.PI / 2;
        const holder = new THREE.Group();
        holder.add(c);
        holder.position.y = G0 + 1.3;
        holder.rotation.y = rng() * 6;
        const [x, z] = spot(rng, 230);
        placeProp(g, holder, x, z, 2);
      }
      const ballTex = canvasTexture(64, 32, (c) => {
        ['#ff4d4d', '#ffffff', '#4d9bff', '#ffd23f'].forEach((col, i) => { c.fillStyle = col; c.fillRect(i * 16, 0, 16, 32); });
      });
      const ballMat = dmat({ map: ballTex, roughness: 0.3 });
      for (let i = 0; i < 4; i++) {
        const r = 5 + rng() * 4;
        const b = mesh(GEO.sphere, ballMat, 0, G0 + r, 0, r);
        b.rotation.set(rng(), rng() * 6, rng());
        const [x, z] = spot(rng, 230);
        placeProp(g, b, x, z, 2);
      }
    },

    space(g, rng) {
      const G0 = GROUND_Y;
      // the sky moves with the camera, so the stars and planets always look far away
      const sky = new THREE.Group();
      const stars = canvasTexture(1024, 512, (c) => {
        c.fillStyle = '#04030c'; c.fillRect(0, 0, 1024, 512);
        for (const [x, y, r, col] of [[260, 200, 160, 'rgba(120,50,200,0.25)'], [760, 300, 200, 'rgba(40,90,220,0.22)'], [520, 120, 120, 'rgba(220,60,160,0.15)']]) {
          const gr = c.createRadialGradient(x, y, 0, x, y, r);
          gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)');
          c.fillStyle = gr; c.fillRect(0, 0, 1024, 512);
        }
        for (let i = 0; i < 900; i++) {
          c.fillStyle = i % 7 ? '#ffffff' : ['#ffd0a0', '#a0c8ff'][i % 2];
          const s = i % 23 ? 1 : 2;
          c.fillRect(Math.floor(rng() * 1024), Math.floor(rng() * 512), s, s);
        }
      });
      sky.add(new THREE.Mesh(new THREE.SphereGeometry(800, 32, 16),
        dbasic({ map: stars, side: THREE.BackSide, fog: false, depthWrite: false })));
      const planetTex = canvasTexture(128, 64, (c) => {
        ['#e8a060', '#c8784a', '#f0c890', '#b86a40', '#e0b080', '#c88a5a'].forEach((col, i) => { c.fillStyle = col; c.fillRect(0, i * 11, 128, 11); });
      });
      const planet = new THREE.Group();
      planet.add(mesh(GEO.sphere, dbasic({ map: planetTex, fog: false }), 0, 0, 0, 70));
      const ring = new THREE.Mesh(new THREE.RingGeometry(95, 130, 48), dbasic({ color: 0xe8d0a0, side: THREE.DoubleSide, transparent: true, opacity: 0.7, fog: false, forceSinglePass: true }));
      ring.rotation.x = Math.PI / 2 - 0.35;
      planet.add(ring);
      planet.position.set(-420, 260, -520);
      sky.add(planet);
      const earth = mesh(GEO.sphere, dbasic({ fog: false, map: canvasTexture(64, 32, (c) => {
        c.fillStyle = '#2f7bff'; c.fillRect(0, 0, 64, 32);
        c.fillStyle = '#3cc860';
        for (const [x, y, w, h] of [[6, 8, 12, 10], [28, 4, 10, 14], [44, 14, 14, 9], [20, 22, 8, 6]]) c.fillRect(x, y, w, h);
        c.fillStyle = '#ffffff'; c.fillRect(0, 0, 64, 3); c.fillRect(0, 29, 64, 3);
      }) }), 520, 180, 380, 28);
      sky.add(earth);
      sky.userData.moves = true;
      g.add(sky);
      decorAnim.push(() => { sky.position.copy(camera.position); });
      // craters, moon rocks, glowing crystals and little moon-base domes
      const craterMat = dmat({ color: 0x7a7a88, roughness: 1 });
      const craterGeo = new THREE.TorusGeometry(1, 0.22, 6, 20);
      for (let i = 0; i < 26; i++) {
        const r = 3 + rng() * 8;
        const c = mesh(craterGeo, craterMat, 0, G0 + 0.1, 0, r, r, r * 1.4);
        c.rotation.x = Math.PI / 2;
        const [x, z] = spot(rng);
        placeProp(g, c, x, z, 1);
      }
      const rockMat = dmat({ color: 0x9a9aa8, flatShading: true });
      const rockGeo = new THREE.DodecahedronGeometry(1);
      for (let i = 0; i < 24; i++) {
        const s = 0.8 + rng() * 2.2;
        const [x, z] = spot(rng);
        placeProp(g, mesh(rockGeo, rockMat, 0, G0 + s * 0.3, 0, s * 1.2, s * 0.8, s), x, z, 1);
      }
      const crystalGeo = new THREE.OctahedronGeometry(1);
      const crystalMats = [0x5ff3ff, 0xff5fe0, 0x9f7bff].map((c) => dmat({ color: c, emissive: c, emissiveIntensity: 0.7, roughness: 0.2, flatShading: true }));
      for (let i = 0; i < 18; i++) {
        const s = 1 + rng() * 1.6;
        const cr = mesh(crystalGeo, crystalMats[i % 3], 0, G0 + s * 1.6, 0, s, s * 2.4, s);
        cr.rotation.set(rng() * 0.4, rng() * 6, rng() * 0.4);
        const [x, z] = spot(rng);
        placeProp(g, cr, x, z, 1);
      }
      const domeMat = dmat({ color: 0xf0f2ff, roughness: 0.3, metalness: 0.2 });
      const domeGeo = new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2);
      const glow = dmat({ color: 0x5ff3ff, emissive: 0x5ff3ff, emissiveIntensity: 1 });
      for (let i = 0; i < 6; i++) {
        const r = 5 + rng() * 5;
        const d = new THREE.Group();
        d.add(mesh(domeGeo, domeMat, 0, G0, 0, r));
        d.add(mesh(GEO.torus, glow, 0, G0 + r * 0.3, 0, r * 0.96, r * 0.96, r * 3).rotateX(Math.PI / 2));
        const [x, z] = spot(rng);
        placeProp(g, d, x, z, 2);
      }
      // a rocket on its launch pad
      const rocket = new THREE.Group();
      const body = dmat({ color: 0xffffff, roughness: 0.3 }), red = dmat({ color: 0xff3b3b, roughness: 0.4 });
      rocket.add(mesh(new THREE.CylinderGeometry(1, 1, 1, 20), body, 0, G0 + 16, 0, 5, 24, 5));
      rocket.add(mesh(GEO.cone, red, 0, G0 + 34, 0, 5, 12, 5));
      for (let k = 0; k < 4; k++) {
        const fin = mesh(GEO.box, red, 0, G0 + 7, 0, 1, 10, 6);
        fin.position.x = Math.cos(k * Math.PI / 2) * 6; fin.position.z = Math.sin(k * Math.PI / 2) * 6;
        fin.rotation.y = -k * Math.PI / 2;
        rocket.add(fin);
      }
      rocket.add(mesh(GEO.sphere, glow, 0, G0 + 22, 5, 1.8, 1.8, 0.6));
      placeProp(g, rocket, 250, -60, 3);
    },
  };

  // ---------- Track layout (grid cells) ----------
  // A track is the list of piece types after the START piece. Each piece's exit decides
  // where the next one goes, so the run is always one connected chain.
  function exitOf(pl) {
    const def = PIECES[pl.type], len = def.len || 1;
    const dir = def.turn === 1 ? (pl.dir + 3) % 4 : def.turn === -1 ? (pl.dir + 1) % 4 : pl.dir;
    return { x: pl.x + DIRS[dir][0] * len, z: pl.z + DIRS[dir][1] * len, level: pl.level + (def.dl || 0), dir };
  }
  // A piece fills its cells from its lowest floor up to one level above its highest one
  // (head room, plus more for a loop), so tracks can only cross with room to spare.
  function cellKeys(pl) {
    const def = PIECES[pl.type], dl = def.dl || 0, f = DIRS[pl.dir];
    const lo = Math.min(pl.level, pl.level + dl), hi = Math.max(pl.level, pl.level + dl) + 1 + (def.tall || 0);
    const keys = [], cells = [];
    for (let k = 0; k < (def.len || 1); k++) {
      const x = pl.x + f[0] * k, z = pl.z + f[1] * k;
      cells.push([x, z]);
      for (let l = lo; l <= hi; l++) keys.push(x + ',' + z + ',' + l);
    }
    return { keys, cells, lo, hi };
  }
  function fits(pl, occ) {
    const { keys, cells, lo, hi } = cellKeys(pl);
    if (lo < 0 || hi - 1 - (PIECES[pl.type].tall || 0) > MAX_LEVEL) return false;
    if (cells.some(([x, z]) => Math.abs(x) > GRID_LIMIT || Math.abs(z) > GRID_LIMIT)) return false;
    return keys.every((k) => !occ.has(k));
  }
  function claim(pl, occ) { cellKeys(pl).keys.forEach((k) => occ.add(k)); }

  // Lays out START + types. Stops at the first piece that doesn't fit.
  function layout(types) {
    const occ = new Set();
    const pieces = [];
    let at = { x: 0, z: 0, level: START_LEVEL, dir: 0 };
    for (const type of ['start'].concat(types)) {
      const pl = { type, x: at.x, z: at.z, level: at.level, dir: at.dir };
      if (!fits(pl, occ)) break;
      claim(pl, occ);
      pieces.push(pl);
      at = exitOf(pl);
    }
    return { pieces, occ, next: at };
  }
  // A piece can go on the end if it fits AND there is still room for the finish after it.
  function canAdd(lay, type) {
    if (lay.pieces.length - 1 >= MAX_PIECES) return false;
    const pl = Object.assign({ type }, lay.next);
    if (!fits(pl, lay.occ)) return false;
    const occ = new Set(lay.occ);
    claim(pl, occ);
    return fits(Object.assign({ type: 'finish' }, exitOf(pl)), occ);
  }

  // ---------- Piece shapes ----------
  // Local frame of a piece: b runs along it (entry at -S/2, a long piece carries on into the
  // cells ahead), a runs to the right, y is up. A shape is made of sweeps -- floor strips
  // with a wall on each edge -- plus the centre path the computer marbles follow. Each frame
  // along a sweep: centre (a, y, b), direction (ta, tb), sideways (la, lb), floor normal
  // (na, ny, nb) and half width w.
  const LOOP_R = 3, LOOP_W = 1.3, LOOP_SHIFT = 1.6;
  // spiral: turn radius, lane half width, where the post stands along the piece, lane line
  const SP_R = 2.6, SP_W = 1.3, SP_C = 4, SP_X = -SP_R;
  // trampoline launch: forward and upward speed (clears the deck edge, lands mid-deck)
  const TRAMP_VF = 10.9, TRAMP_VY = 14;
  const FLAT = [[-1, 0], [1, 0]];
  // half-pipe: widest half width, how high the sides curve up, the profile's sample points
  const HP_W = 3.6, HP_UP = 2.2;
  const HP_S = [-1, -0.96, -0.9, -0.82, -0.72, -0.6, -0.47, -0.35, 0.35, 0.47, 0.6, 0.72, 0.82, 0.9, 0.96, 1];
  const PLANK_W = 0.85;     // narrow plank half width
  const SEE_L = 2.6;        // seesaw plank half length
  // elevator: the car fills the track between EL_B0 and EL_B1 and rises EL_TOP (two levels)
  const EL_B0 = 1, EL_B1 = 7, EL_TOP = 2 * LH;
  // whirlpool: a round bowl (centre WP_B, rim radius WP_R) that slopes down to a hole in the
  // middle. The way in is a narrow chute that runs out OVER the rim, so a marble going round
  // passes underneath it; through the hole you drop onto the way out, two levels down.
  const WP_WALL = 4.2;   // the whirlpool's rim wall: taller than any jump
  const WP_B = 6.4, WP_R = 3.8, WP_HOLE = 1.05, WP_RIM = -1.8, WP_DEEP = 2.0, WP_IN = -2.9, WP_INW = 0.85;
  const wpY = (r) => { const k = Math.max(0, Math.min(1, (WP_R - r) / (WP_R - WP_HOLE))); return WP_RIM - WP_DEEP * k * k; };
  // fork: how wide it opens, the safe lane and the shortcut (centre, half width)
  const FORK_W = 3.8, SAFE_A = -2.0, SAFE_W = 1.7, CUT_A = 2.0, CUT_W = 0.75;
  // cannon: where it catches you, where the shot leaves the barrel, and how hard it fires
  const CAN_LOAD = [-0.8, 1.6], CAN_MB = 2.4, CAN_MY = 2.2, CAN_VF = 15.5, CAN_VY = 14, CAN_WAIT = 0.6;
  const CAN_TILT = Math.atan2(CAN_VY, CAN_VF);
  const norm2 = (x, y) => { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
  const smooth = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
  function fr(a, y, b, ta, tb, w, extra) {
    return Object.assign({ a, y, b, ta, tb, la: tb, lb: -ta, na: 0, ny: 1, nb: 0, w }, extra);
  }

  function shapeOf(pl) {
    const def = PIECES[pl.type];
    const h = S / 2;
    if (def.turn) {
      const s = def.turn;
      const at = (u) => {
        const ph = u * Math.PI / 2;
        return fr(s * (h - h * Math.cos(ph)), 0, -h + h * Math.sin(ph), s * Math.sin(ph), Math.cos(ph), HW);
      };
      return { sweeps: [{ n: 14, at }], path: at, pillars: [at(0.5)], star: at(0.5) };
    }
    if (pl.type === 'loop') {
      // The lead-in narrows into the left lane, the ring drifts across to the right lane as
      // it goes round (so the way out passes beside the way in), then the track widens again.
      const lead = (u) => {
        const b = -h + 14 * u, k = smooth((b + h) / S);
        return fr(-LOOP_SHIFT * k, 0, b, 0, 1, HW - (HW - LOOP_W) * k);
      };
      const ring = (u) => {
        const ph = u * Math.PI * 2;
        return fr(-LOOP_SHIFT + 2 * LOOP_SHIFT * u, LOOP_R - LOOP_R * Math.cos(ph), 10 + LOOP_R * Math.sin(ph),
          0, Math.cos(ph), LOOP_W, { la: 1, lb: 0, na: 0, ny: Math.cos(ph), nb: -Math.sin(ph), ride: true });
      };
      const exit = (u) => {
        const b = 10 + 10 * u;
        return fr(LOOP_SHIFT * (1 - smooth((b - 13) / 5)), 0, b, 0, 1, LOOP_W + (HW - LOOP_W) * smooth((b - 14) / 5));
      };
      const path = (t) => t < 0.4 ? lead(t / 0.4) : t < 0.75 ? ring((t - 0.4) / 0.35) : exit((t - 0.75) / 0.25);
      return {
        sweeps: [{ n: 16, at: lead }, { n: 48, at: ring }, { n: 14, at: exit }], path,
        pillars: [lead(0.3), exit(0.7)], star: ring(0.5),
        pads: [{ a0: -LOOP_SHIFT - LOOP_W, a1: -LOOP_SHIFT + LOOP_W, b0: 4.5, b1: 7.5, speed: 24 }],
      };
    }
    if (pl.type === 'jump') {
      // launch pad, kicker ramp, a gap to fly over, then a landing ramp that drops a level
      // (the kicker curves up smoothly so it doesn't knock speed off)
      const run = (u) => fr(0, 0, -h + 6 * u, 0, 1, HW);
      const kick = (u) => fr(0, 1.2 * u * u, 2 + 4 * u, 0, 1, HW);
      const air = (u) => fr(0, 1.2 + 0.8 * Math.sin(u * Math.PI) - 0.6 * u, 6 + 3 * u, 0, 1, HW, { ride: true });
      const land = (u) => fr(0, 0.6 - (0.6 + LH) * u, 9 + 11 * u, 0, 1, HW);
      const path = (t) => t < 0.25 ? run(t / 0.25) : t < 5 / 12 ? kick((t - 0.25) * 6)
        : t < 0.5625 ? air((t - 5 / 12) / (0.5625 - 5 / 12)) : land((t - 0.5625) / 0.4375);
      return {
        sweeps: [{ n: 1, at: run }, { n: 8, at: kick }, { n: 1, at: land }], path,
        pillars: [run(0.5), land(0.6)], star: air(0.5),
        // always launches at the same speed, so the jump lands on the ramp every time
        pads: [{ a0: -HW, a1: HW, b0: -2, b1: 1.5, speed: 15, exact: true }],
      };
    }
    if (pl.type === 'spiral' || pl.type === 'corkscrew') {
      const T = def.turns || 1;
      // a straight lead-in that narrows into the left lane, one banked turn round a centre post
      // (dropping a level as it goes), then out along the same line underneath and wide again
      const lead = (u) => {
        const b = -h + 8 * u, x = Math.min(1, (b + h) / 7);
        const k = smooth(x), dk = 6 * x * (1 - x) / 7;
        const t = norm2(SP_X * dk, 1);
        return fr(SP_X * k, 0, b, t[0], t[1], HW - (HW - SP_W) * k);
      };
      const ring = (u) => {
        const ph = u * Math.PI * 2 * T, ia = Math.cos(ph), ib = -Math.sin(ph);   // ia/ib: toward the post
        const th = 0.45 * Math.min(smooth(u * T / 0.15), smooth((1 - u) * T / 0.15));
        const c = Math.cos(th), s = Math.sin(th);
        return fr(-SP_R * ia, -LH * T * u, SP_C - SP_R * ib, Math.sin(ph), Math.cos(ph), SP_W,
          { la: c * ia, lb: c * ib, ly: -s, na: s * ia, ny: c, nb: s * ib, coast: true });
      };
      const exit = (u) => {
        const b = SP_C + 8 * u, x = Math.max(0, Math.min(1, (b - SP_C - 1) / 6));
        const k = smooth(x), dk = 6 * x * (1 - x) / 6;
        const t = norm2(-SP_X * dk, 1);
        return fr(SP_X * (1 - k), -LH * T, b, t[0], t[1], SP_W + (HW - SP_W) * k);
      };
      const path = (t) => t < 0.25 ? lead(t / 0.25) : t < 0.75 ? ring((t - 0.25) / 0.5) : exit((t - 0.75) / 0.25);
      // the turns have glass walls in every world, so you can watch the marble wind down from the side
      return { sweeps: [{ n: 10, at: lead }, { n: 44 * T, at: ring, glass: true }, { n: 10, at: exit }], path,
        pillars: [lead(0.3), exit(0.75)], star: ring(0.5),
        // a speed pad at the front sends everyone in rolling, so nobody stalls at the way in
        pads: [{ a0: -HW, a1: HW, b0: -3.7, b1: -1.9, speed: 11 }] };
    }
    if (pl.type === 'fork') {
      // opens wide, splits in two -- a walled safe lane with a hump, or a skinny wall-less
      // shortcut with a boost pad -- then the two join up again
      const approach = (u) => fr(0, 0, -h + 4 * u, 0, 1, HW + (FORK_W - HW) * smooth(u));
      const safe = (u) => fr(SAFE_A, 1.4 * Math.pow(Math.sin(Math.PI * u), 2), 16 * u, 0, 1, SAFE_W);
      const cutIn = (u) => fr(CUT_A - 0.05 * (1 - u), 0, 3 * u, 0, 1, 1.8 - (1.8 - CUT_W) * smooth(u));
      const cutMid = (u) => fr(CUT_A, 0, 3 + 10 * u, 0, 1, CUT_W);
      const cutOut = (u) => fr(CUT_A - 0.05 * u, 0, 13 + 3 * u, 0, 1, CUT_W + (1.8 - CUT_W) * smooth(u));
      const merge = (u) => fr(0, 0, 16 + 4 * u, 0, 1, FORK_W - (FORK_W - HW) * smooth(u));
      // the computer marbles take the safe lane
      const path = (t) => t < 0.2 ? fr(SAFE_A * smooth(t / 0.2), 0, -h + 20 * t, 0, 1, HW)
        : t < 0.8 ? safe((t - 0.2) / 0.6)
        : fr(SAFE_A * (1 - smooth((t - 0.8) / 0.2)), 0, 16 + 20 * (t - 0.8), 0, 1, HW);
      return {
        sweeps: [{ n: 4, at: approach }, { n: 16, at: safe }, { n: 5, at: cutIn }, { n: 1, at: cutMid, noWalls: true },
          { n: 5, at: cutOut }, { n: 4, at: merge }],
        path, pillars: [approach(0.5), safe(0.5), cutMid(0.5), merge(0.6)], star: cutMid(0.6),
        pads: [{ a0: CUT_A - CUT_W, a1: CUT_A + CUT_W, b0: 4, b1: 7, speed: 15 }],
      };
    }
    if (pl.type === 'cannon') {
      // roll up to the cannon, get fired over a big gap, land on the deck
      const run = (u) => fr(0, 0, -h + (CAN_LOAD[1] + h) * u, 0, 1, HW);
      const air = (u) => fr(0, CAN_MY * (1 - u) + 22 * u * (1 - u), CAN_MB + (24 - CAN_MB) * u, 0, 1, HW, { ride: true });
      const deck = (u) => fr(0, 0, 20 + 8 * u, 0, 1, HW);
      const path = (t) => t < 0.2 ? run(t / 0.2) : t < 0.75 ? air((t - 0.2) / 0.55) : deck(0.5 + 0.5 * (t - 0.75) / 0.25);
      return { sweeps: [{ n: 1, at: run }, { n: 1, at: deck }], path, backstop: run(1),
        pillars: [run(0.4), deck(0.5)], star: air(0.5) };
    }
    if (pl.type === 'seals') {
      // plain track underneath; the way along is up over the seals' noses
      const LEN = 4 * S, at = (u) => fr(0, 0, -h + LEN * u, 0, 1, HW), uOf = (b) => (b + h) / LEN, q = [0, 0];
      const path = (t) => {
        const b = -h + LEN * t;
        if (b <= SEAL_PAD || b >= SEAL_LAND) return at(t);
        let leg = 0;
        while (b > SEAL_STOPS[leg + 1][0]) leg++;
        const from = SEAL_STOPS[leg];
        sealArc(from, leg, (b - from[0]) / (SEAL_STOPS[leg + 1][0] - from[0]), q);
        return fr(0, q[1], b, 0, 1, HW, { ride: true });
      };
      sealArc(SEAL_STOPS[1], 1, 0.5, q);
      return { sweeps: [{ n: 1, at }], path, pillars: [at(uOf(-1)), at(uOf(9.75)), at(uOf(25))], star: fr(0, q[1] - 0.4, q[0], 0, 1, HW) };
    }
    if (pl.type === 'halfpipe') {
      // a U-shaped channel: flat track at both ends, curving up into tall swoopy sides in between
      const at = (u) => {
        const b = -h + 2 * S * u, k = smooth(Math.min(1, Math.min(b + h, 12 - b) / 3.5));
        const prof = HP_S.map((sv) => {
          const t = Math.max(0, (Math.abs(sv) - 0.35) / 0.65);
          return [sv, k * HP_UP * (1 - Math.sqrt(Math.max(0, 1 - t * t)))];
        });
        return fr(0, 0, b, 0, 1, HW + (HP_W - HW) * k, { prof });
      };
      return { sweeps: [{ n: 24, at }], path: (t) => fr(0, 0, -h + 2 * S * t, 0, 1, HW),
        pillars: [at(0.15), at(0.85)], star: fr(3.0, 1.0, 4, 0, 1, HW) };
    }
    if (pl.type === 'plank') {
      // a skinny bridge: the walls narrow in, stop, and come back at the far end
      const taperIn = (u) => fr(0, 0, -h + 2.5 * u, 0, 1, HW - (HW - PLANK_W) * smooth(u));
      const mid = (u) => fr(0, 0, -1.5 + 11 * u, 0, 1, PLANK_W);
      const taperOut = (u) => fr(0, 0, 9.5 + 2.5 * u, 0, 1, PLANK_W + (HW - PLANK_W) * smooth(u));
      return { sweeps: [{ n: 6, at: taperIn }, { n: 1, at: mid, noWalls: true }, { n: 6, at: taperOut }],
        path: (t) => fr(0, 0, -h + 2 * S * t, 0, 1, PLANK_W), pillars: [mid(0.15), mid(0.5), mid(0.85)], star: mid(0.5) };
    }
    if (pl.type === 'whirlpool') {
      // the way in narrows into a chute along the left side and runs gently downhill
      const lead = (u) => {
        const b = -h + 6 * u, k = smooth(u);
        return fr(WP_IN * k, -0.05 * u, b, 0, 1, HW - (HW - WP_INW) * k);
      };
      const chute = (u) => fr(WP_IN, -0.05 - 0.1 * u, -h + 6 + (WP_B - (-h + 6)) * u, 0, 1, WP_INW);
      // the bowl: rings from the hole out to the rim, each one sloping down toward the middle
      const NR = 9, sweeps = [{ n: 10, at: lead }, { n: 4, at: chute }];
      for (let i = 0; i < NR; i++) {
        const r0 = WP_HOLE + (WP_R - WP_HOLE) * i / NR, r1 = WP_HOLE + (WP_R - WP_HOLE) * (i + 1) / NR;
        const rc = (r0 + r1) / 2, w = (r1 - r0) / 2 + 0.01, ly = (wpY(r1) - wpY(r0)) / (r1 - r0);
        sweeps.push({ n: 56, noWalls: true, at: (u) => {
          const th = u * Math.PI * 2, c = Math.cos(th), sn = Math.sin(th);
          return fr(rc * c, (wpY(r0) + wpY(r1)) / 2, WP_B + rc * sn, -sn, c, w, { la: c, lb: sn, ly });
        } });
      }
      // a tall glass wall all round the rim, so you can't jump out -- except a low bit right under the
      // chute, which runs in over the top of it (th from PI to PI + 1.0 is where the chute crosses the rim)
      const rim = (t0, t1, wallH) => sweeps.push({ n: Math.max(4, Math.round(56 * (t1 - t0) / (Math.PI * 2))), noFloor: true, glass: true, wallH,
        at: (u) => {
          const th = t0 + (t1 - t0) * u, c = Math.cos(th), sn = Math.sin(th);
          return fr((WP_R + 0.02) * c, WP_RIM, WP_B + (WP_R + 0.02) * sn, -sn, c, 0.02, { la: c, lb: sn });
        } });
      const LOW0 = Math.PI - 0.12, LOW1 = Math.PI + 1.12;
      rim(LOW0, LOW1, WALL);
      rim(LOW1, LOW0 + Math.PI * 2, WP_WALL);
      // the way out, underneath: a backstop behind where you land, then roll on out
      const exit = (u) => fr(0, -2 * LH + 0.5 * (1 - u), WP_B - 1.4 + (12 - WP_B + 1.4) * u, 0, 1, HW);
      // the computer marbles: in, round two and a half times getting closer to the middle, drop, out
      const TURNS = 2.5;
      const swirl = (u) => {
        const r = 3.1 - (3.1 - 0.5) * u, th = Math.PI - u * TURNS * Math.PI * 2;
        return fr(r * Math.cos(th), wpY(r), WP_B + r * Math.sin(th), Math.sin(th), -Math.cos(th), 0.5, { ride: true });
      };
      const path = (t) => t < 0.2 ? lead(t / 0.2) : t < 0.3 ? chute((t - 0.2) / 0.1)
        : t < 0.8 ? swirl((t - 0.3) / 0.5) : exit(0.15 + 0.85 * (t - 0.8) / 0.2);
      sweeps.push({ n: 1, at: exit });
      return { sweeps, path, backstop: exit(0), pillars: [lead(0.3), exit(0.8)], star: swirl(0.25) };
    }
    if (pl.type === 'elevator') {
      // roll in, the lift car (an obstacle that moves) carries you up two levels in a tall glass
      // shaft, then roll out onto the deck at the top
      const run = (u) => fr(0, 0, -h + (EL_B0 + h) * u, 0, 1, HW);
      const shaft = (u) => fr(0, 0, EL_B0 + (EL_B1 - EL_B0) * u, 0, 1, HW);
      const deck = (u) => fr(0, EL_TOP, EL_B1 + (12 - EL_B1) * u, 0, 1, HW);
      const path = (t) => t < 0.3 ? run(t / 0.3) : t < 0.55 ? shaft((t - 0.3) / 0.25)
        : t < 0.7 ? fr(0, EL_TOP * (t - 0.55) / 0.15, EL_B0 + (EL_B1 - EL_B0) * (0.8 + 0.2 * (t - 0.55) / 0.15), 0, 1, HW)
        : deck((t - 0.7) / 0.3);
      return { sweeps: [{ n: 1, at: run }, { n: 1, at: shaft, noFloor: true, glass: true, wallH: EL_TOP + 1.6 }, { n: 1, at: deck }],
        path, pillars: [run(0.5), deck(0.5)], star: deck(0.55) };
    }
    if (pl.type === 'drums') {
      const at = (u) => fr(0, 0, -h + 5 * S * u, 0, 1, HW);
      const uOf = (b) => (b + h) / (5 * S);
      // the visible floor stops round each drum (a deck with a round hole fills it), but it is still
      // solid there, so the skin sits flush with nothing to flicker against
      const sweeps = [];
      let from = -h;
      const seg = (b0, b1, hideFloor) => sweeps.push({ n: 1, at: (u) => fr(0, 0, b0 + (b1 - b0) * u, 0, 1, HW), glass: true, wallH: 3.9, hideFloor });
      DRUM_B.forEach((b, k) => { seg(from, b - drumHole(k) / 2, false); seg(b - drumHole(k) / 2, b + drumHole(k) / 2, true); from = b + drumHole(k) / 2; });
      seg(from, 4 * S + h, false);
      return { sweeps, path: at,
        pillars: [at(uOf(-2.5)), at(uOf(34.5))],   // only where no drum hangs down
        star: fr(0, 1.7, 12, 0, 1, HW),
        pads: DRUM_B.map((b, k) => ({ a0: -HW, a1: HW, b0: b - 1.7, b1: b + 1.7, bounce: DRUM_VY[k], drum: k, exact: true,
          speed: DRUM_GAP / (2 * DRUM_VY[k] / GRAVITY) })) };
    }
    if (pl.type === 'xylophone') {
      // walls only -- the floor is eight rainbow bars
      const at = (u) => fr(0, 0, -h + 2 * S * u, 0, 1, HW);
      return { sweeps: [{ n: 1, at, noFloor: true }], path: at, pillars: [at(0.05), at(0.95)], star: at(0.5) };
    }
    if (pl.type === 'tiles') {
      // walls only -- the floor is the tiles
      const at = (u) => fr(0, 0, -h + 2 * S * u, 0, 1, HW);
      return { sweeps: [{ n: 1, at, noFloor: true }], path: at, pillars: [at(0.05), at(0.95)], star: at(0.5) };
    }
    if (pl.type === 'seesaw') {
      // solid floor at each end; in the middle a tipping plank between tall walls
      const pre = (u) => fr(0, 0, -h + (h - SEE_L) * u, 0, 1, HW);
      const mid = (u) => fr(0, 0, -SEE_L + 2 * SEE_L * u, 0, 1, HW);
      const post = (u) => fr(0, 0, SEE_L + (h - SEE_L) * u, 0, 1, HW);
      const at = (u) => fr(0, 0, -h + S * u, 0, 1, HW);
      return { sweeps: [{ n: 1, at: pre }, { n: 1, at: mid, noFloor: true, wallH: 1.8 }, { n: 1, at: post }],
        path: at, pillars: [pre(0.5), post(0.5)], star: at(0.5) };
    }
    if (pl.type === 'tube') {
      // a closed pipe, steepest in the middle
      const at = (u) => fr(0, -2 * LH * smooth(u), -h + 2 * S * u, 0, 1, HW);
      return { sweeps: [{ n: 16, at, roof: true }], path: at, pillars: [at(0.12), at(0.6)], star: at(0.55) };
    }
    if (pl.type === 'trampoline') {
      // run up to the trampoline, BOING over a gap, land on a deck one level up
      const run = (u) => fr(0, 0, -h + 10 * u, 0, 1, HW);
      const air = (u) => fr(0, LH * u + 9 * u * (1 - u), 3.5 + 11.5 * u, 0, 1, HW, { ride: true });
      const deck = (u) => fr(0, LH, 12 + 8 * u, 0, 1, HW);
      const path = (t) => t < 0.3 ? run(0.75 * t / 0.3) : t < 0.7 ? air((t - 0.3) / 0.4) : deck(0.375 + 0.625 * (t - 0.7) / 0.3);
      return { sweeps: [{ n: 1, at: run }, { n: 1, at: deck }], path,
        pillars: [run(0.5), deck(0.5)], star: air(0.5),
        // the bounce is always the same, so you always land on the deck
        pads: [{ a0: -HW, a1: HW, b0: 2, b1: 5.5, speed: TRAMP_VF, bounce: TRAMP_VY, exact: true }] };
    }
    const dl = def.dl || 0;
    const at = (u) => fr(0, dl * LH * u, -h + S * u, 0, 1, HW);
    const shape = { sweeps: [{ n: 1, at }], path: at, pillars: [at(0.5)], star: at(0.5) };
    if (pl.type === 'boost') shape.pads = [{ a0: -HW, a1: HW, b0: -2, b1: 2, speed: 18 }];
    // the belt keeps you rolling up the ramp; `rise` is how much the floor climbs along it
    if (pl.type === 'conveyor') shape.pads = [{ a0: -HW, a1: HW, b0: -h, b1: h, speed: 9, belt: true, rise: LH }];
    return shape;
  }

  function basis(pl) {
    const f = DIRS[pl.dir];
    return { cx: pl.x * S, cz: pl.z * S, y0: pl.level * LH, fx: f[0], fz: f[1], rx: -f[1], rz: f[0] };
  }
  function toW(B, a, y, b, out) {
    return (out || new THREE.Vector3()).set(B.cx + B.rx * a + B.fx * b, B.y0 + y, B.cz + B.rz * a + B.fz * b);
  }
  function vecW(B, a, y, b, out) {
    return (out || new THREE.Vector3()).set(B.rx * a + B.fx * b, y, B.rz * a + B.fz * b);
  }

  function meshFrom(positions, material, shadows) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, material);
    if (shadows) { m.receiveShadow = true; m.castShadow = true; }
    return m;
  }
  function pushQuad(arr, p0, p1, p2, p3) {
    arr.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, p2.x, p2.y, p2.z,
      p0.x, p0.y, p0.z, p2.x, p2.y, p2.z, p3.x, p3.y, p3.z);
  }
  // blends the light across a curved floor, so it looks smooth instead of cut into triangles. Each stretch
  // (one sweep, starting at the numbers in `starts`) is done by itself, and real corners stay sharp.
  function smoothFloor(geo, starts) {
    const P = geo.attributes.position.array, N = geo.attributes.normal.array, flat = N.slice();
    starts.forEach((from, k) => {
      const to = k + 1 < starts.length ? starts[k + 1] : P.length, at = new Map();
      const key = (i) => Math.round(P[i] * 200) + ',' + Math.round(P[i + 1] * 200) + ',' + Math.round(P[i + 2] * 200);
      for (let i = from; i < to; i += 3) { const q = key(i); if (!at.has(q)) at.set(q, []); at.get(q).push(i); }
      for (const is of at.values()) for (const i of is) {
        let x = 0, y = 0, z = 0;
        for (const j of is) if (flat[i] * flat[j] + flat[i + 1] * flat[j + 1] + flat[i + 2] * flat[j + 2] > 0.8) { x += flat[j]; y += flat[j + 1]; z += flat[j + 2]; }
        const l = Math.hypot(x, y, z) || 1;
        N[i] = x / l; N[i + 1] = y / l; N[i + 2] = z / l;
      }
    });
  }
  // a strip with its own normals: smooth (curved, like a cushion) when normals are given, else flat facets
  const tmpE1 = new THREE.Vector3(), tmpE2 = new THREE.Vector3();
  function pushQuadN(S2, p0, p1, p2, p3, n0, n1, n2, n3) {
    pushQuad(S2.pos, p0, p1, p2, p3);
    if (!n0) {
      const n = tmpE1.subVectors(p1, p0).cross(tmpE2.subVectors(p3, p0)).normalize();
      n0 = n1 = n2 = n3 = n;
    }
    for (const n of [n0, n1, n2, n0, n2, n3]) S2.nrm.push(n.x, n.y, n.z);
  }
  function meshFromN(S2, material, shadows) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(S2.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(S2.nrm, 3));
    const m = new THREE.Mesh(g, material);
    if (shadows) { m.receiveShadow = true; m.castShadow = true; }
    return m;
  }
  // Park and the kid's room are soft and squishy: squashy obstacles, fat round cushion rails
  const softWorld = () => world.id === 'park' || world.id === 'toys';
  const softMats = {};
  function softMat(type) {
    const key = world.id + ':' + type;
    if (!softMats[key]) {
      const o = world.floor(PIECES[type].color), c = new THREE.Color(o.color || PIECES[type].color);
      softMats[key] = new THREE.MeshLambertMaterial({ color: c.multiplyScalar(0.86), side: THREE.DoubleSide });
    }
    return softMats[key];
  }
  function quadTris(list, p0, p1, p2, p3, piece) {
    const t1 = new THREE.Triangle(p0.clone(), p1.clone(), p2.clone());
    const t2 = new THREE.Triangle(p0.clone(), p2.clone(), p3.clone());
    t1.piece = t2.piece = piece;
    // the box a marble's centre has to be in to touch it (most triangles are ruled out right here)
    for (const t of [t1, t2]) {
      t.x0 = Math.min(t.a.x, t.b.x, t.c.x) - R; t.x1 = Math.max(t.a.x, t.b.x, t.c.x) + R;
      t.y0 = Math.min(t.a.y, t.b.y, t.c.y) - R; t.y1 = Math.max(t.a.y, t.b.y, t.c.y) + R;
      t.z0 = Math.min(t.a.z, t.b.z, t.c.z) - R; t.z1 = Math.max(t.a.z, t.b.z, t.c.z) + R;
    }
    list.push(t1, t2);
  }
  // Boxes are symmetric, so the third axis is worked out here (keeps the basis right-handed).
  const tmpZ = new THREE.Vector3();
  // Cushion shapes for the soft worlds: a unit box / cylinder with its edges cut off (one chamfer) as if it
  // were really sx by sy by sz (the mesh keeps its scale, so moving parts that rescale still work). The
  // light is blended across each chamfer, so they look round and squishy but take only 44 triangles a box.
  const roundCache = {};
  function cushionGeo(key, pos, nrm, uv, tris) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    // the shape bulges outward everywhere, so each triangle can be turned to face away from the middle
    const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), idx = [];
    for (const [i, j, k] of tris) {
      A.fromArray(pos, i * 3); B.fromArray(pos, j * 3); C.fromArray(pos, k * 3);
      const out = B.clone().sub(A).cross(C.clone().sub(A)).dot(A.add(B).add(C)) > 0;
      idx.push(i, out ? j : k, out ? k : j);
    }
    g.setIndex(idx);
    return (roundCache[key] = g);
  }
  function roundUnitBox(sx, sy, sz) {
    const key = 'b' + Math.round(sx * 20) + ',' + Math.round(sy * 20) + ',' + Math.round(sz * 20);
    if (roundCache[key]) return roundCache[key];
    const cut = Math.min(0.24, Math.min(sx, sy, sz) * 0.42) * 0.7, size = [sx, sy, sz];
    const pos = [], nrm = [], uv = [], tris = [], quad = (a, b, c, d) => tris.push([a, b, c], [a, c, d]);
    // every corner has three points, one on each face it touches: number (axis * 8 + corner)
    for (let ax = 0; ax < 3; ax++) for (let c = 0; c < 8; c++) {
      const sg = [0, 1, 2].map((k) => (c >> k) & 1 ? 1 : -1);
      const p = sg.map((q, k) => q * (k === ax ? 0.5 : 0.5 - cut / size[k]));
      pos.push(...p); nrm.push(...sg.map((q, k) => k === ax ? q : 0));
      if (ax === 0) uv.push(0.5 - sg[0] * p[2], 0.5 + p[1]);
      else if (ax === 1) uv.push(0.5 + p[0], 0.5 - sg[1] * p[2]);
      else uv.push(0.5 + sg[2] * p[0], 0.5 + p[1]);
    }
    for (let ax = 0; ax < 3; ax++) {
      const u = 1 << ((ax + 1) % 3), w = 1 << ((ax + 2) % 3), A = ax * 8, U = (ax + 1) % 3 * 8, V = (ax + 2) % 3 * 8;
      for (const c of [0, 1 << ax]) quad(A + c, A + c + u, A + c + u + w, A + c + w);                       // faces
      for (const c of [0, u, w, u + w]) quad(U + c, U + c + (1 << ax), V + c + (1 << ax), V + c);           // edges along ax
    }
    for (let c = 0; c < 8; c++) tris.push([c, 8 + c, 16 + c]);                                              // corners
    return cushionGeo(key, pos, nrm, uv, tris);
  }
  function roundUnitCyl(rad, ht) {
    const key = 'c' + Math.round(rad * 20) + ',' + Math.round(ht * 20);
    if (roundCache[key]) return roundCache[key];
    const cut = Math.min(0.26, rad * 0.45, ht * 0.45) * 0.7, y = 0.5 - cut / ht, q = 1 - cut / rad, N = rad < 0.15 ? 8 : 20;
    const pos = [], nrm = [], uv = [], tris = [];
    // rings from the bottom up: [radius, height, does its light point outward?]
    const rings = [[0, -0.5, 0], [q, -0.5, 0], [1, -y, 1], [1, y, 1], [q, 0.5, 0], [0, 0.5, 0]];
    rings.forEach(([r, h, side], k) => {
      for (let i = 0; i <= N; i++) {
        const t = i / N * Math.PI * 2, sn = Math.sin(t), cs = Math.cos(t);
        pos.push(sn * r, h, cs * r); nrm.push(side ? sn : 0, side ? 0 : Math.sign(h), side ? cs : 0); uv.push(i / N, h + 0.5);
        if (!k || i === N) continue;
        const a = (k - 1) * (N + 1) + i, b = a + N + 1;
        if (k > 1) tris.push([a, a + 1, b]);
        if (k < 5) tris.push([a + 1, b + 1, b]);
      }
    });
    return cushionGeo(key, pos, nrm, uv, tris);
  }
  // swap every plain box and cylinder in a group for its cushion version
  function cushionUp(group) {
    group.traverse((o) => {
      if (!o.isMesh || o.userData.round) return;
      const sc = o.scale;
      if (o.geometry === GEO.box) { o.geometry = roundUnitBox(Math.abs(sc.x), Math.abs(sc.y), Math.abs(sc.z)); o.userData.round = 'box'; }
      else if (o.geometry === GEO.cyl) { o.geometry = roundUnitCyl(Math.abs(sc.x), Math.abs(sc.y)); o.userData.round = 'cyl'; }
    });
  }
  const tmpM = new THREE.Matrix4();
  function placeBox(mesh, center, ax, ay, az, sx, sy, sz) {
    if (mesh.userData.round === 'box' && (mesh.scale.x !== sx || mesh.scale.y !== sy || mesh.scale.z !== sz)) mesh.geometry = roundUnitBox(sx, sy, sz);
    mesh.position.copy(center);
    tmpZ.crossVectors(ax, ay).normalize();
    mesh.quaternion.setFromRotationMatrix(tmpM.makeBasis(ax, ay, tmpZ));
    mesh.scale.set(sx, sy, sz);
  }
  const UP = new THREE.Vector3(0, 1, 0);
  const flatOn = (B) => new THREE.Matrix4().makeBasis(vecW(B, 1, 0, 0), vecW(B, 0, 0, 1), UP);
  // turns local axes (right, up, along the piece) into a rotation
  // the piece's turn as a rotation. The track's "right" is three.js's -x (right x up = -forward),
  // so x is flipped here: a mirrored basis isn't a rotation, and turned some pieces sideways
  const quatOf = (B) => new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(vecW(B, -1, 0, 0), UP, vecW(B, 0, 0, 1)));

  // Kid's room pillars: towers of stacked toy blocks, all in one mesh per piece.
  const BLOCK_COLORS = [0xff4d4d, 0xffd23f, 0x4d9bff, 0x5dd36b].map((c) => new THREE.Color(c));
  function blockPillars(tops, idx) {
    const pos = [], col = [];
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    for (const top of tops) {
      let y = GROUND_Y, i = idx;
      const hw = 0.55;
      while (y < top.y - 0.05) {
        const y1 = Math.min(y + 1.2, top.y), c = BLOCK_COLORS[i++ % 4];
        const x0 = top.x - hw, x1 = top.x + hw, z0 = top.z - hw, z1 = top.z + hw;
        const faces = [
          [V(x0, y, z1), V(x1, y, z1), V(x1, y1, z1), V(x0, y1, z1)], [V(x1, y, z0), V(x0, y, z0), V(x0, y1, z0), V(x1, y1, z0)],
          [V(x1, y, z1), V(x1, y, z0), V(x1, y1, z0), V(x1, y1, z1)], [V(x0, y, z0), V(x0, y, z1), V(x0, y1, z1), V(x0, y1, z0)],
          [V(x0, y1, z1), V(x1, y1, z1), V(x1, y1, z0), V(x0, y1, z0)],
        ];
        for (const f of faces) { pushQuad(pos, f[0], f[1], f[2], f[3]); for (let k = 0; k < 6; k++) col.push(c.r, c.g, c.b); }
        y = y1 + 0.02;
      }
    }
    const m = meshFrom(pos, MAT.blocks, true);
    m.geometry.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return m;
  }

  // ---------- The circus seals' shapes (made once, shared by every seal) ----------
  const sealTilt = new THREE.Quaternion(), sealAxis = new THREE.Vector3(0, 0, 1);
  let sealGeos = null;
  function sealShapes() {
    if (sealGeos) return sealGeos;
    const TAU = Math.PI * 2, SKIN = 0x5d6f8a, TUM = 0xc3d0de, GOLD = 0xffd23f, WHITE = 0xffffff, INK = 0x15151a;
    // glue coloured shapes into one: [geometry, colour, x, y, z, sx, sy, sz, turn about x, y, z]
    const glue = (list) => {
      const pos = [], nrm = [], col = [], c = new THREE.Color(), m = new THREE.Matrix4(), rot = new THREE.Quaternion(), e = new THREE.Euler();
      for (const [geo, color, x, y, z, sx, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0] of list) {
        m.compose(new THREE.Vector3(x, y, z).multiplyScalar(SEAL_K), rot.setFromEuler(e.set(rx, ry, rz, 'YXZ')), new THREE.Vector3(sx, sy, sz).multiplyScalar(SEAL_K));
        const g = geo.index ? geo.toNonIndexed() : geo.clone();
        g.applyMatrix4(m); c.set(color);
        for (const v of g.attributes.position.array) pos.push(v);
        for (const v of g.attributes.normal.array) nrm.push(v);
        for (let i = 0; i < g.attributes.position.count; i++) col.push(c.r, c.g, c.b);
        g.dispose();
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      sharedGeo.add(g);          // (a rebuilt track keeps these)
      return g;
    };
    const big = LITE ? GEO.ball : GEO.sphere, sm = GEO.bead, Z = 0.75;
    const drums = [0xe0353a, 0x2f6fe0, 0x8a3fd0].map((color) => {
      const list = [[GEO.cyl, color, 0, 1.15, 0, 3.5, 2.1, 3.5], [GEO.cyl, GOLD, 0, 2.2, 0, 3.55, 0.16, 3.55]];
      for (const y of [0.25, 2.1]) list.push([GEO.torus, GOLD, 0, y, 0, 3.6, 3.6, 4.4, Math.PI / 2]);
      for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; list.push([GEO.box, WHITE, Math.sin(a) * 3.45, 1.15, Math.cos(a) * 3.45, 0.75, 0.75, 0.2, 0, a, Math.PI / 4]); }
      return glue(list);
    });
    const bodies = [0xffe14f, 0xff7ac0, 0x5cf07a].map((ruff) => {
      const list = [
        [big, SKIN, 0, 2.5, 0.6 + Z, 2.1, 3.0, 2.0], [big, TUM, 0, 2.5, 0.1 + Z, 1.65, 2.5, 1.85],
        [big, SKIN, 0, 0.95, 1.6 + Z, 1.7, 1.0, 2.0],
        [big, SKIN, 0, 5.1, 0.25 + Z, 1.3, 1.9, 1.3], [big, SKIN, 0, 6.8, 0.05 + Z, 1.4, 1.35, 1.4],
        [big, SKIN, 0, 7.75, -0.45 + Z, 0.9, 1.0, 0.85],
        [sm, 0xd8506a, 0, 7.45, -1.15 + Z, 0.34, 0.24, 0.24], [sm, INK, 0, 8.5, -0.75 + Z, 0.46, 0.4, 0.46]];
      for (const sd of [-1, 1]) {
        list.push([sm, SKIN, sd * 0.8, 1.2, 3.5 + Z, 0.55, 0.22, 1.25, -0.5, sd * 0.5, 0], [sm, TUM, sd * 0.38, 7.95, -0.95 + Z, 0.5, 0.48, 0.45],
          [sm, INK, sd * 0.68, 7.05, -1.1 + Z, 0.3, 0.34, 0.24], [sm, WHITE, sd * 0.62, 7.2, -1.3 + Z, 0.1]);
        for (let w = 0; w < 3; w++) list.push([GEO.box, WHITE, sd * 1.3, 7.75 + w * 0.2, -1.0 + Z, 1.2, 0.06, 0.06, 0, 0, sd * (w - 1) * 0.25]);
      }
      for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; list.push([sm, i % 2 ? WHITE : ruff, Math.sin(a) * 1.4, 4.75, Math.cos(a) * 1.4 + 0.2 + Z, 0.52, 0.34, 0.52]); }
      return glue(list);
    });
    MAT.seal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45 });
    const cap = (draw) => new THREE.MeshStandardMaterial({ roughness: 0.55, map: canvasTexture(128, 128, draw) });
    MAT.sealPad = cap((c) => {
      for (let i = 0; i < 16; i++) { c.beginPath(); c.moveTo(64, 64); c.arc(64, 64, 66, i * TAU / 16, (i + 1) * TAU / 16); c.fillStyle = i % 2 ? '#ffffff' : '#e0353a'; c.fill(); }
      c.beginPath(); c.arc(64, 64, 34, 0, TAU); c.fillStyle = '#2f6fe0'; c.fill();
      c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 13 : 30; c.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); }
      c.fillStyle = '#ffe14f'; c.fill();
    });
    MAT.sealTarget = cap((c) => {
      ['#e0353a', '#ffffff', '#e0353a', '#ffffff', '#e0353a'].forEach((k, i) => { c.beginPath(); c.arc(64, 64, 66 - i * 13, 0, TAU); c.fillStyle = k; c.fill(); });
    });
    return (sealGeos = { drums, bodies, flip: glue([[sm, SKIN, 0, -1.25, 0, 0.36, 1.6, 0.8]]), top: 2.3 * SEAL_K });
  }

  // Builds one placed piece: meshes (into `group`), collision triangles, moving obstacles,
  // boost pads, the stars on it and the path the computer marbles follow.
  function buildPiece(pl, idx, group, ghostMat) {
    const def = PIECES[pl.type];
    const B = basis(pl);
    const shape = shapeOf(pl);
    const piece = { idx, pl, B, shape, tris: [], obstacles: [], stars: [], pads: [], box: new THREE.Box3(), frames: [] };
    const floor = [], floorUV = [], under = [], walls = [], rails = [], glass = [];
    // a point on frame f: `side` -1 left edge / +1 right edge, lifted `up` off the floor,
    // pushed `out` past the edge (a banked frame's sideways direction climbs by ly)
    const P = (f, side, up, out) => {
      const s = side * (f.w + out);
      return toW(B, f.a + f.la * s + f.na * up, f.y + (f.ly || 0) * s + f.ny * up, f.b + f.lb * s + f.nb * up);
    };
    const soft = !ghostMat && softWorld();
    const RAIL_R = soft ? 0.19 : 0.085, RAIL_N = 8;
    const railS = { pos: [], nrm: [] };
    const Nw = (f) => vecW(B, f.na, f.ny, f.nb).normalize();
    const Lw = (f, side) => vecW(B, f.la * side, (f.ly || 0) * side, f.lb * side).normalize();
    function railTube(f0, f1, side, h0, h1) {
      const W0 = P(f0, side, h0, 0), W1 = P(f1, side, h1, 0);
      const N0 = Nw(f0), N1 = Nw(f1), L0 = Lw(f0, side), L1 = Lw(f1, side);
      // round the wall-top line; the hard worlds' 8 flat sides read as a chamfered bar
      const ring = (Wp, N, L, k) => {
        const t = (k + (soft ? 0 : 0.5)) / RAIL_N * Math.PI * 2, n = N.clone().multiplyScalar(Math.cos(t)).addScaledVector(L, Math.sin(t));
        return { p: Wp.clone().addScaledVector(n, RAIL_R), n };
      };
      for (let k = 0; k < RAIL_N; k++) {
        const a0 = ring(W0, N0, L0, k), b0 = ring(W0, N0, L0, k + 1), a1 = ring(W1, N1, L1, k), b1 = ring(W1, N1, L1, k + 1);
        if (side < 0) pushQuadN(railS, a0.p, b0.p, b1.p, a1.p, soft ? a0.n : null, soft ? b0.n : null, soft ? b1.n : null, soft ? a1.n : null);
        else pushQuadN(railS, a0.p, a1.p, b1.p, b0.p, soft ? a0.n : null, soft ? a1.n : null, soft ? b1.n : null, soft ? b0.n : null);
      }
    }
    let first = null, last = null;
    const floorStarts = [];
    for (const sw of shape.sweeps) {
      if (floorStarts[floorStarts.length - 1] !== floor.length) floorStarts.push(floor.length);
      const fs = [];
      for (let i = 0; i <= sw.n; i++) fs.push(sw.at(i / sw.n));
      if (!first) first = fs[0];
      last = fs[sw.n];
      let along = 0;
      const wallH = sw.wallH || WALL;
      for (let i = 0; i < sw.n; i++) {
        const f0 = fs[i], f1 = fs[i + 1];
        // the floor across: flat, or a curved profile ([side, up] points, -1 to +1) like the half-pipe
        const pr0 = f0.prof || FLAT, pr1 = f1.prof || FLAT;
        const e0 = pr0[0][1], e1 = pr1[0][1];     // how high the floor's edges are
        const l0 = P(f0, -1, e0, 0), l1 = P(f1, -1, e1, 0);
        const r0 = P(f0, 1, pr0[pr0.length - 1][1], 0), r1 = P(f1, 1, pr1[pr1.length - 1][1], 0);
        const v0 = along / (2 * HW);
        along += Math.hypot(f1.a - f0.a, f1.y - f0.y, f1.b - f0.b);
        const v1 = along / (2 * HW);
        if (!sw.noFloor) for (let j = 0; j < pr0.length - 1; j++) {
          const a0 = P(f0, pr0[j][0], pr0[j][1], 0), a1 = P(f1, pr1[j][0], pr1[j][1], 0);
          const b1 = P(f1, pr1[j + 1][0], pr1[j + 1][1], 0), b0 = P(f0, pr0[j + 1][0], pr0[j + 1][1], 0);
          const u0 = (pr0[j][0] + 1) / 2, u1 = (pr0[j + 1][0] + 1) / 2;
          if (!sw.hideFloor) {   // hideFloor: solid but not drawn -- the piece draws its own
            // corners in this order so the floor faces UP: facing down, it sat in its own shadow
            pushQuad(floor, a0, b0, b1, a1);
            floorUV.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
          }
          quadTris(piece.tris, a0, a1, b1, b0, piece);
        }
        if (sw.roof) {
          // a round see-through roof from wall top to wall top
          const ARC = 8;
          for (let j = 0; j < ARC; j++) {
            const al0 = j / ARC * Math.PI, al1 = (j + 1) / ARC * Math.PI;
            const q0 = P(f0, -Math.cos(al0), WALL + Math.sin(al0) * f0.w, 0), q1 = P(f1, -Math.cos(al0), WALL + Math.sin(al0) * f1.w, 0);
            const q2 = P(f1, -Math.cos(al1), WALL + Math.sin(al1) * f1.w, 0), q3 = P(f0, -Math.cos(al1), WALL + Math.sin(al1) * f0.w, 0);
            pushQuad(glass, q0, q1, q2, q3);
            quadTris(piece.tris, q0, q1, q2, q3, piece);
            // hoops round the pipe now and then
            if (i % 5 === 0) {
              const h0 = P(f0, -Math.cos(al0) * 1.03, WALL + Math.sin(al0) * f0.w * 1.03, 0.05);
              const h3 = P(f0, -Math.cos(al1) * 1.03, WALL + Math.sin(al1) * f0.w * 1.03, 0.05);
              const lift = vecW(B, f1.a - f0.a, f1.y - f0.y, f1.b - f0.b).multiplyScalar(0.25);
              pushQuad(rails, h0, h0.clone().add(lift), h3.clone().add(lift), h3);
            }
          }
        }
        // slab underneath, with plain square sides (the rails and obstacles are the chamfered bits)
        if (!sw.noFloor) {
          // it sticks out a little past the walls: a floor ending right at the shadow's edge got a jagged bright rim
          const LIP = 0.12;
          if (!sw.hideFloor) pushQuad(under, P(f0, -1, -0.3, LIP), P(f0, 1, -0.3, LIP), P(f1, 1, -0.3, LIP), P(f1, -1, -0.3, LIP));
          for (const side of [-1, 1]) {
            const u0 = side < 0 ? e0 : pr0[pr0.length - 1][1], u1 = side < 0 ? e1 : pr1[pr1.length - 1][1];
            const p0 = P(f0, side, u0, 0), p1 = P(f1, side, u1, 0);
            const a0 = P(f0, side, u0, LIP), a1 = P(f1, side, u1, LIP), b0 = P(f0, side, -0.3, LIP), b1 = P(f1, side, -0.3, LIP);
            if (side < 0) { pushQuad(under, a0, p0, p1, a1); pushQuad(under, a0, a1, b1, b0); }
            else { pushQuad(under, p0, a0, a1, p1); pushQuad(under, a0, b0, b1, a1); }
          }
        }
        if (!sw.noWalls) for (const side of [-1, 1]) {
          const p0 = side < 0 ? l0 : r0, p1 = side < 0 ? l1 : r1;
          const h0 = (side < 0 ? e0 : pr0[pr0.length - 1][1]) + wallH, h1 = (side < 0 ? e1 : pr1[pr1.length - 1][1]) + wallH;
          const w0 = P(f0, side, h0, 0), w1 = P(f1, side, h1, 0);
          pushQuad(sw.roof || sw.glass ? glass : walls, p0, p1, w1, w0);
          quadTris(piece.tris, p0, p1, w1, w0, piece);
          // a rail along the wall top: a fat round cushion in the soft worlds, a chamfered bar elsewhere
          railTube(f0, f1, side, h0, h1);
        }
      }
    }
    // start has a back wall, finish an end wall
    const endWall = (f) => {
      const p0 = P(f, -1, 0, 0), p1 = P(f, 1, 0, 0), p2 = P(f, 1, WALL, 0), p3 = P(f, -1, WALL, 0);
      pushQuad(walls, p0, p1, p2, p3);
      quadTris(piece.tris, p0, p1, p2, p3, piece);
    };
    if (pl.type === 'start') endWall(first);
    if (shape.backstop) endWall(shape.backstop);
    if (pl.type === 'finish') endWall(last);

    const floorMesh = meshFrom(floor, ghostMat || floorMat(pl.type), !ghostMat);
    floorMesh.geometry.setAttribute('uv', new THREE.Float32BufferAttribute(floorUV, 2));
    if (!ghostMat && floor.length) smoothFloor(floorMesh.geometry, floorStarts);
    group.add(still(floorMesh));
    group.add(still(meshFrom(walls, ghostMat || MAT.wall)));
    if (glass.length) group.add(still(meshFrom(glass, ghostMat || MAT.glass)));
    if (!ghostMat) {
      group.add(still(meshFrom(rails, MAT.rail, true)));
      if (railS.pos.length) group.add(still(meshFromN(railS, MAT.rail, true)));
      group.add(still(meshFrom(under, soft ? softMat(pl.type) : MAT.dark, true)));
      // support pillars down to the ground
      const tops = shape.pillars.map((f) => toW(B, f.a, f.y - 0.25, f.b)).filter((t) => t.y - GROUND_Y >= 0.2);
      if (world.pillar === 'blocks') group.add(still(blockPillars(tops, idx)));
      else for (const top of tops) {
        const ph = top.y - GROUND_Y;
        const pillar = new THREE.Mesh(GEO.pole, MAT.pillar);
        pillar.scale.set(world.pillar[1], ph, world.pillar[1]);
        pillar.position.set(top.x, GROUND_Y + ph / 2, top.z);
        pillar.castShadow = true;
        group.add(still(pillar));
      }
    }

    piece.tris.forEach((t) => { piece.box.expandByPoint(t.a); piece.box.expandByPoint(t.b); piece.box.expandByPoint(t.c); });

    // boost pads: glowing arrows on the floor
    for (const pd of shape.pads || []) {
      piece.pads.push(pd);
      if (pd.bounce) continue;   // the trampoline draws itself
      const rise = pd.rise || 0, run = pd.b1 - pd.b0;
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(pd.a1 - pd.a0 - (pd.belt ? 0.3 : 0), Math.hypot(run, rise)),
        ghostMat || (pd.belt ? MAT.belt : MAT.boost));
      plane.position.copy(toW(B, (pd.a0 + pd.a1) / 2, 0.05 + rise / 2, (pd.b0 + pd.b1) / 2));
      // tilted to lie on a sloping floor
      const along = vecW(B, 0, rise, run).normalize();
      plane.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(vecW(B, 1, 0, 0), along,
        vecW(B, 0, run, -rise).normalize()));   // faces up off the floor, like flatOn
      group.add(still(plane));
    }

    // the path the computer marbles follow, plus frames for progress and the camera.
    // Upside-down or flying bits ("ride") just point straight down the piece.
    const nf = 8 * (def.len || 1);
    for (let i = 0; i <= nf; i++) {
      const f = shape.path(i / nf);
      const ride = !!f.ride;
      piece.frames.push({
        p: toW(B, f.a + f.na * R, f.y + f.ny * R, f.b + f.nb * R),
        fwd: ride ? vecW(B, 0, 0, 1) : vecW(B, f.ta, 0, f.tb).normalize(),
        right: ride ? vecW(B, 1, 0, 0) : vecW(B, f.tb, 0, -f.ta).normalize(),
        ride, coast: !!f.coast,
      });
    }

    if (pl.type === 'finish') addFinishDecor(piece, group, ghostMat);
    if (pl.type === 'start') addStartGate(piece, group, ghostMat);
    const maker = OBSTACLES[pl.type];
    if (maker) maker(piece, group, ghostMat || null);
    if (maker && !ghostMat && softWorld()) cushionUp(group);   // soft worlds: squishy obstacles too
    if (def.star && !ghostMat) {
      // stars on plain pieces sit left, middle or right, so it's worth steering for them
      const f = shape.star;
      const off = def.len ? 0 : ((idx % 3) - 1) * 1.4;
      const star = new THREE.Mesh(GEO.star, MAT.star);
      star.position.copy(toW(B, f.a + f.la * off + f.na * 0.75, f.y + f.ny * 0.75, f.b + f.lb * off + f.nb * 0.75));
      star.castShadow = true;
      group.add(star);
      piece.stars.push({ mesh: star, taken: false, spin: Math.random() * 6 });
    }
    // leave room in the bounds for things that swing above the track
    piece.box.expandByScalar(R + 0.2);
    piece.box.max.y += 6;
    return piece;
  }

  function addStartGate(piece, group, ghostMat) {
    const B = piece.B;
    const mesh = new THREE.Mesh(GEO.box, ghostMat || MAT.yellow);
    mesh.castShadow = !ghostMat;
    group.add(mesh);
    const gate = {
      kind: 'box', open: 0,
      c: new THREE.Vector3(), ax: [vecW(B, 1, 0, 0), UP.clone(), vecW(B, 0, 0, 1)], h: [HW, 0.45, 0.1],
      vel: (p, o) => o.set(0, 0, 0),
      update(time) {
        toW(B, 0, 0.45 - this.open * 0.95, 0.8, this.c);
        // a touch narrower than the track, so its ends don't flicker against the side walls
        placeBox(mesh, this.c, this.ax[0], this.ax[1], this.ax[2], HW * 2 - 0.08, 0.9, 0.2);
        this.off = this.open > 0.5;
      },
    };
    gate.update(0);
    piece.gate = gate;
    piece.obstacles.push(gate);
  }

  // ---------- The finish arch ----------
  // Every world has its own: posts and toppers to match, a waving FINISH banner across the top and
  // a checkered flag flying from each post. Cloth is a real grid of vertices that ripples, and the
  // checks keep square tiles at any size (the old banner was one stretched checker box).
  const FINISH_STYLE = {
    park:  { post: 'candy', banner: ['#2fa84f', '#ffffff', '#11331b'], top: 'balloon', colors: [0xff4a6a, 0xffd23f, 0x4d9bff] },
    west:  { post: 'wood', banner: ['#c88a4a', '#3a1f0c', '#f3d9a8'], top: 'lantern', colors: [0xffa63a] },
    toys:  { post: 'blocks', banner: ['rainbow', '#ffffff', '#2f2f8f'], top: 'spintop', colors: [0xff3030, 0xffd000, 0x2f6bff, 0x5dd36b] },
    space: { post: 'neon', banner: ['#120a33', '#ff4fe0', '#5ff3ff'], top: 'ring', colors: [0x5ff3ff, 0xff4fe0] },
  };
  const finishCache = {};
  function checkTex(nx, ny) {
    return canvasTexture(nx * 16, ny * 16, (g) => {
      for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
        g.fillStyle = (i + j) % 2 ? '#141414' : '#ffffff';
        g.fillRect(i * 16, j * 16, 16, 16);
      }
    });
  }
  function finishMats(wid) {
    if (finishCache[wid]) return finishCache[wid];
    const st = FINISH_STYLE[wid] || FINISH_STYLE.park, [bg, fg, edge] = st.banner;
    const banner = canvasTexture(1024, 192, (g, w, h) => {
      if (bg === 'rainbow') {
        ['#ff3b3b', '#ff9a1f', '#ffd400', '#3fcf5a', '#2f8bff', '#9a5cff'].forEach((c, i) => { g.fillStyle = c; g.fillRect(0, i * h / 6, w, h / 6 + 1); });
      } else {
        g.fillStyle = bg; g.fillRect(0, 0, w, h);
        if (wid === 'west') {          // wood grain
          g.strokeStyle = 'rgba(70,35,10,0.35)'; g.lineWidth = 3;
          for (let y = 14; y < h; y += 22) { g.beginPath(); for (let x = 0; x <= w; x += 16) g.lineTo(x, y + Math.sin(x / 70 + y) * 4); g.stroke(); }
        }
        if (wid === 'space') {         // stars behind the neon
          g.fillStyle = 'rgba(255,255,255,0.7)';
          for (let i = 0; i < 90; i++) g.fillRect((i * 97) % w, (i * 53) % h, i % 7 ? 2 : 4, i % 7 ? 2 : 4);
        }
      }
      // checks along the top and bottom
      const c = 24;
      for (let x = 0; x < w / c; x++) for (let r = 0; r < 2; r++) {
        g.fillStyle = (x + r) % 2 ? '#141414' : '#ffffff';
        g.fillRect(x * c, r * c / 2, c, c / 2); g.fillRect(x * c, h - c + r * c / 2, c, c / 2);
      }
      g.font = '900 118px "Arial Black", Arial, sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      if (wid === 'space') { g.shadowColor = fg; g.shadowBlur = 28; }
      g.lineJoin = 'round'; g.lineWidth = 16; g.strokeStyle = edge; g.strokeText('FINISH', w / 2, h / 2 + 6);
      g.fillStyle = fg; g.fillText('FINISH', w / 2, h / 2 + 6);
      if (wid === 'space') g.fillText('FINISH', w / 2, h / 2 + 6);
    });
    banner.anisotropy = 4;
    const glow = wid === 'space';
    const cloth = (map) => new THREE.MeshStandardMaterial({ map, side: THREE.DoubleSide, roughness: 0.8,
      emissive: glow ? 0xffffff : 0x000000, emissiveMap: glow ? map : null, emissiveIntensity: glow ? 0.55 : 0 });
    const stripe = canvasTexture(16, 64, (g) => {
      for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#ff3b4a' : '#ffffff'; g.fillRect(0, i * 8, 16, 8); }
    });
    stripe.wrapS = stripe.wrapT = THREE.RepeatWrapping; stripe.repeat.set(1, 3);
    const line = checkTex(16, 2);
    line.magFilter = THREE.NearestFilter;
    return (finishCache[wid] = {
      st, banner: cloth(banner), flag: cloth(checkTex(6, 4)), line: new THREE.MeshStandardMaterial({ map: line, roughness: 0.6 }),
      candy: new THREE.MeshStandardMaterial({ map: stripe, roughness: 0.35 }),
      wood: new THREE.MeshStandardMaterial({ color: 0x7a4a24, roughness: 0.9 }),
      dark: new THREE.MeshStandardMaterial({ color: 0x3a3f58, roughness: 0.5, metalness: 0.4 }),
      neon: new THREE.MeshStandardMaterial({ color: 0x5ff3ff, emissive: 0x5ff3ff, emissiveIntensity: 1.1, roughness: 0.3 }),
      pink: new THREE.MeshStandardMaterial({ color: 0xff4fe0, emissive: 0xff4fe0, emissiveIntensity: 1.1, roughness: 0.3 }),
      lamp: new THREE.MeshStandardMaterial({ color: 0xffc24a, emissive: 0xff9a1f, emissiveIntensity: 1.4, roughness: 0.4 }),
      bright: st.colors.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.3, metalness: 0.05 })),
    });
  }
  // a cloth plane that ripples: `pin` is the edge (in u, 0..1) held still
  function wavyCloth(w, h, nx, ny, mat, pin) {
    const geo = new THREE.PlaneGeometry(w, h, nx, ny);
    const base = geo.attributes.position.array.slice();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.userData.wave = (t, amp) => {
      const a = geo.attributes.position.array;
      for (let i = 0; i < a.length; i += 3) {
        const u = base[i] / w + 0.5, v = base[i + 1] / h + 0.5;
        const k = pin === 'left' ? u : pin === 'both' ? Math.sin(Math.PI * u) : 1;
        a[i + 2] = base[i + 2] + Math.sin(u * 9 - t * 5 + v * 1.5) * amp * k + Math.sin(u * 4 - t * 2.3) * amp * 0.4 * k;
        if (pin === 'left') a[i + 1] = base[i + 1] - u * u * h * 0.12;     // sags a little away from the pole
      }
      geo.attributes.position.needsUpdate = true;
      geo.computeVertexNormals();
    };
    mesh.userData.wave(0, 0.0);
    return mesh;
  }

  function addFinishDecor(piece, group, ghostMat) {
    const B = piece.B, q = quatOf(B);
    const M = finishMats(world ? world.id : 'park'), st = M.st;
    const put = (mesh, a, y, b, mat) => {
      if (mat) mesh.material = ghostMat || mat;
      mesh.position.copy(toW(B, a, y, b));
      mesh.quaternion.copy(q);
      mesh.castShadow = !ghostMat;
      group.add(mesh);
      return mesh;
    };
    // the line on the floor, square checks
    const line = new THREE.Mesh(new THREE.PlaneGeometry(HW * 2, 0.75), ghostMat || M.line);
    line.position.copy(toW(B, 0, 0.012, 0));
    line.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(vecW(B, 1, 0, 0), vecW(B, 0, 0, 1), UP));
    group.add(line);

    const PH = 3.6, PX = HW + 0.45;       // post height, how far out the posts stand
    const anim = [];
    for (const s of [-1, 1]) {
      // the posts
      if (st.post === 'blocks') {
        for (let k = 0; k < 4; k++) {
          const cube = put(new THREE.Mesh(GEO.box), s * PX, 0.45 + k * 0.9, 0, M.bright[(k + (s > 0 ? 2 : 0)) % M.bright.length]);
          cube.scale.setScalar(0.88);
          cube.rotateY((k % 2 ? 0.25 : -0.2) * s);
        }
      } else {
        const post = put(new THREE.Mesh(GEO.cyl), s * PX, PH / 2, 0,
          st.post === 'candy' ? M.candy : st.post === 'wood' ? M.wood : M.dark);
        post.scale.set(st.post === 'wood' ? 0.2 : 0.14, PH, st.post === 'wood' ? 0.2 : 0.14);
        if (st.post === 'neon') {          // glowing rings up the post
          for (let k = 0; k < 4; k++) {
            const ring = put(new THREE.Mesh(GEO.cyl), s * PX, 0.5 + k * 0.85, 0, k % 2 ? M.pink : M.neon);
            ring.scale.set(0.2, 0.09, 0.2);
          }
        }
      }
      // what's on top
      const topY = PH + 0.25;
      if (st.top === 'balloon') {
        for (let k = 0; k < 3; k++) {
          const ox = s * PX + (k - 1) * 0.32, oy = topY + 0.55 + (k === 1 ? 0.25 : 0);
          const ball = put(new THREE.Mesh(GEO.sphere), ox, oy, 0, M.bright[k % M.bright.length]);
          ball.scale.set(0.3, 0.36, 0.3);
          const str = put(new THREE.Mesh(GEO.cyl), (ox + s * PX) / 2, (oy + topY - 0.2) / 2, 0, M.dark);
          str.scale.set(0.012, oy - topY + 0.1, 0.012);
          str.rotateZ((s * PX - ox) * 0.5);
          const ph = k * 1.7 + s;
          anim.push((t) => { ball.position.y = toW(B, 0, oy + Math.sin(t * 2 + ph) * 0.08, 0).y; });
        }
      } else if (st.top === 'lantern') {
        const arm = put(new THREE.Mesh(GEO.box), s * (PX - 0.35), PH - 0.1, 0, M.wood);
        arm.scale.set(0.75, 0.12, 0.12);
        const lamp = put(new THREE.Mesh(GEO.box), s * (PX - 0.62), PH - 0.55, 0, M.lamp);
        lamp.scale.set(0.26, 0.36, 0.26);
        const cap = put(new THREE.Mesh(GEO.cone), s * (PX - 0.62), PH - 0.28, 0, M.dark);
        cap.scale.set(0.22, 0.18, 0.22);
        const ph = s;
        anim.push((t) => { lamp.rotation.z = Math.sin(t * 1.6 + ph) * 0.06; lamp.material.emissiveIntensity = 1.2 + Math.sin(t * 9 + ph) * 0.15; });
      } else if (st.top === 'spintop') {
        const top = put(new THREE.Mesh(GEO.cone), s * PX, topY + 0.35, 0, M.bright[s > 0 ? 1 : 0]);
        top.scale.set(0.42, 0.6, 0.42);
        const knob = put(new THREE.Mesh(GEO.cyl), s * PX, topY + 0.75, 0, M.bright[2]);
        knob.scale.set(0.06, 0.3, 0.06);
        anim.push((t) => { top.rotation.set(Math.PI + Math.sin(t * 3) * 0.08, t * 6 * s, 0); });
      } else if (st.top === 'ring') {
        const orb = put(new THREE.Mesh(GEO.sphere), s * PX, topY + 0.45, 0, M.pink);
        orb.scale.setScalar(0.22);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.05, 8, 32), ghostMat || M.neon);
        ring.position.copy(orb.position);
        group.add(ring);
        anim.push((t) => { ring.rotation.set(t * 1.8, t * 1.1 * s, 0); orb.position.y = toW(B, 0, topY + 0.45 + Math.sin(t * 2.5 + s) * 0.1, 0).y; });
      }
      // a checkered flag flying from each post, out to the side
      const pole = put(new THREE.Mesh(GEO.cyl), s * (PX + 0.15), PH + 0.9, 0.05, M.dark);
      pole.scale.set(0.04, 1.6, 0.04);
      const flag = wavyCloth(1.3, 0.85, 12, 4, ghostMat || M.flag, 'left');
      // the flag's held edge is its left (u=0). Both flags stream the same way, along the track, as if
      // one breeze blows through the finish (pointing them outward made them blow in opposite directions)
      flag.quaternion.copy(q);
      flag.rotateY(-Math.PI / 2);
      flag.position.copy(toW(B, s * (PX + 0.15), PH + 1.25, 0.05)).add(new THREE.Vector3(1, 0, 0).applyQuaternion(flag.quaternion).multiplyScalar(0.65));
      flag.castShadow = !ghostMat;
      group.add(flag);
      anim.push((t) => flag.userData.wave(t, 0.14));
    }
    // the banner hangs across the top between the posts
    const banner = wavyCloth(PX * 2 - 0.3, 1.15, 28, 4, ghostMat || M.banner, 'both');
    banner.position.copy(toW(B, 0, PH - 0.5, 0));
    banner.quaternion.copy(q);
    banner.rotateY(Math.PI);              // its front faces the marbles coming in
    anim.push((t) => banner.userData.wave(t * 0.7, 0.07));
    banner.castShadow = !ghostMat;
    group.add(banner);
    const ropeY = PH - 0.5 + 0.6;
    const rope = put(new THREE.Mesh(GEO.cyl), 0, ropeY, 0, st.post === 'neon' ? M.neon : M.dark);
    rope.scale.set(0.035, PX * 2, 0.035);
    rope.rotateZ(Math.PI / 2);
    if (!ghostMat) piece.finishAnim = (t) => { for (const f of anim) f(t); };
  }

  // ---------- Obstacles ----------
  // Each one adds moving colliders: { kind: 'box' | 'capsule' | 'cyl', ..., vel(p, out) }.
  const OBSTACLES = {
    spinner(piece, group, ghostMat) {
      const B = piece.B;
      const dirSign = piece.idx % 2 ? -1 : 1;
      const BAR = HW - 0.15;
      const post = new THREE.Mesh(GEO.cyl, ghostMat || MAT.dark);
      post.scale.set(0.25, 1.1, 0.25);
      post.position.copy(toW(B, 0, 0.55, 0));
      group.add(post);
      const bar = new THREE.Mesh(GEO.box, ghostMat || MAT.red);
      bar.castShadow = !ghostMat;
      group.add(bar);
      const pivot = toW(B, 0, 0.36, 0);
      const w = 1.4 * dirSign;
      piece.obstacles.push({
        kind: 'cyl', c: toW(B, 0, 0, 0), r: 0.25, y0: pivot.y - 0.4, y1: pivot.y + 0.8,
        vel: (p, o) => o.set(0, 0, 0),
        update() {},
      });
      piece.obstacles.push({
        kind: 'box', c: pivot.clone(), ax: [new THREE.Vector3(), UP.clone(), new THREE.Vector3()], h: [BAR, 0.16, 0.15],
        vel: (p, o) => o.set(w * (p.z - pivot.z), 0, -w * (p.x - pivot.x)),
        update(time) {
          const ang = time * w;
          vecW(B, Math.cos(ang), 0, Math.sin(ang), this.ax[0]);
          this.ax[2].crossVectors(this.ax[0], UP).normalize();
          placeBox(bar, this.c, this.ax[0], this.ax[1], this.ax[2], BAR * 2, 0.32, 0.3);
        },
      });
    },

    gates(piece, group, ghostMat) {
      const B = piece.B;
      const GAP = 1.0, AMP = HW - GAP;
      piece.gapAt = [0, 0];
      piece.gateRows = [-2, 2];
      piece.gateRows.forEach((bb, row) => {
        const meshes = [0, 1].map(() => {
          const m = new THREE.Mesh(GEO.box, ghostMat || MAT.red);
          m.castShadow = !ghostMat;
          group.add(m);
          return m;
        });
        const phase = row * Math.PI + piece.idx;
        const speed = 1.2;
        let gapV = 0;
        const parts = [0, 1].map((side) => ({
          kind: 'box', c: new THREE.Vector3(), ax: [vecW(B, 1, 0, 0), UP.clone(), vecW(B, 0, 0, 1)], h: [0.5, 0.4, 0.15],
          vel: (p, o) => vecW(B, gapV, 0, 0, o),
          update(time) {
            const g = Math.sin(time * speed + phase) * AMP;
            gapV = Math.cos(time * speed + phase) * AMP * speed;
            const a0 = side ? g + GAP : -HW, a1 = side ? HW : g - GAP;
            this.h[0] = Math.max(0.01, (a1 - a0) / 2);
            toW(B, (a0 + a1) / 2, 0.4, bb, this.c);
            placeBox(meshes[side], this.c, this.ax[0], this.ax[1], this.ax[2], this.h[0] * 2, 0.8, 0.3);
            if (side === 0) piece.gapAt[row] = g;
          },
        }));
        parts.forEach((p) => piece.obstacles.push(p));
      });
    },

    bumpers(piece, group, ghostMat) {
      const B = piece.B;
      // a diamond -- the gaps either side of the middle line are wider than a marble
      BUMPERS.forEach(([a, b], i) => {
        const c = toW(B, a, 0, b);
        const look = bumperLook(ghostMat, i);
        look.position.copy(c);
        look.quaternion.copy(quatOf(B));
        group.add(look);
        piece.obstacles.push({
          kind: 'cyl', c, r: 0.45, y0: c.y - 0.2, y1: c.y + 0.8, bumper: true, flash: 0,
          vel: (p, o) => o.set(0, 0, 0),
          update(time, dt) {
            this.flash = Math.max(0, this.flash - dt * 4);
            const s = 1 + this.flash * 0.35;
            look.scale.set(s, 1, s);
          },
        });
      });
    },

    // the post the spiral winds round
    spiral(piece, group, ghostMat) {
      const B = piece.B;
      const top = toW(B, 0, 1.3, SP_C), ph = top.y - GROUND_Y;
      const post = new THREE.Mesh(GEO.cyl, ghostMat || MAT.column);
      post.scale.set(0.55, ph, 0.55);
      post.position.set(top.x, GROUND_Y + ph / 2, top.z);
      post.castShadow = !ghostMat;
      const cap = new THREE.Mesh(GEO.sphere, ghostMat || MAT.yellow);
      cap.scale.setScalar(0.75);
      cap.position.copy(top);
      group.add(still(post, cap), cap);
    },

    trampoline(piece, group, ghostMat) {
      const B = piece.B;
      const q = quatOf(B);
      const pad = new THREE.Mesh(GEO.box, ghostMat || MAT.tramp);
      pad.scale.set(HW * 2 - 0.7, 0.08, 3.0);
      pad.quaternion.copy(q);
      group.add(pad);
      for (const [a, b, sa, sb] of [[0, 2.15, HW * 2 - 0.2, 0.3], [0, 5.35, HW * 2 - 0.2, 0.3], [-HW + 0.25, 3.75, 0.3, 3.5], [HW - 0.25, 3.75, 0.3, 3.5]]) {
        const rim = new THREE.Mesh(GEO.box, ghostMat || MAT.yellow);
        rim.position.copy(toW(B, a, 0.1, b));
        rim.quaternion.copy(q);
        rim.scale.set(sa, 0.2, sb);
        rim.castShadow = !ghostMat;
        group.add(still(rim));
      }
      piece.boing = 0;
      piece.obstacles.push({
        off: true,
        update(time, dt) {
          piece.boing = Math.max(0, piece.boing - (dt || 0) * 4);
          // the mat dips when someone bounces, then wobbles back
          const dip = piece.boing * Math.cos(piece.boing * 12) * 0.18;
          pad.position.copy(toW(B, 0, 0.06 - dip, 3.75));
        },
      });
    },

    // an arch with a swirling doorway; rebuildTrack decides which way each one goes
    corkscrew(piece, group, ghostMat) { OBSTACLES.spiral(piece, group, ghostMat); },

    // a big cannon on wheels; the race loop does the loading and firing
    cannon(piece, group, ghostMat) {
      const B = piece.B;
      const dir = vecW(B, 0, Math.sin(CAN_TILT), Math.cos(CAN_TILT));
      const breech = toW(B, 0, 0.55, 0.2);
      const barrel = new THREE.Group();
      const tube = new THREE.Mesh(GEO.cyl, ghostMat || MAT.cannon);
      tube.scale.set(1.0, 3.2, 1.0); tube.position.y = 1.6;
      const lip = new THREE.Mesh(GEO.cyl, ghostMat || MAT.yellow);
      lip.scale.set(1.15, 0.3, 1.15); lip.position.y = 3.1;
      const mouth = new THREE.Mesh(GEO.cyl, ghostMat || MAT.black);
      mouth.scale.set(0.8, 0.05, 0.8); mouth.position.y = 3.26;
      const band = new THREE.Mesh(GEO.cyl, ghostMat || MAT.yellow);
      band.scale.set(1.08, 0.25, 1.08); band.position.y = 0.6;
      const back = new THREE.Mesh(GEO.sphere, ghostMat || MAT.cannon);
      back.scale.setScalar(1.0);
      barrel.add(tube, lip, mouth, band, back);
      barrel.position.copy(breech);
      barrel.quaternion.setFromUnitVectors(UP, dir);
      group.add(barrel);
      for (const sa of [-1, 1]) {
        const wheel = new THREE.Mesh(GEO.cyl, ghostMat || MAT.wheel);
        wheel.position.copy(toW(B, sa * 1.45, 0.75, 0.2));
        wheel.quaternion.setFromUnitVectors(UP, vecW(B, 1, 0, 0));
        wheel.scale.set(0.75, 0.25, 0.75);
        wheel.castShadow = !ghostMat;
        const hub = new THREE.Mesh(GEO.cyl, ghostMat || MAT.yellow);
        hub.position.copy(wheel.position); hub.quaternion.copy(wheel.quaternion);
        hub.scale.set(0.22, 0.3, 0.22);
        group.add(still(wheel, hub), hub);
      }
      tube.castShadow = back.castShadow = !ghostMat;
      piece.cannon = { dir, recoil: 0 };
      piece.obstacles.push({
        off: true,
        update(time, dt) {
          const c = piece.cannon;
          c.recoil = Math.max(0, c.recoil - (dt || 0) * 3);
          barrel.position.copy(breech).addScaledVector(dir, -c.recoil * 0.5);
        },
      });
    },

    // Three circus seals sitting up on drums. Each is two shapes (the seal and its flippers) in one
    // material, coloured point by point, so a piece costs only a handful of draws.
    seals(piece, group, ghostMat) {
      const B = piece.B, q = quatOf(B), G = sealShapes();
      const padAt = toW(B, 0, 0.1, SEAL_PAD);
      const disc = (mat, r, pos) => {
        const m = new THREE.Mesh(GEO.cyl, ghostMat || mat);
        m.scale.set(r, 0.12, r); m.quaternion.copy(q); m.position.copy(pos);
        m.receiveShadow = !ghostMat; m.userData.round = 'keep';     // (keeps the picture on top)
        group.add(m);
        return m;
      };
      const pad = disc(MAT.sealPad, 1.9, padAt);
      still(disc(MAT.sealTarget, 2.2, toW(B, 0, 0.02, SEAL_LAND)));
      const rim = new THREE.Mesh(GEO.torus, ghostMat || MAT.yellow);
      rim.scale.set(1.95, 1.95, 2.4); rim.quaternion.copy(q).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2));
      rim.position.copy(toW(B, 0, 0.12, SEAL_PAD));
      group.add(still(rim));
      const list = SEAL_B.map((b, n) => {
        const drum = new THREE.Mesh(G.drums[n], ghostMat || MAT.seal);
        drum.position.copy(toW(B, 0, 0, b)); drum.quaternion.copy(q); drum.castShadow = drum.receiveShadow = !ghostMat;
        const body = new THREE.Mesh(G.bodies[n], ghostMat || MAT.seal);
        body.position.copy(toW(B, 0, G.top, b)); body.quaternion.copy(q); body.castShadow = !ghostMat;
        const flips = [-1, 1].map((sd) => {
          const f = new THREE.Mesh(G.flip, ghostMat || MAT.seal);
          f.position.set(sd * 1.65 * SEAL_K, 3.5 * SEAL_K, 0.45 * SEAL_K);
          body.add(f);
          return f;
        });
        group.add(still(drum), body);
        return { body, flips, hit: 9, t: n * 1.3 };
      });
      piece.seals = { list, spring: 0 };
      const move = (dt) => {
        const sp = piece.seals.spring = Math.max(0, piece.seals.spring - dt * 3);
        pad.position.y = padAt.y - Math.abs(sp * Math.cos(sp * 12)) * 0.08;
        for (const s of list) {
          // sway a little; a marble on the nose squashes the seal down, then it springs up and claps
          s.t += dt; s.hit += dt;
          const dip = 0.24 * Math.exp(-4.5 * s.hit) * Math.sin(s.hit * 15), clap = s.hit < 1.5;
          s.body.scale.set(1 + dip * 0.5, 1 - dip, 1 + dip * 0.5);
          s.body.quaternion.copy(q).multiply(sealTilt.setFromAxisAngle(sealAxis, Math.sin(s.t * 1.7) * 0.03));
          s.flips.forEach((f, i) => f.rotation.set(clap ? 1.2 : 0, 0,
            (i ? 1 : -1) * (clap ? -0.12 - 0.37 * Math.sin(s.hit * 24) : 0.35 + Math.sin(s.t * 2.3) * 0.08)));
        }
      };
      piece.obstacles.push({ off: true, update(time, dt) { move(dt || 0); } });
      move(0);
    },

    // a pointy splitter where the fork divides, with signs
    fork(piece, group, ghostMat) {
      const B = piece.B;
      const post = new THREE.Mesh(GEO.cyl, ghostMat || MAT.dark);
      post.scale.set(0.08, 2.2, 0.08);
      post.position.copy(toW(B, -0.05, 1.1, -0.2));
      group.add(still(post));
      for (const [sa, txt, col] of [[-1, 'SAFE', '#5dff8a'], [1, 'FAST!', '#ff6b2c']]) {
        const sign = new THREE.Mesh(GEO.box, ghostMat || signMat(txt, col));
        sign.position.copy(toW(B, -0.05 + sa * 0.55, 2.0, -0.2));
        sign.quaternion.copy(quatOf(B));
        sign.rotateY(Math.PI);
        sign.scale.set(1.05, 0.42, 0.06);
        group.add(still(sign));
      }
    },

    // two pinball flippers that snap forward now and then, leaving a gap down the middle
    flippers(piece, group, ghostMat) {
      const B = piece.B;
      // the hinges stand in from the walls, leaving a lane down each side, so nothing gets wedged
      const FL = 1.3, PA = 1.85, PB = 1.0;
      for (const sa of [-1, 1]) {
        const pivot = toW(B, sa * PA, 0.25, PB);
        const knob = new THREE.Mesh(GEO.cyl, ghostMat || MAT.dark);
        knob.scale.set(0.2, 0.6, 0.2);
        knob.position.copy(pivot);
        piece.obstacles.push({ kind: 'cyl', c: pivot.clone(), r: 0.2, y0: pivot.y - 0.6, y1: pivot.y + 0.6,
          vel: (p, o) => o.set(0, 0, 0), update() {} });
        const bar = new THREE.Mesh(GEO.box, ghostMat || MAT.red);
        bar.castShadow = !ghostMat;
        group.add(still(knob), bar);
        const phase = (sa > 0 ? 0 : 0.8) + piece.idx * 0.37;
        piece.obstacles.push({
          kind: 'box', c: new THREE.Vector3(), ax: [new THREE.Vector3(), UP.clone(), new THREE.Vector3()], h: [FL / 2, 0.22, 0.16],
          yaw: null, w: 0,
          vel(p, out) { return out.set(this.w * (p.z - pivot.z), 0, -this.w * (p.x - pivot.x)); },
          update(time, dt) {
            const ph = (time + phase) % 1.6;
            // snap up fast, hold a moment, ease back down, rest
            const up = ph < 0.15 ? ph / 0.15 : ph < 0.45 ? 1 : ph < 0.95 ? 1 - (ph - 0.45) / 0.5 : 0;
            const th = 0.5 - up;    // +0.5 rests pointing back, -0.5 points forward
            const d = vecW(B, -sa * Math.cos(th), 0, -Math.sin(th)).normalize();
            const yaw = Math.atan2(d.x, d.z);
            if (dt && this.yaw !== null) {
              let dy = yaw - this.yaw;
              while (dy > Math.PI) dy -= Math.PI * 2;
              while (dy < -Math.PI) dy += Math.PI * 2;
              this.w = dy / dt;
            }
            this.yaw = yaw;
            this.ax[0].copy(d);
            this.ax[2].crossVectors(d, UP).normalize();
            this.c.copy(pivot).addScaledVector(d, FL / 2);
            placeBox(bar, this.c, d, UP, this.ax[2], FL, 0.44, 0.32);
          },
        });
      }
    },

    // a big fan at the side that blows in gusts across the track
    fan(piece, group, ghostMat) {
      const B = piece.B;
      const side = piece.idx % 2 ? 1 : -1;
      const rig = new THREE.Group();
      rig.position.copy(toW(B, side * (HW + 0.7), 1.2, 0));
      rig.quaternion.copy(quatOf(B));
      const ring = new THREE.Mesh(GEO.torus, ghostMat || MAT.dark);
      ring.scale.set(1.15, 1.15, 3);
      ring.rotation.y = Math.PI / 2;
      const hub = new THREE.Mesh(GEO.sphere, ghostMat || MAT.yellow);
      hub.scale.setScalar(0.22);
      const blades = new THREE.Group();
      for (let k = 0; k < 4; k++) {
        const arm = new THREE.Group();
        arm.rotation.x = k * Math.PI / 2;
        const bl = new THREE.Mesh(GEO.box, ghostMat || MAT.white);
        bl.position.y = 0.55; bl.scale.set(0.06, 0.95, 0.38); bl.rotation.y = 0.35;
        arm.add(bl);
        blades.add(arm);
      }
      const post = new THREE.Mesh(GEO.cyl, ghostMat || MAT.dark);
      post.scale.set(0.12, 1.45, 0.12); post.position.y = -0.72;
      rig.add(ring, hub, blades, post);
      group.add(rig);
      // see-through streaks show the wind
      const streaks = [];
      if (!ghostMat) for (let k = 0; k < 5; k++) {
        const st = new THREE.Mesh(GEO.box, MAT.wind);
        st.scale.set(1.2, 0.05, 0.05);
        group.add(st);
        streaks.push({ st, b: -3 + k * 1.5, y: 0.3 + (k % 3) * 0.35, off: k * 0.37 });
      }
      piece.wind = { dir: vecW(B, -side, 0, 0), k: 1 };
      let spin = 0;
      piece.obstacles.push({
        off: true,
        update(time, dt) {
          const on = (time + piece.idx * 0.9) % 4.5 < 3;
          piece.wind.k += ((on ? 1 : 0) - piece.wind.k) * Math.min(1, (dt || 1) * 4);
          spin += (dt || 0) * (3 + 22 * piece.wind.k);
          blades.rotation.x = spin;
          for (const s of streaks) {
            const u = (time * 1.6 + s.off) % 1;
            s.st.position.copy(toW(B, side * (HW - 0.3 - u * (2 * HW - 0.6)), s.y, s.b));
            s.st.quaternion.copy(quatOf(B));
            s.st.visible = piece.wind.k > 0.4;
          }
        },
      });
    },

    // a plank on a pivot: it rests with the near end down, and tips once you're past the middle
    seesaw(piece, group, ghostMat) {
      const B = piece.B;
      // raised end stays low enough that nothing can roll underneath it -- you wait, or hop up
      const PY = 0.255, TH = Math.asin(0.375 / SEE_L);
      const pivot = toW(B, 0, PY, 0);
      const right = vecW(B, 1, 0, 0);
      for (const sa of [-1, 1]) {
        const stand = new THREE.Mesh(GEO.box, ghostMat || MAT.dark);
        stand.position.copy(toW(B, sa * (HW - 0.2), (PY - 0.3) / 2, 0));
        stand.scale.set(0.25, PY + 0.3, 0.5);
        stand.quaternion.copy(quatOf(B));   // thin across the track whichever way the piece faces
        group.add(still(stand));
      }
      const axle = new THREE.Mesh(GEO.cyl, ghostMat || MAT.dark);
      axle.position.copy(pivot);
      axle.quaternion.setFromUnitVectors(UP, right);
      axle.scale.set(0.16, HW * 2 - 0.2, 0.16);
      const plank = new THREE.Mesh(GEO.box, ghostMat || MAT.seesaw);
      plank.castShadow = !ghostMat;
      group.add(still(axle), plank);
      let ang = TH, rate = 0;
      const omega = new THREE.Vector3(), rel = new THREE.Vector3();
      piece.obstacles.push({
        kind: 'box', floor: true, c: pivot.clone(), ax: [right.clone(), new THREE.Vector3(), new THREE.Vector3()], h: [HW, 0.12, SEE_L],
        vel(p, out) { omega.copy(right).multiplyScalar(rate); rel.subVectors(p, pivot); return out.crossVectors(omega, rel); },
        update(time, dt) {
          // which way do the marbles on it make it lean?
          let lean = 0;
          if (mode === 'race') for (const m of marbles) {
            if (!m.mesh.visible) continue;
            const dx = m.pos.x - B.cx, dz = m.pos.z - B.cz, dy = m.pos.y - B.y0;
            const a = dx * B.rx + dz * B.rz, b = dx * B.fx + dz * B.fz;
            if (Math.abs(a) < HW && Math.abs(b) < SEE_L && dy > -0.5 && dy < 2) lean += b;
          }
          const want = lean > 0.2 ? -TH : TH;
          const prev = ang;
          ang += Math.max(-2.2 * (dt || 0), Math.min(2.2 * (dt || 0), want - ang));
          rate = dt ? (ang - prev) / dt : 0;
          vecW(B, 0, Math.sin(ang), Math.cos(ang), this.ax[2]);
          vecW(B, 0, Math.cos(ang), -Math.sin(ang), this.ax[1]);
          placeBox(plank, this.c, this.ax[0], this.ax[1], this.ax[2], HW * 2 - 0.06, 0.24, SEE_L * 2);
        },
      });
    },

    // the whirlpool's look: a see-through neck under the hole down to the way out
    whirlpool(piece, group, ghostMat) {
      const B = piece.B;
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(WP_HOLE + 0.05, WP_HOLE + 0.35, 2 * LH + wpY(WP_HOLE) - 0.3, 24, 1, true),
        ghostMat || MAT.glass);
      const top = wpY(WP_HOLE), bot = -2 * LH + 0.3;
      neck.position.copy(toW(B, 0, (top + bot) / 2, WP_B));
      group.add(still(neck));
    },

    // A lift, like a real one: the car hangs from a rope that runs up over a pulley wheel and
    // down to a heavy counterweight, so as the car goes up the weight comes down (and the wheel
    // turns). It waits at the bottom with its gate open; roll in and up it goes. At the top it
    // tips you gently out onto the deck, then goes back down for the next marble.
    elevator(piece, group, ghostMat) {
      const B = piece.B, q = quatOf(B);
      const CB = (EL_B0 + EL_B1) / 2, CL = (EL_B1 - EL_B0) / 2;      // car middle and half-length
      const WA = HW + 1.15;                                           // counterweight's side lane
      const WHEEL_R = WA / 2, WHEEL_A = WA / 2, WHEEL_Y = EL_TOP + 4.4;
      const right = vecW(B, 1, 0, 0), fwd = vecW(B, 0, 0, 1);
      const mat = (m) => ghostMat || m;
      const add = (geo, m, shadow) => { const x = new THREE.Mesh(geo, mat(m)); x.castShadow = !ghostMat && !!shadow; group.add(x); return x; };
      // the tower: four posts round the shaft up to the wheel, and a beam the wheel hangs from
      for (const sb of [EL_B0 - 0.25, EL_B1 + 0.25]) {
        for (const sa of [-HW - 0.25, WA + 0.55]) {
          const post = still(add(GEO.box, MAT.dark));
          placeBox(post, toW(B, sa, (WHEEL_Y + 0.6) / 2 - 0.3, sb), right, UP, null, 0.22, WHEEL_Y + 0.6, 0.22);
        }
        const beam = still(add(GEO.box, MAT.dark));
        placeBox(beam, toW(B, (WA + 0.55 - HW - 0.25) / 2, WHEEL_Y + 0.3, sb), right, UP, null, WA + HW + 1.0, 0.22, 0.22);
      }
      const axle = still(add(GEO.box, MAT.dark));
      placeBox(axle, toW(B, WHEEL_A, WHEEL_Y, CB), right, UP, null, 0.16, 0.16, EL_B1 - EL_B0 + 0.6);
      // the pulley wheel (turns as the rope runs over it), with spokes so you can see it go round
      const wheel = new THREE.Group();
      wheel.position.copy(toW(B, WHEEL_A, WHEEL_Y, CB));
      wheel.quaternion.setFromUnitVectors(UP, fwd);
      group.add(wheel);
      const rim = new THREE.Mesh(GEO.cyl, mat(MAT.yellow)); rim.scale.set(WHEEL_R, 0.35, WHEEL_R); wheel.add(rim);
      const hub = new THREE.Mesh(GEO.cyl, mat(MAT.dark)); hub.scale.set(WHEEL_R * 0.86, 0.38, WHEEL_R * 0.86); wheel.add(hub);
      const spokes = new THREE.Group(); wheel.add(spokes);
      for (let k = 0; k < 3; k++) {
        const sp = new THREE.Mesh(GEO.box, mat(MAT.yellow));
        sp.scale.set(WHEEL_R * 1.7, 0.42, 0.18); sp.rotation.y = k * Math.PI / 3; spokes.add(sp);
      }
      // the car: a yellow floor, a frame round it and a crossbar the rope ties to
      const car = new THREE.Group(); group.add(car);
      const carFloor = new THREE.Mesh(GEO.box, mat(MAT.yellow)); carFloor.castShadow = !ghostMat; car.add(carFloor);
      const carBits = [];
      for (const sa of [-1, 1]) for (const sb of [-1, 1]) carBits.push({ a: sa * (HW - 0.12), b: CB + sb * (CL - 0.12), y: 1.5, sx: 0.16, sy: 3.0, sz: 0.16 });
      carBits.push({ a: 0, b: CB, y: 3.0, sx: HW * 2, sy: 0.18, sz: 0.2 });          // crossbar over the middle
      for (const sa of [-1, 1]) carBits.push({ a: sa * (HW - 0.12), b: CB, y: 3.0, sx: 0.16, sy: 0.16, sz: CL * 2 });
      const bitMeshes = carBits.map(() => { const x = new THREE.Mesh(GEO.box, mat(MAT.white)); car.add(x); return x; });
      // the counterweight, in its own lane beside the shaft
      const weight = add(GEO.box, MAT.dark, true);
      // the ropes: car up to the wheel, and down from the other side of the wheel to the weight
      const ropeMat = ghostMat || new THREE.MeshStandardMaterial({ color: 0x6b4a2a, roughness: 0.9 });
      const ropeCar = new THREE.Mesh(GEO.cyl, ropeMat), ropeW = new THREE.Mesh(GEO.cyl, ropeMat);
      group.add(ropeCar, ropeW);
      // the gate across the way in, and the back wall above it (so nobody rolls out of the car)
      const gateMesh = add(GEO.box, MAT.red);
      const back = still(add(GEO.box, MAT.glass));   // see-through, so the camera behind you can still see
      placeBox(back, toW(B, 0, (1.7 + EL_TOP + 1.6) / 2, EL_B0 - 0.15), right, UP, null, HW * 2, EL_TOP - 0.1, 0.3);
      // under the deck: the shaft's front wall, flush with the deck, so you can only roll out at the top
      const front = still(add(GEO.box, MAT.glass));
      placeBox(front, toW(B, 0, EL_TOP / 2 - 0.05, EL_B1 + 0.15), right, UP, null, HW * 2, EL_TOP - 0.1, 0.3);

      let y = 0, vy = 0, st = 'bottom', t = 0, gate = 0;
      const tmp = new THREE.Vector3();
      const onCar = (m) => {
        if (!m.mesh.visible) return false;
        const dx = m.pos.x - B.cx, dz = m.pos.z - B.cz, dy = m.pos.y - B.y0 - y;
        const a = dx * B.rx + dz * B.rz, b = dx * B.fx + dz * B.fz;
        return Math.abs(a) < HW && b > EL_B0 + 0.2 && b < EL_B1 && dy > -0.3 && dy < 1.6;
      };
      const carBox = {
        kind: 'box', floor: true, c: new THREE.Vector3(), ax: [right.clone(), UP.clone(), fwd.clone()], h: [HW - 0.02, 0.15, CL - 0.02],
        vel(p, out) { return out.set(0, vy, 0); },
        update(time, dt) {
          dt = dt || 0;
          const racing = mode === 'race' || attract;
          const riders = racing ? marbles.filter(onCar) : [];
          t -= dt;
          if (st === 'bottom') {
            // somebody's in: shut the gate and go (in the builder it just goes up and down to show off)
            if (riders.length ? t < -0.45 : !racing && t < -2.5) { st = 'up'; t = 0; }
            if (!riders.length && racing) t = 0;
          } else if (st === 'up') {
            vy = 3.4; y += vy * dt;
            if (y >= EL_TOP) { y = EL_TOP; vy = 0; st = 'top'; t = 1.4; if (riders.includes(player) && mode === 'race') sfxSelect(); }
          } else if (st === 'top') {
            // tip the riders out onto the deck, then head back down once the car is empty
            for (const m of riders) m.vel.addScaledVector(fwd, 7 * dt);
            if (t <= 0 && !riders.length) st = 'down';
          } else if (st === 'down') {
            vy = -4.2; y += vy * dt;
            if (y <= 0) { y = 0; vy = 0; st = 'bottom'; t = 0; }
          }
          // the gate is open only while the car sits at the bottom
          gate += ((st === 'bottom' ? 0 : 1) - gate) * Math.min(1, dt * 10);
          gateBox.off = gate < 0.5;
          toW(B, 0, -0.15 + y, CB, this.c);
          carFloor.position.copy(this.c); carFloor.quaternion.copy(q); carFloor.scale.set(HW * 2 - 0.06, 0.3, CL * 2 - 0.06);
          carBits.forEach((cb, i) => { bitMeshes[i].position.copy(toW(B, cb.a, y + cb.y, cb.b)); bitMeshes[i].quaternion.copy(q); bitMeshes[i].scale.set(cb.sx, cb.sy, cb.sz); });
          // the weight goes down as the car goes up (the same rope runs over the wheel)
          const wy = EL_TOP + 1.2 - y;
          weight.position.copy(toW(B, WA, wy, CB)); weight.quaternion.copy(q); weight.scale.set(0.9, 1.6, 1.6);
          const topY = WHEEL_Y;
          const ropeTo = (mesh, a, y0) => {
            const len = Math.max(0.05, topY - y0);
            mesh.position.copy(toW(B, a, y0 + len / 2, CB)); mesh.scale.set(0.06, len, 0.06);
          };
          ropeTo(ropeCar, 0, y + 3.0);
          ropeTo(ropeW, WA, wy + 0.8);
          spokes.rotation.y = -y / WHEEL_R;
          gateMesh.position.copy(toW(B, 0, -1.6 + gate * 2.4, EL_B0 - 0.15)); gateMesh.quaternion.copy(q);
          gateMesh.scale.set(HW * 2 - 0.1, 1.6, 0.24);
          gateMesh.visible = gate > 0.05;
          void tmp;
        },
      };
      const gateBox = { kind: 'box', c: toW(B, 0, 0.8, EL_B0 - 0.15), ax: [right.clone(), UP.clone(), fwd.clone()], h: [HW, 0.8, 0.12],
        off: true, vel(p, out) { return out.set(0, 0, 0); }, update() {} };
      const backBox = { kind: 'box', c: toW(B, 0, (1.7 + EL_TOP + 1.6) / 2, EL_B0 - 0.15), ax: [right.clone(), UP.clone(), fwd.clone()],
        h: [HW, (EL_TOP - 0.1) / 2, 0.15], vel(p, out) { return out.set(0, 0, 0); }, update() {} };
      const frontBox = { kind: 'box', c: toW(B, 0, EL_TOP / 2 - 0.05, EL_B1 + 0.15), ax: [right.clone(), UP.clone(), fwd.clone()],
        h: [HW, (EL_TOP - 0.1) / 2, 0.15], vel(p, out) { return out.set(0, 0, 0); }, update() {} };
      piece.obstacles.push(carBox, gateBox, backBox, frontBox);
      carBox.update(0, 0);
    },

    // eight rainbow bars, low note to high: each one rings when a marble rolls onto it.
    // Five drums set into holes in the track, like a drum kit laid flat: a skin flush with the floor
    // (with a star in the middle), a shiny hoop, a sparkly lacquered shell hanging under the track
    // with chrome lugs and tension rods. A skin dips and lights up when it's hit.
    drums(piece, group, ghostMat) {
      const B = piece.B, q = quatOf(B), up = vecW(B, 0, 1, 0);
      const flat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
      piece.drumHit = DRUM_B.map(() => 0);
      const skins = [];
      if (!MAT.drumHoop) {
        MAT.drumHoop = new THREE.MeshStandardMaterial({ color: 0xe8eef8, roughness: 0.18, metalness: 0.85, emissive: 0x333a48 });
        MAT.drumLug = new THREE.MeshStandardMaterial({ color: 0xdfe6f2, roughness: 0.2, metalness: 0.9, emissive: 0x2a3040 });
        MAT.drumSkins = DRUM_COL.map((col) => new THREE.MeshStandardMaterial({ roughness: 0.7, emissive: 0xffffff, emissiveIntensity: 0,
          map: canvasTexture(128, 128, (c) => {
            const gr = c.createRadialGradient(64, 64, 10, 64, 64, 64);
            gr.addColorStop(0, '#fffaf0'); gr.addColorStop(0.8, '#f6ecd8'); gr.addColorStop(1, '#d8c8a8');
            c.fillStyle = gr; c.fillRect(0, 0, 128, 128);
            c.fillStyle = '#' + new THREE.Color(col).getHexString();
            c.beginPath();
            for (let i = 0; i < 10; i++) { const an = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? 9 : 22; c.lineTo(64 + Math.cos(an) * rr, 64 + Math.sin(an) * rr); }
            c.fill();
            c.strokeStyle = 'rgba(0,0,0,0.08)'; c.lineWidth = 3; c.beginPath(); c.arc(64, 64, 40, 0, Math.PI * 2); c.stroke();
          }) }));
        MAT.drumShells = DRUM_COL.map((col) => new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.3, metalness: 0.35,
          clearcoat: 1, clearcoatRoughness: 0.08, map: canvasTexture(64, 64, (c) => {
            // sparkle wrap with a white racing stripe
            c.fillStyle = '#ffffff'; c.fillRect(0, 0, 64, 64);
            for (let i = 0; i < 260; i++) { c.fillStyle = 'rgba(' + (Math.random() < 0.5 ? '255,255,255' : '120,120,140') + ',0.6)'; c.fillRect(Math.random() * 64, Math.random() * 64, 1, 1); }
            c.fillStyle = 'rgba(255,255,255,0.9)'; c.fillRect(0, 26, 64, 5);
          }) }));
      }
      DRUM_B.forEach((b, k) => {
        const r = DRUM_R[k], L = drumHole(k), c = toW(B, 0, 0, b), depth = 1.1 + DRUM_VY[k] * 0.12;
        // the deck round the drum: the track's floor with a round hole cut in it
        const sh = new THREE.Shape();
        sh.moveTo(-HW, -L / 2); sh.lineTo(HW, -L / 2); sh.lineTo(HW, L / 2); sh.lineTo(-HW, L / 2); sh.closePath();
        const hole = new THREE.Path(); hole.absarc(0, 0, r + 0.08, 0, Math.PI * 2, true); sh.holes.push(hole);
        const dg = new THREE.ExtrudeGeometry(sh, { depth: 0.3, bevelEnabled: false, curveSegments: 40 });
        dg.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, -1, 0)));
        const uv = dg.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) + HW) / (2 * HW), uv.getY(i) / (2 * HW));
        const deck = new THREE.Mesh(dg, ghostMat || floorMat('drums'));
        deck.quaternion.copy(q); deck.position.copy(c);
        deck.receiveShadow = !ghostMat;
        group.add(still(deck));
        const skin = new THREE.Mesh(GEO.cyl, ghostMat || MAT.drumSkins[k]);
        skin.scale.set(r, 0.06, r); skin.quaternion.copy(q);
        skin.position.copy(c).addScaledVector(up, -0.05);
        skin.receiveShadow = !ghostMat;
        skin.userData.round = 'keep';   // keeps the cap's picture (the star) the right way round
        group.add(skin); skins.push(skin);
        const hoop = new THREE.Mesh(new THREE.TorusGeometry(r + 0.03, 0.1, 8, 40), ghostMat || MAT.drumHoop);
        hoop.quaternion.copy(q).multiply(flat);
        hoop.position.copy(c).addScaledVector(up, -0.03);
        group.add(still(hoop));
        if (ghostMat) return;
        const shell = new THREE.Mesh(new THREE.CylinderGeometry(r, r, depth, 40, 1, true), MAT.drumShells[k]);
        shell.material.side = THREE.DoubleSide;
        shell.quaternion.copy(q);
        shell.position.copy(c).addScaledVector(up, -0.05 - depth / 2);
        shell.castShadow = true;
        shell.userData.round = 'keep';
        group.add(still(shell));
        const bottom = new THREE.Mesh(new THREE.CircleGeometry(r, 40), MAT.drumShells[k]);
        bottom.quaternion.copy(q).multiply(flat);
        bottom.position.copy(c).addScaledVector(up, -0.05 - depth);
        group.add(still(bottom));
        const low = new THREE.Mesh(new THREE.TorusGeometry(r + 0.03, 0.09, 6, 32), MAT.drumHoop);
        low.quaternion.copy(hoop.quaternion); low.position.copy(c).addScaledVector(up, -0.05 - depth);
        group.add(still(low));
        // chrome lugs round the shell, with a tension rod up to the top hoop and down to the bottom one
        const NL = 8;
        for (let z = 0; z < NL; z++) {
          const an = (z + 0.5) / NL * Math.PI * 2, ca = Math.cos(an), sa = Math.sin(an);
          const lug = new THREE.Mesh(GEO.bead, MAT.drumLug);
          lug.scale.set(0.14, 0.32, 0.14);
          lug.position.copy(toW(B, ca * (r + 0.08), -0.05 - depth / 2, b + sa * (r + 0.08)));
          lug.userData.round = 'keep';
          group.add(still(lug));
          for (const [y0, y1] of [[-0.12, -0.05 - depth / 2 + 0.25], [-0.05 - depth / 2 - 0.25, -depth + 0.02]]) {
            const rod = new THREE.Mesh(GEO.rod, MAT.drumLug);
            rod.scale.set(0.035, y1 - y0, 0.035);
            rod.quaternion.copy(q);
            rod.position.copy(toW(B, ca * (r + 0.1), (y0 + y1) / 2, b + sa * (r + 0.1)));
            rod.userData.round = 'keep';
            group.add(still(rod));
          }
        }
      });
      piece.obstacles.push({
        off: true,
        update(time, dt) {
          skins.forEach((sk, k) => {
            const h2 = piece.drumHit[k] = Math.max(0, piece.drumHit[k] - (dt || 0) * 3.5);
            const dip = h2 * Math.cos(h2 * 14) * 0.14;
            sk.position.copy(toW(B, 0, -0.05 - Math.abs(dip), DRUM_B[k]));
            if (sk.material.emissiveIntensity !== undefined && MAT.drumSkins && sk.material === MAT.drumSkins[k]) sk.material.emissiveIntensity = h2 * 0.5;
          });
        },
      });
    },

    // Like a real xylophone the bars get shorter as the notes go up (they still span the track).
    xylophone(piece, group, ghostMat) {
      const B = piece.B, q = quatOf(B);
      const NB = 8, TL = 2 * S / NB;
      const COLORS = [0xff3b3b, 0xff8a1f, 0xffd60a, 0x3ddc54, 0x1fc8c8, 0x3b82ff, 0x6a4bff, 0xc04bff];
      // the wooden frame the bars rest on, and a dark base under it
      for (const sa of [-1, 1]) {
        const rail = new THREE.Mesh(GEO.box, ghostMat || MAT.dark);
        rail.quaternion.copy(q);
        rail.position.copy(toW(B, sa * (HW - 0.7), -0.42, -S / 2 + S));
        rail.scale.set(0.35, 0.3, 2 * S);
        group.add(still(rail));
      }
      // which bar is right under a marble's middle; a bar rings when a marble moves onto it
      // (rolling back onto the one before only rings after a moment, so a marble sitting on a seam doesn't chatter)
      const seen = new Map(), bars = [], o0 = toW(B, 0, 0, -S / 2), fwd = vecW(B, 0, 0, 1), d = new THREE.Vector3();
      const ring = (m) => {
        const k = Math.floor(d.subVectors(m.pos, o0).dot(fwd) / TL);
        if (k < 0 || k >= NB) return;
        const t = performance.now(), was = seen.get(m);
        if (was && (k === was.k || (k < was.k && t - was.t < 350))) { if (k === was.k) was.t = t; return; }
        seen.set(m, { k, t });
        bars[k].glow = 1; bars[k].bob = 1;
        // your marble plays the race's song, a note a bar; the other racers just make the bars glow
        if (m === player) xyloNote(mode === 'race' ? xyloNext() : k);
      };
      for (let j = 0; j < NB; j++) {
        const b = -S / 2 + TL * (j + 0.5);
        const mat = ghostMat || new THREE.MeshStandardMaterial({ color: COLORS[j], roughness: 0.35, metalness: 0.05,
          emissive: COLORS[j], emissiveIntensity: 0 });
        const mesh = new THREE.Mesh(GEO.box, mat);
        mesh.castShadow = mesh.receiveShadow = !ghostMat;
        mesh.quaternion.copy(q);
        mesh.scale.set(2 * HW - 0.06, 0.3, TL - 0.16);
        group.add(mesh);
        toW(B, 0, -0.15, b, mesh.position);
        // little pegs that hold each bar on the frame
        for (const sa of [-1, 1]) {
          const peg = new THREE.Mesh(GEO.cyl, ghostMat || MAT.white);
          peg.scale.set(0.09, 0.12, 0.09);
          peg.position.copy(toW(B, sa * (HW - 0.7), 0.04, b));
          group.add(still(peg));
        }
        piece.obstacles.push({
          kind: 'box', floor: true, c: toW(B, 0, -0.15, b), ax: [vecW(B, 1, 0, 0), UP.clone(), vecW(B, 0, 0, 1)],
          h: [HW - 0.03, 0.15, TL / 2 - 0.04], glow: 0, bob: 0,
          vel(p, out) { return out.set(0, 0, 0); },
          onTouch(m) { ring(m); },
          update(time, dt) {
            dt = dt || 0;
            this.glow = Math.max(0, this.glow - dt * 2.2);
            this.bob = Math.max(0, this.bob - dt * 6);
            if (!ghostMat) mat.emissiveIntensity = this.glow * 0.85;
            toW(B, 0, -0.15 - this.bob * 0.06, b, mesh.position);
          },
        });
        bars.push(piece.obstacles[piece.obstacles.length - 1]);
      }
    },

    // a floor of tiles that wobble, then drop, a moment after something rolls on them
    tiles(piece, group, ghostMat) {
      const B = piece.B;
      const NA = 3, NB = 5, TW = 2 * HW / NA, TL = 2 * S / NB;
      for (let i = 0; i < NA; i++) for (let j = 0; j < NB; j++) {
        const a = -HW + TW * (i + 0.5), b = -S / 2 + TL * (j + 0.5);
        const mesh = new THREE.Mesh(GEO.box, ghostMat || ((i + j) % 2 ? MAT.tileA : MAT.tileB));
        mesh.castShadow = mesh.receiveShadow = !ghostMat;
        group.add(mesh);
        mesh.quaternion.copy(quatOf(B));
        mesh.scale.set(TW - 0.08, 0.3, TL - 0.08);
        piece.obstacles.push({
          kind: 'box', floor: true, tile: true, c: new THREE.Vector3(), ax: [vecW(B, 1, 0, 0), UP.clone(), vecW(B, 0, 0, 1)],
          h: [TW / 2 - 0.04, 0.15, TL / 2 - 0.04], st: 'idle', t: 0, y: 0, vy: 0, touched: false,
          vel(p, out) { return out.set(0, this.vy, 0); },
          update(time, dt) {
            dt = dt || 0;
            if (this.st === 'idle' && this.touched) { this.st = 'shake'; this.t = 0.6; }
            this.touched = false;
            this.t -= dt;
            if (this.st === 'shake' && this.t <= 0) { this.st = 'fall'; this.vy = 0; }
            if (this.st === 'fall') {
              this.vy -= 18 * dt; this.y += this.vy * dt;
              if (this.y < -6) { this.st = 'gone'; this.t = 1.6; this.vy = 0; }
            }
            if (this.st === 'gone' && this.t <= 0) this.st = 'rise';
            if (this.st === 'rise') {
              this.y = Math.min(0, this.y + dt * 10); this.vy = 10;
              if (this.y >= 0) { this.st = 'idle'; this.vy = 0; }
            }
            this.off = this.st === 'gone' || (this.st === 'fall' && this.y < -0.6) || (this.st === 'rise' && this.y < -0.4);
            const wob = this.st === 'shake' ? Math.sin(time * 60) * 0.06 : 0;
            toW(B, a + wob, -0.15 + this.y, b, this.c);
            mesh.position.copy(this.c);
            mesh.visible = this.st !== 'gone';
          },
        });
      }
    },

    portal(piece, group, ghostMat) {
      const B = piece.B;
      const q = quatOf(B);
      const arch = new THREE.Mesh(GEO.arch, ghostMat || PORTAL_LOOK.idle.ring);
      arch.scale.set(HW + 0.3, HW + 0.3, 3);
      arch.position.copy(toW(B, 0, 0, 0));
      arch.quaternion.copy(q);
      arch.castShadow = !ghostMat;
      const door = new THREE.Mesh(GEO.halfDisc, ghostMat || PORTAL_LOOK.idle.door);
      door.scale.setScalar(HW + 0.25);
      door.position.copy(arch.position);
      door.quaternion.copy(q);
      group.add(arch, door);
      piece.portalArch = arch;
      piece.portalDoor = door;
    },
    hammer(piece, group, ghostMat) {
      const B = piece.B;
      const PIV = 5.2, ARM = 4.7, AMP = 0.72, SPD = 1.5, phase = piece.idx * 1.3;
      for (const sa of [-1, 1]) for (const sb of [-1, 1]) {
        const post = new THREE.Mesh(GEO.cyl, ghostMat || MAT.dark);
        post.scale.set(0.12, PIV + 0.3, 0.12);
        post.position.copy(toW(B, sa * (HW + 0.3), (PIV + 0.3) / 2, sb * 1.4));
        group.add(still(post));
      }
      const axle = new THREE.Mesh(GEO.box, ghostMat || MAT.dark);
      placeBox(axle, toW(B, 0, PIV, 0), vecW(B, 1, 0, 0), UP, null, 0.18, 0.18, 2.9);
      group.add(still(axle));
      for (const sb of [-1, 1]) {
        const beam = new THREE.Mesh(GEO.box, ghostMat || MAT.dark);
        placeBox(beam, toW(B, 0, PIV + 0.3, sb * 1.4), vecW(B, 1, 0, 0), UP, null, HW * 2 + 0.8, 0.16, 0.16);
        group.add(still(beam));
      }
      const arm = new THREE.Mesh(GEO.box, ghostMat || MAT.white);
      const head = new THREE.Mesh(GEO.cyl, ghostMat || MAT.yellow);
      arm.castShadow = head.castShadow = !ghostMat;
      group.add(arm, head);
      const pivot = toW(B, 0, PIV, 0);
      const headV = new THREE.Vector3();
      const along = vecW(B, 0, 0, 1);
      piece.obstacles.push({
        kind: 'capsule', a: new THREE.Vector3(), b: new THREE.Vector3(), r: 0.6,
        vel: (p, o) => o.copy(headV),
        update(time) {
          const th = Math.sin(time * SPD + phase) * AMP;
          const thd = Math.cos(time * SPD + phase) * AMP * SPD;
          const hc = toW(B, ARM * Math.sin(th), PIV - ARM * Math.cos(th), 0);
          vecW(B, ARM * thd * Math.cos(th), ARM * thd * Math.sin(th), 0, headV);
          this.a.copy(hc).addScaledVector(along, -0.8);
          this.b.copy(hc).addScaledVector(along, 0.8);
          const down = hc.clone().sub(pivot).normalize();
          const side = new THREE.Vector3().crossVectors(down, along).normalize();
          placeBox(arm, pivot.clone().lerp(hc, 0.5), side, down, along, 0.14, ARM, 0.14);
          // the hammer head is a cylinder lying along the track
          head.position.copy(hc);
          head.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, along, down.clone().negate()));
          head.scale.set(0.6, 1.6, 0.6);
        },
      });
    },
  };


  const signMats = {};
  function signMat(txt, col) {
    if (!signMats[txt]) signMats[txt] = new THREE.MeshStandardMaterial({ roughness: 0.6, map: canvasTexture(128, 48, (g) => {
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, 128, 48);
      g.fillStyle = col; g.fillRect(4, 4, 120, 40);
      g.fillStyle = '#10142a'; g.font = 'bold 30px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(txt, 64, 26);
    }) });
    return signMats[txt];
  }

  const portalMat = (c, op) => ({
    ring: new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.6, roughness: 0.3 }),
    door: new THREE.MeshBasicMaterial({ map: TEX.portal, color: c, transparent: true, opacity: op, side: THREE.DoubleSide, depthWrite: false, forceSinglePass: true }),
  });
  const PORTAL_LOOK = { in: portalMat(0xa070ff, 0.85), out: portalMat(0xff9a30, 0.85), idle: portalMat(0x8a8aa0, 0.3) };
  // Portals pair up in order: 1st -> 2nd, 3rd -> 4th. A last one on its own stays grey.
  function pairPortals(list) {
    const ps = list.filter((pc) => pc.pl.type === 'portal');
    ps.forEach((pc, i) => {
      const role = i % 2 ? 'out' : ps[i + 1] ? 'in' : 'idle';
      pc.portalTo = role === 'in' ? ps[i + 1] : null;
      pc.portalArch.material = PORTAL_LOOK[role].ring;
      pc.portalDoor.material = PORTAL_LOOK[role].door;
    });
    return ps.filter((pc) => pc.portalTo);
  }

  // What a bumper looks like in each world (it always bumps the same).
  function bumperLook(ghostMat, i) {
    const g = new THREE.Group();
    const add = (geo, mat, x, y, z, sx, sy, sz) => {
      const m = new THREE.Mesh(geo, ghostMat || mat);
      m.position.set(x, y, z);
      m.scale.set(sx, sy, sz);
      m.castShadow = !ghostMat;
      g.add(m);
      return m;
    };
    const id = ghostMat ? 'park' : world.id;
    if (id === 'west') {
      // a little cactus
      add(GEO.cyl, MAT.cactus, 0, 0.6, 0, 0.42, 1.2, 0.42);
      add(GEO.sphere, MAT.cactus, 0, 1.2, 0, 0.42, 0.42, 0.42);
      add(GEO.cyl, MAT.cactus, -0.55, 0.85, 0, 0.14, 0.5, 0.14);
      add(GEO.cyl, MAT.cactus, -0.38, 0.62, 0, 0.3, 0.14, 0.14);
      add(GEO.cyl, MAT.cactus, 0.55, 0.65, 0, 0.14, 0.45, 0.14);
      add(GEO.cyl, MAT.cactus, 0.38, 0.45, 0, 0.3, 0.14, 0.14);
    } else if (id === 'toys') {
      // a rubber duck looking back up the track
      add(GEO.sphere, MAT.duck, 0, 0.42, 0, 0.5, 0.4, 0.58);
      add(GEO.sphere, MAT.duck, 0, 0.95, -0.22, 0.3, 0.3, 0.3);
      add(GEO.box, MAT.beak, 0, 0.9, -0.55, 0.24, 0.08, 0.22);
      for (const s of [-1, 1]) add(GEO.sphere, MAT.black, s * 0.14, 1.04, -0.47, 0.05, 0.05, 0.05);
    } else if (id === 'space') {
      // a tiny ringed planet
      add(GEO.sphere, PLANET_MATS[i % PLANET_MATS.length], 0, 0.55, 0, 0.5, 0.5, 0.5);
      add(GEO.torus, MAT.yellow, 0, 0.55, 0, 0.78, 0.78, 1.5).rotation.set(Math.PI / 2 - 0.4, 0, 0);
    } else {
      add(GEO.cyl, MAT.red, 0, 0.35, 0, 0.45, 0.7, 0.45);
      add(GEO.cyl, MAT.white, 0, 0.74, 0, 0.3, 0.08, 0.3);
    }
    return g;
  }

  // ---------- Building the 3D track ----------
  let lay = layout(save.track);
  save.track = lay.pieces.slice(1).map((p) => p.type);
  let trackGroup = null;
  let pieces = [];          // built pieces (the whole run, including START, and FINISH while racing)
  let path = [];            // AI path points along the whole run
  let portals = [];         // portal pieces that send you on to another one
  let cannons = [];         // cannon pieces
  let sealRows = [];        // circus seal pieces
  let ghostGroup = null;
  let ghostOk = true;
  let shownLay = lay;       // the layout on screen (builder, a story level, or the race)

  function disposeGroup(g) {
    if (!g) return;
    scene.remove(g);
    g.traverse((o) => {
      if (o.geometry && !sharedGeo.has(o.geometry)) o.geometry.dispose();
    });
  }

  // which world is showing: a story level's own, otherwise the one picked in the builder
  let debugWorld = null, debugCam = null;   // #debug only: look at the run in another world
  function worldNow() {
    if (debugWorld) return debugWorld;
    if (attract) return LEVELS[attractLevel - 1].world;
    if (mode === 'levels') return LEVELS[levelSel - 1].world;   // (9 to a row)
    if (mode === 'race' && raceKind === 'story') return LEVELS[storyLevel - 1].world;
    return save.world;
  }

  function rebuildTrack(withFinish, useLay) {
    setWorld(worldNow());
    disposeGroup(trackGroup);
    trackGroup = new THREE.Group();
    shownLay = useLay || lay;
    const pls = shownLay.pieces.slice();
    if (withFinish) pls.push(Object.assign({ type: 'finish' }, shownLay.next));
    const starts = [];
    pieces = pls.map((pl, i) => { starts.push(trackGroup.children.length); return buildPiece(pl, i, trackGroup); });
    joinTrack(trackGroup, starts);
    portals = pairPortals(pieces);
    cannons = pieces.filter((pc) => pc.cannon);
    sealRows = pieces.filter((pc) => pc.seals);
    hideDecorOnTrack(pls.concat([Object.assign({ type: 'finish' }, shownLay.next)]));
    scene.add(trackGroup);
    path = [];
    pieces.forEach((pc) => pc.frames.slice(0, -1).forEach((f) => path.push(Object.assign({ piece: pc }, f))));
    const endPc = pieces[pieces.length - 1];
    path.push(Object.assign({ piece: endPc }, endPc.frames[endPc.frames.length - 1]));
    rebuildGhost();
  }

  function rebuildGhost() {
    disposeGroup(ghostGroup);
    ghostGroup = null;
    if (mode !== 'build') return;
    const type = PALETTE[sel];
    ghostOk = canAdd(lay, type);
    const pl = Object.assign({ type }, lay.next);
    ghostGroup = new THREE.Group();
    const gp = buildPiece(pl, 99, ghostGroup, ghostOk ? MAT.ghostOk : MAT.ghostBad);
    gp.obstacles.forEach((o) => o.update(0, 0));
    scene.add(ghostGroup);
  }

  // ---------- Marbles ----------
  // swirl stripes across a 2:1 picture (it wraps round the sphere)
  // The slant climbs exactly `periods` stripes across the picture, so the two ends meet with no seam
  // (two when the colours take turns, so the right colour lines up too).
  function swirls(g, w, lineW, colorAt, periods = 1) {
    g.lineWidth = lineW;
    for (let i = -1 - 2 * periods; i < 5; i++) {
      g.strokeStyle = colorAt(((i % 2) + 2) % 2 ? 1 : 0, i);
      g.beginPath();
      for (let x = 0; x <= w; x += 4) {
        const y = i * 18 + 10 + Math.sin(x / w * Math.PI * 4) * 8 + x / w * 18 * periods;
        if (x === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.stroke();
    }
  }
  const marbleTexCache = {};
  function marbleTex(spec) {
    if (marbleTexCache[spec.id || spec.name]) return marbleTexCache[spec.id || spec.name];
    const tex = !spec.kind ? marbleTexture(spec.color, spec.stripe) : canvasTexture(128, 64, (g, w, h) => {
      if (spec.kind === 'rainbow') {
        const hues = [0, 30, 55, 120, 190, 230, 275, 320];
        for (let i = 0; i < 8; i++) { g.fillStyle = 'hsl(' + hues[i] + ',95%,58%)'; g.fillRect(0, i * 8, w, 8); }
        swirls(g, w, 5, () => 'rgba(255,255,255,0.55)');
      } else if (spec.kind === 'galaxy') {
        g.fillStyle = '#0b0a2a'; g.fillRect(0, 0, w, h);
        for (const [x, y, r, c] of [[30, 24, 26, 'rgba(150,60,255,0.55)'], [90, 40, 30, 'rgba(40,120,255,0.5)'], [64, 12, 18, 'rgba(255,80,200,0.4)']]) {
          const gr = g.createRadialGradient(x, y, 0, x, y, r);
          gr.addColorStop(0, c); gr.addColorStop(1, 'rgba(0,0,0,0)');
          g.fillStyle = gr; g.fillRect(0, 0, w, h);
        }
        g.fillStyle = '#ffffff';
        for (let i = 0; i < 70; i++) { const sz = i % 9 ? 1 : 2; g.fillRect((i * 37) % w, (i * 23 + (i >> 2) * 7) % h, sz, sz); }
      } else if (spec.kind === 'lava') {
        g.fillStyle = '#2a0600'; g.fillRect(0, 0, w, h);
        g.shadowColor = '#ff8a00'; g.shadowBlur = 6;
        swirls(g, w, 4, (odd) => odd ? '#ff5a1f' : '#ffc02e', 2);
      } else if (spec.kind === 'gold') {
        const gr = g.createLinearGradient(0, 0, 0, h);
        gr.addColorStop(0, '#8a6100'); gr.addColorStop(0.5, '#ffe27a'); gr.addColorStop(1, '#b8860b');
        g.fillStyle = gr; g.fillRect(0, 0, w, h);
        swirls(g, w, 3, () => 'rgba(255,250,220,0.6)');
      } else if (spec.kind === 'shiny') {
        // candy-apple red with bright glints -- the material makes it glossy
        const gr = g.createLinearGradient(0, 0, 0, h);
        gr.addColorStop(0, '#7a0008'); gr.addColorStop(0.45, '#ff2a3a'); gr.addColorStop(1, '#a3000f');
        g.fillStyle = gr; g.fillRect(0, 0, w, h);
      }
    });
    return (marbleTexCache[spec.id || spec.name] = tex);
  }

  function marbleTexture(color, stripe) {
    return canvasTexture(128, 64, (g, w, h) => {
      g.fillStyle = color; g.fillRect(0, 0, w, h);
      swirls(g, w, 7, () => stripe);
      // no painted-on shine: it rolled round with the marble like a white spot. The light makes the real one.
    });
  }

  // a soft dark spot right where each marble touches the floor, so it sits on the track
  // instead of floating over the sun's blurry, sideways shadow
  const CONTACT_TEX = canvasTexture(64, 64, (g) => {
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(0.45, 'rgba(0,0,0,0.3)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  });
  const CONTACT_GEO = new THREE.PlaneGeometry(R * 2.6, R * 2.6).rotateX(-Math.PI / 2);
  const marbles = RACERS.map((rc, i) => {
    const mesh = new THREE.Mesh(GEO.marble, new THREE.MeshStandardMaterial({
      map: marbleTex(rc), roughness: 0.12, metalness: 0.1,
      shadowSide: THREE.FrontSide }));   // cast from the sunny side: from the underside, light leaked in a ring round the bottom
    mesh.castShadow = true;
    mesh.visible = false;
    scene.add(mesh);
    const contact = new THREE.Mesh(CONTACT_GEO, new THREE.MeshBasicMaterial({ map: CONTACT_TEX, transparent: true,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    contact.visible = false;
    contact.renderOrder = 1;
    scene.add(contact);
    mesh.userData.contact = contact;
    return {
      i, rc, mesh, ai: i > 0,
      pos: new THREE.Vector3(), vel: new THREE.Vector3(),
      grounded: false, groundN: new THREE.Vector3(0, 1, 0), airTime: 0,
      pieceIdx: 0, t: 0, checkpoint: 0, pathIdx: 0,
      finished: false, finishTime: 0, ghost: 0, stuck: 0, lane: 0, laneTimer: 0,
      input: new THREE.Vector3(), jump: false,
    };
  });
  const player = marbles[0];

  const marbleSpec = (id) => MARBLES.find((mb) => mb.id === id) || MARBLES[0];
  const unlocked = (mb) => !mb.unlock || save.story.done >= mb.unlock;
  function playerName() {
    return (window.MickleScores && MickleScores.player()) || save.name || 'YOU';
  }
  // dress the player's marble in the chosen skin
  function applyMarble() {
    const spec = marbleSpec(save.marble);
    const mat = player.mesh.material;
    mat.map = marbleTex(spec);
    mat.metalness = spec.kind === 'gold' ? 0.85 : spec.kind === 'shiny' ? 0.6 : 0.1;
    mat.roughness = spec.kind === 'gold' ? 0.25 : spec.kind === 'shiny' ? 0.08 : 0.12;
    mat.emissiveMap = spec.kind === 'lava' || spec.kind === 'galaxy' ? mat.map : null;
    mat.emissive.set(spec.kind === 'lava' ? 0x995522 : spec.kind === 'galaxy' ? 0x333355 : 0x000000);
    mat.needsUpdate = true;
    // (speed / accel only matter in the demo race behind the menus, where the computer rolls you)
    player.rc = Object.assign({}, RACERS[0], { name: playerName(), color: spec.dot, speed: 9.3, accel: 0.97 });
    if (uiReady) uiPlayer();
  }
  applyMarble();
  const SPAWNS = [[-0.75, -2], [0.75, -2], [-2.2, -2], [2.2, -2]];

  // ---------- Collision ----------
  const tmpQ = new THREE.Vector3(), tmpN = new THREE.Vector3(), tmpV = new THREE.Vector3(), tmpD = new THREE.Vector3();

  // Push the marble out along n by pen and bounce it off a surface moving at sv.
  function resolve(m, n, pen, sv, bounce, kick) {
    m.pos.addScaledVector(n, pen);
    tmpV.copy(m.vel).sub(sv);
    const vn = tmpV.dot(n);
    if (vn < 0) tmpV.addScaledVector(n, -vn * (1 + bounce));
    if (kick) {
      const vn2 = tmpV.dot(n);
      if (vn2 < kick) tmpV.addScaledVector(n, kick - vn2);
    }
    m.vel.copy(tmpV).add(sv);
    if (n.y > 0.55) {
      m.grounded = true;
      m.groundN.copy(n);
    }
  }

  function collideStatic(m, piece) {
    const at = m.pos;
    for (const tri of piece.tris) {
      if (at.x < tri.x0 || at.x > tri.x1 || at.y < tri.y0 || at.y > tri.y1 || at.z < tri.z0 || at.z > tri.z1) continue;
      tri.closestPointToPoint(m.pos, tmpQ);
      tmpN.subVectors(m.pos, tmpQ);
      const d2 = tmpN.lengthSq();
      if (d2 >= R * R || d2 < 1e-10) continue;
      const d = Math.sqrt(d2);
      tmpN.multiplyScalar(1 / d);
      resolve(m, tmpN, R - d, ZERO, 0.15, 0);
      if (tmpN.y > 0.55) { m.lastPiece = piece.idx; m.groundPiece = piece; }
    }
  }
  const ZERO = new THREE.Vector3();

  function collideObstacle(m, o) {
    if (o.off) return;
    let hit = false;
    if (o.kind === 'box') {
      tmpD.subVectors(m.pos, o.c);
      const l = [tmpD.dot(o.ax[0]), tmpD.dot(o.ax[1]), tmpD.dot(o.ax[2])];
      const inside = Math.abs(l[0]) <= o.h[0] && Math.abs(l[1]) <= o.h[1] && Math.abs(l[2]) <= o.h[2];
      if (inside) {
        let best = 0, bestPen = Infinity;
        for (let k = 0; k < 3; k++) { const p = o.h[k] - Math.abs(l[k]); if (p < bestPen) { bestPen = p; best = k; } }
        tmpN.copy(o.ax[best]).multiplyScalar(Math.sign(l[best]) || 1);
        o.vel(m.pos, tmpV);
        resolve(m, tmpN, bestPen + R, tmpV.clone(), o.floor ? 0.1 : 0.5, 0);
        hit = true;
      } else {
        tmpQ.copy(o.c);
        for (let k = 0; k < 3; k++) tmpQ.addScaledVector(o.ax[k], Math.max(-o.h[k], Math.min(o.h[k], l[k])));
        tmpN.subVectors(m.pos, tmpQ);
        const d2 = tmpN.lengthSq();
        if (d2 < R * R && d2 > 1e-10) {
          const d = Math.sqrt(d2);
          tmpN.multiplyScalar(1 / d);
          o.vel(tmpQ, tmpV);
          resolve(m, tmpN, R - d, tmpV.clone(), o.floor ? 0.1 : 0.5, 0);
          hit = true;
        }
      }
      if (hit && o.floor) {
        if (tmpN.y > 0.55) { if (o.tile) o.touched = true; if (o.onTouch) o.onTouch(m); return; }
      }
    } else if (o.kind === 'capsule') {
      const seg = tmpD.subVectors(o.b, o.a);
      const t = Math.max(0, Math.min(1, tmpQ.subVectors(m.pos, o.a).dot(seg) / seg.lengthSq()));
      tmpQ.copy(o.a).addScaledVector(seg, t);
      tmpN.subVectors(m.pos, tmpQ);
      const d2 = tmpN.lengthSq(), rr = R + o.r;
      if (d2 < rr * rr && d2 > 1e-10) {
        const d = Math.sqrt(d2);
        tmpN.multiplyScalar(1 / d);
        o.vel(tmpQ, tmpV);
        resolve(m, tmpN, rr - d, tmpV.clone(), 0.6, 0);
        hit = true;
      }
    } else if (o.kind === 'cyl') {
      if (m.pos.y > o.y0 && m.pos.y < o.y1) {
        tmpN.set(m.pos.x - o.c.x, 0, m.pos.z - o.c.z);
        const d2 = tmpN.lengthSq(), rr = R + o.r;
        if (d2 < rr * rr && d2 > 1e-10) {
          const d = Math.sqrt(d2);
          tmpN.multiplyScalar(1 / d);
          resolve(m, tmpN, rr - d, ZERO, o.bumper ? 0.9 : 0.4, o.bumper ? 5 : 0);
          if (o.bumper) {
            // a little sideways spin on every boing, so nobody bounces straight back forever
            const side = Math.random() < 0.5 ? -1 : 1;
            m.vel.x += -tmpN.z * side * 2.5;
            m.vel.z += tmpN.x * side * 2.5;
            o.flash = 1;
            if (!m.ai || near(m)) sfxBoing();
          }
          hit = !o.bumper;
        }
      }
    }
    // obstacles shove, but never launch a marble into the sky
    if (hit && !o.floor) {
      if (m.vel.y > 3) m.vel.y = 3;
      if (o.kind !== 'cyl' && !m.ai && m.bonkCool <= 0) { sfxBonk(); m.bonkCool = 0.4; }
    }
  }
  const near = (m) => !attract && m.pos.distanceToSquared(player.pos) < 100;

  // Boost pads: over one, your speed down the piece jumps up (a launch pad sets it exactly).
  function applyPads(m, pc) {
    const B = pc.B;
    const dx = m.pos.x - B.cx, dz = m.pos.z - B.cz, dy = m.pos.y - B.y0;
    const a = dx * B.rx + dz * B.rz, b = dx * B.fx + dz * B.fz;
    for (const pd of pc.pads) {
      if (a < pd.a0 || a > pd.a1 || b < pd.b0 || b > pd.b1) continue;
      const dyF = dy - (pd.rise || 0) * (b - pd.b0) / (pd.b1 - pd.b0);   // height above the floor
      if (dyF > R + 0.6 || dyF < -0.5) continue;
      const fwd = m.vel.x * B.fx + m.vel.z * B.fz;
      // launches scale with the world's gravity, so they land in the same place everywhere
      const k = Math.sqrt(gravScale);
      if (pd.bounce) {
        // a drum catches you even as you bounce off the skin from a big drop
        if (m.vel.y > (pd.drum !== undefined ? pd.bounce * k * 0.9 : 2) || dy > R + 0.3) continue;
        const side = (m.vel.x * B.rx + m.vel.z * B.rz) * 0.5;
        m.vel.x += B.fx * (pd.speed * k - fwd) - B.rx * side;
        m.vel.z += B.fz * (pd.speed * k - fwd) - B.rz * side;
        m.vel.y = pd.bounce * k;
        m.grounded = false;
        m.airTime = COYOTE;
        pc.boing = 1;
        if (pd.drum !== undefined) m.drumFly = new THREE.Vector3(B.fx, 0, B.fz);
        if (pd.drum !== undefined) { if (pc.drumHit) pc.drumHit[pd.drum] = 1; if (!m.ai || near(m)) drumHit(pd.drum, m.ai ? 0.14 : 0.32); }
        else if (!m.ai || near(m)) sfxBoing();
        continue;
      }
      const want = pd.exact ? pd.speed * k : Math.max(pd.speed, fwd);
      // also calm any sideways drift, so the boost points you down the lane
      const side = (m.vel.x * B.rx + m.vel.z * B.rz) * 0.1;
      m.vel.x += B.fx * (want - fwd) - B.rx * side;
      m.vel.z += B.fz * (want - fwd) - B.rz * side;
      if (m.boostCool <= 0 && !pd.belt) {
        if (!m.ai || near(m)) sfxBoost();
        m.boostCool = 0.6;
      }
    }
  }

  function collideMarbles() {
    for (let i = 0; i < marbles.length; i++) for (let j = i + 1; j < marbles.length; j++) {
      const a = marbles[i], b = marbles[j];
      if (a.ghost > 0 || b.ghost > 0 || a.loaded || b.loaded || a.toss || b.toss) continue;
      tmpD.subVectors(b.pos, a.pos);
      const d2 = tmpD.lengthSq();
      if (d2 >= 4 * R * R || d2 < 1e-10) continue;
      const d = Math.sqrt(d2);
      tmpD.multiplyScalar(1 / d);
      const over = 2 * R - d;
      a.pos.addScaledVector(tmpD, -over / 2);
      b.pos.addScaledVector(tmpD, over / 2);
      const rel = tmpV.subVectors(a.vel, b.vel).dot(tmpD);
      if (rel > 0) {
        const imp = rel * 0.9;
        a.vel.addScaledVector(tmpD, -imp);
        b.vel.addScaledVector(tmpD, imp);
      }
    }
  }

  // ---------- Progress along the run ----------
  function updateProgress(m) {
    let best = Infinity, bestIdx = m.pieceIdx, bestT = m.t;
    for (let k = Math.max(0, m.pieceIdx - 1); k <= Math.min(pieces.length - 1, m.pieceIdx + 1); k++) {
      const fr = pieces[k].frames;
      for (let i = 0; i < fr.length; i++) {
        const d = fr[i].p.distanceToSquared(m.pos);
        if (d < best) { best = d; bestIdx = k; bestT = i / (fr.length - 1); }
      }
    }
    // don't let a marble that fell onto another part of the run jump far ahead
    if (best < 25) { m.pieceIdx = bestIdx; m.t = bestT; }
  }
  const progressOf = (m) => m.finished ? 1000 - m.finishTime : m.pieceIdx + m.t;

  function frameAt(m) {
    const fr = pieces[m.pieceIdx].frames;
    return fr[Math.min(fr.length - 2, Math.floor(m.t * (fr.length - 1)))];
  }

  // ---------- Story levels ----------
  // A small seeded random-number maker, so level 3 is always the same level 3.
  function mulberry32(a) {
    return () => {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const storyCache = {};
  function storyTrack(n) {
    if (storyCache[n]) return storyCache[n];
    const L = LEVELS[n - 1], rng = mulberry32(4242 + n * 977);
    const weights = { straight: 2, left: 2, right: 2, down: 3, up: 0.6, boost: 1, loop: 1, jump: 1,
      spiral: 0.8, tube: 0.8, trampoline: 0.7, portal: 0.5, ice: 0.8,
      corkscrew: 0.7, halfpipe: 0.8, conveyor: 0.5, flippers: 0.9, fan: 0.9, seesaw: 0.8, tiles: 0.8, plank: 0.7,
      fork: 0.7, cannon: 0.6, seals: 0.7, xylophone: 0.6, drums: 0.6, elevator: 0.5, whirlpool: 0.6,
      spinner: 1, gates: 1, bumpers: 1, hammer: 1 };
    const w = (t) => weights[t] * (t === L.feature ? 3 : 1) * (L.wild && OBSTACLE_TYPES.includes(t) ? 3 : 1);
    const portalsIn = (types) => types.filter((t) => t === 'portal').length;
    let best = [];
    for (let tries = 0; tries < 80; tries++) {
      const types = [];
      let l = layout(types);
      while (types.length < L.len) {
        const prev = types[types.length - 1];
        const ok = L.pieces.filter((t) => canAdd(l, t)
          // a gentle start, never two obstacles back to back, no double loops or jumps
          && !(OBSTACLE_TYPES.includes(t) && (!prev || OBSTACLE_TYPES.includes(prev)))
          && !(t === prev && (PIECES[t].len || PIECES[t].turn || t === 'portal')));
        if (!ok.length) break;
        let r = rng() * ok.reduce((sum, t) => sum + w(t), 0);
        types.push(ok.find((t) => (r -= w(t)) < 0) || ok[0]);
        l = layout(types);
      }
      // a portal level needs at least one pair, and nobody wants a portal with no partner
      if (portalsIn(types) % 2) types[types.lastIndexOf('portal')] = 'straight';
      // only what you really roll over counts: a pair of portals hops past everything between
      // them (a few pieces is fun, half the level isn't)
      let hop = false;
      const rolled = types.filter((t) => { if (t === 'portal') hop = !hop; return !hop || t === 'portal'; });
      const featured = types.length - rolled.length <= 4 &&
        (!L.feature || (L.feature === 'portal' ? portalsIn(types) >= 2 : rolled.includes(L.feature)));
      // every level after the first has something to dodge
      const tricky = n === 1 || rolled.some((t) => OBSTACLE_TYPES.includes(t));
      if (types.length === L.len && featured && tricky) { best = types; break; }
      if (types.length > best.length) best = types;
    }
    return (storyCache[n] = best);
  }
  const storyUnlocked = (n) => n <= Math.min(LEVELS.length, save.story.done + 1);

  // ---------- Race ----------
  let mode = 'menu';        // 'menu' | 'marbles' | 'levels' | 'build' | 'race'
  // the menus float over a demo race: all four marbles rolled by the computer down a story track
  var attract = false, attractLevel = 1, attractEnd = 0, attractCam = null, attractCamT = 0;
  var uiReady = false;      // the menus' HTML is wired up (applyMarble runs before that)
  let raceKind = 'custom';  // 'custom' (your own track) | 'story'
  let storyLevel = 1;
  let aiScale = 1;          // story levels slow the computer marbles down
  const storyEase = {};     // came last on a level? the computer marbles ease off a bit more
  let raceTime = 0;         // negative during the countdown
  let lastCount = 4;
  let obstacleTime = 0;
  let starsGot = 0;
  let results = null;       // set once the player crosses the line
  let resultsAt = 0;
  // finished before the others: a TV-style camera watches them come in, then the podium
  // (once everyone is home, or after WATCH_MAX seconds, or SKIP)
  const WATCH_MAX = 14;
  let watchUntil = 0, watchM = null, watchT = 0, drone = null;
  let finishOrder = [];

  function spawnAt(m, piece, a, b) {
    toW(piece.B, a, piece.shape.path(0).y + R + 0.02, b, m.pos);
    m.vel.set(0, 0, 0);
    m.pieceIdx = piece.idx; m.t = 0; m.checkpoint = piece.idx; m.lastPiece = piece.idx;
    m.pathIdx = Math.max(0, path.findIndex((pt) => pt.piece === piece));
  }

  const bestKey = () => raceKind === 'story' ? 'story' + storyLevel : save.track.join('.');

  function startRace() {
    setMode('race');
    rebuildTrack(true, raceKind === 'story' ? layout(storyTrack(storyLevel)) : lay);
    aiScale = raceKind === 'story' ? LEVELS[storyLevel - 1].ai * (1 - 0.06 * (storyEase[storyLevel] || 0)) : 1;
    applyMarble();
    raceTime = -3; lastCount = 4; obstacleTime = 0;
    xyloReset();
    starsGot = 0; results = null; finishOrder = [];
    lineUp();
    startIntro();
    setHint();
  }

  // Before the countdown: a helicopter flies over the whole run, then swoops down to sit right
  // behind your marble on the start line, like the start of a big race. START skips it.
  // While the helicopter flies over, the marbles warm up on the start line like sprinters
  // before a big race: each one has its own little move, and they settle down before 3, 2, 1.
  const DANCE_Q = new THREE.Quaternion(), DANCE_E = new THREE.Euler();
  const DANCES = [
    // the hip wiggle: sway side to side, rocking with it, then a quick double hop
    (t) => { const k = t % 4; const hop = k > 3 ? Math.abs(Math.sin((k - 3) * Math.PI * 2)) * 0.5 : 0;
      return { x: Math.sin(t * Math.PI * 2) * 0.35, y: hop, roll: Math.sin(t * Math.PI * 2) * 0.45, sq: hop > 0.05 ? -0.12 : 0 }; },
    // the bouncer: springy hops, squashing flat on every landing
    (t) => { const ph = (t * 1.6) % 1, up = Math.sin(ph * Math.PI);
      return { y: up * 0.7, sq: ph < 0.12 || ph > 0.9 ? 0.22 : -0.1 * up }; },
    // the twirl: a slow spin on the spot, then a big pop up
    (t) => { const k = t % 3; const pop = k > 2.3 ? Math.sin((k - 2.3) / 0.7 * Math.PI) : 0;
      return { y: pop * 0.9, yaw: t * 4 + pop * 6, sq: k > 2.15 && k < 2.3 ? 0.25 : -pop * 0.12 }; },
    // shake it out: a fast jiggle, rocking forward and back like shaking out the legs
    (t) => { const burst = Math.sin(t * 1.3) > 0;
      return { x: burst ? Math.sin(t * 40) * 0.08 : 0, z: Math.sin(t * 3) * 0.25, pitch: Math.sin(t * 3) * 0.5,
        y: burst ? Math.abs(Math.sin(t * 20)) * 0.12 : 0 }; },
  ];
  function danceMarbles() {
    const B = pieces[0].B;
    // ease in after a moment and calm down for the last second, so they're still at the countdown
    const amt = Math.max(0, Math.min(1, (intro.t - 0.3) * 1.5, (INTRO_LEN - 1 - intro.t)));
    for (const m of marbles) {
      const d = DANCES[m.i % DANCES.length](intro.t + m.i * 0.37);
      const x = (d.x || 0) * amt, y = (d.y || 0) * amt, z = (d.z || 0) * amt, sq = (d.sq || 0) * amt;
      m.mesh.position.copy(m.pos).add(vecW(B, x, y, z, tmpD));
      m.mesh.position.y -= sq * R;                                  // a squash sits it lower, a stretch higher
      // roll is round the track's forward line, pitch round its sideways line
      DANCE_E.set(0, Math.atan2(B.fx, B.fz) + (d.yaw || 0) * amt, 0, 'YXZ');
      DANCE_Q.setFromEuler(DANCE_E);
      m.mesh.quaternion.copy(DANCE_Q).multiply(tmpQ4.setFromEuler(DANCE_E2.set((d.pitch || 0) * amt, 0, -(d.roll || 0) * amt)));
      m.mesh.scale.set(1 + sq * 0.6, 1 - sq, 1 + sq * 0.6);
      const ct = m.mesh.userData.contact;
      ct.material.opacity = Math.max(0.25, 1 - y * 0.9);
      ct.scale.setScalar(Math.max(0.6, 1 - y * 0.4));
      ct.position.set(m.mesh.position.x, m.pos.y - R * 0.97, m.mesh.position.z);
    }
  }
  const tmpQ4 = new THREE.Quaternion(), DANCE_E2 = new THREE.Euler();
  function stopDancing() {
    for (const m of marbles) { m.mesh.scale.setScalar(1); m.mesh.userData.contact.scale.setScalar(1); }
  }

  const INTRO_LEN = 11;   // seconds: a slow, calm fly-over (START skips it)
  let intro = null;
  function startIntro() {
    // the helicopter's route: from the finish back along the run to the start
    const pts = pieces.map((pc) => toW(pc.B, 0, 0, 0));
    // the helicopter keeps to one side of the whole run (it doesn't swing round with every bend):
    // off to the side of the line from start to finish, and a bit back toward the start
    const run = pts[pts.length - 1].clone().sub(pts[0]); run.y = 0;
    if (run.lengthSq() < 1) run.set(0, 0, 1); run.normalize();
    const side = new THREE.Vector3(run.z, 0, -run.x);
    intro = { t: 0, pts, off: side.multiplyScalar(13).addScaledVector(run, -7).setY(16), over: null };
  }
  function skipIntro() { if (intro) { intro = null; stopDancing(); snapCam = true; sfxPlace(); } }
  function lineUp() {
    marbles.forEach((m, i) => {
      spawnAt(m, pieces[0], SPAWNS[i][0], SPAWNS[i][1]);
      m.finished = false; m.ghost = 0; m.stuck = 0; m.mesh.visible = true;
      m.lane = (Math.random() - 0.5) * 2.6; m.laneTimer = 1 + Math.random() * 2;
      m.bonkCool = 0; m.boostCool = 0; m.airTime = 0; m.loaded = null; m.toss = null; m.camLift = 0;
      // put the marble's picture (and its floor shadow) on the start line right away, so the
      // fly-over shows everyone sitting there waiting instead of popping in at the countdown
      m.mesh.position.copy(m.pos); m.mesh.quaternion.identity(); m.mesh.scale.setScalar(1);
      const ct = m.mesh.userData.contact, n = vecW(pieces[0].B, 0, 1, 0);
      m.groundN = m.groundN || new THREE.Vector3(); m.groundN.copy(n); m.contactK = 1;
      ct.position.copy(m.pos).addScaledVector(n, -R * 0.97);
      ct.quaternion.setFromUnitVectors(UP, n);
      ct.material.opacity = 1; ct.visible = true;
    });
    camYaw = Math.atan2(pieces[0].frames[0].fwd.x, pieces[0].frames[0].fwd.z);
    snapCam = true;
  }

  // The demo race behind the menus: a story level (a different one each time), no sounds,
  // nobody's scores touched. `next` moves on to the following level.
  function startAttract(next) {
    attract = true;
    attractLevel = next ? attractLevel % LEVELS.length + 1 : 1 + Math.floor(Math.random() * LEVELS.length);
    rebuildTrack(true, layout(storyTrack(attractLevel)));
    aiScale = 1;
    player.ai = true;
    raceTime = -1; lastCount = 1; obstacleTime = 0;
    starsGot = 0; results = null; finishOrder = []; attractEnd = 0;
    lineUp();
    attractCam = marbles[0]; attractCamT = 4;
  }
  function stopAttract() {
    if (!attract) return;
    attract = false;
    player.ai = false;
    hideRace();
  }

  function hideRace() {
    results = null; intro = null; stopDancing();
    marbles.forEach((m) => { m.mesh.visible = false; m.mesh.userData.contact.visible = false; });
  }
  function backToBuild() {
    hideRace();
    setMode('build');
    rebuildTrack(false);
  }
  function toMenu() {
    hideRace();
    setMode('menu');
    startAttract();
  }
  function toLevels(pick) {
    hideRace();
    setMode('levels');
    if (pick) levelSel = pick;
    rebuildTrack(false, layout(storyTrack(levelSel)));
  }
  function leaveRace() {
    if (raceKind === 'story') toLevels(storyLevel); else backToBuild();
  }
  function startStory(n) {
    if (!storyUnlocked(n)) { sfxNope(); return; }
    unlockAudio();
    raceKind = 'story';
    storyLevel = n;
    startRace();
  }
  const MENU_MODES = ['menu', 'marbles', 'levels'];
  function setMode(m) {
    const was = mode;
    mode = m;
    if (was === 'marbles' && m !== 'marbles') { nameBox.blur(); commitName(); }
    if (m !== 'menu' && m !== 'marbles') stopAttract();
    document.body.classList.toggle('menus', MENU_MODES.includes(m));
    showScreen(m === 'menu' ? 'home' : MENU_MODES.includes(m) ? m : null);
    setHint();
    resize();
  }

  function respawn(m) {
    const piece = pieces[Math.min(m.checkpoint, pieces.length - 1)];
    burst(m.pos.clone().setY(Math.max(m.pos.y, GROUND_Y + 0.3)), 0xffffff, 10);
    spawnAt(m, piece, m.ai ? m.lane * 0.4 : 0, -S / 2 + 0.9);
    m.checkpoint = piece.idx;
    m.ghost = 1.2;
    m.stuck = 0;
    if (!m.ai) { sfxPoof(); snapCam = true; }
  }

  function steerAI(m, dt) {
    m.input.set(0, 0, 0);
    m.jump = false;
    if (m.finished) return;
    // find the nearest path point a little behind to well ahead of the last one
    let best = Infinity, bi = m.pathIdx;
    for (let k = Math.max(0, m.pathIdx - 4); k < Math.min(path.length, m.pathIdx + 24); k++) {
      const d = path[k].p.distanceToSquared(m.pos);
      if (d < best) { best = d; bi = k; }
    }
    m.pathIdx = bi;
    // round the loop and through the air, just ride your momentum
    const here = path[bi];
    if (here.coast && (here.piece.pl.type === 'spiral' || here.piece.pl.type === 'corkscrew')) {
      // winding down round the post: keep rolling forward along the lane, never stall or back up
      // (coasting with no help, slow marbles rolled back and forth and got lost in the corkscrew)
      const fw = here.fwd;
      const vh = tmpV.copy(m.vel).setY(0);
      const along = vh.x * fw.x + vh.z * fw.z;
      // only a nudge for a marble that's crawling or rolling back; a rolling one just coasts
      if (along < 3.5) m.input.set(fw.x, 0, fw.z).normalize().multiplyScalar(m.rc.accel * (along < 0 ? 0.9 : 0.5));
      if (raceTime > 0 && vh.length() < 0.6) m.stuck += dt; else m.stuck = Math.max(0, m.stuck - dt);
      if (m.stuck > 4) respawn(m);
      return;
    }
    if (here.ride || here.coast) return;
    // the spiral and corkscrew path has only a few points a turn, so four ahead is already the far side of
    // the turn a level down: aiming there drove them into the wall (then hopping over it). Aim at the next one.
    const winding = here.piece.pl.type === 'spiral' || here.piece.pl.type === 'corkscrew';
    const look = Math.min(path.length - 1, bi + (winding ? 1 : 4));
    const tgt = path[look];
    m.laneTimer -= dt;
    if (m.laneTimer < 0) { m.lane = (Math.random() - 0.5) * 2.6; m.laneTimer = 1.5 + Math.random() * 2.5; }
    let lane = m.lane;
    const pc = tgt.piece;
    if (pc.gapAt) {
      // aim for the gap in the next row of gates
      const along = tmpD.subVectors(m.pos, pc.frames[4].p).dot(pc.frames[4].fwd);
      lane = along < pc.gateRows[0] ? pc.gapAt[0] : along < pc.gateRows[1] ? pc.gapAt[1] : 0;
    }
    if (pc.pl.type === 'bumpers') lane = m.lane >= 0 ? 1.25 : -1.25;   // the clear line past the diamond
    else if (pc.pl.type === 'loop' || pc.pl.type === 'spiral') lane = 0;
    else if (pc.pl.type === 'portal') lane *= 0.5;
    else if (pc.pl.type === 'corkscrew' || pc.pl.type === 'plank' || pc.pl.type === 'flippers') lane = 0;
    else if (pc.pl.type === 'seesaw') lane *= 0.4;
    else if (pc.pl.type === 'fork') lane *= 0.4;
    else if (PIECES[pc.pl.type].turn) lane *= 0.4;
    const target = tmpQ.copy(tgt.p).addScaledVector(tgt.right, lane);
    const to = tmpN.subVectors(target, m.pos).setY(0);
    const dist = to.length() || 1;
    to.multiplyScalar(1 / dist);
    // slow down for bends
    const ahead = path[Math.min(path.length - 1, bi + 8)];
    const bend = tgt.fwd.dot(ahead.fwd);
    const vh = tmpV.copy(m.vel).setY(0);
    // never brake on a boost piece -- the loop and the jump need every bit of speed
    const top = m.rc.speed * aiScale;
    const speed = pc.pads.length ? Math.max(top, vh.length()) : top * (bend < 0.6 ? 0.7 : 1);
    const desired = to.multiplyScalar(speed);
    const dv = desired.sub(vh);
    const len = dv.length();
    if (len > 0) dv.multiplyScalar(Math.min(1, len / 2) / len);
    m.input.copy(dv).multiplyScalar(m.rc.accel * (0.5 + 0.5 * aiScale));
    // stuck behind something? hop, and after a while start the piece again
    if (raceTime > 0 && vh.length() < 0.6) m.stuck += dt; else m.stuck = Math.max(0, m.stuck - dt);
    if (m.stuck > 1.2 && m.grounded && !winding && Math.random() < 0.05) m.jump = true;
    if (m.stuck > 5) respawn(m);
  }

  function playerInput() {
    let ix = Pad360.axis(0) || Pad360.dx(), iy = Pad360.axis(1) || Pad360.dy();
    if (keys.ArrowLeft || keys.KeyA) ix -= 1;
    if (keys.ArrowRight || keys.KeyD) ix += 1;
    if (keys.ArrowUp || keys.KeyW) iy -= 1;
    if (keys.ArrowDown || keys.KeyS) iy += 1;
    if (touch.enabled()) { ix += touch.ax(); iy += touch.ay(); }
    if (drag.id !== null) { ix += drag.x; iy += drag.y; }
    const len = Math.hypot(ix, iy);
    if (len > 1) { ix /= len; iy /= len; }
    // up on the stick always means "along the track" (the way the camera looks)
    const fx = Math.sin(camYaw), fz = Math.cos(camYaw);
    const rx = -fz, rz = fx;
    player.input.set(fx * -iy + rx * ix, 0, fz * -iy + rz * ix);
    player.jump = jumpQueued;
    jumpQueued = false;
  }

  function stepMarble(m, dt, near) {
    if (m.loaded) { cannonStep(m, dt); return; }
    if (m.toss) { tossStep(m, dt); return; }
    const g = m.grounded;
    // on ice you can hardly steer, and nothing slows you down
    const icy = g && m.groundPiece && PIECES[m.groundPiece.pl.type].ice;
    m.airTime = g ? 0 : m.airTime + dt;
    m.vel.y -= GRAVITY * gravScale * dt;
    if (raceTime > 0 && !m.finished) {
      const ctrl = tmpV.copy(m.input).multiplyScalar(ACCEL * (icy ? 0.12 : g ? 1 : AIR_CONTROL));
      if (g) ctrl.projectOnPlane(m.groundN);
      // flying off a drum, pushing ahead or back doesn't count (side to side still does), so every
      // bounce lands on the next drum
      if (g) m.drumFly = null;
      else if (m.drumFly) ctrl.addScaledVector(m.drumFly, -ctrl.dot(m.drumFly));
      // past top pushing speed, only pushes that slow you down still count
      const hs = Math.hypot(m.vel.x, m.vel.z);
      if (hs > PUSH_MAX && ctrl.dot(m.vel) > 0) ctrl.addScaledVector(m.vel, -ctrl.dot(m.vel) / m.vel.lengthSq());
      m.vel.addScaledVector(ctrl, dt);
      if (m.jump && m.airTime < COYOTE) {
        m.vel.y = Math.max(m.vel.y, 0) + JUMP_V * Math.sqrt(gravScale);
        m.airTime = COYOTE;
        m.jump = false;
        if (!m.ai) sfxJump();
      }
    }
    if (g && !icy) m.vel.multiplyScalar(1 - ROLL_DRAG * dt);
    if (m.finished && g) m.vel.multiplyScalar(1 - 1.5 * dt);
    const sp = m.vel.length();
    if (sp > MAX_SPEED) m.vel.multiplyScalar(MAX_SPEED / sp);
    m.pos.addScaledVector(m.vel, dt);
    m.grounded = false;
    m.groundPiece = null;
    for (const pc of near) {
      if (!pc.box.containsPoint(m.pos)) continue;
      collideStatic(m, pc);
      for (const o of pc.obstacles) collideObstacle(m, o);
      if (pc.pads.length) applyPads(m, pc);
      if (pc.wind && pc.wind.k > 0.05) applyWind(m, pc, dt);
    }
    for (const pc of cannons) if (tryLoad(m, pc)) break;
    for (const pc of sealRows) if (trySeals(m, pc)) break;
    m.portalCool = (m.portalCool || 0) - dt;
    if (m.portalCool <= 0) for (const pc of portals) if (tryPortal(m, pc)) break;
  }

  // Rolled into the cannon's mouth? It grabs you, waits a moment, then fires you over the gap.
  function tryLoad(m, pc) {
    const B = pc.B;
    const dx = m.pos.x - B.cx, dz = m.pos.z - B.cz, dy = m.pos.y - B.y0;
    const a = dx * B.rx + dz * B.rz, b = dx * B.fx + dz * B.fz;
    if (b < CAN_LOAD[0] || b > CAN_LOAD[1] || Math.abs(a) > HW || dy > 1.5 || dy < -0.3) return false;
    m.loaded = { pc, t: CAN_WAIT, a: Math.max(-2.2, Math.min(2.2, a)) };
    m.vel.set(0, 0, 0);
    if (!m.ai || near(m)) beep(220, 0.08, 'square', 0.08);
    return true;
  }
  function cannonStep(m, dt) {
    const L = m.loaded, B = L.pc.B;
    L.t -= dt;
    toW(B, L.a * 0.25, 0.9, 0.6, m.pos);   // tucked inside the barrel
    m.vel.set(0, 0, 0);
    if (L.t > 0) return;
    // BOOM -- same shot every time (scaled for the world's gravity), so you always land on the deck
    const k = Math.sqrt(gravScale);
    toW(B, L.a, CAN_MY, CAN_MB, m.pos);
    m.vel.set(B.fx * CAN_VF * k, CAN_VY * k, B.fz * CAN_VF * k);
    m.loaded = null;
    m.grounded = false;
    m.airTime = COYOTE;
    L.pc.cannon.recoil = 1;
    burst(m.pos.clone(), 0xdddddd, 14);
    burst(m.pos.clone(), 0xffa030, 8);
    if (!m.ai || near(m)) { sweep(160, 40, 0.45, 'sawtooth', 0.18); beep(90, 0.3, 'square', 0.12); }
  }

  // Rolled onto the circus pad (or bumped into a seal)? Up onto the next nose, then tossed from seal to
  // seal and down on the target, rolling. m.toss = { pc, leg, u, from: [b, y], a, base }.
  const tossQ = [0, 0];
  function trySeals(m, pc) {
    const B = pc.B;
    const dx = m.pos.x - B.cx, dz = m.pos.z - B.cz, dy = m.pos.y - B.y0;
    const a = dx * B.rx + dz * B.rz, b = dx * B.fx + dz * B.fz;
    if (dy < -0.3 || dy > SEAL_NOSE || Math.abs(a) > HW) return false;
    let leg = -1;
    if (Math.abs(b - SEAL_PAD) < 1.6 && dy < 2) { leg = 0; pc.seals.spring = 1; }
    else SEAL_B.forEach((sb, n) => { if (Math.hypot(a, b - sb) < 3.8 * SEAL_K + R) { leg = n + 1; pc.seals.list[n].hit = 0; } });
    if (leg < 0) return false;
    m.toss = { pc, leg, u: 0, from: [b, dy - R], a, base: dy - R };
    if (!m.ai || near(m)) sfxBoing();
    return true;
  }
  function tossStep(m, dt) {
    const L = m.toss, B = L.pc.B, k = Math.sqrt(gravScale), T = SEAL_T / k, last = SEAL_STOPS.length - 2;
    L.u += dt / T;
    if (L.u >= 1 && L.leg < last) {
      // on a nose: BOING, on to the next
      const n = L.leg;
      L.u -= 1; L.from = SEAL_STOPS[++L.leg]; L.a = 0;
      L.pc.seals.list[n].hit = 0;
      if (!m.ai || near(m)) { sfxSeal(n, m.ai ? 0.4 : 1); burst(toW(B, 0, SEAL_NOSE, SEAL_B[n]), [0xffe14f, 0xff7ac0, 0x4ff0ff][n], 8); }
    }
    const u = Math.min(1, L.u), to = SEAL_STOPS[L.leg + 1], len = to[0] - L.from[0], vf = len / T;
    sealArc(L.from, L.leg, u, tossQ);
    L.base = L.from[1] + (to[1] - L.from[1]) * u;
    toW(B, L.a * (1 - u), tossQ[1] + R, tossQ[0], m.pos);
    m.vel.set(B.fx * vf, (to[1] - L.from[1]) / T + GRAVITY * gravScale * T / 2 * (1 - 2 * u), B.fz * vf);
    m.grounded = false; m.groundPiece = null; m.airTime = COYOTE; m.jump = false; m.stuck = 0;
    if (L.u < 1) return;
    m.toss = null;
    m.vel.set(B.fx * SEAL_OUT, 0, B.fz * SEAL_OUT);
    if (!m.ai || near(m)) { burst(m.pos.clone(), 0xffe14f, 12); sfxBoost(); }
    if (!m.ai) say('TA-DA!', 1.2);
  }

  // A fan's gust pushes marbles across its piece (a bit less than you can steer against).
  const WIND = 11;
  function applyWind(m, pc, dt) {
    const B = pc.B;
    const dx = m.pos.x - B.cx, dz = m.pos.z - B.cz, dy = m.pos.y - B.y0;
    const b = dx * B.fx + dz * B.fz;
    if (Math.abs(b) > S / 2 || dy < -0.5 || dy > 2.5) return;
    m.vel.addScaledVector(pc.wind.dir, WIND * pc.wind.k * dt);
  }

  // Rolled through a portal's doorway? Pop out of its partner, still going just as fast.
  function tryPortal(m, pc) {
    const B = pc.B;
    const dx = m.pos.x - B.cx, dz = m.pos.z - B.cz, dy = m.pos.y - B.y0;
    const a = dx * B.rx + dz * B.rz, b = dx * B.fx + dz * B.fz;
    if (b < 0 || b > 0.7 || Math.abs(a) > HW || dy < -0.3 || dy > HW) return false;
    const fwd = m.vel.x * B.fx + m.vel.z * B.fz, side = m.vel.x * B.rx + m.vel.z * B.rz;
    if (fwd <= 0) return false;
    const E = pc.portalTo, EB = E.B;
    burst(m.pos.clone(), 0xa070ff, 10);
    toW(EB, a, dy, 0.9, m.pos);
    const f2 = Math.max(fwd, 6);
    m.vel.set(EB.fx * f2 + EB.rx * side, m.vel.y, EB.fz * f2 + EB.rz * side);
    m.pieceIdx = E.idx; m.t = 0.55; m.lastPiece = E.idx;
    m.checkpoint = Math.max(m.checkpoint, E.idx);
    m.pathIdx = Math.max(0, path.findIndex((pt) => pt.piece === E)) + 4;
    m.portalCool = 0.4;
    burst(m.pos.clone(), 0xff9a30, 10);
    if (!m.ai) { snapCam = true; camYaw = Math.atan2(EB.fx, EB.fz); }
    if (!m.ai || near(m)) { sweep(300, 1400, 0.25, 'sine', 0.12); sweep(1400, 500, 0.2, 'triangle', 0.08, 0.2); }
    return true;
  }

  function updateRace(dt) {
    raceTime += dt;
    const count = Math.ceil(-raceTime);
    if (raceTime < 0 && count !== lastCount) { lastCount = count; if (!attract) sfxCount(false); }
    if (raceTime >= 0 && lastCount > 0) {
      lastCount = 0; if (!attract) sfxCount(true);
      pieces[0].gate.open = 0.001;
    }
    if (pieces[0].gate.open > 0) pieces[0].gate.open = Math.min(1, pieces[0].gate.open + dt * 4);

    if (attract) { /* the computer rolls everyone */ }
    else if (!results) playerInput(); else { player.input.set(0, 0, 0); player.jump = false; }
    marbles.forEach((m) => { if (m.ai) steerAI(m, dt); });

    let acc = dt;
    while (acc > 1e-6) {
      const h = Math.min(STEP, acc);
      acc -= h;
      for (const m of marbles) stepMarble(m, h, pieces);
      collideMarbles();
    }

    for (const m of marbles) {
      m.ghost = Math.max(0, m.ghost - dt);
      m.bonkCool = (m.bonkCool || 0) - dt;
      m.boostCool -= dt;
      if (m.grounded && m.lastPiece !== undefined) m.checkpoint = Math.max(m.checkpoint, Math.min(m.lastPiece, pieces.length - 2));
      updateProgress(m);
      if (m.pos.y < GROUND_Y + R + 0.05 || m.pos.y < pieces[m.checkpoint].B.y0 - 20 ||
        (m.airTime > 1.6 && m.pos.y < pieces[m.checkpoint].B.y0 - 4)) respawn(m);
      if (!m.finished && m.pieceIdx === pieces.length - 1 && m.t >= 0.5 && raceTime > 0) {
        m.finished = true;
        m.finishTime = raceTime;
        finishOrder.push(m);
        if (m === player && !attract) playerFinished();
        else if (near(m)) beep(660, 0.1, 'triangle', 0.08);
      }
      // roll the marble's picture to match how far it moved
      const hv = tmpV.set(m.vel.x, 0, m.vel.z);
      const hl = hv.length();
      if (hl > 0.01) {
        tmpN.set(hv.z, 0, -hv.x).multiplyScalar(1 / hl);
        m.mesh.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(tmpN, hl * dt / R));
      }
      m.mesh.position.copy(m.pos);
      m.mesh.visible = !m.loaded && (m.ghost <= 0 || Math.floor(m.ghost * 10) % 2 === 0);
      // contact shadow: on the floor under it, fading out as it leaves the ground
      const ct = m.mesh.userData.contact;
      m.contactK = Math.max(0, Math.min(1, (m.contactK || 0) + (m.grounded ? dt * 10 : -dt * 6)));
      ct.visible = m.mesh.visible && m.contactK > 0.02;
      if (ct.visible) {
        ct.position.copy(m.pos).addScaledVector(m.groundN, -R * 0.97);
        ct.quaternion.setFromUnitVectors(UP, m.groundN);
        ct.material.opacity = m.contactK;
      }
    }

    // stars
    for (const pc of pieces) for (const st of pc.stars) {
      if (st.taken || attract) continue;
      if (st.mesh.position.distanceToSquared(player.pos) < (R + 0.6) ** 2) {
        st.taken = true; st.mesh.visible = false; starsGot++;
        sfxStar(); burst(st.mesh.position, 0xffd400, 12);
      }
    }

    if (results && !results.shown && resultsAt === Infinity) {
      if (finishOrder.length === marbles.length) resultsAt = raceTime + 3.5;   // the last one is home: the drone shot, then the podium
      else if (raceTime > watchUntil) resultsAt = raceTime;                   // taking too long: podium anyway
    }
    if (results && raceTime > resultsAt && !results.shown) { results.shown = true; showScreen('results'); }

    if (attract) {
      // follow whoever is in front (checked now and then, so the camera isn't jumping about)
      attractCamT -= dt;
      if (attractCamT <= 0) {
        attractCam = marbles.filter((m) => !m.finished).sort((a, b) => progressOf(b) - progressOf(a))[0] || attractCam;
        attractCamT = 5;
      }
      if (!attractEnd && (finishOrder.length === marbles.length || raceTime > 80)) attractEnd = raceTime + 2.5;
      if (attractEnd && raceTime > attractEnd) startAttract(true);
    }
  }

  function placeName(n) { return ['1st', '2nd', '3rd', '4th'][n] || ''; }

  function playerFinished() {
    sfxFinish();
    burst(player.pos, 0xff6b2c, 30);
    burst(player.pos, 0xffd400, 30);
    const place = finishOrder.indexOf(player);
    const nPieces = pieces.length - 2;
    const score = PLACE_POINTS[place] + starsGot * 50 + nPieces * 10;
    const key = bestKey();
    const prevBest = save.best[key];
    const newBest = !prevBest || player.finishTime < prevBest;
    if (newBest) save.best[key] = Math.round(player.finishTime * 100) / 100;
    // any finish completes a story level -- the place just decides the medal
    let unlock = null, firstClear = false;
    if (raceKind === 'story') {
      const n = storyLevel;
      firstClear = save.story.done < n;
      save.story.done = Math.max(save.story.done, n);
      const had = save.story.medals[n];
      save.story.medals[n] = had === undefined ? place : Math.min(had, place);
      if (place === 3) storyEase[n] = Math.min(3, (storyEase[n] || 0) + 1);
      if (firstClear) unlock = MARBLES.find((mb) => mb.unlock === n) || null;
    }
    writeSave();
    if (window.MickleScores) MickleScores.record('marble-rumble', score);
    results = { place, score, time: player.finishTime, stars: starsGot, nPieces, newBest, best: save.best[key],
      shown: false, unlock, firstClear };
    resultsAt = finishOrder.length === marbles.length ? raceTime + 2 : Infinity;
    watchUntil = raceTime + 2 + WATCH_MAX; watchM = null; watchT = 0;
  }
  const watching = () => !!(results && !results.shown && player.finished && resultsAt === Infinity);
  function skipWatch() { if (watching()) resultsAt = raceTime; }

  // ---------- Particles ----------
  const PARTICLE_GEO = new THREE.BoxGeometry(0.12, 0.12, 0.12);
  const particles = [];
  function burst(at, color, n) {
    const mat = new THREE.MeshBasicMaterial({ color });
    for (let i = 0; i < n; i++) {
      const p = new THREE.Mesh(PARTICLE_GEO, mat);
      p.position.copy(at);
      p.userData = { v: new THREE.Vector3((Math.random() - 0.5) * 6, Math.random() * 6 + 2, (Math.random() - 0.5) * 6), life: 0.8 + Math.random() * 0.5 };
      scene.add(p);
      particles.push(p);
    }
  }
  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i], u = p.userData;
      u.life -= dt;
      u.v.y -= 14 * dt;
      p.position.addScaledVector(u.v, dt);
      p.rotation.x += dt * 8; p.rotation.y += dt * 6;
      if (u.life <= 0) { scene.remove(p); particles.splice(i, 1); }
    }
  }

  // ---------- Camera ----------
  let camYaw = 0, snapCam = true;
  let buildYaw = Math.PI * 0.25, buildYawTarget = Math.PI * 0.25;
  // the builder's own view: drag to slide round the track, twist or right-drag to turn it, pinch or
  // the mouse wheel to zoom. CENTRE puts it back.
  const BUILD_TILT = Math.PI / 4;
  const buildPan = new THREE.Vector3(), buildPanTarget = new THREE.Vector3();
  let buildZoom = 1, buildZoomTarget = 1, buildTilt = BUILD_TILT, buildTiltTarget = BUILD_TILT;
  const viewMoved = () => buildPanTarget.lengthSq() > 0.5 || Math.abs(buildZoomTarget - 1) > 0.05 || Math.abs(buildTiltTarget - BUILD_TILT) > 0.05;
  function centreView() { buildPanTarget.set(0, 0, 0); buildZoomTarget = 1; buildTiltTarget = BUILD_TILT; }
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
  const wantPos = new THREE.Vector3(), wantLook = new THREE.Vector3();

  function updateCamera(dt) {
    if (debugCam) { camera.position.copy(debugCam[0]); camera.lookAt(debugCam[1]); return; }
    if (mode !== 'race' && !attract) {
      if (mode !== 'build') buildYawTarget += dt * 0.12;   // menus slowly turn round the track on show
      buildYaw += (buildYawTarget - buildYaw) * Math.min(1, dt * 6);
      const box = new THREE.Box3();
      shownLay.pieces.forEach((pl) => box.expandByPoint(new THREE.Vector3(pl.x * S, pl.level * LH, pl.z * S)));
      const end = new THREE.Vector3(shownLay.next.x * S, shownLay.next.level * LH, shownLay.next.z * S);
      box.expandByPoint(end);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      wantLook.copy(center).lerp(end, mode === 'build' ? 0.55 : 0);
      let dist = Math.max(30, Math.min(120, Math.max(size.x, size.z) * 0.9 + 16));
      let tilt = BUILD_TILT;
      if (mode === 'build') {
        const k = Math.min(1, dt * 8);
        buildPan.lerp(buildPanTarget, k);
        buildZoom += (buildZoomTarget - buildZoom) * k;
        buildTilt += (buildTiltTarget - buildTilt) * k;
        wantLook.add(buildPan);
        dist *= buildZoom; tilt = buildTilt;
      }
      const R0 = dist * 1.06, hz = Math.cos(tilt) * R0;
      wantPos.set(wantLook.x - Math.sin(buildYaw) * hz, wantLook.y + Math.sin(tilt) * R0, wantLook.z - Math.cos(buildYaw) * hz);
    } else {
      // chase: sit behind the player, turned the way the track runs
      let P = attract ? attractCam : player;   // the demo race watches the leader
      if (intro && !attract) {
        const f = frameAt(player).fwd, yaw = Math.atan2(f.x, f.z);
        camYaw = yaw;
        const chasePos = new THREE.Vector3(player.pos.x - Math.sin(yaw) * 6, player.pos.y + 3.4, player.pos.z - Math.cos(yaw) * 6);
        const chaseLook = new THREE.Vector3(player.pos.x + Math.sin(yaw) * 3, player.pos.y + 0.2, player.pos.z + Math.cos(yaw) * 3);
        const u = Math.min(1, intro.t / INTRO_LEN);
        // fly high along the run from the finish back to the start, looking down on it, then
        // (the last part) swoop down to sit behind the marble
        const pts = intro.pts, n = pts.length - 1;
        const fu = Math.min(1, u / 0.62), su = fu * fu * (3 - 2 * fu);
        const sp = (1 - su) * n, i0 = Math.min(n - 1, Math.max(0, Math.floor(sp)));
        const over = pts[i0].clone().lerp(pts[i0 + 1] || pts[i0], sp - i0);
        // the spot we watch glides smoothly along the run (no jolt at each piece), and the
        // helicopter sits at the same offset from it the whole way
        if (!intro.over) intro.over = over.clone();
        intro.over.lerp(over, Math.min(1, dt * 1.5));
        const heliPos = intro.over.clone().add(intro.off);
        const heliLook = intro.over.clone();
        const d = Math.max(0, (u - 0.62) / 0.38), e = d * d * (3 - 2 * d);
        wantPos.copy(heliPos).lerp(chasePos, e);
        wantLook.copy(heliLook).lerp(chaseLook, e);
        if (snapCam || intro.t < 0.05) { camPos.copy(wantPos); camLook.copy(wantLook); snapCam = false; }
        const k4 = Math.min(1, dt * (1.2 + 5 * e));
        camPos.lerp(wantPos, k4); camLook.lerp(wantLook, k4);
        camera.position.copy(camPos); camera.lookAt(camLook);
        placeSun(camLook);
        return;
      }
      // after you finish (and a moment to cheer), a sports camera follows whoever is next to come in
      if (!attract && watching() && raceTime > watchUntil - WATCH_MAX) {
        watchT -= dt;
        if (!watchM || watchM.finished && watchT <= 0 || watchT < -6) {
          const next = marbles.filter((m) => !m.finished).sort((a, b) => progressOf(b) - progressOf(a))[0];
          if (next && next !== watchM) { watchM = next; snapCam = true; }
          watchT = 1.5;
        }
        if (watchM) {
          P = watchM;
          const frw = frameAt(P), f = frw.fwd;
          // side-on and a little above, panning along with it, like a TV shot of a race
          const sx = f.z, sz = -f.x, sl = Math.hypot(sx, sz) || 1;
          wantPos.set(P.pos.x + sx / sl * 7.5 - f.x * 1.5, P.pos.y + 3.8, P.pos.z + sz / sl * 7.5 - f.z * 1.5);
          wantLook.set(P.pos.x + f.x * 1.5, P.pos.y + 0.3, P.pos.z + f.z * 1.5);
          if (snapCam) { camPos.copy(wantPos); camLook.copy(wantLook); snapCam = false; }
          const k2 = Math.min(1, dt * 4);
          camPos.lerp(wantPos, k2); camLook.lerp(wantLook, k2);
          camera.position.copy(camPos); camera.lookAt(camLook);
          placeSun(camLook);
          return;
        }
      }
      // everyone's home (or the podium is up): drift slowly up into a drone shot circling the finish
      if (!attract && results && player.finished && resultsAt !== Infinity) {
        const c = new THREE.Vector3(), home = marbles.filter((m) => m.finished);
        for (const m of home) c.add(m.pos);
        c.divideScalar(Math.max(1, home.length));
        if (!drone) drone = { c: c.clone(), ang: Math.atan2(camPos.x - c.x, camPos.z - c.z), t: 0 };
        drone.c.lerp(c, Math.min(1, dt * 0.8));
        drone.t += dt;
        const e = Math.min(1, drone.t / 4), ease = e * e * (3 - 2 * e);   // the first 4 s: rising and pulling back
        drone.ang += dt * (0.05 + 0.13 * ease);
        const rad = 7 + 9 * ease, up = 3.5 + 6 * ease;
        wantPos.set(drone.c.x + Math.sin(drone.ang) * rad, drone.c.y + up, drone.c.z + Math.cos(drone.ang) * rad);
        wantLook.copy(drone.c);
        const k3 = Math.min(1, dt * (0.6 + 1.4 * ease));
        camPos.lerp(wantPos, k3); camLook.lerp(wantLook, k3);
        camera.position.copy(camPos); camera.lookAt(camLook);
        placeSun(camLook);
        return;
      }
      drone = null;
      const fr = frameAt(P);
      const want = Math.atan2(fr.fwd.x, fr.fwd.z);
      let d = want - camYaw;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      camYaw += d * Math.min(1, dt * 2.5);
      const fx = Math.sin(camYaw), fz = Math.cos(camYaw);
      // (tossed by the seals, follow only some of each bounce, so the view doesn't bob about)
      const py = P.toss ? P.pos.y + (P.toss.pc.B.y0 + P.toss.base + R - P.pos.y) * 0.6 : P.pos.y;
      // (and coming down off the last one, go up and over it instead of through it)
      const lastToss = P.toss && P.toss.leg === SEAL_STOPS.length - 2;
      P.camLift = lastToss ? 3.2 * smooth(P.toss.u) : P.toss ? 0 : Math.max(0, (P.camLift || 0) - dt * 3);
      wantPos.set(P.pos.x - fx * 6, py + 3.4 + P.camLift, P.pos.z - fz * 6);
      wantLook.set(P.pos.x + fx * 3, py + 0.2, P.pos.z + fz * 3);
      // going round a loop, a chase camera would be stuck outside the ring -- watch from the side
      const pc = pieces[P.pieceIdx];
      if (fr.ride && pc.pl.type === 'loop') {
        toW(pc.B, 12, LOOP_R + 1.5, 10, wantPos);
        toW(pc.B, 0, LOOP_R, 10, wantLook);
      }
      // round the spiral, watch from off to the side (like the loop), keeping level with the
      // marble as it winds down so the turns above never hide it
      if (fr.coast && (pc.pl.type === 'spiral' || pc.pl.type === 'corkscrew')) {
        const h = P.pos.y - pc.B.y0;
        // the open side (the way in and out run down the other), just above the marble: low
        // enough to look under the turn above, through the glass walls
        toW(pc.B, 9, h + 1.8, SP_C - 2, wantPos);
        toW(pc.B, 0, h - 0.3, SP_C, wantLook);
      }
    }
    if (snapCam) { camPos.copy(wantPos); camLook.copy(wantLook); snapCam = false; }
    const k = Math.min(1, dt * (attract ? 3 : mode !== 'race' ? 4 : 7));
    camPos.lerp(wantPos, k);
    camLook.lerp(wantLook, k);
    camera.position.copy(camPos);
    camera.lookAt(camLook);
    placeSun(camLook);
  }

  // ---------- Builder actions ----------
  let sel = 0;
  let clearArmed = 0;
  let toast = '', toastT = 0;
  function say(msg, secs = 2) { toast = msg; toastT = secs; }

  function addPiece() {
    const type = PALETTE[sel];
    if (lay.pieces.length - 1 >= MAX_PIECES) { sfxNope(); say('THE RUN IS FULL! TIME TO RACE'); return; }
    if (!canAdd(lay, type)) {
      sfxNope();
      const def = PIECES[type];
      say(def.dl < 0 && lay.next.level + def.dl < 0 ? 'TOO LOW FOR THAT ONE -- IT GOES DOWN!' :
        def.dl > 0 && lay.next.level >= MAX_LEVEL ? 'TOO HIGH FOR THAT ONE -- IT GOES UP!' :
        def.len ? 'NEEDS ' + def.len + ' SPACES IN A ROW -- TRY ANOTHER PIECE' : 'NO ROOM THERE -- TRY ANOTHER PIECE');
      return;
    }
    save.track.push(type);
    lay = layout(save.track);
    writeSave();
    sfxPlace();
    const end = lay.pieces[lay.pieces.length - 1];
    rebuildTrack(false);
    burst(toW(basis(end), 0, 0.5, 0), PIECES[type].color, 10);
  }
  function undoPiece() {
    if (!save.track.length) { sfxNope(); return; }
    save.track.pop();
    lay = layout(save.track);
    writeSave();
    sfxUndo();
    rebuildTrack(false);
  }
  function clearTrack() {
    if (clearArmed <= 0) { clearArmed = 2.5; say('PRESS CLEAR AGAIN TO START OVER'); sfxSelect(); return; }
    clearArmed = 0;
    save.track = [];
    lay = layout(save.track);
    writeSave();
    sfxUndo();
    rebuildTrack(false);
  }
  function surpriseTrack() {
    const weights = { straight: 3, left: 2, right: 2, down: 4, up: 0.6, boost: 1, loop: 0.8, jump: 0.9,
      spiral: 0.8, tube: 0.7, trampoline: 0.7, portal: 0.6, ice: 0.8,
      corkscrew: 0.7, halfpipe: 0.8, conveyor: 0.5, flippers: 1, fan: 1, seesaw: 0.9, tiles: 0.9, plank: 0.7,
      fork: 0.7, cannon: 0.6, seals: 0.7, xylophone: 0.7, drums: 0.7, elevator: 0.5, whirlpool: 0.6,
      spinner: 1.2, gates: 1.2, bumpers: 1.2, hammer: 1.2 };
    let best = [];
    for (let tries = 0; tries < 12; tries++) {
      const types = [];
      let l = layout(types);
      for (let n = 0; n < 16; n++) {
        const ok = PALETTE.filter((t) => canAdd(l, t) && !(PIECES[t].turn && types.length && PIECES[types[types.length - 1]].turn === PIECES[t].turn && Math.random() < 0.6));
        if (!ok.length) break;
        let r = Math.random() * ok.reduce((s, t) => s + weights[t], 0);
        const pick = ok.find((t) => (r -= weights[t]) < 0) || ok[0];
        types.push(pick);
        l = layout(types);
      }
      if (types.length > best.length) best = types;
      if (best.length >= 14) break;
    }
    if (best.filter((t) => t === 'portal').length % 2) best[best.lastIndexOf('portal')] = 'straight';
    save.track = best;
    lay = layout(save.track);
    writeSave();
    [523, 659, 784].forEach((f, i) => beep(f, 0.08, 'square', 0.07, i * 0.06));
    rebuildTrack(false);
  }
  function pickWorld(d) {
    const i = WORLDS.findIndex((w) => w.id === save.world);
    save.world = WORLDS[(i + d + WORLDS.length) % WORLDS.length].id;
    writeSave();
    rebuildTrack(false);
    [440, 660].forEach((f, k) => beep(f, 0.07, 'square', 0.07, k * 0.06));
    say('WORLD: ' + world.name, 1.5);
  }
  function tryRace() {
    if (!save.track.length) { sfxNope(); say('ADD SOME PIECES FIRST!'); return; }
    unlockAudio();
    raceKind = 'custom';
    startRace();
  }

  // ---------- Menus (HTML, over the 3D scene) ----------
  const $ = (id) => document.getElementById(id);
  const ui = $('ui');
  const howto = $('howto');
  let marbleSel = Math.max(0, MARBLES.findIndex((mb) => mb.id === save.marble));
  let levelSel = Math.min(LEVELS.length, save.story.done + 1);
  const nameBox = $('nameBox');
  // the arcade keeps names to 10 letters (shared/scores.js), so the box does too --
  // what you type is exactly what shows on the scoreboards
  const NAME_MAX = 20;
  nameBox.maxLength = NAME_MAX;
  nameBox.value = playerName() === 'YOU' ? '' : playerName();
  let shownName = nameBox.value;   // what the box held when it was last filled in or saved
  function commitName() {
    const typed = nameBox.value;
    // nothing typed since? leave the player alone (another page may have picked someone else)
    if (typed === shownName) return;
    shownName = typed;
    const clean = window.MickleScores ? MickleScores.setPlayer(typed) : typed.toUpperCase().trim().slice(0, NAME_MAX);
    if (!clean) return;
    save.name = clean;
    nameBox.value = shownName = clean;
    writeSave();
    applyMarble();
  }
  nameBox.addEventListener('input', () => {
    const v = nameBox.value.toUpperCase().replace(/[^A-Z0-9 ]/g, '').slice(0, NAME_MAX);
    if (v !== nameBox.value) nameBox.value = v;
  });
  nameBox.addEventListener('change', commitName);
  nameBox.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') { nameBox.blur(); commitName(); sfxPlace(); }
  });
  // typed a name and then went back to the arcade or closed the tab? still keep it
  window.addEventListener('pagehide', () => { if (mode === 'marbles') commitName(); });

  // Names saved in this browser (shared with the whole arcade), newest last, as tap-to-pick chips.
  const NAME_CHIPS = 6;
  function savedNames() {
    const all = window.MickleScores ? MickleScores.players() : (save.name ? [save.name] : []);
    return all.slice(-NAME_CHIPS);
  }

  function make(tag, cls, txt) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (txt !== undefined) e.textContent = txt;
    return e;
  }
  // a marble's picture on its own little canvas
  function swatchCanvas(spec, size, locked) {
    const cv = make('canvas');
    cv.width = cv.height = size;
    drawSwatch(spec, size / 2, size / 2, size / 2 - 2, locked, cv.getContext('2d'));
    return cv;
  }
  // a piece's picture, on its card colour
  function pieceCanvas(type, size) {
    const cv = make('canvas');
    cv.width = cv.height = size;
    const g = cv.getContext('2d');
    g.fillStyle = hex(PIECES[type].color);
    g.beginPath(); g.roundRect ? g.roundRect(0, 0, size, size, size * 0.2) : g.rect(0, 0, size, size); g.fill();
    drawIcon(type, size / 2, size / 2, size * 0.62, g);
    return cv;
  }
  const medalIcon = (color) => { const i = make('i', 'medal'); i.style.setProperty('--m', color); return i; };

  function showScreen(name) {
    for (const sc of ui.querySelectorAll('.screen')) sc.classList.toggle('active', sc.id === 'screen-' + name);
    if (name === 'home') renderHome();
    else if (name === 'marbles') renderMarbles();
    else if (name === 'levels') renderLevels();
    else if (name === 'results') renderResults();
    if (name) focusFirst();
  }

  function uiPlayer() {
    $('player-name').textContent = playerName();
    const cv = $('player-chip-cv');
    const g = cv.getContext('2d');
    g.clearRect(0, 0, cv.width, cv.height);
    drawSwatch(marbleSpec(save.marble), cv.width / 2, cv.height / 2, cv.width / 2 - 2, false, g);
    $('marble-sub').textContent = 'Rolling as ' + marbleSpec(save.marble).name;
    renderChips();
  }
  function uiMedals() {
    const done = Math.min(LEVELS.length, save.story.done);
    for (const e of document.querySelectorAll('.medal-count')) e.textContent = done + '/' + LEVELS.length;
  }

  function renderHome() {
    const done = save.story.done, N = LEVELS.length;
    $('story-sub').textContent = done >= N ? 'All ' + N + ' levels done!' : 'Level ' + (done + 1) + ' of ' + N;
    const has = save.track.length > 0;
    $('mode-mine').classList.toggle('empty', !has);
    $('mine-sub').textContent = has ? 'Race the run you built' : 'Build a run first!';
    $('tagline').textContent = N + ' LEVELS · ' + PALETTE.length + ' PIECES · ' + WORLDS.length + ' WORLDS';
    uiPlayer();
    uiMedals();
  }

  // ---- my marble ----
  function renderChips() {
    const box = $('name-chips');
    box.innerHTML = '';
    for (const nm of savedNames()) {
      const b = make('button', 'chip' + (nm === nameBox.value ? ' on' : ''), nm);
      b.addEventListener('click', () => {
        nameBox.value = nm;
        commitName();
        sfxSelect();
        renderChips();
        const again = [...box.children].find((c) => c.textContent === nm);
        if (again) again.focus({ preventScroll: true });
      });
      box.appendChild(b);
    }
  }
  function renderMarbles() {
    const grid = $('marble-grid');
    grid.innerHTML = '';
    MARBLES.forEach((mb, i) => {
      const open = unlocked(mb), mine = mb.id === save.marble;
      const b = make('button', 'tile' + (mine ? ' on' : '') + (open ? '' : ' locked'));
      b.dataset.marble = i;
      b.append(swatchCanvas(mb, 96, false), make('div', 't-name', mb.name),
        make('div', 't-tag', mine ? '✔ YOURS' : open ? 'TAP TO ROLL' : 'WIN ON LEVEL ' + mb.unlock));
      b.addEventListener('focus', () => showMarble(i));
      b.addEventListener('pointerenter', () => showMarble(i));
      b.addEventListener('click', () => chooseMarble(i));
      grid.appendChild(b);
    });
    renderChips();
    uiMedals();
    showMarble(Math.max(0, MARBLES.findIndex((mb) => mb.id === save.marble)));
  }
  function showMarble(i) {
    marbleSel = i;
    const mb = MARBLES[i], open = unlocked(mb);
    $('show-name').textContent = mb.name;
    const sub = $('show-sub');
    sub.textContent = mb.id === save.marble ? "THAT'S YOUR MARBLE!" : open ? 'TAP IT TO ROLL AS ' + mb.name :
      'FINISH STORY LEVEL ' + mb.unlock + ' TO WIN IT';
    sub.classList.toggle('locked', !open);
  }
  function chooseMarble(i) {
    const mb = MARBLES[i];
    if (!unlocked(mb)) {
      sfxNope();
      const t = $('marble-grid').children[i];
      t.classList.remove('nope'); void t.offsetWidth; t.classList.add('nope');
      return;
    }
    save.marble = mb.id; writeSave(); applyMarble(); sfxPlace();
    renderMarbles();
    $('marble-grid').children[i].focus({ preventScroll: true });
  }
  // the big marble on the left, slowly rolling
  const SHOW_N = 200, showCv = document.createElement('canvas'), showPix = {};
  showCv.width = showCv.height = SHOW_N;
  const showCtx = showCv.getContext('2d'), showOut = showCtx.createImageData(SHOW_N, SHOW_N);
  function showBall(spec, turn) {
    const key = spec.id || spec.name;
    if (!showPix[key]) {
      const img = marbleTex(spec).image, c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      const cg = c.getContext('2d'); cg.drawImage(img, 0, 0);
      showPix[key] = { w: c.width, h: c.height, d: cg.getImageData(0, 0, c.width, c.height).data };
    }
    const T = showPix[key], o = showOut.data, half = SHOW_N / 2, tilt = 0.4, ct = Math.cos(tilt), st = Math.sin(tilt);
    for (let py = 0; py < SHOW_N; py++) for (let px = 0; px < SHOW_N; px++) {
      const i = (py * SHOW_N + px) * 4, x = (px + 0.5 - half) / half, y = (half - py - 0.5) / half, d2 = x * x + y * y;
      if (d2 >= 1) { o[i + 3] = 0; continue; }
      const z = Math.sqrt(1 - d2), y2 = y * ct - z * st, z2 = y * st + z * ct;
      let u = (Math.atan2(x, z2) / (Math.PI * 2) + turn) % 1;
      if (u < 0) u += 1;
      const v = 0.5 - Math.asin(Math.max(-1, Math.min(1, y2))) / Math.PI;
      const ti = ((Math.min(T.h - 1, v * T.h | 0)) * T.w + (u * T.w | 0)) * 4;
      // soft edge so the rim isn't jaggy
      const a = Math.min(1, (1 - Math.sqrt(d2)) * half);
      o[i] = T.d[ti]; o[i + 1] = T.d[ti + 1]; o[i + 2] = T.d[ti + 2]; o[i + 3] = 255 * a;
    }
    showCtx.putImageData(showOut, 0, 0);
    return showCv;
  }
  function drawShowroom(now) {
    const cv = $('showroom'), g = cv.getContext('2d');
    const spec = MARBLES[marbleSel], open = unlocked(spec);
    const cx = cv.width / 2, cy = cv.height / 2 - 6, r = cv.width / 2 - 22;
    g.clearRect(0, 0, cv.width, cv.height);
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.beginPath(); g.ellipse(cx, cy + r + 10, r * 0.8, r * 0.14, 0, 0, Math.PI * 2); g.fill();
    g.save();
    // a real turning ball: every pixel looks its spot up on the marble's wrap-round picture
    g.imageSmoothingEnabled = true;
    g.drawImage(showBall(spec, now / 1000 * 0.75), cx - r, cy - r, r * 2, r * 2);
    g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.clip();
    const shine = g.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r * 1.1);
    shine.addColorStop(0, 'rgba(255,255,255,0.6)'); shine.addColorStop(0.4, 'rgba(255,255,255,0)'); shine.addColorStop(1, 'rgba(0,0,0,0.4)');
    g.fillStyle = shine; g.fillRect(cx - r, cy - r, r * 2, r * 2);
    if (!open) { g.fillStyle = 'rgba(10,12,40,0.7)'; g.fillRect(cx - r, cy - r, r * 2, r * 2); }
    g.restore();
    if (!open) {
      g.strokeStyle = '#ffffff'; g.lineWidth = r * 0.09;
      g.beginPath(); g.arc(cx, cy - r * 0.08, r * 0.24, Math.PI, 0); g.stroke();
      g.fillStyle = '#ffffff'; g.fillRect(cx - r * 0.34, cy - r * 0.08, r * 0.68, r * 0.5);
    }
  }

  // ---- story levels ----
  const LOCK_SVG = '<svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><rect x="5" y="11" width="14" height="10" rx="2" fill="currentColor"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
  function renderLevels() {
    const grid = $('level-grid');
    grid.innerHTML = '';
    LEVELS.forEach((L, i) => {
      const n = i + 1, open = storyUnlocked(n), medal = save.story.medals[n];
      const b = make('button', 'lv' + (open ? '' : ' locked') + (n === levelSel ? ' sel' : ''));
      b.dataset.level = n;
      b.style.setProperty('--w', worldById(L.world).ui);
      b.appendChild(make('b', '', String(n)));
      if (!open) b.insertAdjacentHTML('beforeend', LOCK_SVG);
      else if (medal !== undefined) b.appendChild(medalIcon(MEDALS[medal].color));
      else b.appendChild(make('i', 'none'));
      const prize = MARBLES.find((mb) => mb.unlock === n);
      if (prize && !unlocked(prize)) b.appendChild(swatchCanvas(prize, 32, false));
      b.addEventListener('click', () => { if (levelSel === n) startStory(n); else pickLevel(n); });
      grid.appendChild(b);
    });
    uiMedals();
    levelDetail();
  }
  function levelDetail() {
    const n = levelSel, L = LEVELS[n - 1], open = storyUnlocked(n), w = worldById(L.world);
    for (const b of $('level-grid').children) b.classList.toggle('sel', +b.dataset.level === n);
    $('lv-kicker').textContent = 'LEVEL ' + n + ' OF ' + LEVELS.length;
    $('lv-name').textContent = L.name;
    const nw = $('lv-new');
    nw.innerHTML = '';
    if (L.feature) nw.append(pieceCanvas(L.feature, 64), make('span', '', 'NEW PIECE: ' + PIECES[L.feature].name + '!'));
    else nw.append(make('span', '', n === 1 ? 'A nice easy start.' : L.wild ? 'Watch out! Obstacles everywhere!' : 'Everything mixed up!'));
    const wc = $('lv-world');
    wc.style.setProperty('--w', w.ui);
    wc.lastChild.textContent = w.name;
    const best = $('lv-best'), medal = save.story.medals[n], t = save.best['story' + n];
    best.innerHTML = '';
    if (medal !== undefined) {
      best.append(medalIcon(MEDALS[medal].color), document.createTextNode(' ' + MEDALS[medal].name + (t ? '  ' + fmtTime(t) : '')));
      best.style.color = MEDALS[medal].color;
    }
    const pz = $('lv-prize'), prize = MARBLES.find((mb) => mb.unlock === n);
    pz.innerHTML = '';
    if (prize && !unlocked(prize)) {
      pz.append(swatchCanvas(prize, 64, false), make('span', '', 'WIN THE ' + prize.name + ' MARBLE!'));
      pz.style.color = '#ffb0ff';
    }
    $('btn-play').hidden = !open;
    const lk = $('lv-locked');
    lk.hidden = open;
    lk.textContent = 'FINISH LEVEL ' + (n - 1) + ' FIRST';
  }
  function pickLevel(n) {
    const next = Math.max(1, Math.min(LEVELS.length, n));
    if (next === levelSel) return;
    levelSel = next;
    sfxSelect();
    levelDetail();
    rebuildTrack(false, layout(storyTrack(levelSel)));
  }

  // ---- results ----
  function renderResults() {
    const story = raceKind === 'story', r = results;
    $('result-kicker').textContent = story ? 'LEVEL ' + storyLevel + ' · ' + LEVELS[storyLevel - 1].name : 'YOUR MARBLE RUN';
    $('result-title').textContent = story ? 'LEVEL ' + storyLevel + ' DONE!' : ['YOU WON!', 'SUPER 2ND!', 'GREAT 3RD!', 'YOU FINISHED!'][r.place];
    const order = finishOrder.concat(marbles.filter((m) => !m.finished).sort((a, b) => progressOf(b) - progressOf(a)));
    const pod = $('podium');
    pod.innerHTML = '';
    for (const p of [1, 0, 2]) {
      const m = order[p];
      if (!m) continue;
      const d = make('div', 'pod p' + (p + 1) + (m === player ? ' me' : ''));
      // the marble cheers (CSS: a different move for each place) and shouts now and then
      const wrap = make('div', 'cheer-wrap');
      wrap.append(swatchCanvas(m === player ? marbleSpec(save.marble) : m.rc, 96, false),
        make('span', 'shout', [['WOOHOO!', 'I WON!', 'YEAH!'], ['WHEE!', 'YAY!', 'SO CLOSE!'], ['HOORAY!', 'NICE!', 'WOO!']][p][Math.floor(Math.random() * 3)]));
      d.append(wrap, make('div', 'pname', m.rc.name), make('div', 'block', String(p + 1)));
      pod.appendChild(d);
    }
    const body = $('result-body');
    body.innerHTML = '';
    const line = (txt, cls, icon) => { const e = make('div', 'result-line' + (cls ? ' ' + cls : '')); if (icon) e.appendChild(icon); e.appendChild(document.createTextNode(txt)); body.appendChild(e); return e; };
    if (story) line(MEDALS[r.place].name + (r.place < 3 ? ' MEDAL!' : '!'), '', medalIcon(MEDALS[r.place].color)).style.color = MEDALS[r.place].color;
    if (r.place === 3) line('YOU CAME 4TH -- AND YOU STILL FINISHED!');
    line('TIME ' + fmtTime(r.time) + (r.newBest ? '  NEW BEST!' : ''), r.newBest ? '' : 'dim');
    line('★ ' + r.stars + ' STARS').style.color = '#ffd23f';
    body.appendChild(make('div', 'result-big', 'SCORE ' + r.score));
    // roll as a different marble next time, right from here
    const rollAs = (mb) => {
      if (save.marble === mb.id) return;
      save.marble = mb.id; writeSave(); applyMarble(); sfxPlace();
      renderResults();
      const on = document.querySelector('#res-marbles button.on');
      if (on) on.focus({ preventScroll: true });
    };
    if (r.unlock) {
      const u = make('div', 'unlock');
      u.append(swatchCanvas(r.unlock, 64, false), make('span', '', 'NEW MARBLE: ' + r.unlock.name + '!'));
      if (save.marble !== r.unlock.id) {
        const use = make('button', 'btn use', 'ROLL AS IT!');
        use.addEventListener('click', () => rollAs(r.unlock));
        u.appendChild(use);
      }
      body.appendChild(u);
    }
    const row = $('res-marbles');
    row.innerHTML = '';
    const mine = MARBLES.filter(unlocked);
    if (mine.length > 1) {
      row.appendChild(make('span', 'lbl', 'MY MARBLE:'));
      for (const mb of mine) {
        const b = make('button', mb.id === save.marble ? 'on' : '');
        b.title = mb.name; b.setAttribute('aria-label', mb.name);
        b.appendChild(swatchCanvas(mb, 64, false));
        b.addEventListener('click', () => rollAs(mb));
        row.appendChild(b);
      }
    }
    const acts = $('res-actions');
    acts.innerHTML = '';
    const btn = (label, fn, primary) => { const b = make('button', 'btn' + (primary ? ' primary' : ''), label); b.addEventListener('click', () => { sfxPlace(); fn(); }); acts.appendChild(b); };
    if (story) {
      const last = storyLevel >= LEVELS.length;
      btn(last ? 'ALL DONE!' : 'NEXT LEVEL ▶', resultsPrimary, true);
      btn('TRY AGAIN', startRace);
      btn('LEVELS', () => toLevels(storyLevel));
    } else {
      btn('RACE AGAIN', startRace, true);
      btn('BUILD MORE', backToBuild);
    }
  }

  // ---- how to play ----
  function openHowto() {
    if (window.MickleMenu && MickleMenu.isOpen && MickleMenu.isOpen()) MickleMenu.close();
    howto.hidden = false;
    $('btn-howto-close').focus({ preventScroll: true });
  }
  function closeHowto() {
    howto.hidden = true;
    if (uiActive()) focusFirst();
  }

  // ---- wiring ----
  ui.addEventListener('pointerdown', () => unlockAudio());
  $('mode-story').addEventListener('click', () => { sfxPlace(); toLevels(); });
  $('mode-build').addEventListener('click', () => { sfxPlace(); backToBuild(); });
  $('mode-mine').addEventListener('click', () => {
    if (!save.track.length) { sfxNope(); return; }
    sfxPlace(); tryRace();
  });
  for (const id of ['mode-marble', 'btn-player']) $(id).addEventListener('click', () => { sfxPlace(); setMode('marbles'); });
  for (const id of ['btn-marbles-back', 'btn-marbles-done']) $(id).addEventListener('click', () => { sfxPlace(); setMode('menu'); });
  $('btn-levels-back').addEventListener('click', () => { sfxPlace(); toMenu(); });
  $('btn-play').addEventListener('click', () => startStory(levelSel));
  $('btn-home-howto').addEventListener('click', openHowto);
  $('btn-howto').addEventListener('click', openHowto);
  $('btn-howto-close').addEventListener('click', () => { sfxPlace(); closeHowto(); });

  // Menus (Xbox 360 controller or arrow keys): the arrows move to the nearest button in that
  // direction, A / Enter presses it, B / Esc goes back (the same as Freddy Bear Kart).
  const uiActive = () => MENU_MODES.includes(mode) || !!(results && results.shown);
  function navRoot() { return !howto.hidden ? howto : ui.querySelector('.screen.active'); }
  function navTargets() {
    const root = navRoot();
    if (!root) return [];
    return [...root.querySelectorAll('button')].filter((f) => !f.disabled && !f.hidden && f.offsetParent !== null);
  }
  function focusFirst() {
    const root = navRoot();
    const f = root && (root.querySelector('.lv.sel, .tile.on, .btn.primary, .mode-tile.primary') || navTargets()[0]);
    if (f) f.focus({ preventScroll: true });
  }
  function menuNav(dx, dy) {
    const cur = document.activeElement;
    const list = navTargets();
    if (!list.includes(cur)) { focusFirst(); return; }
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
    if (!best) return;
    best.focus({ preventScroll: true });
    if (best.closest('.grid')) best.scrollIntoView({ block: 'nearest' });
    if (best.dataset.level) pickLevel(+best.dataset.level); else sfxSelect();
  }
  function pressFocused() {
    const f = document.activeElement;
    if (f && f.closest && (f.closest('.screen.active') || f.closest('#howto')) && f.tagName === 'BUTTON') { unlockAudio(); f.click(); }
    else focusFirst();
  }
  function menuBack() {
    if (!howto.hidden) closeHowto();
    else if (mode === 'levels') { sfxPlace(); toMenu(); }
    else if (mode === 'marbles') { sfxPlace(); setMode('menu'); }
    else if (mode === 'race') leaveRace();
  }
  // the last piece looked at in each group, so going back to a tab opens where you left off
  const groupSel = {};
  function selectPiece(i) {
    sel = (i + PALETTE.length) % PALETTE.length;
    const g = PIECE_GROUPS.find((gr) => gr.pieces.includes(PALETTE[sel]));
    if (g) groupSel[g.name] = PALETTE[sel];
    sfxSelect();
    rebuildGhost();
  }

  // ---------- Input ----------
  const keys = {};
  let jumpQueued = false;
  const drag = { id: null, x0: 0, y0: 0, x: 0, y: 0, t0: 0 };

  // a tablet (Fire / Android / iPad, or any touch screen without a mouse) starts with the stick
  // and JUMP button showing, unless someone has already picked ON or OFF (same check as Kart 3D)
  const looksLikeTablet = LITE;
  let touchShown = true;
  const touch = MickleTouch.create({
    defaultOn: looksLikeTablet,
    toggleParent: document.getElementById('topbar'),
    buttons: [{ id: 'jump', label: 'JUMP' }],
    onPress(id) { unlockAudio(); if (id === 'jump' && mode === 'race') primary(); },
    onStep(dx) {
      if (uiActive() || !howto.hidden) menuNav(dx, 0);
      else if (mode === 'build') selectPiece(sel + dx);
    },
  });

  // A / Space / tap-the-jump-button: place a piece, or jump (the menus press their own buttons)
  function primary() {
    if (mode === 'race' && intro) { skipIntro(); return; }          // SPACE / A starts the race now
    if (mode === 'race' && watching()) { skipWatch(); return; }   // SPACE / A skips watching the others
    if (mode === 'build') addPiece();
    else if (mode === 'race' && !results && raceTime > 0) jumpQueued = true;
  }
  // after a race: story goes on to the next level, your own track races again
  function resultsPrimary() {
    if (raceKind === 'story' && storyLevel < LEVELS.length) startStory(storyLevel + 1);
    else if (raceKind === 'story') toLevels(storyLevel);
    else startRace();
  }

  window.addEventListener('keydown', (e) => {
    unlockAudio();
    if (e.repeat && !['ArrowLeft', 'ArrowRight'].includes(e.code)) { keys[e.code] = true; return; }
    keys[e.code] = true;
    const c = e.code;
    if (!howto.hidden || uiActive()) {
      if (c === 'ArrowLeft' || c === 'KeyA') menuNav(-1, 0);
      else if (c === 'ArrowRight' || c === 'KeyD') menuNav(1, 0);
      else if (c === 'ArrowUp' || c === 'KeyW') menuNav(0, -1);
      else if (c === 'ArrowDown' || c === 'KeyS') menuNav(0, 1);
      else if (c === 'Escape' || c === 'Backspace' || c === 'KeyB') menuBack();
      else if (c === 'KeyR' && mode === 'race') startRace();
      else if (c === 'Space' || c === 'Enter') {
        // a focused button presses itself; with nothing focused, focus the main one
        const f = document.activeElement;
        if (f && f.tagName === 'BUTTON' && navRoot() && navRoot().contains(f)) return;
        focusFirst();
      }
      else return;
    } else if (mode === 'build') {
      if (c === 'ArrowLeft' || c === 'KeyA') selectPiece(sel - 1);
      else if (c === 'ArrowRight' || c === 'KeyD') selectPiece(sel + 1);
      else if (c === 'Space' || c === 'Enter') primary();
      else if (c === 'Backspace' || c === 'Delete' || c === 'KeyZ') undoPiece();
      else if (c === 'KeyR' || c === 'KeyP') tryRace();
      else if (c === 'KeyQ') { buildYawTarget -= Math.PI / 2; sfxSelect(); }
      else if (c === 'KeyE') { buildYawTarget += Math.PI / 2; sfxSelect(); }
      else if (c === 'KeyS') surpriseTrack();
      else if (c === 'ArrowUp' || c === 'KeyW') pickWorld(-1);
      else if (c === 'ArrowDown' || c === 'KeyT') pickWorld(1);
      else if (c === 'Escape') toMenu();
      else return;
    } else {
      if (c === 'Space' || c === 'Enter') primary();
      else if (c === 'Escape' || c === 'Backspace' || c === 'KeyB') leaveRace();
      else if (!c.startsWith('Arrow')) return;
    }
    e.preventDefault();
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });
  window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

  function hudPoint(e) {
    const r = hud.getBoundingClientRect();
    return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
  }
  let hudButtons = [];
  // builder view controls: one finger (or the left mouse button) slides the view round the track,
  // two fingers twist to turn it, pinch to zoom and slide up/down to tilt; the right mouse button
  // (or shift + drag) turns and tilts; the wheel zooms
  const viewPtrs = new Map();
  let viewTurn = false, viewUsed = false;
  function viewDist() {
    const box = new THREE.Box3();
    shownLay.pieces.forEach((pl) => box.expandByPoint(new THREE.Vector3(pl.x * S, pl.level * LH, pl.z * S)));
    const size = box.getSize(new THREE.Vector3());
    return Math.max(30, Math.min(120, Math.max(size.x, size.z) * 0.9 + 16)) * buildZoomTarget;
  }
  function panView(dx, dy) {
    // screen pixels to world: the further away the camera, the further one drag goes
    const r = stage.getBoundingClientRect(), k = viewDist() * 1.5 / r.width;
    const fx = Math.sin(buildYaw), fz = Math.cos(buildYaw);
    // sideways the ground follows your finger; pulling down flies you forward (up flies back)
    buildPanTarget.x += (fz * dx + fx * dy / Math.sin(buildTilt)) * k;
    buildPanTarget.z += (-fx * dx + fz * dy / Math.sin(buildTilt)) * k;
    const lim = 260;
    buildPanTarget.x = Math.max(-lim, Math.min(lim, buildPanTarget.x));
    buildPanTarget.z = Math.max(-lim, Math.min(lim, buildPanTarget.z));
  }
  function turnView(dx, dy) {
    const r = stage.getBoundingClientRect();
    buildYawTarget -= dx / r.width * Math.PI * 1.6;
    buildTiltTarget = Math.max(0.3, Math.min(1.45, buildTiltTarget + dy / r.height * 2));
    buildYaw = buildYawTarget;   // turning by hand follows the finger right away
  }
  function zoomView(f) { buildZoomTarget = Math.max(0.35, Math.min(2.2, buildZoomTarget * f)); }
  stage.addEventListener('contextmenu', (e) => { if (mode === 'build') e.preventDefault(); });
  stage.addEventListener('wheel', (e) => {
    if (mode !== 'build' || uiActive()) return;
    e.preventDefault();
    zoomView(Math.exp(e.deltaY * 0.0015)); viewUsed = true;
  }, { passive: false });
  function viewDown(e) {
    viewPtrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    viewTurn = e.button === 2 || e.shiftKey;
    try { stage.setPointerCapture(e.pointerId); } catch (err) {}
  }
  stage.addEventListener('pointermove', (e) => {
    const p = viewPtrs.get(e.pointerId);
    if (!p || mode !== 'build') return;
    const pts = [...viewPtrs.values()];
    if (Math.abs(e.clientX - p.x) + Math.abs(e.clientY - p.y) > 2) viewUsed = true;
    if (pts.length >= 2) {
      // two fingers: the angle between them turns, the gap between them zooms, moving both tilts
      const [a, b] = pts, other = a === p ? b : a;
      const ang0 = Math.atan2(p.y - other.y, p.x - other.x), d0 = Math.hypot(p.x - other.x, p.y - other.y);
      const ang1 = Math.atan2(e.clientY - other.y, e.clientX - other.x), d1 = Math.hypot(e.clientX - other.x, e.clientY - other.y);
      let da = ang1 - ang0; if (da > Math.PI) da -= Math.PI * 2; if (da < -Math.PI) da += Math.PI * 2;
      buildYawTarget += da; buildYaw = buildYawTarget;
      if (d0 > 20 && d1 > 20) zoomView(d0 / d1);
      const r = stage.getBoundingClientRect();
      buildTiltTarget = Math.max(0.3, Math.min(1.45, buildTiltTarget + (e.clientY - p.y) / r.height));
    } else if (viewTurn) turnView(e.clientX - p.x, e.clientY - p.y);
    else panView(e.clientX - p.x, e.clientY - p.y);
    p.x = e.clientX; p.y = e.clientY;
  });
  const viewUp = (e) => { viewPtrs.delete(e.pointerId); };
  stage.addEventListener('pointerup', viewUp);
  stage.addEventListener('pointercancel', viewUp);
  stage.addEventListener('pointerdown', (e) => {
    unlockAudio();
    if (e.target.closest && e.target.closest('#ui .screen')) return;   // the menus handle their own taps
    const p = hudPoint(e);
    const btn = hudButtons.find((b) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h);
    if (btn) { btn.fn(); e.preventDefault(); return; }
    if (mode === 'race' && !results) {
      // no on-screen controls? drag anywhere to roll, quick tap to jump
      drag.id = e.pointerId; drag.x0 = e.clientX; drag.y0 = e.clientY; drag.x = drag.y = 0; drag.t0 = performance.now();
      try { stage.setPointerCapture(e.pointerId); } catch (err) {}
    } else if (mode === 'build' && !uiActive()) viewDown(e);
  });
  stage.addEventListener('pointermove', (e) => {
    if (e.pointerId !== drag.id) return;
    const r = stage.getBoundingClientRect(), scale = r.width / 8;
    drag.x = Math.max(-1, Math.min(1, (e.clientX - drag.x0) / scale));
    drag.y = Math.max(-1, Math.min(1, (e.clientY - drag.y0) / scale));
  });
  const endDrag = (e) => {
    if (e.pointerId !== drag.id) return;
    if (performance.now() - drag.t0 < 220 && Math.hypot(drag.x, drag.y) < 0.25) primary();
    drag.id = null; drag.x = drag.y = 0;
  };
  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', endDrag);
  document.addEventListener('pointerdown', (e) => {
    // taps outside the game (but not on links) count as the main button too
    if (mode !== 'race' || e.target.closest('a, button, #stage, .mt-layer, .howto, .mc-menu-back')) return;
    unlockAudio();
    primary();
  });

  function pollPad() {
    Pad360.poll();
    const B = Pad360.BTN;
    if (!howto.hidden) {
      if (Pad360.pressed(B.A) || Pad360.pressed(B.B) || Pad360.pressed(B.START)) closeHowto();
    } else if (uiActive()) {
      const dx = Pad360.dxPressed(), dy = Pad360.dyPressed();
      if (dx || dy) menuNav(dx, dy);
      if (Pad360.pressed(B.A) || Pad360.pressed(B.START)) pressFocused();
      if (Pad360.pressed(B.B) || Pad360.pressed(B.BACK)) menuBack();
    } else if (mode === 'build') {
      const dx = Pad360.dxPressed(), dy = Pad360.dyPressed();
      if (dx) selectPiece(sel + dx);
      if (dy) pickWorld(dy);
      if (Pad360.pressed(B.A)) primary();
      if (Pad360.pressed(B.B)) undoPiece();
      if (Pad360.pressed(B.X)) surpriseTrack();
      if (Pad360.pressed(B.Y) || Pad360.pressed(B.START)) tryRace();
      if (Pad360.pressed(B.LB)) { buildYawTarget -= Math.PI / 2; sfxSelect(); }
      if (Pad360.pressed(B.RB)) { buildYawTarget += Math.PI / 2; sfxSelect(); }
      if (Pad360.pressed(B.BACK)) toMenu();
    } else {
      if (Pad360.pressed(B.A)) primary();
      if (Pad360.pressed(B.B) || Pad360.pressed(B.BACK)) leaveRace();
    }
  }

  function setHint() {
    hintEl.textContent = {
      menu: 'ARROWS / STICK MOVE — SPACE / A CHOOSE — ESC / B BACK',
      marbles: 'TAP A MARBLE TO ROLL AS IT — TAP THE BOX TO TYPE YOUR NAME',
      levels: 'ARROWS PICK A LEVEL — SPACE / A PLAY — ESC / B BACK',
      build: 'LEFT/RIGHT PICK A PIECE — UP/DOWN CHANGE WORLD — SPACE / A ADDS IT — BACKSPACE / B UNDO — R / Y RACE! — ESC MENU',
      race: 'ARROWS / STICK ROLL — SPACE / A JUMP — ESC / B BACK',
    }[mode];
  }

  // ---------- HUD ----------
  function font(px) { return 'italic 900 ' + px + 'px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif'; }
  // a long name splits onto two lines: at a space near the middle, or just in half
  function nameLines(name) {
    name = String(name || '');
    if (name.length <= 11) return [name];
    const mid = name.length / 2;
    let cut = -1;
    for (let i = 0; i < name.length; i++) if (name[i] === ' ' && (cut < 0 || Math.abs(i - mid) < Math.abs(cut - mid))) cut = i;
    return cut > 0 ? [name.slice(0, cut), name.slice(cut + 1)] : [name.slice(0, Math.ceil(mid)), name.slice(Math.ceil(mid))];
  }
  // Outlined, glowing letters are slow to draw, so each bit of text is drawn once and kept as a little
  // picture, then stamped every frame after that. (textPix is emptied when the HUD changes size.)
  function text(str, x, y, px, color, align = 'left', glow) {
    str = String(str);
    const s = hud.width / W, key = str + '|' + px + '|' + color + '|' + (glow || '');
    let pic = textPix.get(key);
    if (!pic) {
      hctx.font = font(px);
      const pad = Math.ceil((glow ? 12 : 3) + px * 0.25), w = hctx.measureText(str).width;
      const c = document.createElement('canvas');
      c.width = Math.ceil((w + pad * 2) * s); c.height = Math.ceil((px * 1.4 + pad * 2) * s);
      const g = c.getContext('2d');
      g.scale(s, s);
      g.textBaseline = 'middle'; g.font = font(px);
      g.lineWidth = 2.5; g.lineJoin = 'round'; g.strokeStyle = 'rgba(6,8,30,0.75)';
      const my = c.height / s / 2;
      g.strokeText(str, pad, my);
      if (glow) { g.shadowColor = glow; g.shadowBlur = 8 * s; }
      g.fillStyle = color;
      g.fillText(str, pad, my);
      pic = { c, w, pad };
      if (textPix.size > 300) textPix.delete(textPix.keys().next().value);
    } else textPix.delete(key);
    textPix.set(key, pic);      // newest last, so the oldest unused one is dropped first
    const left = x - (align === 'center' ? pic.w / 2 : align === 'right' ? pic.w : 0) - pic.pad;
    // on whole screen pixels, so it stays sharp
    hctx.drawImage(pic.c, Math.round(left * s) / s, Math.round(y * s - pic.c.height / 2) / s, pic.c.width / s, pic.c.height / s);
  }
  // text() that steps its size down until it fits in maxW (never below 6px)
  function fitText(str, x, y, px, color, maxW) {
    hctx.font = font(px);
    while (px > 6 && hctx.measureText(str).width > maxW) hctx.font = font(px -= 0.5);
    text(str, x, y, px, color);
  }
  function roundRect(x, y, w, h, r) {
    hctx.beginPath();
    hctx.moveTo(x + r, y);
    hctx.arcTo(x + w, y, x + w, y + h, r);
    hctx.arcTo(x + w, y + h, x, y + h, r);
    hctx.arcTo(x, y + h, x, y, r);
    hctx.arcTo(x, y, x + w, y, r);
    hctx.closePath();
  }
  // a see-through panel, like the menus' glass
  function glass(x, y, w, h, r = 8) {
    roundRect(x, y, w, h, r);
    hctx.fillStyle = 'rgba(12,16,48,0.62)';
    hctx.fill();
    hctx.lineWidth = 1;
    hctx.strokeStyle = 'rgba(255,255,255,0.16)';
    hctx.stroke();
  }
  // color 'hot' is the big orange-pink main button; any other colour is a glass button with
  // a stripe of that colour down its left side
  function button(label, x, y, w, h, color, fn, big) {
    const hot = color === 'hot', r = Math.min(8, h / 2.5);
    roundRect(x, y, w, h, r);
    if (hot) {
      const gr = hctx.createLinearGradient(x, y, x + w, y + h);
      gr.addColorStop(0, '#ff7a3d'); gr.addColorStop(1, '#ff4fd8');
      hctx.fillStyle = gr;
      hctx.shadowColor = 'rgba(255,79,216,0.6)'; hctx.shadowBlur = 10;
    } else hctx.fillStyle = 'rgba(12,16,48,0.72)';
    hctx.fill();
    hctx.shadowBlur = 0;
    hctx.lineWidth = 1;
    hctx.strokeStyle = hot ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.2)';
    hctx.stroke();
    if (!hot) {
      hctx.save();
      roundRect(x, y, w, h, r); hctx.clip();
      hctx.fillStyle = color; hctx.fillRect(x, y, 3, h);
      hctx.restore();
    }
    text(label, x + w / 2 + (hot ? 0 : 1.5), y + h / 2 + 1, big ? 13 : 9, '#ffffff', 'center');
    hudButtons.push({ x, y, w, h, fn });
  }
  const hex = (n) => '#' + n.toString(16).padStart(6, '0');

  // Little top-down pictures of each piece for the picker cards.
  function drawIcon(type, cx, cy, s, g = hctx) {
    g.save();
    g.translate(cx, cy);
    g.lineCap = 'round';
    g.strokeStyle = '#fff';
    g.fillStyle = '#fff';
    g.lineWidth = s * 0.22;
    const lane = () => { g.beginPath(); g.moveTo(0, s * 0.5); g.lineTo(0, -s * 0.5); g.stroke(); };
    if (type === 'straight') lane();
    else if (type === 'left' || type === 'right') {
      const k = type === 'right' ? 1 : -1;
      g.beginPath(); g.arc(k * s * 0.5, s * 0.5, s * 0.5, k > 0 ? Math.PI : -Math.PI / 2, k > 0 ? Math.PI * 1.5 : 0); g.stroke();
      g.beginPath(); g.moveTo(k * s * 0.5, 0); g.lineTo(k * s * 0.3, -s * 0.15); g.moveTo(k * s * 0.5, 0); g.lineTo(k * s * 0.3, s * 0.15); g.stroke();
    } else if (type === 'down' || type === 'up') {
      g.beginPath(); g.moveTo(-s * 0.5, type === 'down' ? -s * 0.3 : s * 0.3); g.lineTo(s * 0.5, type === 'down' ? s * 0.3 : -s * 0.3); g.stroke();
      g.lineWidth = s * 0.1;
      g.beginPath(); g.moveTo(-s * 0.5, s * 0.45); g.lineTo(s * 0.5, s * 0.45); g.stroke();
    } else if (type === 'spinner') {
      g.globalAlpha = 0.4; lane(); g.globalAlpha = 1;
      g.strokeStyle = '#ff4a4a';
      g.save(); g.rotate(performance.now() / 600);
      g.beginPath(); g.moveTo(-s * 0.45, 0); g.lineTo(s * 0.45, 0); g.stroke(); g.restore();
      g.beginPath(); g.arc(0, 0, s * 0.1, 0, Math.PI * 2); g.fill();
    } else if (type === 'gates') {
      g.globalAlpha = 0.4; lane(); g.globalAlpha = 1;
      g.strokeStyle = '#ff4a4a';
      const o = Math.sin(performance.now() / 500) * s * 0.18;
      for (const [y, sgn] of [[-s * 0.22, 1], [s * 0.22, -1]]) {
        g.beginPath(); g.moveTo(-s * 0.5, y); g.lineTo(sgn * o - s * 0.16, y); g.moveTo(sgn * o + s * 0.16, y); g.lineTo(s * 0.5, y); g.stroke();
      }
    } else if (type === 'bumpers') {
      g.fillStyle = '#ff4a4a';
      for (const [x, y] of [[0, 0.3], [-0.3, 0], [0.3, 0], [0, -0.3]]) { g.beginPath(); g.arc(x * s, y * s, s * 0.12, 0, Math.PI * 2); g.fill(); }
    } else if (type === 'hammer') {
      const a = Math.sin(performance.now() / 400) * 0.6;
      g.save(); g.translate(0, -s * 0.45); g.rotate(a);
      g.lineWidth = s * 0.08; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, s * 0.7); g.stroke();
      g.fillStyle = '#ffd23f'; g.fillRect(-s * 0.25, s * 0.62, s * 0.5, s * 0.26);
      g.restore();
    } else if (type === 'boost') {
      for (const k of [0.25, -0.15]) {
        g.beginPath(); g.moveTo(-s * 0.35, (k + 0.15) * s); g.lineTo(0, (k - 0.15) * s); g.lineTo(s * 0.35, (k + 0.15) * s); g.stroke();
      }
    } else if (type === 'loop') {
      g.lineWidth = s * 0.15;
      g.beginPath(); g.arc(0, -s * 0.08, s * 0.3, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.moveTo(-s * 0.5, s * 0.3); g.lineTo(s * 0.5, s * 0.3); g.stroke();
    } else if (type === 'jump') {
      g.lineWidth = s * 0.15;
      g.beginPath(); g.moveTo(-s * 0.5, s * 0.15); g.lineTo(-s * 0.2, s * 0.15); g.lineTo(-s * 0.05, -s * 0.05); g.stroke();
      g.beginPath(); g.moveTo(s * 0.15, -s * 0.05); g.lineTo(s * 0.5, s * 0.4); g.stroke();
      g.lineWidth = s * 0.07; g.setLineDash([s * 0.08, s * 0.08]);
      g.beginPath(); g.moveTo(-s * 0.05, -s * 0.1); g.quadraticCurveTo(s * 0.1, -s * 0.5, s * 0.3, -s * 0.05); g.stroke();
      g.setLineDash([]);
    } else if (type === 'spiral') {
      g.lineWidth = s * 0.12;
      g.beginPath();
      for (let k = 0; k <= 40; k++) {
        const ang = k / 40 * Math.PI * 3.5, r = s * (0.45 - k / 40 * 0.33);
        const x = Math.cos(ang) * r, y = Math.sin(ang) * r;
        if (k === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.stroke();
      g.fillStyle = '#222'; g.beginPath(); g.arc(0, 0, s * 0.08, 0, Math.PI * 2); g.fill();
    } else if (type === 'tube') {
      g.lineWidth = s * 0.1;
      g.beginPath(); g.moveTo(-s * 0.5, -s * 0.4); g.quadraticCurveTo(0, -s * 0.4, s * 0.5, s * 0.15); g.stroke();
      g.beginPath(); g.moveTo(-s * 0.5, -s * 0.05); g.quadraticCurveTo(-s * 0.1, -s * 0.05, s * 0.4, s * 0.45); g.stroke();
      g.globalAlpha *= 0.6;
      for (const k of [-0.3, 0.05, 0.35]) { g.beginPath(); g.ellipse(k * s, (k * 0.6 - 0.1) * s, s * 0.08, s * 0.2, -0.5, 0, Math.PI * 2); g.stroke(); }
    } else if (type === 'trampoline') {
      g.lineWidth = s * 0.12;
      g.beginPath(); g.moveTo(-s * 0.45, s * 0.35); g.lineTo(-s * 0.05, s * 0.35); g.stroke();
      g.beginPath(); g.moveTo(s * 0.2, -s * 0.1); g.lineTo(s * 0.5, -s * 0.1); g.stroke();
      g.lineWidth = s * 0.07; g.setLineDash([s * 0.08, s * 0.07]);
      const hop = Math.abs(Math.sin(performance.now() / 300)) * s * 0.1;
      g.beginPath(); g.moveTo(-s * 0.25, s * 0.28); g.quadraticCurveTo(0, -s * 0.55 - hop, s * 0.35, -s * 0.18); g.stroke();
      g.setLineDash([]);
      g.fillStyle = '#222'; g.fillRect(-s * 0.4, s * 0.3, s * 0.3, s * 0.08);
    } else if (type === 'portal') {
      g.save(); g.rotate(performance.now() / 400);
      g.lineWidth = s * 0.07;
      for (let arm = 0; arm < 3; arm++) {
        g.beginPath();
        for (let k = 0; k <= 12; k++) {
          const ang = arm * Math.PI * 2 / 3 + k * 0.22, r = k / 12 * s * 0.38;
          if (k === 0) g.moveTo(Math.cos(ang) * r, Math.sin(ang) * r); else g.lineTo(Math.cos(ang) * r, Math.sin(ang) * r);
        }
        g.stroke();
      }
      g.restore();
      g.lineWidth = s * 0.12;
      g.beginPath(); g.arc(0, 0, s * 0.44, 0, Math.PI * 2); g.stroke();
    } else if (type === 'corkscrew') {
      g.lineWidth = s * 0.1;
      for (let k = 0; k < 3; k++) { g.beginPath(); g.ellipse(0, (k - 1) * s * 0.28, s * 0.38, s * 0.14, 0, 0, Math.PI * 2); g.stroke(); }
      g.lineWidth = s * 0.12; g.beginPath(); g.moveTo(0, -s * 0.5); g.lineTo(0, s * 0.5); g.stroke();
    } else if (type === 'halfpipe') {
      g.lineWidth = s * 0.14;
      g.beginPath(); g.moveTo(-s * 0.45, -s * 0.35); g.quadraticCurveTo(-s * 0.45, s * 0.35, 0, s * 0.35);
      g.quadraticCurveTo(s * 0.45, s * 0.35, s * 0.45, -s * 0.35); g.stroke();
      g.fillStyle = '#ffd400'; g.beginPath(); g.arc(s * 0.3, -s * 0.1, s * 0.1, 0, Math.PI * 2); g.fill();
    } else if (type === 'conveyor') {
      g.lineWidth = s * 0.14;
      g.beginPath(); g.moveTo(-s * 0.5, s * 0.35); g.lineTo(s * 0.5, -s * 0.25); g.stroke();
      g.strokeStyle = '#222'; g.lineWidth = s * 0.07;
      const o = (performance.now() / 600) % 1;
      for (const k of [-0.3, 0.05, 0.4]) {
        const x = (k + o * 0.35 - 0.1) * s, y = -x * 0.6 + s * 0.05;
        g.beginPath(); g.moveTo(x - s * 0.08, y + s * 0.02); g.lineTo(x + s * 0.02, y - s * 0.1); g.lineTo(x + s * 0.06, y + s * 0.06); g.stroke();
      }
    } else if (type === 'flippers') {
      const up = (performance.now() / 700) % 2 < 0.3 ? -0.5 : 0.45;
      g.lineWidth = s * 0.15;
      for (const k of [-1, 1]) {
        g.beginPath(); g.moveTo(k * s * 0.45, s * 0.1); g.lineTo(k * s * 0.45 - k * Math.cos(up) * s * 0.36, s * 0.1 + Math.sin(up) * s * 0.36); g.stroke();
      }
      g.fillStyle = '#ffd400'; g.beginPath(); g.arc(0, -s * 0.3, s * 0.1, 0, Math.PI * 2); g.fill();
    } else if (type === 'fan') {
      g.lineWidth = s * 0.08;
      g.beginPath(); g.arc(0, 0, s * 0.42, 0, Math.PI * 2); g.stroke();
      g.save(); g.rotate(performance.now() / 120);
      for (let k = 0; k < 4; k++) { g.rotate(Math.PI / 2); g.beginPath(); g.ellipse(0, -s * 0.2, s * 0.08, s * 0.18, 0, 0, Math.PI * 2); g.fill(); }
      g.restore();
    } else if (type === 'seesaw') {
      const t = Math.sin(performance.now() / 500) * 0.3;
      g.save(); g.rotate(t); g.lineWidth = s * 0.14;
      g.beginPath(); g.moveTo(-s * 0.48, 0); g.lineTo(s * 0.48, 0); g.stroke(); g.restore();
      g.beginPath(); g.moveTo(0, s * 0.05); g.lineTo(-s * 0.18, s * 0.42); g.lineTo(s * 0.18, s * 0.42); g.closePath(); g.fill();
    } else if (type === 'whirlpool') {
      // a bowl seen from above with a marble swirling in to the hole
      g.lineWidth = s * 0.07;
      g.beginPath(); g.arc(s * 0.06, -s * 0.02, s * 0.4, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.arc(s * 0.06, -s * 0.02, s * 0.1, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.moveTo(-s * 0.48, s * 0.48); g.quadraticCurveTo(-s * 0.4, s * 0.2, -s * 0.3, s * 0.05); g.stroke();
      const a = -performance.now() / 300, rr = s * (0.3 - 0.18 * ((performance.now() / 2400) % 1));
      g.fillStyle = '#ffd400'; g.beginPath(); g.arc(s * 0.06 + Math.cos(a) * rr, -s * 0.02 + Math.sin(a) * rr, s * 0.07, 0, Math.PI * 2); g.fill();
    } else if (type === 'elevator') {
      // a car going up and down a shaft, its rope over a wheel to a weight going the other way
      const k = (Math.sin(performance.now() / 600) + 1) / 2, cy = s * (0.3 - 0.55 * k);
      g.lineWidth = s * 0.06;
      g.beginPath(); g.arc(s * 0.12, -s * 0.42, s * 0.14, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.moveTo(-s * 0.02, -s * 0.42); g.lineTo(-s * 0.02, cy - s * 0.12);
      g.moveTo(s * 0.26, -s * 0.42); g.lineTo(s * 0.26, s * (-0.25 + 0.55 * k)); g.stroke();
      g.fillRect(-s * 0.3, cy - s * 0.12, s * 0.56, s * 0.24);
      g.fillRect(s * 0.18, s * (-0.25 + 0.55 * k), s * 0.16, s * 0.2);
      g.fillStyle = '#ffd400'; g.beginPath(); g.arc(-s * 0.02, cy - s * 0.02, s * 0.07, 0, Math.PI * 2); g.fill();
    } else if (type === 'drums') {
      const hit = Math.floor(performance.now() / 260) % 3;
      for (let k = 0; k < 3; k++) {
        const x = (k - 1) * s * 0.34, w = s * (k === 1 ? 0.3 : 0.24), y = s * 0.22 + (k === hit ? s * 0.03 : 0);
        g.fillStyle = ['#ff3b5c', '#ffc21a', '#3b82ff'][k];
        g.fillRect(x - w / 2, y, w, s * 0.22);
        g.fillStyle = '#fff6e6'; g.beginPath(); g.ellipse(x, y, w / 2, s * 0.06, 0, 0, Math.PI * 2); g.fill();
      }
      // a marble hopping drum to drum
      const t = (performance.now() / 780) % 1, bx = (t - 0.5) * s * 0.68, by = s * 0.14 - Math.sin(t * Math.PI * 2 % Math.PI) * s * 0.5;
      g.fillStyle = '#fff'; g.beginPath(); g.arc(bx, Math.min(by, s * 0.12), s * 0.08, 0, Math.PI * 2); g.fill();
    } else if (type === 'seals') {
      // a seal on its drum, bouncing a marble on its nose
      const el = (x, y, a, b, r, c) => { g.fillStyle = c; g.beginPath(); g.ellipse(x * s, y * s, a * s, b * s, r, 0, Math.PI * 2); g.fill(); };
      g.fillStyle = '#e0353a'; g.fillRect(-s * 0.36, s * 0.3, s * 0.72, s * 0.2);
      g.fillStyle = '#ffd23f'; g.fillRect(-s * 0.4, s * 0.27, s * 0.8, s * 0.06);
      el(-0.26, 0.2, 0.22, 0.07, 0.35, '#dbe7f5');
      el(0.02, 0.08, 0.17, 0.24, 0.25, '#dbe7f5');
      el(0.13, -0.13, 0.14, 0.12, -0.5, '#dbe7f5');
      el(0.22, -0.22, 0.06, 0.06, 0, '#15151a'); el(0.12, -0.14, 0.03, 0.03, 0, '#15151a');
      const t = (performance.now() / 700) % 1;
      el(0.24, -0.35 - t * (1 - t) * 0.7, 0.08, 0.08, 0, '#ffd400');
    } else if (type === 'xylophone') {
      const RB = ['#ff3b3b', '#ff8a1f', '#ffd60a', '#3ddc54', '#1fc8c8', '#3b82ff', '#6a4bff', '#c04bff'];
      const lit = Math.floor(performance.now() / 180) % 8;
      for (let k = 0; k < 8; k++) {
        const w = s * (0.92 - k * 0.05), y = s * 0.44 - k * s * 0.12;
        g.fillStyle = RB[k]; g.globalAlpha = k === lit ? 1 : 0.85;
        g.fillRect(-w / 2, y - s * 0.05, w, s * 0.09);
        if (k === lit) { g.fillStyle = '#fff'; g.globalAlpha = 0.6; g.fillRect(-w / 2, y - s * 0.05, w, s * 0.03); }
      }
      g.globalAlpha = 1;
    } else if (type === 'tiles') {
      const drop = ((performance.now() / 500) % 2) * s * 0.15;
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
        g.globalAlpha = i === 1 && j === 0 ? 0.5 : 1;
        g.fillRect((i - 1.5) * s * 0.3 + s * 0.02, (j - 1.5) * s * 0.3 + s * 0.02 + (i === 1 && j === 0 ? drop : 0), s * 0.26, s * 0.26);
      }
      g.globalAlpha = 1;
    } else if (type === 'plank') {
      g.lineWidth = s * 0.1;
      g.beginPath(); g.moveTo(0, s * 0.5); g.lineTo(0, -s * 0.5); g.stroke();
      g.globalAlpha = 0.35; g.setLineDash([s * 0.08, s * 0.08]);
      for (const k of [-1, 1]) { g.beginPath(); g.moveTo(k * s * 0.4, s * 0.5); g.lineTo(k * s * 0.4, -s * 0.5); g.stroke(); }
      g.setLineDash([]); g.globalAlpha = 1;
    } else if (type === 'fork') {
      g.lineWidth = s * 0.12;
      g.beginPath(); g.moveTo(0, s * 0.5); g.lineTo(0, s * 0.15); g.stroke();
      g.beginPath(); g.moveTo(0, s * 0.15); g.quadraticCurveTo(-s * 0.4, s * 0.05, -s * 0.3, -s * 0.5); g.stroke();
      g.strokeStyle = '#ff6b2c'; g.lineWidth = s * 0.08;
      g.beginPath(); g.moveTo(0, s * 0.15); g.lineTo(s * 0.3, -s * 0.5); g.stroke();
    } else if (type === 'cannon') {
      g.save(); g.translate(-s * 0.1, s * 0.15); g.rotate(-0.7);
      g.fillStyle = '#222'; g.fillRect(-s * 0.1, -s * 0.2, s * 0.62, s * 0.4);
      g.fillStyle = '#ffd23f'; g.fillRect(s * 0.44, -s * 0.24, s * 0.1, s * 0.48);
      g.restore();
      g.fillStyle = '#7a4a24'; g.beginPath(); g.arc(-s * 0.15, s * 0.28, s * 0.17, 0, Math.PI * 2); g.fill();
      const p = (performance.now() / 900) % 1;
      g.fillStyle = '#fff'; g.beginPath(); g.arc(s * (0.25 + p * 0.2), -s * (0.15 + p * 0.3), s * 0.08, 0, Math.PI * 2); g.fill();
    } else if (type === 'ice') {
      g.strokeStyle = '#3aa0ff';
      g.lineWidth = s * 0.09;
      for (let k = 0; k < 3; k++) {
        g.save(); g.rotate(k * Math.PI / 3);
        g.beginPath(); g.moveTo(0, -s * 0.45); g.lineTo(0, s * 0.45); g.stroke();
        for (const e of [-1, 1]) {
          g.beginPath(); g.moveTo(0, e * s * 0.28); g.lineTo(s * 0.13, e * s * 0.4); g.moveTo(0, e * s * 0.28); g.lineTo(-s * 0.13, e * s * 0.4); g.stroke();
        }
        g.restore();
      }
    }
    g.restore();
  }

  // a marble's picture, shaded to look round
  function drawSwatch(spec, cx, cy, r, locked, g = hctx) {
    g.save();
    g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.clip();
    g.imageSmoothingEnabled = true;
    g.drawImage(marbleTex(spec).image, cx - r * 2, cy - r, r * 4, r * 2);
    const shine = g.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r * 1.1);
    shine.addColorStop(0, 'rgba(255,255,255,0.55)'); shine.addColorStop(0.4, 'rgba(255,255,255,0)'); shine.addColorStop(1, 'rgba(0,0,0,0.35)');
    g.fillStyle = shine; g.fillRect(cx - r, cy - r, r * 2, r * 2);
    if (locked) { g.fillStyle = 'rgba(10,12,40,0.7)'; g.fillRect(cx - r, cy - r, r * 2, r * 2); }
    g.restore();
    if (locked) {
      // a little padlock
      g.strokeStyle = '#ffffff'; g.lineWidth = Math.max(2, r * 0.12);
      g.beginPath(); g.arc(cx, cy - 2, r * 0.28, Math.PI, 0); g.stroke();
      g.fillStyle = '#ffffff'; g.fillRect(cx - r * 0.38, cy - 2, r * 0.76, r * 0.55);
    }
  }

  function drawBuildHud() {
    const n = lay.pieces.length - 1;
    // (x 32, not 10: the ☰ menu button sits in the top-left corner)
    const best = save.best[save.track.join('.')];
    glass(28, 4, 150, best ? 46 : 34);
    text('BUILD YOUR MARBLE RUN', 36, 15, 11, '#ffffff');
    text('PIECES ' + n + '/' + MAX_PIECES + '   LEVEL ' + lay.next.level, 36, 30, 8, '#c3cbe8');
    if (best) text('BEST TIME ' + best.toFixed(2) + 's', 36, 42, 8, '#ffd23f');
    // how to look around, until they've had a go at it
    if (!viewUsed) {
      const hint = looksLikeTablet ? ['LOOK AROUND:', 'DRAG TO MOVE', '2 FINGERS: TURN', 'PINCH TO ZOOM'] : ['LOOK AROUND:', 'DRAG TO MOVE', 'RIGHT-DRAG: TURN', 'WHEEL TO ZOOM'];
      glass(W - 96, 80, 88, 46, 8);
      hint.forEach((l, k) => text(l, W - 52, 89 + k * 10, 7, k ? '#ffffff' : '#9fd8ff', 'center'));
    }

    button('RACE! ▶', W - 96, 8, 88, 30, 'hot', tryRace, true);
    // the world picker: tap to go to the next one
    text('WORLD', W - 52, 48, 7, '#c3cbe8', 'center');
    button(world.name + ' ▶', W - 96, 54, 88, 20, world.ui, () => pickWorld(1));
    button('UNDO', 8, 56, 66, 20, '#ffffff', undoPiece);
    button('SURPRISE!', 8, 80, 66, 20, '#ffe14f', surpriseTrack);
    button(clearArmed > 0 ? 'SURE?' : 'CLEAR', 8, 104, 66, 20, clearArmed > 0 ? '#ff7070' : '#ff9fbf', clearTrack);
    button('TURN \u21BB', 8, 128, 66, 20, '#9fd8ff', () => { buildYawTarget += Math.PI / 2; sfxSelect(); });
    if (viewMoved()) button('CENTRE VIEW', W - 96, 80, 88, 20, '#9fe8c0', () => { centreView(); sfxSelect(); });
    button('\u25C0 MENU', 8, 152, 66, 20, '#9fd8ff', toMenu);

    // The piece picker. Tabs along the bottom, one for each group of pieces; the open group's pieces show
    // as big cards with their names. Tap a card to see it (a see-through one appears at the end of
    // your run), tap it again or ADD to put it on. Left / right steps through every piece, group to group.
    const cur = PALETTE[sel];
    const curG = PIECE_GROUPS.find((g) => g.pieces.includes(cur));
    const TH = 15, TY = 192, tabGap = 3;
    hctx.font = font(7);
    const tws = PIECE_GROUPS.map((g) => hctx.measureText(g.name).width + 14);
    let tx = (W - (tws.reduce((a, b) => a + b, 0) + tabGap * (PIECE_GROUPS.length - 1))) / 2;
    PIECE_GROUPS.forEach((g, gi) => {
      const on = g === curG, w = tws[gi];
      roundRect(tx, TY, w, TH + (on ? 4 : 0), 6);
      hctx.fillStyle = on ? 'rgba(12,16,48,0.9)' : 'rgba(12,16,48,0.55)'; hctx.fill();
      hctx.lineWidth = on ? 1.5 : 1; hctx.strokeStyle = on ? g.color : 'rgba(255,255,255,0.18)'; hctx.stroke();
      text(g.name, tx + w / 2, TY + 8, 7, on ? g.color : '#c3cbe8', 'center');
      hudButtons.push({ x: tx, y: TY, w, h: TH, fn: () => {
        if (on) return;
        const last = groupSel[g.name];
        selectPiece(PALETTE.indexOf(last && g.pieces.includes(last) ? last : g.pieces[0]));
      } });
      tx += w + tabGap;
    });
    // the open group's cards
    const CW = 40, CG = 8, CY = TY + TH + 3, n2 = curG.pieces.length;
    const rowW = n2 * CW + (n2 - 1) * CG;
    glass(W / 2 - rowW / 2 - 8, CY - 2, rowW + 16, H - CY - 1, 8);
    curG.pieces.forEach((type, k) => {
      const i = PALETTE.indexOf(type), x = W / 2 - rowW / 2 + k * (CW + CG), y = CY + 2;
      const on = i === sel, ok = canAdd(lay, type);
      roundRect(x, y, CW, CW - 6, 7);
      hctx.fillStyle = hex(PIECES[type].color); hctx.globalAlpha = ok ? 0.95 : 0.4; hctx.fill(); hctx.globalAlpha = 1;
      hctx.lineWidth = on ? 3 : 1.5; hctx.strokeStyle = on ? '#ffe14f' : 'rgba(255,255,255,0.7)';
      if (on) { hctx.shadowColor = '#ffe14f'; hctx.shadowBlur = 10; }
      hctx.stroke(); hctx.shadowBlur = 0;
      hctx.globalAlpha = ok ? 1 : 0.45;
      drawIcon(type, x + CW / 2, y + (CW - 6) / 2, CW * 0.5);
      hctx.globalAlpha = 1;
      if (PIECES[type].len) text(PIECES[type].len + 'x', x + CW - 7, y + 6, 6, '#ffffff', 'center');
      if (!ok) text('NO ROOM', x + CW / 2, y + CW - 12, 5.5, '#ffffff', 'center', '#000');
      // the name under it (split onto two lines if it's long)
      const nm = PIECES[type].name, sp = nm.length > 9 ? nm.indexOf(' ') : -1;
      if (sp > 0) { text(nm.slice(0, sp), x + CW / 2, y + CW - 1, 5.5, on ? '#ffe14f' : '#ffffff', 'center'); text(nm.slice(sp + 1), x + CW / 2, y + CW + 5, 5.5, on ? '#ffe14f' : '#ffffff', 'center'); }
      else text(nm, x + CW / 2, y + CW + 1, 6, on ? '#ffe14f' : '#ffffff', 'center');
      hudButtons.push({ x, y, w: CW, h: CW + 6, fn: () => { if (sel === i) addPiece(); else selectPiece(i); } });
    });
    // little arrows either side step through every piece
    button('\u25C0', W / 2 - rowW / 2 - 30, CY + 10, 18, 26, '#ffffff', () => selectPiece(sel - 1));
    button('\u25B6', W / 2 + rowW / 2 + 12, CY + 10, 18, 26, '#ffffff', () => selectPiece(sel + 1));

    // what the chosen piece does, and a big ADD button
    const def = PIECES[cur], okCur = canAdd(lay, cur);
    const nameStr = def.name + (def.len ? '  (' + def.len + ' SPACES)' : '');
    // the tip wraps onto two lines if it's long, so the panel never runs into the side buttons
    hctx.font = font(8);
    const lines = [];
    for (const word of def.tip.split(' ')) {
      const tryL = lines.length ? lines[lines.length - 1] + ' ' + word : word;
      if (lines.length && hctx.measureText(tryL).width > 250) lines.push(word); else if (lines.length) lines[lines.length - 1] = tryL; else lines.push(word);
    }
    let tw = Math.max(...lines.map((l) => hctx.measureText(l).width));
    hctx.font = font(12); tw = Math.max(tw, hctx.measureText(nameStr).width);
    const AW = 62, PH = 20 + lines.length * 10, PY = 189 - PH, bx = W / 2 - (tw + 20 + 6 + AW) / 2;
    glass(bx, PY, tw + 20, PH, 10);
    text(nameStr, bx + 10 + tw / 2, PY + 11, 12, '#ffffff', 'center', curG.color);
    lines.forEach((l, k) => text(l, bx + 10 + tw / 2, PY + 24 + k * 10, 8, '#ffd23f', 'center'));
    const ax = bx + tw + 26;
    roundRect(ax, PY + PH - 32, AW, 32, 10);
    hctx.fillStyle = okCur ? '#22c55e' : 'rgba(120,120,140,0.7)';
    if (okCur) { hctx.shadowColor = 'rgba(34,197,94,0.7)'; hctx.shadowBlur = 10; }
    hctx.fill(); hctx.shadowBlur = 0;
    hctx.lineWidth = 1.5; hctx.strokeStyle = 'rgba(255,255,255,0.7)'; hctx.stroke();
    text(okCur ? '+ ADD' : 'NO ROOM', ax + AW / 2, PY + PH - 15, okCur ? 12 : 9, '#ffffff', 'center');
    hudButtons.push({ x: ax, y: PY + PH - 32, w: AW, h: 32, fn: addPiece });
  }

  function fmtTime(t) {
    t = Math.max(0, t);
    const m = Math.floor(t / 60), s = t - m * 60;
    return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
  }

  function drawRaceHud() {
    // name tags over the other marbles
    for (const m of marbles) {
      if (m === player || !m.mesh.visible || (results && results.shown)) continue;
      const p = tmpQ.copy(m.mesh.position).setY(m.mesh.position.y + 0.8).project(camera);
      if (p.z > 1 || Math.abs(p.x) > 1.1 || Math.abs(p.y) > 1.1) continue;
      const d = m.pos.distanceTo(camera.position);
      if (d > 30) continue;
      nameLines(m.rc.name).forEach((ln, i, all) => text(ln, (p.x + 1) / 2 * W, (1 - p.y) / 2 * H - (all.length - 1 - i) * 9, 8, m.rc.color, 'center'));
    }

    const place = marbles.slice().sort((a, b) => progressOf(b) - progressOf(a)).indexOf(player);
    glass(28, 4, 62, 38);
    text(fmtTime(player.finished ? player.finishTime : raceTime), 36, 15, 12, '#ffffff');
    text('★ ' + starsGot, 36, 32, 11, '#ffd23f');
    text(placeName(place), W / 2, 18, 22, ['#ffd23f', '#e0e6ff', '#ffb06b', '#ffffff'][place], 'center', '#000');
    button(raceKind === 'story' ? '\u25C0 LEVELS' : '\u25C0 BUILD', W - 74, 8, 66, 20, '#9fd8ff', leaveRace);
    if (raceKind === 'story') text('LEVEL ' + storyLevel + ': ' + LEVELS[storyLevel - 1].name, W - 10, 38, 8, '#ffffff', 'right');

    // progress bar with a dot for each marble
    const bx = 120, bw = 240, by = 40;
    glass(bx - 5, by - 5, bw + 10, 10, 5);
    const total = pieces.length - 0.5;
    for (const m of marbles.slice().reverse()) {
      const f = Math.min(1, (m.finished ? total : m.pieceIdx + m.t) / total);
      hctx.fillStyle = m.rc.color;
      hctx.beginPath(); hctx.arc(bx + f * bw, by, m === player ? 5 : 4, 0, Math.PI * 2); hctx.fill();
      if (m === player) { hctx.strokeStyle = '#fff'; hctx.lineWidth = 1.5; hctx.stroke(); }
    }

    if (intro) {
      const lv = raceKind === 'story' ? LEVELS[storyLevel - 1] : null;
      const a = Math.min(1, intro.t * 2, (INTRO_LEN - intro.t) * 2);
      hctx.globalAlpha = Math.max(0, a);
      text(lv ? 'LEVEL ' + storyLevel : 'YOUR MARBLE RUN', W / 2, H / 2 - 40, 12, '#ffffff', 'center', '#000');
      if (lv) text(lv.name, W / 2, H / 2 - 18, 26, '#ffd23f', 'center', '#ff4fd8');
      hctx.globalAlpha = 1;
      button('START ▶', W / 2 - 50, H - 46, 100, 30, 'hot', skipIntro, true);
    } else if (raceTime < 0) {
      const n = Math.ceil(-raceTime);
      const k = 1 + (n + raceTime) * 0.6;
      text(String(n), W / 2, H / 2, Math.round(48 * k), '#ffe14f', 'center', '#ffe14f');
    } else if (raceTime < 1) {
      text('GO!', W / 2, H / 2, 52, '#5dff8a', 'center', '#5dff8a');
    }

    if (player.finished && !(results && results.shown)) {
      if (watchM && watching()) {      // watching the others come in
        glass(W / 2 - 92, H - 34, 184, 24);
        text('WATCHING ' + watchM.rc.name + ' COME IN', W / 2, H - 22, 9, watchM.rc.color, 'center');
        button('SKIP ▶', W - 74, H - 32, 66, 20, '#ffd23f', skipWatch);
        text('YOU CAME ' + placeName(finishOrder.indexOf(player)).toUpperCase() + '!', W / 2, 62, 14, '#ffd23f', 'center', '#000');
      } else text('FINISHED!', W / 2, H / 2 - 20, 32, '#ffd23f', 'center', '#ff4fd8');
    }
  }

  let hudAt = 0, hudMode = null;
  function drawHud(now) {
    // the menus are HTML, so the HUD's see-through layer is switched off under them; the builder's
    // cards only wiggle a little, so 30 times a second is plenty for them
    const on = mode === 'build' || mode === 'race';
    if (mode !== hudMode) { hudMode = mode; hudAt = 0; hud.style.visibility = on ? '' : 'hidden'; }
    else if (!on || (mode === 'build' && LITE && now - hudAt < 30)) return;
    hudAt = now;
    hctx.clearRect(0, 0, W, H);
    hudButtons = [];
    if (mode === 'build') drawBuildHud();
    else if (mode === 'race') drawRaceHud();
    else return;    // the menus are HTML
    if (toastT > 0) {
      hctx.globalAlpha = Math.min(1, toastT * 2);
      hctx.font = font(11);
      const tw = hctx.measureText(toast).width;
      glass(W / 2 - tw / 2 - 12, 140, tw + 24, 22, 11);
      text(toast, W / 2, 151, 11, '#ffffff', 'center');
      hctx.globalAlpha = 1;
    }
  }

  // ---------- Resize ----------
  function resize() {
    const r = view.getBoundingClientRect();
    if (!r.width) return;
    renderer.setSize(r.width, r.height, false);
    camera.aspect = r.width / r.height;
    // on the level picker the track turns round on the right, beside the grid of levels
    if (mode === 'levels') camera.setViewOffset(r.width, r.height, -r.width * 0.22, 0, r.width, r.height);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    // the menus are a 16:9 box as big as the stage allows, with everything inside sized in em
    const sw = stage.clientWidth, sh = stage.clientHeight;
    const bw = Math.min(sw, sh * 16 / 9);
    ui.style.width = bw + 'px';
    ui.style.height = bw * 9 / 16 + 'px';
    hud.style.width = bw + 'px';             // the HUD keeps its 16:9 shape in the middle of a full-window view
    hud.style.height = bw * 9 / 16 + 'px';
    ui.style.fontSize = Math.max(8, Math.min(20, bw / 66)) + 'px';
  }
  if (window.ResizeObserver) new ResizeObserver(resize).observe(view);
  else window.addEventListener('resize', resize);
  resize();

  // ---------- Main loop ----------
  // Tablets aim for 60 frames a second: when frames run late the 3D picture is drawn with a few less
  // pixels (never below about two thirds each way), and sharpens up again when there's time to spare.
  // The HUD and menus always stay sharp.
  const SHARP = [1, 0.88, 0.77, 0.68];
  const tune = { lvl: 0, n: 0, ms: 0, skip: 60, late: 0, easy: 0, was: 0, wait: 8 };
  function setSharp(lvl) {
    tune.lvl = lvl; tune.skip = 20; tune.late = tune.easy = 0;
    renderer.setPixelRatio(FULL_RATIO * SHARP[lvl]);
  }
  function tuneQuality(ms) {
    if (ms > 200) { tune.skip = 30; tune.n = tune.ms = 0; return; }   // back from another tab, or building a track
    if (tune.skip > 0) { tune.skip--; tune.n = tune.ms = 0; return; }
    tune.ms += ms;
    if (++tune.n < 45) return;
    const avg = tune.ms / tune.n;
    tune.n = tune.ms = 0;
    if (tune.was) {           // did the last step down help? If not, pixels aren't the problem: put them back
      const was = tune.was;
      tune.was = 0;
      if (avg > was * 0.94) { setSharp(tune.lvl - 1); tune.late = -40; return; }
    }
    if (avg > 18.5) {
      tune.easy = 0;
      if (++tune.late >= 2 && tune.lvl < SHARP.length - 1) {
        if (tune.up) { tune.up = false; tune.wait = Math.min(80, tune.wait * 2); }   // sharpening was too much: wait longer before trying again
        setSharp(tune.lvl + 1); tune.was = avg;
      }
    } else {
      tune.late = Math.min(0, tune.late);
      if (++tune.easy >= tune.wait && tune.lvl > 0) { setSharp(tune.lvl - 1); tune.up = true; }
    }
  }

  let lastT = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - lastT) / 1000);
    if (LITE) tuneQuality(now - lastT);
    lastT = now;
    frame(dt, now);
    requestAnimationFrame(loop);
  }
  function frame(dt, now) {
    pollPad();
    // the stick and JUMP button only show while you're actually racing or building, not over menus
    const wantTouch = !uiActive() && howto.hidden && !attract;
    if (wantTouch !== touchShown) { touchShown = wantTouch; touch.show(wantTouch); }
    obstacleTime += dt;
    toastT -= dt;
    clearArmed -= dt;
    for (const pc of pieces) {
      for (const o of pc.obstacles) if (o !== pc.gate) o.update(obstacleTime, dt);
      if (pc.gate) pc.gate.update(obstacleTime, dt);
      for (const st of pc.stars) { st.spin += dt * 2.5; st.mesh.rotation.y = st.spin; }
    }
    boostTex.offset.y -= dt * 1.5;
    beltTex.offset.y -= dt * 1.1;
    TEX.portal.rotation = -obstacleTime * 2.5;
    for (const pc of pieces) if (pc.finishAnim) pc.finishAnim(obstacleTime);
    if (intro && mode === 'race' && !attract) {
      intro.t += dt;
      if (intro.t >= INTRO_LEN) { intro = null; stopDancing(); } else danceMarbles();          // sitting behind the marble now: on to 3, 2, 1
    } else if (mode === 'race' || attract) updateRace(dt);
    if (mode === 'marbles') drawShowroom(now);
    updateParticles(dt);
    updateCamera(dt);
    for (const fn of decorAnim) fn(dt, obstacleTime);
    renderer.render(scene, camera);
    drawHud(now);
  }

  // index.html#debug: test hooks for checking pieces by script
  if (location.hash === '#debug') window.mrDebug = {
    build(types) { lay = layout(types); rebuildTrack(true, lay); return pieces; },
    get pieces() { return pieces; }, marbles, player, stepMarble, spawnAt, toW, R, S, HW,
    set mode(v) { mode = v; }, get mode() { return mode; },
    race(types) { lay = layout(types); raceKind = 'custom'; startRace(); intro = null; stopDancing(); },
    frame(dt) { frame(dt, performance.now()); },
    world(id) { debugWorld = id; rebuildTrack(true, lay); },
    shot(px, py, pz, lx, ly, lz, fov) { if (fov) { camera.fov = fov; camera.updateProjectionMatrix(); } debugCam = px === undefined ? null : [new THREE.Vector3(px, py, pz), new THREE.Vector3(lx, ly, lz)]; if (debugCam) { camera.position.copy(debugCam[0]); camera.lookAt(debugCam[1]); } renderer.render(scene, camera); },
    get scene() { return scene; }, THREE, renderer, tune, tuneQuality, LITE, get path() { return path; }, get finishOrder() { return finishOrder; }, get raceTime() { return raceTime; },
  };
  uiReady = true;
  setMode('menu');
  startAttract();
  requestAnimationFrame(loop);
})();
