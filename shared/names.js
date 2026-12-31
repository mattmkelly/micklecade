// Names kids make up: any silly word is fine ("Blorpo"), a naughty one isn't.
// Plain <script src="../../shared/names.js"></script> before game.js.
//   MickleNames.ok(text)    -> false if there's a naughty word in it, also a disguised one (b.u.t.t, bu77, buuutt)
//   MickleNames.clean(text) -> the name as it's kept: letters, numbers and a little punctuation, no odd spaces
//   MickleNames.surprise()  -> a made-up monster name
//   MickleNames.MAX         -> the most letters a name can have
// Swear words, slurs, grown-up words, potty words and mean words are all out, as in Secret Word.
// To block another word or allow one, just change the lists here.
(function (global) {
  'use strict';
  var MAX = 20;
  var words = function (s) { return s.trim().split(/\s+/); };

  // Not allowed anywhere, also in the middle of a longer word
  var ANYWHERE = words(
    'fuck fuk fuq phuck phuk shit shyt bitch biatch beotch cunt nigger nigga nigg faggot whore slut skank penis vagina ' +
    'pussy dildo porn jizz wank twat piss boob bastard douche asshole arsehole jackass badass fatass dumbass smartass asshat ' +
    'dickhead cocksuck ballsack nutsack scrotum testicle orgasm hentai bollock schlong goddamn damnit dammit ' +
    'poop fart butt peepee weewee doodoo diarrhea diarrhoea pedophile rapist molest suicide killyourself hitler nazi ' +
    'cocaine retard wetback raghead towelhead stupid idiot moron');
  // Not allowed as a word of its own (so "Hellboy", "Peacock" and "Saturday" are fine), nor with one of these endings
  var ALONE = words(
    'ass azz arse tit titty titties titi tity dick dik dicky cock kock cum cumming hell damn crap crappy bum bummy turd poo pee anal anus ' +
    'sex sexy nude rape clit pube pubic semen boner horny hooker milf thot orgy pedo prick bugger ' +
    'fag homo dyke tranny coon chink spic kike gook jap paki beaner tard negro heil kkk kys ' +
    'heroin meth wtf stfu omfg lmfao fck fuc fcuk btch sht dumb suck caca');
  var ENDINGS = '(?:s|es|ed|er|ers|ing|in|head|face|hole|wad|hat|butt)?';
  // Good words with one of those inside; they are taken out before looking
  var GOOD = words(
    'button butter buttress butte farther farthing farthest shitake shiitake scunthorpe therapist snigger niggl ' +
    'swank twater oxymoron ashkenazi pecker picker cumin titer titin peer peein spice spicin sexes sucker cocker bummer annal');
  var LOOKS = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', 9: 'g', '@': 'a', $: 's', '!': 'i', '|': 'i', '+': 't' };

  // each letter may be held: "buuutt". A double one has to be there twice, or "Pop" would be a potty word
  var held = function (w) { return w.split('').map(function (c) { return c + '+'; }).join(''); };
  var good = new RegExp(GOOD.join('|'), 'g');
  var inside = new RegExp(ANYWHERE.map(held).join('|'));
  var alone = new RegExp('^(?:' + ALONE.map(held).join('|') + ')' + ENDINGS + '$');
  var whole = new RegExp('^(?:' + ANYWHERE.map(held).join('|') + ')' + ENDINGS + '$');
  var goodWord = new RegExp('^(?:' + GOOD.join('|') + ')s?$');

  function plain(text) { return String(text).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
  function naughty(list) {
    // the words one by one
    if (list.some(function (w) { return !goodWord.test(w) && (alone.test(w) || inside.test(w.replace(good, '-'))); })) return true;
    // and a word cut into pieces: "b u t t", "bu tt". Only whole pieces, so "Push It" is fine
    for (var a = 0; a < list.length; a++) {
      for (var b = a + 1, run = list[a]; b < list.length; b++) {
        run += list[b];
        if (alone.test(run) || whole.test(run)) return true;
      }
    }
    return false;
  }
  function ok(text) {
    var t = plain(text).replace(/['\u2019]ll\b/g, ' will').replace(/['\u2019]/g, '');
    // numbers and signs that stand in for letters, where they touch a letter. A 1 can be an i or an l,
    // or they are only numbers
    return ['i', 'l', ' '].every(function (one) {
      var s = t.replace(/\S+/g, function (w) {
        if (!/[a-z]/.test(w)) return w;
        return w.replace(/[!|+]+$/, '').replace(/[0-9@$!|+]/g, function (c) { return one === ' ' || c === '1' || c === '!' || c === '|' ? one : LOOKS[c] || c; });
      });
      return !naughty(s.split(/[^a-z]+/).filter(Boolean));
    });
  }
  function clean(text) {
    return String(text).normalize('NFC').replace(/\u2019/g, "'").replace(/[^A-Za-z\u00c0-\u024f0-9 '.!?-]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX).trim();
  }

  var FIRST = words('Blor Snor Wob Glim Zor Mum Fuzz Grum Squi Bloo Dro Kri Mof Noo Yum Ploo Goo Triz');
  var LAST = words('po gle bly zle mbo by dle ggo xo la zo');
  var TITLES = ['', '', '', '', 'Sir ', 'Captain ', 'Princess ', 'Professor ', 'Baby ', 'King ', 'Queen '];
  var AFTER = ['', '', '', '', ' the Great', ' the Silly', ' the Fluffy', ' the Brave'];
  var pick = function (l) { return l[Math.floor(Math.random() * l.length)]; };
  function surprise() {
    for (;;) {
      var title = pick(TITLES), name = title + pick(FIRST) + pick(LAST) + (title ? '' : pick(AFTER));
      if (name.length <= MAX && ok(name)) return name;
    }
  }

  global.MickleNames = { ok: ok, clean: clean, surprise: surprise, MAX: MAX };
})(window);
