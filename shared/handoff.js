// Hands pictures and movies from one game to the next, through the browser's big storage (IndexedDB):
// DreamLens -> DreamReel. Nothing leaves the device.
//   MickleHandoff.give([{ blob, name }]) -> promise, once they're stored. Then go to the other game's page
//   MickleHandoff.take()                 -> promise of File objects, oldest first. They're gone from the storage after it
(function (global) {
  'use strict';
  function run(fn) {
    return new Promise(function (ok, fail) {
      var r = indexedDB.open('mickleHandoff', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('files', { autoIncrement: true }); };
      r.onerror = function () { fail(r.error); };
      r.onsuccess = function () {
        var d = r.result, t = d.transaction('files', 'readwrite'), got = fn(t.objectStore('files'));
        t.oncomplete = function () { d.close(); ok(got && got.result); };
        t.onabort = t.onerror = function () { d.close(); fail(t.error); };
      };
    });
  }
  global.MickleHandoff = {
    give: function (list) { return run(function (s) { s.clear(); list.forEach(function (f) { s.add({ blob: f.blob, name: f.name }); }); }); },
    take: function () {
      return run(function (s) { var q = s.getAll(); q.onsuccess = function () { s.clear(); }; return q; })
        .then(function (l) { return (l || []).map(function (f) { return new File([f.blob], f.name, { type: f.blob.type }); }); });
    }
  };
})(window);
