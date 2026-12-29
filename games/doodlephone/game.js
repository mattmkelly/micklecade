// DoodlePhone -- the telephone game, with drawings. Pass-and-play on one tablet.
// Everyone writes something to draw; the tablet goes round; each player only sees the page before
// theirs, so words turn into drawings, drawings into guesses, guesses into new drawings... At the end
// every book is flipped through page by page. No scores, no losing: the fun is the reveal.
(function () {
  'use strict';
  const stage = document.getElementById('stage');
  const screen = document.getElementById('screen');
  const howto = document.getElementById('howto');

  // ---------- save ----------
  const KEY = 'doodlePhone.save', BOOKS_KEY = 'doodlePhone.books';
  const save = Object.assign({ players: [], pages: 0, timer: 0, start: 'words', read: false }, load(KEY) || {});
  function load(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function store() { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { /* storage full or blocked */ } }
  const firstPic = (b) => (b.pages.find((p) => p.img) || {}).img || '';
  const shelf = MickleKeep.open(BOOKS_KEY, { picture: firstPic,
    info: (b) => ({ title: b.pages[0] && b.pages[0].type === 'words' ? b.pages[0].text : b.starter + "'s book", starter: b.starter, n: b.pages.length }) });

  const NAME_MAX = 10, TEXT_MAX = 60, MAX_PLAYERS = 8;
  const COLORS = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#06b6d4', '#3b82f6', '#8b5cf6', '#ec4899'];
  const PALETTE = ['#111111', '#6b7280', '#ffffff', '#e11d48', '#f97316', '#facc15', '#84cc16', '#16a34a',
    '#14b8a6', '#38bdf8', '#2563eb', '#7c3aed', '#ec4899', '#f9a8d4', '#a16207', '#fcd9b6'];
  const SIZES = [4, 10, 22, 44];
  const IDEAS = [
    'a cat riding a skateboard', 'a dragon eating spaghetti', 'a snowman at the beach', 'a dog in a tuxedo',
    'a robot walking a dog', 'a pizza with sunglasses', 'a fish driving a car', 'a giraffe in a tiny hat',
    'a monster brushing its teeth', 'a pig flying a plane', 'an octopus playing drums', 'a duck in a bathtub',
    'a bear eating honey', 'a rocket made of cheese', 'a castle on a cloud', 'a turtle in a race',
    'a bunny on a trampoline', 'a cow jumping over the moon', 'a frog wearing a crown', 'a penguin on a sled',
    'a banana with legs', 'a dinosaur at a birthday party', 'a whale in a swimming pool', 'a lion getting a haircut',
    'an alien eating ice cream', 'a sloth on a roller coaster', 'a snail with a jet pack', 'a horse doing ballet',
    'a mouse with a huge cheese', 'a tree house in a storm', 'a pirate parrot', 'a giant cupcake',
    'a ghost having a picnic', 'a bee making a sandwich', 'a kangaroo playing basketball', 'a unicorn at the dentist',
    'a hippo in a tutu', 'a volcano made of jelly', 'a wizard losing his hat', 'a cat stuck in a tree',
    'a superhero hamster', 'a dog chasing its tail', 'a sandcastle with a moat', 'a T. rex trying to clap',
    'a chicken crossing the road', 'a goat on a mountain', 'a fox in the snow', 'a bat hanging upside down',
    'a hot dog in a hot tub', 'an elephant on a tiny bike', 'a crab building a house', 'a shark with braces',
    'a koala sleeping in a tree', 'a burger with a face', 'a mermaid riding a seahorse', 'a camel in the rain',
    'a zebra with no stripes', 'a spider knitting a sweater', 'a magic carpet ride', 'a knight fighting a cupcake',
    'a puppy in a teacup', 'a train going through a tunnel', 'a rainbow made of candy', 'a sun wearing sunscreen',
    'a moose in a canoe', 'a bird building a nest', 'a cat playing piano', 'a pumpkin with a grin',
    'a baby dragon hatching', 'a llama at a disco', 'an owl reading a book', 'a racoon stealing cookies',
    'a polar bear on a surfboard', 'a jellyfish birthday party', 'a cheese moon', 'a flower in a top hat',
    'a raccoon in a trash can', 'a king on a pogo stick', 'a deer with fairy lights', 'a parrot ordering pizza',
    'a donut rolling down a hill', 'a beaver building a dam', 'a squirrel with a parachute', 'a cactus giving a hug',
    'a teddy bear tea party', 'a sea turtle in a bow tie', 'a rhino in a bubble bath', 'a submarine full of fish',
    'a worm in an apple', 'a hamster on a wheel', 'a bulldog lifting weights', 'a ladybug on a leaf',
    'a cloud raining lemonade', 'a peacock showing off', 'a goldfish with a mustache', 'a penguin on vacation',
    'a dancing broccoli', 'a crocodile at the doctor', 'a lighthouse at night', 'a skunk with perfume',
  ];

  // ---------- sizing ----------
  function fit() {
    const tall = window.innerHeight > window.innerWidth * 1.05;
    document.documentElement.classList.toggle('tall', tall);
    const r = stage.getBoundingClientRect();
    // the stage fills the window: 1em is a 30th of its short side, capped so the long side still has the 53.3em the layout needs
    stage.style.fontSize = (tall ? Math.min(r.width / 30, r.height / 53.33) : Math.min(r.height / 30, r.width / 53.33)) + 'px';
  }
  window.addEventListener('resize', fit);
  if (window.ResizeObserver) new ResizeObserver(fit).observe(stage);
  fit();

  // ---------- sound ----------
  let actx = null;
  function beep(f, d, type, vol, slide) {
    try {
      if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
      const t = actx.currentTime, o = actx.createOscillator(), g = actx.createGain();
      o.type = type || 'triangle'; o.frequency.setValueAtTime(f, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + d);
      g.gain.setValueAtTime(vol || 0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + d);
      o.connect(g); g.connect(actx.destination); o.start(t); o.stop(t + d + 0.02);
    } catch (e) { /* no audio */ }
  }
  const sfx = {
    tap: () => beep(660, 0.06, 'triangle', 0.08),
    pass: () => { beep(523, 0.1); setTimeout(() => beep(784, 0.14), 90); },
    done: () => { beep(659, 0.1); setTimeout(() => beep(880, 0.1), 80); setTimeout(() => beep(1175, 0.18), 160); },
    flip: () => beep(300, 0.12, 'sine', 0.1, 700),
    tick: () => beep(1000, 0.04, 'square', 0.05),
  };
  function say(text) {
    if (!window.MickleVoice || !MickleVoice.can || !text) return;
    MickleVoice.cancel(); MickleVoice.speak(text);
  }

  // ---------- helpers ----------
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const initial = (n) => esc((n || '?').charAt(0));
  function av(p, cls) { return `<div class="${cls || 'av'}" style="--c:${p.color}">${initial(p.name)}</div>`; }
  function toast(msg) {
    const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
    stage.appendChild(t); setTimeout(() => t.remove(), 2300);
  }
  function confirmSheet(title, text, yes, no, onYes) {
    const s = document.createElement('div'); s.className = 'sheet';
    s.innerHTML = `<div class="card glass"><h2>${title}</h2><p>${text}</p><div class="btns">
      ${no ? `<button class="go ghost nav" data-k="no" type="button">${no}</button>` : ''}
      <button class="go ${no ? 'red' : ''} nav" data-k="yes" type="button">${yes}</button></div></div>`;
    s.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      s.remove(); sfx.tap(); if (b.dataset.k === 'yes' && onYes) onYes();
    });
    stage.appendChild(s);
    if (navmode()) setFocus(s.querySelector('[data-k="yes"]'));
  }
  function sheetOpen() { return stage.querySelector('.sheet'); }

  // ---------- screens ----------
  let cur = { name: 'title' };
  let timerId = 0;
  function show(name, html, extra) {
    stopTimer();
    cur = Object.assign({ name }, extra || {});
    screen.innerHTML = html;
    setFocus(null);
    if (navmode()) { const f = navEls()[0]; if (f) setFocus(f); }
  }

  const TITLE_ART = `<svg class="title-art wiggle" viewBox="0 0 200 200" aria-hidden="true">
    <path d="M52 112 C 80 40, 120 180, 150 92" fill="none" stroke="#fef3c7" stroke-width="3" stroke-dasharray="1 0"/>
    <g transform="rotate(-18 40 120)"><path d="M18 100 H62 L54 150 H26 Z" fill="#f472b6"/><ellipse cx="40" cy="100" rx="22" ry="7" fill="#fbcfe8"/><ellipse cx="40" cy="100" rx="15" ry="4" fill="#9d174d"/>
      <path d="M24 122 H58" stroke="#fff" stroke-width="3" opacity=".6"/></g>
    <g transform="rotate(16 160 100)"><path d="M138 80 H182 L174 130 H146 Z" fill="#60a5fa"/><ellipse cx="160" cy="80" rx="22" ry="7" fill="#bfdbfe"/><ellipse cx="160" cy="80" rx="15" ry="4" fill="#1e3a8a"/>
      <path d="M144 102 H178" stroke="#fff" stroke-width="3" opacity=".6"/></g>
    <g transform="translate(70 18) rotate(30)"><rect x="0" y="0" width="16" height="70" rx="3" fill="#facc15"/><rect x="0" y="0" width="16" height="10" rx="3" fill="#fb7185"/><rect x="0" y="9" width="16" height="5" fill="#d1d5db"/>
      <path d="M0 70 L8 88 L16 70 Z" fill="#fde7c8"/><path d="M5 81 L8 88 L11 81 Z" fill="#111"/></g>
    <g fill="none" stroke-linecap="round" stroke-width="4">
      <path d="M30 40 l6 12 13 2 -10 9 3 13 -12 -6 -12 6 3 -13 -10 -9 13 -2z" stroke="#fde047"/>
      <path d="M150 160 c -8 -10 -24 -2 -14 10 l14 12 14 -12 c 10 -12 -6 -20 -14 -10z" stroke="#fb7185"/>
      <circle cx="150" cy="30" r="14" stroke="#86efac"/><path d="M144 34 q6 6 12 0" stroke="#86efac"/>
      <path d="M40 175 q10 -14 20 0 t20 0 t20 0" stroke="#a5f3fc"/>
    </g>
    <circle cx="145" cy="26" r="2" fill="#86efac"/><circle cx="155" cy="26" r="2" fill="#86efac"/>
  </svg>`;

  function goTitle() {
    show('title', `<div class="title-scr">${TITLE_ART}
      <div class="title-col">
        <h1 class="logo">DOODLE<br>PHONE</h1>
        <div class="tag">Draw it. Guess it. Pass it on!</div>
        <button class="go nav" data-act="setup" type="button">▶ PLAY</button>
        <div class="row2">
          <button class="go blue nav" data-act="books" type="button">📚 MY BOOKS</button>
          <button class="go gold nav" data-act="howto" type="button">❓ HOW TO PLAY</button>
        </div>
        <button class="go pink nav" data-act="seegallery" type="button">🖼️ GALLERY</button>
      </div></div>`);
    const btn = screen.querySelector('[data-act="books"]');
    shelf.list().then((b) => { if (b.length && btn.isConnected) btn.textContent = '📚 MY BOOKS (' + b.length + ')'; });
  }

  // ---------- players + options ----------
  function goSetup() {
    const ps = save.players;
    const tiles = ps.map((name, i) => `<div class="pl">${av({ name, color: COLORS[i] })}<b>${esc(name)}</b>
        <button class="x nav" data-act="rm" data-i="${i}" type="button" aria-label="Remove ${esc(name)}">✕</button></div>`).join('');
    const known = (window.MickleScores ? MickleScores.players() : []).filter((n) => n && !ps.includes(n.toUpperCase().slice(0, NAME_MAX)));
    const pages = pagesFor(ps.length);
    const chip = (act, v, on, label) => `<button class="chip nav ${on ? 'on' : ''}" data-act="${act}" data-v="${v}" type="button">${label}</button>`;
    show('setup', `<div class="top"><button class="icon-btn nav" data-act="title" type="button" aria-label="Back">◀</button><div class="tt">WHO'S PLAYING?</div></div>
      <div class="setup">
        <div class="plist glass">
          <h3>PLAYERS (${ps.length} of ${MAX_PLAYERS}) — sit in a circle in this order</h3>
          <div class="pgrid">${tiles}${ps.length < MAX_PLAYERS ? `<div class="pl add">${av({ name: '+', color: 'transparent' })}<b>ADD BELOW</b></div>` : ''}</div>
          ${ps.length < MAX_PLAYERS ? `<div class="addrow"><input class="namebox" id="namebox" maxlength="${NAME_MAX}" placeholder="TYPE A NAME" autocomplete="off" autocapitalize="characters" spellcheck="false">
            <button class="go nav" data-act="add" type="button">ADD</button></div>` : ''}
          ${known.length && ps.length < MAX_PLAYERS ? `<div class="quick">${known.map((n) => `<button class="chip nav" data-act="quick" data-n="${esc(n)}" type="button">+ ${esc(n.toUpperCase())}</button>`).join('')}</div>` : ''}
        </div>
        <div class="opts glass">
          <div class="orow"><h3>PAGES IN EACH BOOK</h3><div>
            ${chip('pages', 0, !save.pages, 'AUTO')}${[3, 4, 6, 8].map((v) => chip('pages', v, save.pages === v, v)).join('')}</div>
            <small>${ps.length >= 2 ? `${pages} pages, ${pages * ps.length} turns in all` : 'AUTO = one page for each player'}</small></div>
          <div class="orow"><h3>DRAWING TIMER</h3><div>
            ${[[0, 'OFF'], [60, '1 MIN'], [90, '1½ MIN'], [120, '2 MIN']].map(([v, l]) => chip('timer', v, save.timer === v, l)).join('')}</div></div>
          <div class="orow"><h3>BOOKS START WITH</h3><div>
            ${chip('start', 'words', save.start !== 'draw', 'WORDS')}${chip('start', 'draw', save.start === 'draw', 'A DRAWING')}</div></div>
          ${ps.length < 2 ? '<div class="note">Add at least 2 players.</div>' : ''}
          <button class="go nav" data-act="start" type="button" ${ps.length < 2 ? 'disabled' : ''}>START!</button>
        </div>
      </div>`);
    const box = document.getElementById('namebox');
    if (box) {
      box.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addPlayer(box.value); } e.stopPropagation(); });
      box.addEventListener('input', () => { box.value = box.value.toUpperCase().slice(0, NAME_MAX); });
    }
  }
  function addPlayer(name) {
    name = String(name || '').trim().toUpperCase().slice(0, NAME_MAX);
    if (!name) { toast('Type a name first!'); const b = document.getElementById('namebox'); if (b) b.focus(); return; }
    if (save.players.includes(name)) { toast(name + ' is already playing!'); return; }
    if (save.players.length >= MAX_PLAYERS) return;
    save.players.push(name); store(); sfx.tap(); goSetup();
    const b = document.getElementById('namebox'); if (b && !navmode()) b.focus();
  }
  function pagesFor(n) { return save.pages || Math.max(n, n < 3 ? 4 : 3); }

  // ---------- the game ----------
  let G = null;
  function startGame() {
    const n = save.players.length;
    if (n < 2) return;
    G = {
      players: save.players.map((name, i) => ({ name, color: COLORS[i] })),
      pages: pagesFor(n), start: save.start === 'draw' ? 'draw' : 'words', round: 0, turn: 0,
      books: save.players.map((_, i) => ({ starter: i, pages: [] })),
    };
    sfx.pass(); goPass();
  }
  // In round r, player p works on book (p - r) mod n, so every book travels round the circle.
  function bookFor(r, p) { const n = G.players.length; return ((p - r) % n + n) % n; }
  function kindFor(r) { return (r % 2 === 0) === (G.start === 'words') ? 'words' : 'draw'; }
  function totalTurns() { return G.pages * G.players.length; }
  function turnIndex() { return G.round * G.players.length + G.turn; }

  function goPass() {
    const p = G.players[G.turn], kind = kindFor(G.round);
    const what = G.round === 0 ? (kind === 'words' ? 'Write something fun to draw!' : 'Draw anything you like!')
      : (kind === 'words' ? 'Look at a drawing and guess what it is!' : 'Read some words and draw them!');
    const dots = G.players.map((_, i) => `<i class="${i < G.turn ? 'done' : i === G.turn ? 'now' : ''}"></i>`).join('');
    show('pass', `<div class="top"><div class="tt"></div><button class="icon-btn nav" data-act="quit" type="button" aria-label="Stop game">✕</button></div>
      <div class="pass">
        <div class="round">PAGE ${G.round + 1} OF ${G.pages}</div>
        <div class="stack">${dots}</div>
        ${av(p)}
        <h1>PASS TO ${esc(p.name)}!</h1>
        <p>${what}</p>
        <button class="go nav" data-act="ready" type="button">I'M ${esc(p.name)} — GO!</button>
      </div>`);
  }
  function goTurn() {
    const kind = kindFor(G.round), book = G.books[bookFor(G.round, G.turn)];
    const prev = book.pages[book.pages.length - 1];
    if (kind === 'draw') goDraw(prev ? prev.text : null);
    else if (!prev) goWrite();
    else goGuess(prev.img);
  }
  function finishTurn(page) {
    const book = G.books[bookFor(G.round, G.turn)];
    page.by = G.turn; book.pages.push(page);
    sfx.done();
    G.turn++;
    if (G.turn >= G.players.length) { G.turn = 0; G.round++; }
    if (G.round >= G.pages) return goRevealIntro();
    goPass();
  }
  function quitGame() {
    confirmSheet('STOP THIS GAME?', 'All the books from this game will be lost.', 'STOP', 'KEEP PLAYING', () => { G = null; goTitle(); });
  }

  function topBar(left) {
    return `<div class="top">${left}<button class="icon-btn nav" data-act="quit" type="button" aria-label="Stop game">✕</button></div>`;
  }
  function textCard(opts) {
    return `<div class="card glass"><h2>${opts.h}</h2>${opts.sub ? `<div class="sub">${opts.sub}</div>` : ''}
      <input class="bigbox" id="textbox" maxlength="${TEXT_MAX}" placeholder="${opts.ph}" autocomplete="off" spellcheck="false">
      <div class="count" id="count">0 / ${TEXT_MAX}</div>
      <div class="btns">${opts.idea ? '<button class="go gold nav" data-act="idea" type="button">💡 GIVE ME AN IDEA</button>' : ''}
        <button class="go nav" data-act="submit-text" id="submit" type="button" disabled>DONE ✓</button></div></div>`;
  }
  function wireText() {
    const box = document.getElementById('textbox'), cnt = document.getElementById('count'), btn = document.getElementById('submit');
    const upd = () => { cnt.textContent = box.value.length + ' / ' + TEXT_MAX; btn.disabled = !box.value.trim(); };
    box.addEventListener('input', upd);
    box.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); submitText(); } });
    if (!navmode()) setTimeout(() => box.focus(), 50);
  }
  function submitText() {
    const box = document.getElementById('textbox'); if (!box) return;
    const t = box.value.trim().replace(/\s+/g, ' ');
    if (!t) { toast('Write something first!'); return; }
    box.blur(); finishTurn({ type: 'words', text: t });
  }
  function goWrite() {
    const p = G.players[G.turn];
    show('write', topBar(`<div class="tt">${esc(p.name)}, START A BOOK</div>`) +
      `<div class="write">${textCard({ h: 'What should the next player draw?', sub: 'Silly is great! Like "a cat riding a skateboard".', ph: 'TYPE IT HERE', idea: true })}</div>`);
    wireText();
  }
  function goGuess(img) {
    const p = G.players[G.turn];
    show('guess', topBar(`<div class="tt">${esc(p.name)}, WHAT IS THIS?</div>`) +
      `<div class="guess"><div class="pic"><img src="${img}" alt="A drawing to guess"></div>
        <div class="side"><h2>What is this a drawing of?</h2><p>Write your best guess. The next player will draw your words!</p>
          <div class="write" style="position:static;padding:0">${textCard({ h: 'MY GUESS', ph: 'IT LOOKS LIKE...' })}</div></div></div>`);
    wireText();
  }

  // ---------- drawing ----------
  const CW = 800, CH = 600;
  const D = { color: PALETTE[0], size: 1, tool: 'pen', undo: [], down: false, lx: 0, ly: 0, marks: 0, cx: CW / 2, cy: CH / 2, padDraw: false };
  let dctx = null, dcan = null;
  function goDraw(prompt) {
    const p = G.players[G.turn];
    const label = prompt ? `<div class="prompt"><span>${esc(p.name)}, DRAW:</span><b>${esc(prompt)}</b></div>`
      : `<div class="prompt"><span>${esc(p.name)}:</span><b>Draw anything you like!</b></div>`;
    const timer = save.timer ? `<div class="timer" id="timer">${fmtTime(save.timer)}</div>` : '';
    show('draw', topBar(label + timer) + `<div class="draw">
      <div class="swatches glass">${PALETTE.map((c) => `<button class="sw nav" data-act="color" data-c="${c}" style="--c:${c}" type="button" aria-label="Colour"></button>`).join('')}</div>
      <div class="board"><canvas id="board" width="${CW}" height="${CH}"></canvas><div class="cursor" id="cursor"></div></div>
      <div class="tools">
        <div class="group glass">
          <button class="tool nav" data-act="tool" data-t="pen" type="button"><span class="i">🖍️</span>PEN</button>
          <button class="tool nav" data-act="tool" data-t="eraser" type="button"><span class="i">🧽</span>ERASE</button>
          <button class="tool nav" data-act="tool" data-t="fill" type="button"><span class="i">🪣</span>FILL</button>
          <button class="tool nav" data-act="undo" type="button"><span class="i">↩️</span>UNDO</button>
          <button class="tool nav" data-act="clear" type="button"><span class="i">🗑️</span>CLEAR</button>
        </div>
        <div class="group glass">${SIZES.map((s, i) => `<button class="size nav" data-act="size" data-i="${i}" type="button" aria-label="Brush size ${i + 1}"><i style="width:${0.3 + i * 0.42}em;height:${0.3 + i * 0.42}em"></i></button>`).join('')}</div>
        <button class="go nav" data-act="submit-draw" type="button">DONE ✓</button>
      </div></div>`, { prompt });
    dcan = document.getElementById('board');
    dctx = dcan.getContext('2d', { willReadFrequently: true });
    dctx.fillStyle = '#fff'; dctx.fillRect(0, 0, CW, CH);
    dctx.lineCap = 'round'; dctx.lineJoin = 'round';
    D.undo = []; D.marks = 0; D.down = false; D.tool = 'pen'; D.cx = CW / 2; D.cy = CH / 2;
    if (D.color === '#ffffff') D.color = PALETTE[0];
    refreshTools();
    dcan.addEventListener('pointerdown', penDown);
    dcan.addEventListener('pointermove', penMove);
    dcan.addEventListener('pointerup', penUp);
    dcan.addEventListener('pointercancel', penUp);
    dcan.addEventListener('lostpointercapture', penUp);
    if (save.timer) startTimer(save.timer);
  }
  function refreshTools() {
    screen.querySelectorAll('.sw').forEach((b) => b.classList.toggle('on', b.dataset.c === D.color && D.tool !== 'eraser'));
    screen.querySelectorAll('.tool[data-t]').forEach((b) => b.classList.toggle('on', b.dataset.t === D.tool));
    screen.querySelectorAll('.size').forEach((b) => b.classList.toggle('on', +b.dataset.i === D.size));
    placeCursor();
  }
  function boardXY(e) {
    const r = dcan.getBoundingClientRect();
    return [(e.clientX - r.left) * CW / r.width, (e.clientY - r.top) * CH / r.height];
  }
  function pushUndo() {
    D.undo.push(dctx.getImageData(0, 0, CW, CH));
    if (D.undo.length > 12) D.undo.shift();
  }
  function strokeStart(x, y) {
    pushUndo();
    if (D.tool === 'fill') { flood(Math.floor(x), Math.floor(y), D.color); D.marks++; return false; }
    D.down = true; D.lx = x; D.ly = y;
    dot(x, y);
    return true;
  }
  function inkColor() { return D.tool === 'eraser' ? '#ffffff' : D.color; }
  function brush() { return SIZES[D.size] * (D.tool === 'eraser' ? 1.6 : 1); }
  function dot(x, y) {
    dctx.fillStyle = inkColor(); dctx.beginPath(); dctx.arc(x, y, brush() / 2, 0, Math.PI * 2); dctx.fill();
    if (D.tool !== 'eraser') D.marks++;
  }
  function seg(x, y) {
    dctx.strokeStyle = inkColor(); dctx.lineWidth = brush();
    dctx.beginPath(); dctx.moveTo(D.lx, D.ly); dctx.lineTo(x, y); dctx.stroke();
    D.lx = x; D.ly = y;
  }
  function penDown(e) {
    if (e.button && e.button !== 0) return;
    e.preventDefault();
    try { dcan.setPointerCapture(e.pointerId); } catch (err) { /* */ }
    const [x, y] = boardXY(e);
    D.pid = e.pointerId;
    strokeStart(x, y);
  }
  function penMove(e) {
    if (!D.down || e.pointerId !== D.pid) return;
    e.preventDefault();
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of (evs.length ? evs : [e])) { const [x, y] = boardXY(ev); seg(x, y); }
  }
  function penUp(e) { if (e && D.pid !== undefined && e.pointerId !== D.pid) return; D.down = false; }

  // Flood fill: fills the touching area of similar colour, then grows one pixel so the
  // soft (anti-aliased) edge of a line doesn't leave a white halo.
  function flood(x, y, hex) {
    if (x < 0 || y < 0 || x >= CW || y >= CH) return;
    const img = dctx.getImageData(0, 0, CW, CH), d = img.data;
    const i0 = (y * CW + x) * 4, tr = d[i0], tg = d[i0 + 1], tb = d[i0 + 2];
    const nr = parseInt(hex.slice(1, 3), 16), ng = parseInt(hex.slice(3, 5), 16), nb = parseInt(hex.slice(5, 7), 16);
    if (Math.abs(tr - nr) + Math.abs(tg - ng) + Math.abs(tb - nb) < 10) return;
    const TOL = 110, mask = new Uint8Array(CW * CH);
    const like = (p) => { const k = p * 4; return Math.abs(d[k] - tr) + Math.abs(d[k + 1] - tg) + Math.abs(d[k + 2] - tb) <= TOL; };
    const stack = [y * CW + x];
    while (stack.length) {
      let p = stack.pop();
      const row = Math.floor(p / CW);
      let l = p; while (l % CW > 0 && !mask[l - 1] && like(l - 1)) l--;
      let r = p; while (r % CW < CW - 1 && !mask[r + 1] && like(r + 1)) r++;
      for (let q = l; q <= r; q++) {
        mask[q] = 1;
        if (row > 0 && !mask[q - CW] && like(q - CW)) stack.push(q - CW);
        if (row < CH - 1 && !mask[q + CW] && like(q + CW)) stack.push(q + CW);
      }
    }
    const grow = mask.slice();
    for (let p = 0; p < CW * CH; p++) {
      if (mask[p]) continue;
      const px = p % CW;
      if ((px > 0 && mask[p - 1]) || (px < CW - 1 && mask[p + 1]) || (p >= CW && mask[p - CW]) || (p < CW * (CH - 1) && mask[p + CW])) grow[p] = 1;
    }
    for (let p = 0; p < CW * CH; p++) if (grow[p]) { const k = p * 4; d[k] = nr; d[k + 1] = ng; d[k + 2] = nb; d[k + 3] = 255; }
    dctx.putImageData(img, 0, 0);
  }
  function undo() {
    const s = D.undo.pop();
    if (!s) { toast('Nothing to undo'); return; }
    dctx.putImageData(s, 0, 0); D.marks = Math.max(0, D.marks - 1);
  }
  function clearBoard() {
    confirmSheet('CLEAR THE PAGE?', 'Start your drawing again from a blank page.', 'CLEAR', 'KEEP IT', () => {
      pushUndo(); dctx.fillStyle = '#fff'; dctx.fillRect(0, 0, CW, CH); D.marks = 0;
    });
  }
  function submitDraw(timeUp) {
    if (!dcan) return;
    if (!timeUp && D.marks === 0) { confirmSheet('DRAW SOMETHING FIRST!', 'Even a wobbly squiggle is great. Give it a try!', 'OK', null); return; }
    D.down = false;
    const img = dcan.toDataURL('image/jpeg', 0.88);
    dcan = null; dctx = null;
    finishTurn({ type: 'draw', img });
  }
  function placeCursor() {
    const c = document.getElementById('cursor'); if (!c || !dcan) return;
    c.style.display = navmode() ? 'block' : 'none';
    const r = dcan.getBoundingClientRect(), s = r.width / CW, w = Math.max(6, brush() * s);
    c.style.width = c.style.height = w + 'px';
    c.style.left = (D.cx * s) + 'px'; c.style.top = (D.cy * s) + 'px';
  }

  function fmtTime(s) { return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
  function startTimer(secs) {
    let end = Date.now() + secs * 1000, last = secs, seen = Date.now();
    timerId = setInterval(() => {
      if (MickleGallery.isOpen()) end += Date.now() - seen;      // looking at the Gallery doesn't use up the time
      seen = Date.now();
      const left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      const el = document.getElementById('timer'); if (!el) return stopTimer();
      if (left !== last) { last = left; el.textContent = fmtTime(left); el.classList.toggle('low', left <= 10); if (left <= 5 && left > 0) sfx.tick(); }
      if (left === 0) { stopTimer(); if (sheetOpen()) sheetOpen().remove(); toast("TIME'S UP!"); submitDraw(true); }
    }, 200);
  }
  function stopTimer() { if (timerId) clearInterval(timerId); timerId = 0; }

  // ---------- reveal ----------
  function goRevealIntro() {
    show('reveal-intro', `<div class="pass">
        <div style="font-size:5em">📚</div>
        <h1>ALL DONE!</h1>
        <p>Everyone gather round. Let's see what happened to each book!</p>
        <button class="go gold nav" data-act="reveal-start" type="button">SHOW THE BOOKS!</button>
      </div>`);
  }
  // A reveal book is { title, pages: [{ type, text|img, name, color }] } -- the same shape as a saved book.
  function gameBook(i) {
    const b = G.books[i];
    return { starter: G.players[b.starter].name, color: G.players[b.starter].color, date: Date.now(),
      pages: b.pages.map((pg) => ({ type: pg.type, text: pg.text, img: pg.img, name: G.players[pg.by].name, color: G.players[pg.by].color })) };
  }
  function goPage(src, bi, pi, fromSaved) {
    const book = src(bi), pg = book.pages[pi], count = fromSaved ? 1 : G.books.length;
    const last = pi === book.pages.length - 1;
    const prevPg = book.pages[pi - 1];
    const words = pg.type === 'words'
      ? `<div class="words${pg.text.length > 34 ? ' small' : ''}"><span class="lbl">${pi === 0 ? 'IT STARTED AS' : prevPg ? 'THEY GUESSED' : ''}</span>${esc(pg.text)}</div>`
      : `<div class="pic"><img src="${pg.img}" alt="Drawing by ${esc(pg.name)}"></div>`;
    show('page', `<div class="top">
        <button class="icon-btn nav" data-act="${fromSaved ? 'books' : 'quit-reveal'}" type="button" aria-label="Back">◀</button>
        <div class="tt">${fromSaved ? '' : `BOOK ${bi + 1} OF ${count} · `}${esc(book.starter)}'S BOOK · PAGE ${pi + 1}/${book.pages.length}</div>
        <button class="chip nav ${save.read ? 'on' : ''}" data-act="read" type="button">🔊 READ: ${save.read ? 'ON' : 'OFF'}</button></div>
      <div class="reveal"><div class="page flip">
          <div class="who"><i style="--c:${pg.color}">${initial(pg.name)}</i>${pg.type === 'words' ? (pi === 0 ? 'WRITTEN' : 'GUESSED') : 'DRAWN'} BY ${esc(pg.name)}</div>
          ${words}
        </div>
        <div class="rnav">
          <button class="go ghost nav" data-act="page-prev" type="button" ${pi === 0 ? 'disabled' : ''}>◀</button>
          ${pg.type === 'words' ? '<button class="go ghost nav" data-act="say" type="button">🔊</button>' : ''}
          <button class="go ${last ? 'gold' : ''} nav" data-act="page-next" type="button">${last ? 'SEE THE WHOLE BOOK' : 'NEXT PAGE ▶'}</button>
        </div></div>`, { src, bi, pi, fromSaved });
    sfx.flip();
    if (save.read && pg.type === 'words') say(pg.text);
  }
  function goStrip(src, bi, fromSaved) {
    const book = src(bi), count = fromSaved ? 1 : G.books.length, lastBook = fromSaved || bi === count - 1;
    const tiles = book.pages.map((pg, i) => `<div class="tile"><small><span class="num">${i + 1}</span><i style="--c:${pg.color}"></i>${esc(pg.name)}</small>
        ${pg.type === 'words' ? `<div class="words">${esc(pg.text)}</div>` : `<div class="pic"><img src="${pg.img}" alt=""></div>`}</div>`).join('');
    show('strip', `<div class="top"><button class="icon-btn nav" data-act="${fromSaved ? 'books' : 'quit-reveal'}" type="button" aria-label="Back">◀</button>
        <div class="tt">${esc(book.starter)}'S BOOK: FROM START TO END</div></div>
      <div class="strip"><div class="strip-grid">${tiles}</div>
        <div class="endbar">
          ${fromSaved ? '<button class="go red nav" data-act="del-book" type="button">🗑️ DELETE</button>' : `<button class="go blue nav" data-act="keep-book" type="button" ${cur.kept && cur.kept[bi] ? 'disabled' : ''}>⭐ KEEP THIS BOOK</button>`}
          <button class="go pink nav" data-act="save-png" type="button">💾 SAVE AS PICTURE</button>
          <button class="go ghost nav" data-act="replay-book" type="button">↺ FLIP AGAIN</button>
          ${fromSaved ? '<button class="go nav" data-act="books" type="button">MY BOOKS</button>'
            : lastBook ? '<button class="go gold nav" data-act="end" type="button">ALL DONE ▶</button>'
            : '<button class="go gold nav" data-act="next-book" type="button">NEXT BOOK ▶</button>'}
        </div></div>`, { src, bi, fromSaved, kept: cur.kept });
  }
  function goEnd() {
    show('end', `<div class="pass">
        <div style="font-size:4.5em">🎉</div>
        <h1>WHAT A GAME!</h1>
        <p>${G.books.length} books, ${totalTurns()} pages. Play again?</p>
        <div class="rnav">
          <button class="go nav" data-act="again" type="button">↺ PLAY AGAIN</button>
          <button class="go blue nav" data-act="setup" type="button">CHANGE PLAYERS</button>
          <button class="go ghost nav" data-act="title" type="button">MAIN MENU</button>
        </div></div>`);
  }

  // ---------- keeping books ----------
  function shrink(src, w, h, q) {
    return new Promise((res) => {
      const im = new Image();
      im.onload = () => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(im, 0, 0, w, h); res(c.toDataURL('image/jpeg', q)); };
      im.onerror = () => res(src);
      im.src = src;
    });
  }
  async function keepBook(bi) {
    const b = gameBook(bi);
    for (const pg of b.pages) if (pg.img) pg.img = await shrink(pg.img, 400, 300, 0.75);
    if (!await shelf.save(b)) {
      confirmSheet('THIS TABLET IS FULL', 'This book is not in MY BOOKS yet. Use SAVE AS PICTURE to keep it as a picture, or delete some old books and try again.', 'OK', null);
      return;
    }
    cur.kept = cur.kept || {}; cur.kept[bi] = true;
    const btn = screen.querySelector('[data-act="keep-book"]'); if (btn) btn.disabled = true;
    sfx.done(); toast('⭐ Kept in MY BOOKS!');
  }
  function goBooks() {
    show('books', `<div class="top"><button class="icon-btn nav" data-act="title" type="button" aria-label="Back">◀</button><div class="tt">MY BOOKS</div></div>
      <div class="strip"><div class="empty">Opening...</div></div>`);
    const strip = screen.querySelector('.strip');
    shelf.list().then((books) => {
      if (!strip.isConnected) return;
      strip.innerHTML = books.length ? `<div class="books">${books.map((b) => `<button class="book nav" data-act="open-book" data-id="${esc(b.id)}" type="button">
          <div class="pic">${b.thumb ? `<img src="${b.thumb}" alt="" loading="lazy" decoding="async">` : ''}</div><b>${esc(b.title)}</b><small>${esc(b.starter)} · ${b.n} pages</small></button>`).join('')}</div>`
        : '<div class="empty">No books yet!<br>At the end of a game, tap ⭐ KEEP THIS BOOK to keep your favourites here.</div>';
      if (books.length) MickleKeep.select({ gal: strip.firstChild, item: '.book', idOf: (el) => el.dataset.id, head: screen.querySelector('.top'), host: screen, over: true,
        chip: 'chip nav', remove: shelf.remove, done: () => { if (cur.name === 'books') goBooks(); },
        ask: (title, text, keep, gone, yes) => { confirmSheet(title, text, gone, keep, yes); if (navmode()) setFocus(sheetOpen().querySelector('[data-k="no"]')); } });
    });
  }
  let opened = null;     // the kept book that's open, with its id
  const savedSrc = () => opened.book;
  function openBook(id) {
    shelf.get(id).then((book) => { if (book && cur.name === 'books') { opened = { id, book }; goPage(savedSrc, 0, 0, true); } });
  }

  // The whole book as one picture, two pages across, to save or share.
  function bookPicture(book) {
    return new Promise((res) => {
      const cols = 2, cw = 480, chh = 360, pad = 24, head = 90, cap = 34;
      const rows = Math.ceil(book.pages.length / cols);
      const c = document.createElement('canvas');
      c.width = pad + cols * (cw + pad); c.height = head + rows * (chh + cap + pad) + 40;
      const x = c.getContext('2d');
      const g = x.createLinearGradient(0, 0, 0, c.height); g.addColorStop(0, '#14b8a6'); g.addColorStop(1, '#134e4a');
      x.fillStyle = g; x.fillRect(0, 0, c.width, c.height);
      x.fillStyle = '#fde047'; x.font = '900 44px system-ui, Arial, sans-serif'; x.textAlign = 'center';
      x.fillText('DOODLEPHONE', c.width / 2, 56);
      x.fillStyle = '#fff'; x.font = '800 22px system-ui, Arial, sans-serif';
      x.fillText(book.starter + "'s book", c.width / 2, 82);
      let pending = 0;
      const done = () => { if (--pending <= 0) res(c); };
      book.pages.forEach((pg, i) => {
        const px = pad + (i % cols) * (cw + pad), py = head + Math.floor(i / cols) * (chh + cap + pad);
        x.fillStyle = '#fff'; x.font = '800 20px system-ui, Arial, sans-serif'; x.textAlign = 'left';
        x.fillText((i + 1) + '. ' + pg.name + (pg.type === 'words' ? (i === 0 ? ' wrote:' : ' guessed:') : ' drew:'), px + 4, py + 24);
        const by = py + cap;
        if (pg.type === 'words') {
          x.fillStyle = '#fffbeb'; x.fillRect(px, by, cw, chh);
          x.fillStyle = '#422006'; x.font = '900 34px system-ui, Arial, sans-serif'; x.textAlign = 'center';
          const lines = wrap(x, pg.text, cw - 50), lh = 42, y0 = by + chh / 2 - (lines.length - 1) * lh / 2 + 12;
          lines.forEach((l, k) => x.fillText(l, px + cw / 2, y0 + k * lh));
        } else {
          pending++;
          const im = new Image();
          im.onload = () => { x.drawImage(im, px, by, cw, chh); done(); };
          im.onerror = done;
          im.src = pg.img;
        }
      });
      x.fillStyle = 'rgba(255,255,255,.7)'; x.font = '700 16px system-ui, Arial, sans-serif'; x.textAlign = 'center';
      x.fillText('A MICKLEKIDS GAME', c.width / 2, c.height - 16);
      if (!pending) res(c);
    });
  }
  function wrap(x, text, w) {
    const out = []; let line = '';
    for (const word of text.split(' ')) {
      const t = line ? line + ' ' + word : word;
      if (x.measureText(t).width > w && line) { out.push(line); line = word; } else line = t;
    }
    if (line) out.push(line);
    return out;
  }
  async function savePicture(book) {
    toast('Making the picture...');
    const c = await bookPicture(book);
    c.toBlob(async (blob) => {
      if (!blob) return toast("Couldn't make the picture");
      const name = 'doodlephone-' + new Date().toISOString().slice(0, 10) + '.png';
      try {
        const file = new File([blob], name, { type: 'image/png' });
        if (navigator.canShare && navigator.canShare({ files: [file] }) && /iPhone|iPad|Android/i.test(navigator.userAgent)) {
          await navigator.share({ files: [file], title: 'DoodlePhone' }); return;
        }
      } catch (e) { if (e && e.name === 'AbortError') return; }
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      toast('💾 Saved!');
    }, 'image/png');
  }

  // ---------- actions ----------
  function act(name, el) {
    switch (name) {
      case 'title': sfx.tap(); return goTitle();
      case 'setup': sfx.tap(); return goSetup();
      case 'howto': sfx.tap(); return openHowto();
      case 'seegallery': sfx.tap(); return MickleGallery.open();
      case 'books': sfx.tap(); return goBooks();
      case 'add': { const b = document.getElementById('namebox'); return addPlayer(b && b.value); }
      case 'quick': return addPlayer(el.dataset.n);
      case 'rm': save.players.splice(+el.dataset.i, 1); store(); sfx.tap(); return goSetup();
      case 'pages': save.pages = +el.dataset.v; store(); sfx.tap(); return goSetup();
      case 'timer': save.timer = +el.dataset.v; store(); sfx.tap(); return goSetup();
      case 'start': if (el.dataset.v) { save.start = el.dataset.v; store(); sfx.tap(); return goSetup(); } return startGame();
      case 'again': return startGame();
      case 'quit': return quitGame();
      case 'ready': sfx.pass(); return goTurn();
      case 'idea': {
        const b = document.getElementById('textbox'); if (!b) return;
        let t; do { t = IDEAS[Math.floor(Math.random() * IDEAS.length)]; } while (t === b.value && IDEAS.length > 1);
        b.value = t; b.dispatchEvent(new Event('input')); sfx.tap(); return;
      }
      case 'submit-text': return submitText();
      case 'color': D.color = el.dataset.c; if (D.tool === 'eraser') D.tool = 'pen'; sfx.tap(); return refreshTools();
      case 'tool': D.tool = el.dataset.t; sfx.tap(); return refreshTools();
      case 'size': D.size = +el.dataset.i; sfx.tap(); return refreshTools();
      case 'undo': sfx.tap(); return undo();
      case 'clear': return clearBoard();
      case 'submit-draw': return submitDraw(false);
      case 'reveal-start': return goPage(gameBook, 0, 0, false);
      case 'quit-reveal':
        return confirmSheet('LEAVE THE BOOKS?', 'Books you kept with ⭐ stay in MY BOOKS. The rest go away.', 'LEAVE', 'STAY', () => goEnd());
      case 'page-prev': if (cur.pi > 0) goPage(cur.src, cur.bi, cur.pi - 1, cur.fromSaved); return;
      case 'page-next': {
        const book = cur.src(cur.bi);
        if (cur.pi < book.pages.length - 1) return goPage(cur.src, cur.bi, cur.pi + 1, cur.fromSaved);
        sfx.done(); return goStrip(cur.src, cur.bi, cur.fromSaved);
      }
      case 'say': { const pg = cur.src(cur.bi).pages[cur.pi]; return say(pg.text); }
      case 'read': save.read = !save.read; store(); el.classList.toggle('on', save.read); el.textContent = '🔊 READ: ' + (save.read ? 'ON' : 'OFF');
        if (save.read) { const pg = cur.src(cur.bi).pages[cur.pi]; if (pg.type === 'words') say(pg.text); } else if (window.MickleVoice) MickleVoice.cancel();
        return;
      case 'keep-book': return keepBook(cur.bi);
      case 'save-png': return savePicture(cur.src(cur.bi));
      case 'replay-book': { const k = cur.kept; goPage(cur.src, cur.bi, 0, cur.fromSaved); cur.kept = k; return; }
      case 'next-book': { const k = cur.kept; goPage(cur.src, cur.bi + 1, 0, false); cur.kept = k; return; }
      case 'end': return goEnd();
      case 'open-book': return openBook(el.dataset.id);
      case 'del-book':
        return confirmSheet('DELETE THIS BOOK?', 'It will be gone for good.', 'DELETE', 'KEEP IT', () => { shelf.remove(opened.id).then(goBooks); });
    }
  }
  screen.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el || el.disabled) return;
    act(el.dataset.act, el);
  });
  // The kept-books state rides along between reveal screens (show() replaces cur).
  const _goPage = goPage;
  goPage = function (src, bi, pi, fromSaved) { const k = cur.kept; _goPage(src, bi, pi, fromSaved); cur.kept = k; };
  const _goStrip = goStrip;
  goStrip = function (src, bi, fromSaved) { const k = cur.kept; _goStrip(src, bi, fromSaved); cur.kept = k; const b = screen.querySelector('[data-act="keep-book"]'); if (b && k && k[bi]) b.disabled = true; };

  // ---------- how to play ----------
  function howtoOpen() { return !howto.hidden; }
  function openHowto() { howto.hidden = false; setFocus(null); if (navmode()) setFocus(document.getElementById('btn-howto-close')); }
  function closeHowto() { howto.hidden = true; setFocus(null); if (navmode()) { const f = navEls()[0]; if (f) setFocus(f); } }
  document.getElementById('btn-howto-close').addEventListener('click', closeHowto);
  document.getElementById('btn-howto').addEventListener('click', () => { if (window.MickleMenu && MickleMenu.isOpen()) MickleMenu.close(); openHowto(); });

  // ---------- keyboard + controller navigation ----------
  let focused = null;
  function navmode() { return document.body.classList.contains('navmode'); }
  function setFocus(el) {
    if (focused) focused.classList.remove('foc');
    focused = el || null;
    if (focused) { focused.classList.add('foc'); try { focused.focus({ preventScroll: true }); } catch (e) { /* */ } }
  }
  function navRoot() { return howtoOpen() ? howto : sheetOpen() || screen; }
  function navEls() { return [...navRoot().querySelectorAll('.nav')].filter((b) => !b.disabled && b.offsetParent !== null); }
  function move(dx, dy) {
    document.body.classList.add('navmode');
    const els = navEls(); if (!els.length) return;
    if (!focused || !els.includes(focused)) return setFocus(els[0]);
    const r = focused.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    let best = null, bs = Infinity;
    for (const el of els) {
      if (el === focused) continue;
      const q = el.getBoundingClientRect(), ex = q.left + q.width / 2, ey = q.top + q.height / 2;
      const along = (ex - x) * dx + (ey - y) * dy, side = Math.abs((ex - x) * dy) + Math.abs((ey - y) * dx);
      if (along <= 4) continue;
      const sc = along + side * 2.2;
      if (sc < bs) { bs = sc; best = el; }
    }
    if (best) { setFocus(best); best.scrollIntoView && best.scrollIntoView({ block: 'nearest' }); }
  }
  function press() {
    document.body.classList.add('navmode');
    if (howtoOpen()) return closeHowto();
    if (!focused || !navRoot().contains(focused)) return setFocus(navEls()[0]);
    focused.click();
  }
  function back() {
    if (howtoOpen()) return closeHowto();
    const s = sheetOpen(); if (s) { s.remove(); return; }
    switch (cur.name) {
      case 'title': if (window.MickleMenu) MickleMenu.backToArcade(); return;
      case 'setup': case 'books': return goTitle();
      case 'pass': case 'write': case 'guess': return quitGame();
      case 'draw': return undo();
      case 'page': case 'strip': return act(cur.fromSaved ? 'books' : 'quit-reveal');
      case 'end': return goTitle();
    }
  }
  document.addEventListener('keydown', (e) => {
    if (window.MickleMenu && MickleMenu.isOpen()) return;
    const k = e.key;
    if (e.target && e.target.tagName === 'INPUT') return;
    if (cur.name === 'draw' && !howtoOpen() && !sheetOpen()) {
      if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'Z')) { e.preventDefault(); return undo(); }
      if (k === 'u' || k === 'U') return undo();
    }
    if (k === 'ArrowLeft') { e.preventDefault(); move(-1, 0); }
    else if (k === 'ArrowRight') { e.preventDefault(); move(1, 0); }
    else if (k === 'ArrowUp') { e.preventDefault(); move(0, -1); }
    else if (k === 'ArrowDown') { e.preventDefault(); move(0, 1); }
    else if (k === 'Enter' || k === ' ') { e.preventDefault(); press(); }
    else if (k === 'Escape' || k === 'Backspace') { e.preventDefault(); back(); }
  });
  document.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.isTrusted) { if (navmode()) { document.body.classList.remove('navmode'); setFocus(null); placeCursor(); } }
  }, true);

  // Controller: on the drawing page the left stick moves a brush ring and A draws; LB / RB pick a colour,
  // X changes tool, Y brush size, B undo, START done. Everywhere else D-pad / stick + A move round the buttons.
  function loop() {
    requestAnimationFrame(loop);
    if (!window.Pad360) return;
    Pad360.poll();
    if (window.MickleMenu && MickleMenu.isOpen()) return;
    const B = Pad360.BTN;
    if (cur.name === 'draw' && dcan && !howtoOpen() && !sheetOpen()) {
      const ax = Pad360.axis ? Pad360.axis(0) : Pad360.dx(), ay = Pad360.axis ? Pad360.axis(1) : Pad360.dy();
      const dx = Math.abs(ax) > 0.15 ? ax : (Pad360.down(B.LEFT) ? -1 : Pad360.down(B.RIGHT) ? 1 : 0);
      const dy = Math.abs(ay) > 0.15 ? ay : (Pad360.down(B.UP) ? -1 : Pad360.down(B.DOWN) ? 1 : 0);
      const moved = dx || dy || Pad360.pressed(B.A);
      if (moved && !navmode()) document.body.classList.add('navmode');
      D.cx = Math.max(0, Math.min(CW, D.cx + dx * 9)); D.cy = Math.max(0, Math.min(CH, D.cy + dy * 9));
      if (Pad360.pressed(B.A)) { if (strokeStart(D.cx, D.cy)) D.padDraw = true; }
      else if (Pad360.down(B.A) && D.padDraw && D.down) seg(D.cx, D.cy);
      if (Pad360.released(B.A)) { D.padDraw = false; D.down = false; }
      if (Pad360.pressed(B.LB) || Pad360.pressed(B.RB)) {
        const i = PALETTE.indexOf(D.color), step = Pad360.pressed(B.RB) ? 1 : -1;
        D.color = PALETTE[(i + step + PALETTE.length) % PALETTE.length]; if (D.tool === 'eraser') D.tool = 'pen'; refreshTools();
      }
      if (Pad360.pressed(B.X)) { const t = ['pen', 'eraser', 'fill']; D.tool = t[(t.indexOf(D.tool) + 1) % 3]; refreshTools(); }
      if (Pad360.pressed(B.Y)) { D.size = (D.size + 1) % SIZES.length; refreshTools(); }
      if (Pad360.pressed(B.B)) undo();
      if (Pad360.pressed(B.START)) submitDraw(false);
      if (moved) placeCursor();
      return;
    }
    const dx = Pad360.dxPressed(), dy = Pad360.dyPressed();
    if (dx || dy) move(dx, dy);
    if (Pad360.pressed(B.A) || Pad360.pressed(B.START)) press();
    if (Pad360.pressed(B.B)) back();
    if (Pad360.pressed(B.Y) && cur.name === 'title') openHowto();
  }
  requestAnimationFrame(loop);

  window.DoodlePhoneDebug = { get G() { return G; }, save, act, D, finishTurn, goPage, gameBook };
  goTitle();
})();
