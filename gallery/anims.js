// DreamImation's animations for the GALLERY. The game keeps them as drawings, not as movies, in its own
// storage (IndexedDB dreamImation: "meta" for the list, "data" for the drawings), and here its own engine
// (games/dreamimation/anim.js, loaded when the first one plays) draws them frame by frame.
//   MickleAnims.list()           -> promise of [{ id, name, date, thumb }], without the ones nobody has drawn in
//   MickleAnims.remove(id)       -> promise: true once it's gone
//   MickleAnims.open(id, fps)    -> promise of { canvas, count, fps, draw(n) }
(function () {
  'use strict';
  const HERE = document.currentScript.src, KNOWN = 'myArt.anims';
  let base = null, engine = null;
  function db() {
    if (!base) {
      base = new Promise((ok, fail) => {
        const r = indexedDB.open('dreamImation', 1);
        // the same as in the game, for when the Gallery comes first
        r.onupgradeneeded = () => { r.result.createObjectStore('meta', { keyPath: 'id' }); r.result.createObjectStore('data', { keyPath: 'id' }); };
        r.onsuccess = () => ok(r.result);
        r.onerror = () => fail(r.error);
      });
      base.catch(() => { base = null; });
    }
    return base;
  }
  const run = (stores, mode, fn) => db().then((d) => new Promise((ok, fail) => {
    const t = d.transaction(stores, mode), req = fn(t);
    t.oncomplete = () => ok(req && req.result);
    t.onerror = t.onabort = () => fail(t.error);
  }));
  const data = (id) => run(['data'], 'readonly', (t) => t.objectStore('data').get(id)).then((r) => r && r.data);

  // DreamImation saves by itself, so also an animation that was opened and left empty is there
  function empty(o) {
    const blanks = {}, blank = (w, h) => {
      if (!blanks[w + 'x' + h]) { const c = document.createElement('canvas'); c.width = w; c.height = h; blanks[w + 'x' + h] = c.toDataURL('image/png'); }
      return blanks[w + 'x' + h];
    };
    return !o || !(o.layers || []).some((L) => (L.rig && L.rig.pieces.length)
      || L.cels.some((c) => (c.shapes && c.shapes.length) || (c.img && c.img !== blank(L.kind === 'pixel' ? L.pw : o.w, L.kind === 'pixel' ? L.ph : o.h))));
  }
  async function list() {
    if (!window.indexedDB) return [];
    const all = await run(['meta'], 'readonly', (t) => t.objectStore('meta').getAll());
    let old = {};
    const now = {}, some = [];
    try { old = JSON.parse(localStorage.getItem(KNOWN)) || {}; } catch (e) { /* none yet */ }
    for (const m of all) {                          // one at a time: some are big
      const was = old[m.id];
      now[m.id] = was && was[0] === m.date ? was : [m.date, empty(await data(m.id)) ? 1 : 0];
      if (!now[m.id][1]) some.push(m);
    }
    try { localStorage.setItem(KNOWN, JSON.stringify(now)); } catch (e) { /* look again next time */ }
    return some;
  }
  const remove = (id) => run(['meta', 'data'], 'readwrite', (t) => { t.objectStore('meta').delete(id); t.objectStore('data').delete(id); }).then(() => true, () => false);

  function draws() {
    if (!engine) {
      engine = window.DreamAnim ? Promise.resolve() : new Promise((ok, fail) => {
        const s = document.createElement('script');
        s.src = new URL('../games/dreamimation/anim.js?v=1', HERE).href; s.onload = ok; s.onerror = () => { engine = null; fail(new Error('no engine')); };
        document.head.append(s);
      });
    }
    return engine;
  }
  async function open(id) {
    const o = await data(id);
    if (!o) return null;
    await draws();
    const doc = await new Promise((ok) => DreamAnim.deserialize(o, ok));
    const k = Math.min(1, 1280 / Math.max(doc.w, doc.h)), canvas = document.createElement('canvas'), x = canvas.getContext('2d');
    canvas.width = Math.round(doc.w * k); canvas.height = Math.round(doc.h * k);
    return { canvas, count: Math.max(1, doc.len), fps: doc.fps || 12, draw(n) {
      x.setTransform(1, 0, 0, 1, 0, 0);
      x.fillStyle = doc.paper === 'none' ? '#fff' : doc.paper; x.fillRect(0, 0, canvas.width, canvas.height);
      x.setTransform(canvas.width / doc.w, 0, 0, canvas.height / doc.h, 0, 0);
      DreamAnim.drawFrame(x, doc, n, { noPaper: true });
    } };
  }
  window.MickleAnims = { list, remove, open };
})();
