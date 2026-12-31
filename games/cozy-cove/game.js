// Cozy Cove -- a very casual 3D island town builder (three.js).
//
// The map is a 64 x 64 grid of cells. A cell is water or land (level 1 is ground, 2-4 are
// hills, up to 20 for mountains) and can hold one thing: a HOUSE (1-120 floors), a SPECIAL
// building, NATURE, a PATH, a RIVER (with or without a bridge), a BEACH, or -- on water -- a
// DOCK. There is nothing to win or lose: tap or drag to build, tap (or hold) to grow or change.
//
// Houses "join up": every house is built from a middle block plus a connector toward each
// neighbour that is at least as tall on that floor, and the roof is a fan of 8 triangles
// whose edge / corner points lift to ridge height where a neighbour continues the roof.
// So a row of houses gets one long ridge, an L gets a valley, and a big block gets a hip roof.
(function () {
  'use strict';

  const view = document.getElementById('view');
  const stage = document.getElementById('stage');
  const ui = document.getElementById('ui');

  // ---------- Sizes ----------
  let movie = null;        // the MOVIE camera's flight, while it plays
  const N = 64;            // cells per side
  const T = 2;             // one cell, world units
  const HALF = T / 2;
  const LANDH = 0.5;       // land top above the water
  const FH = 1.1;          // one house floor
  let RH = 0.9;            // roof height
  const INSET = 0.2;       // house walls sit this far inside the cell edge
  const B = HALF - INSET;
  const MAXH = 120;        // house floors -- hold a house to keep stacking
  const MAXLV = 20;        // land levels: 1 is ground, 2-4 hills (LAND tool), up to 20 (MOUNTAIN tool)
  const HILLLV = 4;
  const STEP = 0.9;        // height of one hill level
  const SEABED = -0.7;
  const NONE = 0, HOUSE = 1, NATURE = 2, PATH = 3, DOCK = 4, SPECIAL = 5, RIVER = 6, BEACH = 7;
  const DX = [1, 0, -1, 0], DZ = [0, 1, 0, -1];   // E, S, W, N
  const NATURE_N = 6, PATH_N = 3, DOCK_N = 3, SPECIAL_N = 4, BEACH_N = 5;
  const RIVER_DIP = 0.55, RIVER_DEPTH = 0.37;   // a river's channel is cut this deep; the water stands this high in it
  const BEACH_DIP = 0.28;                       // beaches sit a little lower, so they slope gently into the sea
  // Islands: as many as you like. 'cozyCove.islands' lists them (id, name, homes, a small
  // picture), each one's cells live under 'cozyCove.island.<id>', and 'cozyCove.current'
  // remembers which one is open. The old three slots ('cozyCove.save', 'save2', 'save3')
  // become the first islands the first time this runs.
  const INDEX_KEY = 'cozyCove.islands', CUR_KEY = 'cozyCove.current';
  const islandKey = (id) => 'cozyCove.island.' + id;
  let islands = [], curId = '';
  let styleN = 0, weather = 0;      // saved with each island

  // Island styles: the six wall / roof colours, the land and sea, how steep roofs are, and
  // which tree the NATURE tool starts on.
  const STYLES = [
    { name: 'COZY', walls: [0xfff1d0, 0xffc2d1, 0xbfe3ff, 0xc8f0d0, 0xffe27a, 0xdccbff], roofs: [0xd9623b, 0xb8405e, 0x3d5a98, 0x2f8f83, 0x9a5a34, 0x7a55c7],
      grass: 0x86cc62, grass2: 0xb2dc74, high: 0xcfe08a, sand: 0xf5e3aa, cliff: 0xc2a273, deep: 0x2f9fbe, water: 0x39bfd6, rh: 0.9, tree: 0, hi: 'HELLO!' },
    { name: 'CARIBBEAN', walls: [0x35d0c8, 0xff7f6e, 0xffd23f, 0x9be04a, 0xff8fc8, 0x5fb8ff], roofs: [0xffffff, 0xe84a4a, 0xf4f4f4, 0x2a8fd0, 0xe84a4a, 0xffffff],
      grass: 0x7fd65a, grass2: 0xc0e860, high: 0xd8ec80, sand: 0xfff6dc, cliff: 0xe0c898, deep: 0x1fb5c9, water: 0x2fd6d0, rh: 0.65, tree: 2, hi: 'HEY THERE!' },
    { name: 'HAWAIIAN', walls: [0xe6c79a, 0xb9814f, 0xf3e6c8, 0x6fb7a5, 0xd99a5b, 0xf0b6a0], roofs: [0x5f8f3a, 0xc9a45a, 0x7a5a36, 0x3f7a4a, 0xc9a45a, 0x8a3f2f],
      grass: 0x4fb04a, grass2: 0x79c94f, high: 0x9fd060, sand: 0xe8d6a8, cliff: 0x5a4a44, deep: 0x1f7fb5, water: 0x2a9fd6, rh: 1.15, tree: 2, hi: 'ALOHA!' },
    { name: 'NORTHEAST', walls: [0xf4f1ea, 0xa9aaa6, 0x4a5f7a, 0xa8433a, 0xcfd6da, 0xe8dcc0], roofs: [0x55595f, 0x3d4248, 0x6a6f75, 0x2f3338, 0x4a4f55, 0x7a4a3a],
      grass: 0x7fb26a, grass2: 0x9cc07a, high: 0xb6c890, sand: 0xd9cfbd, cliff: 0x8c8a86, deep: 0x2a6f9a, water: 0x3a8fb5, rh: 1.2, tree: 1, hi: 'AHOY!' },
  ];
  const WEATHERS = ['SUNNY', 'RAIN', 'AUTUMN', 'SNOW'];
  // Holidays come by themselves on their dates (or pick one in the menu): Halloween from
  // 15 to 31 October, Christmas 1 to 26 December, New Year on 31 December and 1 January.
  const HOLIDAYS = ['', 'halloween', 'christmas', 'newyear'];
  const HOLINAME = { '': 'NONE', halloween: 'HALLOWEEN', christmas: 'CHRISTMAS', newyear: 'NEW YEAR' };
  function autoHoliday() {
    const d = new Date(), m = d.getMonth() + 1, day = d.getDate();
    if (m === 10 && day >= 15) return 'halloween';
    if (m === 12 && day <= 26) return 'christmas';
    if ((m === 12 && day === 31) || (m === 1 && day === 1)) return 'newyear';
    return '';
  }
  let holidayPick = 'auto';
  try { holidayPick = localStorage.getItem('cozyCove.holiday') || 'auto'; } catch (e) { /* storage can be off */ }
  const holiday = () => (holidayPick === 'auto' ? autoHoliday() : holidayPick === 'off' ? '' : holidayPick);

  const land = new Uint8Array(N * N);
  const kind = new Uint8Array(N * N);
  const hgt = new Uint8Array(N * N);
  const col = new Uint8Array(N * N);
  const vr = new Uint8Array(N * N);
  const twn = new Uint8Array(N * N);       // which town a building belongs to (0: none) -- keeps names stable
  const objs = new Array(N * N).fill(null);
  const anim = new Array(N * N).fill(null);
  const landAnim = new Array(N * N).fill(null);
  let chimneys = new Map();              // (these two are swapped while a far island is drawn, see SAIL)

  let clock = 0;
  const cx = (i) => i % N, cz = (i) => (i / N) | 0;
  const inb = (x, z) => x >= 0 && z >= 0 && x < N && z < N;
  const wx = (x) => (x - N / 2 + 0.5) * T;
  const rnd = (i) => { const s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  const levelY = (lv) => (lv ? LANDH + (lv - 1) * STEP : SEABED);
  const visH = new Float32Array(N * N).fill(SEABED);   // the ground height on show (it eases toward groundY)
  // where the ground of cell i settles: its level, cut down for a river channel or a beach
  function groundY(i) {
    if (!land[i]) return SEABED;
    const y = levelY(land[i]);
    return kind[i] === RIVER ? y - riverDip(i) : kind[i] === BEACH ? y - BEACH_DIP : y;
  }
  // A river on ground-level land is at the sea's own level, so its water IS sea level: its channel
  // is cut deeper and it runs straight out into the sea. Higher up the water stands RIVER_DEPTH
  // deep in a RIVER_DIP channel. (Lava isn't sea water: it always stands up in its channel and
  // pours into the sea.)
  const seaRiver = (i) => land[i] === 1 && vr[i] !== 1;
  function riverDip(i) { return seaRiver(i) ? LANDH + 0.02 + RIVER_DEPTH : RIVER_DIP; }
  function riverTop(i) { return levelY(land[i]) - riverDip(i) + RIVER_DEPTH; }
  // a neighbouring house only joins up if it stands on ground of the same height
  const houseAt = (x, z, lv) => (inb(x, z) && kind[z * N + x] === HOUSE && land[z * N + x] === lv ? hgt[z * N + x] : 0);

  // ---------- Colours ----------
  const C = (hex) => new THREE.Color(hex);
  const WALLS = [0xfff1d0, 0xffc2d1, 0xbfe3ff, 0xc8f0d0, 0xffe27a, 0xdccbff];
  const ROOFS = [0xd9623b, 0xb8405e, 0x3d5a98, 0x2f8f83, 0x9a5a34, 0x7a55c7];
  const wallC = WALLS.map(C), roofC = ROOFS.map(C);
  const K = {
    door: C(0x8a5a36), wood: C(0xb98652), woodDark: C(0x8a5a36), stone: C(0xe2d2b0), stone2: C(0xcbb994),
    trunk: C(0x8a5a36), leaf: C(0x4fb04a), leaf2: C(0x7ccf5a), pine: C(0x2f8f5a), pine2: C(0x3fa56a),
    palm: C(0x5cc24a), pink: C(0xff9ec4), pink2: C(0xffc4dc), rock: C(0x9aa3ad), rock2: C(0xb9c1c9),
    white: C(0xffffff), red: C(0xe0503c), water: C(0x6fd3f0), chim: C(0xb5694a), sand: C(0xf2dc9b),
    yellow: C(0xffd84f), purple: C(0xa77bff), sail: C(0xfff8e8), hull: C(0xc0563c),
    dark: C(0x4a4038), orange: C(0xf29a3c), cream: C(0xfff1d0), cat: C(0x6a6660), sandC: C(0xe8cf8a), shell: C(0xffd9e0),
  };

  // ---------- Scene ----------
  const renderer = new THREE.WebGLRenderer({ canvas: view, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const SKY_DAY = C(0xa6e3ff), SKY_NIGHT = C(0x2a3470);
  scene.background = SKY_DAY.clone();
  scene.fog = new THREE.Fog(0xa6e3ff, 90, 230);

  const camera = new THREE.PerspectiveCamera(30, 16 / 9, 1, 1500);
  const cam = { yaw: Math.PI / 4, yawT: Math.PI / 4, el: 0.72, dist: 46, distT: 46, tx: 0, tz: 0, ty: 0.5 };

  const hemi = new THREE.HemisphereLight(0xffffff, 0x9fc78a, 1.5);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.2);
  sun.position.set(24, 40, 14);
  sun.castShadow = true;
  // the shadow box follows the camera and grows as you zoom out (see followCamera)
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -30; sun.shadow.camera.right = 30;
  sun.shadow.camera.top = 30; sun.shadow.camera.bottom = -30;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 320;
  sun.shadow.bias = -0.0015;
  scene.add(sun, sun.target);

  // ---------- Painted textures (made right here -- no image files) ----------
  // Tileable value noise, then a watercolour wash: soft blotches, darker lines where the
  // pigment pools at the edge of a blotch, and a little paper grain.
  function makeNoise(seed) {
    const tab = new Float32Array(4096);
    let r = seed * 7919 + 17;
    for (let n = 0; n < 4096; n++) { r = (r * 16807 + 11) % 2147483647; tab[n] = r / 2147483647; }
    return function (x, y, period) {
      const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
      const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
      const w = (a) => ((a % period) + period) % period;
      const h = (a, b) => tab[(w(a) * 64 + w(b) + period * 131) % 4096];
      const a = h(x0, y0), b = h(x0 + 1, y0), c = h(x0, y0 + 1), d = h(x0 + 1, y0 + 1);
      return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    };
  }
  function washCanvas(size, seed, paper) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const g = cv.getContext('2d'), img = g.createImageData(size, size), d = img.data;
    const n1 = makeNoise(seed), n2 = makeNoise(seed + 99);
    let r = seed * 31 + 5;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      r = (r * 16807 + 11) % 2147483647;
      const grain = r / 2147483647 - 0.5;
      let L, warm;
      if (paper) {
        const f = n1(u * 32, v * 32, 32) * 0.6 + n1(u * 64, v * 64, 64) * 0.4;
        L = 0.95 + (f - 0.5) * 0.09 + grain * 0.06; warm = 0.035;
      } else {
        const f = n1(u * 4, v * 4, 4) * 0.5 + n1(u * 8, v * 8, 8) * 0.27 + n1(u * 16, v * 16, 16) * 0.15 + n1(u * 32, v * 32, 32) * 0.08;
        const pool = n2(u * 6, v * 6, 6) * 0.65 + n2(u * 12, v * 12, 12) * 0.35;
        const edge = Math.max(0, 1 - Math.abs(pool - 0.5) / 0.028);
        L = 0.94 + (f - 0.5) * 0.42 - edge * 0.1 + grain * 0.05;
        warm = (n2(u * 3 + 5, v * 3 + 5, 3) - 0.5) * 0.1;
      }
      L = Math.max(0, Math.min(1, L));
      const o = (y * size + x) * 4;
      d[o] = 255 * Math.min(1, L * (1 + warm)); d[o + 1] = 255 * L; d[o + 2] = 255 * Math.min(1, L * (1 - warm)); d[o + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return cv;
  }
  function washTexture(seed) {
    const t = new THREE.CanvasTexture(washCanvas(256, seed));
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  const washTex = washTexture(7), waterTex = washTexture(23);
  waterTex.repeat.set(16, 16);
  // paper grain laid over the whole picture (a CSS layer that multiplies with the 3D view)
  const paperEl = document.getElementById('paper');
  if (paperEl) paperEl.style.backgroundImage = 'url(' + washCanvas(256, 3, true).toDataURL() + ')';

  const townMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, map: washTex });
  const lightsMat = new THREE.MeshBasicMaterial({ vertexColors: true });      // holiday lights shine by themselves
  const GLOW_DAY = C(0x4f76a6), GLOW_NIGHT = C(0xffd98a);
  const glowMat = new THREE.MeshLambertMaterial({ color: GLOW_DAY.clone(), emissive: 0xffb040, emissiveIntensity: 0 });

  // Water: a big low-poly sheet whose points bob up and down. It moves with the camera
  // (snapped to its own grid, so the waves don't swim) and reaches past the fog, however far
  // out you zoom.
  const WATER_DAY = C(0x39bfd6), WATER_NIGHT = C(0x2a62a0);
  const WSIZE = 1600, WSEGS = 128, WSEG = WSIZE / WSEGS;
  const waterGeo = new THREE.PlaneGeometry(WSIZE, WSIZE, WSEGS, WSEGS);
  waterGeo.rotateX(-Math.PI / 2);
  waterTex.repeat.set(WSIZE / 20, WSIZE / 20);
  const waterMat = new THREE.MeshLambertMaterial({ color: WATER_DAY.clone(), flatShading: true, map: waterTex, transparent: true, opacity: 0.74 });
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.receiveShadow = true;
  water.frustumCulled = false;
  scene.add(water);

  // Land: one smooth surface over the whole map, cut into 36 chunks so a change only redraws
  // the chunks round it. Each cell has a flat middle (so buildings sit level) and blends into
  // its neighbours across the cell edges -- rounded shores, soft hills -- and the higher the
  // ground gets, the straighter the slopes run, so mountains come to jagged peaks.
  const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpP = new THREE.Vector3(), tmpS = new THREE.Vector3();
  const mix01 = (v, a, b) => Math.max(0, Math.min(1, (v - a) / (b - a)));
  const OFF = [0, 0.15, 0.3, 1.0, 1.7, 1.85];     // grid lines inside one cell: packed round the edges, one in the middle
  const LPC = OFF.length;
  const TCELLS = N + 2;                           // one extra ring of sea, so the edge can slope away
  const CHK = 11, CHN = TCELLS / CHK;             // 66 cells = 6 x 6 chunks of 11
  const CV = CHK * LPC + 1;                       // vertices along one chunk side
  const lineAt = (n) => Math.floor(n / LPC) * T + OFF[n % LPC] - TCELLS * T / 2;
  const chunkIdx = (function () {
    const a = new Uint16Array((CV - 1) * (CV - 1) * 6);
    let k = 0;
    for (let r = 0; r < CV - 1; r++) for (let c = 0; c < CV - 1; c++) {
      const n = r * CV + c;
      a[k++] = n; a[k++] = n + CV; a[k++] = n + 1; a[k++] = n + 1; a[k++] = n + CV; a[k++] = n + CV + 1;
    }
    return new THREE.BufferAttribute(a, 1);
  })();
  const terrMat = new THREE.MeshLambertMaterial({ vertexColors: true, map: washTex });
  // Where the land meets the sea, worked out per pixel from its height so it shows just as well
  // on a sheer cliff as on a gentle shore: a band of lapping white foam at the waterline, darker
  // wet ground just above it, and ground under the water fading into the sea's colour. aSea is
  // 1 near the sea and 0 inland, so a river channel cut down to sea level stays plain ground.
  // the waves' timing at a point (same in the sea and on the sand, so the run-up matches each crest)
  const WAVE_PH = (v) => 'uTime * 0.22 + sin(' + v + '.x * 0.07) * 0.18 + sin(' + v + '.z * 0.06) * 0.18';
  const shoreU = { uTime: { value: 0 }, uDeep: { value: new THREE.Color(0x2f9fbe) } };
  terrMat.onBeforeCompile = function (sh) {
    Object.assign(sh.uniforms, shoreU);
    sh.vertexShader = 'attribute float aSea;\nvarying vec3 vShoreW;\nvarying float vSea;\n' + sh.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n  vShoreW = (modelMatrix * vec4(transformed, 1.0)).xyz;\n  vSea = aSea;');
    sh.fragmentShader = 'varying vec3 vShoreW;\nvarying float vSea;\nuniform float uTime;\nuniform vec3 uDeep;\n' +
      sh.fragmentShader.replace('#include <color_fragment>', [
        '#include <color_fragment>',
        '  float shY = vShoreW.y;',
        '  float lap = sin(vShoreW.x * 0.33 + uTime * 1.1) * 0.05 + sin(vShoreW.z * 0.27 + uTime * 0.8) * 0.05 - 0.02;',  // the waves' own height here
        "  float wph = " + WAVE_PH('vShoreW') + ";",
        '  float wt = fract(wph + 0.03);',
        '  lap += 0.09 * smoothstep(0.0, 0.14, wt) * (1.0 - smoothstep(0.14, 0.85, wt));',   // run-up as each wave lands
        '  float wob = sin(vShoreW.x * 2.3 + vShoreW.z * 1.7 + uTime * 1.6) * 0.025;',
        '  float sw = shY - lap;',                                                                // height above the water right now
        '  diffuseColor.rgb *= 1.0 - 0.22 * (1.0 - smoothstep(0.0, 0.32, sw)) * step(0.0, sw) * vSea;',      // wet ground
        '  diffuseColor.rgb = mix(diffuseColor.rgb, uDeep, smoothstep(0.0, -0.55, sw) * 0.85 * vSea);',        // under the water
        '  float foam = smoothstep(-0.07, -0.01, sw + wob) * (1.0 - smoothstep(0.05, 0.1, sw + wob));',
        '  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.97, 1.0, 1.0), foam * 0.85 * vSea);',
      ].join('\n'));
  };
  const chunks = [];
  for (let cb = 0; cb < CHN; cb++) for (let ca = 0; ca < CHN; ca++) {
    const pos = new Float32Array(CV * CV * 3), uv = new Float32Array(CV * CV * 2);
    for (let r = 0; r < CV; r++) for (let c = 0; c < CV; c++) {
      const n = r * CV + c, x = lineAt(ca * CHK * LPC + c), z = lineAt(cb * CHK * LPC + r);
      pos[n * 3] = x; pos[n * 3 + 2] = z;
      uv[n * 2] = x * 0.085; uv[n * 2 + 1] = z * 0.085;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(CV * CV * 3), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(CV * CV * 3), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('aSea', new THREE.BufferAttribute(new Float32Array(CV * CV), 1));
    geo.setIndex(chunkIdx);
    const mesh = new THREE.Mesh(geo, terrMat);
    mesh.receiveShadow = true; mesh.castShadow = true;
    scene.add(mesh);
    chunks.push({ geo: geo, mesh: mesh, dirty: true });
  }
  const seabed = new THREE.Mesh(new THREE.PlaneGeometry(WSIZE, WSIZE), new THREE.MeshLambertMaterial({ color: 0x2f9fbe }));
  seabed.rotation.x = -Math.PI / 2; seabed.position.y = SEABED - 0.02;
  scene.add(seabed);

  // The sea floor next to a hill or a mountain rises to a shallow shelf, so a cliff steps down
  // into shallow water instead of plunging straight to the bottom. (Plain level-1 shores keep
  // their gentle slope down to the seabed.)
  const SHELF = -0.24;
  function seaFloor(a, c) {
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const x = a + dx, z = c + dz;
      if (inb(x, z) && land[z * N + x] >= 2) return SHELF;
    }
    return SEABED;
  }
  const cellH = (a, c) => (!inb(a, c) ? seaFloor(a, c) : land[c * N + a] ? visH[c * N + a] : Math.max(visH[c * N + a], seaFloor(a, c)));
  const cellT = (a, c) => (inb(a, c) && land[c * N + a] ? groundY(c * N + a) : seaFloor(a, c));
  const MTN0 = levelY(HILLLV - 1), MTN1 = levelY(HILLLV + 2);
  // f: 0..1 between two cell middles. m = 0: flat middles with a soft S-slope between (hills);
  // m = 1: a straight line (mountain sides). m comes from the ground's height there, so it
  // changes smoothly and the surface never tears.
  function shape(f, m) {
    const k = 0.35 * (1 - m);
    const t = Math.max(0, Math.min(1, (f - k) / (1 - 2 * k)));
    const sm = t * t * (3 - 2 * t);
    return sm + (t - sm) * m;
  }
  function groundWith(h, x, z) {
    const gx = x / T + N / 2 - 0.5, gz = z / T + N / 2 - 0.5;
    const ix = Math.floor(gx), iz = Math.floor(gz), fx = gx - ix, fz = gz - iz;
    const h00 = h(ix, iz), h10 = h(ix + 1, iz), h01 = h(ix, iz + 1), h11 = h(ix + 1, iz + 1);
    const lin = (h00 + (h10 - h00) * fx) * (1 - fz) + (h01 + (h11 - h01) * fx) * fz;
    const m = mix01(lin, MTN0, MTN1);
    const sx = shape(fx, m), sz = shape(fz, m);
    return (h00 + (h10 - h00) * sx) * (1 - sz) + (h01 + (h11 - h01) * sx) * sz;
  }
  const groundAt = (x, z) => groundWith(cellH, x, z);
  const groundAtT = (x, z) => groundWith(cellT, x, z);    // where the ground will settle (rivers' falls use this)
  const TC = { deep: C(0x2f9fbe), sand: C(0xf5e3aa), grass: C(0x86cc62), grass2: C(0xb2dc74), high: C(0xcfe08a), cliff: C(0xc2a273),
    rock: C(0x9a948c), snow: C(0xf6f9fc) };
  const terrNoise = makeNoise(31);
  const tc = new THREE.Color();
  const ROCK0 = levelY(6), ROCK1 = levelY(9), SNOW0 = levelY(11), SNOW1 = levelY(13);
  // the ground's colour at a point (into tc); il: how level it is, 1 is flat
  function tintGround(x, y, z, il) {
    const blot = terrNoise((x + 200) * 0.28, (z + 200) * 0.28, 64);
    tc.copy(TC.grass).lerp(TC.grass2, blot).lerp(TC.high, mix01(y, LANDH + 0.2, LANDH + STEP * 3) * 0.8);
    if (y > LANDH - 0.1) tc.lerp(TC.cliff, mix01(0.93 - il, 0, 0.3) * 0.75);              // steep sides turn earthy
    if (y > ROCK0) tc.lerp(TC.rock, mix01(y, ROCK0, ROCK1) * (0.6 + blot * 0.35));          // bare rock up high
    if (y > SNOW0) tc.lerp(TC.snow, mix01(y + (blot - 0.5) * 1.2, SNOW0, SNOW1));             // snowy peaks
    if (y < 0.44) tc.lerp(TC.sand, 1 - mix01(y, 0.2, 0.44));                                // the beach
    if (y < -0.3) tc.lerp(TC.deep, 1 - mix01(y, SEABED + 0.02, -0.3));                       // ...which fades into the sea floor
  }
  // near the sea: any of the 2 x 2 cells round this point is water
  // (but not round a river cell: its bed is cut down near sea level and would foam too)
  function bySea(x, z) {
    const gx = Math.floor(x / T + N / 2 - 0.5), gz = Math.floor(z / T + N / 2 - 0.5);
    let wet = 0;
    for (let k = 0; k < 4; k++) {
      const a = gx + (k & 1), c = gz + (k >> 1);
      if (!inb(a, c) || !land[c * N + a]) wet = 1;
      else if (kind[c * N + a] === RIVER) return 0;
    }
    return wet;
  }
  function rebuildChunk(ch) {
    const geo = ch.geo, pos = geo.attributes.position.array, nor = geo.attributes.normal.array, colr = geo.attributes.color.array, sea = geo.attributes.aSea.array;
    const count = pos.length / 3, e = 0.12;
    let top = SEABED;
    for (let n = 0; n < count; n++) {
      const x = pos[n * 3], z = pos[n * 3 + 2];
      const y = groundAt(x, z);
      pos[n * 3 + 1] = y;
      if (y > top) top = y;
      // normals from the slope itself, so neighbouring chunks light up the same at their seam
      const hx = (groundAt(x + e, z) - groundAt(x - e, z)) / (2 * e), hz = (groundAt(x, z + e) - groundAt(x, z - e)) / (2 * e);
      const il = 1 / Math.sqrt(hx * hx + 1 + hz * hz);
      nor[n * 3] = -hx * il; nor[n * 3 + 1] = il; nor[n * 3 + 2] = -hz * il;
      tintGround(x, y, z, il);
      colr[n * 3] = tc.r; colr[n * 3 + 1] = tc.g; colr[n * 3 + 2] = tc.b;
      sea[n] = bySea(x, z);
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.normal.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
    geo.attributes.aSea.needsUpdate = true;
    geo.computeBoundingSphere();
    ch.mesh.visible = top > SEABED + 0.001;          // nothing but sea floor: the big seabed sheet is there already
    ch.dirty = false;
  }
  // cell i's height reaches one cell out, so the chunks round it redraw
  // (two cells out: a hill also lifts the sea floor round it, see seaFloor)
  function markTerrain(i) {
    const x = cx(i) + 1, z = cz(i) + 1;
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
      const a = x + dx, b = z + dz;
      if (a < 0 || b < 0 || a >= TCELLS || b >= TCELLS) continue;
      chunks[Math.floor(b / CHK) * CHN + Math.floor(a / CHK)].dirty = true;
    }
  }
  function rebuildTerrain() { chunks.forEach(rebuildChunk); shoreDirty = true; }
  function rebuildDirty() {
    for (let n = 0; n < chunks.length; n++) if (chunks[n].dirty) { rebuildChunk(chunks[n]); shoreDirty = true; }
  }

  // ---------- Waves rolling in to the shore ----------
  // A small map of how far each bit of sea is from the real shoreline (where the ground comes up
  // out of the water -- rounded, just like the land looks), redone whenever the land changes.
  // The sea reads it to draw lighter shallows and lines of white wave crests rolling in to the
  // beach. River cells count as land, so waves stop at a river mouth.
  const SH_S = 192, SH_O = -(N * T / 2 + 4), SH_W = N * T + 8, SH_MAX = 6;   // texels, world origin, world size, furthest distance kept
  const shoreData = new Uint8Array(SH_S * SH_S * 4).fill(255);
  const shoreTex = new THREE.DataTexture(shoreData, SH_S, SH_S, THREE.RGBAFormat);
  shoreTex.magFilter = shoreTex.minFilter = THREE.LinearFilter;
  shoreTex.wrapS = shoreTex.wrapT = THREE.ClampToEdgeWrapping;
  shoreTex.needsUpdate = true;
  const shoreDist = new Float32Array(SH_S * SH_S);
  let shoreDirty = true, shoreT = 0;
  function rebuildShore() {
    const px = SH_W / SH_S, D = shoreDist, BIG = 1e6;
    for (let r = 0; r < SH_S; r++) for (let c = 0; c < SH_S; c++) {
      const x = SH_O + (c + 0.5) * px, z = SH_O + (r + 0.5) * px;
      // the 2 x 2 cells round here: all sea is sea and all plain land is land, without asking
      const gx = Math.floor(x / T + N / 2 - 0.5), gz = Math.floor(z / T + N / 2 - 0.5);
      let nLand = 0, nRiver = 0;
      for (let k = 0; k < 4; k++) {
        const a = gx + (k & 1), b = gz + (k >> 1);
        if (inb(a, b) && land[b * N + a]) { nLand++; if (kind[b * N + a] === RIVER) nRiver++; }
      }
      let isLand;
      if (nRiver && nLand === 4) isLand = true;
      else if (!nLand) isLand = false;
      else if (nLand === 4) isLand = true;
      else {
        isLand = groundAt(x, z) > -0.02;
        if (!isLand && nRiver) {           // a river mouth: the river's own cell counts as land
          const a = Math.round(x / T + N / 2 - 0.5), b = Math.round(z / T + N / 2 - 0.5);
          isLand = inb(a, b) && kind[b * N + a] === RIVER;
        }
      }
      D[r * SH_S + c] = isLand ? 0 : BIG;
    }
    // two-pass chamfer distance (in texels)
    const s2 = Math.SQRT2;
    for (let r = 0; r < SH_S; r++) for (let c = 0; c < SH_S; c++) {
      const n = r * SH_S + c;
      let v = D[n];
      if (c > 0) v = Math.min(v, D[n - 1] + 1);
      if (r > 0) {
        v = Math.min(v, D[n - SH_S] + 1);
        if (c > 0) v = Math.min(v, D[n - SH_S - 1] + s2);
        if (c < SH_S - 1) v = Math.min(v, D[n - SH_S + 1] + s2);
      }
      D[n] = v;
    }
    for (let r = SH_S - 1; r >= 0; r--) for (let c = SH_S - 1; c >= 0; c--) {
      const n = r * SH_S + c;
      let v = D[n];
      if (c < SH_S - 1) v = Math.min(v, D[n + 1] + 1);
      if (r < SH_S - 1) {
        v = Math.min(v, D[n + SH_S] + 1);
        if (c < SH_S - 1) v = Math.min(v, D[n + SH_S + 1] + s2);
        if (c > 0) v = Math.min(v, D[n + SH_S - 1] + s2);
      }
      D[n] = v;
      const b = Math.min(255, Math.round(v * px / SH_MAX * 255));
      shoreData[n * 4] = shoreData[n * 4 + 1] = shoreData[n * 4 + 2] = shoreData[n * 4 + 3] = b;
    }
    // the map's own edge is stretched out over the rest of the sea: that is all deep water
    for (let k = 0; k < SH_S; k++) for (const n of [k, (SH_S - 1) * SH_S + k, k * SH_S, k * SH_S + SH_S - 1]) shoreData.fill(255, n * 4, n * 4 + 4);
    shoreTex.needsUpdate = true;
  }
  // (at most four times a second while the land is moving)
  function updateShore(dt) {
    shoreT -= dt;
    if (!shoreDirty || shoreT > 0) return;
    shoreDirty = false; shoreT = 0.25;
    rebuildShore();
  }
  const waveU = { uShore: { value: shoreTex }, uTime: { value: 0 }, uShallow: { value: new THREE.Color(0x8fe6e0) } };
  waterMat.onBeforeCompile = function (sh) {
    Object.assign(sh.uniforms, waveU);
    sh.vertexShader = 'varying vec3 vWaveW;\n' + sh.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n  vWaveW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = 'varying vec3 vWaveW;\nuniform sampler2D uShore;\nuniform float uTime;\nuniform vec3 uShallow;\n' +
      sh.fragmentShader.replace('#include <map_fragment>', [
        // Close up: the small wash. It repeats every 20 units, so from high up it fades out and the big
        // patches take over: the same wash, blurred, stretched very wide and laid twice at different
        // angles and sizes so no repeat shows. They drift slowly.
        '  vec3 fine = texture2D(map, vMapUv).rgb;',
        '  float high = smoothstep(45.0, 260.0, distance(cameraPosition, vWaveW));',
        '  diffuseColor.rgb *= mix(fine, vec3(0.84), high * 0.85);',
        '  vec2 mp = vWaveW.xz;',
        '  float big1 = texture2D(map, vec2(mp.x * 0.8 + mp.y * 0.6, mp.y * 0.8 - mp.x * 0.6) / 310.0 + uTime * 0.0007, 2.5).g;',
        '  float big2 = texture2D(map, vec2(mp.x * 0.5 - mp.y * 0.87, mp.y * 0.5 + mp.x * 0.87) / 127.0 - uTime * 0.0011, 2.5).g;',
        '  float macro = smoothstep(0.77, 0.92, big1 * 0.6 + big2 * 0.4);',
        '  diffuseColor.rgb *= mix(vec3(0.66, 0.78, 0.9), vec3(1.16, 1.14, 1.06), macro);',
        '  vec2 shUv = (vWaveW.xz - vec2(' + SH_O.toFixed(2) + ')) / ' + SH_W.toFixed(2) + ';',
        '  float shD = texture2D(uShore, shUv).r * ' + SH_MAX.toFixed(1) + ';',      // world units out from the shore
        '  float near = 1.0 - smoothstep(0.5, 5.0, shD);',
        '  diffuseColor.rgb = mix(diffuseColor.rgb, uShallow, (1.0 - smoothstep(0.0, 4.0, shD)) * 0.55);',   // lighter shallows
        // a steady set of waves rolling in, one after another, a little out of step along the coast
        "  float wph = " + WAVE_PH('vWaveW') + ";",
        '  float wv = fract(shD * 0.45 + wph);',                          // crests every ~2 units, always moving in
        '  float brkz = 1.0 - smoothstep(0.25, 1.6, shD);',               // where they topple over
        '  float wide = mix(0.1, 0.22, 1.0 - smoothstep(0.0, 4.0, shD)) + brkz * 0.12;',
        '  float crest = smoothstep(1.0 - wide, 0.97, wv) * (1.0 - smoothstep(0.97, 1.0, wv));',
        '  float swell = smoothstep(0.45, 1.0 - wide, wv) * (1.0 - smoothstep(0.97, 1.0, wv));',
        '  float trail = (1.0 - smoothstep(0.0, 0.2, wv)) * brkz;',      // churned foam left behind a broken wave
        '  float brk = 0.5 + 0.5 * sin(vWaveW.x * 0.45 + sin(vWaveW.z * 0.4 + uTime * 0.12) * 2.4 + vWaveW.z * 0.25);',
        '  float fade = near * smoothstep(0.0, 0.2, shD);',
        '  crest = max(crest * mix(0.3, 1.0, smoothstep(0.2, 0.55, brk)) * mix(0.75, 1.0, brkz), trail * 0.55 * smoothstep(0.15, 0.7, brk)) * fade;',
        '  diffuseColor.rgb = mix(diffuseColor.rgb, uShallow * 1.12, swell * fade * 0.35);',
        '  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.98, 1.0, 1.0), crest * 0.85);',
        // each wave that reaches the beach crashes into a sheet of white water that rushes up,
        // then thins into lacy foam and slides back before the next one lands
        '  float wt = fract(wph + 0.03);',
        '  float wup = smoothstep(0.0, 0.14, wt), wback = smoothstep(0.14, 0.85, wt);',
        '  float reach = 0.15 + 1.1 * wup * (1.0 - wback * 0.85);',
        '  float lace = smoothstep(0.35, 0.75, 0.5 + 0.5 * sin(vWaveW.x * 1.7 + vWaveW.z * 1.3 + shD * 6.0 + wt * 9.0));',
        '  float wash = (1.0 - smoothstep(reach * 0.55, reach, shD)) * smoothstep(0.0, 0.05, shD) * mix(1.0, 0.25 + 0.6 * lace, wback);',
        '  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.97, 1.0, 1.0), wash * 0.75);',
        '  diffuseColor.a = max(diffuseColor.a, max(crest * 0.95, wash * 0.85));',
      ].join('\n'));
  };
  // start the ground of cell i easing to where it should settle
  function aimLand(i) {
    const to = groundY(i);
    if (Math.abs(visH[i] - to) > 0.001) landAnim[i] = { from: visH[i], to: to, t: 0, dur: 0.45 };
  }

  // ---------- Geometry builder (flat-shaded, vertex-coloured triangles) ----------
  function Builder() { this.p = []; this.c = []; }
  Builder.prototype.tri = function (a, b, c, k) {
    this.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    for (let n = 0; n < 3; n++) this.c.push(k.r, k.g, k.b);
  };
  Builder.prototype.quad = function (a, b, c, d, k) { this.tri(a, b, c, k); this.tri(a, c, d, k); };
  Builder.prototype.box = function (x0, y0, z0, x1, y1, z1, k) {
    this.quad([x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], k);
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], k);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], k);
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], k);
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], k);
  };
  // a box given along direction d (a0..a1) and across it (p0..p1)
  Builder.prototype.dirBox = function (d, a0, a1, p0, p1, y0, y1, k) {
    const e = (d + 1) % 4;
    const xa = a0 * DX[d] + p0 * DX[e], xb = a1 * DX[d] + p1 * DX[e];
    const za = a0 * DZ[d] + p0 * DZ[e], zb = a1 * DZ[d] + p1 * DZ[e];
    this.box(Math.min(xa, xb), y0, Math.min(za, zb), Math.max(xa, xb), y1, Math.max(za, zb), k);
  };
  // an upright wall facing direction d, `dist` out from the middle, from p0 to p1 across
  Builder.prototype.wall = function (d, dist, p0, p1, y0, y1, k) {
    const e = (d + 1) % 4;
    const P = (p, y) => [dist * DX[d] + p * DX[e], y, dist * DZ[d] + p * DZ[e]];
    this.quad(P(p1, y0), P(p0, y0), P(p0, y1), P(p1, y1), k);
  };
  // a flat top: a0..a1 along d, b0..b1 along the next direction round
  Builder.prototype.top = function (d, a0, a1, b0, b1, y, k) {
    const e = (d + 1) % 4;
    const P = (a, b) => [a * DX[d] + b * DX[e], y, a * DZ[d] + b * DZ[e]];
    this.quad(P(a0, b0), P(a0, b1), P(a1, b1), P(a1, b0), k);
  };
  // any three.js geometry, moved by a matrix
  const _v = new THREE.Vector3();
  Builder.prototype.add = function (geo, m, k) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const pos = g.attributes.position;
    for (let n = 0; n < pos.count; n++) {
      _v.fromBufferAttribute(pos, n).applyMatrix4(m);
      this.p.push(_v.x, _v.y, _v.z);
      this.c.push(k.r, k.g, k.b);
    }
  };
  Builder.prototype.empty = function () { return this.p.length === 0; };
  // ox / oz shift the wash so no two buildings are painted quite the same
  Builder.prototype.build = function (ox, oz) {
    const g = new THREE.BufferGeometry(), p = this.p, uv = [];
    ox = ox || 0; oz = oz || 0;
    for (let n = 0; n < p.length; n += 9) {
      const ux = p[n + 3] - p[n], uy = p[n + 4] - p[n + 1], uz = p[n + 5] - p[n + 2];
      const vx = p[n + 6] - p[n], vy = p[n + 7] - p[n + 1], vz = p[n + 8] - p[n + 2];
      const nx = Math.abs(uy * vz - uz * vy), ny = Math.abs(uz * vx - ux * vz), nz = Math.abs(ux * vy - uy * vx);
      for (let k = 0; k < 9; k += 3) {
        const x = p[n + k] + ox, y = p[n + k + 1], z = p[n + k + 2] + oz;
        if (ny >= nx && ny >= nz) uv.push(x * 0.3, z * 0.3);
        else if (nx >= nz) uv.push(z * 0.3, y * 0.3);
        else uv.push(x * 0.3, y * 0.3);
      }
    }
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeVertexNormals();
    return g;
  };
  const _e = new THREE.Euler(), _q = new THREE.Quaternion();
  function M(x, y, z, sx, sy, sz, rx, ry, rz) {
    _q.setFromEuler(_e.set(rx || 0, ry || 0, rz || 0));
    return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), _q,
      new THREE.Vector3(sx === undefined ? 1 : sx, sy === undefined ? 1 : sy, sz === undefined ? 1 : sz));
  }
  const ICO = new THREE.IcosahedronGeometry(1, 0);
  const ICO1 = new THREE.IcosahedronGeometry(1, 1);
  const CYL = new THREE.CylinderGeometry(1, 1, 1, 7);
  const CONE = new THREE.ConeGeometry(1, 1, 7);

  // ---------- Houses ----------
  let plain = false;       // far away islands with very many floors leave out the trimmings
  function buildHouse(i, b, g, l) {
    const x = cx(i), z = cz(i), h = hgt[i], lv = land[i];
    const wc = wallC[col[i] % 6], rc = roofC[col[i] % 6];
    const hh = [], dg = [];
    for (let d = 0; d < 4; d++) {
      const e = (d + 1) % 4;
      hh[d] = houseAt(x + DX[d], z + DZ[d], lv);
      dg[d] = houseAt(x + DX[d] + DX[e], z + DZ[d] + DZ[e], lv);   // the corner between d and e
    }
    const seed = vr[i];
    let doorDir = -1;
    for (let n = 0; n < 4; n++) { const d = (seed + n) % 4; if (hh[d] === 0) { doorDir = d; break; } }
    // COZY: cottages. CARIBBEAN: shutters and a veranda. HAWAIIAN: on stilts round a deck, under
    // deep thatch. NORTHEAST: shingles, white corner boards, dormers and a big brick chimney.
    const sty = styleN % STYLES.length;
    const lift = sty === 2 ? 0.38 : 0;
    const shutter = plain ? null : sty === 1 ? K.white : sty === 3 ? K.dark : null;
    const shingle = wc.clone().multiplyScalar(0.86);
    const P = (d, a, q, y) => { const e = (d + 1) % 4; return [a * DX[d] + q * DX[e], y, a * DZ[d] + q * DZ[e]]; };
    if (lift) {                         // a deck on posts, shared with any houses next door
      b.box(-HALF + 0.02, lift - 0.09, -HALF + 0.02, HALF - 0.02, lift, HALF - 0.02, K.wood);
      [[-0.85, -0.85], [0.85, -0.85], [-0.85, 0.85], [0.85, 0.85]].forEach(function (q) {
        b.box(q[0] - 0.06, lv > HILLLV ? -1.9 : -0.5, q[1] - 0.06, q[0] + 0.06, lift - 0.09, q[1] + 0.06, K.woodDark);
      });
      if (doorDir >= 0) {
        b.dirBox(doorDir, HALF - 0.02, HALF + 0.2, -0.3, 0.3, lift * 0.45, lift * 0.45 + 0.06, K.wood);
        b.dirBox(doorDir, HALF + 0.2, HALF + 0.42, -0.3, 0.3, 0, 0.06, K.wood);
      }
    }

    for (let k = 0; k < h; k++) {
      // the ground floor's walls run down into the ground, so a house never floats over a slope
      const yf = k * FH + lift, y1 = yf + FH, y0 = k ? yf : lift ? lift : lv > HILLLV ? -1.9 : -0.45;
      const kc = k % 2 ? wc.clone().multiplyScalar(0.94) : wc;
      const c = [], f = [];
      for (let d = 0; d < 4; d++) c[d] = hh[d] > k;
      for (let d = 0; d < 4; d++) f[d] = c[d] && c[(d + 1) % 4] && dg[d] > k;
      for (let d = 0; d < 4; d++) {
        const e = (d + 1) % 4, p = (d + 3) % 4;
        if (!c[d]) {
          b.wall(d, B, -B, B, y0, y1, kc);
          if (sty === 3 && !plain) {   // shingle lines and white corner boards
            for (let q = 1; q < 4; q++) b.wall(d, B + 0.006, -B, B, yf + q * 0.27, yf + q * 0.27 + 0.025, shingle);
            b.wall(d, B + 0.012, -B, -B + 0.09, y0, y1, K.white);
            b.wall(d, B + 0.012, B - 0.09, B, y0, y1, K.white);
          }
          if (k === 0 && d === doorDir) {
            b.wall(d, B + 0.02, -0.2, 0.2, yf, yf + 0.7, K.door);
          } else if ((seed + k + d) % 3 === 0) {
            g.wall(d, B + 0.02, -0.5, -0.22, yf + 0.38, yf + 0.84, K.white);
            g.wall(d, B + 0.02, 0.22, 0.5, yf + 0.38, yf + 0.84, K.white);
            if (shutter) {
              b.wall(d, B + 0.025, -0.62, -0.5, yf + 0.36, yf + 0.86, shutter);
              b.wall(d, B + 0.025, 0.5, 0.62, yf + 0.36, yf + 0.86, shutter);
            }
          } else {
            g.wall(d, B + 0.02, -0.2, 0.2, yf + 0.38, yf + 0.84, K.white);
            if (shutter) {
              b.wall(d, B + 0.025, -0.33, -0.2, yf + 0.36, yf + 0.86, shutter);
              b.wall(d, B + 0.025, 0.2, 0.33, yf + 0.36, yf + 0.86, shutter);
            }
          }
          if (sty === 1 && k === 0 && d === doorDir) {     // the veranda: a little roof on posts, and a rail
            b.dirBox(d, B, B + 0.4, -0.78, 0.78, 0.92, 0.98, rc);
            b.dirBox(d, B + 0.34, B + 0.4, -0.78, -0.72, 0, 0.92, K.white);
            b.dirBox(d, B + 0.34, B + 0.4, 0.72, 0.78, 0, 0.92, K.white);
            b.dirBox(d, B + 0.34, B + 0.4, -0.78, -0.28, 0.3, 0.36, K.white);
            b.dirBox(d, B + 0.34, B + 0.4, 0.28, 0.78, 0.3, 0.36, K.white);
          }
        } else {
          if (!f[d]) b.wall(e, B, -HALF, -B, y0, y1, kc);
          if (!f[p]) b.wall(p, B, B, HALF, y0, y1, kc);
          if (k < h - 1 && !(hh[d] > k + 1)) b.top(d, B, HALF, -B, B, y1, kc);
        }
        if (f[d] && k < h - 1 && !(hh[d] > k + 1 && hh[e] > k + 1 && dg[d] > k + 1)) b.top(d, B, HALF, B, HALF, y1, kc);
      }
    }

    // Roof: middle, 4 edge points and 4 corner points. An edge point lifts to the ridge when
    // that neighbour is as tall or taller; a corner lifts when all three cells round it are.
    const yb = h * FH + lift;
    const eave = sty === 2 ? 0.2 : 0;            // thatch hangs out past the walls
    const mid = [], cor = [];
    let ridges = 0;
    for (let d = 0; d < 4; d++) {
      const e = (d + 1) % 4;
      const up = hh[d] >= h;
      if (up) ridges++;
      const out = HALF + (hh[d] > h ? INSET : up ? 0 : eave);
      mid[d] = [out * DX[d], yb + (up ? RH : 0) - (up ? 0 : eave * 0.6), out * DZ[d]];
      const cu = hh[d] >= h && hh[e] >= h && dg[d] >= h;
      const co = cu ? HALF : HALF + eave;
      cor[d] = [co * (DX[d] + DX[e]), yb + (cu ? RH : 0) - (cu ? 0 : eave * 0.6), co * (DZ[d] + DZ[e])];
    }
    const top = [0, yb + RH, 0];
    for (let d = 0; d < 4; d++) {
      const e = (d + 1) % 4;
      b.tri(top, cor[d], mid[d], rc);
      b.tri(top, mid[e], cor[d], rc);
    }
    if (sty === 2) {                   // a ragged thatch fringe under the open eaves
      const fr = rc.clone().multiplyScalar(0.78);
      for (let d = 0; d < 4; d++) {
        if (hh[d] >= h) continue;
        const e = (d + 1) % 4, a = mid[d], c0 = cor[(d + 3) % 4], c1 = cor[d];
        b.quad(c0, a, [a[0], a[1] - 0.16, a[2]], [c0[0], c0[1] - 0.16, c0[2]], fr);
        b.quad(a, c1, [c1[0], c1[1] - 0.16, c1[2]], [a[0], a[1] - 0.16, a[2]], fr);
        void e;
      }
      if (seed % 4 === 2 && doorDir >= 0) {        // a tiki torch by the steps
        const tp = P(doorDir, HALF + 0.3, 0.55, 0);
        b.box(tp[0] - 0.035, -0.3, tp[2] - 0.035, tp[0] + 0.035, 0.95, tp[2] + 0.035, K.woodDark);
        g.add(ICO, M(tp[0], 1.05, tp[2], 0.08, 0.13, 0.08), K.orange);
      }
    }
    if (sty === 3 && ridges === 0 && RH > 1) {     // dormer windows poking out of the roof
      for (let d = 0; d < 4; d++) {
        if (d === (seed + 1) % 4 || (h > 2 && d % 2)) continue;
        b.dirBox(d, 0.18, 0.6, -0.2, 0.2, yb + 0.06, yb + 0.5, wc);
        g.wall(d, 0.605, -0.11, 0.11, yb + 0.14, yb + 0.42, K.white);
        b.tri(P(d, 0.62, -0.25, yb + 0.5), P(d, 0.62, 0.25, yb + 0.5), P(d, 0.62, 0, yb + 0.74), rc);
        b.quad(P(d, 0.62, -0.25, yb + 0.5), P(d, 0.62, 0, yb + 0.74), P(d, 0.15, 0, yb + 0.74), P(d, 0.15, -0.25, yb + 0.5), rc);
        b.quad(P(d, 0.62, 0, yb + 0.74), P(d, 0.62, 0.25, yb + 0.5), P(d, 0.15, 0.25, yb + 0.5), P(d, 0.15, 0, yb + 0.74), rc);
      }
    }
    const hol = holiday();
    if (hol === 'halloween' && doorDir >= 0 && !plain) {     // a jack-o'-lantern by the door
      const pp = P(doorDir, B + 0.32, 0.45, lift);
      b.add(ICO1, M(pp[0], pp[1] + 0.14, pp[2], 0.17, 0.14, 0.17), K.orange);
      b.box(pp[0] - 0.02, pp[1] + 0.26, pp[2] - 0.02, pp[0] + 0.02, pp[1] + 0.34, pp[2] + 0.02, K.pine);
      const f0 = P(doorDir, B + 0.49, 0.45, lift);
      g.add(ICO, M(f0[0], f0[1] + 0.17, f0[2], 0.035, 0.035, 0.035), K.yellow);
      g.add(ICO, M(f0[0] + (DX[(doorDir + 1) % 4]) * 0.07, f0[1] + 0.17, f0[2] + DZ[(doorDir + 1) % 4] * 0.07, 0.035, 0.035, 0.035), K.yellow);
    }
    if (hol === 'christmas' && l) {      // strings of coloured lights along the open eaves, a wreath on the door
      const bulbs = [C(0xff4040), C(0x40e060), C(0xffd040), C(0x40a0ff)];
      for (let d = 0; d < 4; d++) {
        if (hh[d] >= h) continue;
        const c0 = cor[(d + 3) % 4], c1 = cor[d];
        for (let q = 0; q <= 8; q++) {
          const t = q / 8, px = c0[0] + (c1[0] - c0[0]) * t, py = c0[1] + (c1[1] - c0[1]) * t - 0.05, pz = c0[2] + (c1[2] - c0[2]) * t;
          l.add(ICO, M(px, py - (q % 2) * 0.04, pz, 0.045, 0.045, 0.045), bulbs[(q + d + seed) % 4]);
        }
      }
      if (doorDir >= 0) {
        const wp = P(doorDir, B + 0.04, 0, lift + 0.82);
        b.add(new THREE.TorusGeometry(0.11, 0.035, 5, 10), M(wp[0], wp[1], wp[2], 1, 1, 1, 0, doorDir % 2 ? 0 : Math.PI / 2, 0), K.pine);
        l.add(ICO, M(wp[0], wp[1] - 0.1, wp[2], 0.03, 0.03, 0.03), C(0xff4040));
      }
    }
    // a chimney on some roofs (smoke comes out of these) -- on every Northeast house
    if ((seed % 3 === 0 || sty === 3) && ridges < 4 && sty !== 2) {
      const cw = sty === 3 ? 0.17 : 0.12, cp = sty === 3 ? 0.0 : 0.4;
      b.box(cp - cw, yb + 0.2, cp - cw, cp + cw, yb + RH + (sty === 3 ? 0.35 : 0.2), cp + cw, K.chim);
      if (sty === 3) b.box(cp - cw - 0.03, yb + RH + 0.3, cp - cw - 0.03, cp + cw + 0.03, yb + RH + 0.38, cp + cw + 0.03, K.chim.clone().multiplyScalar(0.8));
      chimneys.set(i, [wx(x) + cp, levelY(land[i]) + yb + RH + (sty === 3 ? 0.45 : 0.3), wx(z) + cp]);
    }
    // now and then a cat sits on the roof
    if (seed % 7 === 1 && ridges < 4 && !(h >= 3 && ridges === 0)) {
      const cy = yb + RH - 0.03, kc2 = seed % 2 ? K.cat : K.orange;
      b.box(-0.14, cy, -0.06, 0.1, cy + 0.14, 0.06, kc2);
      b.box(0.06, cy + 0.1, -0.07, 0.2, cy + 0.24, 0.07, kc2);
      b.tri([0.08, cy + 0.24, -0.06], [0.12, cy + 0.24, -0.06], [0.1, cy + 0.31, -0.06], kc2);
      b.tri([0.08, cy + 0.24, 0.06], [0.12, cy + 0.24, 0.06], [0.1, cy + 0.31, 0.06], kc2);
      b.box(-0.2, cy + 0.08, -0.02, -0.14, cy + 0.26, 0.02, kc2);
    }
    // a flag on a tall tower standing on its own
    if (h >= 3 && ridges === 0) {
      b.box(-0.03, yb + RH - 0.1, -0.03, 0.03, yb + RH + 0.8, 0.03, K.woodDark);
      b.tri([0.03, yb + RH + 0.8, 0], [0.03, yb + RH + 0.45, 0], [0.55, yb + RH + 0.62, 0], rc);
    }
  }

  // ---------- Nature (shared geometry per variant) ----------
  const natureGeo = [];
  function makeNature(v) {
    const b = new Builder();
    if (v === 0 || v === 3) {            // round tree / blossom tree
      const a = v === 0 ? K.leaf : K.pink, a2 = v === 0 ? K.leaf2 : K.pink2;
      b.add(CYL, M(0, 0.35, 0, 0.13, 0.7, 0.13), K.trunk);
      b.add(ICO, M(0, 1.1, 0, 0.62, 0.58, 0.62), a);
      b.add(ICO, M(0.32, 1.5, 0.12, 0.4, 0.38, 0.4, 0.5, 0.4), a2);
      b.add(ICO, M(-0.3, 0.9, -0.2, 0.36, 0.34, 0.36, 0.2, 1), a2);
    } else if (v === 1) {                // pine
      b.add(CYL, M(0, 0.2, 0, 0.11, 0.4, 0.11), K.trunk);
      b.add(CONE, M(0, 0.8, 0, 0.62, 0.9, 0.62), K.pine);
      b.add(CONE, M(0, 1.35, 0, 0.47, 0.8, 0.47, 0, 0.4), K.pine2);
      b.add(CONE, M(0, 1.85, 0, 0.3, 0.7, 0.3, 0, 0.8), K.pine);
      if (holiday() === 'christmas') {
        [[0.45, 0.75, 0, K.red], [-0.3, 0.9, 0.3, K.yellow], [0.1, 1.3, -0.35, K.purple], [-0.25, 1.35, -0.1, K.red], [0.2, 1.75, 0.15, K.yellow]].forEach(function (q) {
          b.add(ICO, M(q[0], q[1], q[2], 0.07, 0.07, 0.07), q[3]);
        });
        b.add(ICO, M(0, 2.28, 0, 0.13, 0.13, 0.05), K.yellow);
      }
    } else if (v === 2) {                // palm
      b.add(CYL, M(0, 0.3, 0, 0.11, 0.6, 0.11, 0, 0, -0.12), K.wood);
      b.add(CYL, M(0.1, 0.85, 0, 0.1, 0.6, 0.1, 0, 0, -0.25), K.wood);
      b.add(CYL, M(0.27, 1.38, 0, 0.09, 0.6, 0.09, 0, 0, -0.35), K.wood);
      for (let n = 0; n < 6; n++) {
        const a = n * Math.PI / 3;
        b.add(ICO, M(0.38 + Math.cos(a) * 0.42, 1.62, -Math.sin(a) * 0.42, 0.52, 0.07, 0.2, 0, a, -0.35), n % 2 ? K.palm : K.pine2);
      }
      b.add(ICO, M(0.3, 1.55, 0.1, 0.09, 0.09, 0.09), K.trunk);
      b.add(ICO, M(0.45, 1.56, -0.06, 0.09, 0.09, 0.09), K.trunk);
    } else if (v === 4) {                // flowers
      const cs = [K.pink, K.yellow, K.white, K.purple, K.red];
      for (let n = 0; n < 9; n++) {
        const fx = (rnd(n * 7 + 1) - 0.5) * 1.4, fz = (rnd(n * 7 + 2) - 0.5) * 1.4, fh = 0.18 + rnd(n + 40) * 0.16;
        b.box(fx - 0.02, 0, fz - 0.02, fx + 0.02, fh, fz + 0.02, K.pine2);
        b.add(ICO, M(fx, fh + 0.06, fz, 0.11, 0.09, 0.11), cs[n % cs.length]);
      }
      b.add(ICO, M(0, 0.08, 0, 0.3, 0.16, 0.3), K.leaf2);
    } else {                             // rocks
      b.add(ICO, M(-0.1, 0.25, 0, 0.5, 0.36, 0.44, 0.3, 0.5), K.rock);
      b.add(ICO, M(0.42, 0.14, 0.3, 0.26, 0.2, 0.24, 0, 1.2), K.rock2);
      b.add(ICO, M(0.2, 0.1, -0.45, 0.16, 0.13, 0.16), K.rock);
    }
    return b.build();
  }
  for (let v = 0; v < NATURE_N; v++) natureGeo[v] = makeNature(v);

  // ---------- Paths and docks ----------
  function buildPath(i, b, g) {
    const x = cx(i), z = cz(i), v = vr[i] % PATH_N;
    b.box(-0.5, 0, -0.5, 0.5, 0.06, 0.5, K.stone);
    for (let d = 0; d < 4; d++) {
      const nx = x + DX[d], nz = z + DZ[d];
      if (!inb(nx, nz)) continue;
      const k = kind[nz * N + nx], up = land[nz * N + nx] - land[i];
      if (k === DOCK && land[i] === 1) b.dirBox(d, 0.5, HALF + 0.3, -0.42, 0.42, -0.2, 0.05, K.stone2);
      else if ((k === PATH || (k === RIVER && hgt[nz * N + nx])) && up === 0) b.dirBox(d, 0.5, HALF, -0.42, 0.42, 0, 0.05, K.stone2);
      else if (k === HOUSE && up === 0) b.dirBox(d, 0.5, HALF + INSET, -0.3, 0.3, 0, 0.05, K.stone2);
      else if ((k === PATH || k === HOUSE) && up === 1) {      // steps up to the next level
        b.dirBox(d, 0.5, 0.7, -0.36, 0.36, 0, 0.05, K.stone2);
        for (let n = 0; n < 5; n++) {
          b.dirBox(d, 0.7 + n * 0.16, n === 4 ? 1.55 : 0.86 + n * 0.16, -0.36, 0.36, -0.2, (n + 1) * STEP / 5 + 0.04, n % 2 ? K.stone : K.stone2);
        }
      }
    }
    if (v === 1) {            // street lamp
      b.box(-0.05, 0, -0.05, 0.05, 1.15, 0.05, K.woodDark);
      b.box(-0.14, 1.15, -0.14, 0.14, 1.2, 0.14, K.woodDark);
      g.add(ICO, M(0, 1.34, 0, 0.15, 0.15, 0.15), K.white);
      b.add(CONE, M(0, 1.53, 0, 0.2, 0.14, 0.2), K.woodDark);
    } else if (v === 2) {     // fountain
      b.add(CYL, M(0, 0.16, 0, 0.6, 0.26, 0.6), K.rock2);
      b.add(CYL, M(0, 0.3, 0, 0.5, 0.02, 0.5), K.water);
      b.add(CYL, M(0, 0.45, 0, 0.1, 0.5, 0.1), K.rock);
      b.add(ICO, M(0, 0.78, 0, 0.16, 0.12, 0.16), K.water);
    }
  }
  // a lighthouse stands where a pier ends, never across the way: when the pier grows past one,
  // it moves out to the new end; a lighthouse brush on a dock in the middle lays plain planks
  const dockLinks = (i) => [0, 1, 2, 3].filter((d) => dockLink(cx(i) + DX[d], cz(i) + DZ[d])).length;
  function dockLighthouses(i) {
    let moved = false;
    for (let d = 0; d < 4; d++) {
      const x = cx(i) + DX[d], z = cz(i) + DZ[d];
      if (!inb(x, z)) continue;
      const n = z * N + x;
      if (kind[n] === DOCK && vr[n] % DOCK_N === 2 && dockLinks(n) > 1) { snap(n); vr[n] = 0; moved = true; }
    }
    if (vr[i] % DOCK_N === 2 && dockLinks(i) > 1) vr[i] = 0;
    else if (moved && dockLinks(i) <= 1) vr[i] = 2;
  }
  function dockLink(x, z) { return inb(x, z) && (land[z * N + x] || kind[z * N + x] === DOCK); }
  function buildDock(i, b, g) {
    const x = cx(i), z = cz(i), v = vr[i] % DOCK_N;
    b.box(-0.72, 0.3, -0.72, 0.72, 0.42, 0.72, K.wood);
    for (let d = 0; d < 4; d++) {
      if (!dockLink(x + DX[d], z + DZ[d])) continue;
      // reach a little further toward land, whose shore now slopes away from the cell edge
      b.dirBox(d, 0.72, HALF + (land[(z + DZ[d]) * N + x + DX[d]] ? 0.4 : 0), -0.72, 0.72, 0.3, 0.42, K.wood);
    }
    const L = [0, 1, 2, 3].map((d) => dockLink(x + DX[d], z + DZ[d]));
    // docks joined in a square make one big platform: plank over the corner between them too
    for (let d = 0; d < 4; d++) {
      const e = (d + 1) % 4;
      if (!L[d] || !L[e] || !dockLink(x + DX[d] + DX[e], z + DZ[d] + DZ[e])) continue;
      const ax = DX[d] + DX[e], az = DZ[d] + DZ[e];
      b.box(Math.min(ax * 0.72, ax * HALF), 0.3, Math.min(az * 0.72, az * HALF), Math.max(ax * 0.72, ax * HALF), 0.42, Math.max(az * 0.72, az * HALF), K.wood);
    }
    for (let d = 0; d < 2 && v === 0; d++) {
      if (!(L[d] && L[d + 2] && !L[d + 1] && !L[(d + 3) % 4])) continue;
      for (let side = -1; side <= 1; side += 2) {            // hand rails down both open sides
        b.dirBox(d, -HALF, HALF, side * 0.66 - 0.04, side * 0.66 + 0.04, 0.78, 0.86, K.woodDark);
        for (let a = -0.75; a <= 0.76; a += 0.5) b.dirBox(d, a - 0.04, a + 0.04, side * 0.66 - 0.04, side * 0.66 + 0.04, 0.42, 0.8, K.woodDark);
      }
    }
    for (let n = 0; n < 4; n++) {
      const px = n & 1 ? 0.6 : -0.6, pz = n & 2 ? 0.6 : -0.6;
      b.box(px - 0.08, -0.7, pz - 0.08, px + 0.08, 0.52, pz + 0.08, K.woodDark);
    }
    if (v === 1) {            // crates and a barrel, pushed against an open edge so the way across stays clear
      let d = [0, 1, 2, 3].find((n) => !L[n]);
      const tight = d === undefined;            // in the middle of a platform: tuck them in a corner
      if (tight) d = 0;
      const e = (d + 1) % 4, q0 = tight ? 0.3 : -0.5;
      b.dirBox(d, 0.25, 0.7, q0, q0 + 0.42, 0.42, 0.86, K.stone2);
      b.dirBox(d, 0.32, 0.64, q0 + 0.06, q0 + 0.36, 0.86, 1.14, K.wood);
      if (!tight) { const bq = 0.32; b.add(CYL, M(0.5 * DX[d] + bq * DX[e], 0.66, 0.5 * DZ[d] + bq * DZ[e], 0.18, 0.48, 0.18), K.woodDark); }
    } else if (v === 2) {     // lighthouse
      b.add(CYL, M(0, 0.8, 0, 0.5, 0.76, 0.5), K.white);
      b.add(CYL, M(0, 1.5, 0, 0.44, 0.64, 0.44), K.red);
      b.add(CYL, M(0, 2.1, 0, 0.38, 0.56, 0.38), K.white);
      b.add(CYL, M(0, 2.42, 0, 0.5, 0.08, 0.5), K.woodDark);
      g.add(CYL, M(0, 2.66, 0, 0.26, 0.4, 0.26), K.white);
      b.add(CONE, M(0, 3.04, 0, 0.4, 0.36, 0.4), K.red);
    }
  }

  // ---------- Special buildings: shop, bakery, windmill, chapel ----------
  const TAPER = new THREE.CylinderGeometry(0.42, 0.62, 1, 8);
  const bladeGeo = (function () {
    const b = new Builder();
    const arm = new THREE.BoxGeometry(0.95, 0.07, 0.04); arm.translate(0.55, 0, 0);
    const sail = new THREE.BoxGeometry(0.7, 0.26, 0.02); sail.translate(0.66, 0.16, 0);
    for (let n = 0; n < 4; n++) {
      b.add(arm, M(0, 0, 0, 1, 1, 1, 0, 0, n * Math.PI / 2), K.woodDark);
      b.add(sail, M(0, 0, 0, 1, 1, 1, 0, 0, n * Math.PI / 2), K.cream);
    }
    return b.build();
  })();
  const spinners = new Set();
  function buildSpecial(i, b, g) {
    const v = vr[i] % SPECIAL_N, wc = wallC[col[i] % 6], rc = roofC[col[i] % 6];
    if (v <= 1) {                                    // shop / bakery: a striped awning out front
      const aw = v === 0 ? K.red : K.pink;
      b.box(-0.78, -0.45, -0.7, 0.78, 1.05, 0.7, wc);
      b.box(-0.88, 1.05, -0.8, 0.88, 1.2, 0.8, rc);
      for (let n = 0; n < 5; n++) {
        const x0 = -0.78 + n * 0.312, x1 = x0 + 0.312;
        b.quad([x0, 0.98, 0.7], [x0, 0.72, 1.12], [x1, 0.72, 1.12], [x1, 0.98, 0.7], n % 2 ? K.white : aw);
      }
      b.box(-0.16, 0, 0.7, 0.16, 0.64, 0.73, K.door);
      g.box(0.28, 0.24, 0.7, 0.64, 0.62, 0.73, K.white);
      g.box(-0.64, 0.24, 0.7, -0.28, 0.62, 0.73, K.white);
      b.box(-0.42, 1.2, -0.06, 0.42, 1.5, 0.06, aw);
      if (v === 1) {                                 // the bakery's oven chimney (it smokes) and a loaf for a sign
        b.box(0.4, 1.2, -0.6, 0.66, 1.75, -0.34, K.chim);
        chimneys.set(i, [wx(cx(i)) + 0.53, levelY(land[i]) + 1.85, wx(cz(i)) - 0.47]);
        b.add(ICO, M(0, 1.36, 0.08, 0.26, 0.11, 0.06), K.wood);
      }
    } else if (v === 2) {                            // windmill (its sails are a separate, turning mesh)
      b.add(TAPER, M(0, 0.85, 0, 1, 2.6, 1), K.white);
      b.add(CONE, M(0, 2.45, 0, 0.5, 0.6, 0.5), rc);
      b.box(-0.16, 0, 0.56, 0.16, 0.62, 0.62, K.door);
      g.box(-0.1, 1.1, 0.5, 0.1, 1.36, 0.54, K.white);
      b.box(-0.05, 1.95, 0.4, 0.05, 2.05, 0.7, K.woodDark);
    } else {                                         // chapel with a bell tower
      b.box(-0.6, -0.45, -0.85, 0.6, 1.0, 0.45, K.white);
      b.quad([-0.7, 1.0, -0.9], [-0.7, 1.0, 0.5], [0, 1.6, 0.5], [0, 1.6, -0.9], rc);
      b.quad([0.7, 1.0, 0.5], [0.7, 1.0, -0.9], [0, 1.6, -0.9], [0, 1.6, 0.5], rc);
      b.tri([-0.6, 1.0, -0.85], [0, 1.6, -0.85], [0.6, 1.0, -0.85], K.white);
      b.box(-0.32, -0.45, 0.35, 0.32, 2.05, 0.95, K.white);
      b.add(CONE, M(0, 2.5, 0.65, 0.46, 0.9, 0.46, 0, Math.PI / 7), rc);
      b.box(-0.03, 2.9, 0.62, 0.03, 3.3, 0.68, K.yellow);
      b.box(-0.13, 3.1, 0.62, 0.13, 3.16, 0.68, K.yellow);
      b.box(-0.14, 0, 0.95, 0.14, 0.62, 0.98, K.door);
      b.add(ICO, M(0, 1.62, 0.99, 0.11, 0.13, 0.06), K.yellow);
      g.box(0.6, 0.3, -0.6, 0.63, 0.8, -0.35, K.white);
      g.box(0.6, 0.3, -0.15, 0.63, 0.8, 0.1, K.white);
      g.box(-0.63, 0.3, -0.6, -0.6, 0.8, -0.35, K.white);
      g.box(-0.63, 0.3, -0.15, -0.6, 0.8, 0.1, K.white);
    }
  }

  // ---------- Rivers, waterfalls and river bridges ----------
  // A river cell is cut RIVER_DIP below its bank (see groundY) and filled with a flat sheet of
  // water. Where the next cell is lower -- more river, plain ground, or the sea -- the water
  // stops short of the edge and pours down a strip that follows the ground: a gentle outflow
  // into the sea at level 1, a proper waterfall off a hill or a mountain.
  const riverTex = waterTex.clone(); riverTex.repeat.set(1, 1); riverTex.needsUpdate = true;
  const riverMat = new THREE.MeshLambertMaterial({ color: WATER_DAY.clone(), map: riverTex, transparent: true, opacity: 0.86, side: THREE.DoubleSide });
  const fallTex = (function () {
    const cv = document.createElement('canvas');
    cv.width = 64; cv.height = 256;
    const g = cv.getContext('2d');
    g.fillStyle = '#7fd0ee'; g.fillRect(0, 0, 64, 256);
    for (let n = 0; n < 90; n++) {                       // soft white streaks running down
      const x = Math.random() * 64, y = Math.random() * 256, h = 30 + Math.random() * 90;
      g.fillStyle = 'rgba(235,250,255,' + (0.3 + Math.random() * 0.55) + ')';
      g.fillRect(x, y, 2 + Math.random() * 4, h);
      g.fillRect(x, y - 256, 2 + Math.random() * 4, h);
    }
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const fallMat = new THREE.MeshLambertMaterial({ color: 0xffffff, map: fallTex, transparent: true, opacity: 0.88, side: THREE.DoubleSide, emissive: 0x2a6f8a, emissiveIntensity: 0.25 });
  // Lava: a river can be water or lava (tap a river with the RIVER tool to switch it). Same
  // shape, but a glowing orange crust that creeps along slowly, and lavafalls instead of
  // waterfalls. It shines by itself, so it glows at night.
  function lavaCanvas(w, h, streaks) {
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const g = cv.getContext('2d');
    g.fillStyle = '#ff7a1c'; g.fillRect(0, 0, w, h);
    const blob = (x, y, r, c) => {                        // drawn 9 times so the picture tiles
      for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) {
        g.fillStyle = c; g.beginPath(); g.ellipse(x + ox * w, y + oy * h, r, streaks ? r * 3.5 : r * (0.6 + Math.random() * 0.6), 0, 0, 6.29); g.fill();
      }
    };
    for (let n = 0; n < 26; n++) blob(Math.random() * w, Math.random() * h, 3 + Math.random() * 9, 'rgba(255,214,90,0.55)');   // hot glow
    for (let n = 0; n < (streaks ? 26 : 40); n++) blob(Math.random() * w, Math.random() * h, 4 + Math.random() * 11, 'rgba(92,26,12,' + (0.55 + Math.random() * 0.35) + ')');   // dark crust
    for (let n = 0; n < 30; n++) blob(Math.random() * w, Math.random() * h, 1 + Math.random() * 2.5, 'rgba(255,240,150,0.9)');   // bright sparks
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  const lavaTex = lavaCanvas(128, 128, false), lavaFallTex = lavaCanvas(64, 256, true);
  lavaTex.repeat.set(0.35, 0.35);
  const lavaMat = new THREE.MeshLambertMaterial({ color: 0xffffff, map: lavaTex, emissive: 0xff5a14, emissiveIntensity: 0.55, emissiveMap: lavaTex, side: THREE.DoubleSide });
  const lavaFallMat = new THREE.MeshLambertMaterial({ color: 0xffffff, map: lavaFallTex, emissive: 0xff6a1a, emissiveIntensity: 0.7, emissiveMap: lavaFallTex, side: THREE.DoubleSide });
  const isLava = (i) => kind[i] === RIVER && vr[i] === 1;
  let fallSpots = new Map();          // cell -> where its falls land (spray comes up from there)
  // a strip of falling water: along d from a0 to a1, at heights y0 -> y1, halfw either side
  function FallBuilder() { this.p = []; this.uv = []; }
  FallBuilder.prototype.strip = function (d, a0, y0, a1, y1, hw, v0, v1) {
    const e = (d + 1) % 4;
    const P = (a, q, y) => [a * DX[d] + q * DX[e], y, a * DZ[d] + q * DZ[e]];
    const A = P(a0, -hw, y0), Bq = P(a0, hw, y0), Cq = P(a1, hw, y1), D = P(a1, -hw, y1);
    this.p.push(...A, ...Bq, ...Cq, ...A, ...Cq, ...D);
    this.uv.push(0, v0, 1, v0, 1, v1, 0, v0, 1, v1, 0, v1);
  };
  FallBuilder.prototype.build = function () {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.computeVertexNormals();
    return g;
  };
  // a piece of sloping river surface with its own texture coordinates (rapids, steep chutes)
  FallBuilder.prototype.tri = function (a, b, c, ta, tb, tc) {
    this.p.push(...a, ...b, ...c);
    this.uv.push(...ta, ...tb, ...tc);
  };
  const isRiver = (x, z) => inb(x, z) && kind[z * N + x] === RIVER;
  // a river cell runs on into a lower river cell next to it
  function riverRunsOn(i) {
    for (let d = 0; d < 4; d++) {
      const x = cx(i) + DX[d], z = cz(i) + DZ[d];
      if (isRiver(x, z) && land[z * N + x] < land[i]) return true;
    }
    return false;
  }
  // how far a river's water falls toward neighbour d: null (it doesn't), or the height it lands at.
  // Water flows on into the next river cell along the river surface (see riverSurf); it only pours
  // over the side where the river ends -- into the sea or onto lower ground.
  function edgeDrop(i, d) {
    const x = cx(i) + DX[d], z = cz(i) + DZ[d];
    if (isRiver(x, z)) return null;
    const seaLevel = seaRiver(i);                  // a sea-level river just flows on into the sea
    if (!inb(x, z)) return seaLevel ? null : { bot: 0, sea: true };
    const n = z * N + x;
    if (!land[n] || kind[n] === DOCK) return seaLevel ? null : { bot: 0, sea: true };   // out into the sea
    if (land[n] < land[i]) return { bot: groundY(n) + 0.04 };                     // spills onto lower ground
    return null;
  }
  // ...and at the end it pours out straight ahead (the side facing away from the river behind it),
  // not off every side -- so a river running along the shore doesn't leak into the sea all the way
  function riverDrop(i, d) {
    if (riverRunsOn(i)) return null;
    const dr = edgeDrop(i, d);
    if (!dr) return null;
    const behind = (k) => isRiver(cx(i) - DX[k], cz(i) - DZ[k]);
    let anyAhead = false, rivers = 0;
    for (let k = 0; k < 4; k++) {
      if (isRiver(cx(i) + DX[k], cz(i) + DZ[k])) rivers++;
      if (behind(k) && edgeDrop(i, k)) anyAhead = true;
    }
    if (!rivers) return dr;                        // a lone river cell spills wherever it can
    if (anyAhead) return behind(d) ? dr : null;
    return rivers === 1 ? dr : null;               // the very end, turned a corner: spill where it can
  }
  // The river's surface: one smooth sheet through all the river cells, so water runs flat along a
  // hill, slides down a mountain as rapids and pours over a step as a waterfall, with no gaps or
  // floating tiles. Only river cells count: a bank cell in the 2 x 2 round a point borrows the
  // level of the river cell beside it, so every cell works out the same height at a shared edge.
  const riverLv = (x, z) => riverTop(z * N + x);
  let fieldRR = 1;                     // how "inside the river" the last riverField point was (0..1)
  function riverField(px, pz) {
    const gx = px / T + N / 2 - 0.5, gz = pz / T + N / 2 - 0.5;
    const ix = Math.floor(gx), iz = Math.floor(gz), fx = gx - ix, fz = gz - iz;
    const r00 = isRiver(ix, iz), r10 = isRiver(ix + 1, iz), r01 = isRiver(ix, iz + 1), r11 = isRiver(ix + 1, iz + 1);
    let h00 = r00 ? riverLv(ix, iz) : NaN, h10 = r10 ? riverLv(ix + 1, iz) : NaN;
    let h01 = r01 ? riverLv(ix, iz + 1) : NaN, h11 = r11 ? riverLv(ix + 1, iz + 1) : NaN;
    const fill = (v, a, b, c) => (v === v ? v : a === a ? a : b === b ? b : c);
    const g00 = fill(h00, h01, h10, h11), g10 = fill(h10, h11, h00, h01), g01 = fill(h01, h00, h11, h10), g11 = fill(h11, h10, h01, h00);
    const lin = (g00 + (g10 - g00) * fx) * (1 - fz) + (g01 + (g11 - g01) * fx) * fz;
    const m = mix01(lin, MTN0, MTN1);
    const sx = shape(fx, m), sz = shape(fz, m);
    const bl = (a, b, c, d) => (a + (b - a) * sx) * (1 - sz) + (c + (d - c) * sx) * sz;
    fieldRR = bl(+r00, +r10, +r01, +r11);
    return bl(g00, g10, g01, g11);
  }
  // ...but where the ground falls away (across a mountainside, round a corner, over a peak) the
  // water settles down onto it instead of standing up in the air, and it thins out toward its
  // banks so it meets the ground there instead of ending in a ledge
  function riverBase(px, pz) {
    const y = riverField(px, pz);
    return Math.min(y, groundAtT(px, pz) + 0.02 + (RIVER_DEPTH - 0.02) * mix01(fieldRR, 0.5, 0.9));
  }
  // Where that water runs steeply downhill it's just a thin skin of rushing water hugging the
  // rock, not a thick slab.
  function riverSurf(px, pz) {
    const e = 0.15, b = riverBase(px, pz);
    const sl = Math.hypot(riverBase(px + e, pz) - riverBase(px - e, pz), riverBase(px, pz + e) - riverBase(px, pz - e)) / (2 * e);
    return Math.min(b, groundAtT(px, pz) + RIVER_DEPTH - (RIVER_DEPTH - 0.05) * mix01(sl, 0.15, 0.6));
  }
  // how steeply the river itself runs here (calm water or rapids), whatever the banks are doing
  function riverFlow(px, pz) {
    const e = 0.15;
    return Math.hypot(riverField(px + e, pz) - riverField(px - e, pz), riverField(px, pz + e) - riverField(px, pz - e)) / (2 * e);
  }
  // sample points across a cell, packed round the edges where hill steps bend
  let RSAMP = [-1, -0.9, -0.8, -0.7, -0.35, 0, 0.35, 0.7, 0.8, 0.9, 1];
  function riverSamples(lo, hi) {
    const a = [lo];
    RSAMP.forEach((s) => { if (s > lo + 0.02 && s < hi - 0.02) a.push(s); });
    a.push(hi);
    return a;
  }
  const isBridge = (i) => kind[i] === RIVER && hgt[i] > 0;
  function bridgeAxis(i) {             // 0: the bridge spans along x, 1: along z (across the river)
    let rx = 0, rz = 0;
    for (let d = 0; d < 4; d++) {
      const x = cx(i) + DX[d], z = cz(i) + DZ[d];
      if (inb(x, z) && kind[z * N + x] === RIVER) { if (d % 2) rz++; else rx++; }
    }
    return rx > rz ? 1 : 0;
  }
  const bridgeLift = (r) => 0.08 + 0.34 * (1 - Math.min(1, r / 1.12) * Math.min(1, r / 1.12));
  function buildRiver(i, b, w, f) {
    const x = cx(i), z = cz(i), bank = levelY(land[i]), top = riverTop(i) - bank;
    const drops = [0, 1, 2, 3].map((d) => riverDrop(i, d));
    // the sheet reaches the cell edge (it meets the next river cell there, or tucks under the
    // rising bank), and stops short where the water pours over a drop
    // ...and short of a bank that drops away (a cliff, the sea), so it doesn't run down the face
    const ex = drops.map(function (dr, d) {
      if (dr) return 0.62;
      const nx = x + DX[d], nz = z + DZ[d];
      if (isRiver(nx, nz)) return HALF;
      const sea = !inb(nx, nz) || !land[nz * N + nx] || kind[nz * N + nx] === DOCK;
      if (sea && seaRiver(i)) return HALF;        // meets the sea at the shore
      return sea || groundY(nz * N + nx) < groundY(i) ? 0.7 : HALF;
    });
    const px0 = wx(x), pz0 = wx(z);
    const xs = riverSamples(-ex[2], ex[0]), zs = riverSamples(-ex[3], ex[1]);
    const Y = xs.map((ax) => zs.map((az) => riverSurf(px0 + ax, pz0 + az) - bank));
    for (let a = 0; a < xs.length - 1; a++) for (let c = 0; c < zs.length - 1; c++) {
      const P = (p, q) => [xs[p], Y[p][q], zs[q]];
      const p00 = P(a, c), p10 = P(a + 1, c), p01 = P(a, c + 1), p11 = P(a + 1, c + 1);
      const gx = (p10[1] - p00[1] + p11[1] - p01[1]) / 2 / (xs[a + 1] - xs[a]);
      const gz = (p01[1] - p00[1] + p11[1] - p01[1]) / 2 / (zs[c + 1] - zs[c]);
      // calm water unless the river itself runs downhill here (or it pours down a really steep bit)
      if (riverFlow(px0 + (xs[a] + xs[a + 1]) / 2, pz0 + (zs[c] + zs[c + 1]) / 2) < 0.3 && Math.hypot(gx, gz) < 0.6) { w.quad(p00, p01, p11, p10, K.water); continue; }
      // sloping water: streaks run downhill (the texture scrolls down with height)
      const U = (p) => [(Math.abs(gx) > Math.abs(gz) ? p[2] + pz0 : p[0] + px0) * 0.5, -(p[1] + bank) * 1.3];
      f.tri(p00, p01, p11, U(p00), U(p01), U(p11));
      f.tri(p00, p11, p10, U(p00), U(p11), U(p10));
    }
    const spots = [], lava = isLava(i);
    // spray where the river pours down a hill step into the next river cell (embers off lava)
    for (let d = 0; d < 4; d++) {
      const nx = x + DX[d], nz = z + DZ[d];
      if (!isRiver(nx, nz) || land[nz * N + nx] >= land[i]) continue;
      const lv = riverLv(nx, nz);
      if (bank + top - lv > 0.6 && levelY(land[i]) < MTN0) spots.push([px0 + DX[d] * 1.25, lv + 0.05, pz0 + DZ[d] * 1.25, bank + top - lv, lava ? 1 : 0]);
    }
    drops.forEach(function (dr, d) {
      if (!dr) return;
      const px0 = wx(x), pz0 = wx(z), pts = [];
      for (let k = 0; k <= 12; k++) {
        const a = 0.62 + k * 0.07;
        const gy = groundAtT(px0 + a * DX[d], pz0 + a * DZ[d]);
        pts.push([a, Math.min(bank + top, Math.max(dr.bot, gy + RIVER_DEPTH)) - bank]);
      }
      let vlen = 0, landA = -1;
      for (let k = 0; k < pts.length - 1; k++) {
        const seg = Math.hypot(pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1]);
        f.strip(d, pts[k][0], pts[k][1], pts[k + 1][0], pts[k + 1][1], 0.62, vlen * 0.7, (vlen + seg) * 0.7);
        vlen += seg;
        if (landA < 0 && pts[k + 1][1] <= dr.bot - bank + 0.02) landA = pts[k + 1][0];
      }
      if (bank + top - dr.bot > 0.35 || (lava && dr.sea)) {     // (lava into the sea always steams)
        const a = landA < 0 ? 1.4 : landA;
        spots.push([px0 + a * DX[d], dr.bot + 0.05, pz0 + a * DZ[d], bank + top - dr.bot, lava ? (dr.sea ? 2 : 1) : 0]);
      }
    });
    if (spots.length) fallSpots.set(i, spots);
    if (hgt[i]) {                      // an arched stone bridge across the channel
      const sd = bridgeAxis(i);
      for (let k = 0; k < 10; k++) {
        const a0 = -1.12 + k * 0.224, a1 = a0 + 0.224, y = bridgeLift(Math.abs((a0 + a1) / 2));
        b.dirBox(sd, a0, a1, -0.48, 0.48, y - 0.16, y, k % 2 ? K.stone : K.stone2);
        b.dirBox(sd, a0, a1, 0.4, 0.5, y, y + 0.22, K.stone2);
        b.dirBox(sd, a0, a1, -0.5, -0.4, y, y + 0.22, K.stone2);
      }
    }
  }

  // ---------- Beaches: sand, and tap again for something to put on it ----------
  function buildBeach(i, b) {
    const v = vr[i] % BEACH_N, cc = [K.red, K.yellow, K.purple, K.pink, K.orange][Math.floor(rnd(i + 3) * 5)];
    if (v === 1) {                     // beach umbrella and a towel
      b.box(-0.03, 0, -0.03, 0.03, 1.15, 0.03, K.white);
      for (let n = 0; n < 8; n++) {
        const a0 = n * Math.PI / 4, a1 = a0 + Math.PI / 4;
        b.tri([0, 1.4, 0], [Math.cos(a0) * 0.75, 1.08, Math.sin(a0) * 0.75], [Math.cos(a1) * 0.75, 1.08, Math.sin(a1) * 0.75], n % 2 ? K.white : cc);
      }
      b.box(0.12, 0.01, -0.28, 0.82, 0.03, 0.12, cc);
      b.box(0.12, 0.031, -0.28, 0.82, 0.04, -0.2, K.white);
    } else if (v === 2) {              // sandcastle
      b.box(-0.36, 0, -0.36, 0.36, 0.28, 0.36, K.sandC);
      for (let n = 0; n < 4; n++) {
        const px = n & 1 ? 0.3 : -0.3, pz = n & 2 ? 0.3 : -0.3;
        b.add(CYL, M(px, 0.25, pz, 0.13, 0.5, 0.13), K.sandC);
        b.add(CONE, M(px, 0.58, pz, 0.15, 0.18, 0.15), K.sandC);
      }
      b.box(-0.1, 0, 0.36, 0.1, 0.18, 0.37, K.dark);
      b.box(-0.01, 0.66, 0.29, 0.01, 0.98, 0.31, K.woodDark);
      b.tri([0.01, 0.98, 0.3], [0.01, 0.84, 0.3], [0.24, 0.91, 0.3], cc);
    } else if (v === 3) {              // starfish and shells
      for (let n = 0; n < 5; n++) {
        const a = n * Math.PI * 2 / 5;
        b.add(CYL, M(Math.cos(a) * 0.12 - 0.3, 0.02, Math.sin(a) * 0.12 + 0.2, 0.05, 0.04, 0.14, 0, -a, Math.PI / 2), K.orange);
      }
      [[0.35, -0.2, K.shell], [0.1, -0.45, K.white], [0.5, 0.3, K.shell], [-0.45, -0.35, K.white]].forEach(function (q) {
        b.add(ICO, M(q[0], 0.04, q[1], 0.09, 0.05, 0.07), q[2]);
      });
    } else if (v === 4) {              // deck chair and a cooler
      b.quad([-0.3, 0.2, -0.25], [-0.3, 0.2, 0.25], [0.35, 0.2, 0.25], [0.35, 0.2, -0.25], cc);
      b.quad([0.35, 0.2, -0.25], [0.35, 0.2, 0.25], [0.62, 0.62, 0.25], [0.62, 0.62, -0.25], cc);
      [[-0.28, -0.22], [-0.28, 0.22], [0.33, -0.22], [0.33, 0.22]].forEach(function (q) {
        b.box(q[0] - 0.02, 0, q[1] - 0.02, q[0] + 0.02, 0.2, q[1] + 0.02, K.woodDark);
      });
      b.box(-0.7, 0, -0.15, -0.4, 0.24, 0.15, K.white);
      b.box(-0.7, 0.24, -0.15, -0.4, 0.3, 0.15, K.red);
    } else {                           // just sand, and a shell or two
      b.add(ICO, M(0.3, 0.03, -0.25, 0.07, 0.04, 0.06), K.shell);
      b.add(ICO, M(-0.35, 0.03, 0.3, 0.06, 0.035, 0.05), K.white);
    }
  }

  // ---------- Cell visuals ----------
  function refresh(i) {
    const old = objs[i];
    if (old) {
      scene.remove(old);
      if (old.userData.own) old.geometry.dispose();
      old.children.forEach(function (c) { if (!c.userData.shared) c.geometry.dispose(); });
      objs[i] = null;
    }
    chimneys.delete(i);
    spinners.delete(i);
    fallSpots.delete(i);
    const k = kind[i];
    if (k === NONE) return;
    let mesh;
    if (k === NATURE) {
      mesh = new THREE.Mesh(natureGeo[vr[i] % NATURE_N], townMat);
      mesh.rotation.y = rnd(i + 5) * 6.28;
      mesh.userData.size = 0.85 + rnd(i + 9) * 0.3;
    } else {
      const b = new Builder(), g = new Builder(), w = new Builder(), f = new FallBuilder(), l = new Builder();
      if (k === HOUSE) buildHouse(i, b, g, l);
      else if (k === PATH) buildPath(i, b, g);
      else if (k === SPECIAL) buildSpecial(i, b, g);
      else if (k === RIVER) buildRiver(i, b, w, f);
      else if (k === BEACH) buildBeach(i, b);
      else buildDock(i, b, g);
      mesh = new THREE.Mesh(b.build(wx(cx(i)), wx(cz(i))), townMat);
      mesh.userData.own = true;
      if (!g.empty()) mesh.add(new THREE.Mesh(g.build(), glowMat));
      if (!w.empty()) mesh.add(new THREE.Mesh(w.build(wx(cx(i)), wx(cz(i))), isLava(i) ? lavaMat : riverMat));
      if (!l.empty()) mesh.add(new THREE.Mesh(l.build(), lightsMat));
      if (f.p.length) { const fm = new THREE.Mesh(f.build(), isLava(i) ? lavaFallMat : fallMat); fm.receiveShadow = true; mesh.add(fm); }
      if (k === SPECIAL && vr[i] % SPECIAL_N === 2) {
        const blades = new THREE.Mesh(bladeGeo, townMat);
        blades.userData.shared = true;
        blades.position.set(0, 2.0, 0.72);
        blades.castShadow = true;
        mesh.add(blades);
        mesh.userData.spin = blades;
        spinners.add(i);
      }
    }
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.position.set(wx(cx(i)), cellBaseY(i), wx(cz(i)));
    scene.add(mesh);
    objs[i] = mesh;
    poseCell(i);
  }
  // what a cell's mesh stands on: the water for a dock, the bank for a river, else the ground
  const cellBaseY = (i) => (kind[i] === DOCK ? 0 : kind[i] === RIVER ? visH[i] + riverDip(i) : visH[i]);
  function poseCell(i) {
    const o = objs[i];
    if (!o) return;
    o.position.y = cellBaseY(i);
    const base = o.userData.size || 1;
    const a = anim[i];
    let sy = 1, sxz = 1;
    if (a) {
      const e = a.t / a.dur;
      if (e <= 0) { sy = sxz = 0.0001; }
      else if (a.type === 0) {                 // pop up out of the ground with an overshoot
        const u = e - 1;
        sy = 1 + 3.2 * u * u * u + 2.2 * u * u;
        const u2 = Math.min(1, e * 1.4) - 1;
        sxz = 1 + 2.6 * u2 * u2 * u2 + 1.6 * u2 * u2;
      } else {                                 // squash and stretch
        const w = Math.sin(e * Math.PI * 2.5) * (1 - e) * a.amp;
        sy = 1 - w; sxz = 1 + w * 0.6;
      }
    }
    o.scale.set(base * sxz, base * sy, base * sxz);
  }
  function pop(i, delay) { anim[i] = { t: -(delay || 0), dur: 0.42, type: 0 }; poseCell(i); }
  function bump(i, amp) { if (!anim[i] || anim[i].type === 1) anim[i] = { t: 0, dur: 0.45, type: 1, amp: amp }; }

  // rebuild changed cells and the 8 cells round each (neighbours change how things join up),
  // each one only once however many changed cells it touches
  function touchMany(list) {
    const seen = new Set();
    list.forEach(function (i) {
      const x = cx(i), z = cz(i);
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (inb(x + dx, z + dz)) seen.add((z + dz) * N + x + dx);
      aimLand(i);
    });
    seen.forEach(refresh);
    dirty = true;
  }
  const touch = (i) => touchMany([i]);

  // ---------- Particles ----------
  const PN = 260;
  const pMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ color: 0xffffff }), PN);
  pMesh.frustumCulled = false;
  scene.add(pMesh);
  const parts = [];
  for (let n = 0; n < PN; n++) {
    parts.push({ life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, g: 0, s: 0, grow: 0 });
    pMesh.setColorAt(n, K.white);
    pMesh.setMatrixAt(n, tmpM.makeScale(0, 0, 0));
  }
  let pNext = 0;
  function spark(x, y, z, vx, vy, vz, color, size, life, g, grow) {
    const p = parts[pNext];
    p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz;
    p.s = size; p.life = p.max = life; p.g = g; p.grow = grow || 0;
    pMesh.setColorAt(pNext, color);
    pMesh.instanceColor.needsUpdate = true;
    pNext = (pNext + 1) % PN;
  }
  function burst(x, y, z, color, n, power) {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * 6.28, r = (0.5 + Math.random()) * (power || 2.2);
      spark(x + Math.cos(a) * 0.5, y, z + Math.sin(a) * 0.5, Math.cos(a) * r, 2.5 + Math.random() * 3, Math.sin(a) * r,
        color, 0.09 + Math.random() * 0.09, 0.5 + Math.random() * 0.4, 12);
    }
  }
  function updateParts(dt) {
    for (let n = 0; n < PN; n++) {
      const p = parts[n];
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) { pMesh.setMatrixAt(n, tmpM.makeScale(0, 0, 0)); continue; }
      p.vy -= p.g * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const e = p.life / p.max;
      const s = p.grow ? p.s * (1 + (1 - e) * p.grow) * Math.min(1, e * 3) : p.s * Math.min(1, e * 2.5);
      tmpP.set(p.x, p.y, p.z); tmpS.set(s, s, s);
      pMesh.setMatrixAt(n, tmpM.compose(tmpP, tmpQ, tmpS));
    }
    pMesh.instanceMatrix.needsUpdate = true;
  }

  // ---------- Boats drifting round the island: a different kind for each style ----------
  const boats = [], boatGeos = [];
  function makeBoat(sty) {
    const b = new Builder();
    if (sty === 1) {                   // CARIBBEAN: a catamaran with a striped sail
      [-0.42, 0.42].forEach(function (q) {
        b.box(-0.9, 0, q - 0.12, 0.7, 0.24, q + 0.12, K.white);
        b.tri([0.7, 0, q - 0.12], [1.05, 0.24, q], [0.7, 0.24, q - 0.12], K.white);
        b.tri([0.7, 0, q + 0.12], [0.7, 0.24, q + 0.12], [1.05, 0.24, q], K.white);
      });
      b.box(-0.6, 0.24, -0.42, 0.5, 0.3, 0.42, K.wood);
      b.box(-0.04, 0.3, -0.04, 0.04, 2.0, 0.04, K.white);
      for (let n = 0; n < 4; n++) {
        const y0 = 0.45 + n * 0.38, y1 = y0 + 0.38, w0 = 0.95 - n * 0.22, w1 = 0.95 - (n + 1) * 0.22;
        b.quad([0.06, y0, 0], [0.06 + w0, y0, 0], [0.06 + w1, y1, 0], [0.06, y1, 0], n % 2 ? K.white : C(0xff6f9a));
      }
    } else if (sty === 2) {            // HAWAIIAN: an outrigger canoe with a crab-claw sail
      b.box(-1.1, 0, -0.16, 0.9, 0.22, 0.16, K.woodDark);
      b.tri([0.9, 0, -0.16], [1.3, 0.28, 0], [0.9, 0.22, -0.16], K.woodDark);
      b.tri([0.9, 0, 0.16], [0.9, 0.22, 0.16], [1.3, 0.28, 0], K.woodDark);
      b.box(-0.5, 0.22, -0.9, -0.42, 0.28, 0.16, K.wood);
      b.box(0.3, 0.22, -0.9, 0.38, 0.28, 0.16, K.wood);
      b.box(-0.8, 0.02, -1.0, 0.7, 0.12, -0.84, K.wood);
      b.box(-0.03, 0.22, -0.03, 0.03, 1.5, 0.03, K.woodDark);
      b.tri([0, 1.6, 0], [0.9, 0.5, 0], [0.35, 0.35, 0], C(0xe8c48a));
      b.tri([0, 1.6, 0], [0.35, 0.35, 0], [0, 0.4, 0], C(0xd9a86a));
    } else if (sty === 3) {            // NORTHEAST: a lobster boat with a little wheelhouse
      b.box(-0.9, 0, -0.36, 0.6, 0.36, 0.36, K.white);
      b.box(-0.9, 0.24, -0.37, 0.6, 0.3, 0.37, K.red);
      b.tri([0.6, 0, -0.36], [1.2, 0.4, 0], [0.6, 0.36, -0.36], K.white);
      b.tri([0.6, 0, 0.36], [0.6, 0.36, 0.36], [1.2, 0.4, 0], K.white);
      b.tri([0.6, 0.36, -0.36], [1.2, 0.4, 0], [0.6, 0.36, 0.36], K.wood);
      b.box(-0.2, 0.36, -0.28, 0.35, 0.95, 0.28, K.white);
      b.box(0.34, 0.6, -0.22, 0.36, 0.85, 0.22, C(0x7fb6d8));
      b.box(-0.25, 0.95, -0.32, 0.4, 1.02, 0.32, C(0x3d4248));
      [[-0.75, -0.15, K.yellow], [-0.55, 0.12, K.orange]].forEach(function (q) { b.box(q[0] - 0.08, 0.36, q[1] - 0.08, q[0] + 0.08, 0.5, q[1] + 0.08, q[2]); });
    } else {                           // COZY: a little sailboat
      b.box(-0.8, 0, -0.32, 0.6, 0.32, 0.32, K.hull);
      b.tri([0.6, 0, -0.32], [0.6, 0, 0.32], [1.25, 0.32, 0], K.hull);
      b.tri([0.6, 0.32, -0.32], [1.25, 0.32, 0], [0.6, 0.32, 0.32], K.hull);
      b.tri([0.6, 0, -0.32], [1.25, 0.32, 0], [0.6, 0.32, -0.32], K.hull);
      b.tri([0.6, 0, 0.32], [0.6, 0.32, 0.32], [1.25, 0.32, 0], K.hull);
      b.box(-0.04, 0.32, -0.04, 0.04, 2.1, 0.04, K.woodDark);
      b.tri([0.08, 0.5, 0], [0.08, 2.05, 0], [0.95, 0.5, 0], K.sail);
      b.tri([-0.08, 0.6, 0], [-0.75, 0.6, 0], [-0.08, 1.7, 0], K.sail);
    }
    return b.build();
  }
  const boatGeo = (sty) => boatGeos[sty] || (boatGeos[sty] = makeBoat(sty));
  [[0.48, 0.03, 0], [0.52, -0.022, 2.4], [0.5, 0.018, 4.4]].forEach(function (q) {
    const m = new THREE.Mesh(boatGeo(0), townMat);
    m.castShadow = true;
    m.scale.setScalar(1.6);
    scene.add(m);
    boats.push({ m: m, r: q[0], sp: q[1], a: q[2] });
  });

  // ---------- Villagers ----------
  // One little person per house floor (fewer out and about at night). They step out of a
  // house, stroll from cell to cell -- they like paths best -- and slip back inside when
  // there are more of them than homes. Two instanced meshes: bodies and heads.
  const VMAX = 48;
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  const vBodyGeo = new THREE.CylinderGeometry(0.06, 0.13, 0.34, 6); vBodyGeo.translate(0, 0.17, 0);
  const vHeadGeo = new THREE.IcosahedronGeometry(0.1, 1); vHeadGeo.translate(0, 0.43, 0);
  const vBody = new THREE.InstancedMesh(vBodyGeo, new THREE.MeshLambertMaterial({ color: 0xffffff, map: washTex }), VMAX);
  const vHead = new THREE.InstancedMesh(vHeadGeo, new THREE.MeshLambertMaterial({ color: 0xffffff }), VMAX);
  vBody.castShadow = true; vBody.frustumCulled = false; vHead.frustumCulled = false;
  scene.add(vBody, vHead);
  const SHIRTS = [0xe8665a, 0x4f8fd6, 0xf2b84b, 0x6cc070, 0xb07be0, 0xf08fb5, 0x4fc0c0, 0xffffff].map(C);
  // what they carry: an umbrella in the rain, a lantern after dark (shown per villager)
  const umbMesh = new THREE.InstancedMesh((function () {
    const b = new Builder();
    b.box(-0.012, 0.28, -0.012, 0.012, 0.8, 0.012, K.dark);
    for (let n = 0; n < 8; n++) {
      const a0 = n * Math.PI / 4, a1 = a0 + Math.PI / 4;
      b.tri([0, 0.88, 0], [Math.cos(a0) * 0.33, 0.74, Math.sin(a0) * 0.33], [Math.cos(a1) * 0.33, 0.74, Math.sin(a1) * 0.33], n % 2 ? K.white : K.cream);
    }
    return b.build();
  })(), townMat, 48);
  const lampMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.05, 0), glowMat, 48);
  [umbMesh, lampMesh].forEach(function (m) {
    m.frustumCulled = false;
    for (let n = 0; n < 48; n++) m.setMatrixAt(n, tmpM.makeScale(0, 0, 0));
    scene.add(m);
  });
  const UMB = [0xff6f6f, 0xffd24f, 0x6fb8ff, 0x8fe06f, 0xd88fff, 0xff9fd0].map(C);
  // holiday hats: witch hats, Santa hats, party hats
  const hatGeos = {
    halloween: (function () { const b = new Builder(); b.add(CYL, M(0, 0.51, 0, 0.16, 0.02, 0.16), K.dark); b.add(CONE, M(0, 0.66, 0, 0.09, 0.28, 0.09), K.dark); b.box(-0.09, 0.53, -0.09, 0.09, 0.56, 0.09, K.purple); return b.build(); })(),
    christmas: (function () { const b = new Builder(); b.add(CYL, M(0, 0.52, 0, 0.11, 0.05, 0.11), K.white); b.add(CONE, M(0.02, 0.65, 0, 0.1, 0.22, 0.1, 0, 0, -0.25), K.red); b.add(ICO, M(0.06, 0.78, 0, 0.04, 0.04, 0.04), K.white); return b.build(); })(),
    newyear: (function () { const b = new Builder(); b.add(CONE, M(0, 0.64, 0, 0.08, 0.24, 0.08), C(0x6fd0ff)); b.add(ICO, M(0, 0.78, 0, 0.035, 0.035, 0.035), K.yellow); b.box(-0.08, 0.54, -0.08, 0.08, 0.57, 0.08, K.pink); return b.build(); })(),
  };
  const hatMesh = new THREE.InstancedMesh(hatGeos.christmas, townMat, 48);
  hatMesh.frustumCulled = false;
  for (let n = 0; n < 48; n++) hatMesh.setMatrixAt(n, tmpM.makeScale(0, 0, 0));
  scene.add(hatMesh);
  for (let n = 0; n < 48; n++) umbMesh.setColorAt(n, UMB[n % UMB.length]);
  // the weather and the time of day decide how many are out, and what they say
  const SAYS = {
    sunny: ['HI!', 'NICE TOWN!', 'LOVELY DAY!', 'I LIVE HERE!', '\u2665', 'WHAT A VIEW!'],
    rain: ['I LOVE PUDDLES!', 'SPLISH SPLASH!', 'GOOD THING I HAVE AN UMBRELLA!', 'RAIN, RAIN!'],
    autumn: ['LOOK AT THE LEAVES!', 'CRUNCH CRUNCH!', 'SWEATER WEATHER!', 'APPLE PIE TIME!'],
    snow: ['SNOW DAY!', "LET'S BUILD A SNOWMAN!", 'BRRR, CHILLY!', 'I CAUGHT A SNOWFLAKE!'],
    night: ['GOOD NIGHT!', 'LOOK AT THE STARS!', 'TIME FOR HOT COCOA!', 'SO SLEEPY...'],
  };
  const pickLine = (list) => list[Math.floor(Math.random() * list.length)];
  function villagerLine() {
    const hol = holiday();
    if (hol && Math.random() < 0.5) return pickLine({ halloween: ['BOO!', 'TRICK OR TREAT!', 'HAPPY HALLOWEEN!', 'I AM A SPOOKY GHOST!'],
      christmas: ['MERRY CHRISTMAS!', 'HO HO HO!', 'I LOVE THE LIGHTS!', 'SNOW, PLEASE!'], newyear: ['HAPPY NEW YEAR!', 'LOOK, FIREWORKS!', 'CHEERS!'] }[hol]);
    if (night) return pickLine(SAYS.night);
    if (Math.random() < 0.3) return STYLES[styleN % STYLES.length].hi;
    return pickLine(SAYS[['sunny', 'rain', 'autumn', 'snow'][weather]]);
  }
  const outShare = () => (night ? (weather === 1 ? 0.12 : 0.33) : weather === 1 ? 0.25 : weather === 3 ? 0.6 : 1);
  const SKINS = [0xf6d3b3, 0xe2b48c, 0xc68e62, 0x8f5e3c].map(C);
  for (let n = 0; n < VMAX; n++) {
    vBody.setMatrixAt(n, tmpM.makeScale(0, 0, 0)); vHead.setMatrixAt(n, tmpM.makeScale(0, 0, 0));
    vBody.setColorAt(n, SHIRTS[0]); vHead.setColorAt(n, SKINS[0]);
  }
  const villagers = [];
  let people = 0, spawnT = 0;
  const plainDock = (i) => kind[i] === DOCK && vr[i] % DOCK_N !== 2;     // crates sit to one side; only a lighthouse is in the way
  const walkable = (i) => plainDock(i) || isBridge(i) || (land[i] > 0 && (kind[i] === NONE || kind[i] === PATH || kind[i] === BEACH ||
    (kind[i] === NATURE && vr[i] % NATURE_N === 4)));
  const lvOf = (i) => (kind[i] === DOCK ? 1 : land[i]);       // a dock or bridge counts as ground level
  // the cells a villager could step to from cell i (never more than one level up or down)
  function stepsFrom(i) {
    const out = [];
    for (let d = 0; d < 4; d++) {
      const x = cx(i) + DX[d], z = cz(i) + DZ[d];
      if (!inb(x, z)) continue;
      const n = z * N + x;
      if (walkable(n) && Math.abs(lvOf(n) - lvOf(i)) <= 1) out.push(n);
    }
    return out;
  }
  function spawnVillager() {
    const houses = [];
    for (let i = 0; i < N * N; i++) if (kind[i] === HOUSE) houses.push(i);
    for (let tries = 0; tries < 6 && houses.length; tries++) {
      const h = houses[Math.floor(Math.random() * houses.length)];
      const opts = stepsFrom(h);
      if (!opts.length) continue;
      villagers.push({
        from: h, to: opts[Math.floor(Math.random() * opts.length)], t: 0, wait: 0, s: 0, bye: false,
        speed: 0.8 + Math.random() * 0.6, phase: Math.random() * 6, shirt: SHIRTS[Math.floor(Math.random() * SHIRTS.length)],
        skin: SKINS[Math.floor(Math.random() * SKINS.length)], side: (Math.random() - 0.5) * 0.5,
        hat: Math.random() < 0.6, ghost: Math.random() < 0.25,
      });
      return;
    }
  }
  function nextStep(v) {
    const opts = stepsFrom(v.to);
    let total = 0;
    const w = opts.map(function (n) {
      const k = (kind[n] === PATH ? 4 : 1) * (n === v.from ? 0.25 : 1);
      total += k;
      return k;
    });
    v.from = v.to; v.t = 0;
    if (!opts.length) { v.wait = 1; return; }
    if (v.avoidT > 0 && opts.length > 1) {             // shooed: keep off that block for a while
      const k = opts.indexOf(v.avoid);
      if (k >= 0) { total -= w[k]; w[k] = 0; }
    }
    let r = Math.random() * total;
    for (let n = 0; n < opts.length; n++) { if (!w[n]) continue; r -= w[n]; if (r <= 0) { v.to = opts[n]; break; } }
    if (v.to === v.from) v.to = opts.find((n, k) => w[k]) || opts[0];
    if (!(v.rush > 0) && Math.random() < 0.3) v.wait = 0.5 + Math.random() * 2.5;      // stop and look around
  }
  // Tap someone (or an animal) a second time and they hurry off the block they're on -- you
  // probably want to build there -- and stay off it for a little while.
  function shoo(w) {
    if (w.type === DOG) {                // a dog goes where its person goes
      w.jump = 0.5;
      if (w.owner && !w.owner.bye) shoo(w.owner);
      return;
    }
    const here = w.t < 0.5 ? w.from : w.to;
    w.avoid = here; w.avoidT = 10; w.rush = 3; w.wait = 0; w.jump = 0.4;
    if (w.to !== here) return;           // already on its way off this block: just hurry
    const ok = (n) => (w.type === undefined ? walkable(n) : roam(w.type, n));
    if (w.from !== here && ok(w.from)) { // still arriving: turn round and go back the way it came
      w.to = w.from; w.from = here; w.t = 1 - w.t;
      return;
    }
    const opts = (w.type === undefined ? stepsFrom(here) : roamSteps(w.type, here)).filter((n) => n !== here);
    if (!opts.length) { w.bye = true; return; }   // nowhere to step: off home (or away) instead
    w.from = here; w.to = opts[Math.floor(Math.random() * opts.length)]; w.t = 0;
  }
  function updateVillagers(dt) {
    const wanted = Math.min(VMAX, Math.ceil(people * outShare()));
    let out = 0;
    for (let n = 0; n < villagers.length; n++) if (!villagers[n].bye) out++;
    spawnT -= dt;
    if (out < wanted && villagers.length < VMAX && spawnT <= 0) { spawnVillager(); spawnT = 0.5; }
    else if (out > wanted) {
      for (let n = villagers.length - 1; n >= 0; n--) {
        if (villagers[n].bye) continue;
        villagers[n].bye = true;
        // a few of them say why they're heading in
        if (bubbles.length < 3 && Math.random() < 0.35 && villagers[n].s > 0.9) {
          say(villagers[n], night ? pickLine(['TIME FOR HOT COCOA!', 'GOOD NIGHT!', 'BEDTIME!', 'SO SLEEPY...']) :
            weather === 1 ? pickLine(['TOO WET!', 'TIME TO GO IN!', 'BRRR, RAINY!']) : pickLine(['BRRR!', 'SO COLD!', 'COCOA TIME!']));
        }
        break;
      }
    }
    for (let n = villagers.length - 1; n >= 0; n--) {
      const v = villagers[n];
      if (!walkable(v.to)) v.bye = true;                 // something was built here: pop inside
      v.s = Math.max(0, Math.min(1, v.s + (v.bye ? -dt * 3 : dt * 3)));
      if (v.bye && v.s <= 0) { villagers.splice(n, 1); v.gone = true; continue; }
      if (v.jump > 0) v.jump -= dt;
      if (v.rush > 0) v.rush -= dt;
      if (v.avoidT > 0) v.avoidT -= dt;
      if (v.wait > 0) v.wait -= dt;
      else {
        v.t += dt * v.speed * (v.rush > 0 ? 2.5 : 1) / T;
        v.phase += dt * 11;
        if (v.t >= 1) nextStep(v);
      }
    }
    for (let n = 0; n < VMAX; n++) {
      const v = villagers[n];
      if (!v) { vBody.setMatrixAt(n, ZERO); vHead.setMatrixAt(n, ZERO); umbMesh.setMatrixAt(n, ZERO); lampMesh.setMatrixAt(n, ZERO); hatMesh.setMatrixAt(n, ZERO); continue; }
      const e = v.t * v.t * (3 - 2 * v.t);
      const ax = wx(cx(v.from)), az = wx(cz(v.from)), bx = wx(cx(v.to)), bz = wx(cz(v.to));
      // walk a little to one side of the line so people passing don't walk through each other
      const len = Math.hypot(bx - ax, bz - az) || 1, ox = -(bz - az) / len * v.side, oz = (bx - ax) / len * v.side;
      const x = ax + (bx - ax) * e + ox, z = az + (bz - az) * e + oz;
      const hop = v.jump > 0 ? Math.sin((1 - v.jump / 0.5) * Math.PI) * 0.45 : v.wait > 0 ? 0 : Math.abs(Math.sin(v.phase)) * 0.07;
      let gy = groundAt(x, z);
      if (kind[v.from] === DOCK || kind[v.to] === DOCK) gy = Math.max(gy, 0.42);      // up on the planks
      [v.from, v.to].forEach(function (c) {                                             // over the arch of a bridge
        if (isBridge(c)) gy = Math.max(gy, levelY(land[c]) + bridgeLift(Math.hypot(x - wx(cx(c)), z - wx(cz(c)))));
      });
      v.x = x; v.y = gy; v.z = z;
      tmpP.set(x, gy + hop, z);
      tmpS.set(v.s * 1.35, v.s * 1.35, v.s * 1.35);
      tmpM.compose(tmpP, tmpQ, tmpS);
      vBody.setMatrixAt(n, tmpM); vHead.setMatrixAt(n, tmpM);
      const hol = holiday(), sheet = hol === 'halloween' && v.ghost;
      vBody.setColorAt(n, sheet ? K.white : v.shirt); vHead.setColorAt(n, sheet ? K.white : v.skin);
      hatMesh.setMatrixAt(n, hol && v.hat && !sheet ? tmpM : ZERO);
      umbMesh.setMatrixAt(n, weather === 1 ? tmpM : ZERO);
      if (nightK > 0.5) {
        tmpP.set(x + 0.16 * v.s, gy + hop + 0.3 * v.s, z);
        lampMesh.setMatrixAt(n, tmpM.compose(tmpP, tmpQ, tmpS));
      } else lampMesh.setMatrixAt(n, ZERO);
    }
    vBody.instanceMatrix.needsUpdate = vHead.instanceMatrix.needsUpdate = true;
    vBody.instanceColor.needsUpdate = vHead.instanceColor.needsUpdate = true;
    umbMesh.instanceMatrix.needsUpdate = lampMesh.instanceMatrix.needsUpdate = hatMesh.instanceMatrix.needsUpdate = true;
  }

  // ---------- Animals: sheep on open grass, ducks along the shore, gulls overhead ----------
  // ---------- Animals: sheep on open grass, ducks along the shore, cats round town, dogs out
  // walking with their people. Cats and dogs come in different coats (instance colours).
  const AMAX = [6, 6, 6, 8];
  const SHEEP = 0, DUCK = 1, CAT = 2, DOG = 3;
  function animalGeo(type) {
    const b = new Builder();
    if (type === SHEEP) {
      b.add(ICO1, M(0, 0.27, 0, 0.27, 0.2, 0.2), K.white);
      b.add(ICO, M(0.27, 0.32, 0, 0.11, 0.1, 0.09), K.dark);
      for (let n = 0; n < 4; n++) b.box((n & 1 ? 0.12 : -0.16), 0, (n & 2 ? 0.07 : -0.11), (n & 1 ? 0.16 : -0.12), 0.14, (n & 2 ? 0.11 : -0.07), K.dark);
    } else if (type === DUCK) {
      b.add(ICO1, M(0, 0.07, 0, 0.19, 0.11, 0.12), K.white);
      b.add(ICO, M(0.15, 0.2, 0, 0.075, 0.075, 0.07), K.white);
      b.box(0.2, 0.17, -0.03, 0.3, 0.21, 0.03, K.orange);
      b.tri([-0.17, 0.1, -0.05], [-0.17, 0.1, 0.05], [-0.27, 0.19, 0], K.white);
    } else if (type === CAT) {
      b.add(ICO1, M(0, 0.15, 0, 0.17, 0.1, 0.09), K.white);
      b.add(ICO1, M(0.16, 0.26, 0, 0.085, 0.08, 0.08), K.white);
      b.tri([0.14, 0.32, -0.07], [0.2, 0.32, -0.05], [0.17, 0.4, -0.06], K.white);
      b.tri([0.14, 0.32, 0.07], [0.17, 0.4, 0.06], [0.2, 0.32, 0.05], K.white);
      b.add(ICO, M(0.245, 0.25, 0, 0.018, 0.016, 0.018), K.pink);
      b.box(-0.2, 0.13, -0.015, -0.16, 0.36, 0.015, K.white);
      for (let n = 0; n < 4; n++) b.box((n & 1 ? 0.08 : -0.12), 0, (n & 2 ? 0.03 : -0.06), (n & 1 ? 0.11 : -0.09), 0.1, (n & 2 ? 0.06 : -0.03), K.white);
    } else {                            // dog
      b.box(-0.17, 0.12, -0.08, 0.15, 0.29, 0.08, K.white);
      b.box(0.12, 0.22, -0.075, 0.29, 0.38, 0.075, K.white);
      b.box(0.28, 0.23, -0.04, 0.37, 0.3, 0.04, K.white);
      b.add(ICO, M(0.375, 0.285, 0, 0.022, 0.02, 0.022), K.dark);
      b.box(0.14, 0.24, -0.1, 0.22, 0.37, -0.075, K.cream.clone().multiplyScalar(0.7));
      b.box(0.14, 0.24, 0.075, 0.22, 0.37, 0.1, K.cream.clone().multiplyScalar(0.7));
      b.box(0.1, 0.2, -0.085, 0.14, 0.24, 0.085, K.red);
      b.quad([-0.17, 0.26, -0.015], [-0.17, 0.26, 0.015], [-0.27, 0.4, 0.015], [-0.27, 0.4, -0.015], K.white);
      for (let n = 0; n < 4; n++) b.box((n & 1 ? 0.08 : -0.14), 0, (n & 2 ? 0.035 : -0.07), (n & 1 ? 0.12 : -0.1), 0.13, (n & 2 ? 0.07 : -0.035), K.white);
    }
    return b.build();
  }
  const COATS = [
    null, null,
    [0xf2a24a, 0x9a9590, 0x3a3634, 0xfff6ea, 0xe8c99a],          // cats: ginger, grey, black, white, cream
    [0xd9a45a, 0x8a5a36, 0x34302c, 0xfff8f0, 0xc8b8a0],          // dogs: golden, brown, black, white, sandy
  ].map((l) => l && l.map(C));
  const aMesh = [SHEEP, DUCK, CAT, DOG].map(function (type) {
    const m = new THREE.InstancedMesh(animalGeo(type), townMat, AMAX[type]);
    m.castShadow = type !== DUCK; m.frustumCulled = false;
    for (let n = 0; n < AMAX[type]; n++) { m.setMatrixAt(n, ZERO); m.setColorAt(n, K.white); }
    scene.add(m);
    return m;
  });
  const animals = [], wantA = [0, 0, 0, 0];
  const aSpawnT = [0, 0, 0, 0];      // each kind of animal comes out on its own clock
  const YAXIS = new THREE.Vector3(0, 1, 0), tmpQ2 = new THREE.Quaternion();
  function isShore(i) {
    if (land[i] || kind[i]) return false;
    const x = cx(i), z = cz(i);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (inb(x + dx, z + dz) && land[(z + dz) * N + x + dx]) return true;
    return false;
  }
  const roam = (type, i) => (type === SHEEP ? land[i] > 0 && kind[i] === NONE : type === DUCK ? isShore(i) : walkable(i));
  function roamSteps(type, i) {
    const out = [];
    for (let d = 0; d < 4; d++) {
      const x = cx(i) + DX[d], z = cz(i) + DZ[d];
      if (!inb(x, z)) continue;
      const n = z * N + x;
      if (roam(type, n) && (type === DUCK || Math.abs(lvOf(n) - lvOf(i)) <= 1)) out.push(n);
    }
    return out;
  }
  // cats stay in when it's dark or wet; sheep and ducks don't mind
  const animalShare = (type) => (type === CAT ? (night || weather === 1 ? 0 : weather === 3 ? 0.5 : 1) : 1);
  function spawnAnimal(type) {
    const a = { type: type, t: 1, wait: Math.random() * 2, s: 0, bye: false, jump: 0, phase: Math.random() * 6, ang: Math.random() * 6,
      x: 0, y: 0, z: 0, speed: type === DUCK ? 0.45 : type === CAT ? 0.38 : 0.32 };
    if (COATS[type]) a.coat = COATS[type][Math.floor(Math.random() * COATS[type].length)];
    if (type === DOG) {                 // a dog goes out with someone who hasn't got one yet
      const free = villagers.filter((v) => !v.bye && !v.dog && v.s > 0.5);
      if (!free.length) return;
      const v = free[Math.floor(Math.random() * free.length)];
      v.dog = true; a.owner = v; a.x = v.x || 0; a.z = v.z || 0; a.side = Math.random() < 0.5 ? -0.42 : 0.42;
      animals.push(a);
      return;
    }
    const c = [];
    for (let i = 0; i < N * N; i++) if (roam(type, i)) c.push(i);
    if (!c.length) return;
    a.from = a.to = c[Math.floor(Math.random() * c.length)];
    animals.push(a);
  }
  function updateAnimals(dt) {
    for (let type = 0; type < 4; type++) {
      aSpawnT[type] -= dt;
      const want = Math.floor(wantA[type] * animalShare(type));
      let out = 0;
      for (let n = 0; n < animals.length; n++) if (animals[n].type === type && !animals[n].bye) out++;
      if (out < want && aSpawnT[type] <= 0) { spawnAnimal(type); aSpawnT[type] = 0.9 + Math.random() * 0.6; }
      else if (out > want) {
        for (let n = animals.length - 1; n >= 0; n--) if (animals[n].type === type && !animals[n].bye) { animals[n].bye = true; break; }
      }
    }
    const used = [0, 0, 0, 0];
    for (let n = animals.length - 1; n >= 0; n--) {
      const a = animals[n];
      if (a.type === DOG) { if (!a.owner || a.owner.bye || a.owner.gone) a.bye = true; }
      else if (!roam(a.type, a.to)) a.bye = true;
      a.s = Math.max(0, Math.min(1, a.s + (a.bye ? -dt * 3 : dt * 3)));
      if (a.bye && a.s <= 0) { if (a.owner) a.owner.dog = false; animals.splice(n, 1); continue; }
      if (a.jump > 0) a.jump -= dt;
      let x, z, moving = false;
      if (a.type === DOG) {             // trot along beside its person, wait when they stop
        const o = a.owner, tx = (o.x || a.x) + a.side * Math.cos(clock * 0.3), tz = (o.z || a.z) + a.side * Math.sin(clock * 0.3);
        const dx = tx - a.x, dz = tz - a.z, d = Math.hypot(dx, dz);
        if (d > 6) { a.x = tx; a.z = tz; }
        else if (d > 0.25 && a.wait <= 0) {
          const sp = Math.min(d, dt * (d > 1 ? 3 : 1.6));
          a.x += dx / d * sp; a.z += dz / d * sp;
          moving = true;
          let da = Math.atan2(-dz, dx) - a.ang;
          da = ((da + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
          a.ang += da * Math.min(1, dt * 8);
        }
        if (a.wait > 0) a.wait -= dt;
        if (moving) a.phase += dt * 14;
        x = a.x; z = a.z;
        a.y = groundAt(x, z);
        [o.from, o.to].forEach(function (c) {
          if (c === undefined) return;
          if (kind[c] === DOCK) a.y = Math.max(a.y, 0.42);
          if (isBridge(c)) a.y = Math.max(a.y, levelY(land[c]) + bridgeLift(Math.hypot(x - wx(cx(c)), z - wx(cz(c)))));
        });
      } else {
        if (a.rush > 0) a.rush -= dt;
        if (a.avoidT > 0) a.avoidT -= dt;
        if (a.wait > 0) a.wait -= dt;
        else {
          a.t += dt * a.speed * (a.rush > 0 ? 3 : 1) / T; a.phase += dt * (a.rush > 0 ? 18 : 9); moving = true;
          if (a.t >= 1) {
            let o = roamSteps(a.type, a.to);
            if (a.avoidT > 0 && o.length > 1) o = o.filter((n) => n !== a.avoid);     // shooed off that block
            a.from = a.to; a.t = 0;
            if (o.length) a.to = o[Math.floor(Math.random() * o.length)];
            // mostly they graze / paddle about; cats sit for ages (but not right after being shooed)
            a.wait = a.rush > 0 ? 0 : a.type === CAT ? (Math.random() < 0.7 ? 2 + Math.random() * 7 : 0) : Math.random() < 0.6 ? 1 + Math.random() * 4 : 0;
          }
        }
        const e = a.t * a.t * (3 - 2 * a.t);
        const ax = wx(cx(a.from)), az = wx(cz(a.from)), bx = wx(cx(a.to)), bz = wx(cz(a.to));
        x = ax + (bx - ax) * e; z = az + (bz - az) * e;
        if (a.to !== a.from) {
          let da = Math.atan2(-(bz - az), bx - ax) - a.ang;
          da = ((da + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
          a.ang += da * Math.min(1, dt * 5);
        }
        a.x = x; a.z = z;
        if (a.type === DUCK) a.y = -0.03 + Math.sin(clock * 1.6 + a.phase) * 0.03;
        else {
          a.y = groundAt(x, z);
          if (kind[a.from] === DOCK || kind[a.to] === DOCK) a.y = Math.max(a.y, 0.42);
          [a.from, a.to].forEach(function (c) { if (isBridge(c)) a.y = Math.max(a.y, levelY(land[c]) + bridgeLift(Math.hypot(x - wx(cx(c)), z - wx(cz(c))))); });
        }
      }
      const hop = a.jump > 0 ? Math.sin((1 - a.jump / 0.5) * Math.PI) * 0.4 : 0;
      const bob = a.type !== DUCK && moving ? Math.abs(Math.sin(a.phase)) * (a.type === DOG ? 0.06 : 0.04) : 0;
      tmpP.set(x, a.y + hop + bob, z);
      tmpQ2.setFromAxisAngle(YAXIS, a.ang);
      const sc = a.s * (a.type === SHEEP || a.type === DUCK ? 1.3 : 1.2);
      tmpS.set(sc, a.type === CAT && !moving ? sc * 0.85 : sc, sc);
      if (used[a.type] < AMAX[a.type]) {
        aMesh[a.type].setMatrixAt(used[a.type], tmpM.compose(tmpP, tmpQ2, tmpS));
        if (a.coat) aMesh[a.type].setColorAt(used[a.type], a.coat);
        used[a.type]++;
      }
    }
    for (let type = 0; type < 4; type++) {
      for (let n = used[type]; n < AMAX[type]; n++) aMesh[type].setMatrixAt(n, ZERO);
      aMesh[type].instanceMatrix.needsUpdate = true;
      if (aMesh[type].instanceColor) aMesh[type].instanceColor.needsUpdate = true;
    }
  }

  // ---------- Snowmen pop up on open grass when it snows ----------
  const SNOWMAX = 6;
  const snowMesh = new THREE.InstancedMesh((function () {
    const b = new Builder();
    b.add(ICO1, M(0, 0.22, 0, 0.26, 0.24, 0.26), K.white);
    b.add(ICO1, M(0, 0.58, 0, 0.19, 0.18, 0.19), K.white);
    b.add(ICO1, M(0, 0.86, 0, 0.13, 0.13, 0.13), K.white);
    b.add(CONE, M(0.17, 0.86, 0, 0.03, 0.14, 0.03, 0, 0, -Math.PI / 2), K.orange);
    b.add(ICO, M(0.11, 0.92, -0.05, 0.022, 0.022, 0.022), K.dark);
    b.add(ICO, M(0.11, 0.92, 0.05, 0.022, 0.022, 0.022), K.dark);
    b.box(-0.015, 0.6, -0.42, 0.015, 0.63, -0.15, K.woodDark);
    b.box(-0.015, 0.6, 0.15, 0.015, 0.63, 0.42, K.woodDark);
    b.add(CYL, M(0, 1.02, 0, 0.12, 0.16, 0.12), K.dark);
    b.add(CYL, M(0, 0.95, 0, 0.18, 0.02, 0.18), K.dark);
    b.box(0.12, 0.66, -0.12, 0.2, 0.72, 0.12, K.red);
    return b.build();
  })(), townMat, SNOWMAX);
  snowMesh.castShadow = true; snowMesh.frustumCulled = false;
  scene.add(snowMesh);
  function placeSnowmen() {
    const spots = [];
    if (weather === 3) {
      for (let i = 0; i < N * N; i++) if (land[i] > 0 && land[i] <= HILLLV && kind[i] === NONE) spots.push(i);
      spots.sort((a, b) => rnd(a * 7 + 1) - rnd(b * 7 + 1));
    }
    for (let n = 0; n < SNOWMAX; n++) {
      const i = spots[n * 3];
      if (i === undefined) { snowMesh.setMatrixAt(n, ZERO); continue; }
      tmpP.set(wx(cx(i)) + (rnd(i) - 0.5) * 0.8, levelY(land[i]), wx(cz(i)) + (rnd(i + 1) - 0.5) * 0.8);
      tmpQ2.setFromAxisAngle(YAXIS, rnd(i + 2) * 6.28);
      tmpS.set(1, 1, 1);
      snowMesh.setMatrixAt(n, tmpM.compose(tmpP, tmpQ2, tmpS));
    }
    snowMesh.instanceMatrix.needsUpdate = true;
  }

  const gulls = [];
  (function () {
    const b = new Builder();
    b.box(-0.14, -0.03, -0.04, 0.16, 0.04, 0.04, K.white);
    b.tri([0.12, 0, 0], [-0.1, 0, 0], [0, 0.14, 0.62], K.white);
    b.tri([0.12, 0, 0], [0, 0.14, -0.62], [-0.1, 0, 0], K.white);
    const geo = b.build();
    [[13, 0.33, 0, 9], [19, -0.26, 2, 11], [24, 0.2, 4, 10]].forEach(function (q) {
      const m = new THREE.Mesh(geo, townMat);
      scene.add(m);
      gulls.push({ m: m, r: q[0], sp: q[1], a: q[2], h: q[3] });
    });
  })();

  // ---------- Fireworks: unlit sparks, so they shine against the night sky ----------
  const FWN = 400;
  const fwMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }), FWN);
  fwMesh.frustumCulled = false;
  scene.add(fwMesh);
  const fw = [];
  for (let n = 0; n < FWN; n++) { fw.push({ life: 0 }); fwMesh.setMatrixAt(n, ZERO); fwMesh.setColorAt(n, K.white); }
  let fwNext = 0, fwT = 1, rockets = [];
  const FWC = [0xff5a5a, 0xffd84f, 0x5affa0, 0x5ac8ff, 0xd77aff, 0xffffff, 0xff9ad0].map(C);
  function fwSpark(x, y, z, vx, vy, vz, col, life, size) {
    const q = fw[fwNext];
    Object.assign(q, { x: x, y: y, z: z, vx: vx, vy: vy, vz: vz, life: life, max: life, size: size });
    fwMesh.setColorAt(fwNext, col);
    fwNext = (fwNext + 1) % FWN;
  }
  function launchFirework() {
    const a = Math.random() * 6.28, r = Math.random() * 14;
    rockets.push({ x: cam.tx + Math.cos(a) * r, y: 1, z: cam.tz + Math.sin(a) * r, vy: 16 + Math.random() * 5, t: 0.9 + Math.random() * 0.5,
      col: FWC[Math.floor(Math.random() * FWC.length)] });
    tone(300, 0.6, 'sine', 0.03, 0, 900);
  }
  function updateFireworks(dt) {
    if (holiday() === 'newyear' && nightK > 0.6 && started && !chart) {
      fwT -= dt;
      if (fwT <= 0) { fwT = 0.5 + Math.random() * 1.1; launchFirework(); }
    }
    for (let n = rockets.length - 1; n >= 0; n--) {
      const r = rockets[n];
      r.y += r.vy * dt; r.vy -= 6 * dt; r.t -= dt;
      fwSpark(r.x, r.y, r.z, 0, -1, 0, K.yellow, 0.3, 0.06);
      if (r.t <= 0) {                   // BANG: a ball of colour, sometimes two colours
        const c2 = Math.random() < 0.4 ? FWC[Math.floor(Math.random() * FWC.length)] : r.col;
        for (let k = 0; k < 46; k++) {
          const u = Math.random() * 2 - 1, th = Math.random() * 6.28, rr = Math.sqrt(1 - u * u), sp = 5 + Math.random() * 2;
          fwSpark(r.x, r.y, r.z, Math.cos(th) * rr * sp, u * sp, Math.sin(th) * rr * sp, k % 2 ? r.col : c2, 1.4 + Math.random() * 0.6, 0.12);
        }
        if (ac) { tone(90, 0.5, 'sine', 0.25, 0, 50); puff(sfxBus, ac.currentTime, 0.6, 2400, 0.12); }
        rockets.splice(n, 1);
      }
    }
    for (let n = 0; n < FWN; n++) {
      const q = fw[n];
      if (q.life <= 0) continue;
      q.life -= dt;
      if (q.life <= 0) { fwMesh.setMatrixAt(n, ZERO); continue; }
      q.vy -= 3 * dt; q.vx *= 0.985; q.vz *= 0.985; q.vy *= 0.985;
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      const sc = q.size * Math.min(1, q.life / q.max * 2.5);
      tmpP.set(q.x, q.y, q.z); tmpS.set(sc, sc, sc);
      fwMesh.setMatrixAt(n, tmpM.compose(tmpP, tmpQ, tmpS));
    }
    fwMesh.instanceMatrix.needsUpdate = true;
    if (fwMesh.instanceColor) fwMesh.instanceColor.needsUpdate = true;
  }
  // Halloween nights: the gulls turn into bats
  const batGeo = (function () {
    const b = new Builder();
    b.box(-0.1, -0.04, -0.05, 0.12, 0.05, 0.05, K.dark);
    b.tri([0.06, 0, 0], [-0.08, 0, 0], [-0.1, 0.1, 0.55], K.dark);
    b.tri([0.06, 0, 0], [-0.1, 0.1, -0.55], [-0.08, 0, 0], K.dark);
    b.tri([0.12, 0.04, -0.04], [0.12, 0.04, 0.0], [0.16, 0.12, -0.02], K.dark);
    return b.build();
  })();
  let gullGeo = null;

  // ---------- Easter eggs: a ghost ship on dark nights, a friendly sea monster on sunny days ----------
  const eggs = [];
  const ghostMat = new THREE.MeshBasicMaterial({ color: 0xa8ffd8, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const ghostShip = new THREE.Mesh((function () {
    const b = new Builder();
    b.box(-1.6, 0, -0.45, 1.3, 0.5, 0.45, K.white);
    b.tri([1.3, 0, -0.45], [2.1, 0.6, 0], [1.3, 0.5, -0.45], K.white);
    b.tri([1.3, 0, 0.45], [1.3, 0.5, 0.45], [2.1, 0.6, 0], K.white);
    b.box(-1.7, 0.5, -0.45, -0.9, 1.0, 0.45, K.white);
    [-0.7, 0.3, 1.1].forEach(function (mx, k) {
      const h = [2.2, 2.8, 2.0][k];
      b.box(mx - 0.04, 0.5, -0.04, mx + 0.04, 0.5 + h, 0.04, K.white);
      for (let r = 0; r < 2; r++) {        // tattered sails
        const y0 = 1.0 + r * h * 0.4, y1 = y0 + h * 0.32;
        b.quad([mx, y0, -0.55], [mx, y0, 0.55], [mx + 0.12, y1, 0.45], [mx + 0.12, y1, -0.45], K.white);
      }
    });
    b.tri([1.1, 2.5, 0], [1.1, 2.2, 0], [1.55, 2.38, 0], K.white);
    return b.build();
  })(), ghostMat);
  ghostShip.visible = false;
  ghostShip.scale.setScalar(2.4);
  scene.add(ghostShip);
  const ghost = { on: false, t: 0, dur: 30, wait: 35 + Math.random() * 40, x: 0, y: 0.5, z: 0, ax: 0, az: 0, bx: 0, bz: 0, spook: 0 };
  eggs.push({ who: ghost, live: () => ghost.on, tap: function () {
    say(ghost, pickLine(['ARRR... BOO!', 'WOOOOO!', 'YO HO HOOOO...']));
    ghost.spook = 1.2;
    if (ac) { voice(sfxBus, 220, ac.currentTime, 0.4, 0.6, 1.4, 'sine', 0.08, 110); voice(sfxBus, 233, ac.currentTime, 0.4, 0.6, 1.4, 'sine', 0.06, 116); }
  } });
  function updateGhost(dt) {
    if (!ghost.on) {
      if (nightK > 0.85 && started && !walking) ghost.wait -= dt;
      if (ghost.wait > 0) return;
      // sail across the view, well out past the shore
      const a = Math.random() * 6.28, R = 38 + Math.random() * 18, L = 70;
      const ox = cam.tx + Math.cos(a) * R, oz = cam.tz + Math.sin(a) * R, px = -Math.sin(a), pz = Math.cos(a);
      Object.assign(ghost, { on: true, t: 0, ax: ox - px * L / 2, az: oz - pz * L / 2, bx: ox + px * L / 2, bz: oz + pz * L / 2 });
      ghostShip.visible = true;
      ghostShip.rotation.y = Math.atan2(-pz, px);
      if (ac) [196, 233, 277].forEach(function (f, k) { voice(sfxBus, f, ac.currentTime + k * 0.5, 1.2, 0.8, 2.5, 'sine', 0.03); });
    }
    ghost.t += dt * (ghost.spook > 0 ? 2.5 : 1);
    if (ghost.spook > 0) ghost.spook -= dt;
    const e = ghost.t / ghost.dur;
    if (e >= 1 || nightK < 0.5) { ghost.on = false; ghostShip.visible = false; ghost.wait = 60 + Math.random() * 90; return; }
    ghost.x = ghost.ax + (ghost.bx - ghost.ax) * e; ghost.z = ghost.az + (ghost.bz - ghost.az) * e;
    ghost.y = 0.6 + Math.sin(clock * 0.9) * 0.25;
    ghostShip.position.set(ghost.x, ghost.y, ghost.z);
    ghostShip.rotation.z = Math.sin(clock * 0.7) * 0.05;
    ghostMat.opacity = 0.45 * Math.min(1, e * 6, (1 - e) * 6) * (0.75 + Math.sin(clock * 3) * 0.25);
  }
  // the sea monster: three humps and a smiley head that come up out of the water
  const monster = new THREE.Group();
  (function () {
    const b = new Builder(), mc = C(0x5fbf8f), belly = C(0xd8f0a0);
    [-1.3, -0.5, 0.3].forEach(function (hx, k) {
      const r = 0.42 - k * 0.06;
      b.add(new THREE.TorusGeometry(r, 0.2, 6, 10, Math.PI), M(hx, -0.1, 0, 1, 1, 1), mc);
      b.add(CONE, M(hx, r + 0.22, 0, 0.08, 0.2, 0.08), C(0xffb84f));
    });
    b.add(CYL, M(1.05, 0.45, 0, 0.2, 1.1, 0.2, 0, 0, -0.3), mc);
    b.add(ICO1, M(1.25, 1.05, 0, 0.36, 0.3, 0.3), mc);
    b.add(ICO1, M(1.45, 0.95, 0, 0.18, 0.12, 0.2), belly);
    [[-0.13], [0.13]].forEach(function (q) {
      b.add(ICO1, M(1.38, 1.22, q[0], 0.09, 0.09, 0.09), K.white);
      b.add(ICO, M(1.45, 1.23, q[0], 0.045, 0.045, 0.045), K.dark);
    });
    b.add(CONE, M(1.15, 1.38, -0.12, 0.05, 0.18, 0.05, 0.3), C(0xffb84f));
    b.add(CONE, M(1.15, 1.38, 0.12, 0.05, 0.18, 0.05, -0.3), C(0xffb84f));
    const m = new THREE.Mesh(b.build(), townMat);
    m.castShadow = true;
    monster.add(m);
  })();
  monster.visible = false;
  monster.scale.setScalar(1.6);
  scene.add(monster);
  const sea = { on: false, t: 0, dur: 10, wait: 30 + Math.random() * 40, x: 0, y: 0, z: 0, hop: 0 };
  eggs.push({ who: sea, live: () => sea.on, tap: function () {
    say(sea, pickLine(['BLUB BLUB!', 'HELLO THERE!', 'I AM FRIENDLY!', 'SPLOOSH!']));
    sea.hop = 0.8;
    for (let k = 0; k < 10; k++) spark(sea.x + (Math.random() - 0.5) * 2, 0.1, sea.z + (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, 2 + Math.random() * 2, (Math.random() - 0.5) * 2, K.water, 0.1, 0.8, 6);
    if (ac) { tone(160, 0.3, 'sine', 0.15, 0, 90); tone(240, 0.3, 'sine', 0.1, 0.15, 120); }
  } });
  const deepWater = (x, z) => {
    const gx = Math.floor(x / T + N / 2), gz = Math.floor(z / T + N / 2);
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
      const a = gx + dx, b = gz + dz;
      if (inb(a, b) && (land[b * N + a] || kind[b * N + a])) return false;
    }
    return !farSolid(x, z);
  };
  function updateMonster(dt) {
    if (!sea.on) {
      if (nightK < 0.2 && weather !== 1 && started && !walking) sea.wait -= dt;
      if (sea.wait > 0) return;
      for (let tries = 0; tries < 20; tries++) {
        const a = Math.random() * 6.28, r = 12 + Math.random() * 16 + cam.dist * 0.15;
        const x = cam.tx + Math.cos(a) * r, z = cam.tz + Math.sin(a) * r;
        if (!deepWater(x, z)) continue;
        Object.assign(sea, { on: true, t: 0, x: x, z: z });
        monster.position.set(x, -2, z);
        monster.rotation.y = Math.random() * 6.28;
        monster.visible = true;
        for (let k = 0; k < 12; k++) spark(x + (Math.random() - 0.5) * 3, 0.1, z + (Math.random() - 0.5) * 3, 0, 2 + Math.random() * 2, 0, K.white, 0.12, 0.8, 6);
        splashSfx();
        return;
      }
      sea.wait = 10;
      return;
    }
    sea.t += dt;
    const e = sea.t / sea.dur;
    if (e >= 1) { sea.on = false; monster.visible = false; sea.wait = 50 + Math.random() * 80; return; }
    const up = Math.min(1, e * 6, (1 - e) * 6);
    if (sea.hop > 0) sea.hop -= dt;
    const hop = sea.hop > 0 ? Math.sin((1 - sea.hop / 0.8) * Math.PI) * 0.8 : 0;
    sea.y = -1.6 + up * 1.4 + Math.sin(clock * 2) * 0.1 + hop;
    monster.position.y = sea.y;
    monster.rotation.y += dt * 0.25;
    monster.rotation.z = Math.sin(clock * 1.5) * 0.06;
  }

  // ---------- Saying hello: tap a villager, sheep or duck ----------
  const bubbles = [];
  function say(who, text) {
    const el = document.createElement('div');
    el.className = 'bubble';
    el.textContent = text;
    ui.appendChild(el);
    bubbles.push({ el: el, who: who, t: 1.9 });
  }
  function updateBubbles(dt) {
    const r = view.getBoundingClientRect();
    for (let n = bubbles.length - 1; n >= 0; n--) {
      const b = bubbles[n];
      b.t -= dt;
      if (b.t <= 0) { b.el.remove(); bubbles.splice(n, 1); continue; }
      _v.set(b.who.x, b.who.y + 1.0, b.who.z).project(camera);
      b.el.style.left = ((_v.x + 1) / 2 * r.width) + 'px';
      b.el.style.top = ((1 - _v.y) / 2 * r.height) + 'px';
      b.el.style.opacity = Math.min(1, b.t * 3);
    }
  }
  const HELLOS = ['HI!', 'NICE TOWN!', 'LOVELY DAY!', 'I LIVE HERE!', '♥'];
  function greet(px, py) {
    const r = view.getBoundingClientRect();
    let best = null, bd = 30;
    const all = villagers.concat(animals);
    for (let n = 0; n < all.length; n++) {
      const w = all[n];
      if (w.bye || w.x === undefined) continue;
      _v.set(w.x, w.y + 0.3, w.z).project(camera);
      const d = Math.hypot(r.left + (_v.x + 1) / 2 * r.width - px, r.top + (1 - _v.y) / 2 * r.height - py);
      if (d < bd) { bd = d; best = w; }
    }
    for (let n = 0; n < eggs.length; n++) {            // ghost ship and sea monster are big: easy to tap
      const g = eggs[n];
      if (!g.live()) continue;
      _v.set(g.who.x, g.who.y + 1.2, g.who.z).project(camera);
      const d = Math.hypot(r.left + (_v.x + 1) / 2 * r.width - px, r.top + (1 - _v.y) / 2 * r.height - py);
      if (d < (g.r || 70) && _v.z < 1) { g.tap(); return true; }
    }
    if (!best) return false;
    const again = best.tapAt !== undefined && clock - best.tapAt < 10;
    best.tapAt = clock;
    if (again) {                         // tapped again: they scoot off the block so you can build there
      shoo(best);
      say(best, best.type === SHEEP ? pickLine(['BAA?!', 'BAA BAA!', 'MAAAH!']) : best.type === DUCK ? pickLine(['QUACK QUACK!', 'FLAP FLAP!']) :
        best.type === CAT ? pickLine(['HMPH!', 'MROW!', 'FINE, FINE...']) : best.type === DOG ? pickLine(['WOOF! COME ON!', 'ARF! THIS WAY!']) :
        pickLine(['EXCUSE ME!', 'OOPS, SORRY!', 'OUT OF YOUR WAY!', 'ON MY WAY!', 'BUILD AWAY!', 'I WILL MOVE!']));
      pluck(9 + Math.floor(Math.random() * 3)); pluck(6 + Math.floor(Math.random() * 3), 0.1);
      return true;
    }
    best.wait = 1.7; best.jump = 0.5;
    const hi = STYLES[styleN % STYLES.length].hi;
    say(best, best.type === SHEEP ? 'BAA!' : best.type === DUCK ? 'QUACK!' : best.type === CAT ? pickLine(['MEOW!', 'PURRR...', 'MEW?']) :
      best.type === DOG ? pickLine(['WOOF!', 'ARF ARF!', 'BARK!']) : villagerLine());
    if (best.type === CAT || best.type === DOG) {        // pets get a little shower of hearts
      for (let n = 0; n < 6; n++) spark(best.x, best.y + 0.4, best.z, (Math.random() - 0.5) * 1.2, 1.6 + Math.random(), (Math.random() - 0.5) * 1.2, K.pink, 0.07, 0.9, 2);
    }
    void hi;
    pluck(7 + Math.floor(Math.random() * 4)); pluck(9 + Math.floor(Math.random() * 3), 0.12);
    return true;
  }

  // ---------- Weather: rain, falling leaves or snow drifting down round the camera ----------
  const WN = 500;
  const wArr = new Float32Array(WN * 3);
  for (let n = 0; n < WN; n++) { wArr[n * 3] = (Math.random() - 0.5) * 70; wArr[n * 3 + 1] = Math.random() * 24; wArr[n * 3 + 2] = (Math.random() - 0.5) * 70; }
  const wGeo = new THREE.BufferGeometry();
  wGeo.setAttribute('position', new THREE.BufferAttribute(wArr, 3));
  const wMat = new THREE.PointsMaterial({ size: 0.16, color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false, fog: false });
  const wPts = new THREE.Points(wGeo, wMat);
  wPts.frustumCulled = false; wPts.visible = false;
  scene.add(wPts);
  let rainGain = null;
  function startRain() {
    const src = ac.createBufferSource(), flt = ac.createBiquadFilter();
    rainGain = ac.createGain();
    src.buffer = noiseBuf; src.loop = true;
    flt.type = 'lowpass'; flt.frequency.value = 2600;
    rainGain.gain.value = weather === 1 ? 0.045 : 0;
    src.connect(flt); flt.connect(rainGain); rainGain.connect(sfxBus);
    src.start();
  }
  let wxNow = 0;                     // the weather to show: the island's, or the next one's when sailing there
  function setWeatherFx(w) {
    const weather = wxNow = w === undefined ? styleWeather() : w;
    wPts.visible = weather > 0;
    wMat.size = [0.16, 0.13, 0.26, 0.24][weather];
    wMat.color.set([0xffffff, 0xd6ecff, 0xf2a03c, 0xffffff][weather]);
    wGeo.setDrawRange(0, [0, WN, 110, 380][weather]);
    if (rainGain) rainGain.gain.setTargetAtTime(weather === 1 ? 0.045 : 0, ac.currentTime, 0.6);
  }
  const styleWeather = () => weather;
  function updateWeather(dt) {
    const weather = wxNow;
    if (!weather) return;
    const fall = [0, 24, 1.5, 2.2][weather], drift = [0, 0.4, 1.6, 1.0][weather];
    for (let n = 0; n < WN; n++) {
      wArr[n * 3 + 1] -= fall * dt * (0.8 + (n % 5) * 0.1);
      wArr[n * 3] += Math.sin(clock * 0.9 + n) * drift * dt;
      if (wArr[n * 3 + 1] < 0) wArr[n * 3 + 1] += 24;
    }
    wGeo.attributes.position.needsUpdate = true;
    const ws = Math.max(1, cam.dist * fitK / 46);
    wPts.position.set(cam.tx, 0, cam.tz);
    wPts.scale.set(ws, Math.min(3, ws), ws);
  }

  // ---------- The island's look: style + weather set every colour, then everything is redrawn ----------
  function paint() {                 // every colour things are built with, for this style and weather
    const st = STYLES[styleN % STYLES.length], w = weather;
    RH = st.rh;
    for (let k = 0; k < 6; k++) {
      WALLS[k] = st.walls[k]; ROOFS[k] = st.roofs[k];
      wallC[k].set(st.walls[k]); roofC[k].set(st.roofs[k]);
      if (w === 3) roofC[k].lerp(K.white, 0.7);                 // snow on the roofs
    }
    TC.grass.set(st.grass); TC.grass2.set(st.grass2); TC.high.set(st.high);
    TC.sand.set(st.sand); TC.cliff.set(st.cliff); TC.deep.set(st.deep);
    TC.rock.copy(TC.cliff).lerp(C(0x8e8a86), 0.55); TC.snow.set(0xf6f9fc);
    K.leaf.set(0x4fb04a); K.leaf2.set(0x7ccf5a); K.pine.set(0x2f8f5a); K.pine2.set(0x3fa56a);
    K.palm.set(0x5cc24a); K.pink.set(0xff9ec4); K.pink2.set(0xffc4dc);
    if (w === 2) {
      const gold = C(0xdcb65a);
      TC.grass.lerp(gold, 0.55); TC.grass2.lerp(gold, 0.45); TC.high.lerp(gold, 0.5);
      K.leaf.set(0xe08a3c); K.leaf2.set(0xf2b84b); K.pink.set(0xc9502f); K.pink2.set(0xe57a3c);
    } else if (w === 3) {
      const snow = C(0xf4f8fa);
      TC.grass.lerp(snow, 0.9); TC.grass2.lerp(snow, 0.95); TC.high.lerp(snow, 0.95); TC.sand.lerp(snow, 0.5); TC.cliff.lerp(snow, 0.35);
      K.leaf.set(0xdfe9ec); K.leaf2.set(0xffffff); K.pink.set(0xe3eaee); K.pink2.set(0xffffff);
      K.pine.set(0x5f9a84); K.pine2.set(0xeaf2f2); K.palm.set(0x9fc8b0);
    }
  }
  // the colours of the sea and sky
  function airOf(sty, w) {
    const st = STYLES[sty % STYLES.length], sea = C(st.water);
    if (w === 1) sea.lerp(C(0x7f9aa8), 0.35); else if (w === 3) sea.lerp(C(0x9fc0cc), 0.4);
    return { water: sea, sky: C([0xa6e3ff, 0x9fb4c2, 0xc4e0ea, 0xd6e4ec][w]), deep: C(st.deep) };
  }
  function setAir(a, b, k) {         // a, or on the way from a to b while sailing
    WATER_DAY.copy(a.water).lerp(b.water, k); SKY_DAY.copy(a.sky).lerp(b.sky, k);
    seabed.material.color.copy(a.deep).lerp(b.deep, k); shoreU.uDeep.value.copy(seabed.material.color);
    applyNight();
  }
  function applyLook() {
    paint();
    const air = airOf(styleN, weather);
    for (let v = 0; v < NATURE_N; v++) { natureGeo[v].dispose(); natureGeo[v] = makeNature(v); }
    boats.forEach(function (bt) { bt.m.geometry = boatGeo(styleN % STYLES.length); });
    const hol = holiday();
    hatMesh.geometry = hatGeos[hol] || hatGeos.christmas;
    showHoliday();
    setWeatherFx();
    placeSnowmen();
    showColour();
    showLook();
    redrawAll();
    setAir(air, air, 0);
  }
  const styleBtn = document.getElementById('styleBtn');
  const weatherLbl = document.getElementById('weatherLbl'), weatherIco = document.getElementById('weatherIco');
  function showLook() {
    if (styleBtn) styleBtn.textContent = 'STYLE: ' + STYLES[styleN % STYLES.length].name;
    if (weatherLbl) weatherLbl.textContent = WEATHERS[weather];
    if (weatherIco) weatherIco.setAttribute('fill', ['#ffb52e', '#5a9be0', '#e8873a', '#bfe3f2'][weather]);
  }
  function nextStyle() {
    styleN = (styleN + 1) % STYLES.length;
    brush.nature = STYLES[styleN].tree;
    applyLook(); dirty = true;
    blipSfx(); toast(STYLES[styleN].name + ' STYLE');
  }
  const holidayBtn = document.getElementById('holidayBtn');
  function showHoliday() {
    if (holidayBtn) holidayBtn.textContent = 'HOLIDAY: ' + (holidayPick === 'auto' ? 'AUTO (' + HOLINAME[autoHoliday()] + ')' : holidayPick === 'off' ? 'OFF' : HOLINAME[holidayPick]);
  }
  function nextHoliday() {
    const order = ['auto', 'halloween', 'christmas', 'newyear', 'off'];
    holidayPick = order[(order.indexOf(holidayPick) + 1) % order.length];
    try { localStorage.setItem('cozyCove.holiday', holidayPick); } catch (e) { /* storage can be off */ }
    applyLook(); syncFar();
    blipSfx();
    const h = holiday();
    toast(h ? 'HAPPY ' + HOLINAME[h] + '!' : 'NO HOLIDAY');
  }
  if (holidayBtn) holidayBtn.addEventListener('click', function () { unlockAudio(); nextHoliday(); });
  function nextWeather() {
    weather = (weather + 1) % WEATHERS.length;
    applyLook(); dirty = true;
    blipSfx(); toast(WEATHERS[weather]);
  }
  if (styleBtn) styleBtn.addEventListener('click', function () { unlockAudio(); nextStyle(); });
  const weatherBtn = document.getElementById('weather'), photoBtn = document.getElementById('photo');
  if (weatherBtn) weatherBtn.addEventListener('click', function () { unlockAudio(); nextWeather(); });
  // PHOTO: draw one clean frame (no build cursor), show it, and offer to save it to the device.
  // It also becomes this island's picture on the MY ISLANDS screen.
  const photoView = document.getElementById('photoView'), photoImg = document.getElementById('photoImg');
  let photoURL = '', photoAt = 0, photoKept = false;
  // The Gallery keeps each photo here. The file saved to the device has the same time in its name, so the
  // Gallery knows the two are one picture.
  const photoShelf = MickleKeep.open('cozyCove.photos', { picture: function (e) { return e.img; }, info: function (e) { return { title: e.title }; } });
  const photoKeep = document.getElementById('photoKeep');
  function cleanFrame() {
    const was = cursorMesh.visible;
    cursorMesh.visible = false;
    renderer.render(scene, camera);
    cursorMesh.visible = was;
  }
  if (photoBtn) photoBtn.addEventListener('click', function () {
    unlockAudio();
    try {
      cleanFrame();
      photoURL = view.toDataURL('image/png');
      photoAt = Date.now(); photoKept = false;
      photoKeep.textContent = 'SAVE TO GALLERY'; photoKeep.disabled = false;
      photoImg.src = photoURL;
      photoView.hidden = false;
      captureThumb(true);
      tone(1200, 0.06, 'sine', 0.06); tone(900, 0.1, 'sine', 0.05, 0.07);
      if (ac) puff(sfxBus, ac.currentTime, 0.12, 4000, 0.08);       // click!
    } catch (e) { toast("CAN'T TAKE A PICTURE HERE"); }
  });
  photoKeep.addEventListener('click', function () {
    if (photoKept) { MickleGallery.open(); return; }
    const at = photoAt, c = document.createElement('canvas');
    photoKeep.disabled = true;
    c.width = photoImg.naturalWidth; c.height = photoImg.naturalHeight;
    c.getContext('2d').drawImage(photoImg, 0, 0);
    photoShelf.save({ id: at, at: at, title: islandName() || 'COZY COVE', img: c.toDataURL('image/jpeg', 0.92) }).then(function (ok) {
      if (at !== photoAt) return;
      photoKept = !!ok;
      photoKeep.disabled = false;
      photoKeep.textContent = ok ? 'SEE GALLERY' : 'NO ROOM LEFT';
      if (ok) tone(1320, 0.12, 'sine', 0.05);
    });
  });
  document.getElementById('photoSave').addEventListener('click', function () {
    try {
      const a = document.createElement('a');
      a.href = photoURL;
      a.download = 'cozy-cove-' + photoAt + '.png';
      document.body.appendChild(a); a.click(); a.remove();
      toast('SAVED TO YOUR DOWNLOADS');
    } catch (e) { toast("CAN'T SAVE HERE"); }
    photoView.hidden = true;
  });
  document.getElementById('photoClose').addEventListener('click', function () { photoView.hidden = true; });

  // ---------- Cursor ----------
  const cursorMesh = new THREE.Mesh(
    new THREE.RingGeometry(1.42, 1.72, 4, 1, Math.PI / 4),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthTest: false, side: THREE.DoubleSide, fog: false })
  );
  cursorMesh.rotation.x = -Math.PI / 2;
  cursorMesh.renderOrder = 10;
  cursorMesh.visible = false;
  scene.add(cursorMesh);
  let cur = -1;

  // ---------- Sound and music (all made with WebAudio, no files) ----------
  // Everything is soft sine tones through a gentle reverb. Sound effects go to sfxBus, the
  // music (slow pad chords, a few kalimba notes, quiet sea wash) to musicBus.
  let ac = null, master = null, sfxBus = null, musicBus = null, noiseBuf = null;
  let musicOn = true;
  try { musicOn = localStorage.getItem('cozyCove.music') !== 'off'; } catch (e) { /* storage can be off */ }
  function unlockAudio() {
    if (!ac) {
      try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { ac = null; return; }
      master = ac.createGain(); master.gain.value = 0.9; master.connect(ac.destination);
      // reverb: a burst of noise that fades away
      const len = Math.floor(ac.sampleRate * 2.8), imp = ac.createBuffer(2, len, ac.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = imp.getChannelData(ch);
        for (let n = 0; n < len; n++) d[n] = (Math.random() * 2 - 1) * Math.pow(1 - n / len, 2.8);
      }
      const verb = ac.createConvolver(), wet = ac.createGain();
      verb.buffer = imp; wet.gain.value = 0.45;
      verb.connect(wet); wet.connect(master);
      // sound effects go through a gentle compressor, so a pile-up of sounds never gets harsh
      const comp = ac.createDynamicsCompressor();
      comp.threshold.value = -22; comp.knee.value = 18; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.25;
      comp.connect(master); comp.connect(verb);
      sfxBus = ac.createGain(); sfxBus.connect(comp);
      musicBus = ac.createGain(); musicBus.gain.value = musicOn ? 1 : 0;
      musicBus.connect(master); musicBus.connect(verb);
      noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
      const nd = noiseBuf.getChannelData(0);
      for (let n = 0; n < nd.length; n++) nd[n] = Math.random() * 2 - 1;
      startSea();
      startRain();
      chordT = noteT = ac.currentTime + 0.4;
    }
    if (ac.state === 'suspended') ac.resume();
  }
  // one note: fade in over `attack`, stay for `hold`, then die away over about `release`
  function voice(bus, f, t, attack, hold, release, type, vol, slide) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + attack + hold + release * 0.6);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.setValueAtTime(vol, t + attack + hold);
    g.gain.setTargetAtTime(0.0001, t + attack + hold, release / 4);
    o.connect(g); g.connect(bus);
    o.start(t); o.stop(t + attack + hold + release * 1.6);
  }
  // ---- keeping fast tappers from flooding the speakers ----
  // * each kind of sound has a shortest gap between plays (sfxReady)
  // * only so many effect notes play at once (SFX_MAX); extra ones are skipped
  // * a quick run of sounds gets quieter and quieter, and recovers when things calm down
  const SFX_MAX = 10, lastSfx = {};
  let sfxLive = [], busy = 0, busyT = 0;
  function sfxReady(key, gapMs) {
    const now = performance.now();
    if (now - (lastSfx[key] || 0) < gapMs) return false;
    lastSfx[key] = now;
    return true;
  }
  function sfxRoom(ends) {
    const now = ac.currentTime;
    sfxLive = sfxLive.filter((t) => t > now);
    if (sfxLive.length >= SFX_MAX) return false;
    sfxLive.push(ends);
    return true;
  }
  function sfxVol(v) {                 // called once per sound: busier = softer
    const now = performance.now();
    busy = Math.max(0, busy - (now - busyT) / 400) + 1;
    busyT = now;
    return v / (1 + Math.max(0, busy - 2) * 0.35);
  }
  function tone(f, dur, type, vol, when, slide) {
    if (!ac) return;
    const t = ac.currentTime + (when || 0);
    if (!sfxRoom(t + dur * 1.6)) return;
    voice(sfxBus, f, t, 0.012, 0, dur, type, vol * sfxDuck, slide);
  }
  let sfxDuck = 1;                     // set for the length of one sound by playSfx
  function playSfx(key, gapMs, fn) {
    if (!ac || !sfxReady(key, gapMs)) return;
    sfxDuck = sfxVol(1);
    try { fn(); } finally { sfxDuck = 1; }
  }
  // a soft puff of filtered noise (water, earth, leaves)
  function puff(bus, t, dur, freq, vol) {
    if (bus === sfxBus) { if (!sfxRoom(t + dur)) return; vol *= sfxDuck; }
    const src = ac.createBufferSource(), flt = ac.createBiquadFilter(), g = ac.createGain();
    src.buffer = noiseBuf; src.loop = true;
    flt.type = 'lowpass'; flt.frequency.setValueAtTime(freq, t);
    flt.frequency.exponentialRampToValueAtTime(Math.max(120, freq * 0.35), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.03);
    g.gain.setTargetAtTime(0.0001, t + 0.03, dur / 4);
    src.connect(flt); flt.connect(g); g.connect(bus);
    src.start(t, Math.random() * 1.5); src.stop(t + dur + 0.2);
  }
  const SCALE = [0, 2, 4, 7, 9];
  const noteF = (n) => 261.63 * Math.pow(2, (SCALE[n % 5] + 12 * Math.floor(n / 5)) / 12);
  // a kalimba-ish pluck: a round sine with two faint, quick overtones
  function kalimba(bus, f, t, vol) {
    voice(bus, f, t, 0.006, 0, 0.9, 'sine', vol);
    voice(bus, f * 2, t, 0.004, 0, 0.3, 'sine', vol * 0.22);
    voice(bus, f * 3.01, t, 0.003, 0, 0.12, 'sine', vol * 0.1);
  }
  function pluck(n, when) {
    if (!ac) return;
    const t = ac.currentTime + (when || 0);
    if (!sfxRoom(t + 0.9)) return;
    kalimba(sfxBus, noteF(n), t, 0.2 * sfxDuck);
  }
  // building plays a little tune that wanders up and back down instead of climbing forever
  const TUNE = [0, 2, 4, 5, 7, 5, 4, 2, 3, 5, 7, 9, 7, 5, 4, 2];
  let combo = 0, lastPlace = 0;
  function placeNote(extra) {
    // dragging across many cells plays the tune at a steady walk, not a machine-gun
    playSfx('place', 90, function () {
      const now = performance.now();
      combo = now - lastPlace < 2500 ? combo + 1 : 0;
      lastPlace = now;
      tone(120, 0.1, 'sine', 0.2, 0, 62);                     // the soft "thock" of setting it down
      pluck(TUNE[combo % TUNE.length] + Math.min(extra || 0, 5), 0.015);
    });
  }
  function splashSfx() {
    playSfx('splash', 140, function () {
      tone(250, 0.3, 'sine', 0.13, 0, 120);
      tone(520, 0.09, 'sine', 0.04, 0.07, 760);
      puff(sfxBus, ac.currentTime, 0.55, 1100, 0.09);
    });
  }
  function digSfx() {
    playSfx('dig', 110, function () {
      puff(sfxBus, ac.currentTime, 0.35, 800, 0.11);
      tone(330, 0.3, 'sine', 0.11, 0, 220);
      tone(247, 0.42, 'sine', 0.08, 0.1, 165);
    });
  }
  const softSfx = () => playSfx('soft', 90, function () { tone(392, 0.14, 'sine', 0.05); });
  const blipSfx = () => playSfx('blip', 110, function () { tone(660, 0.22, 'sine', 0.07); tone(880, 0.3, 'sine', 0.06, 0.08); });
  const fanfare = () => { [5, 7, 9, 10, 12, 14].forEach((n, k) => pluck(n, k * 0.14)); };

  // ---- music ----
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const CHORDS = [[48, 55, 64, 71, 74], [45, 52, 60, 67, 71], [41, 53, 57, 64, 67], [43, 50, 59, 64, 69]];
  const MELODY = [72, 74, 76, 79, 81, 84, 86, 88];
  let chordT = 0, noteT = 0, chordN = 0, melN = 3;
  function startSea() {
    const src = ac.createBufferSource(), flt = ac.createBiquadFilter(), g = ac.createGain();
    const lfo = ac.createOscillator(), depth = ac.createGain();
    src.buffer = noiseBuf; src.loop = true;
    flt.type = 'lowpass'; flt.frequency.value = 520;
    g.gain.value = 0.03;
    lfo.frequency.value = 0.09; depth.gain.value = 0.022;     // waves washing in and out
    lfo.connect(depth); depth.connect(g.gain);
    src.connect(flt); flt.connect(g); g.connect(musicBus);
    src.start(); lfo.start();
  }
  function tickMusic() {
    if (!ac || ac.state !== 'running') return;
    const now = ac.currentTime;
    if (chordT < now - 1) chordT = noteT = now + 0.2;        // the tab was asleep: start again from here
    while (chordT < now + 1) {
      const ch = CHORDS[chordN++ % CHORDS.length];
      for (let k = 0; k < ch.length; k++) {
        const f = mtof(ch[k]), v = k === 0 ? 0.05 : 0.028;
        voice(musicBus, f, chordT + k * 0.25, 3, 3.5, 5, 'sine', v);
        voice(musicBus, f * 1.003, chordT + k * 0.25, 3.4, 3, 5, 'sine', v * 0.6);
      }
      chordT += 9;
    }
    while (noteT < now + 0.5) {
      if (Math.random() < 0.3) {
        melN = Math.max(0, Math.min(MELODY.length - 1, melN + Math.floor(Math.random() * 5) - 2));
        kalimba(musicBus, mtof(MELODY[melN]), noteT + Math.random() * 0.05, 0.045);
      }
      noteT += 0.75;
    }
  }
  const musicBtn = document.getElementById('musicBtn');
  function showMusic() { if (musicBtn) musicBtn.textContent = 'MUSIC: ' + (musicOn ? 'ON' : 'OFF'); }
  function toggleMusic() {
    musicOn = !musicOn;
    try { localStorage.setItem('cozyCove.music', musicOn ? 'on' : 'off'); } catch (e) { /* storage can be off */ }
    unlockAudio();
    if (ac) musicBus.gain.setTargetAtTime(musicOn ? 1 : 0, ac.currentTime, 0.4);
    showMusic();
  }
  if (musicBtn) musicBtn.addEventListener('click', toggleMusic);
  showMusic();

  // ---------- Toast, stats, milestones ----------
  const toastEl = document.getElementById('toast');
  function toast(text, big) {
    toastEl.textContent = text;
    toastEl.className = '';
    void toastEl.offsetWidth;
    toastEl.className = big ? 'show big' : 'show';
  }
  const MILES = [[1, 'YOUR FIRST HOUSE!'], [5, 'A LITTLE VILLAGE!'], [10, 'A COZY TOWN!'], [20, 'A BUSY TOWN!'],
    [35, 'A BIG TOWN!'], [50, 'A SEASIDE CITY!'], [75, 'A GRAND CITY!'], [100, 'AN ISLAND KINGDOM!']];
  let mile = 0, homes = 0, maxTop = 4;
  const statEl = document.getElementById('stat');
  // ---------- Towns: every cluster of 3+ homes (joined up by touching or by paths) is a town ----------
  const TOWN_A = ['MAPLE', 'APPLE', 'PINE', 'ROSE', 'FIDDLE', 'BUTTER', 'CANDLE', 'DAISY', 'FOGGY', 'HAZEL', 'JUNIPER', 'LANTERN',
    'MARIGOLD', 'NUTMEG', 'ORCHARD', 'POPPY', 'PUDDING', 'SAFFRON', 'TEACUP', 'WAFFLE', 'BLUEBELL', 'GINGER', 'HOLLY', 'MUFFIN'];
  const TOWN_B = ['TOWN', 'VILLE', 'VILLAGE', 'HOLLOW', 'CROSSING', 'FALLS', 'GLEN', 'BROOK', 'FIELD', 'WOOD', 'MILL', 'PORT', 'END', 'GATE'];
  let townNames = {}, towns = [];
  const townLayer = document.getElementById('townLabels');
  function newTownName() {
    const taken = Object.keys(townNames).map((k) => townNames[k]);
    for (let n = 0; n < 60; n++) {
      const nm = TOWN_A[Math.floor(Math.random() * TOWN_A.length)] + ' ' + TOWN_B[Math.floor(Math.random() * TOWN_B.length)];
      if (taken.indexOf(nm) < 0) return nm;
    }
    return 'NEW TOWN';
  }
  const isTownCell = (i) => kind[i] === HOUSE || kind[i] === SPECIAL || kind[i] === PATH || isBridge(i);
  function findTowns(quiet) {
    const seen = new Uint8Array(N * N), comps = [];
    for (let i0 = 0; i0 < N * N; i0++) {
      if (seen[i0] || !(kind[i0] === HOUSE || kind[i0] === SPECIAL)) continue;
      const stack = [i0], cells = [];
      seen[i0] = 1;
      while (stack.length) {
        const i = stack.pop(), x = cx(i), z = cz(i);
        cells.push(i);
        for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, nz = z + dz;
          if (!inb(nx, nz)) continue;
          const n = nz * N + nx;
          if (!seen[n] && isTownCell(n)) { seen[n] = 1; stack.push(n); }
        }
      }
      let h = 0, ppl = 0, sx = 0, sz = 0, nb = 0, top = 0;
      cells.forEach(function (i) {
        if (kind[i] === HOUSE) { h++; ppl += hgt[i]; }
        if (kind[i] === HOUSE || kind[i] === SPECIAL) { sx += wx(cx(i)); sz += wx(cz(i)); nb++; top = Math.max(top, topOf(i)); }
      });
      if (h >= 3) comps.push({ cells: cells, homes: h, people: ppl, x: sx / nb, z: sz / nb, y: top + 1.4 });
    }
    comps.sort((a, b) => b.homes - a.homes);
    const used = {}, founded = [];
    comps.forEach(function (c) {
      const votes = {};
      let best = 0, bestN = 0;
      c.cells.forEach(function (i) { const t = twn[i]; if (t && !used[t] && townNames[t]) { votes[t] = (votes[t] || 0) + 1; if (votes[t] > bestN) { best = t; bestN = votes[t]; } } });
      if (!best) {
        for (let t = 1; t < 250; t++) if (!used[t] && !townNames[t]) { best = t; break; }
        if (!best) for (let t = 1; t < 250; t++) if (!used[t]) { best = t; break; }
        townNames[best] = newTownName();
        founded.push(best);
      }
      used[best] = 1;
      c.id = best;
    });
    twn.fill(0);
    comps.forEach(function (c) { c.cells.forEach(function (i) { twn[i] = c.id; }); });
    // forget names of towns that are long gone, but keep a few in case they come back
    const ids = Object.keys(townNames);
    if (ids.length > 40) ids.forEach(function (k) { if (!used[k]) delete townNames[k]; });
    // labels: reuse the ones we have, add or drop the rest
    const keep = {};
    comps.forEach(function (c) {
      let t = towns.find((o) => o.id === c.id);
      if (!t) {
        const el = document.createElement('button');
        el.type = 'button';
        el.className = 'townLabel';
        el.innerHTML = '<span class="tn"></span><span class="th"></span>';
        townLayer.appendChild(el);
        t = { id: c.id, el: el };
        el.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
        el.addEventListener('click', function (e) { e.stopPropagation(); renameTown(t); });
      }
      t.x = c.x; t.y = c.y; t.z = c.z; t.homes = c.homes;
      t.el.firstChild.textContent = townNames[c.id];
      t.el.lastChild.textContent = c.homes + ' HOMES · ' + c.people + ' PEOPLE';
      keep[c.id] = t;
    });
    towns.forEach(function (t) { if (!keep[t.id]) t.el.remove(); });
    towns = comps.map((c) => keep[c.id]);
    if (founded.length && !quiet) {
      toast('NEW TOWN: ' + townNames[founded[0]] + '!', true);
      fanfare();
    }
  }
  function renameTown(t) {
    if (t.editing) return;
    t.editing = true;
    const box = document.createElement('input');
    box.type = 'text'; box.maxLength = 18; box.value = townNames[t.id] || ''; box.className = 'townEdit';
    t.el.replaceWith(box);
    box.style.left = t.el.style.left; box.style.top = t.el.style.top;
    box.focus(); box.select();
    let done = false;
    const finish = function () {
      if (done) return;
      done = true;
      const v = box.value.toUpperCase().replace(/\s+/g, ' ').trim().slice(0, 18);
      if (v) townNames[t.id] = v;
      t.el.firstChild.textContent = townNames[t.id];
      box.replaceWith(t.el);
      t.editing = false;
      dirty = true;
    };
    box.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
    box.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter') finish(); if (e.key === 'Escape') { box.value = townNames[t.id]; finish(); } });
    box.addEventListener('blur', finish);
  }
  // NAMES (top left, or T) hides and shows the town names; remembered for next time
  let namesOn = true;
  try { namesOn = localStorage.getItem('cozyCove.names') !== '0'; } catch (e) { /* fine */ }
  const namesBtn = document.getElementById('namesBtn');
  function showNamesBtn() { namesBtn.classList.toggle('off', !namesOn); document.getElementById('namesLbl').textContent = namesOn ? 'NAMES' : 'NO NAMES'; }
  function toggleNames() {
    namesOn = !namesOn;
    try { localStorage.setItem('cozyCove.names', namesOn ? '1' : '0'); } catch (e) { /* fine */ }
    showNamesBtn(); blipSfx();
    toast(namesOn ? 'TOWN NAMES ON' : 'TOWN NAMES HIDDEN');
  }
  namesBtn.addEventListener('click', function () { unlockAudio(); toggleNames(); });
  showNamesBtn();
  // town names float over their towns; they fade when you zoom right in on the houses
  function placeTownLabels() {
    const r = view.getBoundingClientRect(), close = cam.dist * fitK < 24;
    for (let n = 0; n < towns.length; n++) {
      const t = towns[n];
      _v.set(t.x, t.y, t.z).project(camera);
      const off = _v.z > 1 || Math.abs(_v.x) > 1.1 || Math.abs(_v.y) > 1.1 || walking || movie || chart || sail || !namesOn;
      t.el.style.display = off ? 'none' : '';
      if (off) continue;
      t.el.style.left = ((_v.x + 1) / 2 * r.width) + 'px';
      t.el.style.top = ((1 - _v.y) / 2 * r.height) + 'px';
      t.el.style.opacity = close ? 0.35 : 1;
    }
  }

  function showStat() {
    statEl.textContent = (islandName() ? islandName() + ' \u00b7 ' : '') + (towns.length > 1 ? 'TOWNS ' + towns.length + ' \u00b7 ' : '') + 'HOMES ' + homes + ' \u00b7 PEOPLE ' + people;
  }
  function recount(quiet) {
    homes = 0; people = 0; maxTop = 4;
    for (let i = 0; i < N * N; i++) {
      if (kind[i] === HOUSE) { homes++; people += hgt[i]; }
      if (land[i] || kind[i]) maxTop = Math.max(maxTop, topOf(i));
    }
    findTowns(quiet);
    showStat();
    let grassN = 0, shoreN = 0;
    for (let i = 0; i < N * N; i++) { if (land[i] > 0 && kind[i] === NONE) grassN++; else if (isShore(i)) shoreN++; }
    wantA[SHEEP] = Math.min(AMAX[SHEEP], Math.floor(grassN / 10));
    wantA[DUCK] = Math.min(AMAX[DUCK], Math.floor(shoreN / 8));
    wantA[CAT] = Math.min(AMAX[CAT], Math.floor(homes / 4));
    wantA[DOG] = Math.min(AMAX[DOG], Math.floor(people / 5));
    placeSnowmen();
    let hit = false;
    while (mile < MILES.length && homes >= MILES[mile][0]) { mile++; hit = true; }
    if (hit && !quiet) {
      toast(MILES[mile - 1][1], true);
      // the arcade's HIGH SCORES sheet lists every game, so the biggest towns get a board
      if (window.MickleScores) { try { MickleScores.record('cozy-cove', homes); } catch (e) { /* no board, no problem */ } }
      fanfare();
      for (let i = 0; i < N * N; i++) {
        if (kind[i] === HOUSE) burst(wx(cx(i)), levelY(land[i]) + hgt[i] * FH + RH, wx(cz(i)), roofC[col[i] % 6], 5, 3);
      }
    }
  }

  // ---------- Save ----------
  let dirty = false, saveT = 0, night = 0, nightK = 0;
  function islandText() {       // the open island, as it is stored
    const cells = [];
    for (let i = 0; i < N * N; i++) if (land[i] || kind[i]) cells.push(twn[i] ? [i, land[i], kind[i], hgt[i], col[i], vr[i], twn[i]] : [i, land[i], kind[i], hgt[i], col[i], vr[i]]);
    return JSON.stringify({ v: 2, n: N, night: night, mile: mile, style: styleN, weather: weather, towns: townNames, cells: cells });
  }
  function save() {
    if (!curId) return false;
    try {
      localStorage.setItem(islandKey(curId), islandText());
    } catch (e) { storageFull(); return false; }
    const e = entry(curId);
    if (e) {
      const was = e.reach;
      e.homes = homes; e.people = people; e.updated = Date.now(); e.reach = reachOf(land, kind);
      writeIndex();
      if (e.reach !== was && !sail) syncFar();     // it grew: the hexes may have to as well
    }
    moorBoat();
    return true;
  }
  function clearAll() {
    for (let i = 0; i < N * N; i++) {
      land[i] = kind[i] = hgt[i] = col[i] = vr[i] = twn[i] = 0;
      anim[i] = landAnim[i] = null;
    }
  }
  function redrawAll() {
    for (let i = 0; i < N * N; i++) { visH[i] = groundY(i); landAnim[i] = null; }
    for (let i = 0; i < N * N; i++) refresh(i);
    rebuildTerrain();
  }
  function starter() {
    clearAll();
    townNames = {};
    const m = N / 2 - 0.5;
    for (let i = 0; i < N * N; i++) {
      const d = Math.hypot(cx(i) - m, cz(i) - m);
      if (d < 2.3 + rnd(i + 77) * 1.1) land[i] = 1;
    }
    const at = (x, z) => (N / 2 + z) * N + N / 2 + x;
    kind[at(0, 0)] = HOUSE; hgt[at(0, 0)] = 1; col[at(0, 0)] = 0; vr[at(0, 0)] = 3;
    kind[at(0, 1)] = PATH;
    kind[at(-2, 0)] = NATURE; vr[at(-2, 0)] = 0;
    kind[at(1, -2)] = NATURE; vr[at(1, -2)] = 1;
    kind[at(-1, 1)] = NATURE; vr[at(-1, 1)] = 4;
    land[at(1, -2)] = land[at(0, -2)] = land[at(1, -1)] = 2;     // a little hill to start with
    mile = 1;
  }
  // an island as it is stored -> its cells and settings (null if there is nothing there)
  function unpack(text) {
    try {
      const s = JSON.parse(text);
      if (!s || !s.cells || !s.cells.length) return null;
      const u = { style: (s.style | 0) % STYLES.length, weather: (s.weather | 0) % WEATHERS.length, night: s.night ? 1 : 0, mile: s.mile || 0,
        towns: s.towns && typeof s.towns === 'object' ? s.towns : {} };
      ['land', 'kind', 'hgt', 'col', 'vr', 'twn'].forEach(function (k) { u[k] = new Uint8Array(N * N); });
      // islands saved before the map grew were 20 x 20: they move into the middle
      const n = s.n || 20, off = Math.floor((N - n) / 2);
      s.cells.forEach(function (c) {
        const x = c[0] % n + off, z = Math.floor(c[0] / n) + off;
        if (!inb(x, z)) return;
        const i = z * N + x;
        u.land[i] = Math.min(MAXLV, c[1]); u.kind[i] = c[2]; u.hgt[i] = Math.min(MAXH, c[3]); u.col[i] = c[4]; u.vr[i] = c[5]; u.twn[i] = c[6] || 0;
      });
      return u;
    } catch (e) { return null; }
  }
  function load() {
    let u = null;
    try { u = unpack(localStorage.getItem(islandKey(curId))); } catch (e) { /* storage can be off */ }
    if (!u) return false;
    clearAll();
    land.set(u.land); kind.set(u.kind); hgt.set(u.hgt); col.set(u.col); vr.set(u.vr); twn.set(u.twn);
    night = nightK = u.night; styleN = u.style; weather = u.weather; mile = u.mile; townNames = u.towns;
    return true;
  }

  // ---------- Tools ----------
  const TOOLS = ['land', 'mountain', 'river', 'beach', 'house', 'special', 'nature', 'path', 'dock', 'dig'];
  let tool = 'house';
  let colSel = -1;                 // -1 = a surprise colour for every new building
  let lastCol = 0;
  const brush = { nature: 0, path: 0, dock: 0, special: 0, beach: 1, river: 0 };   // river: 0 water, 1 lava
  const toolBtns = Array.from(document.querySelectorAll('#tools [data-tool]'));
  function setTool(t) {
    tool = t;
    toolBtns.forEach((b) => b.classList.toggle('on', b.dataset.tool === t));
    softSfx();
  }
  toolBtns.forEach((b) => b.addEventListener('click', function () { unlockAudio(); setTool(b.dataset.tool); }));
  const chip = document.getElementById('chip');
  const hex = (n) => '#' + n.toString(16).padStart(6, '0');
  function showColour() {
    chip.style.background = colSel < 0
      ? 'conic-gradient(' + WALLS.map(hex).join(',') + ')'
      : 'linear-gradient(135deg,' + hex(ROOFS[colSel]) + ' 50%,' + hex(WALLS[colSel]) + ' 50%)';
  }
  function nextColour() { colSel = colSel >= 5 ? -1 : colSel + 1; showColour(); blipSfx(); }
  document.getElementById('swatch').addEventListener('click', function () { unlockAudio(); nextColour(); });
  function strokeColour() {
    if (colSel >= 0) return colSel;
    lastCol = (lastCol + 1 + Math.floor(Math.random() * 5)) % 6;
    return lastCol;
  }

  // What tapping cell i would do with the tool in hand.
  function opFor(i, t) {
    const k = kind[i];
    if (t === 'land') return !land[i] ? 'land' : land[i] < HILLLV ? 'raise' : 'top';
    if (t === 'mountain') return land[i] >= MAXLV ? 'peak' : 'mount';
    if (t === 'house') return k === HOUSE ? (hgt[i] < MAXH ? 'stack' : 'max') : 'house';
    if (t === 'dig') return k !== NONE ? 'dig' : land[i] ? 'digland' : 'none';
    if (k === HOUSE) return 'nudge';
    if (t === 'river') return k === RIVER ? 'liquid' : land[i] ? 'river' : 'noriver';
    if (t === 'beach') return k === BEACH ? 'cycle' : land[i] > 1 ? 'nobeach' : 'beach';
    if (t === 'path' && k === RIVER) return hgt[i] ? 'nudge' : 'bridge';
    if (t === 'special') return k === SPECIAL ? 'cycle' : 'special';
    if (t === 'nature') return k === NATURE ? 'cycle' : 'nature';
    if (t === 'path') return k === PATH ? 'cycle' : 'path';
    if (t === 'dock') return k === DOCK ? 'cycle' : land[i] ? 'nodock' : 'dock';
    return 'none';
  }
  const DRAGS = { land: 1, raise: 1, mount: 1, river: 1, beach: 1, bridge: 1, special: 1, house: 1, stack: 1, nature: 1, path: 1, dock: 1, dig: 1, digland: 1 };
  // holding still on these keeps doing them: towers keep growing, mountains keep rising
  const REPEATS = { stack: 1, mount: 1 };

  const undoStack = [];
  let stroke = null;
  function beginStroke(i, t) {
    stroke = { op: null, tool: t || tool, seen: new Set(), col: strokeColour(), group: [], last: -1 };
    strokeTo(i);
  }
  // a fast drag can jump over cells, so walk the grid from the last cell to this one
  function strokeTo(i) {
    if (!stroke || i < 0) return;
    if (stroke.last >= 0 && stroke.last !== i) {
      let x = cx(stroke.last), z = cz(stroke.last);
      const x1 = cx(i), z1 = cz(i);
      while (x !== x1 || z !== z1) {
        if (Math.abs(x1 - x) >= Math.abs(z1 - z)) x += Math.sign(x1 - x); else z += Math.sign(z1 - z);
        strokeCell(z * N + x);
      }
    } else strokeCell(i);
    stroke.last = i;
  }
  function strokeCell(i) {
    if (stroke.seen.has(i)) return;
    const op = opFor(i, stroke.tool);
    if (stroke.op === null) stroke.op = op;
    else if (op !== stroke.op || !DRAGS[op]) return;
    stroke.seen.add(i);
    doOp(i, op);
  }
  function endStroke() { stroke = null; }
  function snap(i) {
    stroke.group.push({ i: i, land: land[i], kind: kind[i], hgt: hgt[i], col: col[i], vr: vr[i] });
    if (stroke.group.length === 1) { undoStack.push(stroke.group); if (undoStack.length > 120) undoStack.shift(); }
  }
  function growLand(i) {
    if (land[i]) return 0;
    land[i] = 1;
    const x = wx(cx(i)), z = wx(cz(i));
    for (let k = 0; k < 10; k++) {
      const a = k / 10 * 6.28;
      spark(x + Math.cos(a) * 1.1, 0.1, z + Math.sin(a) * 1.1, Math.cos(a) * 2.2, 3 + Math.random() * 2, Math.sin(a) * 2.2, K.water, 0.11, 0.55, 12);
    }
    return 0.14;
  }
  function bumpNeighbours(i, k) {
    for (let d = 0; d < 4; d++) {
      const x = cx(i) + DX[d], z = cz(i) + DZ[d];
      if (inb(x, z) && kind[z * N + x] === k) bump(z * N + x, 0.1);
    }
  }
  function doOp(i, op) {
    const x = wx(cx(i)), z = wx(cz(i));
    let delay;
    switch (op) {
      case 'land':
        snap(i);
        if (kind[i] === DOCK) kind[i] = NONE;
        growLand(i); splashSfx();
        break;
      case 'raise':
        snap(i);
        land[i]++;
        if (kind[i] === BEACH) kind[i] = NONE;
        bump(i, 0.12);
        if (ac) puff(sfxBus, ac.currentTime, 0.4, 600, 0.08);     // earth shuffling up
        placeNote(land[i] - 1);
        burst(x, levelY(land[i]), z, K.leaf2, 8);
        break;
      case 'house':
        snap(i);
        delay = growLand(i);
        kind[i] = HOUSE; hgt[i] = 1; col[i] = stroke.col; vr[i] = Math.floor(Math.random() * 240);
        pop(i, delay); bumpNeighbours(i, HOUSE);
        placeNote(0);
        burst(x, levelY(land[i]) + 0.3, z, wallC[col[i]], 8);
        break;
      case 'stack':
        snap(i);
        hgt[i]++;
        anim[i] = { t: 0, dur: 0.5, type: 1, amp: 0.2 };
        bumpNeighbours(i, HOUSE);
        placeNote(hgt[i] - 1);
        burst(x, levelY(land[i]) + hgt[i] * FH, z, roofC[col[i] % 6], 8);
        if (TALL[hgt[i]]) toast(TALL[hgt[i]], hgt[i] >= 25);
        break;
      case 'mount':
        raiseMountain(i);
        recount();
        return;
      case 'river':
        snap(i);
        kind[i] = RIVER; hgt[i] = 0; vr[i] = brush.river;
        if (vr[i]) { if (ac) puff(sfxBus, ac.currentTime, 0.45, 380, 0.09); } else splashSfx();
        burst(x, levelY(land[i]), z, vr[i] ? K.orange : K.water, 8);
        break;
      case 'bridge':
        snap(i);
        hgt[i] = 1;
        pop(i, 0); placeNote(0);
        burst(x, levelY(land[i]) + 0.4, z, K.stone, 8);
        break;
      case 'beach':
        snap(i);
        delay = growLand(i);
        if (!land[i]) land[i] = 1;
        kind[i] = BEACH; hgt[i] = 0; vr[i] = brush.beach;
        pop(i, delay);
        if (ac) puff(sfxBus, ac.currentTime, 0.35, 1600, 0.07);       // a soft hiss of sand
        placeNote(0);
        burst(x, levelY(1), z, K.sandC, 8);
        break;
      case 'nature': case 'path': case 'dock': case 'special': {
        snap(i);
        const nk = op === 'nature' ? NATURE : op === 'path' ? PATH : op === 'special' ? SPECIAL : DOCK;
        delay = 0;
        if (nk === DOCK) splashSfx(); else delay = growLand(i);
        kind[i] = nk; hgt[i] = 0; vr[i] = brush[op]; col[i] = stroke.col;
        if (nk === DOCK) dockLighthouses(i);
        pop(i, delay); bumpNeighbours(i, nk);
        placeNote(0);
        burst(x, nk === DOCK ? 0.5 : levelY(land[i]) + 0.3, z, nk === NATURE ? K.leaf2 : nk === PATH ? K.stone : K.wood, 6);
        break;
      }
      case 'cycle': {
        snap(i);
        const key = kind[i] === NATURE ? 'nature' : kind[i] === PATH ? 'path' : kind[i] === SPECIAL ? 'special' : kind[i] === BEACH ? 'beach' : 'dock';
        const n = kind[i] === NATURE ? NATURE_N : kind[i] === PATH ? PATH_N : kind[i] === SPECIAL ? SPECIAL_N : kind[i] === BEACH ? BEACH_N : DOCK_N;
        vr[i] = (vr[i] + 1) % n;
        brush[key] = vr[i];
        pop(i, 0); blipSfx();
        if (kind[i] === SPECIAL && vr[i] === 3) { tone(784, 1.6, 'sine', 0.12, 0.15); tone(1568, 0.9, 'sine', 0.03, 0.15); }   // the chapel bell
        burst(x, levelY(land[i]) + 0.4, z, K.yellow, 5);
        break;
      }
      case 'dig':
        snap(i);
        burst(x, levelY(land[i]) + Math.max(1, hgt[i]) * 0.8, z, kind[i] === HOUSE ? wallC[col[i] % 6] : K.sand, 10);
        if (kind[i] === HOUSE && hgt[i] > 1) { hgt[i]--; anim[i] = { t: 0, dur: 0.4, type: 1, amp: 0.14 }; }
        else if (isBridge(i)) hgt[i] = 0;
        else { kind[i] = NONE; hgt[i] = 0; anim[i] = null; }
        digSfx();
        break;
      case 'digland':
        snap(i);
        land[i]--;
        if (land[i]) { burst(x, levelY(land[i]) + 0.4, z, K.sand, 10); digSfx(); }
        else { burst(x, 0.3, z, K.water, 10); splashSfx(); }
        break;
      case 'max': bump(i, 0.12); softSfx(); toast('SO TALL!'); return;
      case 'top': bump(i, 0.1); softSfx(); toast('TRY THE MOUNTAIN TOOL!'); return;
      case 'peak': bump(i, 0.1); softSfx(); toast('AS HIGH AS MOUNTAINS GO!'); return;
      case 'noriver': softSfx(); toast('RIVERS RUN ON LAND'); return;
      case 'nobeach': softSfx(); toast('BEACHES GO DOWN BY THE SEA'); return;
      case 'nodock': softSfx(); toast('DOCKS GO ON THE WATER'); return;
      case 'nudge': bump(i, 0.1); softSfx(); return;
      case 'liquid': {                   // tap a river: the whole joined-up river turns to lava (or back)
        const from = vr[i], to = from ? 0 : 1, list = [], seen = new Set([i]), q = [i];
        while (q.length) {
          const c = q.pop();
          list.push(c);
          for (let d = 0; d < 4; d++) {
            const nx = cx(c) + DX[d], nz = cz(c) + DZ[d], n = nz * N + nx;
            if (inb(nx, nz) && !seen.has(n) && kind[n] === RIVER && vr[n] === from) { seen.add(n); q.push(n); }
          }
        }
        list.forEach(function (c) {
          snap(c); vr[c] = to;
          burst(wx(cx(c)), riverTop(c) + 0.1, wx(cz(c)), to ? K.orange : K.water, 3);
        });
        brush.river = to;
        if (to) { if (ac) puff(sfxBus, ac.currentTime, 0.7, 300, 0.12); tone(110, 0.5, 'sine', 0.08, 0, 70); } else splashSfx();
        toast(to ? 'LAVA!' : 'WATER!');
        touchMany(list);
        recount();
        return;
      }
      default: return;
    }
    touch(i);
    recount();
  }
  const TALL = { 10: 'SKYSCRAPER!', 25: 'UP IN THE CLOUDS!', 50: 'SUPER DUPER TALL!', 80: 'HELLO, SPACE!', 120: 'AS TALL AS IT GETS!' };
  // MOUNTAIN: raise the tapped cell two levels and build a rough cone of slopes round it
  function raiseMountain(c) {
    const top = Math.min(MAXLV, Math.max(land[c], 1) + 2);
    const x0 = cx(c), z0 = cz(c), R = Math.ceil(top / 2) + 1, changed = [];
    for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
      const x = x0 + dx, z = z0 + dz;
      if (!inb(x, z)) continue;
      const i = z * N + x;
      const want = Math.round(top - 2 * Math.hypot(dx, dz) * (0.8 + rnd(i * 3 + top) * 0.4));
      if (want < 1 || land[i] >= want) continue;
      snap(i);
      if (kind[i] === DOCK || kind[i] === BEACH) { kind[i] = NONE; hgt[i] = 0; }
      land[i] = want;
      changed.push(i);
    }
    touchMany(changed);
    if (ac) { tone(70, 0.6, 'sine', 0.25, 0, 50); puff(sfxBus, ac.currentTime, 0.6, 500, 0.12); }
    placeNote(Math.floor(top / 3));
    burst(wx(x0), levelY(top) + 0.3, wx(z0), TC.rock, 12, 3);
    if (top === MAXLV) toast('A MIGHTY MOUNTAIN!');
  }
  function undo() {
    const g = undoStack.pop();
    if (!g) { softSfx(); return; }
    const list = [];
    for (let n = g.length - 1; n >= 0; n--) {
      const s = g[n], i = s.i;
      land[i] = s.land; kind[i] = s.kind; hgt[i] = s.hgt; col[i] = s.col; vr[i] = s.vr;
      anim[i] = null;
      list.push(i);
    }
    touchMany(list);
    for (let n = 0; n < Math.min(list.length, 12); n++) burst(wx(cx(list[n])), levelY(land[list[n]]) + 0.4, wx(cz(list[n])), K.white, 4);
    digSfx();
    recount(true);
  }
  document.getElementById('undo').addEventListener('click', function () { unlockAudio(); undo(); });

  // ---------- Islands: make, open, rename, copy and delete them ----------
  const NAMES_A = ['SUNNY', 'PEBBLE', 'MAPLE', 'CORAL', 'BREEZY', 'HONEY', 'MOSSY', 'STARRY', 'LUCKY', 'MISTY', 'BERRY', 'PUFFIN',
    'OTTER', 'SEASHELL', 'TURTLE', 'MANGO', 'CLOVER', 'WILLOW', 'PEARL', 'SAILOR'];
  const NAMES_B = ['BAY', 'ISLE', 'COVE', 'HARBOR', 'KEY', 'POINT', 'HAVEN', 'ISLAND', 'SHORE', 'LAGOON'];
  const NAME_MAX = 16;
  const entry = (id) => islands.find((e) => e.id === id);
  const islandName = () => (entry(curId) || {}).name || '';
  const makeId = () => Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36);
  function newName() {
    for (let n = 0; n < 50; n++) {
      const nm = NAMES_A[Math.floor(Math.random() * NAMES_A.length)] + ' ' + NAMES_B[Math.floor(Math.random() * NAMES_B.length)];
      if (!islands.some((e) => e.name === nm)) return nm;
    }
    return 'ISLAND ' + (islands.length + 1);
  }
  function readIndex() {
    try { islands = JSON.parse(localStorage.getItem(INDEX_KEY)) || []; } catch (e) { islands = []; }
    if (!Array.isArray(islands)) islands = [];
  }
  function writeIndex() { placeHexes(); try { localStorage.setItem(INDEX_KEY, JSON.stringify(islands)); } catch (e) { storageFull(); } }
  let fullWarned = 0;
  function storageFull() {
    if (performance.now() - fullWarned < 20000) return;
    fullWarned = performance.now();
    toast('NO ROOM TO SAVE -- DELETE AN ISLAND', true);
  }
  // the first time: the old three slots become islands, nothing is thrown away
  function migrateSlots() {
    if (islands.length) return;
    let oldSlot = 1;
    try { oldSlot = +localStorage.getItem('cozyCove.slot') || 1; } catch (e) { /* fine */ }
    ['cozyCove.save', 'cozyCove.save2', 'cozyCove.save3'].forEach(function (k, n) {
      let raw = null;
      try { raw = localStorage.getItem(k); } catch (e) { /* fine */ }
      if (!raw) return;
      const id = makeId() + n;
      try { localStorage.setItem(islandKey(id), raw); } catch (e) { return; }
      islands.push({ id: id, name: 'ISLAND ' + (n + 1), homes: 0, people: 0, updated: Date.now(), thumb: '' });
      if (n + 1 === oldSlot) curId = id;
    });
    if (islands.length) writeIndex();
  }
  // a small picture of the island for its card (taken from the view right now)
  let thumbT = 0;
  function captureThumb(fromPhoto) {
    const e = entry(curId);
    if (!e || chart || sail) return;           // (the view isn't of this island just now)
    try {
      if (!fromPhoto) cleanFrame();
      const c = document.createElement('canvas');
      c.width = 256; c.height = 144;
      const vw = view.width, vh = view.height, sw = Math.min(vw, vh * 16 / 9), sh = sw * 9 / 16;
      c.getContext('2d').drawImage(view, (vw - sw) / 2, (vh - sh) / 2, sw, sh, 0, 0, 256, 144);
      e.thumb = c.toDataURL('image/jpeg', 0.7);
      writeIndex();
    } catch (err) { /* no picture this time */ }
    thumbT = 0;
  }
  function resetWorld() {
    undoStack.length = 0; villagers.length = 0; animals.length = 0;
    towns.forEach(function (t) { t.el.remove(); });
    towns = [];
    for (let n = 0; n < bubbles.length; n++) bubbles[n].el.remove();
    bubbles.length = 0;
    ghost.on = sea.on = ghostShip.visible = monster.visible = false;
  }
  function openIsland(id) {
    curId = id;
    try { localStorage.setItem(CUR_KEY, id); } catch (e) { /* fine */ }
    if (!load()) { styleN = 0; weather = 0; night = 0; nightK = 0; starter(); }
    resetWorld();
    applyLook(); showNight(); recount(true); focusIsland();
    showIslandName();
    moorBoat(); syncFar();
  }
  function createIsland() {
    const id = makeId();
    islands.unshift({ id: id, name: newName(), homes: 1, people: 1, updated: Date.now(), thumb: '' });
    curId = id;
    try { localStorage.setItem(CUR_KEY, id); } catch (e) { /* fine */ }
    styleN = 0; weather = 0; night = 0; nightK = 0;
    starter();
    resetWorld();
    applyLook(); showNight(); recount(true); focusIsland();
    save();
    showIslandName();
    syncFar();
  }
  function leaveIsland() { if (curId) { captureThumb(); save(); } }

  // ---------- NEW, SAVE and LOAD ----------
  // Every island still saves by itself. SAVE also keeps a copy the child can go back to later
  // (OLD SAVES on its card): the newest KEEP_SAVES for each island, in the big storage (keep.js).
  const KEEP_SAVES = 6;
  const saveShelf = MickleKeep.open('cozyCove.saves', {
    picture: function (e) { return e.img; },
    info: function (e) { return { isl: e.isl, homes: e.homes, auto: e.auto }; },
  });
  const savesOf = (id) => saveShelf.list().then((all) => all.filter((c) => c.isl === id));
  // Keep a copy of one island. Resolves to 'kept', 'same' (the newest copy is already just like it) or false (no room).
  function keepCopy(e, text, auto) {
    const copy = { isl: e.id, at: Date.now(), homes: e.homes || 0, auto: !!auto, img: e.thumb, text: text };
    return savesOf(e.id).then(function (olds) {
      return (olds.length ? saveShelf.get(olds[0].id) : Promise.resolve(null)).then(function (last) {
        if (last && last.text === text) return 'same';
        return saveShelf.save(copy).then(function (ok) {
          if (!ok) return false;
          const extra = olds.slice(KEEP_SAVES - 1).map((c) => c.id);
          return extra.length ? saveShelf.remove(extra).then(() => 'kept') : 'kept';
        });
      });
    }).catch(() => false);
  }
  const noRoom = () => toast('NO ROOM TO SAVE -- DELETE AN ISLAND', true);

  const islandsEl = document.getElementById('islands'), islandList = document.getElementById('islandList');
  const islandsTitle = document.getElementById('islandsTitle'), islandsSub = document.getElementById('islandsSub');
  const islandsBack = document.getElementById('islandsClose');
  function showIslandName() {
    const t = document.getElementById('tPlayName'); if (t) t.textContent = islandName() || 'MY ISLAND';
    showStat();
  }

  // one question at a time, over everything else
  const askEl = document.getElementById('ask'), askYes = document.getElementById('askYes'), askNo = document.getElementById('askNo');
  const askName = document.getElementById('askName'), askPic = document.getElementById('askPic');
  let askDo = null;
  // o: title, text, yes, no, red, pic, name (shows a box to type in; yes gets what was typed)
  function ask(o, fn) {
    document.getElementById('askTitle').textContent = o.title;
    document.getElementById('askText').textContent = o.text || '';
    askYes.textContent = o.yes; askNo.textContent = o.no || 'GO BACK';
    askYes.classList.toggle('red', !!o.red);
    askPic.hidden = !o.pic;
    if (o.pic) askPic.src = o.pic;
    askName.hidden = o.name == null;
    askDo = fn;
    askEl.hidden = false;
    if (o.name != null) { askName.value = o.name; askName.focus(); askName.select(); }
    blipSfx();
  }
  function closeAsk() { askEl.hidden = true; askDo = null; askName.blur(); }
  function answerYes() {
    const fn = askDo, v = askName.value.toUpperCase().replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
    closeAsk();
    if (fn) fn(v);
  }
  askYes.addEventListener('click', answerYes);
  askNo.addEventListener('click', function () { closeAsk(); softSfx(); });
  askName.addEventListener('keydown', function (ev) {
    ev.stopPropagation();
    if (ev.key === 'Enter') answerYes(); else if (ev.key === 'Escape') closeAsk();
  });
  askEl.addEventListener('pointerdown', function (e) { e.stopPropagation(); });

  const islandsOpen = () => !islandsEl.hidden || !askEl.hidden;
  let savesFor = '';               // the island whose OLD SAVES are showing, if any
  function openIslands() {
    captureThumb(); save();
    renderIslands();
    islandsEl.hidden = false;
    blipSfx();
  }
  function closeIslands() { islandsEl.hidden = true; softSfx(); }
  function backOut() {             // one step back: the question, then OLD SAVES, then the screen itself
    if (!askEl.hidden) closeAsk();
    else if (savesFor) renderIslands();
    else closeIslands();
  }
  const ago = (t) => {
    const m = Math.floor((Date.now() - t) / 60000), h = Math.floor(m / 60), d = Math.floor(m / 1440);
    return m < 1 ? 'JUST NOW' : m < 60 ? m + ' MIN AGO' : h < 24 ? h + ' HR AGO' : d + (d === 1 ? ' DAY AGO' : ' DAYS AGO');
  };
  const homesText = (n) => (n || 0) + (n === 1 ? ' HOME' : ' HOMES');

  let savingNow = false;
  function saveNow() {
    const e = entry(curId);
    if (!e || savingNow) return;
    if (!e.named) {                // the first time, let the child name it
      ask({ title: 'NAME YOUR ISLAND', yes: 'SAVE', name: e.name }, function (v) {
        if (v) e.name = v;
        e.named = 1;
        writeIndex(); showIslandName();
        saveNow();
      });
      return;
    }
    savingNow = true;
    captureThumb();
    const stored = save();
    keepCopy(e, islandText()).then(function (did) {
      savingNow = false;
      if (!did || !stored) { noRoom(); return; }
      toast(did === 'same' ? 'ALREADY SAVED!' : 'SAVED ' + e.name + '!');
      pluck(5); pluck(9, 0.1);
    });
  }
  function newIsland() { leaveIsland(); createIsland(); toast('A FRESH NEW ISLAND!'); fanfare(); }
  function askNew() {
    captureThumb(); save();
    ask({ title: 'START A NEW ISLAND?', text: islandName() + ' IS SAVED. YOU CAN GO BACK TO IT WITH LOAD.', yes: 'NEW ISLAND' }, newIsland);
  }
  // Put an old save back. How the island is now is kept first, so this can be undone the same way.
  let goingBack = false;
  function goBackTo(e, saveId) {
    if (goingBack) return;
    goingBack = true;
    leaveIsland();
    let now = null;
    try { now = e.id === curId ? islandText() : localStorage.getItem(islandKey(e.id)); } catch (err) { /* fine */ }
    saveShelf.get(saveId).then(function (old) {
      if (!old || !old.text) { toast("CAN'T OPEN THAT ONE"); return; }
      return (now ? keepCopy(e, now, true) : Promise.resolve('same')).then(function (did) {
        if (!did) { noRoom(); return; }
        try { localStorage.setItem(islandKey(e.id), old.text); } catch (err) { noRoom(); return; }
        e.thumb = old.img; e.homes = old.homes;
        openIsland(e.id);
        save();
        closeIslands();
        toast('BACK TO YOUR OLD SAVE!'); pluck(5); pluck(7, 0.1); pluck(9, 0.2);
      });
    }).catch(function () { toast("CAN'T OPEN THAT ONE"); }).then(function () { goingBack = false; });
  }

  function picCard(thumb, label, badge, name, info, tap) {
    const card = document.createElement('div');
    card.className = 'icard';
    const pic = document.createElement('button');
    pic.type = 'button';
    pic.className = 'ipic';
    if (thumb) pic.style.backgroundImage = 'url(' + thumb + ')';
    pic.setAttribute('aria-label', label);
    pic.addEventListener('click', tap);
    if (badge) { const b = document.createElement('span'); b.className = 'ihere'; b.textContent = badge; pic.appendChild(b); }
    card.appendChild(pic);
    [['iname', name], ['iinfo', info]].forEach(function (p) {
      const d = document.createElement('div');
      d.className = p[0]; d.textContent = p[1];
      card.appendChild(d);
    });
    return card;
  }
  function heading(title, sub, back) {
    islandsTitle.textContent = title; islandsSub.textContent = sub; islandsBack.textContent = back;
    islandsEl.firstElementChild.scrollTop = 0;
  }
  function renderSaves(e, list) {
    savesFor = e.id;
    heading(e.name + ' -- OLD SAVES', 'TAP A PICTURE TO GO BACK TO THAT SAVE.', 'GO BACK');
    islandList.innerHTML = '';
    list.forEach(function (c) {
      islandList.appendChild(picCard(c.thumb, 'Go back to this save', '', ago(c.at), homesText(c.homes) + (c.auto ? ' \u00b7 KEPT FOR YOU' : ''), function () {
        ask({ title: 'GO BACK TO THIS ONE?', text: 'HOW ' + e.name + ' LOOKS NOW WILL BE KEPT IN OLD SAVES.', yes: 'YES', no: 'NO', pic: c.thumb }, function () { goBackTo(e, c.id); });
      }));
    });
  }
  let drawn = 0;
  function renderIslands() {
    const mine = ++drawn;
    savesFor = '';
    heading('MY ISLANDS', 'EVERY ISLAND SAVES BY ITSELF. TAP ONE TO LOAD IT.', 'CLOSE');
    islandList.innerHTML = '';
    const add = document.createElement('button');
    add.type = 'button';
    add.className = 'icard inew';
    add.innerHTML = '<span class="plus">+</span><span class="iname">NEW ISLAND</span>';
    add.addEventListener('click', function () { newIsland(); closeIslands(); });
    islandList.appendChild(add);
    const oldBtns = {};
    islands.forEach(function (e) {
      const here = e.id === curId;
      const card = picCard(e.thumb, 'Open ' + e.name, here ? 'YOU ARE HERE' : '', e.name, homesText(e.homes) + ' \u00b7 ' + ago(e.updated || Date.now()), function () {
        if (!here) { leaveIsland(); openIsland(e.id); toast(e.name); pluck(5); pluck(7, 0.1); pluck(9, 0.2); }
        closeIslands();
      });
      if (here) card.classList.add('here');
      const acts = document.createElement('div');
      acts.className = 'iacts';
      const mk = (label, fn) => {
        const b = document.createElement('button');
        b.type = 'button'; b.textContent = label;
        b.addEventListener('click', function (ev) { ev.stopPropagation(); fn(); });
        acts.appendChild(b);
        return b;
      };
      mk('RENAME', function () {
        ask({ title: 'NAME THIS ISLAND', yes: 'OK', name: e.name }, function (v) {
          if (v) { e.name = v; e.named = 1; }
          writeIndex(); showIslandName(); renderIslands();
        });
      });
      mk('COPY', function () {
        if (here) save();
        let raw = null;
        try { raw = localStorage.getItem(islandKey(e.id)); } catch (err) { /* fine */ }
        if (!raw) return;
        const id = makeId();
        try { localStorage.setItem(islandKey(id), raw); } catch (err) { noRoom(); return; }
        const i = islands.indexOf(e);
        islands.splice(i + 1, 0, { id: id, name: (e.name.slice(0, NAME_MAX - 2) + ' 2'), homes: e.homes, people: e.people, updated: Date.now(), thumb: e.thumb, reach: here ? undefined : e.reach });
        writeIndex(); syncFar(); renderIslands(); blipSfx();
      });
      const old = oldBtns[e.id] = mk('OLD SAVES', function () { savesOf(e.id).then(function (list) { if (mine === drawn && list.length) { renderSaves(e, list); blipSfx(); } }); });
      old.disabled = true;         // until we know there are some
      mk('DELETE', function () {
        ask({ title: 'DELETE ' + e.name + '?', text: "IT WILL BE GONE FOR GOOD, WITH ITS OLD SAVES.", yes: 'DELETE IT', no: 'KEEP IT', red: true, pic: e.thumb }, function () {
          try { localStorage.removeItem(islandKey(e.id)); } catch (err) { /* fine */ }
          islands.splice(islands.indexOf(e), 1);
          writeIndex();
          savesOf(e.id).then(function (list) { if (list.length) saveShelf.remove(list.map((c) => c.id)); });
          if (e.id === curId) { if (islands.length) openIsland(islands[0].id); else createIsland(); } else syncFar();
          renderIslands(); digSfx();
        });
      });
      card.appendChild(acts);
      islandList.appendChild(card);
    });
    saveShelf.list().then(function (all) {
      if (mine === drawn) all.forEach(function (c) { if (oldBtns[c.isl]) oldBtns[c.isl].disabled = false; });
    });
  }
  document.getElementById('newBtn').addEventListener('click', function () { unlockAudio(); askNew(); });
  document.getElementById('saveBtn').addEventListener('click', function () { unlockAudio(); saveNow(); });
  document.getElementById('loadBtn').addEventListener('click', function () { unlockAudio(); openIslands(); });
  islandsBack.addEventListener('click', backOut);
  islandsEl.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
  // keep the cards' pictures fresh: before the page goes away, and now and then while building
  document.addEventListener('visibilitychange', function () { if (document.hidden) { captureThumb(); save(); } });

  // ---------- Day / night ----------
  const nightLbl = document.getElementById('nightLbl');
  function showNight() {
    nightLbl.textContent = night ? 'NIGHT' : 'DAY';
    document.getElementById('sunIco').setAttribute('opacity', night ? 0 : 1);
    document.getElementById('moonIco').setAttribute('opacity', night ? 1 : 0);
  }
  function toggleNight() { night = night ? 0 : 1; showNight(); blipSfx(); dirty = true; }
  document.getElementById('night').addEventListener('click', function () { unlockAudio(); toggleNight(); });
  const SUN_DAY = C(0xfff1d6), SUN_NIGHT = C(0x8fa6ff), HEMI_NIGHT = C(0x7d8fd6);
  function applyNight() {
    const k = nightK;
    scene.background.copy(SKY_DAY).lerp(SKY_NIGHT, k);
    scene.fog.color.copy(scene.background);
    waterMat.color.copy(WATER_DAY).lerp(WATER_NIGHT, k);
    riverMat.color.copy(WATER_DAY).lerp(K.white, 0.12).lerp(WATER_NIGHT, k);
    fallMat.color.setRGB(1, 1, 1).lerp(WATER_NIGHT, k * 0.6);
    lavaMat.emissiveIntensity = 0.55 + k * 0.75; lavaFallMat.emissiveIntensity = 0.7 + k * 0.7;   // lava glows brighter after dark
    hemi.intensity = 1.5 - k * 0.6;
    hemi.color.setRGB(1, 1, 1).lerp(HEMI_NIGHT, k);
    sun.intensity = 2.2 - k * 1.3;
    sun.color.copy(SUN_DAY).lerp(SUN_NIGHT, k);
    glowMat.color.copy(GLOW_DAY).lerp(GLOW_NIGHT, k);
    glowMat.emissiveIntensity = k * 1.4;
  }

  // ---------- Picking: walk along the view ray until it dips under the top of a cell ----------
  const raycaster = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function topOf(i) {
    const k = kind[i];
    if (k === HOUSE) return levelY(land[i]) + hgt[i] * FH + RH * 0.6 + (styleN % STYLES.length === 2 ? 0.38 : 0);
    if (k === NATURE) return levelY(land[i]) + (vr[i] % NATURE_N >= 4 ? 0.2 : 0.9);
    if (k === SPECIAL) return levelY(land[i]) + 1.5;
    if (k === DOCK) return vr[i] % DOCK_N === 2 ? 2.6 : 0.42;
    if (k === RIVER) return riverTop(i) + (hgt[i] ? 0.4 : 0);
    if (k === BEACH) return levelY(1) - BEACH_DIP + (vr[i] % BEACH_N === 1 ? 1.2 : 0.1);
    return land[i] ? levelY(land[i]) : 0;
  }
  function pick(px, py) {
    const r = view.getBoundingClientRect();
    ndc.set((px - r.left) / r.width * 2 - 1, -((py - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const o = raycaster.ray.origin, d = raycaster.ray.direction;
    if (d.y >= -0.01) return -1;
    const s0 = Math.max(0, (o.y - maxTop - 1) / -d.y), s1 = (o.y - SEABED) / -d.y;
    for (let s = s0; s <= s1 + 0.12; s += 0.1) {
      const x = Math.floor((o.x + d.x * s) / T + N / 2), z = Math.floor((o.z + d.z * s) / T + N / 2);
      const y = o.y + d.y * s;
      if (!inb(x, z)) { if (y <= 0) return -1; continue; }
      if (y <= topOf(z * N + x)) return z * N + x;
    }
    return -1;
  }

  // ---------- Camera ----------
  const lim = N * T / 2 + 4;
  const ZMIN = 18, ZMAX = 210;
  function panBy(dx, dy) {
    const r = view.getBoundingClientRect();
    const wpp = 2 * cam.dist * fitK * Math.tan(camera.fov / 2 * Math.PI / 180) / r.height;
    const s = Math.sin(cam.yaw), c = Math.cos(cam.yaw);
    cam.tx += (-c * dx - s * dy / Math.sin(cam.el)) * wpp;
    cam.tz += (s * dx - c * dy / Math.sin(cam.el)) * wpp;
    const l = chart ? chart.lim : lim;
    cam.tx = Math.max(-l, Math.min(l, cam.tx));
    cam.tz = Math.max(-l, Math.min(l, cam.tz));
  }
  function zoomBy(f) { cam.distT = Math.max(chart ? 160 : ZMIN, Math.min(chart ? chart.zmax : ZMAX, cam.distT * f)); }
  // point the camera at the middle of the land, far enough back to see all of it
  function focusIsland() {
    let sx = 0, sz = 0, n = 0, x0 = N, x1 = 0, z0 = N, z1 = 0;
    for (let i = 0; i < N * N; i++) {
      if (!land[i]) continue;
      const x = cx(i), z = cz(i);
      sx += x; sz += z; n++;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
    }
    if (!n) { cam.tx = cam.tz = 0; cam.distT = 46; return; }
    cam.tx = wx(sx / n); cam.tz = wx(sz / n);
    cam.distT = Math.max(40, Math.min(ZMAX, Math.max(x1 - x0, z1 - z0) * T * 1.5));
    cam.dist = cam.distT;
  }
  // the sea, seabed, fog and the sun's shadow box all go where the camera looks
  function followCamera() {
    const d = cam.dist * fitK;
    scene.fog.near = d * 1.2 + 30;
    scene.fog.far = Math.min(WSIZE / 2 - 20, d * 3 + 120);
    if (chart) { scene.fog.near = d * 2; scene.fog.far = d * 5; }
    if (sail) { scene.fog.near = 90; scene.fog.far = 330; }
    const wide = chart ? Math.max(1, d / 700) : 1;          // the map can look further than the sea sheet reaches
    water.scale.set(wide, 1, wide); seabed.scale.set(wide, wide, 1);
    water.position.x = seabed.position.x = Math.round(cam.tx / WSEG) * WSEG;
    water.position.z = seabed.position.z = Math.round(cam.tz / WSEG) * WSEG;
    sun.target.position.set(cam.tx, 0, cam.tz);
    sun.position.set(cam.tx + 36, 90, cam.tz + 21);
    const half = Math.max(30, Math.min(120, d * 0.8));
    const sc = sun.shadow.camera;
    if (Math.abs(sc.right - half) > 3) {
      sc.left = sc.bottom = -half; sc.right = sc.top = half;
      sc.updateProjectionMatrix();
    }
  }
  function turn(dir) { cam.yawT += dir * Math.PI / 4; softSfx(); }
  document.getElementById('rotL').addEventListener('click', function () { unlockAudio(); turn(-1); });
  document.getElementById('rotR').addEventListener('click', function () { unlockAudio(); turn(1); });
  function placeCamera() {
    const ce = Math.cos(cam.el), d = cam.dist * fitK;
    if (sail) { placeSailCamera(); return; }
    if (movie) { camera.position.copy(movie.pos); camera.lookAt(movie.look); return; }
    if (walking && !chart) {           // first person: you see what the villager sees
      const eye = walker.y + (walker.swim ? 0.34 : EYE) + walker.bob, cp = Math.cos(walker.pitch);
      camera.position.set(walker.x, eye, walker.z);
      camera.lookAt(walker.x - Math.sin(cam.yaw) * cp, eye + Math.sin(walker.pitch), walker.z - Math.cos(cam.yaw) * cp);
      return;
    }
    camera.position.set(cam.tx + Math.sin(cam.yaw) * ce * d, cam.ty + Math.sin(cam.el) * d, cam.tz + Math.cos(cam.yaw) * ce * d);
    camera.lookAt(cam.tx, cam.ty, cam.tz);
  }

  // ---------- WALK: be one of the villagers and stroll round your island ----------
  const EYE = 0.6;        // a villager's head height, so doors and neighbours look the right size
  const walker = { x: 0, y: 0, z: 0, vy: 0, ang: 0, phase: 0, swim: false, hiT: 0, stepT: 0, pitch: -0.08, bob: 0 };
  const walkMesh = new THREE.Mesh((function () {
    const b = new Builder();
    b.add(CYL, M(0, 0.17, 0, 0.13, 0.34, 0.13), C(0x4f8fd6));
    b.add(ICO1, M(0, 0.45, 0, 0.11, 0.11, 0.11), C(0xf6d3b3));
    b.add(CONE, M(0, 0.6, 0, 0.12, 0.2, 0.12), C(0xe0503c));
    b.add(ICO, M(0, 0.72, 0, 0.045, 0.045, 0.045), K.white);
    b.box(0.08, 0.43, -0.07, 0.11, 0.47, -0.03, K.dark);       // eyes look the way you walk
    b.box(0.08, 0.43, 0.03, 0.11, 0.47, 0.07, K.dark);
    return b.build();
  })(), townMat);
  walkMesh.castShadow = true;
  walkMesh.visible = false;
  walkMesh.scale.setScalar(1.45);
  scene.add(walkMesh);
  const walkUI = document.getElementById('walkUI'), wPad = document.getElementById('wPad');
  let saved = null, walkKeys = {}, lookDrag = null;
  const WALKKEYS = { arrowleft: 'turnL', arrowright: 'turnR', a: 'left', d: 'right', arrowup: 'up', w: 'up', arrowdown: 'down', s: 'down' };
  const solidAt = (x, z) => {        // houses, shops and trees are in the way; flowers and paths aren't
    const gx = Math.floor(x / T + N / 2), gz = Math.floor(z / T + N / 2);
    if (!inb(gx, gz)) return false;
    const i = gz * N + gx, k = kind[i], dx = Math.abs(x - wx(gx)), dz = Math.abs(z - wx(gz));
    if (k === HOUSE || k === SPECIAL) return dx < 0.95 && dz < 0.95;
    if (k === NATURE) { const v = vr[i] % NATURE_N; return v === 4 ? false : Math.hypot(dx, dz) < (v === 5 ? 0.55 : 0.38); }
    if (k === DOCK && vr[i] % DOCK_N === 2) return Math.hypot(dx, dz) < 0.6;
    return false;
  };
  // what you'd stand on here: ground, a dock, a bridge -- or water, where you swim
  function standAt(x, z) {
    const gx = Math.floor(x / T + N / 2), gz = Math.floor(z / T + N / 2);
    let g = groundAt(x, z), swim = false;
    if (inb(gx, gz)) {
      const i = gz * N + gx;
      if (kind[i] === DOCK && Math.abs(x - wx(gx)) < 1.05 && Math.abs(z - wx(gz)) < 1.05) return { y: Math.max(g, 0.42), swim: false };
      if (isBridge(i)) return { y: Math.max(g, levelY(land[i]) + bridgeLift(Math.hypot(x - wx(gx), z - wx(gz)))), swim: false };
      if (isLava(i)) g = Math.max(g, riverTop(i));          // lava has a crust you can walk on
      else if (kind[i] === RIVER && g < riverTop(i) - 0.22) { g = riverTop(i) - 0.3; swim = true; }
    }
    if (g < -0.12) { g = -0.3; swim = true; }
    return { y: g, swim: swim };
  }
  // WALK first asks where to start: tap a spot (or move the cursor and press Space / A)
  let walkPick = false;
  const pickBar = document.getElementById('pickBar');
  function beginWalkPick() {
    if (walking || !started) return;
    walkPick = true;
    endStroke();
    ui.classList.add('picking');
    pickBar.hidden = false;
    blipSfx();
  }
  function cancelWalkPick() {
    if (!walkPick) return;
    walkPick = false;
    ui.classList.remove('picking');
    pickBar.hidden = true;
    softSfx();
  }
  // somewhere you can stand: open ground, a path, a beach, flowers, a plain dock or a bridge
  const standable = (i) => (land[i] > 0 && (kind[i] === NONE || kind[i] === PATH || kind[i] === BEACH || (kind[i] === NATURE && vr[i] % NATURE_N === 4))) ||
    plainDock(i) || isBridge(i);
  function tryWalkAt(i) {
    if (i < 0) { softSfx(); toast('TAP SOMEWHERE ON THE ISLAND'); return; }
    let best = standable(i) ? i : -1, bd = 1e9;
    if (best < 0) {                    // on a house or a tree: the nearest open spot beside it
      const x0 = cx(i), z0 = cz(i);
      for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
        const x = x0 + dx, z = z0 + dz;
        if (!inb(x, z) || !standable(z * N + x)) continue;
        const d = Math.hypot(dx, dz);
        if (d < bd) { bd = d; best = z * N + x; }
      }
    }
    if (best < 0) { softSfx(); toast(land[i] ? "CAN'T STAND THERE" : 'TAP SOME LAND (OR A DOCK)'); return; }
    walkPick = false;
    ui.classList.remove('picking');
    pickBar.hidden = true;
    startWalk(best);
  }
  function startWalk(best) {
    if (walking || !started) return;
    saved = { tx: cam.tx, tz: cam.tz, ty: cam.ty, yaw: cam.yaw, yawT: cam.yawT, el: cam.el, dist: cam.dist, distT: cam.distT };
    walking = true;
    walker.x = wx(cx(best)); walker.z = wx(cz(best));
    walker.y = standAt(walker.x, walker.z).y; walker.vy = 0; walker.pitch = -0.08;
    // look the most open way (not straight into a wall), keeping the camera's direction if it's clear
    let bestYaw = cam.yaw, bestRun = -1;
    for (let k = 0; k < 16; k++) {
      const yaw = cam.yaw + k * Math.PI / 8, fx = -Math.sin(yaw), fz = -Math.cos(yaw);
      let run = 0;
      while (run < 8) {
        const px = walker.x + fx * (run + 0.5), pz = walker.z + fz * (run + 0.5);
        if (solidAt(px, pz) || standAt(px, pz).y - walker.y > 0.6 + run * 0.3) break;   // a wall, or a hillside rising in front
        run += 0.5;
      }
      if (run > bestRun + 0.75) { bestRun = run; bestYaw = yaw; }
    }
    cam.yaw = cam.yawT = bestYaw;
    cam.dist = cam.distT = 6.5;
    camera.near = 0.06; camera.updateProjectionMatrix();     // things right in front of you shouldn't vanish
    ui.classList.add('walking');
    walkUI.hidden = false;
    cursorMesh.visible = false;
    endStroke();
    toast('GO EXPLORE!');
    pluck(5); pluck(9, 0.1);
  }
  function stopWalk() {
    if (!walking) return;
    boardBtn.hidden = true;
    walking = false;
    camera.near = 1; camera.updateProjectionMatrix();
    Object.assign(cam, saved);
    ui.classList.remove('walking');
    walkUI.hidden = true;
    sticks.move.release(); sticks.look.release();
    walkKeys = {};
    softSfx();
  }
  document.getElementById('walkBtn').addEventListener('click', function () { unlockAudio(); if (walkPick) cancelWalkPick(); else beginWalkPick(); });
  document.getElementById('pickCancel').addEventListener('click', cancelWalkPick);
  pickBar.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
  document.getElementById('wExit').addEventListener('click', stopWalk);
  function jump() { if (walking && walker.onGround) { walker.vy = walker.swim ? 4 : 7.4; tone(520, 0.12, 'sine', 0.06, 0, 780); } }
  const jumpBtn = document.getElementById('wJump');
  jumpBtn.addEventListener('pointerdown', function (e) { e.stopPropagation(); e.preventDefault(); jump(); });
  // ---- Twin floating thumbsticks: left half of the screen moves, right half looks ----
  // Each stick appears where your thumb lands in its half (so it fits any hand), follows that
  // one finger only (both work at once), has a small dead zone so a resting thumb doesn't
  // drift, and reads -1..1. The look stick is curved: small pushes aim gently, full pushes
  // turn fast. A quick tap that doesn't drag is a tap on the world (say hello to someone).
  const STICK_DEAD = 0.14;
  function Stick(el, curve) {
    this.el = el; this.knob = el.firstElementChild; this.curve = curve;
    this.id = -1; this.x = 0; this.y = 0; this.ox = 0; this.oy = 0; this.t0 = 0; this.travel = 0;
  }
  Stick.prototype.radius = function () { return this.el.getBoundingClientRect().width / 2 || 50; };
  Stick.prototype.grab = function (e, rect) {
    this.id = e.pointerId; this.ox = e.clientX; this.oy = e.clientY; this.t0 = performance.now(); this.travel = 0;
    this.el.classList.add('live');
    this.el.style.left = (e.clientX - rect.left) + 'px';
    this.el.style.top = (e.clientY - rect.top) + 'px';
    this.move(e);
  };
  Stick.prototype.move = function (e) {
    const R = this.radius();
    let dx = e.clientX - this.ox, dy = e.clientY - this.oy;
    this.travel = Math.max(this.travel, Math.hypot(dx, dy));
    const len = Math.hypot(dx, dy);
    if (len > R) { dx *= R / len; dy *= R / len; }
    this.knob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
    // dead zone, then rescale so the response starts smoothly from 0 at its edge
    const m = Math.min(1, len / R), k = m < STICK_DEAD ? 0 : (m - STICK_DEAD) / (1 - STICK_DEAD);
    const out = Math.pow(k, this.curve);
    this.x = len ? dx / Math.min(len, R) * out : 0;
    this.y = len ? dy / Math.min(len, R) * out : 0;
  };
  Stick.prototype.release = function () {
    this.id = -1; this.x = this.y = 0;
    this.knob.style.transform = '';
    this.el.classList.remove('live');
    this.el.style.left = this.el.style.top = '';        // back to its resting spot
  };
  const sticks = { move: new Stick(document.getElementById('wMove'), 1), look: new Stick(document.getElementById('wLook'), 1.7) };
  wPad.addEventListener('pointerdown', function (e) {
    e.stopPropagation(); e.preventDefault();
    unlockAudio();
    const r = wPad.getBoundingClientRect(), st = e.clientX - r.left < r.width / 2 ? sticks.move : sticks.look;
    if (st.id !== -1) return;                            // that thumb's stick is already in use
    try { wPad.setPointerCapture(e.pointerId); } catch (err) { /* fine */ }
    st.grab(e, r);
  });
  wPad.addEventListener('pointermove', function (e) {
    if (e.pointerId === sticks.move.id) sticks.move.move(e);
    else if (e.pointerId === sticks.look.id) sticks.look.move(e);
  });
  function stickUp(e) {
    [sticks.move, sticks.look].forEach(function (st) {
      if (e.pointerId !== st.id) return;
      const tap = st.travel < 10 && performance.now() - st.t0 < 300;
      st.release();
      if (tap && e.type === 'pointerup') greet(e.clientX, e.clientY);
    });
  }
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (ev) { wPad.addEventListener(ev, stickUp); });
  [walkUI, jumpBtn].forEach(function (el) { el.addEventListener('pointerdown', function (e) { e.stopPropagation(); }); });
  function updateWalk(dt) {
    // keys: arrows walk forward / back and turn, A / D step sideways; controller: left stick
    // moves, right stick looks
    // left stick: forward / back and step sideways; right stick: look round (rate-based)
    let fwd = -sticks.move.y, turnIn = 0, side = sticks.move.x;
    cam.yaw -= sticks.look.x * dt * 2.6;
    walker.pitch = Math.max(-1.1, Math.min(0.9, walker.pitch - sticks.look.y * dt * 1.5));
    if (walkKeys.up) fwd += 1; if (walkKeys.down) fwd -= 1;
    if (walkKeys.turnL) turnIn -= 1; if (walkKeys.turnR) turnIn += 1;
    if (walkKeys.left) side -= 1; if (walkKeys.right) side += 1;
    if (window.Pad360 && Pad360.connected()) {
      const ax = Pad360.axis(0) || 0, ay = Pad360.axis(1) || 0;
      if (Math.abs(ax) > 0.2) side += ax;
      if (Math.abs(ay) > 0.2) fwd -= ay;
      if (Math.abs(ax) <= 0.2 && Math.abs(ay) <= 0.2) { fwd -= Pad360.dy(); turnIn += Pad360.dx(); }
      const lx = Pad360.axis(2) || 0, ly = Pad360.axis(3) || 0;
      if (Math.abs(lx) > 0.2) cam.yaw -= lx * dt * 2.4;
      if (Math.abs(ly) > 0.2) walker.pitch = Math.max(-1.1, Math.min(0.9, walker.pitch - ly * dt * 1.6));
    }
    cam.yaw -= Math.max(-1, Math.min(1, turnIn)) * dt * 2.2;
    const s = Math.sin(cam.yaw), c = Math.cos(cam.yaw);
    let vx = -s * fwd + c * side, vz = -c * fwd - s * side;
    const len = Math.hypot(vx, vz);
    if (len > 1) { vx /= len; vz /= len; }
    const moving = len > 0.15;
    const here = standAt(walker.x, walker.z);
    walker.swim = here.swim;
    const speed = (walker.swim ? 1.7 : 3.4) * Math.min(1, len);
    if (moving) {
      const nx = walker.x + vx * speed * dt, nz = walker.z + vz * speed * dt;
      const can = (x, z) => {
        if (Math.abs(x) > N + 1 || Math.abs(z) > N + 1 || solidAt(x, z)) return false;
        if (hexOut(x, z) > HEX / 2 - 2 && hexOut(x, z) > hexOut(walker.x, walker.z)) return false;     // that's the next island's sea: take the boat
        return standAt(x, z).y - walker.y < 0.55 || walker.vy > 0.5;     // too steep to step up: jump it
      };
      if (can(nx, nz)) { walker.x = nx; walker.z = nz; }
      else if (can(nx, walker.z)) walker.x = nx;
      else if (can(walker.x, nz)) walker.z = nz;
      walker.phase += dt * (walker.swim ? 6 : 12);
      walker.stepT -= dt;
      if (walker.stepT <= 0) {
        walker.stepT = walker.swim ? 0.6 : 0.32;
        if (walker.swim) { burst(walker.x - s * 0.6, 0.05, walker.z - c * 0.6, K.water, 3, 0.8); if (ac) puff(sfxBus, ac.currentTime, 0.25, 900, 0.03); }
        else if (walker.onGround) tone(180 + Math.random() * 40, 0.05, 'sine', 0.03);
      }
    }
    // gravity and landing
    const g = standAt(walker.x, walker.z).y;
    walker.vy -= 14 * dt;
    walker.y += walker.vy * dt;
    walker.onGround = false;
    if (walker.y <= g) {
      if (walker.vy < -6) burst(walker.x, g + 0.05, walker.z, K.white, 4, 1);
      walker.y = g; walker.vy = 0; walker.onGround = true;
    }
    walker.bob = moving && walker.onGround ? Math.abs(Math.sin(walker.phase)) * (walker.swim ? 0.03 : 0.05) : 0;
    // the sea, shadows and fog follow you
    cam.tx = walker.x; cam.tz = walker.z;
    cam.yawT = cam.yaw;
    boardBtn.hidden = !nearBoat();
    // say hello to whoever you pass
    walker.hiT -= dt;
    if (walker.hiT <= 0) {
      for (let n = 0; n < villagers.length; n++) {
        const v = villagers[n];
        if (v.bye || v.x === undefined || Math.hypot(v.x - walker.x, v.z - walker.z) > 1.4) continue;
        v.wait = 1.5; v.jump = 0.5;
        say(v, villagerLine());
        pluck(7 + Math.floor(Math.random() * 3));
        walker.hiT = 4;
        break;
      }
    }
  }

  // ---------- Pointer input ----------
  const pointers = new Map();
  let pending = null, gesture = null, mouseDrag = null, strokePointer = -1;
  function firePending() {
    if (!pending) return;
    const p = pending;
    clearTimeout(p.timer); pending = null;
    if (p.pick) { cur = pick(p.x, p.y); tryWalkAt(cur); return; }
    if (greet(p.x, p.y)) return;
    strokePointer = p.id;
    cur = pick(p.x, p.y);
    beginStroke(cur);
  }
  function gestureState() {
    const a = Array.from(pointers.values());
    return { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2, d: Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y), a: Math.atan2(a[1].y - a[0].y, a[1].x - a[0].x) };
  }
  view.addEventListener('pointerdown', function (e) {
    unlockAudio();
    if (movie) { stopMovie(); return; }
    try { view.setPointerCapture(e.pointerId); } catch (err) { /* fine */ }
    if (chart || sail) { seaDown(e); return; }
    if (walking) {
      if (greet(e.clientX, e.clientY)) return;
      lookDrag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      return;
    }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (walkPick && pointers.size === 1 && !(e.pointerType === 'mouse' && e.button !== 0)) {
      placeCamera(); camera.updateMatrixWorld();
      if (e.pointerType === 'touch') { pending = { id: e.pointerId, x: e.clientX, y: e.clientY, pick: true, timer: setTimeout(firePending, 130) }; }
      else { cur = pick(e.clientX, e.clientY); tryWalkAt(cur); }
      return;
    }
    if (e.pointerType === 'mouse' && e.button !== 0) {
      mouseDrag = { id: e.pointerId, x: e.clientX, y: e.clientY, pan: e.button === 1 || e.shiftKey };
      e.preventDefault();
      return;
    }
    if (pointers.size >= 2) {
      if (pending) { clearTimeout(pending.timer); pending = null; }
      endStroke(); strokePointer = -1;
      gesture = pointers.size === 2 ? gestureState() : null;
      return;
    }
    if (e.pointerType === 'touch') {
      // wait a moment: a second finger means "move the view", not "build"
      pending = { id: e.pointerId, x: e.clientX, y: e.clientY, timer: setTimeout(firePending, 130) };
    } else {
      if (greet(e.clientX, e.clientY)) return;
      strokePointer = e.pointerId;
      cur = pick(e.clientX, e.clientY);
      beginStroke(cur);
    }
  });
  view.addEventListener('pointermove', function (e) {
    if (chart || sail) { seaMove(e); return; }
    if (walking) {
      if (lookDrag && lookDrag.id === e.pointerId) {
        cam.yaw += (e.clientX - lookDrag.x) * 0.006;
        walker.pitch = Math.max(-1.1, Math.min(0.9, walker.pitch + (e.clientY - lookDrag.y) * 0.005));
        lookDrag.x = e.clientX; lookDrag.y = e.clientY;
      }
      return;
    }
    const p = pointers.get(e.pointerId);
    if (p) { p.x = e.clientX; p.y = e.clientY; }
    if (mouseDrag && mouseDrag.id === e.pointerId) {
      const dx = e.clientX - mouseDrag.x, dy = e.clientY - mouseDrag.y;
      mouseDrag.x = e.clientX; mouseDrag.y = e.clientY;
      if (mouseDrag.pan) panBy(dx, dy);
      else { cam.yaw -= dx * 0.008; cam.yawT = cam.yaw; cam.el = Math.max(0.4, Math.min(1.25, cam.el + dy * 0.005)); }
      return;
    }
    if (gesture && pointers.size === 2) {
      const g = gestureState();
      panBy(g.x - gesture.x, g.y - gesture.y);
      if (g.d > 10 && gesture.d > 10) { cam.distT = Math.max(ZMIN, Math.min(ZMAX, cam.distT * gesture.d / g.d)); cam.dist = cam.distT; }
      let da = g.a - gesture.a;
      if (da > Math.PI) da -= 2 * Math.PI; else if (da < -Math.PI) da += 2 * Math.PI;
      cam.yaw -= da; cam.yawT = cam.yaw;
      gesture = g;
      return;
    }
    if (pending && pending.id === e.pointerId) {
      if (pending.pick) return;
      if (Math.hypot(e.clientX - pending.x, e.clientY - pending.y) > 10) firePending();
      else return;
    }
    if (e.pointerType === 'mouse' || strokePointer === e.pointerId) {
      placeCamera(); camera.updateMatrixWorld();
      cur = pick(e.clientX, e.clientY);
      if (stroke && strokePointer === e.pointerId) strokeTo(cur);
    }
  });
  function pointerEnd(e) {
    if (seaPtrs.size) { seaUp(e); return; }
    if (lookDrag && lookDrag.id === e.pointerId) lookDrag = null;
    if (walking) { pointers.delete(e.pointerId); return; }
    if (pending && pending.id === e.pointerId) firePending();
    pointers.delete(e.pointerId);
    if (mouseDrag && mouseDrag.id === e.pointerId) mouseDrag = null;
    if (strokePointer === e.pointerId) { endStroke(); strokePointer = -1; if (e.pointerType !== 'mouse') cur = -1; }
    gesture = null;
  }
  view.addEventListener('pointerup', pointerEnd);
  view.addEventListener('pointercancel', pointerEnd);
  view.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse' && !stroke) cur = -1; });
  view.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  view.addEventListener('wheel', function (e) {
    e.preventDefault();
    if (sail) return;
    if (chart || !walking) zoomBy(Math.exp(e.deltaY * 0.0012));
  }, { passive: false });


  // ---------- MOVIE: a camera that glides low over the island, past every town and hill ----------
  const movieUI = document.getElementById('movieUI');
  // the highest thing within r cells of a point (so the flight clears towers and lighthouses)
  function skyline(x, z, r) {
    const gx = Math.floor(x / T + N / 2), gz = Math.floor(z / T + N / 2);
    let top = 0;
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      if (inb(gx + dx, gz + dz)) top = Math.max(top, topOf((gz + dz) * N + gx + dx));
    }
    return top;
  }
  function moviePath() {
    let sx = 0, sz = 0, n = 0, ext = 4;
    for (let i = 0; i < N * N; i++) if (land[i]) { sx += wx(cx(i)); sz += wx(cz(i)); n++; }
    const mx = n ? sx / n : 0, mz = n ? sz / n : 0;
    for (let i = 0; i < N * N; i++) if (land[i]) ext = Math.max(ext, Math.hypot(wx(cx(i)) - mx, wx(cz(i)) - mz));
    // stops: every town, the highest hill, and spots spread round the island part-way out
    const stops = towns.map((t) => ({ x: t.x, z: t.z }));
    let hi = -1;
    for (let i = 0; i < N * N; i++) if (land[i] && (hi < 0 || land[i] > land[hi])) hi = i;
    if (hi >= 0 && land[hi] > 1) stops.push({ x: wx(cx(hi)), z: wx(cz(hi)) });
    const ring = Math.max(6, ext * 0.6);
    for (let k = 0; k < 8; k++) {
      const a = k / 8 * Math.PI * 2;
      stops.push({ x: mx + Math.cos(a) * ring, z: mz + Math.sin(a) * ring });
    }
    // round the island in order, dropping stops that crowd each other
    stops.forEach((p) => { p.a = Math.atan2(p.z - mz, p.x - mx); p.r = Math.hypot(p.x - mx, p.z - mz); });
    stops.sort((a, b) => a.a - b.a);
    const pts = [];
    stops.forEach((p) => { if (!pts.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 5)) pts.push(p); });
    // and swing in over the middle once, so it really goes through the island
    if (pts.length > 4) pts.splice(Math.floor(pts.length / 2), 0, { x: mx, z: mz });
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p.x, 0, p.z)), true, 'centripetal');
    // heights along the way: clear what's below, then smooth so it floats instead of bobbing
    const S = 240, hs = new Float32Array(S), tmp = new THREE.Vector3();
    for (let k = 0; k < S; k++) { curve.getPointAt(k / S, tmp); hs[k] = Math.max(2.6, skyline(tmp.x, tmp.z, 2) + 3.2); }
    const hm = new Float32Array(S);
    for (let k = 0; k < S; k++) { let m = 0; for (let j = -6; j <= 6; j++) m = Math.max(m, hs[(k + j + S) % S]); hm[k] = m; }
    for (let k = 0; k < S; k++) { let a = 0; for (let j = -8; j <= 8; j++) a += hm[(k + j + S) % S]; hs[k] = a / 17; }
    // small islands: keep the camera turned in toward the middle, so it never just stares at the sea
    return { curve: curve, hs: hs, len: curve.getLength(), mid: new THREE.Vector3(mx, Math.max(1, skyline(mx, mz, 1)), mz), inward: Math.max(0.2, Math.min(0.65, 1 - ext / 36)) };
  }
  function movieHeight(u) {
    const hs = movie.hs, S = hs.length, f = ((u % 1) + 1) % 1 * S, k = Math.floor(f), t = f - k;
    return hs[k] + (hs[(k + 1) % S] - hs[k]) * t;
  }
  function startMovie() {
    if (!started || walking || movie || chart || sail) return;
    if (walkPick) cancelWalkPick();
    endStroke();
    const path = moviePath();
    movie = Object.assign(path, { u: 0, pos: new THREE.Vector3(), look: new THREE.Vector3(), fade: 0,
      saved: { tx: cam.tx, tz: cam.tz, ty: cam.ty, yaw: cam.yaw, yawT: cam.yawT, el: cam.el, dist: cam.dist, distT: cam.distT } });
    cam.dist = cam.distT = 30;
    camera.near = 0.3; camera.updateProjectionMatrix();
    ui.classList.add('movie');
    movieUI.hidden = false;
    cursorMesh.visible = false;
    updateMovie(0);
    pluck(4); pluck(7, 0.15); pluck(11, 0.3);
  }
  function stopMovie() {
    if (!movie) return;
    Object.assign(cam, movie.saved);
    movie = null;
    camera.near = 1; camera.updateProjectionMatrix();
    ui.classList.remove('movie');
    movieUI.hidden = true;
    softSfx();
  }
  const _mv = new THREE.Vector3();
  function updateMovie(dt) {
    movie.u = (movie.u + dt * 3.2 / movie.len) % 1;          // a slow, steady glide
    movie.curve.getPointAt(movie.u, movie.pos);
    movie.pos.y = movieHeight(movie.u);
    const ahead = (movie.u + 7 / movie.len) % 1;             // look a few steps down the way
    movie.curve.getPointAt(ahead, _mv);
    _mv.setY(movieHeight(ahead) - 1.6).lerp(movie.mid, movie.inward);
    if (dt) movie.look.lerp(_mv, Math.min(1, dt * 2)); else movie.look.copy(_mv);
    cam.tx = movie.pos.x; cam.tz = movie.pos.z;               // the sea and shadows come along
    cam.yaw = cam.yawT = Math.atan2(movie.pos.x - movie.look.x, movie.pos.z - movie.look.z);
  }
  document.getElementById('movieBtn').addEventListener('click', function () { unlockAudio(); startMovie(); });
  movieUI.addEventListener('pointerdown', function (e) { e.stopPropagation(); e.preventDefault(); stopMovie(); });

  // no text selection or select-all menu from long presses (the rename boxes still work)
  document.addEventListener('selectstart', function (e) {
    const t = e.target && e.target.nodeType === 1 ? e.target : e.target && e.target.parentElement;
    if (!(t && t.closest && t.closest('input'))) e.preventDefault();
  });
  document.addEventListener('contextmenu', function (e) { if (!(e.target.closest && e.target.closest('input'))) e.preventDefault(); });

  // ---------- SAIL: every island has its own hex on one big sea, and a boat goes between them ----------
  // The open island is always in the middle of the world (0, 0), so building, walking and the rest
  // work just as before. The others stand round it as light copies: one mesh for the ground and one
  // for everything built on it, drawn from their saves a few cells per frame and only once something
  // can see them. When the boat ties up, the island it reached becomes the open one.
  // The hexes are all one size, just big enough for the biggest island (at 180 the whole 64 x 64 map fits).
  let HEX = 180, HEXR = HEX / Math.sqrt(3);       // from one island's middle to the next; from a middle to a corner
  // how far (x, z) is from the middle, measured out toward the nearest side of the hex
  const hexOut = (x, z) => Math.max(Math.abs(x), Math.abs(x) / 2 + Math.abs(z) * Math.sqrt(3) / 2);
  function reachOf(ld, kd) {
    let far = 0;
    for (let i = 0; i < N * N; i++) if (ld[i] || kd[i]) far = Math.max(far, hexOut(wx(cx(i)), wx(cz(i))));
    return Math.ceil(far);
  }
  function sizeHexes() {
    let most = 0;
    islands.forEach(function (e) {
      if (!(e.reach >= 0)) {         // (saved before there were hexes)
        let u = null;
        try { u = unpack(localStorage.getItem(islandKey(e.id))); } catch (err) { /* storage can be off */ }
        e.reach = u ? reachOf(u.land, u.kind) : 0;
      }
      most = Math.max(most, e.reach);
    });
    HEX = Math.max(96, Math.min(180, Math.ceil(most / 5) * 10 + 28)); HEXR = HEX / Math.sqrt(3);
  }
  const hexX = (h) => HEX * (h[0] + h[1] / 2), hexZ = (h) => HEX * Math.sqrt(3) / 2 * h[1];
  const HDIR = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]];
  const isHex = (h) => Array.isArray(h) && Number.isInteger(h[0]) && Number.isInteger(h[1]);
  // an island without a hex gets the free one nearest the middle (oldest island first), and keeps it
  function placeHexes() {
    const taken = {};
    islands.forEach(function (e) { if (isHex(e.hex) && !taken[e.hex]) taken[e.hex] = 1; else delete e.hex; });
    let q = 0, r = 0, ring = 0, side = 0, step = 0;
    const next = function () {
      if (ring && ++step < ring) { q += HDIR[side][0]; r += HDIR[side][1]; return; }
      if (ring && side < 5) { q += HDIR[side][0]; r += HDIR[side][1]; side++; step = 0; return; }
      ring++; side = 0; step = 0; q = 0; r = -ring;       // on to the next ring out
    };
    for (let n = islands.length - 1; n >= 0; n--) {
      if (islands[n].hex) continue;
      while (taken[[q, r]]) next();
      islands[n].hex = [q, r]; taken[[q, r]] = 1;
    }
  }
  // where another island is, seen from the open one
  function offsetOf(e) {
    const o = (entry(curId) || {}).hex || [0, 0], h = e.hex || o;
    return { x: hexX(h) - hexX(o), z: hexZ(h) - hexZ(o) };
  }

  // ---- drawing a far island ----
  // The builders above all read the open island's cells and colours, so for a moment the far
  // island's are put in their place.
  const swapB = new Uint8Array(N * N), swapF = new Float32Array(N * N);
  function swapCells(u) {
    [[land, u.land], [kind, u.kind], [hgt, u.hgt], [col, u.col], [vr, u.vr], [visH, u.visH]].forEach(function (p) {
      const t = p[0] === visH ? swapF : swapB;
      t.set(p[0]); p[0].set(p[1]); p[1].set(t);
    });
  }
  function inside(u, fn) {
    const was = [styleN, weather, chimneys, fallSpots, RSAMP];
    swapCells(u);
    styleN = u.style; weather = u.weather; chimneys = new Map(); fallSpots = new Map(); RSAMP = [-1, -0.7, 0, 0.7, 1]; plain = u.plain;
    paint();
    try { fn(); } finally {
      swapCells(u);
      styleN = was[0]; weather = was[1]; chimneys = was[2]; fallSpots = was[3]; RSAMP = was[4]; plain = false;
      paint();
    }
  }
  // Triangles packed small (24 bytes a corner instead of 44): a big town is a lot of them.
  function Pack() { this.n = 0; this.room(3000); }
  Pack.prototype.room = function (cap) {
    const old = this;
    [['p', Float32Array, 3], ['m', Int8Array, 4], ['c', Uint8Array, 4], ['u', Int16Array, 2]].forEach(function (q) {
      const a = new q[1](cap * q[2]);
      if (old[q[0]]) a.set(old[q[0]]);
      old[q[0]] = a;
    });
    this.cap = cap;
  };
  const PUV = 8;                     // the wash repeats, so each triangle's place on it is kept within 0..8
  // p, c: corners and colours, three numbers each; put down at x, y, z, turned by a and s times the size
  Pack.prototype.add = function (p, c, x, y, z, a, s) {
    const cnt = p.length / 3, co = Math.cos(a || 0) * (s || 1), si = Math.sin(a || 0) * (s || 1);
    if (this.n + cnt > this.cap) this.room(Math.max(this.cap * 2, this.n + cnt));
    const P = this.p;
    for (let k = 0; k < cnt; k += 3) {
      const o = this.n * 3;
      for (let j = 0; j < 3; j++) {
        const q = (k + j) * 3;
        P[o + j * 3] = x + p[q] * co + p[q + 2] * si;
        P[o + j * 3 + 1] = y + p[q + 1] * (s || 1);
        P[o + j * 3 + 2] = z - p[q] * si + p[q + 2] * co;
      }
      const ux = P[o + 3] - P[o], uy = P[o + 4] - P[o + 1], uz = P[o + 5] - P[o + 2], vx = P[o + 6] - P[o], vy = P[o + 7] - P[o + 1], vz = P[o + 8] - P[o + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = 127 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
      nx *= l; ny *= l; nz *= l;
      const flat = Math.abs(ny) >= Math.abs(nx) && Math.abs(ny) >= Math.abs(nz), side = Math.abs(nx) >= Math.abs(nz);
      let bu = 0, bv = 0;
      for (let j = 0; j < 3; j++) {
        const t = this.n + j, g = o + j * 3, q = (k + j) * 3;
        this.m[t * 4] = nx; this.m[t * 4 + 1] = ny; this.m[t * 4 + 2] = nz;
        for (let b = 0; b < 3; b++) this.c[t * 4 + b] = Math.max(0, Math.min(255, (c ? c[q + b] : 1) * 255 + 0.5));
        this.c[t * 4 + 3] = 255;
        const u = (flat ? P[g] : side ? P[g + 2] : P[g]) * 0.3, v = (flat ? P[g + 2] : P[g + 1]) * 0.3;
        if (!j) { bu = Math.floor(u) - 3; bv = Math.floor(v) - 3; }
        this.u[t * 2] = Math.max(0, Math.min(1, (u - bu) / PUV)) * 32767; this.u[t * 2 + 1] = Math.max(0, Math.min(1, (v - bv) / PUV)) * 32767;
      }
      this.n += 3;
    }
  };
  Pack.prototype.geo = function () {
    const g = new THREE.BufferGeometry(), n = this.n;
    g.setAttribute('position', new THREE.BufferAttribute(this.p.slice(0, n * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.m.slice(0, n * 4), 4, true));
    g.setAttribute('color', new THREE.BufferAttribute(this.c.slice(0, n * 4), 4, true));
    g.setAttribute('uv', new THREE.BufferAttribute(this.u.slice(0, n * 2), 2, true));
    return g;
  };
  const farTex = washTex.clone(); farTex.repeat.set(PUV, PUV); farTex.needsUpdate = true;
  const farMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, map: farTex });
  // a tree in a big forest far away: a trunk and one lump
  function simpleTree(v) {
    const b = new Builder();
    b.box(-0.1, 0, -0.1, 0.1, 0.7, 0.1, K.trunk);
    if (v === 1) { b.add(CONE, M(0, 1.1, 0, 0.6, 1.5, 0.6), K.pine); b.add(CONE, M(0, 1.75, 0, 0.34, 0.9, 0.34), K.pine2); }
    else b.add(ICO, M(0, 1.15, 0, 0.68, 0.68, 0.68), v === 0 ? K.leaf : K.pink);
    return b;
  }
  // The whole job, stopping after every row or cell so it can be spread over many frames.
  function* drawIsland(f) {
    const u = f.u, grp = new THREE.Group();
    let peak = 0, floors = 0, trees = 0;
    for (let i = 0; i < N * N; i++) {
      visH[i] = groundY(i);
      peak = Math.max(peak, land[i]);
      if (kind[i] === HOUSE) floors += hgt[i]; else if (kind[i] === NATURE) trees++;
    }
    plain = u.plain = floors > 900;
    // the ground: a line down each side of every cell's flat middle (and one down the middle where there are peaks)
    const per = peak > HILLLV ? [-0.7, 0, 0.7] : [-0.7, 0.7], P0 = -3, G = (N + 6) * per.length;
    const at = (n) => wx(P0 + Math.floor(n / per.length)) + per[n % per.length];
    const H = new Float32Array(G * G).fill(SEABED), ids = new Int32Array(G * G).fill(-1), near = new Uint8Array((N + 6) * (N + 6));
    for (let i = 0; i < N * N; i++) if (land[i]) for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) near[(cz(i) + 3 + dz) * (N + 6) + cx(i) + 3 + dx] = 1;
    for (let r = 0; r < G; r++) {
      const row = Math.floor(r / per.length) * (N + 6);
      for (let c = 0; c < G; c++) if (near[row + Math.floor(c / per.length)]) H[r * G + c] = groundAt(at(c), at(r));
      yield;
    }
    const pos = [], nor = [], colr = [], uv = [], sea = [], idx = [], e = 0.12;
    const vert = function (r, c) {
      const k = r * G + c;
      if (ids[k] >= 0) return ids[k];
      const x = at(c), z = at(r), y = H[k];
      const hx = (groundAt(x + e, z) - groundAt(x - e, z)) / (2 * e), hz = (groundAt(x, z + e) - groundAt(x, z - e)) / (2 * e);
      const il = 1 / Math.sqrt(hx * hx + 1 + hz * hz);
      tintGround(x, y, z, il);
      pos.push(x, y, z); nor.push(-hx * il, il, -hz * il); colr.push(tc.r, tc.g, tc.b); uv.push(x * 0.085, z * 0.085); sea.push(bySea(x, z));
      return (ids[k] = pos.length / 3 - 1);
    };
    for (let r = 0; r < G - 1; r++) {
      for (let c = 0; c < G - 1; c++) {
        const k = r * G + c;
        if (Math.max(H[k], H[k + 1], H[k + G], H[k + G + 1]) < SEABED + 0.002) continue;
        const a = vert(r, c), b = vert(r + 1, c), d = vert(r, c + 1), g = vert(r + 1, c + 1);
        idx.push(a, b, d, d, b, g);
      }
      yield;
    }
    if (idx.length) {
      const g = new THREE.BufferGeometry();
      [['position', pos, 3], ['normal', nor, 3], ['color', colr, 3], ['uv', uv, 2], ['aSea', sea, 1]].forEach(function (q) { g.setAttribute(q[0], new THREE.Float32BufferAttribute(q[1], q[2])); });
      g.setIndex(idx);
      grp.add(new THREE.Mesh(g, terrMat));
    }
    yield;
    // everything on it
    const town = new Pack(), glow = new Pack(), nat = [], wat = [new Builder(), new Builder()], fall = [new FallBuilder(), new FallBuilder()];
    const blades = [bladeGeo.attributes.position.array, bladeGeo.attributes.color.array];
    for (let i = 0; i < N * N; i++) {
      const k = kind[i];
      if (k === NONE) continue;
      const x = wx(cx(i)), y = cellBaseY(i), z = wx(cz(i));
      if (k === NATURE) {
        const v = vr[i] % NATURE_N;
        if (!nat[v]) {
          if (trees > 250 && (v === 0 || v === 1 || v === 3)) { const t = simpleTree(v); nat[v] = [t.p, t.c]; }
          else { const g = makeNature(v); nat[v] = [g.attributes.position.array, g.attributes.color.array]; g.dispose(); }
        }
        town.add(nat[v][0], nat[v][1], x, y, z, rnd(i + 5) * 6.28, 0.85 + rnd(i + 9) * 0.3);
      } else {
        const b = new Builder(), g = new Builder(), w = new Builder(), fl = new FallBuilder(), lava = isLava(i) ? 1 : 0;
        if (k === HOUSE) buildHouse(i, b, g, null);
        else if (k === PATH) buildPath(i, b, g);
        else if (k === SPECIAL) { buildSpecial(i, b, g); if (vr[i] % SPECIAL_N === 2) town.add(blades[0], blades[1], x, y + 2, z + 0.72); }
        else if (k === RIVER) buildRiver(i, b, w, fl);
        else if (k === BEACH) buildBeach(i, b);
        else buildDock(i, b, g);
        town.add(b.p, b.c, x, y, z);
        glow.add(g.p, null, x, y, z);
        for (let n = 0; n < w.p.length; n += 3) wat[lava].p.push(w.p[n] + x, w.p[n + 1] + y, w.p[n + 2] + z);
        for (let n = 0; n < w.c.length; n++) wat[lava].c.push(w.c[n]);
        for (let n = 0; n < fl.p.length; n += 3) fall[lava].p.push(fl.p[n] + x, fl.p[n + 1] + y, fl.p[n + 2] + z);
        for (let n = 0; n < fl.uv.length; n++) fall[lava].uv.push(fl.uv[n]);
      }
      yield;
    }
    if (town.n) grp.add(new THREE.Mesh(town.geo(), farMat));
    if (glow.n) grp.add(new THREE.Mesh(glow.geo(), glowMat));
    [riverMat, lavaMat].forEach(function (m, n) { if (!wat[n].empty()) grp.add(new THREE.Mesh(wat[n].build(), m)); });
    [fallMat, lavaFallMat].forEach(function (m, n) { if (fall[n].p.length) grp.add(new THREE.Mesh(fall[n].build(), m)); });
    grp.position.copy(f.at);
    if (f.grp) dropGroup(f.grp);
    f.grp = grp; f.done = true;
    scene.add(grp);
  }
  function dropGroup(g) { scene.remove(g); g.children.forEach(function (m) { m.geometry.dispose(); }); }

  const far = new Map();             // island id -> its far-away copy
  // match the copies up with the saved islands: called whenever an island is opened, made or deleted
  function syncFar() {
    sizeHexes();
    far.forEach(function (f, id) { if (!entry(id)) { if (f.grp) dropGroup(f.grp); far.delete(id); } });
    islands.forEach(function (e) {
      let f = far.get(e.id);
      if (e.id === curId) { if (f) { f.here = true; if (f.grp) f.grp.visible = false; } return; }
      let raw = '';
      try { raw = localStorage.getItem(islandKey(e.id)) || ''; } catch (err) { /* storage can be off */ }
      const hol = holiday();
      if (!f) far.set(e.id, f = { id: e.id, at: new THREE.Vector3() });
      if (f.raw !== raw || f.hol !== hol) Object.assign(f, { raw: raw, hol: hol, u: undefined, job: null, done: false });
      const o = offsetOf(e);
      f.here = false; f.at.set(o.x, 0, o.z);
      if (f.grp) f.grp.position.copy(f.at);
    });
    drawLanes();
  }
  function farCells(f) {             // its cells, read from the save the first time they're wanted
    if (f.u === undefined) {
      f.u = unpack(f.raw);
      if (f.u) f.u.visH = new Float32Array(N * N);
      f.berth = berthOf(f.u);
    }
    return f.u;
  }
  function farSolid(x, z) {          // is some other island in the way here?
    let hit = false;
    far.forEach(function (f) {
      if (hit || f.here || !f.u) return;
      const a = Math.floor((x - f.at.x) / T + N / 2), c = Math.floor((z - f.at.z) / T + N / 2);
      for (let k = 0; k < 9 && !hit; k++) { const p = a + k % 3 - 1, q = c + (k / 3 | 0) - 1; hit = inb(p, q) && !!(f.u.land[q * N + p] || f.u.kind[q * N + p]); }
    });
    return hit;
  }
  // a few milliseconds of drawing each frame, nearest first, and only when they could be in view
  function updateFar(dt) {
    const looking = chart || sail || walking || cam.dist * fitK > 75;
    lanes.visible = !!looking && !walking || !!chart;
    let best = null, bd = 1e9;
    far.forEach(function (f) {
      if (f.here) return;
      const d = Math.hypot(f.at.x - cam.tx, f.at.z - cam.tz);
      if (f.grp) f.grp.visible = !!looking && (!!chart || d < scene.fog.far + 100);
      if (f.done) return;
      const want = sail && f.id === sail.to ? -1 : d;
      if (want < bd) { bd = want; best = f; }
    });
    if (looking && best && !stroke) {
      const f = best, t1 = performance.now() + (chart ? 10 : 4);
      if (!farCells(f)) { f.done = true; return; }
      inside(f.u, function () {
        if (!f.job) f.job = drawIsland(f);
        while (performance.now() < t1) if (f.job.next().done) { f.job = null; break; }
      });
    }
    ferry.position.y = -0.04 + Math.sin(clock * 1.2) * 0.05;
    if (!sail) ferry.rotation.x = Math.sin(clock * 0.9) * 0.03;
    void dt;
  }

  // ---- the lanes between the hexes ----
  const laneMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide });
  const lanes = new THREE.Mesh(new THREE.BufferGeometry(), laneMat);
  lanes.renderOrder = 2; lanes.frustumCulled = false; lanes.visible = false;
  scene.add(lanes);
  function drawLanes() {
    const p = [], seen = {}, w = chart ? Math.max(0.6, chart.zmax * fitK / 480) : 0.4;
    islands.forEach(function (e) {
      const o = offsetOf(e);
      for (let k = 0; k < 6; k++) {
        const a0 = Math.PI / 6 + k * Math.PI / 3, a1 = a0 + Math.PI / 3;
        const x0 = o.x + Math.cos(a0) * HEXR, z0 = o.z + Math.sin(a0) * HEXR, x1 = o.x + Math.cos(a1) * HEXR, z1 = o.z + Math.sin(a1) * HEXR;
        const id = Math.round(x0 + x1) + ',' + Math.round(z0 + z1);
        if (seen[id]) continue;                          // two islands side by side share this edge
        seen[id] = 1;
        const dx = (x1 - x0) / HEXR, dz = (z1 - z0) / HEXR, parts = chart ? 1 : 26;       // dashes, except on the map
        for (let n = 0; n < parts; n++) {
          const s0 = n / parts * HEXR, s1 = s0 + HEXR / parts * (chart ? 1 : 0.55);
          const Q = (s, q) => [x0 + dx * s - dz * q, 0.16, z0 + dz * s + dx * q];
          p.push(...Q(s0, -w), ...Q(s0, w), ...Q(s1, w), ...Q(s0, -w), ...Q(s1, w), ...Q(s1, -w));
        }
      }
    });
    lanes.geometry.dispose();
    lanes.geometry = new THREE.BufferGeometry();
    lanes.geometry.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    laneMat.opacity = chart ? 0.75 : 0.3;
  }

  // ---- the boat, and where it ties up ----
  const ferry = new THREE.Mesh((function () {
    const b = new Builder(), hull = C(0x2f7fb8), deck = C(0xd9b07a);
    b.quad([-1.25, 0.3, -0.5], [-1.25, 0.3, 0.5], [0.8, 0.3, 0.5], [0.8, 0.3, -0.5], deck);
    b.tri([0.8, 0.3, -0.5], [0.8, 0.3, 0.5], [1.5, 0.3, 0], deck);
    [-1, 1].forEach(function (s) {
      b.quad([-1.25, -0.2, 0.42 * s], [0.8, -0.2, 0.42 * s], [0.8, 0.4, 0.56 * s], [-1.25, 0.4, 0.56 * s], hull);
      b.quad([0.8, -0.2, 0.42 * s], [1.4, -0.2, 0], [1.65, 0.52, 0], [0.8, 0.4, 0.56 * s], hull);
      b.quad([-1.25, 0.4, 0.58 * s], [0.8, 0.4, 0.58 * s], [0.8, 0.5, 0.58 * s], [-1.25, 0.5, 0.58 * s], K.white);
      b.quad([0.8, 0.4, 0.58 * s], [1.68, 0.52, 0], [1.68, 0.62, 0], [0.8, 0.5, 0.58 * s], K.white);
      b.box(-1.25, 0.5, 0.52 * s - 0.05, 0.8, 0.54, 0.52 * s + 0.05, K.wood);
    });
    b.box(-1.3, -0.2, -0.54, -1.22, 0.54, 0.54, hull);
    b.box(-0.72, 0.3, -0.5, -0.46, 0.48, 0.5, K.wood);                          // a bench
    b.box(0.72, 0.3, -0.05, 0.8, 0.58, 0.05, K.woodDark);                        // the steering wheel
    b.add(new THREE.TorusGeometry(0.13, 0.025, 5, 12), M(0.7, 0.62, 0, 0.8, 0.8, 0.8, 0, Math.PI / 2), K.woodDark);
    b.box(0.69, 0.61, -0.1, 0.71, 0.63, 0.1, K.woodDark); b.box(0.69, 0.52, -0.01, 0.71, 0.72, 0.01, K.woodDark);
    b.box(-1.14, 0.3, -0.16, -0.84, 0.56, 0.16, K.dark);                        // the engine, with a little funnel
    b.add(CYL, M(-0.99, 0.72, 0, 0.09, 0.36, 0.09), K.cream); b.add(CYL, M(-0.99, 0.86, 0, 0.1, 0.09, 0.1), K.red);
    b.box(-1.21, 0.5, 0.36, -1.17, 1.35, 0.4, K.woodDark);                      // a flag at the back
    b.quad([-1.21, 1.32, 0.38], [-1.21, 1.04, 0.38], [-1.62, 1.08, 0.38], [-1.62, 1.28, 0.38], K.yellow);
    b.add(new THREE.TorusGeometry(0.15, 0.05, 6, 12), M(-0.15, 0.36, 0.62, 1, 1, 1), K.red);      // a life ring
    return b.build();
  })(), townMat);
  ferry.scale.setScalar(1.5); ferry.castShadow = true; ferry.visible = false;
  const rider = new THREE.Mesh(walkMesh.geometry, townMat);
  rider.position.set(0.3, 0.3, 0); rider.visible = false; rider.castShadow = true;
  const wake = new THREE.Mesh((function () {
    const g = new THREE.BufferGeometry(), p = [];
    [-1, 1].forEach(function (s) { p.push(0.6, 0.12, 0.5 * s, -5.5, 0.12, 2.1 * s, -4.6, 0.12, 1.2 * s); });
    p.push(-1.2, 0.12, -0.4, -1.2, 0.12, 0.4, -4.2, 0.12, 0);
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    return g;
  })(), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
  wake.renderOrder = 3; wake.visible = false;
  ferry.add(rider, wake);
  scene.add(ferry);
  // The best place to tie up: water the open sea reaches, beside a dock if there is one, else a
  // low shore, with room for the boat -- and on the near side, where it's easy to see.
  function berthOf(u) {
    const W = N + 6, sea = new Uint8Array(W * W), ld = u && u.land, kd = u && u.kind;
    const full = (x, z) => !!u && inb(x, z) && !!(ld[z * N + x] || kd[z * N + x]);
    const todo = [0];
    sea[0] = 1;
    while (todo.length) {
      const i = todo.pop(), x = i % W, z = (i / W) | 0;
      for (let d = 0; d < 4; d++) {
        const a = x + DX[d], b = z + DZ[d];
        if (a < 0 || b < 0 || a >= W || b >= W || sea[b * W + a] || full(a - 3, b - 3)) continue;
        sea[b * W + a] = 1; todo.push(b * W + a);
      }
    }
    const wet = (x, z) => x < -3 || z < -3 || x >= N + 3 || z >= N + 3 || !!sea[(z + 3) * W + x + 3];
    let best = { x: 0, z: 0, yaw: 0, cell: -1 }, top = -1e9;
    for (let i = 0; u && i < N * N; i++) {
      if (!ld[i] && !kd[i]) continue;
      const x = cx(i), z = cz(i);
      let worth = 0;
      if (kd[i] === DOCK) worth = u.vr[i] % DOCK_N === 2 ? 60 : 100;
      else if (ld[i] === 1) worth = kd[i] === PATH ? 40 : kd[i] === NONE || kd[i] === BEACH ? 30 : 5;
      else worth = -20;
      for (let d = 0; d < 4; d++) {
        const a = x + DX[d], b = z + DZ[d], e = (d + 1) % 4;
        if (!wet(a, b)) continue;
        let room = 0;
        for (let k = -1; k <= 1; k++) for (let j = 0; j <= 2; j++) if (wet(a + DX[d] * j + DX[e] * k, b + DZ[d] * j + DZ[e] * k)) room++;
        const score = worth + room * 4 + (x + z) * 0.2;
        if (score > top) { top = score; best = { x: wx(a) - DX[d] * 0.12, z: wx(b) - DZ[d] * 0.12, yaw: Math.atan2(-DZ[e], DX[e]), cell: i }; }
      }
    }
    return best;
  }
  let berth = { x: 0, z: 0, yaw: 0, cell: -1 };
  function moorBoat() {
    if (sail) return;
    berth = berthOf({ land: land, kind: kind, vr: vr });
    ferry.position.set(berth.x, 0, berth.z);
    ferry.rotation.set(0, berth.yaw, 0);
    ferry.visible = berth.cell >= 0;
  }
  const nearBoat = () => walking && ferry.visible && Math.hypot(walker.x - ferry.position.x, walker.z - ferry.position.z) < 5;
  eggs.push({ who: ferry.position, r: 24, live: () => ferry.visible && !sail && !chart && !movie && started, tap: function () { openChart(); } });

  // ---- the map: every island from above, tap one to go there ----
  let chart = null, sail = null, crossing = false;
  const chartUI = document.getElementById('chartUI'), chartNames = document.getElementById('chartNames'), chartText = document.getElementById('chartText');
  const goBtn = document.getElementById('chartGo'), boardBtn = document.getElementById('wBoard');
  const hexSpot = new THREE.Mesh(new THREE.CircleGeometry(0.97, 6, Math.PI / 6), new THREE.MeshBasicMaterial({ color: 0xffd84f, transparent: true, opacity: 0.4, depthWrite: false }));
  hexSpot.rotation.x = -Math.PI / 2; hexSpot.position.y = 0.14; hexSpot.renderOrder = 1; hexSpot.visible = false;
  scene.add(hexSpot);
  const _s = new THREE.Vector3();
  const camNow = () => ({ tx: cam.tx, tz: cam.tz, ty: cam.ty, yaw: cam.yaw, yawT: cam.yawT, el: cam.el, dist: cam.dist, distT: cam.distT });
  function setLens(near, end) { camera.near = near; camera.far = end || 1500; resize(); }
  function openChart() {
    if (!started || chart || sail || movie || crossing) return;
    endStroke();
    if (walkPick) cancelWalkPick();
    if (!walking) captureThumb();
    save();
    if (islands.length < 2) {
      ask({ title: 'WHERE TO?', text: 'THE BOAT NEEDS ANOTHER ISLAND TO SAIL TO. MAKE A NEW ONE?', yes: 'NEW ISLAND' }, function () { if (walking) stopWalk(); newIsland(); });
      return;
    }
    syncFar();
    const ends = [];                 // the corners that have to be in the picture
    let lim = 0;
    islands.forEach(function (e) {
      const o = offsetOf(e);
      lim = Math.max(lim, Math.abs(o.x) + 60, Math.abs(o.z) + 60);
      ends.push([o.x - HEX / 2, o.z - HEXR / 2], [o.x + HEX / 2, o.z - HEXR / 2], [o.x, o.z - HEXR], [o.x - HEX / 2, o.z + HEXR * 0.95], [o.x + HEX / 2, o.z + HEXR * 0.95]);
    });
    chart = { cam: camNow(), sel: null, tags: [], lim: lim, zmax: 0 };
    Object.assign(cam, { tx: 0, tz: 0, ty: 0, yaw: 0, yawT: 0, el: 1.0, dist: 600, distT: 600 });
    setLens(4, 9000);
    // step back and slide over until every hex just fits above the bar at the bottom
    for (let n = 0; n < 14; n++) {
      let l = 9, r = -9, t = -9, b = 9;
      placeCamera(); camera.updateMatrixWorld();
      ends.forEach(function (q) { _s.set(q[0], 0, q[1]).project(camera); l = Math.min(l, _s.x); r = Math.max(r, _s.x); t = Math.max(t, _s.y); b = Math.min(b, _s.y); });
      const half = Math.tan(camera.fov / 2 * Math.PI / 180) * cam.dist * fitK;
      cam.tx += (l + r) / 2 * half * camera.aspect; cam.tz -= ((t + b) / 2 - 0.13) * half / Math.sin(cam.el);
      cam.dist *= Math.max(0.3, Math.min(3, Math.max((r - l) / 1.86, (t - b) / 1.6)));
    }
    cam.dist = Math.max(200, cam.dist); cam.distT = cam.dist; cam.dist *= 0.85;
    chart.zmax = cam.distT * 1.25;
    setLens(4, cam.distT * fitK * 6);
    ui.classList.add('atsea');
    if (walking) walkUI.hidden = true;
    chartUI.hidden = false;
    chartNames.innerHTML = '';
    islands.forEach(function (e) {
      const t = document.createElement('button'), here = e.id === curId, o = offsetOf(e);
      t.type = 'button'; t.className = 'townLabel seaName' + (here ? ' here' : '');
      [['tn', e.name], ['th', here ? 'YOU ARE HERE' : homesText(e.homes)]].forEach(function (q) { const s = document.createElement('span'); s.className = q[0]; s.textContent = q[1]; t.appendChild(s); });
      t.addEventListener('pointerdown', function (ev) { ev.stopPropagation(); });
      t.addEventListener('click', function () { tapIsland(e); });
      chartNames.appendChild(t);
      chart.tags.push({ e: e, el: t, x: o.x, z: o.z });
    });
    drawLanes();
    chooseIsland(null);
    blipSfx();
  }
  function chooseIsland(e) {
    chart.sel = e;
    chart.tags.forEach(function (t) { t.el.classList.toggle('on', t.e === e); });
    hexSpot.visible = !!e;
    if (e) { const o = offsetOf(e); hexSpot.position.x = o.x; hexSpot.position.z = o.z; hexSpot.scale.setScalar(HEXR); }
    chartText.textContent = e ? 'SAIL TO ' + e.name + '?' : 'TAP AN ISLAND TO SAIL THERE';
    goBtn.hidden = !e;
  }
  function tapIsland(e) {
    if (e.id === curId) { chooseIsland(null); toast('YOU ARE HERE'); softSfx(); return; }
    if (chart.sel === e) { setSail(); return; }
    chooseIsland(e); pluck(5);
  }
  function closeChart() {
    if (!chart) return;
    Object.assign(cam, chart.cam);
    chart = null;
    hexSpot.visible = false; chartUI.hidden = true;
    setLens(walking ? 0.06 : 1);
    ui.classList.remove('atsea');
    walkUI.hidden = !walking;
    drawLanes();
  }
  function updateChart() {
    const r = view.getBoundingClientRect();
    camera.updateMatrixWorld();
    chart.tags.forEach(function (t) {
      _s.set(t.x, 0, t.z + HEXR * 0.72).project(camera);
      t.el.style.left = ((_s.x + 1) / 2 * r.width) + 'px'; t.el.style.top = ((1 - _s.y) / 2 * r.height) + 'px';
    });
    hexSpot.material.opacity = 0.35 + Math.sin(clock * 4) * 0.12;
  }
  function stepChart(dx, dy) {       // arrows and the controller: on to the next island that way
    const from = offsetOf(chart.sel || entry(curId));
    let best = null, bd = 1e9;
    islands.forEach(function (e) {
      if (e.id === curId || e === chart.sel) return;
      const o = offsetOf(e), x = o.x - from.x, z = o.z - from.z, on = x * dx + z * dy;
      if (on <= 1) return;
      const d = Math.hypot(x, z) * (2 - on / Math.hypot(x, z));
      if (d < bd) { bd = d; best = e; }
    });
    if (best) { chooseIsland(best); pluck(5); }
  }

  // ---- finding the way: round the islands, in open water ----
  const seaCost = [0, 1, 1, 2, 4];
  function findWay(from, to) {
    const x0 = Math.floor((Math.min(from.x, to.x) - 130) / T) * T, z0 = Math.floor((Math.min(from.z, to.z) - 130) / T) * T;
    const W = Math.ceil((Math.max(from.x, to.x) + 130 - x0) / T), Hh = Math.ceil((Math.max(from.z, to.z) + 130 - z0) / T);
    const g = new Uint8Array(W * Hh);          // 0 open sea ... 4 right by the shore, 9 land
    const mark = function (ld, kd, ox, oz) {
      for (let i = 0; i < N * N; i++) {
        if (!ld[i] && !kd[i]) continue;
        const px = (wx(cx(i)) + ox - x0) / T, pz = (wx(cz(i)) + oz - z0) / T, gx = Math.floor(px), gz = Math.floor(pz);
        for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) {
          const a = gx + dx, b = gz + dz;
          if (a < 0 || b < 0 || a >= W || b >= Hh) continue;
          const d = Math.max(Math.abs(a + 0.5 - px), Math.abs(b + 0.5 - pz)), v = d < 0.6 ? 9 : d < 1.6 ? 4 : d < 2.6 ? 3 : d < 3.6 ? 2 : 1;
          if (g[b * W + a] < v) g[b * W + a] = v;
        }
      }
    };
    mark(land, kind, 0, 0);
    far.forEach(function (f) {
      if (f.here || f.at.x < x0 - 70 || f.at.z < z0 - 70 || f.at.x > x0 + W * T + 70 || f.at.z > z0 + Hh * T + 70) return;
      const u = farCells(f);
      if (u) mark(u.land, u.kind, f.at.x, f.at.z);
    });
    const cell = (p) => Math.floor((p.z - z0) / T) * W + Math.floor((p.x - x0) / T);
    const level = (x, z) => g[Math.floor((z - z0) / T) * W + Math.floor((x - x0) / T)];
    // shortest way (Dijkstra, with a ring of buckets because every step costs under 64)
    const A = cell(from), Z = cell(to), cost = new Int32Array(W * Hh).fill(1e9), prev = new Int32Array(W * Hh).fill(-1);
    const ring = Array.from({ length: 64 }, () => []);
    g[A] = g[Z] = 4;
    cost[A] = 0; ring[0].push(A);
    for (let c = 0, idle = 0; idle < 64 && prev[Z] < 0; c++) {
      const b = ring[c % 64];
      if (!b.length) { idle++; continue; }
      idle = 0;
      while (b.length) {
        const i = b.pop();
        if (cost[i] !== c) continue;
        const x = i % W, z = (i / W) | 0;
        for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
          const a = x + dx, q = z + dz, n = q * W + a;
          if ((!dx && !dz) || a < 0 || q < 0 || a >= W || q >= Hh || g[n] === 9) continue;
          if (dx && dz && (g[z * W + a] === 9 || g[q * W + x] === 9)) continue;
          const nc = c + (dx && dz ? 14 : 10) * Math.max(1, seaCost[g[n]]);
          if (nc < cost[n]) { cost[n] = nc; prev[n] = i; ring[nc % 64].push(n); }
        }
      }
    }
    let pts = [];
    for (let i = Z; i >= 0; i = prev[i]) pts.push({ x: x0 + (i % W + 0.5) * T, z: z0 + (((i / W) | 0) + 0.5) * T });
    pts.reverse();
    if (pts.length < 2 || prev[Z] < 0) pts = [{ x: from.x, z: from.z }, { x: to.x, z: to.z }];      // (can't happen: both ends touch the open sea)
    pts[0] = { x: from.x, z: from.z }; pts[pts.length - 1] = { x: to.x, z: to.z };
    // pull it straight where the straight line keeps as far from the shore, then round off the corners
    const clear = function (a, b, most) {
      const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z));
      for (let k = 0; k <= n; k++) if (level(a.x + (b.x - a.x) * k / n, a.z + (b.z - a.z) * k / n) > most) return false;
      return true;
    };
    const line = [pts[0]];
    for (let i = 0; i < pts.length - 1;) {
      let j = i + 1, most = Math.max(level(pts[i].x, pts[i].z), level(pts[j].x, pts[j].z));
      for (let k = i + 2; k < pts.length; k++) {
        most = Math.max(most, level(pts[k].x, pts[k].z));
        if (clear(pts[i], pts[k], Math.min(most, level(pts[k].x, pts[k].z) > 2 || level(pts[i].x, pts[i].z) > 2 ? 4 : 2))) j = k; else if (k > j + 30) break;
      }
      const a = pts[i], b = pts[j], n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.z - a.z) / 2));
      for (let k = 1; k <= n; k++) line.push({ x: a.x + (b.x - a.x) * k / n, z: a.z + (b.z - a.z) * k / n });
      i = j;
    }
    for (let pass = 0; pass < 120; pass++) for (let k = 1; k < line.length - 1; k++) {
      const p = line[k], x = (line[k - 1].x + line[k + 1].x) / 2, z = (line[k - 1].z + line[k + 1].z) / 2;
      if (level(x, z) <= Math.max(2, level(p.x, p.z))) { p.x = x; p.z = z; }
    }
    line[0].s = 0;
    for (let k = 1; k < line.length; k++) line[k].s = line[k - 1].s + Math.hypot(line[k].x - line[k - 1].x, line[k].z - line[k - 1].z);
    return line;
  }
  function along(line, s, out) {
    let a = 0, b = line.length - 1;
    while (b - a > 1) { const m = (a + b) >> 1; if (line[m].s <= s) a = m; else b = m; }
    const p = line[a], q = line[b], t = Math.max(0, Math.min(1, (s - p.s) / Math.max(1e-6, q.s - p.s)));
    out.x = p.x + (q.x - p.x) * t; out.z = p.z + (q.z - p.z) * t;
    return out;
  }

  // ---- the trip ----
  const sailUI = document.getElementById('sailUI'), sailText = document.getElementById('sailText'), curtain = document.getElementById('curtain');
  const viewLbl = document.getElementById('sailViewLbl'), fastBtn = document.getElementById('sailFast');
  let sailFirst = false;             // the view picked last time
  try { sailFirst = localStorage.getItem('cozyCove.sailView') === '1'; } catch (e) { /* fine */ }
  // a soft white moment while the world changes over
  function throughMist(fn) {
    if (crossing) return;
    crossing = true;
    curtain.classList.add('on');
    setTimeout(function () {
      try { fn(); } finally { setTimeout(function () { curtain.classList.remove('on'); crossing = false; }, 120); }
    }, 380);
  }
  function horn() { tone(196, 0.7, 'triangle', 0.12); tone(247, 0.7, 'triangle', 0.09); tone(196, 0.9, 'triangle', 0.12, 0.85); tone(247, 0.9, 'triangle', 0.09, 0.85); }
  function setSail() {
    if (!chart || !chart.sel || crossing) return;
    const e = chart.sel;
    horn();
    throughMist(function () {
      if (!entry(e.id)) return;
      closeChart();
      const onFoot = walking;
      if (walking) stopWalk();
      const f = far.get(e.id), u = farCells(f), b = f.berth;
      const line = findWay(berth, { x: f.at.x + b.x, z: f.at.z + b.z });
      sail = { to: e.id, line: line, len: line[line.length - 1].s, s: 0, v: 0, yaw: berth.yaw, lookYaw: 0, pitch: 0, el: 0.36, first: sailFirst, fast: false, foot: onFoot, puffT: 0,
        cam: camNow(), a: airOf(styleN, weather), b: airOf(u ? u.style : 0, u ? u.weather : 0), n1: u ? u.night : 0, w1: u ? u.weather : 0, x: berth.x, z: berth.z, tip: 0 };
      ferry.visible = true;
      wake.visible = true;
      cam.dist = cam.distT = 40 / fitK;
      sailText.textContent = 'SAILING TO ' + e.name;
      ui.classList.add('atsea'); sailUI.hidden = false;
      fastBtn.classList.remove('on');
      showSailView();
      updateSail(0);
    });
  }
  function showSailView() {
    viewLbl.textContent = sail.first ? 'SEE BOAT' : 'ON BOARD';
    rider.visible = !sail.first;
    sail.lookYaw = 0; sail.pitch = 0; sail.el = 0.36;
    setLens(sail.first ? 0.1 : 0.5);
  }
  function flipSailView() {
    if (!sail || crossing) return;
    sail.first = sailFirst = !sail.first;
    try { localStorage.setItem('cozyCove.sailView', sailFirst ? '1' : '0'); } catch (e) { /* fine */ }
    showSailView(); blipSfx();
  }
  function flipFast() { if (sail) { sail.fast = !sail.fast; fastBtn.classList.toggle('on', sail.fast); blipSfx(); } }
  function endSail() {
    const s = sail;
    sail = null;
    seaPtrs.clear(); seaGrip = null; lookKeys = {};
    Object.assign(cam, s.cam);
    rider.visible = wake.visible = false;
    sailUI.hidden = true;
    ui.classList.remove('atsea');
    setLens(1);
    return s;
  }
  function turnBack() {              // home again, to the island the boat came from
    if (!sail || crossing) return;
    softSfx();
    throughMist(function () {
      const s = endSail(), air = airOf(styleN, weather);
      nightK = night;
      setAir(air, air, 0); setWeatherFx(); moorBoat();
      if (s.foot && berth.cell >= 0) tryWalkAt(berth.cell);
    });
  }
  function landHo() {
    horn();
    throughMist(function () {
      const s = endSail();
      if (!entry(s.to)) { moorBoat(); return; }
      openIsland(s.to);
      if (s.foot && berth.cell >= 0) tryWalkAt(berth.cell);
      toast('WELCOME TO ' + islandName() + '!'); pluck(5); pluck(7, 0.1); pluck(9, 0.2);
    });
  }
  let lookKeys = {};
  const _w0 = {}, _w1 = {};
  function updateSail(dt) {
    const s = sail, left = s.len - s.s;
    const want = crossing && s.s > 1 ? Math.min(2, left) : Math.min(s.fast ? 26 : 10, 0.8 + left * 0.7);
    s.v += Math.max(-30 * dt, Math.min((s.fast ? 9 : 4) * dt, want - s.v));
    s.s = Math.min(s.len, s.s + s.v * dt);
    along(s.line, s.s, _w0);
    s.x = _w0.x; s.z = _w0.z;
    along(s.line, Math.max(0, s.s - 1), _w0); along(s.line, Math.min(s.len, s.s + 3.5), _w1);
    let turnBy = left > 1.5 ? Math.atan2(-(_w1.z - _w0.z), _w1.x - _w0.x) - s.yaw : 0;
    turnBy = Math.atan2(Math.sin(turnBy), Math.cos(turnBy));
    const by = turnBy * Math.min(1, dt * (0.6 + s.v * 0.22));
    s.yaw += by;
    s.tip += ((dt ? by / dt : 0) * 0.12 - s.tip) * Math.min(1, dt * 3);        // lean into the turns
    ferry.position.x = s.x; ferry.position.z = s.z;
    ferry.rotation.set(Math.sin(clock * 0.9) * 0.03 + Math.max(-0.12, Math.min(0.12, s.tip)), s.yaw, Math.sin(clock * 1.3) * 0.02 + Math.min(0.05, s.v * 0.004), 'YXZ');
    wake.material.opacity = Math.min(0.45, s.v * 0.04);
    wake.scale.x = 0.5 + Math.min(1.2, s.v * 0.06);
    // look round: drag, the arrow keys or the right stick; let go and it slowly comes back to the front
    let lx = (lookKeys.turnL || lookKeys.left ? 1 : 0) - (lookKeys.turnR || lookKeys.right ? 1 : 0), ly = (lookKeys.up ? 1 : 0) - (lookKeys.down ? 1 : 0);
    if (window.Pad360 && Pad360.connected()) {
      const ax = Pad360.axis(2) || 0, ay = Pad360.axis(3) || 0;
      if (Math.abs(ax) > 0.2) lx -= ax;
      if (Math.abs(ay) > 0.2) ly -= ay;
    }
    if (lx || ly) turnHead(lx * dt * 1.8, ly * dt * 1.2);
    cam.tx = s.x; cam.tz = s.z; cam.yaw = cam.yawT = s.yaw - Math.PI / 2 + s.lookYaw;
    // the sea and sky, day and night and the weather change over on the way
    const k = mix01(s.s / s.len, 0.3, 0.7);
    nightK = night + (s.n1 - night) * k;
    setAir(s.a, s.b, k);
    const wx1 = k > 0.5 ? s.w1 : weather;
    if (wx1 !== wxNow) setWeatherFx(wx1);
    // spray, and puffs from the funnel
    s.puffT -= dt;
    if (dt && s.puffT <= 0) {
      s.puffT = 0.13;
      const c = Math.cos(s.yaw), n = -Math.sin(s.yaw), side = Math.random() < 0.5 ? 0.8 : -0.8;
      if (s.v > 3) spark(s.x + c * 1.4 - n * side, 0.1, s.z + n * 1.4 + c * side, -n * side * 1.2, 0.8 + Math.random() * 0.6, c * side * 1.2, K.white, 0.06 + Math.random() * 0.05, 0.6, 4);
      if (Math.random() < 0.3) spark(s.x - c * 1.5, 1.6, s.z - n * 1.5, (Math.random() - 0.5) * 0.3, 0.9, (Math.random() - 0.5) * 0.3, K.white, 0.1, 1.6, 0, 1.6);
    }
    if (left < 0.06 && !crossing) landHo();
  }
  function turnHead(dx, dy) {
    sail.lookYaw += dx;
    if (sail.first) sail.pitch = Math.max(-0.9, Math.min(0.9, sail.pitch + dy));
    else sail.el = Math.max(0.12, Math.min(1.2, sail.el - dy));
  }
  function placeSailCamera() {
    const s = sail, h = s.yaw + s.lookYaw, fx = Math.cos(h), fz = -Math.sin(h);        // the way you're looking
    const by = ferry.position.y;
    if (s.first) {
      const c = Math.cos(s.yaw), n = -Math.sin(s.yaw), x = s.x - c * 0.35, z = s.z - n * 0.35, y = by + 1.55, cp = Math.cos(s.pitch - 0.04);
      camera.position.set(x, y, z);
      camera.lookAt(x + fx * cp, y + Math.sin(s.pitch - 0.04), z + fz * cp);
      return;
    }
    const d = 11 * (fitK > 1 ? 1.25 : 1), ce = Math.cos(s.el);
    camera.position.set(s.x - fx * ce * d, by + 0.9 + Math.sin(s.el) * d, s.z - fz * ce * d);
    camera.lookAt(s.x + fx * 1.5, by + 1.3, s.z + fz * 1.5);
  }

  // ---- fingers, keys and the controller, on the map and on the boat ----
  const seaPtrs = new Map();
  let seaGrip = null;
  function seaState() {
    const a = Array.from(seaPtrs.values());
    return { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2, d: Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) };
  }
  function seaDown(e) {
    seaPtrs.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, tap: seaPtrs.size === 0 });
    if (seaPtrs.size > 1) seaPtrs.forEach(function (p) { p.tap = false; });
    seaGrip = seaPtrs.size === 2 ? seaState() : null;
  }
  function seaMove(e) {
    const p = seaPtrs.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (Math.hypot(p.x - p.x0, p.y - p.y0) > 10) p.tap = false;
    if (sail) { if (seaPtrs.size === 1) turnHead(dx * 0.006, dy * 0.005); return; }
    if (seaPtrs.size === 1) { if (!p.tap) panBy(dx, dy); return; }
    if (seaPtrs.size !== 2 || !seaGrip) return;
    const g = seaState();
    panBy(g.x - seaGrip.x, g.y - seaGrip.y);
    if (g.d > 10 && seaGrip.d > 10) { zoomBy(seaGrip.d / g.d); cam.dist = cam.distT; }
    seaGrip = g;
  }
  function seaUp(e) {
    const p = seaPtrs.get(e.pointerId);
    seaPtrs.delete(e.pointerId);
    seaGrip = null;
    if (!p || !p.tap || e.type !== 'pointerup') return;
    if (sail) { greet(e.clientX, e.clientY); return; }
    if (!chart) return;
    const r = view.getBoundingClientRect();
    ndc.set((p.x - r.left) / r.width * 2 - 1, -((p.y - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const o = raycaster.ray.origin, d = raycaster.ray.direction;
    if (d.y > -0.01) return;
    const x = o.x - d.x * o.y / d.y, z = o.z - d.z * o.y / d.y;
    const t = chart.tags.find((q) => Math.hypot(q.x - x, q.z - z) < HEX * 0.52);
    if (t) tapIsland(t.e); else chooseIsland(null);
  }
  function seaKey(k) {
    if (chart) {
      if (k === 'escape' || k === 'b') { closeChart(); softSfx(); }
      else if (k === ' ' || k === 'enter') { if (chart.sel) setSail(); }
      else if (k === 'arrowleft' || k === 'a') stepChart(-1, 0);
      else if (k === 'arrowright' || k === 'd') stepChart(1, 0);
      else if (k === 'arrowup' || k === 'w') stepChart(0, -1);
      else if (k === 'arrowdown' || k === 's') stepChart(0, 1);
      else if (k === '=' || k === '+') zoomBy(0.85);
      else if (k === '-') zoomBy(1.18);
      else return false;
      return true;
    }
    if (WALKKEYS[k]) lookKeys[WALKKEYS[k]] = true;
    else if (k === 'v') flipSailView();
    else if (k === ' ') flipFast();
    else if (k === 'escape') turnBack();
    else if (k === 'm') toggleMusic();
    else return false;
    return true;
  }
  function seaPad(P, Bt, dt) {
    if (sail) {
      if (P.pressed(Bt.Y) || P.pressed(Bt.X)) flipSailView();
      if (P.pressed(Bt.A)) flipFast();
      if (P.pressed(Bt.B)) turnBack();
      return;
    }
    const dx = P.dx(), dy = P.dy(), key = dx + ',' + dy;
    if ((dx || dy) && key !== padLast) stepChart(dx, dy);
    padLast = key;
    if (P.pressed(Bt.A) && chart.sel) setSail();
    else if (P.pressed(Bt.B)) { closeChart(); softSfx(); }
    void dt;
  }
  document.getElementById('sailBtn').addEventListener('click', function () { unlockAudio(); openChart(); });
  boardBtn.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
  boardBtn.addEventListener('click', function () { unlockAudio(); openChart(); });
  document.getElementById('chartClose').addEventListener('click', function () { closeChart(); softSfx(); });
  goBtn.addEventListener('click', setSail);
  document.getElementById('sailView').addEventListener('click', flipSailView);
  fastBtn.addEventListener('click', flipFast);
  document.getElementById('sailBack').addEventListener('click', turnBack);

  // ---------- Title ----------
  const titleEl = document.getElementById('title');
  let started = false;
  function start() {
    if (started) return;
    started = true;
    unlockAudio();
    titleEl.classList.add('gone');
    pluck(0); pluck(2, 0.1); pluck(4, 0.2);
  }
  titleEl.addEventListener('pointerdown', function (e) { e.stopPropagation(); if (!e.target.closest('button')) start(); });
  // the title's buttons: keep building this island, make a new one, or pick another
  const tPlay = document.getElementById('tPlay');
  tPlay.addEventListener('click', function () { start(); });
  document.getElementById('tNew').addEventListener('click', function () { start(); newIsland(); });
  document.getElementById('tPick').addEventListener('click', function () { start(); openIslands(); });

  // ---------- Keyboard and controller ----------
  function moveCursor(dx, dy) {
    if (cur < 0) cur = (N / 2) * N + N / 2;
    const q = ((Math.round(cam.yawT / (Math.PI / 2) - 0.01) % 4) + 4) % 4;
    const ux = [0, -1, 0, 1][q], uz = [-1, 0, 1, 0][q];     // "up" on screen, in cells
    const rx = -uz, rz = ux;
    const x = Math.max(0, Math.min(N - 1, cx(cur) + rx * dx - ux * dy));
    const z = Math.max(0, Math.min(N - 1, cz(cur) + rz * dx - uz * dy));
    cur = z * N + x;
    if (stroke && keyStroke) strokeTo(cur);
  }
  let keyStroke = false;
  function keyDownAct(t) { if (cur < 0) cur = (N / 2) * N + N / 2; keyStroke = true; beginStroke(cur, t); }
  function keyUpAct() { if (keyStroke) { keyStroke = false; endStroke(); } }
  function stepTool(d) { setTool(TOOLS[(TOOLS.indexOf(tool) + d + TOOLS.length) % TOOLS.length]); }
  window.addEventListener('keydown', function (e) {
    if (window.MickleMenu && MickleMenu.isOpen()) return;
    const k = e.key.toLowerCase();
    if (islandsOpen() || !photoView.hidden) {
      if (k === 'escape' || k === 'i') { if (islandsOpen()) backOut(); photoView.hidden = true; e.preventDefault(); }
      return;
    }
    if (chart || sail) { if (seaKey(k)) e.preventDefault(); return; }
    if (movie) { if (k === 'n') toggleNight(); else if (k === 'm') toggleMusic(); else if (k === 't') toggleNames(); else stopMovie(); e.preventDefault(); return; }
    if (k === 'i' && started && !walking) { openIslands(); e.preventDefault(); return; }
    if (k === 'v' && started && !walking) { startMovie(); e.preventDefault(); return; }
    if (k === 't' && started && !walking) { toggleNames(); e.preventDefault(); return; }
    if (k === 'b' && started && (!walking || nearBoat())) { openChart(); e.preventDefault(); return; }
    if (walking) {
      const dir = WALKKEYS[k];
      if (dir) walkKeys[dir] = true;
      else if (k === ' ') jump();
      else if (k === 'escape' || k === 'g') stopWalk();
      else if (k === 'q') walkKeys.turnL = true;
      else if (k === 'e') walkKeys.turnR = true;
      else if (k === 'n') toggleNight();
      else if (k === 'm') toggleMusic();
      e.preventDefault();
      return;
    }
    if (walkPick) {
      if (k === ' ' || k === 'enter') tryWalkAt(cur >= 0 ? cur : (N / 2) * N + N / 2);
      else if (k === 'escape' || k === 'g') cancelWalkPick();
      else if (k === 'arrowleft' || k === 'a') moveCursor(-1, 0);
      else if (k === 'arrowright' || k === 'd') moveCursor(1, 0);
      else if (k === 'arrowup' || k === 'w') moveCursor(0, -1);
      else if (k === 'arrowdown' || k === 's') moveCursor(0, 1);
      e.preventDefault();
      return;
    }
    if (k === 'g' && started) { beginWalkPick(); e.preventDefault(); return; }
    if (!started) { if (k === ' ' || k === 'enter') { start(); e.preventDefault(); } return; }
    unlockAudio();
    let used = true;
    if (k === 'arrowleft' || k === 'a') moveCursor(-1, 0);
    else if (k === 'arrowright' || k === 'd') moveCursor(1, 0);
    else if (k === 'arrowup' || k === 'w') moveCursor(0, -1);
    else if (k === 'arrowdown' || k === 's') moveCursor(0, 1);
    else if (k === ' ' || k === 'enter') { if (!e.repeat) keyDownAct(); }
    else if (k === 'x' || k === 'delete' || k === 'backspace') { if (!e.repeat) keyDownAct('dig'); }
    else if (k >= '0' && k <= '9') setTool(TOOLS[(+k + 9) % 10]);
    else if (k === 'tab') stepTool(e.shiftKey ? -1 : 1);
    else if (k === 'q') turn(-1);
    else if (k === 'e') turn(1);
    else if (k === 'c') nextColour();
    else if (k === 'n') toggleNight();
    else if (k === 'm') toggleMusic();
    else if (k === 'z' || k === 'u') undo();
    else if (k === '=' || k === '+') zoomBy(0.85);
    else if (k === '-') zoomBy(1.18);
    else used = false;
    if (used) e.preventDefault();
  });
  window.addEventListener('keyup', function (e) {
    const k = e.key.toLowerCase();
    const dir = WALKKEYS[k];
    if (dir) walkKeys[dir] = lookKeys[dir] = false;
    if (k === 'q') walkKeys.turnL = false;
    if (k === 'e') walkKeys.turnR = false;
    if (k === ' ' || k === 'enter' || k === 'x' || k === 'delete' || k === 'backspace') keyUpAct();
  });
  let padHold = 0, padLast = '';
  function pollPad(dt) {
    if (!window.Pad360) return;
    Pad360.poll();
    if (!Pad360.connected() || (window.MickleMenu && MickleMenu.isOpen())) return;
    if (islandsOpen() || !photoView.hidden) {
      if (Pad360.pressed(Pad360.BTN.B)) { if (islandsOpen()) backOut(); photoView.hidden = true; }
      return;
    }
    const P = Pad360, Bt = Pad360.BTN;
    if (!started) { if (P.pressed(Bt.A) || P.pressed(Bt.START)) start(); return; }
    if (chart || sail) { seaPad(P, Bt, dt); return; }
    if (movie) { if (P.pressed(Bt.A) || P.pressed(Bt.B) || P.pressed(Bt.START) || P.pressed(Bt.BACK)) stopMovie(); return; }
    if (walking) {
      if (P.pressed(Bt.A)) jump();
      if (P.pressed(Bt.B) || P.pressed(Bt.BACK)) stopWalk();
      if (P.pressed(Bt.Y)) toggleNight();
      if (P.pressed(Bt.X) && nearBoat()) openChart();
      return;
    }
    if (P.pressed(Bt.START)) { if (walkPick) cancelWalkPick(); else beginWalkPick(); return; }
    const dx = P.dx(), dy = P.dy(), key = dx + ',' + dy;
    if (dx || dy) {
      if (key !== padLast) { moveCursor(dx, dy); padHold = 0.32; }
      else { padHold -= dt; if (padHold <= 0) { moveCursor(dx, dy); padHold = 0.12; } }
    }
    padLast = key;
    if (walkPick) {
      if (P.pressed(Bt.A)) tryWalkAt(cur >= 0 ? cur : (N / 2) * N + N / 2);
      if (P.pressed(Bt.B)) cancelWalkPick();
      return;
    }
    if (P.pressed(Bt.A)) keyDownAct();
    if (P.pressed(Bt.B)) keyDownAct('dig');
    if (P.released(Bt.A) || P.released(Bt.B)) keyUpAct();
    if (P.pressed(Bt.LB)) stepTool(-1);
    if (P.pressed(Bt.RB)) stepTool(1);
    if (P.pressed(Bt.X)) nextColour();
    if (P.pressed(Bt.Y)) toggleNight();
    if (P.pressed(Bt.BACK)) undo();
    if (P.pressed(Bt.LT)) turn(-1);
    if (P.pressed(Bt.RT)) turn(1);
    const ax = P.axis(2) || 0, ay = P.axis(3) || 0;
    if (Math.abs(ax) > 0.3) { cam.yawT -= ax * dt * 1.8; }
    if (Math.abs(ay) > 0.3) zoomBy(1 + ay * dt * 1.2);
  }

  // ---------- Frame ----------
  // Held upright the stage fills the tall screen (index.html), so the buttons get their own
  // layout ('tall') and the camera widens and steps back to keep the island in view.
  let fitK = 1, walking = false;
  function resize() {
    const r = stage.getBoundingClientRect();
    if (!r.width) return;
    renderer.setSize(view.clientWidth, view.clientHeight, false);
    camera.aspect = view.clientWidth / view.clientHeight;
    const tall = camera.aspect < 1.2;
    camera.fov = sail ? (sail.first ? 60 : 46) + (tall ? 8 : 0) : tall ? 42 : 30;
    fitK = tall ? 1.4 : 1;
    camera.updateProjectionMatrix();
    ui.classList.toggle('tall', tall);
    const em = Math.max(7, tall ? Math.min(r.width / 22, r.height / 40) : Math.min(r.width / 41, r.height / 28));
    ui.style.fontSize = em + 'px';
    // the building tools take 40em: with no room left beside them (tablets), the TURN buttons go above them
    ui.classList.toggle('snug', !tall && r.width / em < 47.5);
  }
  window.addEventListener('resize', resize);
  if (window.ResizeObserver) new ResizeObserver(resize).observe(stage);

  let last = performance.now(), smokeT = 0, cocoaT = 6;
  function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now; clock += dt;
    pollPad(dt);
    tickMusic();

    // camera easing (walking moves the camera itself)
    if (sail) updateSail(dt);
    else if (chart) updateChart();
    else if (walking) updateWalk(dt);
    else if (movie) updateMovie(dt);
    else {
      cam.yaw += (cam.yawT - cam.yaw) * Math.min(1, dt * 9);
      cam.ty += (0.5 - cam.ty) * Math.min(1, dt * 6);
    }
    cam.dist += (cam.distT - cam.dist) * Math.min(1, dt * 9);
    placeCamera();
    followCamera();

    // day / night
    if (nightK !== night && !sail) { nightK += Math.sign(night - nightK) * Math.min(Math.abs(night - nightK), dt * 1.6); applyNight(); }

    // water
    const wp = waterGeo.attributes.position, wox = water.position.x, woz = water.position.z;
    for (let n = 0; n < wp.count; n++) {
      wp.setY(n, Math.sin((wp.getX(n) + wox) * 0.33 + clock * 1.1) * 0.05 + Math.sin((wp.getZ(n) + woz) * 0.27 + clock * 0.8) * 0.05 - 0.02);
    }
    wp.needsUpdate = true;
    waterTex.offset.set(clock * 0.004 + wox / 20, clock * 0.0025 - woz / 20);
    riverTex.offset.set(clock * 0.03, clock * 0.02);
    fallTex.offset.y = -clock * 1.1;            // streaks run down (texture v grows downhill)
    lavaFallTex.offset.y = -clock * 0.3;        // lava pours slowly
    lavaTex.offset.set(clock * 0.006, clock * 0.004);
    shoreU.uTime.value = clock;

    // pops and bounces
    for (let i = 0; i < N * N; i++) {
      const a = anim[i];
      if (a) { a.t += dt; if (a.t >= a.dur) anim[i] = null; poseCell(i); }
      const l = landAnim[i];
      if (l) {
        l.t += dt;
        const e = Math.min(1, l.t / l.dur), u = e - 1;
        visH[i] = l.from + (l.to - l.from) * (1 + 2.7 * u * u * u + 1.7 * u * u);
        if (e >= 1) { visH[i] = l.to; landAnim[i] = null; }
        poseCell(i);
        markTerrain(i);
      }
    }
    rebuildDirty();
    updateShore(dt);
    waveU.uTime.value = clock;

    // holding still on a tower or a mountain keeps it growing, faster and faster
    if (stroke && REPEATS[stroke.op] && stroke.last >= 0 && (strokePointer >= 0 || keyStroke)) {
      stroke.hold = (stroke.hold === undefined ? 0.45 : stroke.hold) - dt;
      if (stroke.hold <= 0) {
        if (opFor(stroke.last, stroke.tool) === stroke.op) doOp(stroke.last, stroke.op);
        stroke.reps = (stroke.reps || 0) + 1;
        stroke.hold = Math.max(stroke.op === 'mount' ? 0.22 : 0.06, 0.3 * Math.pow(0.85, stroke.reps));
      }
    }

    // spray at the foot of every waterfall
    if (fallSpots.size && Math.random() < Math.min(0.9, fallSpots.size * 0.12)) {
      const keys = Array.from(fallSpots.keys()), list = fallSpots.get(keys[Math.floor(Math.random() * keys.length)]);
      const sp = list[Math.floor(Math.random() * list.length)], big = Math.min(1, sp[3] / 3);
      if (sp[4] === 1) spark(sp[0] + (Math.random() - 0.5) * 1.1, sp[1], sp[2] + (Math.random() - 0.5) * 1.1, (Math.random() - 0.5) * 1.2, 1.5 + big * 2.5, (Math.random() - 0.5) * 1.2,
        Math.random() < 0.5 ? K.orange : K.yellow, 0.05 + big * 0.04, 0.6, 6, 1);           // glowing embers
      else if (sp[4] === 2) spark(sp[0] + (Math.random() - 0.5) * 1.4, sp[1], sp[2] + (Math.random() - 0.5) * 1.4, (Math.random() - 0.5) * 0.5, 1.2 + Math.random(), (Math.random() - 0.5) * 0.5,
        K.white, 0.18 + Math.random() * 0.12, 1.4, 0.5, 2.2);                                  // steam
      else spark(sp[0] + (Math.random() - 0.5) * 1.1, sp[1], sp[2] + (Math.random() - 0.5) * 1.1, (Math.random() - 0.5) * 0.8, 1 + big * 2.5, (Math.random() - 0.5) * 0.8,
        K.white, 0.08 + big * 0.08, 0.7, 4, 1.2);
    }

    // after dark, now and then a house says what's going on inside
    cocoaT -= dt;
    if (cocoaT <= 0) {
      cocoaT = 4 + Math.random() * 5;
      if (nightK > 0.6 && homes && bubbles.length < 3 && started) {
        const hs = [];
        for (let i = 0; i < N * N; i++) if (kind[i] === HOUSE) hs.push(i);
        const i = hs[Math.floor(Math.random() * hs.length)];
        say({ x: wx(cx(i)), y: levelY(land[i]) + hgt[i] * FH + RH * 0.4, z: wx(cz(i)) },
          pickLine(['\u2615 HOT COCOA!', 'ZZZ...', '\u266a BEDTIME STORY', 'COZY BLANKETS!', 'SWEET DREAMS!']));
      }
    }

    // chimney smoke
    smokeT -= dt;
    if (smokeT <= 0 && chimneys.size) {
      smokeT = Math.max(0.08, 0.7 / chimneys.size);
      const keys = Array.from(chimneys.keys());
      const c = chimneys.get(keys[Math.floor(Math.random() * keys.length)]);
      spark(c[0], c[1], c[2], 0.25 + Math.random() * 0.2, 0.7, 0.1, K.white, 0.1, 2.2, 0, 1.6);
    }
    updateVillagers(dt);
    updateAnimals(dt);
    updateWeather(dt);
    spinners.forEach(function (i) { if (objs[i] && objs[i].userData.spin) objs[i].userData.spin.rotation.z += dt * 1.1; });
    for (let n = 0; n < gulls.length; n++) {
      const g = gulls[n];
      g.a += g.sp * dt;
      g.m.position.set(cam.tx + Math.cos(g.a) * g.r, g.h + Math.sin(clock * 0.7 + n) * 0.5, cam.tz + Math.sin(g.a) * g.r);
      g.m.rotation.y = -g.a - (g.sp > 0 ? Math.PI / 2 : -Math.PI / 2);
      g.m.scale.y = 0.3 + Math.sin(clock * 7 + n * 2) * 1.1;
    }
    updateParts(dt);
    updateFireworks(dt);
    updateGhost(dt);
    updateMonster(dt);
    const bats = holiday() === 'halloween' && nightK > 0.5;
    if (!gullGeo) gullGeo = gulls[0].m.geometry;
    gulls.forEach(function (g) { g.m.geometry = bats ? batGeo : gullGeo; g.h = bats ? 5 + (g.r % 3) : 9 + (g.r % 3); });

    // boats
    for (let n = 0; n < boats.length; n++) {
      const b = boats[n];
      b.a += b.sp * dt;
      // round the open water between this island's hex and the next ones
      const lane = (a) => b.r * HEX / Math.cos(((a % (Math.PI / 3)) + Math.PI / 2) % (Math.PI / 3) - Math.PI / 6);
      const a1 = b.a + Math.sign(b.sp) * 0.12, r0 = lane(b.a + 100 * Math.PI), r1 = lane(a1 + 100 * Math.PI);
      b.m.position.set(Math.cos(b.a) * r0, -0.06 + Math.sin(clock * 1.3 + n) * 0.05, Math.sin(b.a) * r0);
      b.m.rotation.set(Math.sin(clock * 1.1 + n) * 0.06, -Math.atan2(Math.sin(a1) * r1 - Math.sin(b.a) * r0, Math.cos(a1) * r1 - Math.cos(b.a) * r0), 0);
    }

    updateFar(dt);

    // cursor
    if (cur >= 0 && started && !walking && !chart && !sail) {
      cursorMesh.visible = true;
      const s = 1 + Math.sin(clock * 6) * 0.04;
      cursorMesh.scale.set(s, s, s);
      cursorMesh.position.set(wx(cx(cur)), (kind[cur] === RIVER ? riverTop(cur) : land[cur] ? groundY(cur) : kind[cur] === DOCK ? 0.42 : 0.05) + 0.08, wx(cz(cur)));
      const cop = opFor(cur, tool);
      if (walkPick) cursorMesh.material.color.set(standable(cur) ? 0x8fff8f : land[cur] ? 0xffe08a : 0xff8a8a);
      else cursorMesh.material.color.set(cop === 'none' || cop === 'nodock' || cop === 'noriver' || cop === 'nobeach' ? 0xff8a8a : 0xffffff);
    } else cursorMesh.visible = false;

    // save a moment after the last change
    if (dirty) { dirty = false; saveT = 0.5; }
    if (saveT > 0) { saveT -= dt; if (saveT <= 0) { save(); if (thumbT > 45) captureThumb(); } }
    thumbT += dt;

    renderer.render(scene, camera);
    updateBubbles(dt);
    placeTownLabels();
  }

  // ---------- Go ----------
  readIndex();
  migrateSlots();
  placeHexes();
  if (!curId) { try { curId = localStorage.getItem(CUR_KEY) || ''; } catch (e) { curId = ''; } }
  if (!entry(curId)) curId = islands.length ? islands[0].id : '';
  if (!curId) createIsland();
  else openIsland(curId);
  setTool('house');
  showColour();
  showNight();
  applyNight();
  resize();
  placeCamera();
  requestAnimationFrame(loop);
})();
