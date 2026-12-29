// DreamCanvas: a pretend art studio. Pick a ground (papers, canvas, boards, a brick wall), then paint with
// watercolour, oil, acrylic, spray paint, markers or oil crayons. The paint itself lives in paint.js
// (window.DreamCanvasPaint); this file is the screens and controls. No score -- it's an art toy.
(function () {
  'use strict';
  const P = window.DreamCanvasPaint;
  const stage = document.getElementById('stage');
  const screen = document.getElementById('screen');
  const SAVE_KEY = 'dreamCanvas.save', CUR_KEY = 'dreamCanvas.current', GAL_KEY = 'dreamCanvas.gallery', HANDED = 'dreamCanvas.handed';
  // a drawing sent over from DreamDraw (games/dreamdraw), waiting to be painted
  const INK_KEY = 'dreamCanvas.ink';
  function pendingInk() { const o = load(INK_KEY); return o && o.img ? o : null; }

  function load(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function put(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  const save = load(SAVE_KEY) || {};
  save.tools = save.tools || {}; save.sizes = save.sizes || {}; save.amts = save.amts || {};
  function store() { put(SAVE_KEY, save); }

  // ---------------------------------------------------------------- what's on the shelf
  const MEDIA = [
    { id: 'water', name: 'WATERCOLOR', clear: true, size: 16, amt: 0.55, lo: 'WATERY', hi: 'STRONG',
      tools: [['brush', 'BRUSH'], ['flat', 'BIG FLAT'], ['water', 'CLEAN WATER'], ['sponge', 'SPONGE'], ['salt', 'SALT'], ['washrect', 'WASH']],
      about: 'See-through paint that flows and dries by itself. Paint into wet paint for soft blooms!' },
    { id: 'oil', name: 'OIL', size: 12, amt: 0.6, lo: 'THIN', hi: 'THICK',
      tools: [['round', 'ROUND'], ['flat', 'FLAT'], ['knife', 'KNIFE'], ['fan', 'FAN'], ['blend', 'BLEND'], ['tube', 'SQUEEZE TUBE']],
      about: 'Oil paint stays wet, so colors mix right on the picture. Pile it on thick!' },
    { id: 'acrylic', name: 'ACRYLIC', size: 12, amt: 0.75, lo: 'WATERED', hi: 'THICK',
      tools: [['round', 'ROUND'], ['flat', 'FLAT'], ['knife', 'KNIFE'], ['fan', 'FAN'], ['blend', 'BLEND'], ['tube', 'SQUEEZE TUBE']],
      about: 'Acrylic dries in a few seconds, so you can paint right over it. Water it down to see through.' },
    { id: 'spray', name: 'SPRAY', size: 26, amt: 0.3, lo: 'CLOSE', hi: 'FAR', tools: [],
      about: 'Hold the can far away for a soft mist. Hold it close and still... and it drips!' },
    { id: 'marker', name: 'MARKER', clear: true, size: 7, amt: 0.95, lo: 'DRYING OUT', hi: 'JUICY',
      tools: [['fine', 'FINE'], ['chisel', 'CHISEL'], ['brush', 'BRUSH TIP']],
      about: 'See-through ink. Go over it again to make it darker. Hold still and it soaks in.' },
    { id: 'crayon', name: 'OIL CRAYON', size: 7, amt: 0.6, lo: 'LIGHT', hi: 'PRESS HARD',
      tools: [['crayon', 'CRAYON'], ['smudge', 'SMUDGE']],
      about: 'Waxy crayon. Press hard to fill the bumps. Watercolor slides right off it!' }
  ];
  const MEDIA_BY = {}; MEDIA.forEach((m) => { MEDIA_BY[m.id] = m; });
  const WASHES = [['flat', 'FLAT WASH'], ['graded', 'GRADED'], ['two', 'TWO COLORS'], ['water', 'WET PAPER']];
  const WASH_ABOUT = {
    flat: 'Drag a box: the wash goes on in one even color, top to bottom.',
    graded: 'Drag a box: strong color at the top that fades away to nothing. Great for skies!',
    two: 'Drag a box: your color melts into the last color you used.',
    water: 'Drag a box of clean water, then paint into it for fuzzy wet-in-wet blooms.'
  };

  const TOOL_ABOUT = {
    tube: 'Squeeze the paint straight out of the tube: a big fat rope of paint! Hold still and it keeps coming out.',
    fan: 'A fan brush spreads its hairs out wide. Flick it for grass, fur, leaves and fluffy clouds.',
    knife: 'The knife spreads paint like butter and pushes wet paint around, mixing the colors. Slide PAINT down to THIN for a clean knife that only pushes.'
  };
  const PALETTE = [
    ['LEMON YELLOW', '#f7e23e'], ['GOLDEN YELLOW', '#f5b301'], ['ORANGE', '#f2761d'], ['RED', '#d8261f'], ['CRIMSON', '#a3143c'],
    ['PINK', '#f49ac1'], ['MAGENTA', '#cc2f7f'], ['VIOLET', '#6a3ea1'], ['ULTRAMARINE', '#2b3aa6'], ['SKY BLUE', '#4aa3df'],
    ['TURQUOISE', '#16a39b'], ['EMERALD', '#14894f'], ['LEAF GREEN', '#6fb330'], ['OLIVE', '#6b6b2a'], ['YELLOW OCHRE', '#c99a3c'],
    ['BURNT SIENNA', '#a0522d'], ['BROWN', '#5e3a22'], ['GRAY', '#7d8590'], ['BLACK', '#1b1b1d'], ['WHITE', '#fbfbf6']
  ];
  const WHITE = 19;
  function hexRGB(h) { return [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255]; }
  function rgbHex(c) { return '#' + c.map((v) => ('0' + Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16)).slice(-2)).join(''); }

  const ST = {
    medium: MEDIA_BY[save.medium] ? save.medium : 'water',
    color: typeof save.color === 'number' ? save.color : 8,
    prev: typeof save.prev === 'number' ? save.prev : 9,
    picked: save.picked || '#8a5a36',
    washMode: save.washMode || 'graded',
    eyedrop: false, mixing: false, dish: [], pickedName: 'YOUR COLOR'
  };
  function med() { return MEDIA_BY[ST.medium]; }
  function tool() { const m = med(); const t = save.tools[m.id]; return m.tools.some((x) => x[0] === t) ? t : (m.tools[0] ? m.tools[0][0] : ''); }
  function sizeOf() { const v = save.sizes[ST.medium]; return typeof v === 'number' ? v : med().size; }
  function amtOf() { const v = save.amts[ST.medium]; return typeof v === 'number' ? v : med().amt; }
  function colorHex(idx) { return idx === -1 ? ST.picked : PALETTE[idx][1]; }
  function curRGB() { return hexRGB(colorHex(ST.color)); }

  // ---------------------------------------------------------------- sizing
  function fit() {
    const tall = window.innerHeight > window.innerWidth * 1.05;
    document.documentElement.classList.toggle('tall', tall);
    const r = stage.getBoundingClientRect();
    // the stage fills the window: 1em is a 30th of its short side, capped so the long side still has the 53.3em the layout needs
    stage.style.fontSize = (tall ? Math.min(r.width / 30, r.height / 53.33) : Math.min(r.height / 30, r.width / 53.33)) + 'px';
    sizeArt();
  }
  window.addEventListener('resize', fit);
  if (window.ResizeObserver) new ResizeObserver(fit).observe(stage);

  // ---------------------------------------------------------------- little helpers
  let toastEl = null, toastT = 0;
  function toast(msg, ms) {
    if (!toastEl) { toastEl = document.createElement('div'); toastEl.className = 'toast hide'; stage.appendChild(toastEl); }
    toastEl.textContent = msg; toastEl.classList.remove('hide');
    clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.add('hide'), ms || 3000);
  }
  const told = {};
  function tellOnce(key, msg) { if (told[key]) return; told[key] = 1; toast(msg, 4200); }
  function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

  let actx = null;
  function blip(f, d, type, vol) {
    try {
      if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = type || 'triangle'; o.frequency.value = f;
      g.gain.setValueAtTime(vol || 0.06, actx.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + (d || 0.1));
      o.connect(g); g.connect(actx.destination); o.start(); o.stop(actx.currentTime + (d || 0.1) + 0.02);
    } catch (e) { /* no audio */ }
  }
  const click = () => blip(660, 0.06);

  // icons (drawn in code). c = current colour
  function icon(id, c) {
    switch (id) {
      case 'water': return '<svg viewBox="0 0 40 40"><rect x="4" y="11" width="32" height="20" rx="3" fill="#f4f4f4" stroke="#555" stroke-width="1.4"/>' +
        '<circle cx="11" cy="17" r="3.4" fill="#e23"/><circle cx="20" cy="17" r="3.4" fill="#fc2"/><circle cx="29" cy="17" r="3.4" fill="#27c"/>' +
        '<circle cx="11" cy="25.5" r="3.4" fill="#2a5"/><circle cx="20" cy="25.5" r="3.4" fill="' + c + '"/><circle cx="29" cy="25.5" r="3.4" fill="#843"/></svg>';
      case 'oil': return '<svg viewBox="0 0 40 40"><path d="M9 14h19l5 3v6l-5 3H9z" fill="#ddd" stroke="#555" stroke-width="1.4"/><rect x="11" y="16" width="13" height="8" fill="' + c + '"/>' +
        '<rect x="33" y="17.5" width="4" height="5" fill="#333"/><path d="M9 14v12l-3-1V15z" fill="#bbb" stroke="#555" stroke-width="1.2"/></svg>';
      case 'acrylic': return '<svg viewBox="0 0 40 40"><rect x="10" y="8" width="20" height="6" rx="1.5" fill="#333"/><path d="M11 14h18v17a3 3 0 0 1-3 3H14a3 3 0 0 1-3-3z" fill="#eee" stroke="#555" stroke-width="1.4"/>' +
        '<rect x="12.5" y="20" width="15" height="12.5" rx="1.5" fill="' + c + '"/></svg>';
      case 'spray': return '<svg viewBox="0 0 40 40"><rect x="14" y="13" width="13" height="23" rx="3" fill="' + c + '" stroke="#444" stroke-width="1.4"/><rect x="16" y="8" width="9" height="5" fill="#bbb" stroke="#444" stroke-width="1.2"/>' +
        '<rect x="18" y="5" width="5" height="3" fill="#333"/><circle cx="12" cy="6" r="1" fill="' + c + '"/><circle cx="9" cy="4" r="1.1" fill="' + c + '"/><circle cx="8" cy="8" r=".9" fill="' + c + '"/><circle cx="5" cy="5.5" r=".8" fill="' + c + '"/>' +
        '<rect x="14" y="19" width="13" height="7" fill="rgba(255,255,255,.55)"/></svg>';
      case 'marker': return '<svg viewBox="0 0 40 40"><g transform="rotate(-40 20 20)"><rect x="8" y="16" width="20" height="8" rx="2" fill="#f4f4f4" stroke="#555" stroke-width="1.4"/>' +
        '<rect x="28" y="16" width="5" height="8" fill="' + c + '" stroke="#555" stroke-width="1.2"/><path d="M33 17.5l4 2.5-4 2.5z" fill="' + c + '"/><rect x="8" y="16" width="5" height="8" fill="' + c + '"/></g></svg>';
      case 'crayon': return '<svg viewBox="0 0 40 40"><g transform="rotate(-40 20 20)"><rect x="6" y="16" width="24" height="8" rx="1" fill="' + c + '" stroke="#444" stroke-width="1.2"/>' +
        '<rect x="11" y="16" width="14" height="8" fill="rgba(255,255,255,.6)"/><path d="M30 16l6 4-6 4z" fill="' + c + '" stroke="#444" stroke-width="1.2"/>' +
        '<line x1="13" y1="16" x2="13" y2="24" stroke="#444"/><line x1="23" y1="16" x2="23" y2="24" stroke="#444"/></g></svg>';
    }
    return '';
  }

  // ---------------------------------------------------------------- the painting canvas (made once, kept)
  const art = document.createElement('div'); art.className = 'art';
  // zw is the zoom layer: pinch / wheel zoom scales it inside the frame, so everything on it stays lined up
  const zw = document.createElement('div'); zw.className = 'zw'; art.appendChild(zw);
  const cv = document.createElement('canvas'); zw.appendChild(cv);
  const ring = document.createElement('div'); ring.className = 'ring'; zw.appendChild(ring);
  const rectEl = document.createElement('div'); rectEl.className = 'rect'; zw.appendChild(rectEl);
  const fitBtn = document.createElement('button'); fitBtn.className = 'fitb'; fitBtn.dataset.act = 'fit'; fitBtn.innerHTML = '&#x2922; SEE IT ALL'; art.appendChild(fitBtn);
  fitBtn.addEventListener('click', () => act('fit'));
  P.attach(cv);

  // ---------------------------------------------------------------- zoom (view.x / view.y: top-left of what's showing, as a fraction of the picture)
  const ZMAX = 6;
  const view = { z: 1, x: 0, y: 0 };
  function applyView() {
    const z = view.z, m = 1 - 1 / z;
    view.x = Math.max(0, Math.min(m, view.x)); view.y = Math.max(0, Math.min(m, view.y));
    zw.style.transform = z <= 1.001 ? '' : 'translate(' + (-view.x * z * 100) + '%,' + (-view.y * z * 100) + '%) scale(' + z + ')';
    fitBtn.classList.toggle('on', z > 1.001);
  }
  // zoom to z keeping the spot at (fx, fy) -- fractions of the frame -- under the same place
  function zoomAt(fx, fy, z) {
    z = Math.max(1, Math.min(ZMAX, z));
    const px = view.x + fx / view.z, py = view.y + fy / view.z;
    view.z = z; view.x = px - fx / z; view.y = py - fy / z;
    applyView();
  }
  function resetView() { view.z = 1; view.x = view.y = 0; applyView(); }
  function frameFrac(cx, cy) { const r = art.getBoundingClientRect(); return { x: (cx - r.left) / r.width, y: (cy - r.top) / r.height }; }
  art.addEventListener('wheel', (e) => {
    if (cur.name !== 'studio') return;
    e.preventDefault();
    const f = frameFrac(e.clientX, e.clientY);
    zoomAt(f.x, f.y, view.z * Math.pow(1.0018, -e.deltaY));
  }, { passive: false });

  function sizeArt() {
    const host = art.parentElement; if (!host) return;
    const r = host.getBoundingClientRect();
    let w = r.width, h = w * 2 / 3;
    if (h > r.height) { h = r.height; w = h * 1.5; }
    art.style.width = w + 'px'; art.style.height = h + 'px';
  }

  // ---------------------------------------------------------------- saving
  let saveTimer = 0;
  function autosaveSoon(ms) { clearTimeout(saveTimer); saveTimer = setTimeout(autosave, ms || 2500); }
  // force: the page is being hidden or closed, so save now even mid-stroke or while paint is wet
  function autosave(force) {
    clearTimeout(saveTimer);
    if (!hasPicture) return;
    // saving takes a moment (longer on a tablet), so never do it while a finger is down or paint is still moving
    if (force !== true && (painting || P.washing() || (P.wetness() && cur.name === 'studio'))) { autosaveSoon(1500); return; }
    try {
      const o = P.serialize();
      o.unsaved = !!save.unsaved; o.picId = save.picId || null;
      // no room: keep it without the paint's thickness, or else leave the last copy that fitted
      if (!put(CUR_KEY, o)) { o.imp = ''; if (!put(CUR_KEY, o)) warnFull(); }
    } catch (e) { /* storage full */ }
  }
  let hasPicture = false, warned = false;
  function warnFull() {
    if (warned) return;
    warned = true;
    toast('This tablet is out of room, so this picture may not be here next time. Press SAVE, or throw some old pictures away!', 6000);
  }
  const shelf = MickleKeep.open(GAL_KEY, { picture: (e) => e.img });
  // The painting on the easel keeps its place in MY PICTURES (save.picId), so saving it again updates it.
  // The paint itself goes in too, so it can be painted on later. done(url, before) runs once it's
  // safely there; before is the version it replaced, if that looked different.
  let storing = false;
  function addToGallery(done) {
    if (storing) return;
    storing = true;
    const url = P.snapshotURL('image/jpeg', 0.84, 0.75);
    const entry = { at: Date.now(), g: P.ground().id, img: url, work: P.serialize() };
    if (save.picId) entry.id = save.picId;
    shelf.save(entry).then((r) => {
      storing = false;
      if (!r) { noRoom(url); return; }
      save.picId = r.id; save.unsaved = false; store();
      done(url, r.before && r.before.img !== url ? r.before : null);
    });
  }
  // The tablet itself is full. Nothing is thrown away to make room: that's for the painter to choose.
  function noRoom(url) {
    openSheet('<h2>THIS TABLET IS FULL</h2><img src="' + url + '" alt="">' +
      '<p>This one is not in MY PICTURES yet. Throw some old pictures away there, then save it again.</p>' +
      '<div class="btns"><button class="go nav" data-act="close">OK</button>' +
      '<button class="go gold nav" data-act="todevice-now">' + (IOS ? 'SAVE TO PHOTOS' : 'SAVE TO DEVICE') + '</button></div>');
  }
  // iPhones / iPads: the share sheet puts it in Photos; everything else downloads a PNG
  const IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  function stampName() {
    const d = new Date(), p = (n) => (n < 10 ? '0' : '') + n;
    return 'dreamcanvas-' + d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds()) + '.png';
  }
  function urlToBlob(url) {
    const [head, data] = url.split(','), mime = head.match(/:(.*?);/)[1], bin = atob(data), arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: mime });
  }
  function saveToDevice(url) {
    const name = stampName().replace('.png', url.indexOf('image/jpeg') > 0 ? '.jpg' : '.png');
    const blob = urlToBlob(url);
    let share = false;
    try { share = IOS && !!navigator.canShare && navigator.canShare({ files: [new File([blob], name, { type: blob.type })] }); } catch (e) { share = false; }
    if (share) {
      navigator.share({ files: [new File([blob], name, { type: blob.type })] }).then(() => toast('SAVED!')).catch((err) => { if (!err || err.name !== 'AbortError') download(blob, name); });
      return;
    }
    download(blob, name);
    toast('SAVED AS ' + name.toUpperCase(), 3500);
  }
  function download(blob, name) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  // ---------------------------------------------------------------- screens
  const cur = { name: '' };
  function show(name, html) {
    cur.name = name; lopen = false;
    screen.innerHTML = html;
    closeSheet();
    focusEl = null;
  }

  // the painting left on the easel last time comes back once per visit; resolves when it's there (or there is none)
  let onEasel = null;
  function bringBack() {
    if (!onEasel) onEasel = new Promise((done) => {
      const saved = hasPicture ? null : load(CUR_KEY);
      if (!saved) { done(); return; }
      P.restore(saved, (ok) => { hasPicture = !!ok; save.unsaved = !!saved.unsaved; save.picId = saved.picId || null; done(); });
    });
    return onEasel;
  }

  // --- title
  function goTitle() {
    endPaint();
    const saved = load(CUR_KEY);
    let thumb = '';
    if (hasPicture) thumb = P.snapshotURL('image/jpeg', 0.8, 0.5);
    show('title', '<div class="title-scr">' +
      '<div class="title-art">' + easelSVG() + (thumb ? '<img src="' + thumb + '" alt="">' : '') + '</div>' +
      '<div class="title-col"><div class="logo">DREAM<br>CANVAS</div><div class="tagline">Watercolor, oil, acrylic, spray, markers &amp; crayons</div>' +
      (pendingInk() ? '<button class="go gold nav" data-act="new">PAINT YOUR DRAWING<small>from DreamDraw</small></button>' : '') +
      (hasPicture || saved ? '<button class="go nav" data-act="continue">KEEP PAINTING<small>back to your picture</small></button>' : '') +
      '<button class="go blue nav" data-act="new">NEW PICTURE<small>pick paper, canvas, board or wall</small></button>' +
      '<div class="row2"><button class="go purple nav" data-act="gallery">MY PICTURES</button>' +
      '<button class="go gold nav" data-act="seegallery">GALLERY</button></div>' +
      '<button class="go ghost nav" data-act="lessons">LEARN TO DRAW</button>' +
      '</div></div>');
    if (!hasPicture && saved) {
      // show the saved picture on the easel while it loads
      bringBack().then(() => {
        if (cur.name === 'title') { const im = screen.querySelector('.title-art img') || document.createElement('img'); im.src = P.snapshotURL('image/jpeg', 0.8, 0.5); screen.querySelector('.title-art').appendChild(im); }
      });
    }
    navFirst();
  }
  function easelSVG() {
    return '<svg class="easel" viewBox="0 0 110 110"><g stroke="#3b2414" stroke-width="1.2">' +
      '<path d="M55 4 L22 108 M55 4 L88 108 M55 4 L55 100" stroke="#c08a52" stroke-width="5" stroke-linecap="round"/>' +
      '<rect x="12" y="6.5" width="86" height="58" fill="#fff" rx="1"/>' +
      '<rect x="8" y="64" width="94" height="6" rx="2" fill="#c08a52"/></g>' +
      '<circle cx="20" cy="94" r="7" fill="#e8d1a9"/><circle cx="17" cy="92" r="1.6" fill="#e23"/><circle cx="21" cy="90.5" r="1.6" fill="#27c"/><circle cx="24" cy="94" r="1.6" fill="#fc2"/></svg>';
  }

  // --- choose a ground
  function goPick() {
    endPaint();
    show('pick', '<div class="pick-scr"><div class="pick-head"><h2>' + (pendingInk() ? 'PICK A PAPER FOR YOUR DRAWING' : 'WHAT WILL YOU PAINT ON?') + '</h2><button class="chip nav" data-act="title">BACK</button></div>' +
      '<div class="grounds">' + P.GROUNDS.map((g) => '<button class="gcard nav" data-act="ground" data-id="' + g.id + '"><canvas width="240" height="160"></canvas><b>' +
        esc(g.name) + '</b><span>' + esc(g.sub) + '</span></button>').join('') + '</div></div>');
    const cards = [...screen.querySelectorAll('.gcard')];
    let k = 0;
    // draw the previews one per frame so the screen appears at once
    (function next() {
      if (cur.name !== 'pick' || k >= cards.length) return;
      const c = cards[k]; P.preview(c.dataset.id, c.querySelector('canvas'), 0.75); k++;
      requestAnimationFrame(next);
    })();
    navFirst();
  }
  function startNew(id) {
    P.newPainting(id);
    resetView();
    hasPicture = true; save.unsaved = false; save.picId = null; save.ground = id; store();
    goStudio();
    const ink = pendingInk();
    if (ink) {
      P.inkImage(ink.img, (ok) => {
        try { localStorage.removeItem(INK_KEY); } catch (e) { /* */ }
        if (ok) { save.unsaved = true; P.render(); toast('Your drawing is on the paper. Now paint it!', 3500); autosaveSoon(800); }
      });
    }
    const g = P.ground();
    if (g.id === 'black' && med().clear) tellOnce('black', 'Watercolor and markers are see-through, so they hide on black paper. Try crayon, spray or acrylic!');
    autosaveSoon(500);
  }

  // --- the studio: the picture fills the stage. Colors, paints and brushes live in the LOUPE (the round lens
  // showing your color); tap it and it opens into a big touch-friendly panel, tap the picture and it tucks away.
  let lopen = false;
  function goStudio() {
    show('studio', '<div class="studio">' +
      '<div class="easel"></div>' +
      '<div class="qbar ql">' +
        '<button class="q nav" data-act="undo"><i>↶</i>UNDO</button>' +
        '<button class="q nav" data-act="dry"><i>💨</i>DRY</button>' +
      '</div>' +
      '<button class="q qsave nav" data-act="save"><i>★</i>SAVE</button>' +
      '<button class="loupe nav" data-act="loupe" aria-label="Colors, paints and brushes"><span class="blob"></span><span class="lic"></span><span class="lx">✕</span></button>' +
      '<div class="lcap">PAINTS &middot; COLORS &middot; BRUSHES</div>' +
      '<div class="lpanel panel">' +
        '<div class="pc1">' +
          '<div class="phead"><b>PAINTS</b><button class="chip lclose nav" data-act="loupe">DONE ✕</button></div>' +
          '<div class="pmedia"></div><div class="ptools"></div><div class="about"></div>' +
        '</div>' +
        '<div class="pc2">' +
          '<div class="pal"></div><div class="crow"></div>' +
          '<div class="sls">' +
            '<div class="sl"><div class="row"><span>SMALL</span><b>SIZE <i class="szdot"></i></b><span>BIG</span></div><input type="range" class="nav" data-sl="size" min="1" max="60" step="0.5"></div>' +
            '<div class="sl"><div class="row"><span data-lo></span><b data-mid></b><span data-hi></span></div><input type="range" class="nav" data-sl="amt" min="0" max="1" step="0.01"></div>' +
          '</div>' +
          '<div class="acts">' +
            '<button class="act nav" data-act="tilt"><i>📐</i><span>TILT</span></button>' +
            '<button class="act nav" data-act="eyedrop"><i>💧</i>PICK</button>' +
            '<button class="act nav" data-act="newpic"><i>📄</i>NEW</button>' +
          '</div>' +
        '</div>' +
      '</div></div>');
    screen.querySelector('.easel').appendChild(art);
    wireLoupe(); closeWheel(); applyView();
    renderMedia(); renderTools(); renderSide();
    sizeArt();
    P.render();
    updateActs();
  }
  let wheelEl = null, holdDone = false;
  function wheelColors() {
    const out = (save.recent || []).slice(0, 6);
    [3, 0, 8, 12, 18, WHITE, 9, 2].forEach((i) => { if (out.length < 6 && out.indexOf(PALETTE[i][1]) < 0 && !(med().clear && i === WHITE)) out.push(PALETTE[i][1]); });
    return out;
  }
  function openWheel() {
    closeWheel();
    const l = screen.querySelector('.loupe'), st = screen.querySelector('.studio'); if (!l || !st) return;
    const sr = stage.getBoundingClientRect(), lr = l.getBoundingClientRect(), em = parseFloat(stage.style.fontSize || '12');
    const cx = lr.left + lr.width / 2 - sr.left, cy = lr.top + lr.height / 2 - sr.top;
    const tall = document.documentElement.classList.contains('tall');
    const cols = wheelColors(), R = 8.2 * em;
    // sideways the loupe sits in the bottom-right corner, so the fan opens up and to the left; upright it opens upward
    const a0 = tall ? 195 : 180, a1 = tall ? 345 : 268;
    wheelEl = document.createElement('div'); wheelEl.className = 'wheel';
    // sideways the corner is tight, so two arcs: the newest three close to the thumb, the next three further out
    const two = !tall && cols.length > 3;
    wheelEl.innerHTML = cols.map((h, k) => {
      const ring2 = two && k >= 3, j = ring2 ? k - 3 : k, cnt = two ? (ring2 ? cols.length - 3 : 3) : cols.length;
      const rr = two ? (ring2 ? 10.6 : 6.3) * em : R;
      const an = (a0 + 6 + (a1 - a0 - 12) * (cnt > 1 ? j / (cnt - 1) : 0.5)) * Math.PI / 180;
      return '<button class="wh" data-hex="' + h + '" style="left:' + (cx + Math.cos(an) * rr) + 'px;top:' + (cy + Math.sin(an) * rr) + 'px;background:' + h + ';animation-delay:' + k * 25 + 'ms"></button>';
    }).join('');
    st.appendChild(wheelEl);
    blip(880, 0.06);
  }
  function closeWheel() { if (wheelEl) { wheelEl.remove(); wheelEl = null; } }
  function wireLoupe() {
    const l = screen.querySelector('.loupe'); if (!l) return;
    let timer = 0, held = false, hi = null;
    const light = (b) => { if (hi === b) return; if (hi) hi.classList.remove('hi'); hi = b; if (b) b.classList.add('hi'); };
    l.addEventListener('pointerdown', (e) => {
      if (lopen) return;
      held = false; light(null);
      try { l.setPointerCapture(e.pointerId); } catch (er) { /* fine */ }
      timer = setTimeout(() => { held = true; openWheel(); }, 320);
    });
    l.addEventListener('pointermove', (e) => {
      if (!wheelEl || !held) return;
      const el = document.elementFromPoint(e.clientX, e.clientY);
      light(el && el.classList && el.classList.contains('wh') ? el : null);
    });
    const done = (e) => {
      clearTimeout(timer);
      if (!held) return;
      held = false; holdDone = true; setTimeout(() => { holdDone = false; }, 400);
      // let go on a colour: that's the one. Let go anywhere else: the fan stays open for a tap
      if (hi && e.type === 'pointerup') { pickHex(hi.dataset.hex); light(null); closeWheel(); }
    };
    l.addEventListener('pointerup', done);
    l.addEventListener('pointercancel', done);
  }
  stage.addEventListener('pointerdown', (e) => {
    if (!wheelEl) return;
    const b = e.target.closest && e.target.closest('.wh');
    if (b) { pickHex(b.dataset.hex); }
    if (!e.target.closest || !e.target.closest('.loupe')) { closeWheel(); e.stopPropagation(); }
  }, true);
  function setLoupe(on) {
    const st = screen.querySelector('.studio'); if (!st) return;
    lopen = !!on;
    st.classList.toggle('lopen', lopen);
    if (!lopen && ST.mixing) { ST.mixing = false; ST.dish = []; renderSide(); }
    if (lopen) { renderSzDot(); renderCrow(); if (document.body.classList.contains('navmode')) setFocus(navEls()[0] || null); }
    else if (focusEl && focusEl.closest('.lpanel')) setFocus(document.body.classList.contains('navmode') ? screen.querySelector('.loupe') : null);
  }
  function renderLoupe() {
    const l = screen.querySelector('.loupe'); if (!l) return;
    const c = colorHex(ST.color);
    l.querySelector('.blob').style.background = c;
    l.querySelector('.lic').innerHTML = icon(ST.medium, c);
  }
  function renderMedia() {
    const el = screen.querySelector('.pmedia'); if (!el) return;
    const c = colorHex(ST.color);
    el.innerHTML = MEDIA.map((m) => '<button class="mbtn nav' + (m.id === ST.medium ? ' on' : '') + '" data-act="medium" data-id="' + m.id + '">' + icon(m.id, c) + m.name + '</button>').join('');
    renderLoupe();
  }
  function renderTools() {
    const el = screen.querySelector('.ptools'); if (!el) return;
    const m = med(), t = tool();
    let h = m.tools.map((x) => '<button class="chip nav' + (x[0] === t ? ' on' : '') + '" data-act="tool" data-id="' + x[0] + '">' + x[1] + '</button>').join('');
    if (m.id === 'water' && t === 'washrect') {
      h += '<span class="sep"></span>' + WASHES.map((x) => '<button class="chip nav' + (x[0] === ST.washMode ? ' on' : '') + '" data-act="washmode" data-id="' + x[0] + '">' + x[1] + '</button>').join('');
    }
    if (!m.tools.length) h = '<span class="lbl">SPRAY CAN &mdash; SIZE MAKES THE SPRAY WIDER</span>';
    el.innerHTML = h;
    const ab = screen.querySelector('.about');
    if (ab) ab.textContent = (m.id === 'water' && t === 'washrect') ? WASH_ABOUT[ST.washMode] : TOOL_ABOUT[t] && !m.clear ? TOOL_ABOUT[t] : m.about;
  }
  // upright has no room for the about line in the panel, so it pops up as a toast instead
  function sayAbout() { if (document.documentElement.classList.contains('tall')) { const ab = screen.querySelector('.about'); if (ab) toast(ab.textContent, 3200); } }
  function renderSide() {
    const pal = screen.querySelector('.pal'); if (!pal) return;
    const clear = med().clear;
    pal.innerHTML = PALETTE.map((p, i) => '<button class="sw nav' + (i === ST.color ? ' on' : '') + (clear && i === WHITE ? ' off' : '') +
      '" data-act="color" data-i="' + i + '" style="background:' + p[1] + '" aria-label="' + p[0] + '"></button>').join('');
    pal.classList.toggle('mixing', !!ST.mixing);
    renderCrow();
    const m = med();
    const sz = screen.querySelector('[data-sl="size"]'), am = screen.querySelector('[data-sl="amt"]');
    sz.value = sizeOf(); am.value = amtOf();
    screen.querySelector('[data-lo]').textContent = m.lo;
    screen.querySelector('[data-hi]').textContent = m.hi;
    screen.querySelector('[data-mid]').textContent = m.id === 'spray' ? 'DISTANCE' : m.id === 'marker' ? 'INK' : m.id === 'crayon' ? 'PRESS' : 'PAINT';
    renderLoupe(); renderSzDot();
  }
  // the row under the colours: your last colours + MIX, or (mixing) the dish, what it makes, USE IT / DONE
  function renderCrow() {
    const el = screen.querySelector('.crow'); if (!el) return;
    if (ST.mixing) {
      const n = ST.dish.reduce((a, d) => a + d.n, 0);
      let grad = '#f1e2cc', res = '';
      if (n) {
        let acc = 0;
        grad = 'conic-gradient(' + ST.dish.map((d) => { const a0 = acc / n * 360; acc += d.n; return d.hex + ' ' + a0 + 'deg ' + (acc / n * 360) + 'deg'; }).join(',') + ')';
        res = mixHex();
      }
      el.innerHTML = '<span class="dish" style="background:' + grad + '"></span><span class="eq">=</span>' +
        '<span class="res"' + (res ? ' style="background:' + res + '"' : '') + '>' + (res ? '' : '?') + '</span>' +
        '<span class="drops">' + (n ? n + (n === 1 ? ' DROP' : ' DROPS') : 'TAP COLORS') + '</span>' +
        '<button class="chip gold nav" data-act="usemix"' + (n ? '' : ' disabled') + '>USE IT</button>' +
        '<button class="chip nav" data-act="mix">DONE</button>';
      return;
    }
    const rec = (save.recent || []).slice(0, 6);
    el.innerHTML = '<span class="clbl">' + (rec.length ? 'LAST<br>USED' : 'YOUR<br>COLORS') + '</span>' +
      rec.map((h) => '<button class="sw mini nav' + (h === colorHex(ST.color) ? ' on' : '') + '" data-act="hex" data-hex="' + h + '" style="background:' + h + '"></button>').join('') +
      '<button class="chip mixb nav" data-act="mix"><span class="mixi"></span>MIX</button>';
  }
  function mixHex() { return rgbHex(P.mix(ST.dish.map((d) => [hexRGB(d.hex), d.n]))); }
  function pushRecent(h) {
    const r = (save.recent || []).filter((x) => x !== h); r.unshift(h);
    save.recent = r.slice(0, 6); store();
    if (lopen) renderCrow();
  }
  // choose a colour by its hex: a palette colour if it is one, otherwise a "picked" one (mixed / picked off the picture)
  function pickHex(h, name) {
    const i = PALETTE.findIndex((p) => p[1] === h);
    if (i >= 0) { act('color', { dataset: { i } }); return; }
    if (ST.color !== -1) ST.prev = ST.color;
    ST.color = -1; ST.picked = h; ST.pickedName = name || 'YOUR COLOR';
    save.color = -1; save.picked = h; ST.eyedrop = false; store();
    blip(720, 0.07); renderSide(); renderMedia(); renderTools(); updateActs();
  }
  function addDrop(h) {
    const n = ST.dish.reduce((a, d) => a + d.n, 0);
    if (n >= 12) { toast('The dish is full! USE IT or start again.', 1800); return; }
    const d = ST.dish.find((x) => x.hex === h);
    if (d) d.n++; else ST.dish.push({ hex: h, n: 1 });
    blip(380 + n * 40, 0.08, 'sine', 0.07);
    renderCrow();
  }
  // the dot by SIZE is the brush drawn at the size it paints on the picture (the picture may be hidden under the panel)
  function renderSzDot() {
    const d = screen.querySelector('.szdot'); if (!d) return;
    const px = ringSize() * 2 * (cv.getBoundingClientRect().width || 600) / P.PW;
    const max = parseFloat(stage.style.fontSize || '12') * 3.2;
    d.style.width = d.style.height = Math.max(3, Math.min(max, px)) + 'px';
    d.style.background = colorHex(ST.color);
  }
  function updateActs() {
    if (cur.name !== 'studio') return;
    const u = screen.querySelector('[data-act="undo"]'); if (u) u.classList.toggle('dim', !P.canUndo());
    const d = screen.querySelector('[data-act="dry"]'); if (d) d.classList.toggle('glow', !!P.wetness());
    const t = screen.querySelector('[data-act="tilt"]');
    if (t) { t.classList.toggle('on', P.tilt()); t.querySelector('span').textContent = P.tilt() ? 'TILTED' : 'TILT'; }
    const e = screen.querySelector('[data-act="eyedrop"]'); if (e) e.classList.toggle('on', ST.eyedrop);
  }

  // --- gallery
  function goGallery() {
    endPaint();
    show('gallery', '<div class="pick-scr"><div class="pick-head"><h2>MY PICTURES</h2><button class="chip nav" data-act="title">BACK</button></div>' +
      '<div class="empty">Opening...</div></div>');
    navFirst();
    const wait = screen.querySelector('.empty');
    shelf.list().then((g) => {
      if (!wait.isConnected) return;
      if (!g.length) { wait.innerHTML = 'No pictures yet.<br>Paint something and press SAVE!'; return; }
      wait.outerHTML = '<div class="gal">' + g.map((x) => '<button class="nav" data-act="view" data-id="' + esc(x.id) + '"><img src="' + x.thumb + '" alt="" loading="lazy" decoding="async"></button>').join('') + '</div>';
      MickleKeep.select({ gal: screen.querySelector('.gal'), item: 'button', idOf: (el) => el.dataset.id, head: screen.querySelector('.pick-head'), host: screen.querySelector('.pick-scr'),
        chip: 'chip nav', ask: askDelete, remove: shelf.remove, done: () => { if (cur.name === 'gallery') goGallery(); } });
      navFirst();
    });
  }
  function askDelete(title, text, keep, gone, yes) {
    openSheet('<h2>' + title + '</h2><p>' + text + '</p><div class="btns"><button class="go nav" data-act="close">' + keep + '</button><button class="go red nav" data-k="yes">' + gone + '</button></div>');
    sheet.querySelector('[data-k]').addEventListener('click', () => { closeSheet(); yes(); });
  }
  let viewing = null;    // the picture from MY PICTURES that's open, with its id
  function viewPic(id) {
    shelf.get(id).then((x) => {
      if (!x || cur.name !== 'gallery' || sheet) return;
      viewing = { id, x };
      openSheet('<img src="' + x.img + '" alt=""><div class="btns">' +
        (x.work ? '<button class="go nav" data-act="painton">KEEP PAINTING</button>' : '') +
        '<button class="go gold nav" data-act="todevice">' + (IOS ? 'SAVE TO PHOTOS' : 'SAVE TO DEVICE') + '</button>' +
        '<button class="go red nav" data-act="delpic">THROW AWAY</button>' +
        '<button class="go ghost nav" data-act="close">BACK</button></div>');
    });
  }

  // --- sheets
  let sheet = null;
  function openSheet(inner) {
    closeSheet();
    sheet = document.createElement('div'); sheet.className = 'sheet';
    sheet.innerHTML = '<div class="panel">' + inner + '</div>';
    stage.appendChild(sheet);
    navFirst();
  }
  function closeSheet() { if (sheet) { sheet.remove(); sheet = null; } }

  let drying = false, replaced = null;    // replaced: the version the last SAVE wrote over
  function doSave() {
    if (drying) return;
    drying = true;
    endPaint();
    P.dryAll();
    // let the dryer finish the watercolour before taking the picture
    setTimeout(() => {
      drying = false;
      addToGallery((url, before) => {
        autosave();
        replaced = before;
        if (cur.name !== 'studio') return;
        openSheet('<h2>' + (before ? 'YOUR PICTURE IS UPDATED!' : 'SAVED TO MY PICTURES!') + '</h2><img src="' + url + '" alt="">' +
          '<div class="btns"><button class="go nav" data-act="close">KEEP PAINTING</button>' +
          (before ? '<button class="go purple nav" data-act="keepold">KEEP THE OLD ONE TOO</button>' : '') +
          '<button class="go gold nav" data-act="todevice-now">' + (IOS ? 'SAVE TO PHOTOS' : 'SAVE TO DEVICE') + '</button>' +
          '<button class="go blue nav" data-act="seegallery">SEE GALLERY</button></div>');
        blip(880, 0.12); setTimeout(() => blip(1320, 0.16), 110);
      });
    }, 900);
    toast('Drying...', 900);
  }
  // Something else is going on the easel: offer to keep what's there first, then go on.
  let onward = null;
  function clearEasel(next) {
    onward = next;
    if (!hasPicture || !save.unsaved) { next(); return; }
    openSheet('<h2>KEEP WHAT\'S ON THE EASEL?</h2><p>It has changes that are not in MY PICTURES yet.</p><div class="btns">' +
      '<button class="go nav" data-act="keepnew">YES, KEEP IT</button><button class="go red nav" data-act="tossnew">NO THANKS</button>' +
      '<button class="go ghost nav" data-act="close">CANCEL</button></div>');
  }
  function askNew() { clearEasel(goPick); }
  // a saved picture goes back on the easel
  function paintOn(v) {
    if (v.id === save.picId && hasPicture) { goStudio(); return; }
    clearEasel(() => {
      P.restore(v.x.work, (ok) => {
        hasPicture = !!ok; save.picId = v.id; save.unsaved = false; store();
        resetView(); goStudio(); autosaveSoon(500);
      });
    });
  }

  // Any picture can be painted on: ?picture=<address> opens this page with it (?picture=handed: the Gallery left it in sessionStorage), and the page that holds this one
  // can send { mc: 'picture', url } while it's open. Only pictures from this same site. A copy goes on the easel
  // as a new painting; the picture itself is never changed, and what was on the easel is offered a place first.
  function takePicture(url) {
    if (url === 'handed') {
      url = '';
      try { url = sessionStorage.getItem(HANDED) || ''; sessionStorage.removeItem(HANDED); } catch (e) { /* no storage */ }
      if (!/^data:image\//.test(url)) { toast('That picture won\'t open.', 3500); return; }
      layPicture(url);
      return;
    }
    try { url = new URL(url, location.href); } catch (e) { return; }
    if (url.origin === location.origin) layPicture(url.href);
  }
  function layPicture(src) {
    const im = new Image();
    im.onerror = () => toast('That picture won\'t open.', 3500);
    im.onload = () => bringBack().then(() => {
      endPaint();
      clearEasel(() => {
        P.newPainting('hot');
        P.layImage(im);
        resetView();
        // it's still safe where it came from, so there's nothing to keep until it's painted on
        hasPicture = true; save.unsaved = false; save.picId = null; store();
        goStudio();
        toast('This is a copy, so paint all over it!', 3500);
        autosaveSoon(500);
      });
    });
    im.src = src;
  }
  window.addEventListener('message', (e) => {
    if (e.source === window.parent && e.origin === location.origin && e.data && e.data.mc === 'picture') takePicture(String(e.data.url));
  });

  // ---------------------------------------------------------------- clicks
  screen.addEventListener('click', onClick);
  stage.addEventListener('click', (e) => { if (sheet && sheet.contains(e.target)) onClick(e); });
  function onClick(e) {
    const b = e.target.closest('[data-act]'); if (!b) return;
    act(b.dataset.act, b);
  }
  function act(a, b) {
    switch (a) {
      case 'continue':
        click();
        if (hasPicture) { goStudio(); return; }
        bringBack().then(() => { if (hasPicture) goStudio(); });
        return;
      case 'new': click(); askNew(); return;
      case 'gallery': click(); goGallery(); return;
      case 'seegallery': click(); closeSheet(); MickleGallery.open(); return;
      case 'lessons': click(); autosave(true); location.replace('../dreamdraw/index.html'); return;
      case 'title': click(); goTitle(); return;
      case 'ground': blip(520, 0.1); setTimeout(() => blip(780, 0.12), 80); startNew(b.dataset.id); return;
      case 'medium':
        click(); ST.medium = b.dataset.id; save.medium = ST.medium; ST.eyedrop = false;
        if (med().clear && ST.color === WHITE) { ST.color = ST.prev !== WHITE ? ST.prev : 8; }
        if (P.ground().id === 'black' && med().clear) tellOnce('black-' + ST.medium, 'This one is see-through, so it hides on black paper!');
        store(); renderMedia(); renderTools(); renderSide(); updateActs(); sayAbout(); return;
      case 'tool': click(); save.tools[ST.medium] = b.dataset.id; ST.eyedrop = false; store(); renderTools(); updateActs(); if (b.dataset.id === 'washrect') sayAbout(); return;
      case 'washmode': click(); ST.washMode = b.dataset.id; save.washMode = ST.washMode; store(); renderTools(); sayAbout(); return;
      case 'color': {
        const i = +b.dataset.i;
        if (med().clear && i === WHITE) { toast('There\'s no white in ' + (ST.medium === 'water' ? 'watercolor' : 'markers') + ' -- the paper is your white! Leave gaps.'); return; }
        if (ST.mixing) { addDrop(PALETTE[i][1]); return; }
        blip(500 + i * 25, 0.06);
        if (i !== ST.color) { ST.prev = ST.color; ST.color = i; }
        save.color = ST.color; save.prev = ST.prev; ST.eyedrop = false; store();
        renderSide(); renderMedia(); renderTools(); updateActs(); return;
      }
      case 'fit': click(); resetView(); return;
      case 'hex': if (ST.mixing) addDrop(b.dataset.hex); else pickHex(b.dataset.hex); return;
      case 'mix':
        click(); ST.mixing = !ST.mixing; ST.dish = [];
        if (ST.mixing) toast('Tap colors to drop them in the dish. Tap one twice for more of it!', 3000);
        renderSide(); return;
      case 'usemix': if (!ST.dish.length) return; { const h = mixHex(); ST.mixing = false; ST.dish = []; pickHex(h, 'MIXED COLOR'); pushRecent(h); toast('Your own color!', 1400); } return;
      case 'undo': if (P.undo()) { blip(330, 0.08); save.unsaved = true; autosaveSoon(); } updateActs(); return;
      case 'dry': blip(200, 0.4, 'sawtooth', 0.025); P.dryAll(); toast('Whoosh! Everything is dry.', 1800); autosaveSoon(2000); return;
      case 'tilt': click(); P.setTilt(!P.tilt()); toast(P.tilt() ? 'Easel tilted: wet watercolor runs down the page.' : 'Easel flat: the paint stays put.', 2600); updateActs(); return;
      case 'loupe':
        if (holdDone) { holdDone = false; return; }
        if (wheelEl) { closeWheel(); return; }
        blip(lopen ? 520 : 780, 0.07); setLoupe(!lopen);
        if (lopen) tellOnce('hold', 'Tip: press and HOLD the loupe to grab your last colors fast!');
        return;
      case 'eyedrop': click(); ST.eyedrop = !ST.eyedrop; if (ST.eyedrop) { setLoupe(false); toast('Tap the picture to pick up a color from it.', 2600); } updateActs(); return;
      case 'newpic': click(); askNew(); return;
      case 'save': click(); doSave(); return;
      case 'close': click(); closeSheet(); return;
      case 'keepnew': closeSheet(); addToGallery(() => onward()); return;
      case 'tossnew': closeSheet(); onward(); return;
      case 'keepold': {
        const old = replaced; replaced = null; if (!old) return;
        click();
        shelf.saveOld(old).then((r) => {
          b.remove();
          toast(r ? 'Both are in MY PICTURES!' : 'This tablet is full, so the old one could not be kept.', 3000);
        });
        return;
      }
      case 'painton': click(); closeSheet(); if (viewing) paintOn(viewing); return;
      case 'view': click(); viewPic(b.dataset.id); return;
      case 'todevice': if (viewing) saveToDevice(viewing.x.img); return;
      case 'todevice-now': saveToDevice(P.snapshotURL('image/png')); return;
      case 'delpic': closeSheet(); if (viewing) shelf.remove(viewing.id).then(() => { if (cur.name === 'gallery') goGallery(); }); return;
    }
  }
  screen.addEventListener('input', (e) => {
    const s = e.target.dataset && e.target.dataset.sl; if (!s) return;
    if (s === 'size') save.sizes[ST.medium] = +e.target.value; else save.amts[ST.medium] = +e.target.value;
    store();
    renderSzDot();
  });

  // ---------------------------------------------------------------- painting with pointer
  let painting = null;      // { id, wash: {x0,y0,x1,y1} }
  function toArt(e) {
    const r = cv.getBoundingClientRect();
    return { x: (e.clientX - r.left) * P.PW / r.width, y: (e.clientY - r.top) * P.PH / r.height };
  }
  function strokeOpts() {
    const m = med();
    let size = sizeOf();
    return { medium: m.id, tool: tool(), rgb: curRGB(), size: size, amount: amtOf() };
  }
  function pressOf(e) { return e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.6; }
  // Touch: one finger paints, two fingers pinch to zoom and slide around, a quick two-finger tap is UNDO.
  // A finger's stroke waits a moment (pend) in case a second finger is on its way, then replays what it missed.
  const touches = new Map();
  let gest = null, pend = null;
  cv.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    e.preventDefault();
    try { cv.setPointerCapture(e.pointerId); } catch (er) { /* fine */ }
    if (lopen) { setLoupe(false); return; }
    if (e.pointerType === 'touch') {
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (gest) return;
      if (touches.size === 2) { startGesture(); return; }
      if (touches.size > 2) return;
    }
    if (painting) return;
    const p = toArt(e);
    if (ST.eyedrop) {
      const c = P.pick(p.x, p.y); ST.picked = rgbHex(c); ST.pickedName = 'PICKED COLOR'; save.picked = ST.picked;
      if (ST.color !== -1) ST.prev = ST.color;
      ST.color = -1; ST.eyedrop = false; save.color = -1; store();
      pushRecent(ST.picked);
      blip(990, 0.08); renderSide(); renderMedia(); renderTools(); updateActs();
      toast('Picked up that color!', 1500);
      return;
    }
    if (e.pointerType === 'touch') {
      pend = { id: e.pointerId, pts: [[p, pressOf(e)]], cx: e.clientX, cy: e.clientY, timer: setTimeout(flushPend, 90) };
      return;
    }
    beginPaint(e.pointerId, p, pressOf(e));
  });
  function flushPend() {
    if (!pend) return;
    const q = pend; pend = null; clearTimeout(q.timer);
    ringPos = null; moveRing(q.pts[0][0]);
    beginPaint(q.id, q.pts[0][0], q.pts[0][1]);
    for (let k = 1; k < q.pts.length; k++) movePaint(q.pts[k][0], q.pts[k][1]);
  }
  function startGesture() {
    if (pend) { clearTimeout(pend.timer); pend = null; }
    else if (painting && painting.id !== 'pad') {
      // a second finger came down just after the first: that wasn't a stroke, take it back
      if (performance.now() - painting.t < 450) {
        const w = painting.wash; painting = null; sprayHiss(false);
        if (w) rectEl.classList.remove('on'); else { P.end(); P.undo(); }
        updateActs();
      } else endPaint();
    }
    const [a, b] = [...touches.values()];
    gest = { ids: [...touches.keys()], d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, c0: frameFrac((a.x + b.x) / 2, (a.y + b.y) / 2),
      z0: view.z, vx: view.x, vy: view.y, t: performance.now(), moved: false, ending: false };
  }
  function moveGesture() {
    if (gest.ending) return;
    const [a, b] = gest.ids.map((id) => touches.get(id));
    if (!a || !b) return;
    const d = Math.hypot(a.x - b.x, a.y - b.y), c = frameFrac((a.x + b.x) / 2, (a.y + b.y) / 2);
    const z = Math.max(1, Math.min(ZMAX, gest.z0 * d / gest.d0));
    if (Math.abs(d - gest.d0) > 14 || Math.hypot(c.x - gest.c0.x, c.y - gest.c0.y) > 0.03) gest.moved = true;
    const px = gest.vx + gest.c0.x / gest.z0, py = gest.vy + gest.c0.y / gest.z0;
    view.z = z; view.x = px - c.x / z; view.y = py - c.y / z;
    applyView();
  }
  cv.addEventListener('pointermove', (e) => {
    if (touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (gest) { moveGesture(); return; }
    const p = toArt(e);
    if (e.pointerType === 'mouse' || (painting && painting.id === e.pointerId)) moveRing(p);
    const list = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
    if (pend && pend.id === e.pointerId) {
      if (list && list.length > 1) list.forEach((ev) => pend.pts.push([toArt(ev), pressOf(ev)])); else pend.pts.push([p, pressOf(e)]);
      if (Math.hypot(e.clientX - pend.cx, e.clientY - pend.cy) > 14) flushPend();
      return;
    }
    if (!painting || painting.id !== e.pointerId) return;
    if (list && list.length > 1) list.forEach((ev) => movePaint(toArt(ev), pressOf(ev))); else movePaint(p, pressOf(e));
  });
  const up = (e) => {
    touches.delete(e.pointerId);
    if (gest) {
      if (!gest.ending && gest.ids.indexOf(e.pointerId) >= 0) {
        gest.ending = true;
        if (!gest.moved && performance.now() - gest.t < 380 && e.type === 'pointerup') { act('undo'); toast('Two-finger tap: UNDO', 1200); }
      }
      if (!touches.size) gest = null;
      return;
    }
    if (pend && pend.id === e.pointerId) { if (e.type === 'pointercancel') { clearTimeout(pend.timer); pend = null; return; } flushPend(); }
    if (painting && painting.id === e.pointerId) endPaint();
    if (e.pointerType !== 'mouse') { ring.classList.remove('on'); ringPos = null; }
  };
  cv.addEventListener('pointerup', up);
  cv.addEventListener('pointercancel', up);
  cv.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') ring.classList.remove('on'); });

  function beginPaint(id, p, pr) {
    ensureAudio();
    if (ST.medium === 'water' && tool() === 'washrect') {
      painting = { id, t: performance.now(), wash: { x0: p.x, y0: p.y, x1: p.x, y1: p.y } };
      pushRecent(colorHex(ST.color));
      drawRect();
      return;
    }
    painting = { id, t: performance.now() };
    pushRecent(colorHex(ST.color));
    P.begin(p.x, p.y, pr, strokeOpts());
    save.unsaved = true;
    if (ST.medium === 'water' && !told.resist && P._S.top.some((v) => v === 3)) {
      tellOnce('resist', 'Wax resist! The watercolor slides off your crayon.');
    }
    if (ST.medium === 'spray') sprayHiss(true);
  }
  function movePaint(p, pr) {
    if (!painting) return;
    if (painting.wash) { painting.wash.x1 = p.x; painting.wash.y1 = p.y; drawRect(); return; }
    P.move(p.x, p.y, pr);
  }
  function endPaint() {
    if (!painting) return;
    const w = painting.wash;
    painting = null;
    if (w) {
      rectEl.classList.remove('on');
      if (Math.abs(w.x1 - w.x0) > 12 && Math.abs(w.y1 - w.y0) > 12) {
        const second = hexRGB(colorHex(ST.prev === ST.color ? 9 : ST.prev));
        P.washRect(w.x0, w.y0, w.x1, w.y1, ST.washMode, curRGB(), second, amtOf());
        save.unsaved = true;
        blip(300, 0.5, 'sine', 0.03);
      } else toast('Drag a box across the picture to lay a wash.', 2200);
    } else P.end();
    sprayHiss(false);
    updateActs();
    autosaveSoon();
  }
  function drawRect() {
    const w = painting.wash, sx = 100 / P.PW, sy = 100 / P.PH;
    rectEl.style.left = Math.min(w.x0, w.x1) * sx + '%'; rectEl.style.top = Math.min(w.y0, w.y1) * sy + '%';
    rectEl.style.width = Math.abs(w.x1 - w.x0) * sx + '%'; rectEl.style.height = Math.abs(w.y1 - w.y0) * sy + '%';
    rectEl.classList.add('on');
  }
  // ---- the brush cursor: an outline of what the tool will actually paint, at its real size, turned the way you're
  // moving (flat brushes, the knife and the fan lie across the stroke). x = the way you're going, y = across.
  // span = half the width across, for the SIZE dot.
  function cursorShape() {
    const m = ST.medium, t = tool(), s = sizeOf(), a = amtOf(), c = colorHex(ST.color);
    const fill = (o) => ' fill="' + c + '" fill-opacity="' + o + '"';
    const circ = (r, extra) => '<circle r="' + r + '"' + (extra || '') + '/>';
    if (m === 'water') {
      if (t === 'flat') { const w = 1.5 * s, h = 0.42 * s + 1.2; return { E: Math.hypot(w, h), span: w, rot: true, svg: '<rect x="' + (-h) + '" y="' + (-w) + '" width="' + 2 * h + '" height="' + 2 * w + '" rx="' + h * 0.6 + '"' + fill(0.25) + '/>' }; }
      if (t === 'water') return { E: s, span: s, svg: circ(s, ' fill="#9bd4ff" fill-opacity=".18" stroke-dasharray="3 3"') };
      if (t === 'sponge') return { E: s, span: s, svg: circ(s, ' fill="none" stroke-dasharray="1 3"') + circ(s * 0.55, ' fill="none" stroke-dasharray="1 3"') };
      if (t === 'salt') { let d = ''; for (let k = 0; k < 7; k++) { const an = k * 2.4, r = s * Math.sqrt((k + 0.5) / 7); d += circ(Math.max(1, s * 0.07), ' cx="' + Math.cos(an) * r + '" cy="' + Math.sin(an) * r + '" fill="#fff"'); } return { E: s, span: s, svg: d }; }
      return { E: s, span: s, svg: circ(s, fill(0.22)) };
    }
    if (m === 'oil' || m === 'acrylic') {
      if (t === 'flat') { const w = s * 1.13, h = s * 0.3; return { E: Math.hypot(w, h), span: w, rot: true, svg: '<rect x="' + (-h) + '" y="' + (-w) + '" width="' + 2 * h + '" height="' + 2 * w + '" rx="' + h * 0.4 + '"' + fill(0.3) + '/>' }; }
      if (t === 'knife') {
        // the blade lays a slab as wide as it is long; the handle (behind) paints nothing
        const L = s * 1.1, W = Math.max(1.5, s * 0.22), H = L + s * 0.6;
        // a clean knife (PAINT slider at the bottom) shows an empty blade
        return { E: H, span: L, rot: true, svg: '<path d="M' + (-W) + ' ' + (-L) + ' L' + W + ' ' + (-L) + ' L' + W + ' ' + (L - W) + ' Q' + W + ' ' + L + ' 0 ' + L + ' Q' + (-W) + ' ' + L + ' ' + (-W) + ' ' + (L - W) + ' Z"' + (a < 0.06 ? ' fill="#cfd6e0" fill-opacity=".35"' : fill(0.35)) + '/>' +
          '<path d="M0 ' + (-L) + ' L0 ' + (-H) + '" stroke-width="3"/>' };
      }
      if (t === 'fan') {
        let d = '', tines = '';
        for (let k = 0; k <= 16; k++) { const ox = -1.4 + k * 2.8 / 16; d += (k ? ' L' : 'M') + (-0.32 * ox * ox * s) + ' ' + ox * s; }
        for (let k = 0; k < 7; k++) { const ox = -1.3 + k * 2.6 / 6, x = -0.32 * ox * ox * s; tines += ' M' + x + ' ' + ox * s + ' L' + (x - s * 0.35) + ' ' + ox * s * 0.82; }
        return { E: 1.45 * s, span: 1.4 * s, rot: true, svg: '<path d="' + d + '" fill="none" stroke-width="2.5"/><path d="' + tines + '" fill="none" stroke-opacity=".7"/>' };
      }
      if (t === 'blend') return { E: s, span: s, svg: circ(s, ' fill="none" stroke-dasharray="4 3"') + '<path d="M' + (-s * 0.5) + ' 0 Q0 ' + (-s * 0.35) + ' ' + s * 0.5 + ' 0" fill="none"/>' };
      if (t === 'tube') { const r = s * 0.57; return { E: r, span: r, svg: circ(r, fill(0.55)) + circ(r * 0.35, ' fill="#fff" fill-opacity=".5" stroke="none"') }; }
      return { E: s * 1.17, span: s * 1.17, svg: circ(s * 1.17, fill(0.22)) };
    }
    if (m === 'spray') { const r = s * (0.35 + a * 0.95) * 1.2; return { E: r, span: r, svg: circ(r, ' fill="' + c + '" fill-opacity=".12" stroke-dasharray="2 4"') + circ(r * 0.4, ' fill="none" stroke-dasharray="2 4" stroke-opacity=".6"') }; }
    if (m === 'marker') {
      if (t === 'fine') { const r = Math.max(1, s * 0.45); return { E: r, span: r, svg: circ(r, fill(0.4)) }; }
      if (t === 'chisel') { const L = s * 1.25, W = Math.max(1, s * 0.3); return { E: L, span: L, svg: '<rect x="' + (-W) + '" y="' + (-L) + '" width="' + 2 * W + '" height="' + 2 * L + '" transform="rotate(-45)"' + fill(0.4) + '/>' }; }
      return { E: s, span: s, svg: circ(s, fill(0.3)) };
    }
    if (t === 'smudge') return { E: s, span: s, svg: circ(s, ' fill="none" stroke-dasharray="4 3"') };
    return { E: s, span: s, svg: circ(s, fill(0.3)) };
  }
  function ringSize() { return cursorShape().span; }
  let ringPos = null, ringKey = '', ringShape = null;
  const dir = { x: 1, y: 0 };
  function moveRing(p) {
    if (ringPos) {
      // the same smoothed direction the paint uses
      const ddx = p.x - ringPos.x, ddy = p.y - ringPos.y, d = Math.hypot(ddx, ddy);
      if (d > 0.5) { const k = Math.min(1, d / 6); dir.x += (ddx / d - dir.x) * k; dir.y += (ddy / d - dir.y) * k; const l = Math.hypot(dir.x, dir.y) || 1; dir.x /= l; dir.y /= l; }
    }
    ringPos = p;
    const key = ST.medium + tool() + sizeOf() + amtOf() + colorHex(ST.color);
    if (key !== ringKey || !ringShape) {
      ringKey = key; ringShape = cursorShape();
      const E = ringShape.E + 2;
      ring.innerHTML = '<svg viewBox="' + (-E) + ' ' + (-E) + ' ' + 2 * E + ' ' + 2 * E + '"><g>' +
        '<g class="o">' + ringShape.svg + '</g><g class="i">' + ringShape.svg + '</g></g></svg>';
    }
    const st = P._S.stroke, ang = ringShape.rot ? Math.atan2(st ? st.dy : dir.y, st ? st.dx : dir.x) * 180 / Math.PI : 0;
    ring.firstChild.firstChild.setAttribute('transform', 'rotate(' + ang.toFixed(1) + ')');
    const px = (ringShape.E + 2) * 2 * (zw.offsetWidth || 600) / P.PW;
    ring.style.left = (p.x / P.PW * 100) + '%'; ring.style.top = (p.y / P.PH * 100) + '%';
    ring.style.width = ring.style.height = Math.max(6 / view.z, px) + 'px';
    ring.classList.toggle('on', !ST.eyedrop && !(ST.medium === 'water' && tool() === 'washrect'));
  }
  let ringHide = 0;
  function showRing() {
    // while dragging the SIZE slider, show the brush size in the middle of the picture
    moveRing(ringPos || { x: P.PW / 2, y: P.PH / 2 });
    clearTimeout(ringHide); ringHide = setTimeout(() => { if (!ringPos || !gp.on) ring.classList.remove('on'); }, 900);
  }

  // spray can hiss (filtered noise) while spraying
  let hiss = null;
  function ensureAudio() { try { if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); } catch (e) { /* none */ } }
  function sprayHiss(on) {
    try {
      if (on) {
        if (!actx || hiss) return;
        const len = actx.sampleRate, b = actx.createBuffer(1, len, len), d = b.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        const src = actx.createBufferSource(); src.buffer = b; src.loop = true;
        const f = actx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 3500;
        const g = actx.createGain(); g.gain.value = 0.0001; g.gain.exponentialRampToValueAtTime(0.05, actx.currentTime + 0.05);
        src.connect(f); f.connect(g); g.connect(actx.destination); src.start();
        hiss = { src, g };
      } else if (hiss) {
        const h = hiss; hiss = null;
        h.g.gain.setTargetAtTime(0.0001, actx.currentTime, 0.03); setTimeout(() => { try { h.src.stop(); } catch (e) { /* done */ } }, 200);
      }
    } catch (e) { hiss = null; }
  }

  // ---------------------------------------------------------------- keyboard + controller
  let focusEl = null;
  function navEls() {
    const root = sheet || (lopen && screen.querySelector('.lpanel')) || screen;
    return [...root.querySelectorAll('.nav')].filter((b) => b.offsetParent !== null && !b.classList.contains('off') && (root !== screen || !b.closest('.lpanel')));
  }
  function setFocus(el) {
    if (focusEl) focusEl.classList.remove('foc');
    focusEl = el; if (el) { el.classList.add('foc'); if (el.scrollIntoView) el.scrollIntoView({ block: 'nearest' }); }
  }
  function navFirst() { if (document.body.classList.contains('navmode')) setFocus(navEls()[0] || null); }
  function navMove(dx, dy) {
    document.body.classList.add('navmode');
    const els = navEls(); if (!els.length) return;
    if (!focusEl || els.indexOf(focusEl) < 0) { setFocus(els[0]); return; }
    // spatial: nearest element in the pressed direction
    const a = focusEl.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
    let best = null, bd = 1e9;
    els.forEach((el) => {
      if (el === focusEl) return;
      const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, ddx = x - ax, ddy = y - ay;
      const along = dx ? ddx * dx : ddy * dy, across = dx ? Math.abs(ddy) : Math.abs(ddx);
      if (along <= 2) return;
      const d = along + across * 2.2;
      if (d < bd) { bd = d; best = el; }
    });
    if (best) setFocus(best);
  }
  function pressFocus() {
    if (!focusEl) return;
    if (focusEl.matches('input[type=range]')) return;
    focusEl.click();
  }
  function back() {
    if (sheet) { closeSheet(); navFirst(); return; }
    if (lopen) { setLoupe(false); return; }
    if (cur.name === 'studio' || cur.name === 'pick' || cur.name === 'gallery') { goTitle(); return; }
    if (window.MickleMenu) MickleMenu.backToArcade();
  }
  function cycleTool(d) {
    const m = med(); if (!m.tools.length) return;
    const i = m.tools.findIndex((x) => x[0] === tool());
    act('tool', { dataset: { id: m.tools[(i + d + m.tools.length) % m.tools.length][0] } });
  }
  function cycleColor(d) {
    let i = ST.color < 0 ? 0 : ST.color;
    do { i = (i + d + PALETTE.length) % PALETTE.length; } while (med().clear && i === WHITE);
    act('color', { dataset: { i } });
  }
  function nudgeSize(d) {
    const v = Math.max(1, Math.min(60, sizeOf() + d)); save.sizes[ST.medium] = v; store();
    const s = screen.querySelector('[data-sl="size"]'); if (s) s.value = v;
    renderSzDot(); if (!lopen) showRing();
  }
  window.addEventListener('keydown', (e) => {
    if (window.MickleMenu && MickleMenu.isOpen()) return;
    const k = e.key;
    if (cur.name === 'studio' && !sheet) {
      if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'Z')) { e.preventDefault(); act('undo'); return; }
      if (k === 'Tab' || k === 'c' || k === 'C') { e.preventDefault(); act('loupe'); return; }
      if (k >= '1' && k <= '6') { act('medium', { dataset: { id: MEDIA[+k - 1].id } }); return; }
      if (k === '=' || k === '+') { zoomAt(0.5, 0.5, view.z * 1.4); return; }
      if (k === '-' || k === '_') { zoomAt(0.5, 0.5, view.z / 1.4); return; }
      if (k === '0') { resetView(); return; }
      if (k === '[') { nudgeSize(-2); return; }
      if (k === ']') { nudgeSize(2); return; }
      if (k === 'u' || k === 'U') { act('undo'); return; }
      if (k === 'd' || k === 'D') { act('dry'); return; }
      if (k === 't' || k === 'T') { cycleTool(1); return; }
      if (k === ',' ) { cycleColor(-1); return; }
      if (k === '.') { cycleColor(1); return; }
    }
    if (k === 'Escape') { e.preventDefault(); back(); return; }
    if (k === 'ArrowLeft' || k === 'ArrowRight' || k === 'ArrowUp' || k === 'ArrowDown') {
      if (document.activeElement && document.activeElement.type === 'range') return;
      e.preventDefault();
      navMove(k === 'ArrowLeft' ? -1 : k === 'ArrowRight' ? 1 : 0, k === 'ArrowUp' ? -1 : k === 'ArrowDown' ? 1 : 0);
      return;
    }
    if ((k === 'Enter' || k === ' ') && document.body.classList.contains('navmode') && focusEl) { e.preventDefault(); pressFocus(); }
  });
  window.addEventListener('pointerdown', () => { document.body.classList.remove('navmode'); setFocus(null); }, true);

  // controller in the studio: the stick drives a brush cursor, A paints
  const gp = { on: false, x: P.PW / 2, y: P.PH / 2, down: false };
  function padStudio(dt) {
    const B = Pad360.BTN;
    const ax = Pad360.axis(0), ay = Pad360.axis(1);
    if (Math.abs(ax) > 0.05 || Math.abs(ay) > 0.05) {
      gp.on = true;
      gp.x = Math.max(0, Math.min(P.PW - 1, gp.x + ax * 420 * dt));
      gp.y = Math.max(0, Math.min(P.PH - 1, gp.y + ay * 420 * dt));
      moveRing({ x: gp.x, y: gp.y });
      if (painting) movePaint({ x: gp.x, y: gp.y }, 0.6);
      if (view.z > 1) {
        // keep the brush cursor on screen while zoomed in
        const fx = (gp.x / P.PW - view.x) * view.z, fy = (gp.y / P.PH - view.y) * view.z, e = 0.1;
        if (fx < e) view.x -= (e - fx) / view.z; else if (fx > 1 - e) view.x += (fx - 1 + e) / view.z;
        if (fy < e) view.y -= (e - fy) / view.z; else if (fy > 1 - e) view.y += (fy - 1 + e) / view.z;
        applyView();
      }
    }
    if (Pad360.down(B.RT) || Pad360.down(B.LT)) {
      const f = { x: (gp.x / P.PW - view.x) * view.z, y: (gp.y / P.PH - view.y) * view.z };
      zoomAt(f.x, f.y, view.z * Math.pow(Pad360.down(B.RT) ? 2.2 : 1 / 2.2, dt));
    }
    if (Pad360.pressed(B.A)) { gp.on = true; moveRing({ x: gp.x, y: gp.y }); if (!painting) beginPaint('pad', { x: gp.x, y: gp.y }, 0.6); }
    if (Pad360.released(B.A) && painting && painting.id === 'pad') endPaint();
    if (Pad360.pressed(B.B)) act('undo');
    if (Pad360.pressed(B.X)) cycleTool(1);
    if (Pad360.pressed(B.Y)) { document.body.classList.add('navmode'); act('loupe'); }
    if (Pad360.pressed(B.LB)) cycleColor(-1);
    if (Pad360.pressed(B.RB)) cycleColor(1);
    if (B.START !== undefined && Pad360.pressed(B.START)) act('save');
    if (B.BACK !== undefined && Pad360.pressed(B.BACK)) goTitle();
    if (B.UP !== undefined && Pad360.down(B.UP)) nudgeSize(20 * dt);
    if (B.DOWN !== undefined && Pad360.down(B.DOWN)) nudgeSize(-20 * dt);
  }
  function padMenus() {
    const B = Pad360.BTN, dx = Pad360.dxPressed(), dy = Pad360.dyPressed();
    // on a slider, left/right moves the slider instead of leaving it
    if (dx && focusEl && focusEl.matches('input[type=range]')) {
      const r = focusEl, st = (+r.max - +r.min) / 20;
      r.value = Math.max(+r.min, Math.min(+r.max, +r.value + dx * st));
      r.dispatchEvent(new Event('input', { bubbles: true }));
    } else if (dx || dy) navMove(dx, dx ? 0 : dy);
    if (Pad360.pressed(B.A) || Pad360.pressed(B.START)) { if (!focusEl) navMove(0, 1); else pressFocus(); }
    if (Pad360.pressed(B.B) || (lopen && Pad360.pressed(B.Y))) back();
  }

  // ---------------------------------------------------------------- loop
  let last = performance.now(), actT = 0;
  function loop(now) {
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (window.Pad360) {
      Pad360.poll();
      if (!(window.MickleMenu && MickleMenu.isOpen())) {
        if (cur.name === 'studio' && !sheet && !lopen) padStudio(dt); else padMenus();
      }
    }
    if (cur.name === 'studio') {
      P.frame(dt);
      actT += dt; if (actT > 0.25) { actT = 0; updateActs(); }
    }
    requestAnimationFrame(loop);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) autosave(true); });
  window.addEventListener('pagehide', () => autosave(true));

  // ---------------------------------------------------------------- start
  fit();
  goTitle();
  // sent here from DreamDraw with a drawing: go straight to picking a paper (offer to keep an unsaved picture first)
  if (/[?&]ink=1/.test(location.search) && pendingInk()) {
    const saved = load(CUR_KEY);
    if (saved && saved.unsaved) P.restore(saved, (ok) => { hasPicture = !!ok; save.unsaved = true; goTitle(); askNew(); });
    else goPick();
  }
  const sent = new URLSearchParams(location.search).get('picture');
  if (sent) {
    try { history.replaceState(history.state, '', location.pathname); } catch (e) { /* file:// */ }   // only once, not again on a reload
    takePicture(sent);
  }
  requestAnimationFrame(loop);

  window.DreamCanvasDebug = { P, ST, save, act, goStudio, goTitle, goPick, startNew, autosave, shelf, zoomAt, resetView, view, moveRing };
})();
