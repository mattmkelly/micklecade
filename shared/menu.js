// In-game menu for MickleCade games: a small ☰ button sitting on the corner of the game's
// frame. It opens a panel holding everything that used to sit above and below the frame --
// the BACK TO MICKLECADE link, the FULL SCREEN button, the TOUCH CONTROLS toggle -- plus the
// page's #hint text as HOW TO PLAY. With nothing outside it, the frame can fill the window.
//
// Plain <script src="../../shared/menu.js"></script> after the other shared scripts and
// before game.js -- no modules, works from file://. It does its work once the page has
// loaded, so it picks up the toggles touchpad.js and fullscreen.js made.
// On the script tag:
//   data-frame="#game"     what the button sits on (first one that's showing; default
//                          "#stage, #game, #app")
//   data-at="x,y"          where on the frame, so it misses the game's own HUD: fractions of
//                          the frame's width and height for the button's corner, kept 8px
//                          inside the edge -- "0,0" top-left (default), "1,0" top-right,
//                          "0,1" bottom-left, "0.16,0" along the top just past a HUD button.
//                          With several frames, one per frame split by "|": "0,1|0,0"
//   data-portrait="fill"   this game lays itself out for a tall screen, so it needs no
//                          turn-sideways note (Cozy Cove)
// The button grows and shrinks with the frame.
// Held upright, a wide game shows a small "turn me sideways" note in the empty space above
// its frame. It never takes taps, so play carries on underneath.
// Taps on the button and panel never reach the game, so "tap anywhere" games are safe.
// Esc closes the panel. window.MickleMenu.open() / close() / isOpen() for games that want them.
// The panel is made for small hands: a big KEEP PLAYING button, big picture tiles, START OVER
// (back to the game's own first screen -- tap it twice, so it never happens by accident) and
// BACK TO MICKLECADE. START OVER reloads the page unless the game hands over its own way with
// MickleMenu.setHome(fn) (fn takes you to its title / menu screen without reloading).
(function (global) {
  var script = document.currentScript;
  var frameSel = (script && script.getAttribute('data-frame')) || '#stage, #game, #app';
  // one "x,y" per frame in data-frame's order, split by "|" (the last one covers the rest)
  var ats = ((script && script.getAttribute('data-at')) || '0,0').split('|').map(function (p) {
    return p.split(',').map(parseFloat);
  });
  var fillsPortrait = !!script && script.getAttribute('data-portrait') === 'fill';
  var btn, panel, turn, frames = [];

  var CSS = [
    // the ☰ button: a round, bright, chunky button that shows up on light and dark games alike
    '.mc-menu-btn { position: fixed; z-index: 70; width: 40px; height: 40px; padding: 0; border-radius: 50%;',
    '  border: 3px solid #fff; background: linear-gradient(145deg, #ff5fd8, #8a3cff); color: #fff;',
    '  box-shadow: 0 3px 0 rgba(0,0,0,.3), 0 4px 12px rgba(0,0,0,.35); cursor: pointer; touch-action: manipulation;',
    '  -webkit-tap-highlight-color: transparent; display: flex; align-items: center; justify-content: center;',
    '  transition: transform .1s, box-shadow .1s; box-sizing: border-box; }',
    '.mc-menu-btn svg { width: 56%; height: 56%; display: block; }',
    '.mc-menu-btn:hover, .mc-menu-btn:focus-visible { outline: none; transform: scale(1.08); box-shadow: 0 3px 0 rgba(0,0,0,.3), 0 0 0 3px #ffe14f; }',
    '.mc-menu-btn:active { transform: translateY(2px) scale(.96); box-shadow: 0 1px 0 rgba(0,0,0,.3); }',
    '.mc-menu-btn.nudge { animation: mc-menu-nudge .6s ease-in-out 4; }',
    '@keyframes mc-menu-nudge { 50% { transform: scale(1.18); box-shadow: 0 0 0 4px #ffe14f, 0 0 18px #ffe14f; } }',
    '.mc-menu-back { position: fixed; inset: 0; z-index: 80; background: rgba(5,3,15,.66);',
    '  display: flex; align-items: center; justify-content: center; padding: 10px; }',
    '.mc-menu-back[hidden] { display: none; }',
    // one even gap between every part of the panel (title, KEEP PLAYING, tiles, HOW TO PLAY, BACK)
    '.mc-menu-panel { position: relative; width: min(440px, 100%); max-height: 100%; overflow: auto; padding: 16px;',
    '  display: flex; flex-direction: column; gap: 12px;',
    '  border-radius: 22px; border: 4px solid #ff4fd8; background: linear-gradient(#22124a, #150c30);',
    '  box-shadow: 0 0 34px rgba(255,79,216,.5); box-sizing: border-box;',
    '  font-family: \'Trebuchet MS\', \'Arial Rounded MT Bold\', Verdana, sans-serif; color: #fff; text-align: center; }',
    '.mc-menu-panel h2 { margin: 2px 48px 0; font-size: 1.35rem; letter-spacing: 2px; line-height: 1.15; color: #ffe14f; text-shadow: 0 0 10px rgba(255,225,79,.7); }',
    '.mc-menu-x { position: absolute; top: 10px; right: 10px; width: 44px; height: 44px; border-radius: 50%; border: 3px solid rgba(255,255,255,.8);',
    '  background: rgba(255,255,255,.12) center / 22px no-repeat; cursor: pointer; padding: 0; }',
    '.mc-menu-panel .mc-tile { display: flex !important; align-items: center; justify-content: flex-start; gap: 10px; width: 100%; min-height: 58px;',
    '  margin: 0 !important; padding: 8px 14px 8px 10px !important; box-sizing: border-box; position: static !important;',
    '  border-radius: 16px !important; border: none !important; border-bottom: 5px solid rgba(0,0,0,.28) !important;',
    '  background: #3d7fe0; color: #fff !important; text-align: left; text-decoration: none; text-shadow: 0 2px 0 rgba(0,0,0,.25);',
    '  font: bold 1rem/1.15 \'Trebuchet MS\', \'Arial Rounded MT Bold\', Verdana, sans-serif !important; letter-spacing: .5px !important;',
    '  cursor: pointer; touch-action: manipulation; -webkit-tap-highlight-color: transparent; transition: transform .08s, filter .15s; }',
    '.mc-menu-panel .mc-tile::before { content: \'\'; flex: none; width: 34px; height: 34px; border-radius: 10px;',
    '  background: rgba(0,0,0,.18) center / 24px no-repeat; background-image: var(--ico); }',
    '.mc-menu-panel .mc-tile:hover, .mc-menu-panel .mc-tile:focus-visible { outline: none; filter: brightness(1.15); box-shadow: 0 0 0 3px #ffe14f; }',
    '.mc-menu-panel .mc-tile:active { transform: translateY(3px); border-bottom-width: 2px !important; }',
    '.mc-menu-panel .mc-tile[hidden] { display: none !important; }',
    '.mc-menu-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }',
    '.mc-menu-grid .mc-tile { font-size: .9rem !important; }',
    '.mc-menu-grid .mc-tile.mc-wide { grid-column: 1 / -1; }',
    '@media (max-width: 360px) { .mc-menu-grid { grid-template-columns: 1fr; } }',
    '.mc-menu-panel .mc-tile.mc-play { min-height: 70px; justify-content: center; font-size: 1.35rem !important; background: #2fb84a; }',
    '.mc-menu-panel .mc-tile.mc-play::before { width: 42px; height: 42px; background-size: 30px; }',
    '.mc-c-restart { background: #ff8a24 !important; }',
    '.mc-c-restart.mc-sure { background: #e0403a !important; animation: mc-sure .5s ease-in-out infinite alternate; }',
    '@keyframes mc-sure { to { filter: brightness(1.25); } }',
    '.mc-c-full { background: #3d7fe0 !important; }',
    '.mc-c-touch { background: #9a5fd6 !important; }',
    '.mc-c-help { background: #e0a400 !important; }',
    '.mc-c-game { background: #1fa39a !important; }',
    '.mc-c-gallery { background: #7a4be0 !important; }',
    '.mc-c-home { background: #e0408f !important; }',
    '.mc-menu-how { border-radius: 16px; background: rgba(255,255,255,.07); text-align: center; }',
    '.mc-menu-how > summary { list-style: none; cursor: pointer; padding: 12px; font-weight: bold; font-size: 1rem; color: #ffe14f; letter-spacing: 1px; }',
    '.mc-menu-how > summary::-webkit-details-marker { display: none; }',
    '.mc-menu-how > summary::after { content: \' ▾\'; }',
    '.mc-menu-how[open] > summary::after { content: \' ▴\'; }',
    '.mc-menu-help { padding: 0 14px 14px; font-size: .95rem; line-height: 1.55; color: #fff; }',
    '.mc-menu-help > * { display: block !important; margin: 0 !important; text-align: center; }',
    '.mc-menu-help, .mc-menu-help * { font: bold .95rem/1.5 \'Trebuchet MS\', Verdana, sans-serif !important; letter-spacing: .3px !important; color: #fff !important; text-shadow: none !important; }',
    '.mc-i-play { --ico: url(\"data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 24 24\' fill=\'none\' stroke=\'white\' stroke-width=\'2.6\' stroke-linecap=\'round\' stroke-linejoin=\'round\'%3E%3Cpath d=\'M8 5l11 7-11 7z\' fill=\'white\'/%3E%3C/svg%3E\"); }',
    '.mc-i-restart { --ico: url(\"data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 24 24\' fill=\'none\' stroke=\'white\' stroke-width=\'2.6\' stroke-linecap=\'round\' stroke-linejoin=\'round\'%3E%3Cpath d=\'M4 12a8 8 0 1 0 2.6-5.9\'/%3E%3Cpath d=\'M4 4v5h5\'/%3E%3C/svg%3E\"); }',
    '.mc-i-home { --ico: url(\"data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 24 24\' fill=\'none\' stroke=\'white\' stroke-width=\'2.6\' stroke-linecap=\'round\' stroke-linejoin=\'round\'%3E%3Cpath d=\'M3 11l9-7 9 7\'/%3E%3Cpath d=\'M5 10v10h5v-6h4v6h5V10\'/%3E%3C/svg%3E\"); }',
    '.mc-i-full { --ico: url(\"data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 24 24\' fill=\'none\' stroke=\'white\' stroke-width=\'2.6\' stroke-linecap=\'round\' stroke-linejoin=\'round\'%3E%3Cpath d=\'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5\'/%3E%3C/svg%3E\"); }',
    '.mc-i-touch { --ico: url(\"data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 24 24\' fill=\'none\' stroke=\'white\' stroke-width=\'2.6\' stroke-linecap=\'round\' stroke-linejoin=\'round\'%3E%3Cpath d=\'M10 13V6.5a1.6 1.6 0 0 1 3.2 0V12\'/%3E%3Cpath d=\'M13.2 11.2a1.6 1.6 0 0 1 3.2 0v1\'/%3E%3Cpath d=\'M16.4 12a1.6 1.6 0 0 1 3.2 0v3a6 6 0 0 1-6 6h-1.2a5 5 0 0 1-4-2l-2.9-3.8a1.6 1.6 0 0 1 2.5-2L10 15\'/%3E%3Cpath d=\'M6.5 5.5a5 5 0 0 1 10 0\' stroke-width=\'2\'/%3E%3C/svg%3E\"); }',
    '.mc-i-help { --ico: url(\"data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 24 24\' fill=\'none\' stroke=\'white\' stroke-width=\'2.6\' stroke-linecap=\'round\' stroke-linejoin=\'round\'%3E%3Ccircle cx=\'12\' cy=\'12\' r=\'9\'/%3E%3Cpath d=\'M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7\'/%3E%3Ccircle cx=\'12\' cy=\'17\' r=\'.6\' fill=\'white\'/%3E%3C/svg%3E\"); }',
    '.mc-i-sound { --ico: url(\"data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 24 24\' fill=\'none\' stroke=\'white\' stroke-width=\'2.6\' stroke-linecap=\'round\' stroke-linejoin=\'round\'%3E%3Cpath d=\'M4 10h4l5-4v12l-5-4H4z\' fill=\'white\'/%3E%3Cpath d=\'M16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11\'/%3E%3C/svg%3E\"); }',
    '.mc-i-music { --ico: url(\"data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 24 24\' fill=\'none\' stroke=\'white\' stroke-width=\'2.6\' stroke-linecap=\'round\' stroke-linejoin=\'round\'%3E%3Cpath d=\'M9 18V6l10-2v12\'/%3E%3Ccircle cx=\'6.5\' cy=\'18\' r=\'2.5\' fill=\'white\'/%3E%3Ccircle cx=\'16.5\' cy=\'16\' r=\'2.5\' fill=\'white\'/%3E%3C/svg%3E\"); }',
    '.mc-i-voice { --ico: url(\"data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 24 24\' fill=\'none\' stroke=\'white\' stroke-width=\'2.6\' stroke-linecap=\'round\' stroke-linejoin=\'round\'%3E%3Cpath d=\'M5 15c0-6 3-10 7-10s7 4 7 8-3 6-6 6H9\'/%3E%3Cpath d=\'M9 12h6\'/%3E%3C/svg%3E\"); }',
    '.mc-i-gear { --ico: url(\"data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 24 24\' fill=\'none\' stroke=\'white\' stroke-width=\'2.6\' stroke-linecap=\'round\' stroke-linejoin=\'round\'%3E%3Ccircle cx=\'12\' cy=\'12\' r=\'3.2\'/%3E%3Cpath d=\'M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1\'/%3E%3C/svg%3E\"); }',
    '.mc-i-star { --ico: url(\"data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 24 24\' fill=\'none\' stroke=\'white\' stroke-width=\'2.6\' stroke-linecap=\'round\' stroke-linejoin=\'round\'%3E%3Cpath d=\'M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8 6.6 19.7l1.1-6.1L3.2 9.4l6.1-.8z\' fill=\'white\'/%3E%3C/svg%3E\"); }',
    '.mc-i-gallery { --ico: url(\"data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 24 24\' fill=\'none\' stroke=\'white\' stroke-width=\'2.6\' stroke-linecap=\'round\' stroke-linejoin=\'round\'%3E%3Crect x=\'3\' y=\'4\' width=\'18\' height=\'16\' rx=\'2\'/%3E%3Cpath d=\'M4 17l5-5 4 4 3-3 4 4\'/%3E%3Ccircle cx=\'15.5\' cy=\'8.8\' r=\'1\' fill=\'white\'/%3E%3C/svg%3E\"); }',
    '.mc-i-close { --ico: url(\"data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 24 24\' fill=\'none\' stroke=\'white\' stroke-width=\'2.6\' stroke-linecap=\'round\' stroke-linejoin=\'round\'%3E%3Cpath d=\'M6 6l12 12M18 6L6 18\'/%3E%3C/svg%3E\"); }',
    '.mc-menu-x { background-image: url(\"data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 24 24\' fill=\'none\' stroke=\'white\' stroke-width=\'2.6\' stroke-linecap=\'round\' stroke-linejoin=\'round\'%3E%3Cpath d=\'M6 6l12 12M18 6L6 18\'/%3E%3C/svg%3E\"); }',
    '.mc-turn { position: fixed; z-index: 65; transform: translate(-50%, -50%); display: flex; align-items: center; gap: 10px;',
    '  max-width: calc(100vw - 32px); padding: 8px 16px; border-radius: 999px; border: 2px solid rgba(255,255,255,.3);',
    '  background: rgba(10,6,24,.5); color: #fff; font: bold .78rem/1.3 "Courier New", Courier, monospace; letter-spacing: 1px;',
    '  text-align: left; pointer-events: none; }',
    '.mc-turn[hidden] { display: none; }',
    '.mc-turn svg { width: 26px; height: 26px; flex: none; animation: mc-turn 2.6s ease-in-out 4; }',
    '@keyframes mc-turn { 0%, 25% { transform: rotate(0); } 55%, 100% { transform: rotate(-90deg); } }',
  ].join('\n');

  // keep taps on the menu away from games that treat the whole page as their jump button
  function shield(el) {
    ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click'].forEach(function (ev) {
      el.addEventListener(ev, function (e) { e.stopPropagation(); });
    });
  }

  var homeFn = null;
  function setHome(fn) { homeFn = typeof fn === 'function' ? fn : null; }
  // START OVER: back to the game's own first screen (its own way if it gave one, else reload)
  function goHome() {
    close();
    if (homeFn) { homeFn(); return; }
    global.location.reload();
  }

  function isOpen() { return !!panel && !panel.hidden; }
  function open() {
    if (!panel) return;
    panel.hidden = false; btn.classList.remove('nudge');
    var play = panel.querySelector('.mc-play');
    if (play) play.focus({ preventScroll: true });
  }
  function close() { if (!panel) return; panel.hidden = true; btn.blur(); }

  // Back to the arcade: inside the launcher's game frame, ask it to close the game (so full
  // screen stays on); opened on its own, just go to the launcher page.
  function backToArcade() {
    if (global.parent !== global) { global.parent.postMessage({ mc: 'back' }, '*'); return; }
    var back = document.getElementById('back');
    global.location.href = back ? back.href : '../../launcher/index.html';
  }

  // the first frame (in data-frame's order) that is showing, and its index
  function shownFrame() {
    for (var i = 0; i < frames.length; i++) if (frames[i] && frames[i].getBoundingClientRect().width > 0) return i;
    return -1;
  }
  function place() {
    var i = shownFrame();
    if (i < 0) { btn.style.display = 'none'; return; }
    var r = frames[i].getBoundingClientRect();
    var at = ats[Math.min(i, ats.length - 1)];
    // big enough for a small finger (bigger again on touch screens), but not so big it covers the game
    var touchy = global.matchMedia && matchMedia('(pointer: coarse)').matches;
    var size = Math.round(Math.max(touchy ? 40 : 30, Math.min(touchy ? 50 : 44, r.width * 0.042)));
    var clamp = function (v, lo, hi) { return Math.max(lo, Math.min(hi, v)); };
    btn.style.display = '';
    btn.style.width = btn.style.height = size + 'px';
    btn.style.left = clamp(r.left + (at[0] || 0) * r.width, r.left + 8, r.right - 8 - size) + 'px';
    btn.style.top = clamp(r.top + (at[1] || 0) * r.height, r.top + 8, r.bottom - 8 - size) + 'px';
    // upright window, wide game, and room above it: suggest turning the tablet
    var showTurn = !fillsPortrait && global.innerHeight > global.innerWidth && r.width > r.height * 1.25 && r.top >= 56;
    if (turn) {
      // only write `hidden` when it changes: the MutationObserver in setup() calls place() on
      // every `hidden` write, so writing it each time loops forever and freezes the page
      if (turn.hidden !== !showTurn) turn.hidden = !showTurn;
      if (showTurn) { turn.style.left = (r.left + r.width / 2) + 'px'; turn.style.top = (r.top / 2) + 'px'; }
    }
  }

  function setup() {
    var style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    frames = frameSel.split(',').map(function (sel) { return document.querySelector(sel.trim()); });

    btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'mc-menu-btn';
    btn.setAttribute('aria-label', 'Menu');
    btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><g stroke="#fff" stroke-width="3.4" stroke-linecap="round">' +
      '<path d="M5 6.5h14M5 12h14M5 17.5h14"/></g></svg>';
    btn.addEventListener('click', function () { if (isOpen()) close(); else open(); });
    shield(btn);

    panel = document.createElement('div');
    panel.className = 'mc-menu-back';
    panel.hidden = true;
    var box = document.createElement('div');
    box.className = 'mc-menu-panel';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Menu');
    // the game's name for the title ("Snowbell: The Quest..." -> "SNOWBELL")
    var name = (document.title || 'MENU').split(/\s[-–—|]\s|:/)[0].trim().toUpperCase() || 'MENU';
    var title = document.createElement('h2');
    title.textContent = name;
    var x = document.createElement('button');
    x.type = 'button';
    x.className = 'mc-menu-x';
    x.setAttribute('aria-label', 'Close');
    x.addEventListener('click', close);
    box.appendChild(x);
    box.appendChild(title);

    var tile = function (el, kind, icon) {
      Array.prototype.slice.call(el.classList).forEach(function (c) { if (/^mc-[ci]-/.test(c)) el.classList.remove(c); });
      el.classList.add('mc-tile', 'mc-c-' + kind, 'mc-i-' + icon);
      el.classList.remove('link', 'btn', 'corner', 'left', 'right');
      return el;
    };
    var make = function (label, kind, icon, fn) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.addEventListener('click', fn);
      return tile(b, kind, icon);
    };

    // 1. the big one: back to the game
    var play = make('KEEP PLAYING', 'play', 'play', close);
    play.classList.add('mc-play');
    box.appendChild(play);

    // 2. picture tiles: the game's own settings, then START OVER, FULL SCREEN, TOUCH CONTROLS
    var items = document.createElement('div');
    items.className = 'mc-menu-items mc-menu-grid';
    box.appendChild(items);
    var iconFor = function (t) {
      t = t.toUpperCase();
      if (/HOW TO PLAY|HELP/.test(t)) return ['help', 'help'];
      if (/MUSIC/.test(t)) return ['game', 'music'];
      if (/SOUND/.test(t)) return ['game', 'sound'];
      if (/VOICE|READ ALOUD|TALK/.test(t)) return ['game', 'sound'];
      if (/SETTING/.test(t)) return ['game', 'gear'];
      return ['game', 'star'];
    };
    var back = document.getElementById('back');
    var bar = document.getElementById('topbar');
    if (bar) {
      while (bar.firstChild) {
        var c = bar.firstChild;
        if (c.nodeType === 1 && c !== back) {
          if (c.matches('button, a, select') && !c.matches('.mc-full-btn, .mt-toggle')) { var ic = iconFor(c.textContent); tile(c, ic[0], ic[1]); }
          items.appendChild(c);
        } else bar.removeChild(c);
      }
      bar.parentNode.removeChild(bar);
    }
    // START OVER: tap once and it asks "SURE?", tap again within a few seconds and it goes
    var sureT = 0;
    // art games that load shared/gallery.js: straight to the GALLERY, over the game
    if (global.MickleGallery) items.appendChild(make('GALLERY', 'gallery', 'gallery', function () { global.MickleGallery.open(); }));
    var restart = make('START OVER', 'restart', 'restart', function () {
      if (restart.classList.contains('mc-sure')) { goHome(); return; }
      restart.classList.add('mc-sure');
      restart.textContent = 'TAP AGAIN TO START OVER';
      clearTimeout(sureT);
      sureT = setTimeout(resetRestart, 3500);
    });
    function resetRestart() { restart.classList.remove('mc-sure'); restart.textContent = 'START OVER'; }
    items.appendChild(restart);
    // (the ones that were in the top bar are already in `items`, which isn't on the page yet)
    var extras = Array.prototype.slice.call(items.querySelectorAll('.mc-full-btn, .mt-toggle'))
      .concat(Array.prototype.slice.call(document.querySelectorAll('.mc-full-btn, .mt-toggle')));
    extras.forEach(function (el) {
      tile(el, el.classList.contains('mt-toggle') ? 'touch' : 'full', el.classList.contains('mt-toggle') ? 'touch' : 'full');
      items.appendChild(el);
    });

    // 3. how to play, folded away until someone wants it
    var hint = document.getElementById('hint');
    if (hint) {
      var how = document.createElement('details');
      how.className = 'mc-menu-how';
      var sum = document.createElement('summary');
      sum.textContent = 'HOW TO PLAY';
      var help = document.createElement('div');
      help.className = 'mc-menu-help';
      help.appendChild(hint);
      how.appendChild(sum);
      how.appendChild(help);
      box.appendChild(how);
    }

    // 4. last, on its own: leave for the arcade
    if (back) {
      back.textContent = 'BACK TO MICKLECADE';
      tile(back, 'home', 'home');
      back.classList.add('mc-wide');
      box.appendChild(back);
      back.addEventListener('click', function (e) { e.preventDefault(); backToArcade(); });
    }
    // an odd tile out at the end of the grid stretches across the row
    var shown = Array.prototype.filter.call(items.children, function (el) { return !el.hidden; });
    if (shown.length % 2) shown[shown.length - 1].classList.add('mc-wide');
    var closeOld = close;
    close = function () { resetRestart(); closeOld(); };
    panel.appendChild(box);
    shield(panel);
    // tapping the dark area around the panel closes it too
    panel.addEventListener('click', function (e) { if (e.target === panel) close(); });

    document.body.appendChild(panel);
    document.body.appendChild(btn);

    turn = document.createElement('div');
    turn.className = 'mc-turn';
    turn.hidden = true;
    turn.setAttribute('aria-hidden', 'true');
    turn.innerHTML = '<svg viewBox="0 0 24 24"><rect x="6.5" y="2.5" width="11" height="19" rx="2.5" fill="none" stroke="#4ff0ff" stroke-width="2"/>' +
      '<circle cx="12" cy="18.2" r="1.1" fill="#4ff0ff"/></svg><span>TURN ME SIDEWAYS FOR A BIGGER PICTURE</span>';
    document.body.appendChild(turn);

    // touchpad.js points at its toggle when someone taps the game with controls off;
    // the toggle is in the menu now, so the ☰ button does the pointing
    var tog = items.querySelector('.mt-toggle');
    if (tog && global.MutationObserver) {
      new MutationObserver(function () {
        if (tog.classList.contains('nudge') && !isOpen()) btn.classList.add('nudge');
      }).observe(tog, { attributes: true, attributeFilter: ['class'] });
    }

    global.addEventListener('keydown', function (e) {
      if (isOpen() && (e.key === 'Escape' || e.key === 'Esc')) { e.stopPropagation(); e.preventDefault(); close(); }
    }, true);
    global.addEventListener('resize', place);
    global.addEventListener('scroll', place, true);
    document.addEventListener('fullscreenchange', place);
    if (global.ResizeObserver) {
      var ro = new ResizeObserver(place);
      frames.forEach(function (f) { if (f) ro.observe(f); });
    }
    // screens that swap in and out (Kart's menus) change which frame is showing
    if (global.MutationObserver) new MutationObserver(place).observe(document.body, { attributes: true, subtree: true, attributeFilter: ['class', 'hidden'] });
    place();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setup);
  else setup();

  global.MickleMenu = {
    open: function () { open(); }, close: function () { close(); }, isOpen: isOpen,
    backToArcade: backToArcade, setHome: setHome, startOver: goHome,
  };
})(window);
