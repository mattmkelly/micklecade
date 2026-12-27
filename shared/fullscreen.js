// Full screen for MickleCade pages. Browsers only allow full screen after a tap or key
// press, and drop it whenever you go to another page. So the launcher opens games over
// itself in an iframe (see launcher/index.html) and keeps full screen the whole time, and
// this file remembers that you wanted it (micklecade.fullscreen, shared by every page) and
// goes back to full screen on your first tap or key press on a page you went to directly.
//
// Plain <script src="../../shared/fullscreen.js"></script> -- no modules, works from file://.
// It adds a FULL SCREEN button by itself: inside #topbar if the page has one, otherwise in
// the top-right corner (data-corner="left" on the script tag puts it top-left instead).
// While in full screen, <html> gets the class "mc-full".
// Inside the launcher's game frame, full screen belongs to the launcher: the button asks it
// to switch (postMessage { mc: 'fullscreen', on }) and shows what it reports back.
// The home-screen icon opens as an app window (manifest display: standalone), where this
// button still works -- so full screen can always be left from the ☰ menu. A shortcut made
// while the manifest said "fullscreen" can't be taken out of full screen by a page, so the
// button hides itself there (re-add the shortcut to get it back).
(function (global) {
  var KEY = 'micklecade.fullscreen';
  var root = document.documentElement;
  var script = document.currentScript;
  var corner = (script && script.getAttribute('data-corner')) || 'right';
  var embedded = global.parent !== global;   // a game running inside the launcher
  var host = { full: false, can: true };       // the launcher's full screen, when embedded
  var leaving = false;
  var btn = null;

  var CSS = [
    ':root.mc-full { --mc-max: 100000px; }',
    ':root.mc-full body { width: 100%; }',
    '.mc-full-btn { font: bold 0.7rem "Courier New", Courier, monospace; letter-spacing: 1px; padding: 5px 10px;',
    '  border-radius: 999px; border: 2px solid #ff4fd8; background: rgba(10,6,24,.8); color: #ff4fd8; cursor: pointer;',
    '  touch-action: manipulation; white-space: nowrap; -webkit-tap-highlight-color: transparent; }',
    '.mc-full-btn.corner { position: fixed; top: max(6px, env(safe-area-inset-top)); z-index: 60; }',
    '.mc-full-btn.right { right: max(6px, env(safe-area-inset-right)); }',
    '.mc-full-btn.left { left: max(6px, env(safe-area-inset-left)); }',
    '.mc-full-btn.on { border-color: #4ff0ff; color: #4ff0ff; }',
    '.mc-full-btn[hidden] { display: none; }',
    // no pull-to-refresh or scroll chaining: a drag that moves the page slides the browser's bars in
    'html, body { overscroll-behavior: none; }',
    'canvas, img { -webkit-touch-callout: none; }',
  ].join('\n');

  function supported() { return !!(root.requestFullscreen || root.webkitRequestFullscreen); }
  function apiFull() { return !!(document.fullscreenElement || document.webkitFullscreenElement); }
  // Full screen we didn't ask for and can't undo: an old fullscreen home-screen shortcut, or
  // F11. Chrome and the Fire tablet's Silk also report display-mode: fullscreen while *we*
  // are full screen, so that case doesn't count -- otherwise EXIT FULL SCREEN would vanish.
  function appFull() {
    return !apiFull() && !!(global.matchMedia && global.matchMedia('(display-mode: fullscreen)').matches);
  }
  function isFull() { return embedded ? host.full : apiFull() || appFull(); }
  // full screen we switched on, so the button can switch it off again
  function ownFull() { return embedded ? host.full : apiFull(); }
  function canSwitch() { return embedded ? host.can : supported() && !appFull(); }
  // Tablets (the Fire tablets' Silk says "Silk" even in desktop mode) want full screen from
  // the start: until someone picks, the first tap goes full screen there.
  var TABLET = /Android|Silk|KF[A-Z]{2,}|iPad/i.test(navigator.userAgent);
  function wanted() {
    try {
      var v = localStorage.getItem(KEY);
      return v === 'on' || (v === null && TABLET);
    } catch (e) { return false; }
  }
  function setWanted(v) { try { localStorage.setItem(KEY, v ? 'on' : 'off'); } catch (e) {} }

  function quiet(p) { if (p && p.catch) p.catch(function () {}); }
  function enter() {
    var f = root.requestFullscreen || root.webkitRequestFullscreen;
    if (!f) return;
    try { quiet(f.call(root, { navigationUI: 'hide' })); } catch (e) {}
  }
  function exit() {
    var f = document.exitFullscreen || document.webkitExitFullscreen;
    if (!f || !apiFull()) return;
    try { quiet(f.call(document)); } catch (e) {}
  }
  // turn full screen on or off and remember it (the launcher does this for its game frame)
  function set(on) {
    if (embedded) { global.parent.postMessage({ mc: 'fullscreen', on: !!on }, '*'); return; }
    setWanted(on);
    if (on) enter(); else exit();
  }

  function sync() {
    root.classList.toggle('mc-full', isFull());
    if (!btn) return;
    btn.hidden = !canSwitch();
    btn.classList.toggle('on', ownFull());
    btn.textContent = ownFull() ? 'EXIT FULL SCREEN' : 'FULL SCREEN';
    // games that size their canvas on resize get a nudge once the screen has changed size
    global.dispatchEvent(new Event('resize'));
  }

  function onChange() {
    sync();
    // Left full screen with Esc or the back gesture? Then stop bringing it back -- unless the
    // page is just going away (moving to another page drops full screen too).
    // (the on-screen keyboard can also drop it while someone types -- that isn't a choice)
    // On a tablet it never counts: a hand brushing the screen edge is Android's back gesture,
    // which drops full screen and leaves the bar with the exit buttons up -- the next tap
    // brings full screen back. There only the EXIT FULL SCREEN button turns it off.
    if (!apiFull() && !TABLET) setTimeout(function () { if (!leaving && !apiFull() && !typing()) setWanted(false); }, 400);
  }

  function addButton() {
    if (btn) return;
    var style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'mc-full-btn';
    btn.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      set(!ownFull());
      btn.blur();
    });
    var bar = document.getElementById('topbar');
    if (bar) bar.appendChild(btn);
    else { btn.classList.add('corner', corner); document.body.appendChild(btn); }
    sync();
  }

  // first tap or key press on a page goes back to full screen if you had it on
  // Typing is the exception: asking for full screen when a text box is tapped steals its focus
  // and drops the on-screen keyboard, and the keyboard itself can knock a tablet out of full screen.
  function typing() {
    var a = document.activeElement;
    return !!a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable);
  }
  function onGesture(e) {
    var t = e.target;
    if (btn && t && btn.contains(t)) return;
    if (e.type !== 'keydown' && t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
    // Browsers only count a finger as a "user gesture" when it lifts, not when it lands, so
    // asking on a touch's pointerdown is refused. And going full screen uses the gesture up:
    // wait a moment, so a button that needs it too (a file picker) gets its click first.
    if (e.type === 'pointerdown' && e.pointerType !== 'mouse') return;
    if (e.type === 'pointerup' && e.pointerType === 'mouse') return;
    if (e.type === 'pointerup' || e.type === 'touchend') {
      clearTimeout(liftTimer);
      liftTimer = setTimeout(goFull, 80);
    } else goFull();
  }
  var liftTimer = 0;
  function goFull() {
    if (!typing() && wanted() && !isFull() && canSwitch()) set(true);
  }
  // on window, so a game that stops its own touches from travelling can't hide them from us
  global.addEventListener('pointerdown', onGesture, true);
  global.addEventListener('pointerup', onGesture, true);
  global.addEventListener('touchend', onGesture, { capture: true, passive: true });
  // A finger held still on a picture pops up the browser's "save image" menu, which stops the
  // drawing. Text boxes keep theirs (paste).
  if (TABLET) document.addEventListener('contextmenu', function (e) {
    var t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    e.preventDefault();
  });
  document.addEventListener('keydown', onGesture, true);
  if (embedded) {
    global.addEventListener('message', function (e) {
      if (e.source !== global.parent || !e.data || e.data.mc !== 'fs') return;
      host.full = !!e.data.full;
      host.can = e.data.can !== false;
      sync();
    });
    global.parent.postMessage({ mc: 'hello' }, '*');
  } else {
    document.addEventListener('fullscreenchange', onChange);
    document.addEventListener('webkitfullscreenchange', onChange);
    global.addEventListener('pagehide', function () { leaving = true; });
  }

  if (document.body) addButton();
  else document.addEventListener('DOMContentLoaded', addButton);


  // ---- Fill the screen ----
  // Most games draw a 16:9 picture, and tablets are wider or taller than that. So on a game page
  // (one with a #wrap around its frame), held sideways, the frame drops its padding and border
  // and goes right to the screen's edges, and whatever's left over above and below (or at the
  // sides) glows with a soft, blurred copy of the game itself instead of sitting empty.
  // A game that already fills the window by itself is left alone; data-fit="off" on this script
  // tag turns it off for a page.
  var FIT_CSS = [
    'html.mc-fit, html.mc-fit body { margin: 0; }',
    'html.mc-fit body { min-height: 100vh; min-height: 100dvh; display: flex; align-items: center; justify-content: center; }',
    'html.mc-fit #wrap { position: relative; z-index: 1; padding: 0 !important; gap: 0 !important; margin: 0 auto !important;',
    '  width: min(100vw, 100vh * 16 / 9) !important; width: min(100vw, 100dvh * 16 / 9) !important; }',
    'html.mc-fit .mc-fit-frame { border: 0 !important; border-radius: 0 !important; box-shadow: none !important; outline: 0 !important; }',
    // the glow is blurred inside its own tiny canvas (cheap); only browsers without canvas filters blur it with CSS,
    // which re-blurs the whole screen on every update and made games stutter on the Fire tablets
    '.mc-fit-glow { position: fixed; left: -8%; top: -8%; width: 116%; height: 116%; z-index: 0; pointer-events: none;',
    '  opacity: 0; transition: opacity .6s; }',
    '.mc-fit-glow.cssblur { filter: blur(28px) brightness(.8) saturate(1.3); }',
    'html.mc-fit .mc-fit-glow.on { opacity: 1; }',
  ].join('\n');
  // note which canvases draw in 2D (only those can be copied into the glow), without ever asking a
  // canvas for a context itself -- that would lock out a game that wants 3D on it later
  if (global.HTMLCanvasElement) {
    var getCtx = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type) {
      var c = getCtx.apply(this, arguments);
      if (c && !this.__mcCtx) this.__mcCtx = type;
      return c;
    };
  }
  function setupFit() {
    if (script && script.getAttribute('data-fit') === 'off') return;
    var wrap = document.getElementById('wrap');
    if (!wrap || !/\/games\//.test(location.pathname)) return;
    var style = document.createElement('style');
    style.textContent = FIT_CSS;
    document.head.appendChild(style);
    var glow = document.createElement('canvas');
    glow.className = 'mc-fit-glow';
    glow.width = 96; glow.height = 60;
    document.body.insertBefore(glow, document.body.firstChild);
    var gctx = glow.getContext('2d');
    var GLOW_FX = 'blur(4px) brightness(.8) saturate(1.3)';
    gctx.filter = GLOW_FX;
    var ownBlur = gctx.filter === GLOW_FX;
    if (!ownBlur) glow.classList.add('cssblur');
    var slow = ('ontouchstart' in global) || navigator.maxTouchPoints > 0;
    var frame = null;
    // the game's frame: the biggest thing showing inside #wrap (a canvas, or the box the game lives in)
    function findFrame() {
      var best = null, area = 0;
      Array.prototype.forEach.call(wrap.querySelectorAll('canvas, #stage, #game, #app, #frame, main'), function (e) {
        var r = e.getBoundingClientRect();
        if (r.width * r.height > area * 1.05) { area = r.width * r.height; best = e; }
      });
      return best;
    }
    function layout() {
      // only sideways, and not when the game already covers the window by itself
      var f = findFrame();
      var sideways = global.innerWidth > global.innerHeight * 1.05;
      var r = f && f.getBoundingClientRect();
      var covers = !!r && r.width >= global.innerWidth - 2 && r.height >= global.innerHeight - 2;
      var fixed = !!f && getComputedStyle(f).position === 'fixed';
      var on = !!f && sideways && !covers && !fixed;
      root.classList.toggle('mc-fit', on);
      if (frame && frame !== f) frame.classList.remove('mc-fit-frame');
      frame = f;
      if (f) {
        f.classList.toggle('mc-fit-frame', on);
        // a #frame wrapper's own canvas loses its border too
        Array.prototype.forEach.call(f.querySelectorAll(':scope > canvas'), function (c) { c.classList.toggle('mc-fit-frame', on); });
      }
    }
    // what to blur into the glow: the frame if it's a 2D canvas, else the biggest 2D canvas in it;
    // 3D (WebGL) pictures can't be read back, so those use the frame's own background colour
    function source() {
      if (!frame) return null;
      var list = frame.tagName === 'CANVAS' ? [frame] : Array.prototype.slice.call(frame.querySelectorAll('canvas'));
      var fr = frame.getBoundingClientRect(), best = null, area = 0;
      list.forEach(function (c) {
        var r = c.getBoundingClientRect();
        if (r.width * r.height < fr.width * fr.height * 0.5 || r.width * r.height <= area) return;
        if (c.__mcCtx === '2d') { area = r.width * r.height; best = c; }
      });
      return best;
    }
    var lastPaint = 0;
    function paint(t) {
      global.requestAnimationFrame(paint);
      if (!root.classList.contains('mc-fit') || document.hidden || t - lastPaint < (slow ? 500 : 200)) return;
      lastPaint = t;
      var src = source();
      try {
        // drawn a bit past the edges so the blur doesn't fade out at the sides
        if (src && src.width) gctx.drawImage(src, -glow.width * 0.1, -glow.height * 0.1, glow.width * 1.2, glow.height * 1.2);
        else {
          var bg = frame ? getComputedStyle(frame).backgroundColor : '';
          gctx.fillStyle = bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent' ? bg : '#111';
          gctx.fillRect(0, 0, glow.width, glow.height);
        }
        glow.classList.add('on');
      } catch (e) {}
    }
    layout();
    setTimeout(layout, 300);
    global.addEventListener('resize', function () { setTimeout(layout, 50); });
    if (global.ResizeObserver) new ResizeObserver(function () { layout(); }).observe(wrap);
    // screens that swap in and out change which frame is showing
    setInterval(layout, 1500);
    global.requestAnimationFrame(paint);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setupFit);
  else setupFit();

  global.MickleFull = { tablet: TABLET, isFull: isFull, canSwitch: canSwitch, enter: enter, exit: exit, set: set };
})(window);
