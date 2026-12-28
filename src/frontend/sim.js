/* 進化シミュレーション本体(描画には依存しない。Node でも動く)
 * 種ごとに遺伝子と生息地別の個体数を持ち、競争・捕食・環境適合で増減する。
 * 変異はランダムで、残るかどうかは適応度だけで決まる。 */
(function (root) {
  'use strict';

  /* SX: 世界の横の引きのばし。CORE から右の沖は、画面の端まで海を映すための景色で、すめる広さには数えない（数えると海の生き物が増え、進化のつり合いが変わる） */
  const SX = 1.6, CORE = 2800 * SX, W = 3040 * SX, H = 320;
  /* 生息地。ax:海→陸の軸での位置 dry:乾燥 dT:気温の差 nut:植物の育ちやすさ near:行き来できる隣 */
  const BIO = [
    { n: '深海', ax: 0, dry: 0, dT: 0, nut: 0, near: [1, 2] },
    { n: '外洋', ax: 1, dry: 0, dT: 0, nut: .8, near: [0, 2] },
    { n: '浅瀬', ax: 2, dry: 0, dT: 1, nut: 1.5, near: [0, 1, 3] },
    { n: '海辺', ax: 3, dry: .3, dT: 1, nut: 1.1, near: [2, 4, 7] },
    { n: '湿地', ax: 3.5, dry: .05, dT: 2, nut: 1.5, near: [3, 5] },
    { n: '森', ax: 4.1, dry: .25, dT: 2, nut: 1.6, near: [4, 6] },
    { n: '草原', ax: 4.3, dry: .55, dT: 2, nut: 1.25, near: [5, 8, 7] },
    { n: '砂漠', ax: 4.5, dry: 1, dT: 11, nut: 1.15, near: [8, 3, 6] },
    { n: '山地', ax: 4.7, dry: .5, dT: -8, nut: 1.2, near: [6, 7, 9] },
    { n: '雪山', ax: 4.9, dry: .55, dT: -20, nut: .85, near: [8] }
  ];
  const NH = BIO.length, HAB = BIO.map(b => b.n), none = () => new Array(NH).fill(0);
  const CHEMO = 0, PHOTO = 1, HETERO = 2;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const smooth = (v, a, b) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
  const gauss = () => (Math.random() + Math.random() + Math.random() + Math.random() - 2) * 1.0;
  const pick = a => a[Math.floor(Math.random() * a.length)];

  /* ---------- 地形 ---------- */
  const KNOTS = [[0, 292], [120, 300], [260, 286], [330, 215], [400, 178], [480, 159], [560, 148], [640, 139], [690, 132], [705, 143], [748, 146], [766, 132], [802, 131], [814, 141], [852, 143], [868, 130],
    [950, 121], [1060, 126], [1210, 115], [1330, 111], [1450, 116], [1570, 107], [1625, 92], [1680, 60], [1712, 49], [1748, 66], [1792, 82], [1838, 58], [1854, 47], [1868, 47], [1886, 62], [1950, 88], [2010, 105],
    [2080, 113], [2150, 104], [2220, 115], [2290, 106], [2360, 119], [2430, 135], [2500, 148], [2560, 157], [2620, 177], [2680, 216], [2740, 272], [2800, 290], [2880, 300], [2960, 291], [3040, 296]].map(([x, y]) => [x * SX, y]);
  const VOLC = Math.round(1861 * SX), LAKES = [[692, 764, 135], [804, 866, 133]].map(([a, b, y]) => [Math.round(a * SX), Math.round(b * SX), y]);
  const LAND = [[640, 885, 4], [885, 1230, 5], [1230, 1585, 6], [1585, 2015, 8], [2015, 2435, 7]].map(([a, b, h]) => [Math.round(a * SX), Math.round(b * SX), h]);
  const terrain = new Array(W);
  for (let x = 0, k = 0; x < W; x++) {
    while (k < KNOTS.length - 2 && x > KNOTS[k + 1][0]) k++;
    const [x0, y0] = KNOTS[k], [x1, y1] = KNOTS[k + 1];
    const t = (x - x0) / (x1 - x0), s = t * t * (3 - 2 * t) * .5 + t * .5;
    terrain[x] = Math.round(y0 + (y1 - y0) * s + Math.sin(x * .13) * 1.6 + Math.sin(x * .047 + 2) * 2.4);
  }
  const seaY = sea => Math.round(150 - sea * 55);
  /* x ごとの生息地(0 は沖合。深海と外洋が重なっている) */
  const baseBio = new Uint8Array(W).fill(3);
  for (const [a, b, h] of LAND) for (let x = a; x < b; x++) baseBio[x] = h === 8 && terrain[x] < 78 ? 9 : h;
  function zoneMap(sea) {
    const y = seaY(sea), m = new Uint8Array(W);
    for (let x = 0; x < W; x++) { const d = terrain[x] - y, lake = baseBio[x] === 4 && d < 4; m[x] = d > 60 ? 0 : d > 8 ? 2 : d > -8 && !lake ? 3 : baseBio[x]; }
    return m;
  }
  function zones(sea) {
    const z = BIO.map(() => []), m = zoneMap(sea);
    for (let x = 0; x < W; x++) { z[m[x]].push(x); if (!m[x]) z[1].push(x); }
    return z;
  }

  /* ---------- 分類 ----------
   * k:栄養 cx:複雑さの範囲 hab:すめる範囲 sz:大きさの上限 cap:同時にいられる種数 */
  const CLS = {
    bact: { n: '細菌・古細菌', k: 0, cx: [.01, .1], hab: [0, 5], sz: .2, cap: 3, col: '#d9904a' },
    cyan: { n: 'シアノバクテリア', k: 1, cx: [.01, .14], hab: [.8, 3], sz: .2, cap: 3, col: '#4fc3a1' },
    alga: { n: '藻類', k: 1, cx: [.12, .36], hab: [.8, 3], sz: .5, cap: 4, col: '#5fae6a' },
    moss: { n: 'コケ植物', k: 1, cx: [.24, .4], hab: [2.7, 4.4], sz: .22, cap: 3, dry: [0, 0.5], cold: -15, col: '#a3bf4c' },
    fern: { n: 'シダ植物', k: 1, cx: [.34, .52], hab: [2.7, 4.6], sz: .62, cap: 4, dry: [0, 0.45], cold: 6, col: '#7fbf4f' },
    gymn: { n: '裸子植物', k: 1, cx: [.46, .66], hab: [2.9, 5], sz: 1, cap: 5, dry: [0.1, 0.6], cold: -6, col: '#4b9a5c' },
    angi: { n: '被子植物', k: 1, cx: [.56, .85], hab: [2.8, 5], sz: .95, cap: 8, dry: [0, 1], cold: 2, col: '#e59ac0' },
    prot: { n: '原生生物', k: 2, cx: [.01, .21], hab: [0, 3], sz: .25, cap: 3, col: '#c9b18a' },
    cnid: { n: '刺胞動物', k: 2, cx: [.22, .36], hab: [0, 2.4], sz: .6, cap: 2, col: '#d7a5ee' },
    worm: { n: '環形動物', k: 2, cx: [.22, .4], hab: [0, 4], sz: .3, cap: 2, dry: [0, 0.4], cold: -15, col: '#d98880' },
    moll: { n: '軟体動物', k: 2, cx: [.26, .66], hab: [0, 4.15], sz: .65, cap: 3, dry: [0, 0.45], cold: -15, col: '#b79be0' },
    arth: { n: '甲殻類', k: 2, cx: [.27, .5], hab: [0, 3.2], sz: .45, cap: 4, dry: [0, 0.45], cold: -15, col: '#ef8354' },
    arac: { n: 'クモ・サソリ類', k: 2, cx: [.32, .52], hab: [3, 5], sz: .28, cap: 3, dry: [0.1, 1], cold: 5, col: '#a9826a' },
    insc: { n: '昆虫', k: 2, cx: [.34, .62], hab: [2.9, 5], sz: .28, cap: 6, dry: [0, 1], cold: 2, col: '#f0c04c', fly: 1 },
    fish: { n: '魚類', k: 2, cx: [.32, .58], hab: [0, 2.6], sz: .9, cap: 5, col: '#5db7d8' },
    amph: { n: '両生類', k: 2, cx: [.42, .6], hab: [2.7, 3.7], sz: .55, cap: 4, dry: [0, 0.4], cold: 5, col: '#62d0b0' },
    rept: { n: '爬虫類', k: 2, cx: [.5, .74], hab: [.9, 5], sz: .85, cap: 8, dry: [0, 1], cold: 9, col: '#9ccc3c', fly: 1 },
    dino: { n: '恐竜', k: 2, cx: [.6, .82], hab: [2.8, 5], sz: 1, cap: 8, dry: [0, 0.85], cold: 5, col: '#f2705a' },
    bird: { n: '鳥類', k: 2, cx: [.7, .92], hab: [2.2, 5], sz: .55, cap: 7, dry: [0, 0.9], cold: -15, col: '#8fd3ff', fly: 1 },
    mamm: { n: '哺乳類', k: 2, cx: [.62, 1], hab: [.8, 5], sz: .95, cap: 11, dry: [0, 1], cold: -15, col: '#ffd36b', fly: 1 }
  };
  /* どの分類から、どの条件で新しい分類が枝分かれしうるか [元, 先, 必要な複雑さ, 起こる場所] */
  const BRANCH = [
    ['cyan', 'alga', .12, 1], ['alga', 'moss', .25, 3], ['moss', 'fern', .35, 3], ['fern', 'gymn', .47, 3], ['gymn', 'angi', .57, 3],
    ['prot', 'cnid', .18, 0], ['prot', 'worm', .19, 0], ['worm', 'moll', .27, 0], ['worm', 'arth', .29, 0], ['worm', 'fish', .31, 0], ['arth', 'arac', .36, 3], ['arth', 'insc', .38, 3],
    ['fish', 'amph', .43, 2], ['amph', 'rept', .54, 3], ['rept', 'dino', .63, 3], ['rept', 'mamm', .66, 3], ['dino', 'bird', .73, 3]
  ];
  const MIND = { mamm: '道具を使う霊長類', dino: '知恵を持つ恐竜人', rept: '知恵を持つトカゲ人', amph: '知恵を持つカエル人', bird: 'ことばを話す鳥', insc: '都市をつくる昆虫人', arac: '網で語るクモ人', arth: '道具を使うカニ人', moll: '知恵を持つタコ', squid: '知恵を持つイカ', ink: 'インクリング' }; // squid と ink は分類ではなく、軟体動物のうちのイカ
  const isMind = g => g.cx > .9 && g.sense > .72 && !!MIND[g.c] && (g.hab > 2.65 ? g.fly < .4 || g.c === 'bird' : g.c === 'moll' || g.c === 'arth');
  const isCeph = g => g.c === 'moll' && g.cx > (g.hab < 2.65 ? .4 : .66);
  /* イカとタコは、同じ軟体動物の中の体つきの違い。知性の呼び名と文明は mindKey で分ける */
  const isSquid = g => isCeph(g) && g.tail >= .5, mindKey = g => isSquid(g) ? 'squid' : g.c;
  /* インクリングは、文明が INK の段階まで進んだイカ。遺伝子だけでは決まらないので、しるし(ink)を付けて子孫にも伝える */
  const INK = 3, isInk = g => !!g.ink && isSquid(g) && isMind(g), nameKey = g => isInk(g) ? 'ink' : mindKey(g);
  /* 枝分かれのたびにイカとタコが入れ替わると不自然なので、たいていは親の体つきを受けつぐ */
  function keepArms(g, p) { if (isCeph(p) && (g.tail >= .5) !== (p.tail >= .5) && (isMind(p) || Math.random() < .85)) g.tail = p.tail; }

  /* ---------- 気候ごとの得意・不得意 ----------
     長い目で見た気候 C が、どの分類に味方するか(1 が普通)。luck は星ごとの偶然 */
  const bell = (x, m, w) => Math.exp(-((x - m) / w) * ((x - m) / w) / 2);
  const LANDER = ['arth', 'moll', 'arac', 'insc', 'amph', 'rept', 'dino', 'bird', 'mamm'], SWIMMER = ['cnid', 'worm', 'moll', 'arth', 'fish', 'rept', 'mamm'];
  function affinity(C, luck) {
    const t = C.temp, r = C.rain, o = C.o2, w = C.sea, v = C.volc, S = smooth;
    const land = {
      amph: .22 + 1.15 * bell(t, 23, 8) * S(r, .75, 1.5), rept: .35 + .95 * bell(t, 30, 8) * (1 - .6 * S(r, .8, 1.6)), dino: .35 + bell(t, 23, 6.5) * bell(r, 1.05, .45),
      mamm: .35 + bell(t, 6, 8) * (1 - .6 * S(r, 1.2, 1.6)) * (1 - .5 * S(w, .15, .5)), bird: .4 + .85 * S(w, .1, .6) + .35 * bell(t, 6, 10), insc: .35 + 1.05 * S(o, 23, 30) * S(t, 8, 20), arac: .35 + 1.1 * S(o, 15, 26) * (1 - S(r, .5, 1.1)),
      arth: .3 + .95 * S(w, .1, .5) * S(t, 12, 22), moll: .25 + 1.1 * S(r, 1.15, 1.6) * (1 - S(t, 14, 22)),
      moss: .6 + .5 * (1 - S(t, 0, 12)), fern: .5 + .75 * S(r, .8, 1.5) * S(t, 10, 20), gymn: .55 + .6 * (1 - S(t, 6, 18)) + .2 * (1 - S(r, .5, 1)), angi: .6 + .5 * bell(t, 19, 9)
    };
    const sea = {
      cnid: .4 + .9 * S(v, .7, 1.4) + .4 * (1 - S(o, 10, 18)), worm: .5 + .5 * S(v, .7, 1.4), moll: .5 + .7 * bell(t, 9, 8) + .3 * S(w, 0, .6), arth: .5 + .6 * S(o, 20, 30) + .35 * S(t, 18, 28),
      fish: .6 + .5 * bell(o, 20, 5), rept: .45 + .6 * S(t, 20, 28), mamm: .45 + .6 * (1 - S(t, 6, 16))
    };
    for (const m of [land, sea]) for (const c in m) m[c] *= luck[c] || 1;
    return { land, sea };
  }
  /* その先の子孫まで見こした、枝分かれの伸びしろ */
  const promise = (c, A) => Math.max(A[c] || 1, ...BRANCH.filter(b => b[0] === c && c !== 'arth').map(b => .85 * promise(b[1], A)).filter(v => A[c]));
  const affOf = (g, s) => (g.hab > 2.65 ? s.aff.land : s.aff.sea)[g.c] || 1;
  const isLord = (g, s) => s.lord[g.hab > 2.65 ? 1 : 0] === g.c;
  /* 軟体動物は体が単純なところから始まるので、主役の座を守っても知性に届く前に星が終わってしまう。
   * 主役でいる間だけ、枝分かれのたびに複雑さが WIT ずつ余分に育つ。
   * また、席が埋まると枝分かれが止まってしまうので、より複雑な新種なら、栄えている種にも RENEW ステップで取って代われる */
  const WIT = .03, RENEW = 220, wit = (g, s) => g.c === 'moll' && isLord(g, s) ? WIT : 0;
  function capOf(c, s) { // 主役でも席は 8 種まで。日陰の分類にも数種ぶんの席を残す
    const q = CLS[c]; if (q.k !== HETERO || c === 'prot') return Math.max(1, Math.round(q.cap * (q.k === PHOTO && s.aff.land[c] ? clamp(s.aff.land[c] * 1.15, .5, 1.3) : 1)));
    const a = Math.max(LANDER.includes(c) ? s.aff.land[c] : 0, SWIMMER.includes(c) ? s.aff.sea[c] : 0);
    return s.lord.includes(c) ? clamp(q.cap, 6, 8) : clamp(Math.round(q.cap * a), Math.min(4, q.cap), q.cap);
  }
  const benthic = g => g.c === 'worm' || (g.c === 'moll' && !isCeph(g)) || (g.c === 'arth' && !(g.neck > .6 && g.hab < 2));

  /* ---------- 名前 ---------- */
  const NA = ['ネク', 'アノ', 'ガル', 'ミク', 'トリ', 'オパ', 'ハル', 'ピカ', 'ディノ', 'リン', 'ユー', 'テト', 'バル', 'シノ', 'クシ', 'メガ', 'プロ', 'アル', 'エウ', 'ケラ', 'ドラ', 'ノト', 'ルカ', 'ゾア', 'フィロ', 'モル', 'ヴェン', 'サカ',
    'アム', 'イグ', 'ウロ', 'エオ', 'オル', 'カル', 'キノ', 'グリ', 'コエ', 'サウ', 'ステ', 'セラ', 'ソル', 'タラ', 'ティラ', 'デイ', 'ナノ', 'パラ', 'ヒプ', 'ブラ', 'ペル', 'マグ', 'ミオ', 'メソ', 'ヤヌ', 'ラム', 'レプ', 'ロフ', 'ヴァル'];
  const NB = ['ト', 'ロ', 'マ', 'リ', 'ド', 'バ', 'キ', 'ノ', 'ガ', 'レ', 'ピ', 'ラ', 'ス', 'ニ', 'タ', 'ル', 'モ', 'ゴ', 'ミ'];
  /* 語尾は分類ごとに分け、同じものを2つの分類で使わない。名前から仲間の見当がつき、別の分類と同じ名前にもならない */
  const ENDS = {
    bact: ['バクター', 'コッカス', 'モナス', 'スピラ'], cyan: ['システィス', 'ネマ', 'スピルリナ'], alga: ['フィタ', 'フィクス', 'フィルム'], moss: ['ブリウム', 'ムスクス', 'スファグナ'],
    fern: ['プテリス', 'フィリス', 'フロンド', 'カラミテス'], gymn: ['デンドロ', 'ストロブス', 'ピヌス', 'ザミア'], angi: ['フローラ', 'アンテス', 'カルパ', 'ロサ', 'フォリア', 'プシス'],
    prot: ['アメーバ', 'キリア', 'ゾーン'], cnid: ['メデューサ', 'ヒドラ', 'キュアネア'], worm: ['ネレイス', 'スコレックス', 'ヘルミス'], moll: ['ケラス', 'テウティス', 'コンカ', 'リムネア', 'リトス', 'ポドゥス'],
    arth: ['カリス', 'カルキヌス', 'アスピス', 'ポーダ'], arac: ['アラクネ', 'スコルピオ', 'テリディオン', 'ネフィラ'], insc: ['プテラ', 'エントマ', 'ミルメクス', 'コレオ', 'リベラ'],
    fish: ['イクティス', 'アカントゥス', 'レピドゥス', 'ピスキス', 'ケファルス'], amph: ['バトラクス', 'ラナ', 'ステガ', 'トリトン', 'ブフォ'], rept: ['リクス', 'サウラ', 'スクス', 'ケリス', 'オフィス', 'レピス', 'ラケルタ'],
    dino: ['ドン', 'サウルス', 'ケラトプス', 'ラプトル', 'ヴェナトル', 'ティタン', 'ミムス'], bird: ['オルニス', 'プテリクス', 'アビス', 'ラムフス', 'ペンナ'],
    mamm: ['テリウム', 'テリス', 'ミス', 'ヒップス', 'キオン', 'フェリス', 'ロフス', 'メリクス', 'ラゴス', 'トラグス']
  };
  const makeRoot = () => pick(NA) + pick(NB);

  function firstGenome() {
    return { c: 'bact', kind: CHEMO, cx: .02, size: .04, hab: 0, dry: 0, topt: 10, diet: 0, loco: .05, armor: 0, sense: 0, fly: 0, warm: 0,
      hue: 28, hue2: 190, neck: .2, tail: .5, bulk: .5, crest: .1, pat: .2, legs: .5, seed: Math.floor(rnd(1e9)) };
  }

  /* 星の生まれつきの個性 */
  const TYPES = [
    ['おだやかな星', '暑すぎず寒すぎず。だれが栄えるかは、偶然しだい。', {}],
    ['水の星', '海が広く、雨も多い。陸は小さな島々になりそう。', { sea: .35, rain: 1.25, temp: 19 }],
    ['砂の星', '暑く乾いた大地。水を守れる体が生き残る。', { temp: 28, rain: .5, sea: -.3 }],
    ['氷の星', '凍える大地。熱を守れる体が試される。', { temp: 7, rain: .85, sea: -.2 }],
    ['密林の星', '蒸し暑く、雨がやまない。水辺の生き物には天国。', { temp: 24, rain: 1.6 }],
    ['火山の星', '大地が燃えつづける。海の底の熱が豊かさを生む。', { volc: 1.3, temp: 22 }],
    ['まぶしい星', '強い日光で酸素が濃くなる。小さな虫が巨大になるかも。', { light: 1.5, temp: 20 }],
    ['うす暗い星', '光が弱く、酸素も薄い。進化はゆっくり進む。', { light: .6, temp: 12 }]
  ];

  /* type は星の種類の名前。なければおまかせで決める */
  function create(type) {
    const s = {
      v: 4, cls: {}, era: '', step: 0, myr: 0, nextId: 1, species: [], tree: [], log: [], chron: [], flags: {},
      env: { temp: 18, light: 1, sea: 0, rain: 1, volc: .5, ray: 1 }, drift: true, luck: {}, lord: ['', ''], ext: {}, path: [], ph: [rnd(6.3), rnd(6.3), rnd(6.3), rnd(6.3)],
      eff: null, shocks: [], o2: 0, iron: 1, maxCx: .02, born: 1, dead: 0, massCool: 0, counts: [], fx: [],
      civ: null, ruins: [], heat: 0, civEnd: 0, left: []
    };
    const T = TYPES.find(t => t[0] === type) || TYPES[Math.floor(Math.random() * TYPES.length)]; s.type = T[0]; Object.assign(s.env, T[2]);
    for (const c in CLS) s.luck[c] = +Math.exp(gauss() * .13).toFixed(3);
    s.env.temp += Math.round(rnd(-2, 2)); computeEnv(s);
    note(s, 'mile', T[0], T[1], 0, true, 'star'); seedLife(s);
    return s;
  }

  function seedLife(s) {
    const g = firstGenome();
    const sp = addSpecies(s, g, null, makeRoot());
    sp.pop[0] = 4;
    sp.shown = true;
    note(s, 'life', s.step ? '生命、ふたたび誕生' : '生命の誕生', '深海の熱水噴出孔で、自己複製する細胞が生まれた。', sp.id, true, 'life');
  }

  /* 今の名前だけでなく、姿を変える前の名前とも重ねない */
  function nameFor(s, r, c) {
    const used = n => s.tree.some(t => t.n === n) || s.species.some(x => x.was && Object.values(x.was).includes(n)); let n = '';
    for (let i = 0; i < 40; i++) { n = (i < 6 ? r : makeRoot()) + pick(ENDS[c]); if (!used(n)) break; }
    return n;
  }
  /* 種の体つきを変える。別のなかまになるほど変わったら名前も変える。同じ名前のままだと、図鑑の別の枠に同じ名前が並ぶため。
   * was は、なかまごとに名乗った名前。境目を行き来しても、名前が増えていかないように覚えておく */
  function evolve(s, x, g) {
    const from = sub(x.g), to = sub(g); x.g = g; if (from === to) return;
    const old = x.name; if (!x.was) x.was = {}; x.was[from] = old; x.name = x.was[to] || nameFor(s, x.root || makeRoot(), g.c); x.was[to] = x.name;
    const t = s.tree.find(t => t.id === x.id); if (t) { t.n = x.name; t.g = Object.assign({}, g); }
    if (x.shown && g.cx > .2) note(s, 'turn', old + 'が' + x.name + 'に変化', '長い時間をかけて、' + from + 'から' + to + 'へ姿を変えた。', x.id);
  }

  /* その遺伝子にいちばん合いそうな生息地 */
  function nearest(g) { let b = 0, bd = 9; BIO.forEach((o, i) => { const d = Math.abs(o.ax - g.hab) + (o.ax >= 3 ? Math.abs(o.dry - g.dry) : 0); if (d < bd) { bd = d; b = i; } }); return b; }
  function addSpecies(s, g, parent, rootName) {
    const id = s.nextId++;
    const sp = { id, g, pop: none(), N: 0, peak: 0, born: s.step, bornMyr: s.myr, parent: parent ? parent.id : 0,
      root: rootName, name: nameFor(s, rootName, g.c), shown: false };
    s.species.push(sp);
    s.tree.push({ id, p: sp.parent, b: s.step, d: 0, c: g.c, n: sp.name, m: s.myr, e: 0, g: Object.assign({}, g), at: nearest(g), s: [] });
    if (!s.cls[g.c]) s.cls[g.c] = { b: s.step, p: parent ? parent.g.c : '', s: [] };
    return sp;
  }
  /* k は、効果音が種類を見分けるための印。題名の文で見分けると、文を直しただけで音が変わってしまう。保存する記録(e)には入れない */
  function note(s, type, title, text, id, big, k) {
    const e = { step: s.step, myr: s.myr, type, title, text, id: id || 0, big: !!big };
    // 誕生と絶滅は数が多く、同じ記録に入れると大きなできごとを押し流してしまう
    const l = big ? s.chron : s.log; l.push(e); if (l.length > (big ? 400 : 160)) l.shift();
    s.fx.push({ t: 'note', e, k: k || '' });
  }

  /* ---------- 環境 ---------- */
  function computeEnv(s) {
    const e = Object.assign({}, s.env), n = s.step;
    if (s.drift) {
      const p = s.ph || (s.ph = [0, 2, 4, 3]); e.temp += 2.6 * Math.sin(n / 410 + p[0]) + 1.6 * Math.sin(n / 137 + p[1]);
      e.sea += .13 * Math.sin(n / 530 + p[1]) + .07 * Math.sin(n / 190);
      e.rain += .16 * Math.sin(n / 290 + p[2]);
      e.volc += .18 * Math.sin(n / 230 + p[3]);
    }
    const calm = { temp: e.temp, rain: e.rain, sea: e.sea, volc: e.volc }; // 隕石と噴火の一時的な寒さや暑さを除いた気候
    for (const k of s.shocks) {
      const u = (n - k.at) / k.dur, f = 1 - u;
      if (k.type === 'meteor') { e.temp -= 20 * f; e.light *= 1 - .88 * f; }
      if (k.type === 'erupt') { e.volc += 1.6 * f; e.temp += u < .25 ? -9 : 9 * f; e.light *= 1 - .5 * f; }
      if (k.type === 'ice') { const b = Math.sin(Math.PI * clamp(u, 0, 1)); e.temp -= 24 * b; e.sea -= .5 * b; }
      if (k.type === 'flare') { e.ray += 5 * f; e.temp += 4 * f; }
    }
    e.temp += (s.heat || 0) + (s.civ ? s.civ.heat : 0);
    e.light = clamp(e.light, .04, 2); e.sea = clamp(e.sea, -1.2, 1.2);
    e.rain = clamp(e.rain, 0, 2.2); e.volc = clamp(e.volc, 0, 2.6); e.ray = clamp(e.ray, 0, 8);
    e.calm = s.shocks.some(k => k.type === 'ice') ? { temp: e.temp, rain: e.rain, sea: e.sea, volc: e.volc } : calm;
    const T = e.temp;
    e.lt = BIO.map((b, h) => h ? T + b.dT : 7 + .2 * T);
    e.dry = BIO.map((b, h) => h < 3 ? 0 : clamp(b.dry + (1 - e.rain) * .35, 0, 1.2));
    const z = zones(e.sea);
    e.area = z.map((a, h) => (a.length - (h < 2 ? W - CORE : 0)) / SX / (h < 3 ? 120 : 200));
    s.eff = e;
    if (!s.lord) { s.lord = ['', '']; s.luck = {}; s.ext = s.flags.mind ? { mamm: 1 } : {}; s.path = []; }
    if (!s.clim) s.clim = { temp: e.temp, rain: e.rain, sea: e.sea, volc: e.volc };
    s.clim.o2 = s.clim.o2 === undefined ? s.o2 : s.clim.o2 + (s.o2 - s.clim.o2) / 400; s.aff = affinity(s.clim, s.luck);
    return e;
  }

  const o2need = g => g.kind === PHOTO ? g.cx * 7 : g.kind === CHEMO ? 0 : g.cx * 17 * (.6 + .5 * g.size) + g.warm * 3 + (g.c === 'insc' || g.c === 'arac' ? 24 * Math.max(0, g.size - .28) : 0);

  /* 生息地 h での基礎適応度(0〜1.6 くらい) */
  function fit(g, h, s) {
    const e = s.eff;
    const dt = (e.lt[h] - g.topt) / ((h >= 3 ? 6.5 : 8) + 4.5 * g.warm);
    const dh = (BIO[h].ax - g.hab) / ((g.kind === CHEMO ? 1.15 : .75) + .8 * g.fly);
    let w = Math.exp(-dt * dt / 2) * Math.exp(-dh * dh / 2);
    const q0 = CLS[g.c].hab; if (BIO[h].ax < q0[0] - .6 || BIO[h].ax > q0[1] + .6) w *= .35;
    if (h >= 3) { const dd = (e.dry[h] - g.dry) / .18; w *= Math.exp(-dd * dd / 2); }
    if (g.kind !== CHEMO) w *= 1 / (1 + Math.exp((o2need(g) - s.o2) / 1.1));
    if (h >= 4) { w *= smooth(g.cx, .18, .34) * smooth(s.o2, 5, 12); }
    else if (h === 3) w *= .35 + .65 * smooth(g.cx, .1, .25);
    let q = .7 + .9 * g.cx;
    if (g.cx > .22) { const L = isLord(g, s); const a = affOf(g, s); w *= Math.pow(L || g.kind !== HETERO ? a : Math.max(a, .8), .6) * (L ? 1.05 : g.kind === HETERO ? 1 + .2 * Math.max(0, 1 - ((s.mass || {})[g.c] || 0) / 10) : 1); if (g.kind === HETERO) q += L ? .5 * Math.min(1, a) * Math.min(g.size, .8) + (g.c === 'insc' || g.c === 'moll' || g.c === 'arac' ? .35 * g.size : 0) : -.9 * Math.max(0, g.size - .4); } // 大きな体の席は、主役のもの。数の減った分類はすき間で粘る
    if (g.kind === HETERO) {
      q += .16 * g.sense + .16 * g.loco;
      q -= .17 * g.loco * g.loco + .2 * g.armor * (1 + g.loco) + .15 * g.sense * g.sense + .1 * g.warm + .3 * g.size * g.size - .1 * g.size;
      q += g.fly * (h >= 3 ? .42 : -.25) - g.fly * g.size * .6 - (g.c === 'mamm' || g.c === 'rept' ? .4 * g.fly : 0) - g.fly * g.armor * .5;
      if (g.c === 'amph' && h === 3) q += .22;
      if (g.diet > .5) q += .1 * g.sense + .08 * g.size;
      q *= 1 - .3 * (1 - Math.abs(g.diet - .5) * 2);
    } else {
      q += .3 * g.size - .12 * g.size * g.size - (h >= 4 ? .35 * g.size * clamp(1 - e.rain, 0, 1) : 0);
      if (h < 3) q -= g.size * .25;
    }
    if (s.civ && s.civ.lv >= 2 && isMind(g) && mindKey(g) === (s.civ.k || s.civ.c)) w *= FARM;
    return w * Math.max(.05, q);
  }
  const defOf = g => .9 * g.loco + g.armor + .5 * g.sense + .45 * g.size + .6 * g.fly;
  const atkOf = g => .9 * g.loco + .8 * g.sense + .5 * g.size + .25 * g.armor + .4 * g.fly;

  function groupOf(g) { return g.kind === HETERO ? (g.diet > .5 ? 3 : 2) : g.kind; }

  /* ---------- 1 ステップ ---------- */
  function step(s) {
    s.step++;
    const pace = s.maxCx < .12 ? 4 : s.maxCx < .22 ? 2.5 : s.maxCx < .45 ? 1 : .35;
    s.myr += pace;
    s.shocks = s.shocks.filter(k => s.step - k.at < k.dur);
    const e = computeEnv(s), sp = s.species;
    for (const k of ['temp', 'rain', 'sea', 'volc']) s.clim[k] += (e.calm[k] - s.clim[k]) / 140; // 隕石の冬まで数えると、落とすたびに寒さに強い哺乳類が有利になってしまう

    const B = [], ctx = []; s.mass = {}; for (const x of sp) s.mass[x.g.c] = (s.mass[x.g.c] || 0) + x.N;
    for (let h = 0; h < NH; h++) {
      const b = [0, 0, 0, 0]; let def = 0, atk = 0;
      for (const x of sp) {
        const n = x.pop[h]; if (n <= 0) continue;
        const k = groupOf(x.g); b[k] += n;
        if (k === 2) def += n * defOf(x.g); if (k === 3) atk += n * atkOf(x.g);
      }
      B.push(b);
      ctx.push({ def: b[2] ? def / b[2] : 0, atk: b[3] ? atk / b[3] : 0, ratio: b[2] ? b[3] / b[2] : 0 });
    }
    s.ctx = ctx;
    
    const K = [];
    for (let h = 0; h < NH; h++) {
      const a = e.area[h], b = B[h], tot = b[0] + b[1] + b[2] + b[3];
      const wet = h >= 4 ? .15 + .85 * Math.min(1.5, e.rain) : 1;
      const ice = h >= 1 && h <= 3 ? .25 + .75 * smooth(e.lt[h], -12, 2) : 1;
      K.push([
        a * (h === 0 ? 5 + 9 * e.volc : h < 4 ? 2.2 : 0),
        a * 30 * e.light * BIO[h].nut * wet * ice * (.8 + .4 * Math.min(1, e.volc)),
        .34 * b[1] + .25 * b[0] + .06 * tot + (h === 0 ? .1 * (B[1][1] + B[1][2]) : 0),
        .34 * b[2] + .05 * b[3]
      ]);
    }

    /* 増減 */
    const next = sp.map(none), M = sp.length, grp = sp.map(x => groupOf(x.g)), apt = sp.map(x => x.g.kind === HETERO && x.g.cx > .3 ? affOf(x.g, s) : 0), like = new Float64Array(M * M); // like は2種の近さ。どの土地でも、どちらから見ても同じなので、1ステップに1回だけ計算する(0 は未計算)
    for (let h = 0; h < NH; h++) {
      const live = []; for (let i = 0; i < sp.length; i++) if (sp[i].pop[h] > 0) live.push(i);
      for (const i of live) {
        const x = sp[i], g = x.g, k = grp[i], n = x.pop[h];
        let load = 0;
        for (const j of live) {
          if (grp[j] !== k) continue;
          if (i === j) { load += n; continue; }
          const o = sp[j].g; let near = like[i * M + j];
          if (!near) {
            const a = (g.size - o.size) / .2, b = (g.topt - o.topt) / 9, c = (g.hab - o.hab) / .8, d = ((g.loco - o.loco) + (g.fly - o.fly)) / .35, u = (g.dry - o.dry) / .3, f = (g.cx - o.cx) / .14;
            near = like[i * M + j] = like[j * M + i] = .2 + .8 * Math.exp(-(a * a + b * b + c * c + d * d + f * f + u * u) / 2);
          }
          load += sp[j].pop[h] * (g.cx < .3 ? clamp(1 - 3.5 * (g.cx - o.cx), .2, 1.15) : clamp(1 - .9 * (g.cx - o.cx), .6, 1.15)) * (g.c === o.c ? 1 : g.cx > .3 && g.kind === HETERO ? .4 * (apt[i] && apt[j] ? clamp(apt[j] / apt[i], .35, 1.25) : 1) : .6) * near;
        }
        let w = fit(g, h, s), pred = 0;
        if (k === 3) w *= .5 + 1 / (1 + Math.exp(-2.2 * (atkOf(g) - ctx[h].def)));
        if (k === 2 && ctx[h].ratio > 0) pred = Math.min(.12, .11 * ctx[h].ratio * Math.exp(clamp(1.4 * (ctx[h].atk - defOf(g)), -2, 1.5)));
        const cap = K[h][k];
        const rate = clamp(.14 * (w - Math.min(5, load / Math.max(cap, .02))), -.25, .12) - pred;
        next[i][h] = n * (1 + rate);
      }
    }
    for (let i = 0; i < sp.length; i++) {
      const x = sp[i], p = next[i], m = .0025 + .006 * x.g.loco + .01 * x.g.fly, q = p.slice();
      for (let h = 0; h < NH; h++) for (const j of BIO[h].near) { q[h] -= p[h] * m; q[j] += p[h] * m; }
      let N = 0;
      for (let h = 0; h < NH; h++) { if (q[h] < .012 || e.area[h] === 0) q[h] = 0; N += q[h]; }
      x.pop = q; x.N = N; if (N > x.peak) x.peak = N;
    }

    if (s.step % 10 === 0 && s.flags.multi) thrones(s);
    adapt(s); speciate(s); if (s.step % 20 === 0 && s.flags.lplant) { radiate(s); comeback(s); } civilize(s); cull(s); chemistry(s, B);
    if (!s.species.length) { if (!s.void) { s.void = s.step; note(s, 'dead', '沈黙の星', 'すべての生命が消えた。でも熱水はまだ湧いている……。', 0, true, 'void'); } if (s.step - s.void > 120) { s.void = 0; s.o2 = Math.min(s.o2, 6); seedLife(s); } }
    if (s.drift && s.step > 900 && s.shocks.length === 0 && Math.random() < 1 / 2300) disaster(s, pick(['meteor', 'erupt', 'ice', 'erupt', 'ice']), true);
    milestones(s); records(s);
  }

  /* 種の中でのゆっくりした適応: 小さな変異を試し、有利なら広まる */
  const TR = ['size', 'hab', 'topt', 'dry', 'diet', 'loco', 'armor', 'sense', 'fly', 'warm'];
  function score(g, x, s) {
    let f = 0; const k = groupOf(g);
    for (let h = 0; h < NH; h++) {
      const n = x.pop[h]; if (!n) continue;
      let w = fit(g, h, s); const c = s.ctx[h];
      if (k === 3) w *= .5 + 1 / (1 + Math.exp(-2.2 * (atkOf(g) - c.def)));
      if (k === 2 && c.ratio) w -= Math.min(.12, .11 * c.ratio * Math.exp(clamp(1.4 * (c.atk - defOf(g)), -2, 1.5))) / .14;
      f += n * w;
    }
    return f;
  }
  function gate(g, s) {
    const q = CLS[g.c], beast = q.k === HETERO && q.cx[1] > .22, lord = beast && s.lord.includes(g.c), top = beast ? Math.max(Math.min(q.cx[1], .86), s.ext[g.c] || 0) : q.cx[1]; g.kind = q.k;
    const wide = lord && s.lord[1] === g.c;
    g.cx = clamp(g.cx, q.cx[0], top); g.hab = clamp(g.hab, q.hab[0], wide ? 5 : q.hab[1]); g.topt = clamp(g.topt, q.cold === undefined ? -15 : q.cold, 50); g.dry = q.dry ? clamp(g.dry, q.dry[0], Math.min(1, q.dry[1] + (wide ? .25 : 0))) : 0;
    g.size = clamp(g.size, 'fish amph rept dino mamm'.includes(g.c) ? .12 : g.c === 'bird' ? .1 : .02, Math.min(lord ? Math.max(q.sz, .85) : q.sz, .06 + g.cx * 1.35));
    if (g.kind !== HETERO) g.loco = g.armor = g.sense = g.fly = g.warm = g.diet = 0;
    const cap = clamp((g.cx - .1) * 1.7, 0, 1), c = g.c, shell = c === 'arth' ? .3 : c === 'moll' && !isCeph(g) ? .35 : 0;
    g.loco = clamp(g.loco, 0, c === 'cnid' ? .12 : c === 'moll' && !isCeph(g) ? .15 : Math.max(.12, cap));
    g.armor = clamp(g.armor, shell, c === 'cnid' || c === 'worm' || c === 'bird' ? .1 : Math.max(shell, cap)); g.sense = clamp(g.sense, 0, clamp((g.cx - .12) * 1.25, 0, 1));
    g.fly = q.fly && g.hab > 2.4 ? clamp(g.fly, 0, 1) : 0;
    g.warm = c === 'mamm' || c === 'bird' ? clamp(g.warm, .55, 1) : c === 'dino' ? clamp(g.warm, 0, .5) : 0;
    g.diet = g.cx > .1 ? clamp(g.diet, 0, 1) : 0;
    if (isMind(g)) g.size = Math.min(g.size, .5);
    for (const k of ['neck', 'tail', 'bulk', 'crest', 'pat', 'legs']) g[k] = clamp(g[k], 0, 1);
    return g;
  }
  function adapt(s) {
    const m = s.eff.ray;
    for (const x of s.species) {
      if (Math.random() > (s.step - x.born < 250 ? 2.5 : 1) * (.05 + .35 * Math.min(m, 3))) continue;
      const g = Object.assign({}, x.g), t = pick(TR), beast = g.c === 'mamm' || g.c === 'rept';
      if (beast && t === 'fly' && g.fly < .4) continue; // 獣や爬虫類の翼は、枝分かれのときにだけ生まれる
      g[t] += gauss() * (t === 'topt' ? 1.6 : t === 'hab' ? .12 : t === 'diet' ? .03 : .035);
      gate(g, s);
      if (beast && x.g.hab > 2.65 && g.hab <= 2.65) continue;
      if (groupOf(g) !== groupOf(x.g)) continue;
      if (s.civ && isMind(x.g) && mindKey(x.g) === (s.civ.k || s.civ.c) && !isMind(g)) continue; // 文明が、体の小さな変化だけで消えないように
      if (score(g, x, s) > score(x.g, x, s)) { g.size = clamp(g.size, x.g.size - .05, x.g.size + .08); evolve(s, x, g); }
    }
  }

  /* 獣や爬虫類の翼。少しずつ伸ばすと飛べないうちに損をして消えるので、鳥と同じく飛べる大きさで生まれる。
   * WING は枝分かれ1回あたりの確率。flying は空を飛ぶなかまの数で、空の席は分類ごとに1つ */
  const WING = .02;
  function takeOff(g, flying, r) {
    g.fly = 0; if (flying || g.hab <= 2.65 || isMind(g) || r >= WING) return;
    g.fly = .5; g.size = Math.min(g.size, .3);
  }

  /* 種分化: 体制(複雑さ)や栄養のとり方が変わるのは分岐のときだけ */
  function speciate(s) {
    const m = .25 + .75 * Math.min(s.eff.ray, 5);
    for (const x of s.species.slice()) {
      if (x.N < .4 || s.eff.ray <= 0) continue;
      if (Math.random() > (x.g.kind === CHEMO ? (s.bio && s.bio.P > 1 && (s.o2 < .8 || s.species.some(o => o.g.c === 'prot')) ? .008 : .07) : x.g.kind === HETERO ? .042 : .036) * m * Math.min(1, .3 + x.N / 8)) continue;
      const g = Object.assign({}, x.g);
      let r = Math.random() * x.N, h = 0; for (; h < NH - 1; h++) { r -= x.pop[h]; if (r <= 0) break; }
      if (!x.pop[h]) continue;
      /* 旅立ち: ときどき隣の土地へ渡り、そこで新しい種になる */
      let home = h; const lim = CLS[g.c].hab, go = BIO[h].near.filter(j => s.eff.area[j] > .03 && (h >= 3 || j < 3) && BIO[j].ax >= lim[0] - .2 && BIO[j].ax <= lim[1] + .2);
      if (g.cx > .22 && go.length && Math.random() < .45) home = pick(go);
      if (g.cx < .13) {
        if (g.kind === CHEMO && h >= 1 && Math.random() < .7) g.c = 'cyan';
        else if (g.c === 'bact' && s.o2 > .8 && Math.random() < .5) { g.c = 'prot'; g.loco = .1; }
      }
      const early = g.cx < .12 ? .75 : g.cx < .3 ? .9 : g.cx < .6 ? .5 : isLord(g, s) ? .8 : .36, late = (g.kind === HETERO ? !s.flags.lanimal : s.maxCx < .4) ? 1 + clamp((s.step - 1500) / 700, 0, 2.5) : 1; // 足ぶみが長い星は、少し背中を押す
      g.cx += (gauss() * .1 + (g.kind === HETERO ? .05 : .035) * late) * early + wit(g, s);
      for (const t of ['size', 'loco', 'armor', 'sense', 'fly', 'warm']) if (Math.random() < .35) g[t] += gauss() * .17;
      const way = BRANCH.filter(b => b[0] === g.c && g.cx >= b[2] && h >= b[3] && s.o2 > 3 && (g.cx < .3 || s.step - s.cls[g.c].b > 280));
      if (way.length) {
        const fresh = s.flags.lanimal ? [] : way.filter(w => !s.species.some(o => o.g.c === w[1])), b = pick(fresh.length ? fresh : way), has = s.species.some(o => o.g.c === b[1]);
        const deep = CLS[b[1]].k === HETERO, ground = CLS[b[1]].hab[1] > 2.65, A = promise(b[1], ground ? s.aff.land : s.aff.sea), king = s.lord[1] ? s.aff.land[s.lord[1]] : 0;
        const open = deep && ground && s.lord[1] && s.lord[1] !== b[0] ? clamp(1.05 - king, .1, .8) : deep && ground && s.lord[1] ? clamp(1.3 - king * .8, .4, 1) : 1; // 陸に主役がいると、新顔は入り込みにくい
        const seed = b[1] === 'angi' && !s.species.some(o => o.g.c === 'insc') ? .25 : 1; // 花には虫がいる
        if (Math.random() < (has ? .02 : .42) * Math.min(1.6, A * A) * open * seed) {
          g.c = b[1]; const q = CLS[b[1]]; home = Math.max(h, Math.round(q.hab[0])); if (!s.eff.area[home]) home = h; g.hab = clamp(BIO[home].ax, q.hab[0], q.hab[1]); g.topt = s.eff.lt[home]; g.dry = s.eff.dry[home]; // 新しい体は、新しい場所で始まる
          if (b[1] === 'bird') { g.fly = .5; g.size = Math.min(g.size, .3); } if (b[1] === 'mamm') { g.size = Math.min(g.size, .25); g.armor *= .3; }
          if (b[1] === 'fish') { g.loco = Math.max(g.loco, .35); } if (b[1] === 'angi') g.crest = .8;
        }
      }
      if (g.kind === HETERO && g.cx > .15 && Math.random() < (g.diet > .5 ? .38 : .14)) g.diet = g.diet > .5 ? rnd(0, .35) : rnd(.6, 1);
      { const far = home !== h; g.hab += (BIO[home].ax - g.hab) * rnd(far ? .8 : .3, 1) + gauss() * (far ? .08 : .25); g.topt += (s.eff.lt[home] - g.topt) * rnd(far ? .7 : 0, far ? 1 : .7) + gauss() * 2; g.dry += (s.eff.dry[home] - g.dry) * rnd(far ? .75 : 0, far ? 1 : .7) + gauss() * .06; }
      for (const t of ['neck', 'tail', 'bulk', 'crest', 'pat', 'legs']) g[t] += gauss() * .3;
      keepArms(g, x.g); g.hue = (g.hue + gauss() * 45 + 360) % 360; g.hue2 = (g.hue2 + gauss() * 70 + 360) % 360;
      if (Math.random() < .3) g.seed = Math.floor(rnd(1e9));
      if (g.kind === HETERO && g.cx > .3 && isLord(g, s) && Math.random() < .4) { g.size += rnd(.1, .3); if (g.c === 'insc') g.fly = 0; } // 主役は大型化していく
      gate(g, s);
      if (g.c === 'mamm' || g.c === 'rept') { // 空や海へ進出できる枝は少しだけ。残りは陸で多様化する
        const kin = s.species.filter(o => o.N > 0 && o.g.c === g.c);
        takeOff(g, kin.filter(o => o.g.fly > .4).length, Math.random());
        if (g.hab <= 2.65 && kin.filter(o => o.g.hab <= 2.65).length >= 2) { home = Math.max(3, home); g.hab = BIO[home].ax; g.topt = s.eff.lt[home]; g.dry = s.eff.dry[home]; }
      }
      const same = s.species.filter(o => o.N > 0 && o.g.c === g.c);
      const cap = capOf(g.c, s); if (same.length >= cap) { // 満員なら、いちばん衰えた種に取って代わる
        // いちばん混み合った土地から選ぶので、どの土地にもそこの住人が残りやすい
        const n = none(); for (const o of same) n[mainHab(o)]++;
        const meat = same.filter(o => o.g.diet > .5), fair = meat.length > same.length * .45 ? meat : same, top = Math.max(...fair.map(o => n[mainHab(o)])), crowd = fair.filter(o => n[mainHab(o)] === top), guild = crowd.filter(o => (o.g.diet > .5) === (g.diet > .5)), pool = guild.length ? guild : crowd;
        const weak = pool.reduce((a, b) => a.N < b.N ? a : b);
        const king = isLord(weak.g, s), renew = king && wit(g, s) > 0 && g.cx > weak.g.cx && (isMind(g) || !isMind(weak.g)); if (weak === x || (renew ? s.step - weak.born < RENEW : weak.N > (king ? 6 : 2) || s.step - weak.born < (king ? 220 : 600))) continue; // 主役以外は、簡単には席を奪われない
        weak.pop = none(); weak.N = 0; if (same.length > cap) continue;
      }
      const kid = addSpecies(s, g, x, Math.random() < .45 ? x.root : makeRoot());
      const n = x.pop[h] * .2; x.pop[h] -= n; kid.pop[home] = n; kid.N = n; kid.peak = n; kid.pg = x.g; kid.pn = x.name;
    }
  }

  /* 気候に合う系統ほど選ばれやすいくじ */
  function favored(list, s) { const w = list.map(x => Math.pow(affOf(x.g, s), 3) * (isLord(x.g, s) ? 1.6 : 1)); let r = Math.random() * w.reduce((a, b) => a + b, 0); for (let i = 0; i < list.length; i++) if ((r -= w[i]) <= 0) return list[i]; return list[list.length - 1]; }

  /* 主役の座: 陸と海に 1 つずつ。先に栄えた者が居座り、気候の変化か大災害で入れ替わる */
  const WHY = c => { const m = { amph: '暖かい雨', rept: '暑く乾いた気候', dino: 'おだやかな暖かさ', mamm: '寒さ', bird: '海に囲まれた大地', insc: '濃い酸素', arac: '濃い酸素と乾いた空気', arth: '海に囲まれた暖かい大地', moll: 'ひんやりした長雨' }; return m[c]; };
  function thrones(s) {
    s.fall = s.fall || [0, 0]; s.avg = s.avg || [0, 0]; s.since = s.since || [0, 0];
    for (const land of [1, 0]) {
      const m = {}; let sum = 0;
      for (const x of s.species) { const g = x.g; if (g.kind !== HETERO || g.cx < .22 || (land && !LANDER.includes(g.c))) continue; let n = 0; for (let h = 0; h < NH; h++) if ((h >= 3 ? 1 : 0) === land) n += x.pop[h]; if (!n || (g.hab > 2.65 ? 1 : 0) !== land) continue; const q = n * (.4 + g.size) * (g.fly > .4 ? .3 : 1); m[g.c] = (m[g.c] || 0) + q; sum += q; }
      const A = land ? s.aff.land : s.aff.sea, now = s.lord[land]; s.avg[land] += (sum - s.avg[land]) * (sum > s.avg[land] ? .04 : .012);
      if (now && sum < s.avg[land] * .3 && s.avg[land] > 6 && s.step - s.since[land] > 300) { // 大災害で玉座が空く
        s.lord[land] = ''; s.fall[land] = s.step; s.avg[land] = sum; note(s, 'dead', (land ? '陸' : '海') + 'の主役が倒れた', CLS[now].n + 'の時代が終わり、席が空いた。次はだれ?', 0, true, 'lost'); continue;
      }
      if (!now && s.step - s.fall[land] < 160 && s.fall[land]) continue;
      const weary = now && A[now] < .85, few = weary ? .5 : now ? 1 : .35; // 主役に合わない気候が続くと、数が少なくても、気候に合う者が取って代われる。逆に、気候に合わない者は、数や知恵で勝っていても、気候に合う主役から席を奪えない
      let top = '', best = 0; for (const c in m) { if (m[c] < (few < 1 ? 2 : 4) || (now && c !== now && A[now] >= .95 && A[c] < .85)) continue; const v = Math.pow(m[c], few) * Math.pow(A[c] || .3, 3) * (now ? 1 : Math.exp(gauss() * .35)) * (c === 'cnid' || c === 'worm' ? .7 : 1); if (v > best) { best = v; top = c; } }
      if (!top || top === now) { if (now && s.step - s.since[land] > 350) s.ext[now] = Math.min(.97, Math.max(s.ext[now] || CLS[now].cx[1], CLS[now].cx[1] < .86 ? 0 : .86) + .011); continue; }
      const mine = now ? Math.pow(m[now] || 0, few) * Math.pow(A[now], 3) : 0;
      if (now && (s.step - s.since[land] < 400 || best < mine * 1.8)) continue;
      s.lord[land] = top; s.since[land] = s.step; s.path.push([land, top, s.step, s.myr]);
      note(s, 'mile', (land ? '陸' : '海') + 'の主役は' + CLS[top].n, now ? CLS[now].n + 'に代わって栄えはじめた。' + (land && A[top] > .9 ? WHY(top) + 'が味方した。' : '') : land && A[top] > .9 ? WHY(top) + 'を味方につけて、大きな体を手に入れていく。' : 'ほかの系統より先に、大きな体の席をつかんだ。', 0, true, 'crown');
    }
  }

  /* 適応放散: 生き物の少ない土地には、近い体を持つ系統が進出して、そこに合う姿の新種になる */
  /* 主役にぴったりの気候なのに、その分類が絶えているとき、生き残っている元の分類からもう一度枝分かれさせる。
     これがないと、環境を整えても、一度いなくなった分類は主役に戻れない */
  const BACK = .15;
  function comeback(s) {
    const A = s.aff.land; let c = ''; for (const k of LANDER) if (!c || A[k] > A[c]) c = k;
    if (!s.flags.lanimal || s.step - s.flags.lanimal < 600 || A[c] < .95 || s.lord[1] === c || s.species.some(x => x.g.c === c && x.g.hab > 2.65 && x.N > .8) || Math.random() >= BACK) return;
    const from = BRANCH.find(b => b[1] === c)[0], q = CLS[c], kin = k => s.species.filter(x => x.g.c === k && x.N > 1), old = kin(c).length ? kin(c) : kin(from); // 海に残った仲間がいれば、そこから上陸し直す
    if (!old.length) return;
    let h = -1, best = 0; const x = old.reduce((a, b) => b.N > a.N ? b : a), make = j => { const g = Object.assign({}, x.g, { c, cx: Math.max(x.g.cx, (q.cx[0] + q.cx[1]) / 2), hab: BIO[j].ax, topt: s.eff.lt[j], dry: s.eff.dry[j], fly: c === 'bird' ? .5 : 0, diet: rnd(0, .3), size: .3, armor: c === 'moll' ? .6 : x.g.armor, seed: Math.floor(rnd(1e9)) }); return gate(g, s); };
    for (let j = 3; j < NH; j++) if (s.eff.area[j] > .15 && BIO[j].ax >= q.hab[0] && BIO[j].ax <= q.hab[1]) { const w = fit(make(j), j, s); if (w > best) { best = w; h = j; } }
    if (h < 0) return; const kid = addSpecies(s, make(h), x, makeRoot()); kid.pop[h] = 3; kid.N = kid.peak = 3; kid.pg = x.g; kid.pn = x.name;
  }
  function radiate(s) {
    const e = s.eff; if (e.ray <= .2) return;
    for (let h = 3; h < NH; h++) {
      if (e.area[h] < .15 || Math.random() < .5) continue;
      const here = s.species.filter(x => x.g.cx > .22 && x.pop[h] > .6), green = here.filter(x => x.g.kind === PHOTO), beast = here.filter(x => x.g.kind === HETERO && x.g.fly <= .4);
      const P = green.reduce((a, x) => a + x.pop[h], 0), plants = P < e.area[h] * 9 || green.length < 2;
      if (!plants && beast.length >= 4) continue;
      const kind = plants && (Math.random() < .6 || P < 3) ? PHOTO : HETERO; if (kind === HETERO && (beast.length >= 4 || !s.flags.lanimal || P < 2)) continue;
      const eat = beast.filter(x => x.g.diet <= .5).length, meat = beast.length - eat, count = c => s.species.filter(o => o.N > 0 && o.g.c === c).length;
      const ok = c => { const q = CLS[c]; return BIO[h].ax >= q.hab[0] && BIO[h].ax <= q.hab[1] && e.lt[h] >= q.cold - 3 && (!q.dry || (e.dry[h] <= q.dry[1] + .03 && e.dry[h] >= q.dry[0] - .1)); };
      let list = s.species.filter(x => x.g.kind === kind && x.g.cx > .22 && x.N > 1.5 && x.g.fly <= .4 && x.pop[h] < .6 && x.g.c !== 'worm' && ok(x.g.c) && count(x.g.c) < capOf(x.g.c, s) + 2), up = null;
      if (kind === PHOTO && !list.some(x => x.g.cx > .34)) for (const [a, b] of [['gymn', 'angi'], ['fern', 'gymn']]) // きびしい土地が新しい植物を生む
        if (!up && s.cls[a] && s.step - s.cls[a].b > 420 && ok(b) && !count(b) && Math.random() < .15 * s.aff.land[b]) { const from = s.species.filter(x => x.g.c === a && x.N > 1.5); if (from.length) { list = from; up = b; } }
      if (!list.length) continue;
      const near = list.filter(x => BIO[h].near.some(j => x.pop[j] > .5)), x = favored(near.length ? near : list, s), g = Object.assign({}, x.g);
      if (up) { g.c = up; g.cx = CLS[up].cx[0] + .02; if (up === 'angi') g.crest = .8; }
      g.hab = clamp(BIO[h].ax + gauss() * .05, CLS[g.c].hab[0], CLS[g.c].hab[1]); g.topt = e.lt[h] + gauss() * 1.5; g.dry = clamp(e.dry[h] + gauss() * .04, 0, 1);
      if (kind === HETERO && isLord(g, s)) g.size = rnd(.35, .8);
      if (kind === HETERO) g.diet = eat <= meat * 2 ? rnd(0, .3) : rnd(.65, 1);
      for (const t of ['size', 'armor', 'neck', 'tail', 'bulk', 'crest', 'pat', 'legs']) g[t] += gauss() * .3;
      keepArms(g, x.g); g.hue = (g.hue + gauss() * 45 + 360) % 360; g.hue2 = (g.hue2 + gauss() * 70 + 360) % 360; g.seed = Math.floor(rnd(1e9)); gate(g, s);
      const kid = addSpecies(s, g, x, makeRoot()); kid.pop[h] = 1.2; kid.N = 1.2; kid.peak = 1.2; kid.pg = x.g; kid.pn = x.name;
    }
  }

  function cull(s) {
    s.species = s.species.filter(x => {
      if (x.N > .03) return true;
      s.dead++;
      const t = s.tree.find(t => t.id === x.id); if (t) { t.d = s.step; t.e = s.myr; if (x.left) t.l = 1; }
      if (x.shown && !x.left && s.step - x.born > 300) note(s, 'dead', x.name + 'が絶滅', describe(x) + '。' + fmt(s.myr - x.bornMyr) + '続いた系統だった。', x.id);
      return false;
    });
    for (const x of s.species) if (!x.shown && x.peak > 1 && s.step - x.born > 40) {
      x.shown = true; s.born++;
      const d = x.pg ? diff(x.pg, x.g) : '';
      if (x.g.cx > .2 || s.species.length < 8) note(s, 'born', x.name + 'が出現', (x.pn || '') + 'から分岐' + (d ? '(' + d + ')' : '') + '。' + describe(x) + '。', x.id);
      delete x.pg; delete x.pn;
    }
  }

  const o2goal = (s, P = 400) => clamp(24 * Math.pow(s.eff.light, .8) * P / (P + 45) * (1.15 - .3 * s.eff.volc) * (.85 + .15 * s.eff.rain), 0, 35);
  function chemistry(s, B) {
    let P = 0, A = 0; for (const b of B) { P += b[1]; A += b[2] + b[3]; }
    s.bio = { P, A };
    if (s.iron > 0) { s.iron = Math.max(0, s.iron - P * .0001); s.o2 = Math.min(1.2, s.o2 + P * .00006); return; }
    const target = o2goal(s, P);
    s.o2 += (clamp(target, 0, 35) - s.o2) * .0045;
  }

  function first(s, key, ok, title, text, id) {
    if (s.flags[key] || !ok) return; s.flags[key] = s.step; note(s, 'mile', title, text, id, true, key);
  }
  const FIRST = {
    cnid: ['クラゲのなかま', 'が海をただよいはじめた。刺胞動物の登場。'], arth: ['甲殻類の登場', 'は、節のある脚と殻を手に入れた。'], moll: ['軟体動物の登場', 'は、やわらかい体を殻で包んだ。'],
    fish: ['魚類の登場', 'は、体の中に背骨を持った。'], insc: ['昆虫の登場', 'が、六本の脚で森へ入っていく。'], arac: ['クモ・サソリ類の登場', 'が、八本の脚で陸の狩人になった。'],
    amph: ['両生類の登場', 'は、ひれを脚に変えて水辺に立った。'], rept: ['爬虫類の登場', 'は殻のある卵を産み、水辺から離れて暮らせるようになった。'], dino: ['恐竜の登場', 'は、体の真下に伸びた脚で大地を駆ける。'],
    mamm: ['哺乳類の登場', 'は小さな体を毛で包み、自分で体を温める。'], bird: ['鳥類の登場', 'の羽毛が、翼になった。'],
    fern: ['シダ植物の登場', 'は、水を運ぶ管を持って背を伸ばした。'], gymn: ['裸子植物の登場', 'は種子を作り、乾いた土地にも広がれるようになった。'], angi: ['花の登場', 'が、はじめての花を咲かせた。被子植物の時代が始まる。']
  };
  function milestones(s) {
    let rich = 0;
    for (const x of s.species) {
      if (x.N < .8) continue; const g = x.g, P = g.kind === PHOTO, A = g.kind === HETERO, land = x.pop.reduce((t, v, h) => h > 3 ? t + v : t, 0) > .5; rich++;
      if (g.cx > s.maxCx) s.maxCx = g.cx;
      const f = (k, ok, t, d) => first(s, k, ok, t, x.name + d, x.id);
      f('photo', P, '光合成のはじまり', 'が太陽の光を食べ始めた。やがて酸素が星を変えていく。');
      f('hetero', A, '食べる者の登場', 'は、ほかの生き物を分解して生きる道を選んだ。');
      f('euk', g.cx > .12, '複雑な細胞', 'は細胞の中に、さらに小さな部屋を持った。');
      f('multi', g.cx > .21, '多細胞生物', 'は、たくさんの細胞でひとつの体を作った。');
      f('pred', A && g.diet > .5 && g.cx > .21, '最初の捕食者', 'が狩りを始めた。追う者と逃げる者の競争が始まる。');
      f('eye', g.sense > .22, '眼の獲得', 'が世界を「見た」。隠れる・見つける・追いかける時代へ。');
      for (const c in FIRST) f(c, g.c === c, FIRST[c][0], FIRST[c][1]);
      f('lplant', P && land && g.cx > .22, '緑の上陸', 'が乾いた大地に根を下ろした。');
      f('lanimal', A && land && g.cx > .3, '動物の上陸', 'が水を離れ、陸を歩きはじめた。');
      f('forest', P && land && g.size > .55, '森の誕生', 'が高くそびえ、大地に影を落とした。');
      f('fly', g.fly > .4, '空へ', 'が羽ばたいた。空という新しい世界が開く。');
      f('giant', A && g.size > .75, '巨大生物の登場', 'は、これまでの誰よりも大きくなった。');
      f('back', (g.c === 'rept' || g.c === 'mamm') && g.hab < 2.1, '海へ帰る', 'は陸を離れ、ひれのある体で海を泊ぎはじめた。'.replace('泊', '泳'));
if (isMind(g)) f('mind', A, '知性のめばえ', land ? 'が夜に小さな火を灯した。' + MIND[nameKey(g)] + 'が星を見上げている。' : 'が海の底に石を積み、街をつくりはじめた。' + MIND[nameKey(g)] + 'の誕生。');
    }
    first(s, 'o2', s.o2 > 3, '大酸化イベント', '海の鉄が錆びつくし、あふれた酸素が空を青く染めていく。', 0);
    s.rich = rich;
    if (s.step % 10 === 0) {
      s.counts.push(rich); if (s.counts.length > 22) s.counts.shift();
      if (s.massCool > 0) s.massCool--;
      const top = Math.max(...s.counts);
      if (!s.massCool && top >= 10 && rich < top * .5) { s.massCool = 45; note(s, 'dead', '大量絶滅', '短いあいだに' + top + '種が' + rich + '種まで減った。空いた場所は、生き残った者の舞台になる。', 0, true, 'mass'); (s.marks = s.marks || []).push([s.step, '大量絶滅']); }
    }
  }
  const ERA = { amph: '両生類の時代', rept: '爬虫類の時代', dino: '恐竜の時代', bird: '鳥の時代', mamm: '哺乳類の時代', insc: '昆虫の時代', arac: 'クモの時代', moll: '軟体動物の時代', arth: '甲殻類の時代', fish: '魚の時代', cnid: 'クラゲの海', worm: 'はじまりの動物の海' };
  function records(s) {
    if (s.step % 10) return;
    const sum = {}, mass = {};
    for (const x of s.species) { const c = x.g.c; sum[c] = (sum[c] || 0) + x.N; if (ERA[c] && !(s.flags.amph && 'arth fish moll cnid worm insc arac'.includes(c))) mass[c] = (mass[c] || 0) + x.N * (.4 + x.g.size); }
    for (const c in s.cls) { const q = s.cls[c].s; q.push(s.step, +(sum[c] || 0).toFixed(1)); if (q.length > 1400) { const o = []; for (let i = 0; i < q.length; i += 4) o.push(q[i], Math.max(q[i + 1], q[i + 3] || 0)); s.cls[c].s = o; } }
s.eraC = s.lord[1] || (s.flags.lanimal && !s.lord[0] ? s.eraC : s.lord[0]) || s.eraC;
    const by = new Map(s.species.map(x => [x.id, x]));
    for (const t of s.tree) { const x = by.get(t.id); if (x) { t.g = Object.assign({}, x.g); t.at = mainHab(x); t.s.push(s.step, +x.N.toFixed(1)); if (t.s.length > 640) t.s.splice(0, 2); } }
    s.tree = s.tree.filter(t => !t.d || (s.step - t.d < 5000 && t.d - t.b > 90 && t.s.some((v, i) => i % 2 && v > 1)));
  }

  const DIS = {
    meteor: ['巨大隕石の衝突', '巻き上がった塵が太陽を隠し、長い冬が来る。', 320],
    erupt: ['超巨大噴火', '灰が空を覆ったあと、温室効果で星が熱くなる。', 380],
    ice: ['氷期の到来', '氷が広がり、海が引いていく。', 520],
    flare: ['宇宙線の嵐', '降りそそぐ放射線で、突然変異が急増する。', 260],
    plague: ['疫病の流行', '', 1]
  };
  function disaster(s, type, natural) {
    const d = DIS[type]; if (!d) return;
    let text = d[1];
    if (type === 'plague') {
      const x = s.species.filter(x => x.g.kind === HETERO).sort((a, b) => b.N - a.N)[0] || s.species.slice().sort((a, b) => b.N - a.N)[0];
      if (!x) return; x.pop = x.pop.map(n => n * .06); text = '栄えていた' + x.name + 'が、ほとんど姿を消した。';
    } else s.shocks.push({ type, at: s.step, dur: d[2], own: natural ? 0 : 1 }); // own は、遊ぶ人が自分で起こした災害
    if (type === 'meteor' || type === 'erupt') for (const x of s.species) for (let h = 0; h < NH; h++) {
      const sev = (type === 'meteor' ? .9 : .55) * (h === 0 ? .25 : h >= 3 ? 1 : .75);
      x.pop[h] *= 1 - sev * clamp(.35 + .8 * x.g.size - .15 * x.g.fly, 0, 1) * rnd(.6, 1.05);
    }
    (s.marks = s.marks || []).push([s.step, d[0]]); if (s.marks.length > 30) s.marks.shift();
    note(s, 'dis', d[0], text, 0, true, 'dis'); s.fx.push({ t: type });
  }

  /* 気候のゆらぎと自然災害の入り切り。切ったら、自然に起きた災害はその場で終わらせる。自分で起こした災害は残す */
  function setDrift(s, on) { s.drift = on; if (!on) s.shocks = s.shocks.filter(k => k.own !== 0); computeEnv(s); }
  /* いまの環境が、つまみの値からずれている理由 */
  const EFFECT = { meteor: '隕石の冬', erupt: '噴火の影響', ice: '氷期', flare: '宇宙線の嵐' };
  function causes(s) {
    const o = [...new Set(s.shocks.map(k => EFFECT[k.type]))], heat = Math.round((s.heat || 0) + (s.civ ? s.civ.heat : 0));
    if (heat > 0) o.push('文明の熱（+' + heat + '℃）'); if (s.drift) o.push('気候のゆらぎ'); return o;
  }

  /* ---------- 言葉にする ---------- */
  function fmt(m) { return m >= 100 ? (m / 100).toFixed(m >= 1000 ? 1 : 2) + '億年' : Math.round(m * 100) + '万年'; }
  function mainHab(x) { let b = 0; for (let h = 1; h < NH; h++) if (x.pop[h] > x.pop[b]) b = h; return b; }
  /* 分類の中の、もう少し細かい「なかま」 */
  function sub(g) {
    const sea = g.hab < 2.65, big = g.size > .6, meat = g.diet > .5;
    if (isMind(g)) return MIND[nameKey(g)];
    switch (g.c) {
      case 'bact': return '化学合成の微生物'; case 'cyan': return '光合成をする微生物'; case 'alga': return g.cx < .22 ? '単細胞の藻' : '海藻';
      case 'moss': return 'コケ'; case 'fern': return g.size > .45 ? '木のようなシダ' : 'シダ'; case 'gymn': return g.topt < 3 ? '雪に耐える針葉樹' : g.size > .5 ? '針葉樹のなかま' : 'ソテツのなかま'; case 'angi': return g.dry > .78 ? 'サボテンのなかま' : g.topt < 9 ? (g.size > .5 ? 'シラカバのなかま' : '高山の花') : g.dry > .42 && g.size > .5 ? 'アカシアのなかま' : g.dry > .42 && g.size <= .42 ? '草原の草花' : g.size > .5 ? '花の咲く木' : '草花';
      case 'prot': return meat ? 'ゾウリムシのような狩人' : 'アメーバのなかま'; case 'cnid': return 'クラゲのなかま'; case 'worm': return sea ? 'ゴカイのなかま' : 'ミミズのなかま';
      case 'moll': return isCeph(g) ? (!sea ? '陸を歩くイカ・タコ' : isSquid(g) ? 'イカのなかま' : 'タコのなかま') : sea ? (g.neck > .5 ? 'アンモナイトのなかま' : '巻貝のなかま') : big ? '巨大カタツムリ' : 'カタツムリのなかま';
      case 'arth': return g.cx < .35 ? '三葉虫のなかま' : benthic(g) ? (big ? '巨大ガニ' : sea ? 'カニのなかま' : '陸ガニのなかま') : 'エビのなかま'; case 'arac': return (g.size > .45 ? '巨大' : '') + (g.tail > .5 ? 'サソリのなかま' : 'クモのなかま');
      case 'insc': return g.size > .45 ? (g.fly > .4 ? '巨大トンボのなかま' : g.armor > .3 ? '巨大甲虫のなかま' : '巨大アリのなかま') : g.fly > .4 ? (g.armor > .3 ? '甲虫のなかま' : 'トンボのなかま') : 'アリのなかま';
      case 'fish': return g.armor > .35 ? '甲冑魚のなかま' : meat && g.size > .45 ? 'サメのなかま' : '硬骨魚のなかま';
      case 'amph': return (big ? '巨大' : '') + (g.tail > .45 ? 'サンショウウオのなかま' : 'カエルのなかま');
      case 'rept': return g.fly > .4 ? '翼竜のなかま' : sea ? (g.neck > .55 ? '首長竜のなかま' : '魚竜のなかま') : g.armor > .4 ? 'カメのなかま' : g.legs < .2 ? 'ヘビのなかま' : big && g.dry < .5 ? 'ワニのなかま' : g.dry > .75 ? 'サバクトカゲのなかま' : big ? 'オオトカゲのなかま' : 'トカゲのなかま';
      case 'dino': return meat ? '獣脚類(肉食恐竜)' : g.armor > .35 ? '鎧竜・角竜のなかま' : g.neck > .5 ? '竜脚類(首の長い恐竜)' : '鳥脚類のなかま';
      case 'bird': return g.fly <= .4 ? (sea ? 'ペンギンのなかま' : big ? '恐鳥のなかま' : 'ダチョウのなかま') : meat ? 'ワシのなかま' : '小鳥のなかま';
      default: return g.fly > .4 ? 'コウモリのなかま' : sea ? (big ? 'クジラのなかま' : 'イルカ・アザラシのなかま') : meat ? (g.size > .3 && g.topt < 4 ? 'ユキヒョウ・シロクマのなかま' : g.size > .3 ? 'オオカミ・ネコのなかま' : 'イタチのなかま') : big && g.topt < 4 ? 'マンモスのなかま' : g.dry > .75 && g.size > .3 ? 'ラクダのなかま' : big ? 'ゾウ・サイのなかま' : g.topt < 12 && g.size > .25 ? 'ヤギのなかま' : g.size < .25 ? 'ネズミのなかま' : 'シカ・ウマのなかま';
    }
  }
  const FOOD = g => g.kind === CHEMO ? '熱水の化学物質' : g.kind === PHOTO ? '太陽の光' : g.diet > .65 ? '肉食' : g.diet > .35 ? '雑食' : g.cx < .22 ? '微生物や有機物' : '植物食';
  const form = g => CLS[g.c].n + '(' + sub(g).replace(/[()]/g, '・').replace(/・$/, '') + ')';
  const describe = x => HAB[x.N ? mainHab(x) : nearest(x.g)] + 'の' + form(x.g);
  function diff(a, b) {
    const o = [];
    if (a.kind !== b.kind) o.push(['化学合成へ', '光合成へ', '食べる暮らしへ'][b.kind]);
    if ((a.diet > .5) !== (b.diet > .5)) o.push(b.diet > .5 ? '肉食化' : '植物食化');
    const c = [['size', '大型化', '小型化'], ['armor', '装甲が発達', '装甲を失う'], ['loco', '速くなる', '動きが鈍る'], ['sense', '感覚が鋭く', '感覚が退化'], ['fly', '翼が発達', '翼が退化'], ['warm', '体温を保つ', '変温に戻る'], ['hab', '陸のほうへ', '海のほうへ'], ['dry', '乾燥に強く', '湿り気を好む'], ['topt', '暑さに強く', '寒さに強く']]
      .map(([k, u, d]) => [Math.abs(b[k] - a[k]) / (k === 'hab' ? 3 : k === 'topt' ? 60 : k === 'dry' ? 2 : 1), b[k] > a[k] ? u : d]).filter(v => v[0] > .09).sort((p, q) => q[0] - p[0]);
    return o.concat(c.map(v => v[1])).slice(0, 2).join('・');
  }
  /* 前の版の星(生息地 6 つ)を、今の地形へ引っ越す */
  function migrate(s) {
    const to = [0, 1, 2, 3, 6, 8], up = g => { if (g.dry === undefined) g.dry = g.hab < 2.65 ? 0 : .5; };
    for (const x of s.species) { up(x.g); if (x.pg) up(x.pg); const p = none(); x.pop.forEach((v, i) => { p[to[i]] += v; }); x.pop = p; }
    for (const t of s.tree) { up(t.g); t.at = to[t.at] === undefined ? 6 : to[t.at]; }
    s.v = 4; return s;
  }
  /* 年表がない前の保存データから、残っている大きなできごとを移す */
  function splitLog(s) { if (!s.chron) { s.chron = s.log.filter(e => e.big); s.log = s.log.filter(e => !e.big); } }
  /* ---------- 文明 ----------
     種が入れ替わっても続くよう、種ではなく分類で数える。同時に1つだけ。
     止まっている理由が遊ぶ人にわかるよう、進み方に乱数は使わない */
  const STAGE = ['めばえ', '集落', '農耕', '都市', '工業', '宇宙'], NEED = [200, 300, 400, 500, 500, 200], FARM = 1.1, SITES = 12;
  const CIV = { mamm: '人の文明', dino: '恐竜人の文明', rept: 'トカゲ人の文明', amph: 'カエル人の文明', bird: '話す鳥の文明', insc: '昆虫人の文明', arac: 'クモ人の文明', arth: 'カニ人の文明', moll: 'タコの文明', squid: 'イカの文明', ink: 'インクリングの文明' };
  const civKey = v => v.ink ? 'ink' : v.k || v.c;
  const RISE = [null,
    ['集落ができた', 'が集まって暮らしはじめた。小さな家が並んでいく。', 'が石を積み、海の底に家を並べていく。'],
    ['農耕のはじまり', 'が種をまき、実りを待つことを覚えた。', 'が海藻を育て、実りを待つことを覚えた。'],
    ['都市の誕生', 'の街に、夜どおし明かりがともる。', 'の街の明かりが、暗い海を照らす。'],
    ['工業の時代', 'の煙突から煙がのぼる。星が少しずつ暑くなっていく。', 'の塔から泡がのぼる。星が少しずつ暑くなっていく。'],
    ['宇宙への挑戦', 'が発射台を建て、空のむこうを見上げている。', 'が海の上に発射台を浮かべ、空のむこうを見上げている。']];

  /* 人が住んでいる建物の数。sites の先頭から数え、残りは衰退で空いた跡。発展し直すと、新しく建てる前に跡から建て直す */
  const homes = v => Math.min(v.sites.length, v.lv * 3);
  /* 建てる場所は、場所の番号から決める。乱数を使うと、読み直したあとの続きが変わってしまう */
  function build(s, v, mine) {
    const lands = []; for (let h = 0; h < NH; h++) { const n = mine.reduce((a, x) => a + x.pop[h], 0); if (n > .3 && h < 3 === v.sea) lands.push([h, n]); }
    if (!lands.length) return;
    lands.sort((a, b) => b[1] - a[1]); const z = zones(s.eff.sea);
    for (let k = 0; k < 3 && v.sites.length < Math.min(SITES, v.lv * 3); k++) {
      const h = lands[k % lands.length][0], xs = z[h];
      for (let i = 0; i < 40 && xs.length; i++) {
        const x = xs[Math.floor((v.at * .137 + v.sites.length * .618 + i * .271) % 1 * xs.length)];
        if (LAKES.some(l => x >= l[0] && x <= l[1]) || v.sites.some(q => Math.abs(q[0] - x) < 36)) continue;
        v.sites.push([x, h]); break;
      }
    }
  }
  function endCiv(s, away, mine) {
    const v = s.civ, key = civKey(v), name = CIV[key]; s.civ = null; s.heat = (s.heat || 0) + v.heat;
    const left = v.sites.map((q, i) => [q[0], q[1], i < homes(v) ? v.lv : Math.floor(i / 3) + 1]); if (left.length) s.ruins = (s.ruins || []).concat(left).slice(-SITES);
    if (!v.lv) return;
    s.civEnd = s.step; delete s.ext[v.c];
    (s.marks = s.marks || []).push([s.step, away ? '旅立ち' : '文明の滅び']); if (s.marks.length > 30) s.marks.shift();
    if (!away) { note(s, 'dead', name + 'の滅び', STAGE[v.lv] + 'まで進んだ街から、だれもいなくなった。遺跡だけが残っている。', 0, true, 'ruin'); return; }
    for (const x of mine) { x.pop = none(); x.N = 0; x.left = true; }
    s.left = (s.left || []).filter(c => c !== key).concat(key);
    for (const i of [0, 1]) if (s.lord[i] === v.c) { s.lord[i] = ''; (s.fall = s.fall || [0, 0])[i] = s.step; } // 旅立ちの記録と「主役が倒れた」を二重に知らせない
    note(s, 'life', '星の海への旅立ち', name + 'が、生まれた星に別れを告げた。残された生き物たちの時代が始まる。', 0, true, 'leave'); s.fx.push({ t: 'leave', town: { c: v.c, ink: v.ink, sea: v.sea, sites: v.sites } });
  }
  /* 絶滅したあとも系統樹から同じ姿を見られるように、系統樹の遺伝子にもしるしを付ける */
  function paint(s, mine) { for (const x of mine) if (!x.g.ink) evolve(s, x, Object.assign({}, x.g, { ink: 1 })); }
  function civilize(s) {
    if (s.heat) s.heat = Math.max(0, s.heat - .02);
    let v = s.civ; const wise = s.species.filter(x => x.N >= .8 && isMind(x.g));
    if (!v) {
      if (!wise.length || (s.civEnd && s.step - s.civEnd < 300)) return;
      const x = wise.reduce((a, b) => b.N > a.N ? b : a);
      s.civ = { c: x.g.c, k: mindKey(x.g), sea: x.g.hab < 2.65, at: s.step, lv: 0, pt: 0, avg: x.N, gone: 0, down: 0, heat: 0, sites: [] };
      if (s.civEnd) note(s, 'mile', 'ふたたび知性がめばえた', x.name + 'が、遠い昔の遺跡を見つめている。' + MIND[nameKey(x.g)] + 'の時代が始まる。', x.id, true, 'again');
      return;
    }
    if (!v.k) { const x = wise.find(x => x.g.c === v.c); if (x) v.k = mindKey(x.g); else if (v.c !== 'moll') v.k = v.c; } // イカとタコを分ける前の文明
    const mine = wise.filter(x => mindKey(x.g) === v.k);
    if (v.ink) paint(s, mine);
    if (v.lv !== 4) v.heat = Math.max(0, v.heat - .02); else v.heat = Math.min(8, v.heat + .02);
    if (!mine.length) { if (++v.gone >= 60) endCiv(s, false, mine); return; }
    const N = mine.reduce((a, x) => a + x.N, 0), top = mine.reduce((a, b) => b.N > a.N ? b : a);
    v.gone = 0; v.avg += (N - v.avg) * .01;
    if (v.lv && N < v.avg * .5 && s.step - v.down >= 200) {
      v.lv--; v.pt = 0; v.down = s.step; note(s, 'dead', CIV[civKey(v)] + 'の衰退', '急に数が減り、' + STAGE[v.lv] + (v.lv ? 'の暮らしに戻った。' : 'のころの暮らしに戻った。'), top.id, true, 'decline'); return;
    }
    v.pt += Math.min(1, N / 90) * (s.shocks.length ? .3 : 1);
    if (v.pt < NEED[v.lv]) return;
    if (v.lv === STAGE.length - 1) { endCiv(s, true, mine); return; }
    v.pt = 0; v.lv++; build(s, v, mine); const r = RISE[v.lv]; note(s, 'mile', r[0], top.name + r[v.sea ? 2 : 1], top.id, true, 'stage');
    if (v.k === 'squid' && v.lv >= INK && !v.ink) { v.ink = 1; paint(s, mine); note(s, 'mile', 'インクリングの誕生', top.name + 'が、色あざやかなインクで街を染めはじめた。いつしか姿も変わり、インクリングと呼ばれるようになった。', top.id, true, 'ink'); }
  }
  /* 画面に出す文明の名前・段階・次の段階までの割合。文明がなければ null */
  /* その種が今いる文明の段階。文明を持たない種は 0 */
  const civLv = (s, g) => s.civ && isMind(g) && mindKey(g) === (s.civ.k || s.civ.c) ? s.civ.lv : 0;
  const civInfo = s => s.civ ? { name: CIV[civKey(s.civ)], stage: STAGE[s.civ.lv], rate: Math.min(99, Math.floor(s.civ.pt / NEED[s.civ.lv] * 100)) } : null;

  function era(s) {
    const f = s.flags;
    if (s.civ) return s.civ.c === 'mamm' ? '人の時代' : CIV[civKey(s.civ)];
    if (f.mind) { const x = s.species.filter(x => isMind(x.g)).sort((a, b) => b.N - a.N)[0]; if (x) return x.g.c === 'mamm' ? '人の時代' : CIV[nameKey(x.g)]; }
    return s.eraC ? ERA[s.eraC] : f.multi ? '多細胞の時代' : f.o2 ? '酸素の時代' : f.photo ? '光の時代' : '原始の海';
  }

  const Sim = { W, CORE, H, SX, VOLC, LAKES, BIO, NH, HAB, zoneMap, migrate, splitLog, civilize, civInfo, civLv, evolve, ENDS, makeRoot, homes, STAGE, CLS, BRANCH, takeOff, sub, o2goal, TYPES, affinity, LANDER, SWIMMER, MIND, ERA, WHY, FOOD, isMind, isCeph, isSquid, isInk, mindKey, nameKey, keepArms, wit, benthic, CHEMO, PHOTO, HETERO, terrain, seaY, zones, create, step, computeEnv, setDrift, causes, disaster, form, describe, mainHab, era, fmt, clamp, smooth, groupOf };
  root.Sim = Sim;
  if (typeof module !== 'undefined') module.exports = Sim;
})(typeof window !== 'undefined' ? window : globalThis);
