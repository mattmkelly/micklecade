// DreamLens: a camera with silly mirrors, looks, stickers and time tricks. effects.js draws the picture,
// props.js the frames and stickers, movie.js makes the films. What you see is what gets saved.
// Photos are kept the moment they're taken and films when you say KEEP IT, both in the Gallery's storage on this
// device (shared/keep.js); nothing is sent anywhere. DREAMREEL hands them over through shared/handoff.js.
(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var stage = $('#stage'), view = $('#view'), video = $('#cam');
  var LOOKS = DreamFX.LOOKS, MIRRORS = DreamFX.MIRRORS, FRAMES = DreamProps.FRAMES, STICKERS = DreamProps.STICKERS;
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function byId(l, id) { for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i]; return l[0]; }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; if (tag === 'button') e.type = 'button'; return e; }

  var ICON = {
    looks: '<circle cx="12" cy="12" r="9"/><circle cx="8.5" cy="9.5" r="1"/><circle cx="14" cy="7.8" r="1"/><circle cx="16.8" cy="12.5" r="1"/><path d="M12 21c-2-2 1-3.5 0-5.500s-4-1-5 1"/>',
    mirrors: '<path d="M12 3v18"/><path d="M9 7L3 17h6z"/><path d="M15 7l6 10h-6z" fill="currentColor"/>',
    frames: '<rect x="3" y="4" width="18" height="16" rx="2"/><rect x="7" y="8" width="10" height="8" rx="1"/>',
    stickers: '<path d="M20 13V7a3 3 0 0 0-3-3H7a3 3 0 0 0-3 3v10a3 3 0 0 0 3 3h6z"/><path d="M20 13h-4a3 3 0 0 0-3 3v4"/><path d="M8.5 9v1M14 9v1"/>',
    dice: '<rect x="4" y="4" width="16" height="16" rx="4"/><g fill="currentColor"><circle cx="8.5" cy="8.5" r=".8"/><circle cx="15.5" cy="8.5" r=".8"/><circle cx="12" cy="12" r=".8"/><circle cx="8.5" cy="15.5" r=".8"/><circle cx="15.5" cy="15.5" r=".8"/></g>',
    tune: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/>',
    flip: '<path d="M4 9a8.5 8.5 0 0 1 15-1.5M20 15a8.5 8.5 0 0 1-15 1.5"/><path d="M19.5 3.5v4.5h-4.5M4.5 20.5V16H9"/>',
    gallery: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M4 17l5-5 4 4 3-3 4 4"/><circle cx="15.5" cy="8.8" r="1"/>',
    photo: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
    booth: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M4 9h16M4 15h16"/>',
    video: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10l5-3v10l-5-3"/>',
    slow: '<path d="M4 16a7 7 0 0 1 14 0z"/><path d="M18 14c0-3 3-3 3-1s-1.5 3-3 3M6.5 16v2.500M15 16v2.500M9 12l2-2 2 2"/>',
    lapse: '<circle cx="12" cy="13" r="8"/><path d="M12 8.500V13l3 2M9.5 2.500h5"/>',
    ping: '<path d="M3 8h15M14 4l4 4-4 4M21 16H6M10 12l-4 4 4 4"/>',
    back: '<path d="M11 6l-8 6 8 6zM21 6l-8 6 8 6z"/>',
    on: '<path d="M7 4l13 8-13 8z"/>',
    bin: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    tick: '<path d="M4 13l5 5L20 6"/>', save: '<path d="M12 4v11M7 11l5 5 5-5M4 20h16"/>', reel: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="7.5" r="1.6"/><circle cx="7.8" cy="14.5" r="1.6"/><circle cx="16.2" cy="14.5" r="1.6"/>',
    brush: '<path d="M20 4c-5 2-9 6-11 10l2 2c4-2 8-7 9-12z"/><path d="M8 15c-3 0-4 2-4 5 3 1 6 0 6-3"/>',
    left: '<path d="M15 5l-7 7 7 7"/>', right: '<path d="M9 5l7 7-7 7"/>', redo: '<path d="M4 12a8 8 0 1 0 2.6-5.900M4 4v5h5"/>'
  };
  function icon(n) { return '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICON[n] + '</svg>'; }

  // max: seconds of filming. how: what the film starts as; it can be changed afterwards
  var MODES = [
    { id: 'photo', name: 'PHOTO' },
    { id: 'booth', name: 'BOOTH', say: 'FOUR PHOTOS IN A ROW. GET READY TO POSE!' },
    { id: 'video', name: 'VIDEO', max: 120, how: { speed: 1, way: 'on' } },
    { id: 'slow', name: 'SLOW-MO', max: 12, how: { speed: 0.5, way: 'on' }, say: 'JUMP, SPLASH OR SHAKE YOUR HAIR!', time: true },
    { id: 'lapse', name: 'TIMELAPSE', max: 900, how: { speed: 1, way: 'on' }, say: 'KEEP THE TABLET STILL. SLOW THINGS GO FAST!', time: true },
    { id: 'ping', name: 'PING PONG', max: 4, how: { speed: 1, way: 'pingpong' }, say: 'IT PLAYS THERE AND BACK, THERE AND BACK', time: true },
    { id: 'back', name: 'BACKWARDS', max: 15, how: { speed: 1, way: 'back' }, say: 'DROP SOMETHING AND WATCH IT FLY UP!', time: true }
  ];
  var RATES = [5, 10, 30, 60];

  // ---------------------------------------------------------------- state
  var S = { look: 'none', mirror: 'none', frame: 'none', stickers: [], spot: [0.5, 0.5], pick: [0.85, 0.25, 0.2], tone: [0, 0, 0], zoom: 1,
    facing: 'user', timer: 0, unflip: false, mode: 'photo', rate: 10 };
  var ks = {};                                  // each effect remembers its own HOW MUCH
  try { var o = JSON.parse(localStorage.getItem('dreamLens.set')) || {}; ['facing', 'timer', 'unflip', 'rate'].forEach(function (k) { if (k in o) S[k] = o[k]; }); } catch (e) { /* first time */ }
  function remember() { try { localStorage.setItem('dreamLens.set', JSON.stringify({ facing: S.facing, timer: S.timer, unflip: S.unflip, rate: S.rate })); } catch (e) { /* */ } }
  function amount(e, v) { var k = e.id + (MIRRORS.indexOf(e) >= 0 ? '/m' : '/l'); if (v != null) ks[k] = v; return k in ks ? ks[k] : e.amount || 0; }
  function mode() { return byId(MODES, S.mode); }

  var state = 'idle';                          // idle, counting, rolling, looking
  function setState(s) {
    state = s;
    stage.classList.toggle('rolling', s === 'rolling'); stage.classList.toggle('counting', s === 'counting'); stage.classList.toggle('looking', s === 'looking');
  }
  var toastT = 0;
  function toast(t, ms) { var e = $('#toast'); e.textContent = t; e.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(function () { e.classList.remove('show'); }, ms || 2200); }

  var ac = null;
  function audio() {
    if (!ac) { var C = window.AudioContext || window.webkitAudioContext; if (C) try { ac = new C(); } catch (e) { /* silent */ } }
    if (ac && ac.state === 'suspended') ac.resume().catch(function () {});
    return ac;
  }
  document.addEventListener('pointerdown', audio, true);
  function beep(f, len, type) {
    if (!ac || ac.state !== 'running') return;
    var q = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
    q.type = type || 'sine'; q.frequency.value = f; g.gain.setValueAtTime(0.16, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
    q.connect(g); g.connect(ac.destination); q.start(t); q.stop(t + len);
  }
  function click() { beep(1700, 0.04, 'square'); setTimeout(function () { beep(900, 0.05, 'square'); }, 55); }

  // ---------------------------------------------------------------- the camera
  var fx = DreamFX.create(view), stream = null, starting = 0, asked = false, wanted = true, fresh = false, small = false;
  function note(text) { $('#note').hidden = !text; if (text) $('#note').firstElementChild.textContent = text; $('#shoot').style.visibility = $('#foot').style.visibility = $('#side').style.visibility = text ? 'hidden' : ''; }
  function start() {
    stop(); wanted = asked = true;
    if (!fx) { note("This browser can't draw the picture. Try Chrome, Edge or Firefox."); return; }
    var md = navigator.mediaDevices, my = ++starting;
    if (!md || !md.getUserMedia) { note("This browser can't use the camera."); return; }
    note('');
    var sound = { echoCancellation: true, noiseSuppression: true };
    var size = small ? { width: { ideal: 1280 }, height: { ideal: 720 } } : { width: { ideal: 1920 }, height: { ideal: 1080 } };
    var ask = function (v, a) { return md.getUserMedia({ video: v, audio: a }); }, refused = function (e) { return e && (e.name === 'NotAllowedError' || e.name === 'SecurityError'); };
    var pic = Object.assign({ facingMode: S.facing, frameRate: { ideal: S.mode === 'slow' ? 60 : 30 } }, size);
    // no microphone, or it isn't allowed: a camera without sound is still a camera
    ask(pic, sound).catch(function () { return ask(pic, false); })
      .catch(function (e) { if (refused(e)) throw e; return ask(true, false); })
      .then(function (st) {
        if (my !== starting || !wanted) { st.getTracks().forEach(function (t) { t.stop(); }); return; }
        stream = st; fresh = false;
        st.getVideoTracks()[0].addEventListener('ended', function () { if (stream === st) { if (state === 'rolling') finish(); stop(); if (!document.hidden) note('The camera stopped.'); } });
        video.srcObject = st;
        var p = video.play(); if (p) p.catch(function () {});
        if (fx) fx.forget();
        watch();
        if (tray === 'tune') openTray('tune', true);
      }, function (e) {
        if (my !== starting) return;
        var n = e && e.name;
        note(refused(e) ? 'The camera is switched off here. Ask a grown-up to allow the camera and microphone.'
          : n === 'NotFoundError' ? "Couldn't find a camera on this device." : 'Something else may be using the camera. Close it and try again.');
      });
  }
  function stop() {
    starting++;
    if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
    stream = null; fresh = false; video.srcObject = null;
  }
  $('#again').addEventListener('click', start);
  var lastTime = -1;
  function watch() {                          // tells us when the camera has a new picture
    if (!video.requestVideoFrameCallback) return;
    var st = stream;
    video.requestVideoFrameCallback(function next() { if (st !== stream) return; fresh = true; video.requestVideoFrameCallback(next); });
  }
  function hasNew() {
    if (!video.requestVideoFrameCallback) { if (video.currentTime === lastTime) return false; lastTime = video.currentTime; return true; }
    var f = fresh; fresh = false; return f;
  }

  // ---------------------------------------------------------------- the picture
  var Q = 720, tall = false, laid = false, over = document.createElement('canvas'), overDirty = true;
  function layout() {
    var w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    if (state !== 'rolling' && state !== 'counting') tall = h > w * 1.05;
    var up = h > w * 1.05, side = $('#side');
    stage.classList.toggle('tall', up);
    if (up !== (side.parentNode === $('#foot'))) { if (up) $('#foot').insertBefore(side, $('#rates')); else stage.insertBefore(side, $('#foot')); }
    stage.style.setProperty('--u', (h > w * 1.05 ? Math.min(w / 66, h / 120) : Math.min(h / 100, w / 150)) + 'px');
    if (state !== 'rolling' && state !== 'counting') resize();
    var a = view.width / view.height, W = Math.min(w, h * a);
    view.style.width = Math.round(W) + 'px'; view.style.height = Math.round(W / a) + 'px';
  }
  function resize() {
    var L = Math.round(Q * 16 / 9 / 2) * 2, w = tall ? Q : L, h = tall ? L : Q;
    if (view.width !== w || view.height !== h) { view.width = w; view.height = h; overDirty = true; }
  }
  function drawOver(w, h) {
    laid = S.frame !== 'none' || S.stickers.length > 0;
    if (!laid || !fx) return;
    over.width = w; over.height = h;
    var x = over.getContext('2d'), m = Math.min(w, h);
    x.save(); byId(FRAMES, S.frame).draw(x, w, h); x.restore();
    S.stickers.forEach(function (s) { DreamProps.sticker(x, s.id, s.x * w, s.y * h, s.size * m, s.turn); });
    fx.overlay(over);
  }
  function crop(A) {
    var va = (video.videoWidth || 16) / (video.videoHeight || 9), sx = Math.min(1, A / va) / S.zoom, sy = Math.min(1, va / A) / S.zoom;
    var set = stream && stream.getVideoTracks()[0].getSettings ? stream.getVideoTracks()[0].getSettings().facingMode : '';
    if ((set || S.facing) !== 'environment' && !S.unflip) sx = -sx;       // selfies like a mirror
    return [sx, -sy, 0.5 - sx / 2, 0.5 + sy / 2];
  }
  function params(look, mirror) {
    var l = byId(LOOKS, look || S.look), m = byId(MIRRORS, mirror || S.mirror), A = view.width / view.height;
    return { look: l.id, mirror: m.id, k: amount(l), kw: amount(m), spot: S.spot, pick: S.pick, tone: S.tone, time: performance.now() / 1000, crop: crop(A), aspect: A };
  }
  function paint() { fx.draw(params(), laid); }

  // ---------------------------------------------------------------- every frame
  var slowness = 0, seen = 0, lastPaint = 0, tileAt = 0, lastTile = 0;
  function loop(now) {
    requestAnimationFrame(loop);
    pad();
    if (wanted && !stream && !asked && !document.hidden && !MickleGallery.isOpen()) start();
    if (!stream || !fx || fx.lost || video.readyState < 2) return;
    if (fx.fresh) { fx.fresh = false; overDirty = true; }
    if (state === 'looking') return;
    var got = hasNew();
    // the silly effects move by themselves, but never faster than the camera needs
    if (!got && now - lastPaint < 30) return;
    if (got) fx.frame(video);
    var p = params();
    if (got && p.mirror === 'jelly') fx.remember(p);
    if (overDirty) { overDirty = false; drawOver(view.width, view.height); }
    if (tray && tiles.length && state === 'idle' && now - lastTile > 70) { lastTile = now; nextTile(); }
    fx.draw(p, laid);
    if (state === 'rolling') rolling(now, got, p);
    // too slow? A slightly smaller picture helps a lot
    var gap = now - lastPaint; lastPaint = now;
    if (state === 'idle' && gap < 400) {
      slowness += (gap - slowness) * 0.05; seen++;
      if (seen > 90 && slowness > 48) { seen = 0; slowness = 0; if (Q > 540) { Q = 540; layout(); } else if (!small) { small = true; start(); } }
    }
  }

  // ---------------------------------------------------------------- filming
  var best = null, film = null, plain = null, mic = null, t0 = 0, tLast = 0, tFrame = 0, busy = false, lock = null, discard = false;
  DreamMovie.ready().then(function (b) { best = b; buildModes(); });
  function shutter() {
    audio();
    if (busy || !stream || video.readyState < 2) return;
    if (state === 'counting') { stopCount(); return; }
    if (state === 'rolling') { finish(); return; }
    if (state !== 'idle') return;
    openTray(null);
    var n = S.mode === 'booth' ? 3 : S.timer;
    count(n, S.mode === 'photo' ? snap : S.mode === 'booth' ? booth : roll);
  }
  var countT = 0;
  function stopCount() { clearTimeout(countT); $('#count').textContent = ''; setState('idle'); boothShots = null; }
  function count(n, then) {
    if (!n) { setState('idle'); then(); return; }
    setState('counting');
    (function tick() {
      if (n === 0) { $('#count').textContent = ''; then(); return; }
      $('#count').textContent = n; beep(n === 1 ? 980 : 660, 0.1); n--;
      countT = setTimeout(tick, S.mode === 'booth' && boothShots ? 700 : 900);
    })();
  }
  function roll() {
    var m = mode();
    layout();
    mic = null; film = plain = null; discard = false;
    var hear = stream.getAudioTracks().length && S.mode !== 'lapse' && ac;
    try {
      if (best) film = DreamMovie.film(view.width, view.height, {}, best);
      else plain = DreamMovie.simple(view, stream);
    } catch (e) { film = null; }
    if (!film && !plain) { setState('idle'); toast("THIS BROWSER CAN'T MAKE FILMS", 3500); return; }
    if (film && hear) try { mic = DreamMovie.mic(ac, new MediaStream(stream.getAudioTracks())); } catch (e) { mic = null; }
    if (navigator.wakeLock) navigator.wakeLock.request('screen').then(function (l) { if (state === 'rolling') lock = l; else l.release(); }).catch(function () {});
    busy = true;
    // the microphone needs a moment, and the beep shouldn't be in the film
    beep(1046, 0.1);
    Promise.all([mic ? mic.set : 0, new Promise(function (ok) { setTimeout(ok, 160); })]).then(function () {
      busy = false;
      if (!stream) { if (mic) mic.stop(); mic = film = plain = null; setState('idle'); return; }
      if (mic) mic.clear();
      t0 = performance.now(); tLast = -1; tFrame = 0;
      setState('rolling');
      $('#shutter').classList.add('roll'); $('#clock').hidden = false; $('#shutter').setAttribute('aria-label', 'Stop'); clock(0, m);
    });
  }
  function clock(t, m) {
    var f = function (s) { return Math.floor(s / 60) + ':' + ('0' + Math.floor(s % 60)).slice(-2); };
    var c = S.mode === 'lapse' ? f(t) + '  →  ' + (t / S.rate).toFixed(1) + 's' : f(t);
    if ($('#clock').textContent !== c) $('#clock').textContent = c;
    $('#shutter .fill').style.strokeDasharray = (289 * Math.min(1, t / m.max)) + ' 400';
  }
  function rolling(now, got, p) {
    var m = mode(), t = (now - t0) / 1000;
    if (t < 0) return;
    clock(t, m);
    if (film) {
      if (film.failed) { finish(); return; }
      if (S.mode === 'lapse') {
        // one picture now and then; in the film they follow each other 30 a second
        if (t >= tFrame * S.rate / 30) { while (tFrame * S.rate / 30 <= t) tFrame++; film.frame(view, film.count / 30); }
      } else if (got && !film.busy && t > tLast + 0.012) {
        // slow motion: a picture halfway between each two makes it glide instead of stutter
        if (S.mode === 'slow' && p.look !== 'ghosts' && t - tLast > 0.024) {
          fx.keep();
          if (tLast >= 0) { fx.halfway(); film.frame(view, (t + tLast) / 2); fx.again(); }
          film.frame(view, t); fx.turn();
        } else film.frame(view, t);
        tLast = t;
      }
    }
    if (t >= m.max) finish();
  }
  function endRoll() {
    $('#shutter').classList.remove('roll'); $('#clock').hidden = true; $('#shutter .fill').style.strokeDasharray = '0 400';
    if (lock) { lock.release().catch(function () {}); lock = null; }
    shutterLook();
  }
  function finish() {
    if (state !== 'rolling' || busy) return;
    busy = true;
    var m = mode(), t = (performance.now() - t0) / 1000, sound = mic ? mic.stop() : null, f = film, r = plain, n = S.mode === 'lapse' ? (f ? f.count / 30 : 0) : t;
    if (fx && !fx.lost && stream) paint();
    var poster = still(640);
    mic = film = plain = null;
    endRoll(); setState('idle'); beep(784, 0.12);
    (f ? f.stop(n).then(function (made) { made.sound = sound; return { film: made, how: Object.assign({ voice: 'normal' }, m.how) }; }) : r.stop().then(function (b) { return { blob: b }; })).then(function (it) {
      busy = false;
      if (discard) return;
      roll_.forEach(function (o) { o.film = null; });         // only the newest can still be changed: films are big
      it.kind = 'video'; it.at = Date.now(); it.poster = poster;
      roll_.push(it);
      look(roll_.length - 1);
    }, function () { busy = false; toast("THAT DIDN'T WORK. TRY AGAIN!", 3000); });
  }
  function still(w) {
    var c = document.createElement('canvas'), k = Math.min(1, w / view.width);
    c.width = Math.round(view.width * k); c.height = Math.round(view.height * k);
    c.getContext('2d').drawImage(view, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.85);
  }

  // ---------------------------------------------------------------- photos
  // drawn once more as big as the camera's own picture, stickers and all
  function shot() {
    var A = view.width / view.height, vw = video.videoWidth, vh = video.videoHeight, w0 = view.width, h0 = view.height;
    var h = Math.min(Math.round(Math.min(vh, vw / A) / S.zoom), fx.max, A > 1 ? 1080 : 1920);
    var c = document.createElement('canvas');
    if (h > h0 && S.look !== 'ghosts') { view.height = h; view.width = Math.round(h * A); }
    drawOver(view.width, view.height); paint();
    c.width = view.width; c.height = view.height; c.getContext('2d').drawImage(view, 0, 0);
    if (view.width !== w0) { view.width = w0; view.height = h0; }
    overDirty = true;
    return c;
  }
  function flash() { var f = $('#flash'); f.classList.add('on'); setTimeout(function () { f.classList.remove('on'); }, 70); click(); }
  function snap() { var c = shot(); flash(); setState('idle'); keepPhoto(c); }
  var coming = 0, openIt = false;               // photos still being made into files; the last one was tapped already
  function keepPhoto(c) {
    var it = { kind: 'photo', at: Date.now(), poster: thumb(c) };
    coming++; showLast(true, it);
    c.toBlob(function (b) {
      coming--;
      if (!b) { showLast(); toast("THAT DIDN'T WORK. TRY AGAIN!"); return; }
      it.blob = b; it.url = URL.createObjectURL(b);
      roll_.push(it); showLast();
      keep(it);
      if (openIt) { openIt = false; if (state === 'idle') look(roll_.length - 1); }
    }, 'image/jpeg', 0.93);
  }
  function thumb(c) { var t = document.createElement('canvas'), k = 320 / c.width; t.width = 320; t.height = Math.round(c.height * k); t.getContext('2d').drawImage(c, 0, 0, t.width, t.height); return t.toDataURL('image/jpeg', 0.8); }
  var boothShots = null;
  function booth() {
    if (!boothShots) boothShots = [];
    boothShots.push(shot()); flash();
    if (boothShots.length < 4) { countT = setTimeout(function () { count(3, booth); }, 500); setState('counting'); return; }
    var l = boothShots, w = l[0].width, h = l[0].height, k = 960 / Math.max(w, h), W = Math.round(w * k), H = Math.round(h * k), g = 28, c = document.createElement('canvas');
    boothShots = null;
    c.width = W * 2 + g * 3; c.height = H * 2 + g * 3 + 90;
    var x = c.getContext('2d'), grad = x.createLinearGradient(0, 0, c.width, c.height);
    ['#ff7ad9', '#a98bff', '#4fd8ff'].forEach(function (q, i) { grad.addColorStop(i / 2, q); });
    x.fillStyle = grad; x.fillRect(0, 0, c.width, c.height);
    l.forEach(function (s, i) { var px = g + (i % 2) * (W + g), py = g + (i > 1 ? H + g : 0); x.save(); x.beginPath(); x.roundRect(px, py, W, H, 18); x.clip(); x.drawImage(s, px, py, W, H); x.restore(); });
    x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = 'bold 50px "Trebuchet MS", sans-serif';
    x.fillText('★ ' + new Date().toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' }) + ' ★', c.width / 2, c.height - 58);
    setState('idle'); keepPhoto(c);
  }

  // ---------------------------------------------------------------- what you made: kept in the Gallery's storage
  var roll_ = [], at = -1, made = 0;
  var photos = MickleKeep.open('dreamLens.photos', { picture: function (e) { return e.img; } });
  var films = MickleKeep.open('saved.files', { picture: function (e) { return e.img; } });
  function nameOf(it) { return 'dreamlens-' + it.at + '.' + (it.kind === 'photo' ? 'jpg' : /mp4/.test(it.blob.type) ? 'mp4' : 'webm'); }
  function dataUrl(b) { return new Promise(function (ok, fail) { var r = new FileReader(); r.onload = function () { ok(r.result); }; r.onerror = fail; r.readAsDataURL(b); }); }
  // -> promise: true once it's stored
  function keep(it) {
    if (it.keeping) return it.keeping;
    var blob = it.blob, entry = function (img) {
      var e = it.kind === 'photo' ? { at: it.at, img: img } : { at: it.at, name: nameOf(it), home: 'DREAMLENS', type: blob.type, file: blob, img: it.poster };
      if (it.id) e.id = it.id;
      return (it.kind === 'photo' ? photos : films).save(e);
    };
    it.keeping = (it.kind === 'photo' ? dataUrl(blob).then(entry) : entry()).then(function (r) {
      if (!r) throw new Error('no room');
      it.id = r.id; return true;
    }).catch(function () { it.keeping = null; toast("NO ROOM LEFT TO KEEP IT. DELETE SOME OLD ONES IN THE GALLERY", 5000); return false; });
    return it.keeping;
  }
  function showLast(pop, now) {
    var l = $('#last'), it = now || roll_[roll_.length - 1];
    l.classList.toggle('has', !!it); l.style.backgroundImage = it ? 'url(' + it.poster + ')' : '';
    if (pop) { l.classList.remove('pop'); void l.offsetWidth; l.classList.add('pop'); }
  }
  $('#last').innerHTML = icon('gallery') + '<span>GALLERY</span>';
  $('#last').addEventListener('click', function () { if (busy) return; if (coming) openIt = true; else if (roll_.length) look(roll_.length - 1); else MickleGallery.open(); });

  // ---------------------------------------------------------------- looking at it
  var SPEEDS = [[0.25, 'SUPER SLOW'], [0.5, 'SLOW'], [1, 'NORMAL'], [2, 'FAST'], [4, 'SUPER FAST']];
  var WAYS = [['on', 'FORWARD', 'on'], ['back', 'BACKWARDS', 'back'], ['pingpong', 'PING PONG', 'ping']];
  var VOICES = [['normal', 'MY VOICE'], ['squeaky', 'SQUEAKY'], ['giant', 'GIANT'], ['robot', 'ROBOT'], ['echo', 'ECHO'], ['off', 'NO SOUND']];
  function clearPic() {
    made++;
    document.querySelectorAll('#pic img, #pic video').forEach(function (e) { if (e.pause) { e.pause(); e.removeAttribute('src'); e.load(); } e.remove(); });
    $('#wait').hidden = true;
  }
  function look(n) {
    at = n; openTray(null); setState('looking'); $('#look').hidden = false; clearPic();
    var it = roll_[n];
    $('#older').hidden = n <= 0 || !it.id; $('#newer').hidden = n >= roll_.length - 1;
    knobs(it); acts(it);
    if (it.kind === 'photo') { var im = el('img'); im.alt = 'Your photo'; im.src = it.url; $('#pic').append(im); return; }
    if (it.blob) play(it); else make(it);
  }
  function play(it) {
    if (!it.url) it.url = URL.createObjectURL(it.blob);
    var old = $('#pic video'), v = el('video');
    v.loop = true; v.playsInline = true; v.setAttribute('aria-label', 'Your film'); v.src = it.url;
    v.addEventListener('click', function () { if (v.paused) v.play(); else v.pause(); });
    $('#pic').append(v);
    var p = v.play(); if (p) p.catch(function () { v.muted = true; v.play().catch(function () {}); });
    if (old) { old.pause(); old.removeAttribute('src'); old.load(); old.remove(); }
  }
  // speed, way or voice changed: put the film together again. The old one plays until the new one's there
  function make(it) {
    var my = ++made, slow = setTimeout(function () { if (my === made) $('#wait').hidden = false; }, 250);
    it.making = true; acts(it);
    DreamMovie.make(it.film, it.how).then(function (b) {
      clearTimeout(slow);
      if (my !== made) return;
      $('#wait').hidden = true; it.making = false;
      if (it.url) URL.revokeObjectURL(it.url);
      it.blob = b; it.url = ''; it.keeping = null;
      play(it); acts(it);
    }, function (e) {
      clearTimeout(slow); console.error(e);
      if (my !== made) return;
      $('#wait').hidden = true; it.making = false; acts(it); toast("THAT DIDN'T WORK. TRY ANOTHER ONE", 3000);
    });
  }
  function knobs(it) {
    var k = $('#knobs'); k.textContent = '';
    if (!it.film) return;
    var row = function (label, list, key) {
      var c = el('div', 'chips'); c.setAttribute('role', 'group'); c.setAttribute('aria-label', label);
      list.forEach(function (v) {
        var b = el('button', 'chip' + (it.how[key] === v[0] ? ' on' : ''));
        b.innerHTML = v[2] ? icon(v[2]) : ''; b.append(v[1]); b.setAttribute('aria-pressed', it.how[key] === v[0]);
        b.addEventListener('click', function () { if (it.how[key] === v[0]) return; it.how[key] = v[0]; beep(880, 0.05); knobs(it); make(it); });
        c.append(b);
      });
      k.append(c);
    };
    row('Speed', SPEEDS, 'speed');
    if (it.film.whole) row('Which way', WAYS, 'way');
    if (it.film.sound) row('Voice', VOICES, 'voice');
  }
  function act(ic, text, cls, fn, off) { var b = el('button', 'act ' + cls); b.innerHTML = icon(ic); b.append(text); b.disabled = !!off; b.addEventListener('click', fn); return b; }
  function acts(it) {
    var a = $('#acts'), isNew = it.kind === 'video' && !it.id, dirty = it.kind === 'video' && !it.keeping, off = !!it.making || !it.blob;
    a.textContent = '';
    if (isNew) a.append(act('redo', 'TRY AGAIN', 'bad', function () { drop(it); shut(); }));
    else a.append(act('bin', 'DELETE', 'bad', function () { ask('Delete this one for good?', [['KEEP IT', ''], ['DELETE IT', 'bad', function () { gone(it); }]]); }));
    a.append(act('save', 'SAVE TO DEVICE', '', function () { save(it); }, off));
    a.append(act('brush', it.kind === 'photo' ? 'PAINT ON IT' : 'PAINT THIS PICTURE', 'art', function () { canvas(it); }, off));
    a.append(act('reel', 'DREAMREEL', 'reel', function () { reel(it); }, off));
    if (!dirty) a.append(act('gallery', 'GALLERY', '', function () { MickleGallery.open(); }));
    a.append(dirty ? act('tick', 'KEEP IT', 'good', function () { off = true; keep(it).then(function (ok) { if (ok) { toast("IT'S IN THE GALLERY!"); shut(); showLast(true); } }); }, off)
      : act('photo', 'CAMERA', 'good', shut));
  }
  function shut() { clearPic(); $('#look').hidden = true; setState('idle'); showLast(); layout(); }
  function drop(it) { made++; if (it.url) URL.revokeObjectURL(it.url); roll_.splice(roll_.indexOf(it), 1); }
  function gone(it) {
    (it.keeping || Promise.resolve(true)).then(function () { return it.id ? (it.kind === 'photo' ? photos : films).remove(it.id) : true; }).then(function (ok) {
      if (!ok) { toast("IT WOULDN'T DELETE. TRY AGAIN"); return; }
      drop(it);
      if (roll_.length) look(Math.min(at, roll_.length - 1)); else shut();
    });
  }
  $('#older').innerHTML = icon('left'); $('#newer').innerHTML = icon('right');
  $('#older').addEventListener('click', function () { look(at - 1); });
  $('#newer').addEventListener('click', function () { look(at + 1); });
  function ask(text, list) {
    var a = $('#ask'), c = a.querySelector('.chips');
    a.firstElementChild.firstElementChild.textContent = text; c.textContent = '';
    list.forEach(function (l) { var b = el('button', 'act ' + l[1], l[0]); b.addEventListener('click', function () { a.hidden = true; if (l[2]) l[2](); }); c.append(b); });
    a.hidden = false; c.firstElementChild.focus({ preventScroll: true });
  }
  // iPhones and iPads: the share sheet puts it in Photos; a download would be lost in Files
  var IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  function save(it) {
    var name = nameOf(it), f = new File([it.blob], name, { type: it.blob.type });
    keep(it).then(function () { if (state === 'looking' && roll_[at] === it) { acts(it); } });
    if (IOS && navigator.canShare && navigator.canShare({ files: [f] })) { navigator.share({ files: [f] }).catch(function () {}); return; }
    var a = el('a'), u = URL.createObjectURL(it.blob); a.href = u; a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(u); }, 60000);
    if (!window.MickleNative) toast('SAVED AS ' + name.toUpperCase(), 3500);
  }
  function reel(it) {
    var all = roll_.filter(function (o) { return o.blob; });
    if (all.length < 2) { send([it]); return; }
    ask('Put it in your DreamReel movie?', [['JUST THIS ONE', 'reel', function () { send([it]); }], ['ALL ' + all.length + ' I MADE', 'reel', function () { send(all); }], ['NOT NOW', '']]);
  }
  // DreamCanvas gets a copy: the photo, or the picture the film is showing right now (a tap on the film stops it)
  function canvas(it) {
    if (busy) return;
    var v = $('#pic video'), pic;
    if (it.kind === 'photo') pic = dataUrl(it.blob);
    else {
      if (!v || v.readyState < 2) return;
      v.pause();
      var c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d').drawImage(v, 0, 0);
      pic = Promise.resolve(c.toDataURL('image/jpeg', 0.93));
    }
    busy = true; toast('OPENING DREAMCANVAS...', 20000);
    Promise.all([pic, keep(it)]).then(function (r) {
      if (!r[1]) { busy = false; return; }                      // it says so itself; stay here, so nothing is lost
      var top = null;
      try { top = window.top.MickleGallery; } catch (e) { /* someone else's page is on top */ }
      if (window.top !== window && top) { stop(); wanted = false; top.paint(window, r[0]); return; }
      try { sessionStorage.setItem('dreamCanvas.handed', r[0]); } catch (e) { busy = false; toast('THIS ONE IS TOO BIG TO SEND', 3000); return; }
      stop(); wanted = false;
      location.replace('../dreamcanvas/index.html?picture=handed');
    }, function () { busy = false; toast("THAT DIDN'T WORK. TRY AGAIN!", 3000); });
  }
  function send(list) {
    if (busy) return;
    busy = true; toast('OPENING DREAMREEL...', 20000);
    // kept here first, so nothing is lost whatever happens over there
    Promise.all(list.map(keep)).then(function (ok) { if (ok.indexOf(false) >= 0) throw new Error('not kept'); return MickleHandoff.give(list.map(function (o) { return { blob: o.blob, name: nameOf(o) }; })); }).then(function () {
      stop(); wanted = false;
      location.replace('../dreamreel/index.html?from=dreamlens');
    }, function () { busy = false; toast("NO ROOM TO SEND IT OVER", 3500); });
  }

  // ---------------------------------------------------------------- buttons
  var SIDE = [['looks', 'LOOKS'], ['mirrors', 'MIRRORS'], ['frames', 'FRAMES'], ['stickers', 'STICKERS'], ['dice', 'SURPRISE'], ['tune', 'MORE']], sideBtn = {};
  SIDE.forEach(function (s) {
    var b = el('button', 'round'); b.innerHTML = icon(s[0]) + '<span>' + s[1] + '</span>';
    b.addEventListener('click', function () { if (s[0] === 'dice') surprise(); else openTray(tray === s[0] ? null : s[0]); });
    sideBtn[s[0]] = b; $('#side').append(b);
  });
  $('#flip').innerHTML = icon('flip') + '<span>FLIP</span>';
  $('#flip').addEventListener('click', function () { if (busy || state !== 'idle') return; S.facing = S.facing === 'user' ? 'environment' : 'user'; remember(); start(); });
  $('#bin').innerHTML = icon('bin');
  $('#shutter').addEventListener('click', shutter);
  function shutterLook() {
    var s = $('#shutter'), m = mode();
    s.classList.toggle('film', !!m.max); s.querySelector('b').innerHTML = icon(m.id); s.setAttribute('aria-label', m.max ? 'Film' : 'Take a photo');
  }
  function buildModes() {
    var box = $('#modes'); box.textContent = '';
    MODES.filter(function (m) { return !m.time || best; }).forEach(function (m) {
      var b = el('button', m.id === S.mode ? 'on' : ''); b.innerHTML = icon(m.id); b.append(m.name);
      b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', m.id === S.mode);
      b.addEventListener('click', function () {
        var was = S.mode; S.mode = m.id;
        if (m.say && was !== m.id) toast(m.say, 3200);
        if ((was === 'slow') !== (m.id === 'slow') && stream) stream.getVideoTracks()[0].applyConstraints({ width: { ideal: small ? 1280 : 1920 }, height: { ideal: small ? 720 : 1080 }, frameRate: { ideal: m.id === 'slow' ? 60 : 30 } }).catch(function () {});
        buildModes();
      });
      box.append(b);
      if (m.id === S.mode) setTimeout(function () { box.scrollLeft = b.offsetLeft - (box.clientWidth - b.offsetWidth) / 2 - box.offsetLeft; box.showArrows(); });
    });
    shutterLook(); buildRates();
  }
  function buildRates() {
    var r = $('#rates'); r.hidden = S.mode !== 'lapse'; r.textContent = '';
    r.append('HOW FAST?');
    RATES.forEach(function (n) { var b = el('button', 'chip' + (n === S.rate ? ' on' : ''), n + '×'); b.addEventListener('click', function () { S.rate = n; remember(); buildRates(); }); r.append(b); });
  }
  function marks() {
    sideBtn.looks.classList.toggle('on', S.look !== 'none'); sideBtn.mirrors.classList.toggle('on', S.mirror !== 'none');
    sideBtn.frames.classList.toggle('on', S.frame !== 'none'); sideBtn.stickers.classList.toggle('on', S.stickers.length > 0);
    sideBtn.tune.classList.toggle('on', S.zoom > 1 || S.tone.some(Boolean));
  }

  // A row that's wider than the screen: fingers swipe it, a mouse can use the wheel, drag it, or press the arrows at its ends
  function row(strip) {
    var box = el('div', 'row'), arrows = [-1, 1].map(function (d) {
      var b = el('button', 'more ' + (d < 0 ? 'l' : 'r')); b.innerHTML = icon(d < 0 ? 'left' : 'right'); b.setAttribute('aria-label', d < 0 ? 'Go back' : 'See more');
      b.addEventListener('click', function () { strip.scrollBy({ left: d * strip.clientWidth * 0.75, behavior: 'smooth' }); });
      return b;
    });
    var show = function () {
      var max = strip.scrollWidth - strip.clientWidth;
      arrows[0].hidden = strip.scrollLeft < 4; arrows[1].hidden = strip.scrollLeft > max - 4;
    };
    strip.addEventListener('scroll', show); new ResizeObserver(show).observe(strip); strip.showArrows = show;
    strip.addEventListener('wheel', function (e) {
      if (e.ctrlKey || strip.scrollWidth <= strip.clientWidth) return;
      e.preventDefault();
      strip.scrollLeft += (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? strip.clientWidth : 1);
    }, { passive: false });
    var from = null, dragged = false;
    strip.addEventListener('pointerdown', function (e) { dragged = false; from = e.pointerType === 'mouse' && e.button === 0 ? { x: e.clientX, at: strip.scrollLeft } : null; });
    strip.addEventListener('pointermove', function (e) {
      if (!from) return;
      if (!e.buttons) { from = null; return; }
      if (!dragged && Math.abs(e.clientX - from.x) > 6) { dragged = true; strip.setPointerCapture(e.pointerId); }
      if (dragged) strip.scrollLeft = from.at + from.x - e.clientX;
    });
    strip.addEventListener('pointerup', function () { from = null; }); strip.addEventListener('pointercancel', function () { from = null; });
    strip.addEventListener('click', function (e) { if (dragged && e.detail) { e.stopPropagation(); e.preventDefault(); } dragged = false; }, true);   // that was a drag, not a choice
    if (strip.parentNode) strip.parentNode.insertBefore(box, strip);
    box.append(strip, arrows[0], arrows[1]);
    return box;
  }

  // ---------------------------------------------------------------- the trays
  var tray = null, tiles = [], picked = null;    // picked: the sticker the slider and pinching work on
  function slider(label, min, max, v, set) {
    var d = el('label', 'slide'), i = el('input'); d.append(el('span', '', label), i);
    i.type = 'range'; i.min = min; i.max = max; i.step = (max - min) / 100; i.value = v;
    i.addEventListener('input', function () { set(+i.value); });
    return d;
  }
  function openTray(name, again) {
    var scroll = again && $('#tiles') ? $('#tiles').scrollLeft : null;
    tray = name; tiles = [];
    Object.keys(sideBtn).forEach(function (k) { sideBtn[k].classList.toggle('open', k === name); });
    var t = $('#tray'); t.textContent = ''; t.hidden = !name;
    if (!name) return;
    if (name === 'tune') { tuneTray(t); return; }
    var strip = el('div', 'strip'); strip.id = 'tiles';
    var tile = function (id, label, on, cls, pick) {
      var b = el('button', 'tile' + (on ? ' on' : '') + (cls || '')), c = el('canvas'); c.width = cls ? 96 : 160; c.height = cls ? 96 : 100;
      b.append(c); if (!cls) b.append(el('span', '', label)); else b.setAttribute('aria-label', label);
      b.setAttribute('aria-pressed', !!on); b.addEventListener('click', function () { pick(); });
      strip.append(b); return { id: id, el: b, x: c.getContext('2d') };
    };
    if (name === 'looks' || name === 'mirrors') {
      var isL = name === 'looks', list = isL ? LOOKS : MIRRORS, cur = byId(list, isL ? S.look : S.mirror);
      if (cur.amount != null) t.append(slider('HOW MUCH', 0, 1, amount(cur), function (v) { amount(cur, v); }));
      tiles = list.map(function (e) { return tile(e.id, e.name, e === cur, '', function () { choose(isL ? 'look' : 'mirror', e.id); openTray(name, true); }); });
    } else if (name === 'frames') {
      FRAMES.forEach(function (f) {
        var q = tile(f.id, f.name, f.id === S.frame, '', function () { choose('frame', f.id); openTray(name, true); });
        q.x.fillStyle = '#7d6fb8'; q.x.fillRect(0, 0, 160, 100); f.draw(q.x, 160, 100);
      });
    } else {
      if (picked && S.stickers.indexOf(picked) >= 0) t.append(slider('SIZE', 0.08, 1, picked.size, function (v) { if (picked) picked.size = v; overDirty = true; }));
      if (S.stickers.length) { var w = tile('', 'Take all stickers off', false, ' small', function () { S.stickers = []; picked = null; overDirty = true; marks(); openTray(name, true); }); w.x.strokeStyle = '#ff7d96'; w.x.lineWidth = 9; w.x.lineCap = 'round'; w.x.beginPath(); w.x.moveTo(30, 30); w.x.lineTo(66, 66); w.x.moveTo(66, 30); w.x.lineTo(30, 66); w.x.stroke(); }
      STICKERS.forEach(function (s) {
        var q = tile(s.id, s.name, false, ' small', function () {
          if (S.stickers.length >= 20) { toast("THAT'S A LOT OF STICKERS!"); return; }
          var n = S.stickers.length % 5; picked = { id: s.id, x: 0.5 + (n % 2 ? 0.06 : -0.06) * Math.ceil(n / 2), y: 0.36 + n * 0.03, size: 0.32, turn: 0 };
          S.stickers.push(picked); overDirty = true; beep(1200, 0.05); marks(); openTray(name, true);
          if (S.stickers.length === 1) toast('DRAG IT WHERE YOU WANT IT');
        });
        DreamProps.sticker(q.x, s.id, 48, 48, 78, 0);
      });
    }
    t.append(row(strip));
    if (scroll != null) strip.scrollLeft = scroll;
    else { var on = strip.querySelector('.on'); if (on) strip.scrollLeft = on.offsetLeft - strip.offsetLeft - strip.clientWidth / 2 + on.offsetWidth / 2; }
    strip.showArrows();
  }
  function tuneTray(t) {
    var g = el('div'); g.id = 'tune';
    g.append(slider('BRIGHT', -1, 1, S.tone[0], function (v) { S.tone[0] = v; marks(); }), slider('COLOR', -1, 1, S.tone[1], function (v) { S.tone[1] = v; marks(); }),
      slider('WARM', -1, 1, S.tone[2], function (v) { S.tone[2] = v; marks(); }), slider('ZOOM', 1, 4, S.zoom, function (v) { S.zoom = v; marks(); }));
    var c = el('div', 'chips'), chip = function (text, on, fn) { var b = el('button', 'chip' + (on ? ' on' : ''), text); b.setAttribute('aria-pressed', !!on); b.addEventListener('click', function () { fn(); openTray('tune', true); }); c.append(b); };
    [0, 3, 10].forEach(function (n) { chip(n ? 'TIMER ' + n : 'NO TIMER', S.timer === n, function () { S.timer = n; remember(); }); });
    chip('MIRROR SELFIES', !S.unflip, function () { S.unflip = !S.unflip; remember(); });
    var tr = stream && stream.getVideoTracks()[0], cap = tr && tr.getCapabilities ? tr.getCapabilities() : {};
    if (cap.torch) { var lit = tr.getSettings().torch; chip('LIGHT', lit, function () { tr.applyConstraints({ advanced: [{ torch: !lit }] }).then(function () { if (tray === 'tune') openTray('tune', true); }).catch(function () {}); }); }
    chip('START FRESH', false, function () { S.look = S.mirror = S.frame = 'none'; S.stickers = []; picked = null; S.tone = [0, 0, 0]; S.zoom = 1; S.spot = [0.5, 0.5]; ks = {}; overDirty = true; marks(); });
    t.append(g, c);
  }
  // the little live pictures on the buttons: one at a time, only those on screen
  function nextTile() {
    var box = $('#tiles').getBoundingClientRect(), W = 160, H = 100;
    for (var i = 0; i < tiles.length; i++) {
      tileAt = (tileAt + 1) % tiles.length;
      var t = tiles[tileAt], r = t.el.getBoundingClientRect();
      if (r.right < box.left || r.left > box.right) continue;
      var p = tray === 'looks' ? params(t.id, 'none') : params('none', t.id);
      if (t.id === 'jelly') { if (S.mirror !== 'jelly') fx.remember(p); }
      p.crop = crop(1.6); p.aspect = 1.6; p.spot = [0.5, 0.5];
      if (t.el.classList.contains('on')) p.spot = S.spot;
      fx.tile(p, W, H);
      t.x.drawImage(view, 0, view.height - H, W, H, 0, 0, W, H);
      return;
    }
  }
  function choose(kind, id) {
    S[kind] = id;
    if (kind === 'mirror') { S.spot = [0.5, 0.5]; if (id === 'jelly') fx.forget(); }
    if (kind === 'frame') overDirty = true;
    var e = kind === 'look' ? byId(LOOKS, id) : kind === 'mirror' ? byId(MIRRORS, id) : null;
    if (e && e.pick) toast('TAP A COLOR IN THE PICTURE TO KEEP IT', 3000); else if (e && e.spot) toast('TAP OR DRAG ON THE PICTURE', 2200);
    marks();
  }
  function surprise() {
    var any = function (l) { return l[1 + Math.floor(Math.random() * (l.length - 1))]; }, l = any(LOOKS), m = Math.random() < 0.75 ? any(MIRRORS) : MIRRORS[0];
    if (l.pick) l = byId(LOOKS, 'pop');
    S.look = l.id; S.mirror = m.id; S.spot = [0.5, 0.5]; S.frame = Math.random() < 0.4 ? any(FRAMES).id : 'none';
    if (l.amount != null) amount(l, 0.3 + Math.random() * 0.6);
    if (m.amount != null) amount(m, 0.3 + Math.random() * 0.6);
    if (m.id === 'jelly') fx.forget();
    overDirty = true; marks(); beep(523, 0.08); setTimeout(function () { beep(784, 0.1); }, 80);
    toast((m.id === 'none' ? '' : m.name + ' + ') + l.name);
    if (tray) openTray(tray === 'tune' ? null : tray);
  }

  // ---------------------------------------------------------------- fingers on the picture
  // one finger: a sticker, or where the effect sits. Two: the picked sticker's size and turn, or zoom
  var fingers = new Map(), drag = null, pinch = null;
  function place(e) { var r = view.getBoundingClientRect(); return { x: clamp((e.clientX - r.left) / r.width, 0, 1), y: clamp((e.clientY - r.top) / r.height, 0, 1) }; }
  function hit(p) {
    var A = view.width / view.height, u = A > 1 ? [A, 1] : [1, 1 / A];
    for (var i = S.stickers.length - 1; i >= 0; i--) { var s = S.stickers[i]; if (Math.hypot((s.x - p.x) * u[0], (s.y - p.y) * u[1]) < Math.max(s.size * 0.5, 0.07)) return s; }
    return null;
  }
  view.addEventListener('pointerdown', function (e) {
    if (state === 'looking' || !stream) return;
    try { view.setPointerCapture(e.pointerId); } catch (err) { /* */ }
    var p = place(e); fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size === 1) {
      var s = hit(p);
      if (s) { picked = s; S.stickers.push(S.stickers.splice(S.stickers.indexOf(s), 1)[0]); drag = { s: s, dx: s.x - p.x, dy: s.y - p.y, moved: false }; overDirty = true; if (tray === 'stickers') openTray('stickers', true); }
      else { drag = { spot: true }; spot(p, true); }
    } else if (fingers.size === 2) {
      var f = Array.from(fingers.values()), on = drag && drag.s ? drag.s : null;
      pinch = { s: on, d: Math.hypot(f[0].x - f[1].x, f[0].y - f[1].y) || 1, a: Math.atan2(f[1].y - f[0].y, f[1].x - f[0].x), size: on && on.size, turn: on && on.turn, zoom: S.zoom };
      drag = null; $('#bin').hidden = true;
    }
  });
  view.addEventListener('pointermove', function (e) {
    if (!fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && fingers.size === 2) {
      var f = Array.from(fingers.values()), d = Math.hypot(f[0].x - f[1].x, f[0].y - f[1].y) / pinch.d;
      if (pinch.s) { pinch.s.size = clamp(pinch.size * d, 0.08, 1.4); pinch.s.turn = pinch.turn + Math.atan2(f[1].y - f[0].y, f[1].x - f[0].x) - pinch.a; overDirty = true; }
      else { S.zoom = clamp(pinch.zoom * d, 1, 4); marks(); }
      return;
    }
    if (!drag) return;
    var p = place(e);
    if (drag.s) {
      if (!drag.moved) { drag.moved = true; if (state === 'idle') { $('#bin').hidden = false; $('#foot').style.visibility = 'hidden'; } }
      drag.s.x = clamp(p.x + drag.dx, 0, 1); drag.s.y = clamp(p.y + drag.dy, 0, 1); overDirty = true;
      var b = $('#bin').getBoundingClientRect();
      drag.bin = !$('#bin').hidden && Math.hypot(e.clientX - b.left - b.width / 2, e.clientY - b.top - b.height / 2) < b.width * 0.6;
      $('#bin').classList.toggle('hot', drag.bin);
    } else spot(p);
  });
  function lift(e) {
    if (!fingers.delete(e.pointerId)) return;
    if (drag && drag.bin) { S.stickers.splice(S.stickers.indexOf(drag.s), 1); picked = null; overDirty = true; beep(300, 0.12); marks(); if (tray === 'stickers') openTray('stickers', true); }
    if (!fingers.size) { drag = null; pinch = null; }
    $('#bin').hidden = true; $('#bin').classList.remove('hot'); if ($('#note').hidden) $('#foot').style.visibility = '';
  }
  view.addEventListener('pointerup', lift); view.addEventListener('pointercancel', lift);
  function spot(p, down) {
    var l = byId(LOOKS, S.look), m = byId(MIRRORS, S.mirror);
    if (l.pick && down && fx && video.readyState >= 2) {
      // look at the color there without the look on it. The loop draws the picture again right after
      fx.draw(params('none'), false);
      S.pick = fx.color(Math.floor(p.x * (view.width - 1)), Math.floor((1 - p.y) * (view.height - 1)));
      paint(); beep(1000, 0.05);
    }
    if (m.spot) S.spot = [p.x, 1 - p.y];
    else if (down && tray && !l.pick) openTray(null);
  }
  view.addEventListener('wheel', function (e) { e.preventDefault(); S.zoom = clamp(S.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1), 1, 4); marks(); if (tray === 'tune') openTray('tune', true); }, { passive: false });

  // ---------------------------------------------------------------- keys and controller
  function step(kind, by) { var l = kind === 'look' ? LOOKS : MIRRORS, e = l[(l.indexOf(byId(l, S[kind])) + by + l.length) % l.length]; choose(kind, e.id); if (!e.spot) toast(e.name, 1200); if (tray) openTray(tray); }
  function go() { if (state === 'looking') { var b = $('#acts').lastElementChild; if (b && !b.disabled) b.click(); } else shutter(); }
  document.addEventListener('keydown', function (e) {
    if (MickleMenu.isOpen() || !$('#ask').hidden || (e.target.tagName === 'INPUT')) return;
    if (e.key === ' ' || e.key === 'Enter') {
      if (e.target.tagName === 'BUTTON' && e.target.id !== 'shutter' && e.target.matches(':focus-visible')) return;
      e.preventDefault(); if (!e.repeat) { audio(); go(); }
    } else if (state === 'looking') { if (e.key === 'ArrowLeft' && !$('#older').hidden) look(at - 1); if (e.key === 'ArrowRight' && !$('#newer').hidden) look(at + 1); }
    else if (e.key === 'ArrowLeft') step('look', -1); else if (e.key === 'ArrowRight') step('look', 1);
    else if (e.key === 'ArrowUp') step('mirror', -1); else if (e.key === 'ArrowDown') step('mirror', 1);
    else if (e.key === 'Escape') { if (state === 'counting') stopCount(); else openTray(null); }
  });
  function pad() {
    if (!window.Pad360) return;
    Pad360.poll();
    var B = Pad360.BTN;
    if (MickleMenu.isOpen() || !$('#ask').hidden) return;
    if (Pad360.pressed(B.A)) go();
    if (state === 'looking') return;
    if (Pad360.pressed(B.LB)) step('look', -1); if (Pad360.pressed(B.RB)) step('look', 1);
    if (Pad360.pressed(B.X)) step('mirror', 1); if (Pad360.pressed(B.Y) && state === 'idle') surprise();
  }

  // ---------------------------------------------------------------- coming and going
  window.addEventListener('micklegallery', function (e) {
    if (state === 'rolling' || state === 'counting' || busy) { e.preventDefault(); toast('FINISH THIS FIRST', 2500); return; }
    var v = $('#pic video'); if (v) v.pause();
    stop(); asked = false;                    // the camera's light goes off; the loop starts it again when we're back
  });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { if (state === 'counting') stopCount(); if (state === 'rolling') finish(); stop(); asked = false; }
  });
  window.addEventListener('pagehide', function () { wanted = false; stop(); });
  window.addEventListener('pageshow', function (e) { if (e.persisted) { wanted = true; asked = false; } });
  window.addEventListener('resize', layout);
  new ResizeObserver(layout).observe(stage);

  row($('#modes')); layout(); buildModes(); marks(); showLast();
  start();
  requestAnimationFrame(loop);

  // for testing
  window.DreamLensDebug = { S: S, get state() { return state; }, get roll() { return roll_; }, get best() { return best; }, get fx() { return fx; }, choose: choose, amount: amount, byId: byId, openTray: openTray, set dirty(v) { overDirty = true; }, get Q() { return Q; }, paint: paint, params: params };
})();
