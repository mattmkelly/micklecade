// DreamDraw PIXEL ART section data (window.DrawPixel): the pixel palette, pixel lessons and example art.
//
// Pixel art is written as rows of letters, one letter per pixel; '.' is an empty pixel. Each letter is a colour in PIX
// (a lesson's `alias` lets two letters share a colour, so the same colour can go on in different steps).
// `half: true` means each row is only the LEFT half and the right half is its mirror image (most sprites are symmetric).
// A still lesson has `art` and steps with `keys` (the letters that step adds). An animated lesson has `frames` (several
// arts) and steps with `frame`, like the Motion Lab flipbooks; `play: true` is the press-PLAY step.
(function () {
  'use strict';
  // [letter, colour, name] -- the kids' palette, in the order the swatches appear
  const PIX = [
    ['k', '#1a1c2c', 'BLACK'], ['G', '#566c86', 'DARK GRAY'], ['g', '#94b0c2', 'GRAY'], ['w', '#f4f4f4', 'WHITE'],
    ['R', '#9e2835', 'DARK RED'], ['r', '#e43b44', 'RED'], ['m', '#f6a0c8', 'PINK'], ['d', '#b4521f', 'RUST'],
    ['o', '#f77622', 'ORANGE'], ['y', '#feae34', 'GOLD'], ['Y', '#fee761', 'YELLOW'], ['s', '#f2c69b', 'TAN'],
    ['n', '#7a4428', 'BROWN'], ['L', '#2b7a3d', 'DARK GREEN'], ['l', '#63c74d', 'GREEN'], ['c', '#41a6f6', 'SKY BLUE'],
    ['b', '#3b5dc9', 'BLUE'], ['B', '#29366f', 'NAVY'], ['v', '#7b4bb8', 'VIOLET'], ['p', '#b55088', 'PLUM']
  ];

  // ---------------------------------------------------------------- art
  const heart = [
    '.kk..kk.',
    'krrkkrrk',
    'krwrrrrk',
    'krrrrrrk',
    '.krrrrk.',
    '..krrk..',
    '...kk...',
    '........'
  ];
  const smiley = [
    '...kkkk...',
    '..kyyyyk..',
    '.kyyyyyyk.',
    'kyyeyyeyyk',
    'kyyeyyeyok',
    'kyyyyyyyok',
    'kyeyyyyeok',
    '.kyeeeeok.',
    '..kooook..',
    '...kkkk...'
  ];
  // the MickleCade friends, as cute pixel heads (left halves; the right half is the mirror image)
  const snowbell = [
    '..kk....', '.kwwk...', '.kwmk...', '.kwmk...', '.kwmk...', '.kwmk...', '.kwwkkkk', 'kwwwwwww',
    'kwwewwww', 'kwwewwww', 'kmmwwwwm', 'kwwwwwew', 'kgwwwwwe', '.kgwwwww', '..kggggg', '...kkkkk'
  ];
  const snowBlink = snowbell.slice(); snowBlink[8] = 'kwwwwwww'; snowBlink[9] = 'kweewwww';
  const bowie = [
    '..kk....', '.kook...', '.kork...', '.kork...', '.kork...', '.kork...', '.kookkkk', 'kooooooo',
    'kooeoooo', 'kooeoooo', 'kooooYYm', 'kdooYYYY', 'kdooYYeY', '.kdooYYe', '..kddooo', '...kkkkk'
  ];
  const freddy = [
    '..kkkkkk', '.kbbbbbb', '.kbbbbbY', 'kkbbbbbb', 'kgkkkkkk', 'kGgggggg', '.kgggggg', '.kgegggg',
    '.kgegggg', '.kgggwww', '.kGgwwwk', '.kGgwwew', '..kGgwwe', '...kGggg', '....kkkk', '........'
  ];
  const phineas = [
    '........', '..kkk...', '.kwwwk..', '.kwewk..', '.kwwwkkk', 'klllllll', 'klllllll', 'kllmllll',
    'klelllll', 'klleeeee', 'kLllllll', '.kLlYYYY', '.kLYYYYY', '..kLYYYY', '...kkkkk', '........'
  ];
  const squabble = [
    '........', '....kkkk', '...kBBBB', '..kBBBBB', '.kBBBBBB', '.kBwwwBB', 'kBwwwwwB', 'kBwewwww',
    'kBwewwww', 'kBwwwwoo', 'kBmwwwwo', '.kBwwwww', '.kBBwwww', '..kBBBBB', '...kkkkk', '........'
  ];
  const foxy = [
    'k.......', 'kk......', 'kok.....', 'kdok....', 'kddokkkk', 'kdoooooo', 'kooooooo', 'kooeoooo',
    'kooeoooo', 'kwwooooo', '.kwwwooo', '..kwwwwk', '...kwwww', '....kkkk', '........', '........'
  ];
  const panda = [
    '........', '.kkk....', 'kkkkkkkk', 'kkkwwwww', 'kkwwwwww', 'kwwwwwww', 'kwwkkwww', 'kwkwkwww',
    'kwkkkwww', 'kwwwwwwk', 'kmwwwwew', 'kwwwwwwe', '.kgwwwww', '..kggggg', '...kkkkk', '........'
  ];
  // Rita is a whole picture, because her bow is only on one side
  const mirror = (rows) => rows.map((q) => q + q.split('').reverse().join(''));
  const put = (rows, y, x, str) => { rows[y] = rows[y].slice(0, x) + str + rows[y].slice(x + str.length); };
  const rita = mirror([
    '........', '.kkk....', 'kdsdkkkk', 'kdsddddd', '.kdddddd', 'kddddddd', 'kddedddd', 'kddedddd',
    'kdddssss', 'kmdssssk', 'kddssses', '.kndssse', '..knnddd', '...kkkkk', '........', '........'
  ]);
  put(rita, 0, 10, 'mm.mm'); put(rita, 1, 10, 'mmpmm'); put(rita, 2, 10, 'mm.mm');
  // Bowie hopping, on a 20 x 20 grid: down on the ground, rising, up high, coming down; his shadow stays on the ground
  function hop(up, shadow) {
    const E = '..........', r = [];
    for (let i = 0; i < 3 - up; i++) r.push(E);
    bowie.forEach((q) => r.push('..' + q));
    while (r.length < 19) r.push(E);
    r.push(shadow);
    return r;
  }
  const bowieHop = [hop(0, '.....GGGGG'), hop(2, '......GGGG'), hop(3, '.......GGG'), hop(2, '......GGGG')];
  const potion = [
    '........', '......kk', '.....knn', '.....kkk', '......kg', '......kg', '.....kgg', '....kggg',
    '...kvvvv', '..kvwvvv', '..kvwvvv', '..kvvvvv', '..kBvvvv', '...kBBvv', '....kkkk', '........'
  ];
  const sunset = [
    'bbbbbbbbbbbbbbbb',
    'bbbbbbbbbbbbbbbb',
    'bbbbbbbbbbbbbbbb',
    'bpbpbpbpbpbpbpbp',
    'pbpbpbpbpbpbpbpb',
    'pppppppppppppppp',
    'pppppppppppppppp',
    'popopopopopopopo',
    'opopopYYYYpopopo',
    'ooooYYYYYYYYoooo',
    'oooYYYYYYYYYYooo',
    'ooYYYYYYYYYYYYoo',
    'BBBBBBBBBBBBBBBB',
    'BBBcBBYYYYBBcBBB',
    'BcBBBBBYYBBBBBcB',
    'BBBBcBBBBBBcBBBB'
  ];
  const star = [
    '........', '.......k', '......ky', '......ky', '.....kyY', 'kkkkkkyY', 'kyyyyyyY', '.kyyyyyy',
    '..kyyeyy', '...kyeyy', '...kyyyy', '..kyyyyy', '.kyyyokk', '.kyokk..', '.kkk....', '........'
  ];
  // slime: sitting, squashed (getting ready), stretched (jumping), up high
  const E8 = '........';
  const slimeA = [E8, E8, E8, E8, E8, E8, E8, '....kkkk', '...kllll', '..klwlll', '..klllel', '.kllllel', '.kllllll', '.kLLllll', '.kLLLLLL', '..kkkkkk'];
  const slimeB = [E8, E8, E8, E8, E8, E8, E8, E8, E8, E8, '..kkkkkk', '.kllwlll', 'kllllell', 'kLLlllll', 'kLLLLLLL', '.kkkkkkk'];
  const slimeC = [E8, '.....kkk', '....klll', '...klwll', '...kllel', '...kllel', '...kllll', '...kllll', '...kLlll', '...kLLll', '....kLLL', '.....kkk', E8, E8, E8, '....GGGG'];
  const slimeD = [E8, '....kkkk', '...kllll', '..klwlll', '..klllel', '.kllllel', '.kllllll', '.kLLllll', '.kLLLLLL', '..kkkkkk', E8, E8, E8, E8, E8, '.....GGG'];
  // coin: face on, turning, edge on, turning back
  const coinA = [E8, E8, '.....kkk', '....kyyy', '...kyYyy', '..kyYyyy', '..kyYyyd', '..kyyyyd', '..kyyyyd', '..kyyyyd', '..koyyyd', '..koyyyy', '...kooyy', '....kooo', '.....kkk', E8];
  const coinB = [E8, E8, '......kk', '.....kyy', '....kYyy', '....kYyy', '....kYyd', '....kyyd', '....kyyd', '....kyyd', '....koyd', '....koyy', '....kooy', '.....koo', '......kk', E8];
  const coinC = [E8, E8, '......kk'].concat(Array(11).fill('......ko'), ['......kk', E8]);

  // ---------------------------------------------------------------- lessons
  const lessons = [
    { id: 'px-heart', name: 'PIXEL HEART', word: 'OUTLINE + FILL', art: heart, steps: [
      { keys: 'k', say: 'Pixel art is made of tiny squares called PIXELS. Tap one square at a time. First the black OUTLINE: copy it square by square.' },
      { keys: 'r', say: 'Now FILL the inside with red. Tip: the FILL bucket does it in one tap!' },
      { keys: 'w', say: 'One white pixel near the top makes it SHINY. That is called a HIGHLIGHT.' }
    ] },
    { id: 'px-smiley', name: 'HAPPY FACE', word: 'SHADING', art: smiley, alias: { e: 'k' }, steps: [
      { keys: 'k', say: 'The outline of a circle in pixels is little steps, like stairs. Copy the black outline.' },
      { keys: 'y', say: 'Fill it in with gold.' },
      { keys: 'o', say: 'SHADING: put orange, a darker color, on the bottom and the side away from the light. Now it looks round!' },
      { keys: 'e', say: 'Two eyes and a big smile.' }
    ] },
    { id: 'px-snowbell', name: 'PIXEL SNOWBELL', word: 'MIRROR', art: snowbell, half: true, alias: { e: 'k' }, steps: [
      { keys: 'k', say: 'Snowbell is the same on both sides. Turn on MIRROR and everything you draw on one side shows up on the other side too! Start with the outline and her long ears.' },
      { keys: 'w', say: 'Fill her in with white. The FILL bucket is quickest!' },
      { keys: 'g', say: 'A little gray along the bottom is her shadow side. It makes her look round.' },
      { keys: 'm', say: 'Pink inside the ears, rosy cheeks and a pink nose.' },
      { keys: 'e', say: 'Two eyes and a happy smile. Hi, Snowbell!' }
    ] },
    { id: 'px-potion', name: 'MAGIC POTION', word: 'HIGHLIGHT', art: potion, half: true, steps: [
      { keys: 'k', say: 'A round bottle with a skinny neck. Use MIRROR and draw the black outline.' },
      { keys: 'n', say: 'A brown cork on top.' },
      { keys: 'g', say: 'Gray for the empty glass at the top.' },
      { keys: 'v', say: 'Fill the bottle with magic violet potion.' },
      { keys: 'B', say: 'Darker navy shading at the bottom: the potion is deep there.' },
      { keys: 'w', say: 'A white HIGHLIGHT on one side. It shows the glass is shiny. Highlights make everything look real!' }
    ] },
    { id: 'px-sunset', name: 'DITHER SUNSET', word: 'DITHERING', art: sunset, steps: [
      { keys: 'b', say: 'A sky with three bands of color. Start with blue at the top.' },
      { keys: 'p', say: 'Plum in the middle. See the checkerboard where blue and plum meet? That is DITHERING. It blends two colors without making a new one!' },
      { keys: 'o', say: 'Orange at the bottom, with another dithered checkerboard row.' },
      { keys: 'Y', say: 'A big yellow sun setting into the sea.' },
      { keys: 'Bc', say: 'Dark navy sea with little sky-blue sparkles.' }
    ] },
    { id: 'px-slime', name: 'BOUNCY SLIME', word: 'PIXEL ANIMATION', frames: [slimeA, slimeB, slimeC, slimeD], half: true, alias: { e: 'k' }, fps: 6, steps: [
      { frame: 0, say: 'Animation in pixels works like a flipbook. Frame 1: a slime sitting on the ground. MIRROR helps!' },
      { frame: 1, say: 'Frame 2: tap COPY, then make it SQUASH down flat and wide, getting ready to jump.' },
      { frame: 2, say: 'Frame 3: BOING! Tall and skinny as it jumps. Its shadow stays on the ground.' },
      { frame: 3, say: 'Frame 4: round again, way up high.' },
      { frame: 3, play: true, say: 'Press PLAY! Boing, boing, boing.' }
    ] },
    { id: 'px-coin', name: 'SPINNING COIN', word: 'TURNING', frames: [coinA, coinB, coinC, coinB], half: true, fps: 8, steps: [
      { frame: 0, say: 'Frame 1: a gold coin, face on. Shade the bottom orange and add a highlight.' },
      { frame: 1, say: 'Frame 2: the coin turns, so it looks thinner.' },
      { frame: 2, say: 'Frame 3: edge on, just a skinny line.' },
      { frame: 3, say: 'Frame 4: thin again as it turns back. COPY frame 2 by tapping it, then COPY.' },
      { frame: 3, play: true, say: 'PLAY it! A spinning coin to collect.' }
    ] },
    { id: 'px-blink', name: 'SNOWBELL BLINKS', word: 'HOLD FRAMES', frames: [snowbell, snowbell, snowbell, snowBlink], half: true, alias: { e: 'k' }, fps: 4, steps: [
      { frame: 0, say: 'Frame 1: Snowbell with her eyes open. MIRROR makes it quicker!' },
      { frame: 1, say: 'Frames 2 and 3: COPY it, exactly the same. Repeating a frame HOLDS it, so Snowbell stays still for a moment.' },
      { frame: 2, say: 'Frame 3: COPY again.' },
      { frame: 3, say: 'Frame 4: COPY, then close her eyes: just a little line of black pixels.' },
      { frame: 3, play: true, say: 'PLAY! Snowbell waits, then blinks. Holding frames is how animators control timing.' }
    ] }
  ];
  const examples = [
    { name: 'FREDDY', art: freddy, half: true, alias: { e: 'k' } },
    { name: 'SNOWBELL', art: snowbell, half: true, alias: { e: 'k' } },
    { name: 'BOWIE', art: bowie, half: true, alias: { e: 'k' } },
    { name: 'PHINEAS', art: phineas, half: true, alias: { e: 'k' } },
    { name: 'SQUABBLE', art: squabble, half: true, alias: { e: 'k' } },
    { name: 'RITA', art: rita, alias: { e: 'k' } },
    { name: 'FOXY', art: foxy, half: true, alias: { e: 'k' } },
    { name: 'PANDA', art: panda, half: true, alias: { e: 'k' } },
    { name: 'BOWIE HOPS', frames: bowieHop, half: true, alias: { e: 'k' }, fps: 8 },
    { name: 'SNOWBELL BLINKS', frames: [snowbell, snowbell, snowbell, snowBlink], half: true, alias: { e: 'k' }, fps: 4 },
    { name: 'SPINNING COIN', frames: [coinA, coinB, coinC, coinB], half: true, fps: 8 },
    { name: 'BOUNCY SLIME', frames: [slimeA, slimeB, slimeC, slimeD], half: true, alias: { e: 'k' }, fps: 6 }
  ];

  window.DrawPixel = {
    PIX, lessons, examples, studioPic: 2, examplesPic: 1,
    room: { id: 'pixel', name: 'PIXEL ART', age: 'AGES 6+', blurb: 'Tiny squares, big art: draw and animate pixel by pixel.', color: '#10b981', lessons }
  };
})();
