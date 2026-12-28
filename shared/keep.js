// Kids' saved pictures, clay and books, in the browser's big storage (IndexedDB), so a gallery can
// hold hundreds. They used to sit in localStorage, about 5 MB shared by every game, which is why
// galleries had a limit. Whatever is still there is moved over the first time a game opens.
// Nothing here ever deletes a saved piece except remove().
//
// Plain <script src="../../shared/keep.js"></script> before game.js -- no modules, works from file://.
//   const shelf = MickleKeep.open(key, { picture: (e) => url, info: (e) => ({...}), paper: '#fff' });
//     key      the localStorage key the gallery used to live under
//     picture  the entry's picture; a small copy of it is kept for the gallery screen
//     info     the few other things the gallery screen shows (name...)
//   shelf.list()        -> promise of [{ id, at, thumb, ...info }], newest first
//   shelf.get(id)       -> promise of the whole entry, or null
//   shelf.save(entry)   -> promise: { id, before } once it's really stored, false if it couldn't be (no
//                          room). An entry with the id of a stored one replaces it; before is the old one.
//   shelf.saveOld(before) -> puts a replaced one back beside the new one
//   shelf.remove(ids)   -> promise: true once they're gone (one id or a list)
//   MickleKeep.select({...}) -> the SELECT button on a gallery screen, for deleting several at once
(function (global) {
  var THUMB_W = 400;

  function hash(s) {          // the same old piece always gets the same id, so moving it twice is harmless
    var a = 5381, b = 52711;
    for (var i = 0; i < s.length; i++) { var c = s.charCodeAt(i); a = (a * 33) ^ c; b = (b * 31) ^ c; }
    return (a >>> 0).toString(36) + (b >>> 0).toString(36);
  }
  function thumbOf(src, paper) {
    return new Promise(function (done) {
      if (!src) { done(''); return; }
      var im = new Image();
      im.onload = function () {
        try {
          var k = Math.min(1, THUMB_W / im.width), c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(im.width * k)); c.height = Math.max(1, Math.round(im.height * k));
          var x = c.getContext('2d');
          x.fillStyle = paper || '#fff'; x.fillRect(0, 0, c.width, c.height);
          x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height);
          done(c.toDataURL('image/jpeg', 0.82));
        } catch (e) { done(src); }
      };
      im.onerror = function () { done(src); };
      im.src = src;
    });
  }

  function open(key, opts) {
    var dbReady = null, moving = null, asked = false;

    function db() {
      if (!dbReady) {
        dbReady = new Promise(function (ok, fail) {
          var r = indexedDB.open('mickleKeep.' + key, 1);
          r.onupgradeneeded = function () {
            r.result.createObjectStore('card', { keyPath: 'id' });    // what the gallery screen shows
            r.result.createObjectStore('whole', { keyPath: 'id' });   // { id, entry }
          };
          r.onsuccess = function () {
            var d = r.result;
            d.onclose = function () { dbReady = null; };
            ok(d);
          };
          r.onerror = function () { fail(r.error); };
        });
        dbReady.catch(function () { dbReady = null; });               // try again next time
      }
      return dbReady;
    }
    // One transaction; resolves only when it has really been written.
    function run(mode, fn) {
      return db().then(function (d) {
        return new Promise(function (ok, fail) {
          var t = mode === 'readwrite' ? d.transaction(['card', 'whole'], mode, { durability: 'strict' }) : d.transaction(['card', 'whole'], mode);
          var req;
          try { req = fn(t.objectStore('card'), t.objectStore('whole')); } catch (e) { t.abort(); fail(e); return; }   // all or nothing
          t.oncomplete = function () { ok(req && req.result); };
          t.onabort = t.onerror = function () { fail(t.error || new Error('not stored')); };
        });
      });
    }

    // ---- what is still in localStorage
    function oldText() { try { return localStorage.getItem(key); } catch (e) { return null; } }
    function oldOnes(text) {
      var list = null;
      try { list = JSON.parse(text || 'null'); } catch (e) { /* not ours */ }
      if (!Array.isArray(list)) return [];
      return list.filter(Boolean).map(function (e, i) {
        return { id: e.id != null ? String(e.id) : 'old-' + hash(JSON.stringify(e)), at: e.at || e.date || list.length - i, entry: e };
      });
    }
    function card(p) {
      return thumbOf(opts.picture(p.entry), opts.paper).then(function (thumb) {
        return Object.assign({}, opts.info ? opts.info(p.entry) : {}, { id: p.id, at: p.at, thumb: thumb });
      });
    }
    // Write them all, read them back, and only then let go of the old copy. If anything goes
    // wrong the old copy stays, still shows in the gallery, and is tried again next time.
    function move() {
      var text = oldText(), olds = oldOnes(text);
      if (!olds.length) return Promise.resolve();
      var fresh = olds;
      return run('readonly', function (c, w) { return w.getAllKeys(); }).then(function (keys) {
        fresh = olds.filter(function (p) { return keys.indexOf(p.id) < 0; });       // one already there may have been worked on since
        return Promise.all(fresh.map(card));
      }).then(function (cards) {
        return run('readwrite', function (c, w) {
          fresh.forEach(function (p, i) { c.put(cards[i]); w.put({ id: p.id, entry: p.entry }); });
        });
      }).then(function () {
        return run('readonly', function (c, w) { return w.getAll(); });
      }).then(function (back) {
        var got = {};
        back.forEach(function (x) { got[x.id] = JSON.stringify(x.entry); });
        var same = olds.every(function (p) { return fresh.indexOf(p) < 0 ? got[p.id] : got[p.id] === JSON.stringify(p.entry); });
        if (same && oldText() === text) localStorage.removeItem(key);
      });
    }
    function moved() {
      if (!moving) moving = move().catch(function () { moving = null; });
      return moving;
    }

    function list() {
      return moved().then(function () {
        return run('readonly', function (c) { return c.getAll(); }).catch(function () { return []; });
      }).then(function (cards) {
        var have = {};
        cards.forEach(function (c) { have[c.id] = 1; });
        oldOnes(oldText()).forEach(function (p) {
          if (!have[p.id]) cards.push(Object.assign({}, opts.info ? opts.info(p.entry) : {}, { id: p.id, at: p.at, thumb: opts.picture(p.entry) }));
        });
        return cards.sort(function (a, b) { return b.at - a.at; });
      });
    }
    function get(id) {
      id = String(id);
      return moved().then(function () {
        return run('readonly', function (c, w) { return w.get(id); }).catch(function () { return null; });
      }).then(function (x) {
        if (x) return Object.assign({}, x.entry, { id: id });
        var p = oldOnes(oldText()).filter(function (o) { return o.id === id; })[0];
        return p ? Object.assign({}, p.entry, { id: id }) : null;
      });
    }
    function save(entry) {
      if (!asked) {              // ask the browser not to clear this when the tablet runs low; a no is fine
        asked = true;
        try { if (navigator.storage && navigator.storage.persist && !/Firefox/.test(navigator.userAgent)) navigator.storage.persist().catch(function () {}); } catch (e) { /* */ }
      }
      var now = Date.now(), before = null;
      var had = entry.id != null;
      entry.id = had ? String(entry.id) : now.toString(36) + '-' + Math.random().toString(36).slice(2, 8);
      var p = { id: entry.id, at: entry.at || entry.date || now, entry: entry };
      return (had ? get(p.id) : moved()).then(function (b) { before = had && b || null; return card(p); }).then(function (c) {
        return run('readwrite', function (cs, ws) { cs.put(c); ws.put({ id: p.id, entry: entry }); });
      }).then(function () { return { id: p.id, before: before }; }, function () {
        // no big storage here at all: the old place still works, for as much as fits
        return db().then(function () { return false; }, function () {
          var olds = oldOnes(oldText()).filter(function (o) { return o.id !== p.id; }).map(function (o) { return o.entry; });
          try { localStorage.setItem(key, JSON.stringify([entry].concat(olds))); return { id: p.id, before: before }; } catch (e) { return false; }
        });
      });
    }
    function saveOld(before) {
      var e = Object.assign({}, before);
      delete e.id;
      return save(e);
    }
    function remove(ids) {
      var gone = {};
      [].concat(ids).forEach(function (id) { gone[String(id)] = 1; });
      return moved().then(function () {
        var olds = oldOnes(oldText()), left = olds.filter(function (o) { return !gone[o.id]; });
        if (left.length < olds.length) localStorage.setItem(key, JSON.stringify(left.map(function (o) { return o.entry; })));
        return db().then(function () {
          return run('readwrite', function (c, w) { Object.keys(gone).forEach(function (id) { c.delete(id); w.delete(id); }); });
        }, function () { /* only the old place here */ });
      }).then(function () { return true; }, function () { return false; });
    }

    moved();
    return { list: list, get: get, save: save, saveOld: saveOld, remove: remove };
  }

  // ---- SELECT: pick several saved pieces, or all of them, and delete them after one question.
  // Works the same as MY ART in the MickleCade app.
  //   gal     the element holding the pieces; item: a selector for one piece; idOf(el): its id
  //   head    the gallery's title bar; the SELECT button goes in before its last button
  //   host    where the bar with CANCEL / count / SELECT ALL / DELETE goes
  //   chip    the class of the title bar's buttons
  //   ask     (title, text, keepWord, deleteWord, yes) shows the game's own question
  //   remove  (ids) -> promise; done() runs after it
  var CSS = [
    '.mk-bar { flex: none; display: flex; flex-wrap: wrap; gap: 10px; align-items: center; justify-content: center; padding: 8px 0 0; }',
    '.mk-bar.over { position: absolute; left: 0; right: 0; bottom: 0; z-index: 5; padding: 10px; background: rgba(4, 30, 30, .92); }',
    '.mk-bar button, .mk-pick { min-height: 48px; }',
    '.mk-bar button:disabled { opacity: .4; }',
    '.mk-count { min-width: 6em; text-align: center; font-weight: 900; font-size: 1.1em; color: #fff; }',
    '.mk-on .mk-item { position: relative; }',
    '.mk-on .mk-item::after { content: ""; position: absolute; right: 8px; top: 8px; width: 34px; height: 34px; box-sizing: border-box; border-radius: 50%;',
    '  border: 3px solid #fff; background: rgba(0, 0, 0, .45); color: #2a0f5a; font: 900 22px/28px Arial, sans-serif; text-align: center; pointer-events: none; }',
    '.mk-on .mk-item.mk-yes { outline: 7px solid #ffd23f; outline-offset: -7px; }',
    '.mk-on .mk-item.mk-yes::after { content: "\\2713"; background: #ffd23f; border-color: #2a0f5a; }',
    '.mk-on .del, .mk-head > button:not(.mk-pick), .mk-head > .mk-pick { visibility: hidden; }',
  ].join('\n');
  function select(o) {
    if (!document.getElementById('mk-css')) {
      var st = document.createElement('style'); st.id = 'mk-css'; st.textContent = CSS; document.head.appendChild(st);
    }
    var items = Array.prototype.slice.call(o.gal.querySelectorAll(o.item)), on = false, bar = null, count, all, del;
    if (!items.length) return;
    items.forEach(function (el) { el.classList.add('mk-item'); });
    var pick = document.createElement('button');
    pick.type = 'button'; pick.className = o.chip + ' mk-pick'; pick.textContent = 'SELECT';
    var btns = o.head.querySelectorAll('button');
    o.head.insertBefore(pick, btns[btns.length - 1] || null);

    function chosen() { return items.filter(function (el) { return el.classList.contains('mk-yes'); }); }
    function sync() {
      var n = chosen().length;
      count.textContent = n + ' chosen';
      all.textContent = n === items.length ? 'SELECT NONE' : 'SELECT ALL';
      del.disabled = !n;
    }
    function set(el, yes) { el.classList.toggle('mk-yes', yes); (el.matches('button') ? el : el.querySelector('button')).setAttribute('aria-pressed', yes ? 'true' : 'false'); }
    function button(text, cls, fn) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = cls + ' nav'; b.textContent = text;
      b.addEventListener('click', function (e) { e.stopPropagation(); fn(); });
      bar.appendChild(b);
      return b;
    }
    function start(e) {
      e.stopPropagation();
      on = true;
      bar = document.createElement('div'); bar.className = 'mk-bar' + (o.over ? ' over' : '');
      button('CANCEL', 'go ghost', leave);
      count = document.createElement('span'); count.className = 'mk-count'; count.setAttribute('role', 'status'); bar.appendChild(count);
      all = button('SELECT ALL', 'go blue', function () { var yes = chosen().length < items.length; items.forEach(function (el) { set(el, yes); }); sync(); });
      del = button('DELETE', 'go red', ask);
      o.host.appendChild(bar);
      o.gal.classList.add('mk-on'); o.head.classList.add('mk-head');
      items.forEach(function (el) { set(el, false); });
      sync();
      // the tablet's back button leaves this first
      try { history.pushState({ mcSelect: 1 }, ''); } catch (err) { /* file:// */ }
    }
    function stop() {
      if (!on) return;
      on = false;
      bar.remove();
      o.gal.classList.remove('mk-on'); o.head.classList.remove('mk-head');
      items.forEach(function (el) { el.classList.remove('mk-yes'); (el.matches('button') ? el : el.querySelector('button')).removeAttribute('aria-pressed'); });
      global.removeEventListener('popstate', stop);
    }
    function leave() {
      var mine = history.state && history.state.mcSelect;
      stop();
      if (mine) history.back();
    }
    function ask() {
      var ids = chosen().map(o.idOf), n = ids.length;
      if (!n) return;
      o.ask(n === 1 ? 'Delete this for good?' : 'Delete ' + n + ' for good?', n === 1 ? "You can't get it back." : "You can't get them back.",
        n === 1 ? 'KEEP IT' : 'KEEP THEM', n === 1 ? 'DELETE IT' : 'DELETE THEM', function () {
          leave();
          o.remove(ids).then(o.done);
        });
    }
    pick.addEventListener('click', function (e) { start(e); global.addEventListener('popstate', stop); });
    o.gal.addEventListener('click', function (e) {
      if (!on) return;
      e.stopPropagation(); e.preventDefault();
      var el = e.target.closest(o.item);
      if (el) { set(el, !el.classList.contains('mk-yes')); sync(); }
    }, true);
    global.addEventListener('keydown', function esc(e) {
      if (!pick.isConnected) { global.removeEventListener('keydown', esc, true); return; }
      if (on && e.key === 'Escape' && !document.querySelector('.sheet')) { e.stopPropagation(); e.preventDefault(); leave(); }
    }, true);
  }

  global.MickleKeep = { open: open, select: select };
})(window);
