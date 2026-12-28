// Keeping kids' saved work safe when a gallery or the browser's storage is full. Nothing old is
// ever deleted here without a yes: a game asks what would have to go, shows it, and only then saves.
//
// Plain <script src="../../shared/keep.js"></script> before game.js -- no modules, works from file://.
//   const r = MickleKeep.save(key, list, max);  // list is newest first, list[0] is the new one
//     r.ok    -- it's saved, and nothing was lost
//     r.drop  -- not saved: this many of the oldest have to go first (ask!)
//     neither -- not saved: it doesn't fit even on its own
//   MickleKeep.saveWithout(key, list, drop)     // after a yes: true if it's saved
//   MickleKeep.oldest(list, drop)               // the ones that would go, oldest first
(function (global) {
  function put(key, list) {
    try { localStorage.setItem(key, JSON.stringify(list)); return true; } catch (e) { return false; }
  }
  function save(key, list, max) {
    if (list.length <= max && put(key, list)) return { ok: true };
    // Find how many must go by trying, then put everything back as it was. The old text fitted
    // before and nothing else runs in between, so it fits again.
    var before = null;
    try { before = localStorage.getItem(key); } catch (e) { return {}; }
    for (var drop = Math.max(1, list.length - max); drop < list.length; drop++) {
      if (!put(key, list.slice(0, list.length - drop))) continue;
      if (before === null) localStorage.removeItem(key); else localStorage.setItem(key, before);
      return { drop: drop };
    }
    return {};
  }
  global.MickleKeep = {
    save: save,
    saveWithout: function (key, list, drop) { return put(key, list.slice(0, list.length - drop)); },
    oldest: function (list, drop) { return list.slice(list.length - drop).reverse(); },
  };
})(window);
