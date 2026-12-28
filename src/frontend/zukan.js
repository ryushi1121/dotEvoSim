/* 生き物図鑑の中身。出会いの判定・読み書き・ヒント(描画には依存しない。Node でも動く) */
(function (root) {
  'use strict';
  const Sim = root.Sim || require('./sim.js');
  const { CLS, MIND, BRANCH, BIO } = Sim;
  const MET = .8; // できごと欄の「○○の登場」と同じ基準にして、お知らせと図鑑の食い違いを防ぐ

  const ANIMAL = ['mamm', 'bird', 'dino', 'rept', 'amph', 'fish', 'insc', 'arac', 'arth', 'moll', 'worm', 'cnid'];
  const OTHER = ['angi', 'gymn', 'fern', 'moss', 'alga', 'cyan', 'prot', 'bact'];
  /* ---------- 影の見本 ----------
   * 出会う前は遺伝子がないので、そのなかまらしい形を決めておく */
  const PLAIN = { cx: .5, size: .4, hab: 4.1, dry: .3, topt: 18, diet: .2, loco: .4, armor: 0, sense: .3, fly: 0, warm: 0, hue: 120, hue2: 200, neck: .4, tail: .5, bulk: .5, crest: .3, pat: .2, legs: .6, seed: 7 };
  const LOOK = {
    bact: { cx: .05, size: .1, hab: 0 }, cyan: { cx: .08, size: .1, hab: 1 }, alga: { cx: .3, hab: 1.5 }, moss: { cx: .3, size: .2, hab: 3.5 }, fern: { cx: .45, size: .5 }, gymn: { cx: .6, size: .9 }, angi: { cx: .75, size: .8, crest: .8 },
    prot: { cx: .15, size: .15, hab: 1 }, cnid: { cx: .3, size: .5, hab: 1 }, worm: { cx: .3, size: .25, hab: 2 }, moll: { cx: .35, size: .5, hab: 1.5, neck: .7 }, arth: { cx: .45, hab: 2 }, arac: { cx: .45, size: .27, tail: .2 },
    insc: { size: .27, fly: .6 }, fish: { size: .5, hab: 1, loco: .6 }, amph: { hab: 3.5, tail: .2 }, rept: { cx: .65, size: .5 }, dino: { cx: .75, size: .9, diet: .8 }, bird: { cx: .85, size: .35, fly: .7, warm: .8 }, mamm: { cx: .8, size: .5, warm: .8 }
  };
  const WISE = { cx: .95, sense: .9, size: .5, fly: 0, armor: .1, diet: .5 };

  /* ---------- なかま ----------
   * 分類ごとの [ID, Sim.sub が返す名前, LOOK から変えるところ]。前にあるものほど、枠の絵に選ばれやすい */
  const KINDS = {
    mamm: [['deer', 'シカ・ウマのなかま', { neck: .8, legs: .95, bulk: .15, tail: .3 }], ['mouse', 'ネズミのなかま', { size: .15, legs: .15, tail: 1 }], ['goat', 'ヤギのなかま', { topt: 8, hab: 4.7, dry: .5, size: .4, legs: .7, bulk: .3, crest: .8, tail: .1 }], ['camel', 'ラクダのなかま', { dry: .95, hab: 4.5, neck: 1, legs: 1, bulk: .5 }], ['elephant', 'ゾウ・サイのなかま', { size: .9 }], ['mammoth', 'マンモスのなかま', { size: .9, topt: 0, hab: 4.9, dry: .55 }],
      ['wolf', 'オオカミ・ネコのなかま', { diet: .8, legs: .6, bulk: .1, tail: 1, neck: .2 }], ['weasel', 'イタチのなかま', { diet: .8, size: .2, legs: .1, bulk: 0, tail: .9, neck: .5 }], ['snowcat', 'ユキヒョウ・シロクマのなかま', { diet: .8, topt: 0, hab: 4.9, dry: .55 }], ['whale', 'クジラのなかま', { hab: 1, dry: 0, size: .9 }], ['dolphin', 'イルカ・アザラシのなかま', { hab: 1, dry: 0, size: .45 }], ['bat', 'コウモリのなかま', { size: .2, fly: .7 }]],
    bird: [['small', '小鳥のなかま', { size: .2 }], ['eagle', 'ワシのなかま', { diet: .8 }], ['ostrich', 'ダチョウのなかま', { fly: 0, size: .5, hab: 4.3, dry: .55 }], ['terror', '恐鳥のなかま', { fly: 0, size: .75, diet: .8 }], ['penguin', 'ペンギンのなかま', { fly: 0, hab: 2.4, dry: 0, topt: 4 }]],
    dino: [['theropod', '獣脚類(肉食恐竜)', {}], ['sauropod', '竜脚類(首の長い恐竜)', { diet: .1, neck: .8 }], ['armored', '鎧竜・角竜のなかま', { diet: .1, armor: .6 }], ['ornithopod', '鳥脚類のなかま', { diet: .1, neck: .3, size: .5 }]],
    rept: [['lizard', 'トカゲのなかま', { size: .3 }], ['turtle', 'カメのなかま', { armor: .6 }], ['snake', 'ヘビのなかま', { legs: .1 }], ['croc', 'ワニのなかま', { size: .75, diet: .8, hab: 3.5, dry: .1 }], ['monitor', 'オオトカゲのなかま', { size: .75, diet: .8, hab: 4.3, dry: .55 }], ['desert', 'サバクトカゲのなかま', { size: .3, hab: 4.5, dry: .95 }], ['plesiosaur', '首長竜のなかま', { hab: 1.5, dry: 0, diet: .8, neck: .8 }], ['ichthyosaur', '魚竜のなかま', { hab: 1.5, dry: 0, diet: .8, neck: .2 }], ['pterosaur', '翼竜のなかま', { size: .3, fly: .7, diet: .8 }]],
    amph: [['frog', 'カエルのなかま', {}], ['newt', 'サンショウウオのなかま', { tail: .8 }], ['bigfrog', '巨大カエルのなかま', { size: .7 }], ['bignewt', '巨大サンショウウオのなかま', { size: .7, tail: .8 }]],
    fish: [['bony', '硬骨魚のなかま', {}], ['shark', 'サメのなかま', { size: .7, diet: .8 }], ['armored', '甲冑魚のなかま', { armor: .6 }]],
    insc: [['dragonfly', 'トンボのなかま', {}], ['beetle', '甲虫のなかま', { armor: .5 }], ['ant', 'アリのなかま', { fly: 0 }], ['bigdragonfly', '巨大トンボのなかま', { size: .6 }], ['bigbeetle', '巨大甲虫のなかま', { size: .6, armor: .5, fly: 0 }], ['bigant', '巨大アリのなかま', { size: .6, fly: 0 }]],
    arac: [['spider', 'クモのなかま', {}], ['scorpion', 'サソリのなかま', { tail: .8, hab: 4.5, dry: .95 }], ['bigspider', '巨大クモのなかま', { size: .55 }], ['bigscorpion', '巨大サソリのなかま', { size: .55, tail: .8, hab: 4.5, dry: .95 }]],
    arth: [['crab', 'カニのなかま', {}], ['trilobite', '三葉虫のなかま', { cx: .3 }], ['shrimp', 'エビのなかま', { neck: .8, hab: 1 }], ['landcrab', '陸ガニのなかま', { hab: 3.1 }], ['bigcrab', '巨大ガニ', { size: .7 }]],
    moll: [['ammonite', 'アンモナイトのなかま', {}], ['seasnail', '巻貝のなかま', { neck: .3 }], ['squid', 'イカのなかま', { cx: .55, tail: .8 }], ['octopus', 'タコのなかま', { cx: .55, tail: .2 }], ['snail', 'カタツムリのなかま', { cx: .4, hab: 3.5, size: .3 }], ['bigsnail', '巨大カタツムリ', { cx: .6, hab: 3.5, size: .64 }], ['walker', '陸を歩くイカ・タコ', { cx: .7, hab: 3.5 }]],
    worm: [['rag', 'ゴカイのなかま', {}], ['earth', 'ミミズのなかま', { hab: 3.5 }]],
    cnid: [['jelly', 'クラゲのなかま', {}]],
    angi: [['tree', '花の咲く木', {}], ['flower', '草花', { size: .3 }], ['acacia', 'アカシアのなかま', { hab: 4.3, dry: .55 }], ['meadow', '草原の草花', { size: .3, hab: 4.3, dry: .55 }], ['cactus', 'サボテンのなかま', { size: .4, hab: 4.5, dry: .95 }], ['birch', 'シラカバのなかま', { topt: 5, hab: 4.7, dry: .5 }], ['alpine', '高山の花', { size: .25, topt: 5, hab: 4.7, dry: .5 }]],
    gymn: [['conifer', '針葉樹のなかま', {}], ['snow', '雪に耐える針葉樹', { topt: -2, hab: 4.9, dry: .55 }], ['cycad', 'ソテツのなかま', { size: .35 }]],
    fern: [['tree', '木のようなシダ', {}], ['fern', 'シダ', { size: .3 }]],
    moss: [['moss', 'コケ', {}]],
    alga: [['seaweed', '海藻', {}], ['single', '単細胞の藻', { cx: .15, size: .15 }]],
    cyan: [['microbe', '光合成をする微生物', {}]],
    prot: [['amoeba', 'アメーバのなかま', { diet: .1 }], ['hunter', 'ゾウリムシのような狩人', { diet: .8 }]],
    bact: [['microbe', '化学合成の微生物', {}]]
  };

  const plain = group => c => ({ id: c, c, mind: false, group, kinds: KINDS[c].map(k => c + '/' + k[0]) });
  const SLOTS = [
    ...ANIMAL.map(plain('動物')), ...OTHER.map(plain('植物・微生物')),
    ...ANIMAL.filter(c => MIND[c]).map(c => ({ id: 'mind:' + c, c, mind: true, group: '知性を持つもの', kinds: ['mind:' + c] })),
    { id: 'mind:squid', c: 'moll', mind: true, group: '知性を持つもの', kinds: ['mind:squid'] },
    { id: 'mind:ink', c: 'moll', mind: true, hidden: true, group: '知性を持つもの', kinds: ['mind:ink'] } // 隠し枠。出会うまでは、枠があることも見せない
  ];
  const slots = new Map(SLOTS.map(s => [s.id, s])), items = new Map(), byName = new Map();
  for (const s of SLOTS) if (s.mind) items.set(s.id, { c: s.c, mind: true, n: MIND[s.id.slice(5)], look: s.c === 'moll' ? Object.assign({ hab: 3.5, tail: s.id === 'mind:moll' ? .2 : .8 }, s.hidden ? { ink: 1 } : {}) : s.c === 'arth' ? { hab: 3.1 } : s.c === 'bird' ? { fly: .6 } : {} });
    else KINDS[s.c].forEach(([, n, look], i) => { items.set(s.kinds[i], { c: s.c, mind: false, n, look }); byName.set(s.c + ' ' + n, s.kinds[i]); });
  const HIDDEN = SLOTS.filter(s => s.hidden), TOTAL = items.size - HIDDEN.length;
  const shown = book => SLOTS.filter(s => !s.hidden || book[s.id]), total = book => TOTAL + HIDDEN.filter(s => book[s.id]).length;
  const nameOf = id => items.has(id) ? items.get(id).n : CLS[slots.get(id).c].n;
  const slotOf = id => slots.has(id) ? id : items.get(id).c;
  const idOf = g => Sim.isMind(g) ? 'mind:' + Sim.nameKey(g) : byName.get(g.c + ' ' + Sim.sub(g)) || '';
  function sample(id) {
    const { c, mind, look } = items.get(id) || items.get(slots.get(id).kinds[0]);
    return Object.assign({}, PLAIN, LOOK[c], mind ? WISE : {}, look, { c, kind: CLS[c].k });
  }
  function progress(book, id) { const k = slots.get(id).kinds; return [k.filter(i => book[i]).length, k.length]; }
  const cover = (book, id) => slots.get(id).kinds.find(i => book[i]) || '';

  /* ---------- 出会いの判定 ---------- */
  function add(book, g, name, home, myr, type) {
    const id = idOf(g); if (!id || book[id]) return [];
    book[id] = { n: name, g: Object.assign({}, g), h: home, m: myr, t: type || '名もない星', s: 0 }; return [id];
  }
  function scan(book, s) {
    const got = [];
    for (const x of s.species) if (x.N >= MET) got.push(...add(book, x.g, x.name, Sim.mainHab(x), s.myr, s.type));
    return got;
  }
  /* 図鑑ができる前から続いている星では、絶滅した種が系統樹にしか残っていない */
  function backfill(book, s) {
    const got = [];
    for (const t of s.tree) if (t.s.some((v, i) => i % 2 && v >= MET)) got.push(...add(book, t.g, t.n, t.at, t.m, s.type));
    got.push(...scan(book, s));
    return got;
  }

  /* ---------- 星の種類 ----------
     星の種類 → その種類の星での図鑑。中身は図鑑と同じ形なので、progress や cover もそのまま使える。
     空の図鑑は「訪れたが、まだ何にも出会っていない」しるし */
  const STARS = [['calm', 'おだやかな星'], ['water', '水の星'], ['sand', '砂の星'], ['ice', '氷の星'], ['jungle', '密林の星'], ['volcano', '火山の星'], ['bright', 'まぶしい星'], ['dim', 'うす暗い星']].map(([id, n]) => ({ id, n }));
  const starOf = name => { const s = STARS.find(s => s.n === name); return s ? s.id : ''; };
  /* 記録が増えたら true。NEW の印は全体の図鑑だけで使うので、こちらは見たものとして残す */
  function visit(stars, s, old) {
    const id = starOf(s.type); if (!id) return false;
    const first = !stars[id], b = stars[id] || (stars[id] = {}), got = (old ? backfill : scan)(b, s);
    for (const i of got) b[i].s = 1;
    return first || got.length > 0;
  }
  /* 星の種類を記録する前から遊んでいる場合。図鑑には最初に出会った星しか残っていないので、分かる分だけ移す */
  function seedStars(book, names) {
    const o = {};
    for (const k in book) { const id = starOf(book[k].t); if (id) (o[id] = o[id] || {})[k] = Object.assign({}, book[k], { s: 1 }); }
    for (const n of names) { const id = starOf(n); if (id && !o[id]) o[id] = {}; }
    return o;
  }

  /* ---------- 読み書き ---------- */
  const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const RATIO = ['cx', 'size', 'dry', 'diet', 'loco', 'armor', 'sense', 'fly', 'warm', 'neck', 'tail', 'bulk', 'crest', 'pat', 'legs'], FREE = ['topt', 'hue', 'hue2', 'seed'];
  /* 範囲の外の値は、絵を描くときに画面が固まるおそれがあるので受けつけない */
  function valid(r) {
    if (!isObj(r) || !isObj(r.g) || !Object.hasOwn(CLS, r.g.c)) return false; const g = r.g;
    return g.kind === CLS[g.c].k && RATIO.every(k => typeof g[k] === 'number' && g[k] >= 0 && g[k] <= 1) && FREE.every(k => Number.isFinite(g[k])) && Number.isFinite(g.hab) && g.hab >= 0 && g.hab <= 5
      && typeof r.n === 'string' && typeof r.t === 'string' && Number.isFinite(r.m) && Number.isInteger(r.h) && r.h >= 0 && r.h < Sim.NH;
  }
  function parse(text) {
    if (text === null) return { book: {}, broken: false };
    let d; try { d = JSON.parse(text); } catch (e) { return { book: {}, broken: true }; }
    if (!isObj(d) || !isObj(d.e)) return { book: {}, broken: true };
    return { book: records(d.e, d.v === 1), broken: false };
  }
  /* イカとタコを分ける前は同じ枠だったので、遺伝子に合うほうへ移す */
  const SPLIT = { 'moll/squid': 'moll/octopus', 'mind:moll': 'mind:squid' };
  function records(e, v1) {
    const book = {};
    for (const key of Object.keys(e)) {
      const r = e[key]; if (!valid(r)) continue;
      const id = idOf(r.g), old = v1 && key === r.g.c && !Sim.isMind(r.g); // 前の形式は分類ごとに1件だったので、遺伝子からなかまを決める
      if (!id || (id !== key && !old && SPLIT[key] !== id)) continue;
      const { n, g, h, m, t, s } = r; book[id] = { n, g, h, m, t, s: s ? 1 : 0 };
    }
    return book;
  }
  /* 姿を変えた種が名前を引きついでいたころの記録には、別の枠に同じ名前がある。1つだけ残し、ほかは同じ語幹で付け直す。
   * 星ごとの図鑑にも同じ記録があるので、まとめて直して名前をそろえる */
  function tidy(book, stars) {
    const all = [book, ...Object.values(stars)], who = new Map(), order = [...items.keys()]; let changed = false;
    for (const b of all) for (const id in b) { const n = b[id].n; if (!who.has(n)) who.set(n, new Set()); who.get(n).add(id); }
    for (const [n, ids] of [...who]) {
      if (ids.size < 2) continue; const stem = [...n].slice(0, 3).join('');
      for (const id of order.filter(id => ids.has(id)).slice(1)) {
        const ends = Sim.ENDS[items.get(id).c]; let name = '';
        for (let i = 0; !name; i++) { const v = stem + ['', 'ト', 'ロ', 'マ', 'リ', 'ノ'][Math.floor(i / ends.length) % 6].repeat(1 + Math.floor(i / ends.length / 6)) + ends[i % ends.length]; if (!who.has(v)) name = v; }
        who.set(name, new Set([id])); for (const b of all) if (b[id] && b[id].n === n) { b[id].n = name; changed = true; }
      }
    }
    return changed;
  }
  const stringify = book => JSON.stringify({ v: 2, e: book });
  /* 別のタブの記録と合わせる。a にある記録を優先する */
  function merge(a, b) {
    const o = {}; for (const id of items.keys()) { const x = a[id] || b[id]; if (x) o[id] = Object.assign({}, x, { s: (a[id] && a[id].s) || (b[id] && b[id].s) ? 1 : 0 }); }
    return o;
  }

  function parseStars(text) {
    let d; try { d = JSON.parse(text); } catch (e) { d = null; }
    if (!isObj(d) || !isObj(d.p)) return { stars: {}, broken: true };
    const stars = {}; for (const { id } of STARS) if (Object.hasOwn(d.p, id) && isObj(d.p[id])) stars[id] = records(d.p[id], false);
    return { stars, broken: false };
  }
  const stringifyStars = stars => JSON.stringify({ v: 1, p: stars });
  function mergeStars(a, b) { const o = {}; for (const { id } of STARS) if (a[id] || b[id]) o[id] = merge(a[id] || {}, b[id] || {}); return o; }

  /* ---------- ヒント ---------- */
  const EARLY = { bact: '星に最初に生まれる命。', cyan: '太陽の光を食べはじめた、小さな命。', prot: '酸素がたまりはじめると現れる、小さな命。' };
  function hint(book, id) {
    const { c, mind, kinds } = slots.get(slotOf(id));
    if (mind) return '主役の座を長く守った系統に、知性がめばえることがある。';
    if (!slots.has(id) && kinds.some(i => book[i])) return clue(sample(id));
    if (EARLY[c]) return EARLY[c];
    const from = BRANCH.find(b => b[1] === c)[0];
    return (cover(book, from) ? CLS[from].n : 'まだ見ぬ生き物') + 'から枝分かれする。';
  }
  /* 見本の特徴を言葉にする。ふだんの上限を超える体は、主役にしか許されない(sim.js の gate) */
  function clue(g) {
    const q = CLS[g.c], far = b => Math.abs(b.ax - g.hab) + (b.ax >= 3 ? Math.abs(b.dry - g.dry) : 0), home = BIO.reduce((a, b) => far(b) < far(a) ? b : a), w = [];
    if (g.size > .6) w.push('大きな体'); else if (g.size < .25) w.push('小さな体');
    if (g.kind === Sim.HETERO) w.push(Sim.FOOD(g));
    if (g.fly > .4) w.push('空を飛ぶ'); if (g.armor > .35) w.push('かたい体'); if (g.topt < 9) w.push('寒さに強い'); if (g.dry > .75) w.push('乾きに強い');
    return home.n + 'のあたり。' + (w.length ? w.join('・') + '。' : '') + (g.size > q.sz || g.cx > q.cx[1] ? '主役の座についた系統に現れる。' : '');
  }

  const Zukan = { SLOTS, TOTAL, shown, total, nameOf, slotOf, progress, cover, sample, scan, backfill, parse, stringify, tidy, merge, hint, STARS, starOf, visit, seedStars, parseStars, stringifyStars, mergeStars };
  root.Zukan = Zukan;
  if (typeof module !== 'undefined') module.exports = Zukan;
})(typeof window !== 'undefined' ? window : globalThis);
