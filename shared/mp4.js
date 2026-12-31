// Movies as MP4 in browsers that can only record WebM (Firefox). Chrome, Edge and Safari record MP4
// themselves, and then nothing here is loaded or run.
//
//   MickleMp4.from(blob, bits, onProgress)   a promise of the movie as an MP4 blob. onProgress gets 0..1.
// If this browser can't do it either, the promise gives back the blob it was handed: always look at its type.
(function (global) {
  'use strict';
  var BASE = new URL('mediabunny/', document.currentScript.src).href;
  var STUCK = 30000;   // ms without any progress before giving up

  // Firefox leaves the reserved bits empty in the H.264 header it hands out, and strict players then show
  // no picture (https://bugzilla.mozilla.org/show_bug.cgi?id=2031056). The standard wants them all set.
  function tidy(buffer) {
    var b = new Uint8Array(buffer);
    for (var i = 4; i < b.length - 12; i++) {
      if (b[i] === 0x61 && b[i + 1] === 0x76 && b[i + 2] === 0x63 && b[i + 3] === 0x43) {   // 'avcC', near the start
        b[i + 8] |= 0xFC;   // then version, profile, compatibility, level, NAL length size, SPS count
        b[i + 9] |= 0xE0;
        break;
      }
    }
    return b;
  }

  function convert(blob, bits, onProgress) {
    var beat = null, timer = 0, gaveUp = false;
    var stuck = new Promise(function (ok, fail) {
      (function check(last) {
        timer = setTimeout(function () {
          if (beat !== last) { check(beat); return; }
          gaveUp = true;
          fail(new Error('no progress'));
        }, STUCK);
      })(null);
    });
    var conversion = null;
    var work = import(BASE + 'mediabunny.min.js').then(function (B) {
      return B.canEncodeVideo('avc').then(function (can) {
        if (!can) throw new Error('no H.264 here');
        return B.canEncodeAudio('aac');
      }).then(function (can) {
        // Firefox has no AAC encoder of its own
        if (!can) return import(BASE + 'aac-encoder.min.js').then(function (A) { A.registerAacEncoder(); });
      }).then(function () {
        var target = new B.BufferTarget();
        return B.Conversion.init({
          input: new B.Input({ source: new B.BlobSource(blob), formats: B.ALL_FORMATS }),
          output: new B.Output({ format: new B.Mp4OutputFormat({ fastStart: 'in-memory' }), target: target }),
          video: { codec: 'avc', bitrate: bits, frameRate: 30, forceTranscode: true },
          audio: { codec: 'aac', bitrate: 128000, forceTranscode: true }
        }).then(function (c) {
          // a movie that lost its picture or its sound is worse than a WebM
          if (!c.isValid || c.discardedTracks.length) throw new Error('a track could not be converted');
          if (gaveUp) throw new Error('too late');
          conversion = c;
          c.onProgress = function (p) { beat = {}; if (!gaveUp && onProgress) onProgress(p); };
          return c.execute();
        }).then(function () { return new Blob([tidy(target.buffer)], { type: 'video/mp4' }); });
      });
    });
    return Promise.race([work, stuck]).finally(function () {
      clearTimeout(timer);
      if (gaveUp && conversion) conversion.cancel().catch(function () {});
    });
  }

  global.MickleMp4 = {
    from: function (blob, bits, onProgress) {
      // the tablet app keeps whatever its own recorder made: converting there could take very long
      if (/mp4/.test(blob.type) || global.MickleNative || !global.VideoEncoder) return Promise.resolve(blob);
      return convert(blob, bits, onProgress).catch(function (e) {
        console.warn('MP4:', e);
        return blob;
      });
    }
  };
})(window);
