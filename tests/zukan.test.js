'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Sim = require('../src/frontend/sim.js');
const Zukan = require('../src/frontend/zukan.js');

const species = (id, N, name = 'テスト種') => {
  const pop = new Array(Sim.NH).fill(0); pop[4] = N;
  return { id: 1, g: { ...Zukan.sample(id) }, pop, N, name, bornMyr: 100 };
};
const state = (list, tree = []) => ({ species: list, tree, myr: 1820, type: '水の星' });

test('枠は全分類と知性を持つ種の全種類に対応する', () => {
  const want = [...Object.keys(Sim.CLS), ...Object.keys(Sim.MIND).map(c => 'mind:' + c)];
  assert.deepEqual(Zukan.SLOTS.map(s => s.id).sort(), want.sort());
});

test('集める対象は、なかま 81 と知性 10 の合計 91', () => {
  const ids = Zukan.shown({}).flatMap(s => s.kinds);
  assert.equal(Zukan.TOTAL, 91);
  assert.equal(ids.length, 91);
  assert.equal(new Set(ids).size, 91);
});

test('個体数が 0.8 以上になってから登録する', () => {
  const book = {};
  assert.deepEqual(Zukan.scan(book, state([species('amph/frog', .79)])), []);
  assert.deepEqual(Zukan.scan(book, state([species('amph/frog', .8)])), ['amph/frog']);
  assert.deepEqual({ ...book['amph/frog'], g: null }, { n: 'テスト種', g: null, h: 4, m: 1820, t: '水の星', s: 0 });
});

test('最初に出会った種を上書きしない', () => {
  const book = {};
  Zukan.scan(book, state([species('fish/bony', 5, '最初')]));
  assert.deepEqual(Zukan.scan(book, state([species('fish/bony', 9, '次')])), []);
  assert.equal(book['fish/bony'].n, '最初');
});

test('登録したあとに種の遺伝子が変わっても、記録は変わらない', () => {
  const book = {}, x = species('fish/bony', 5), size = x.g.size;
  Zukan.scan(book, state([x]));
  x.g.size = .01;
  assert.equal(book['fish/bony'].g.size, size);
});

test('知性を持つ種は、特別枠だけに登録する', () => {
  const book = {};
  assert.deepEqual(Zukan.scan(book, state([species('mind:dino', 3)])), ['mind:dino']);
});

test('同じ種でも、体が変わって別のなかまになれば登録する', () => {
  const book = {}, x = species('mamm/deer', 3);
  Zukan.scan(book, state([x]));
  x.g = { ...x.g, size: .9 };
  assert.deepEqual(Zukan.scan(book, state([x])), ['mamm/elephant']);
});

test('一覧にないなかまは登録せず、落ちもしない', () => {
  const x = species('rept/lizard', 3); x.g.c = 'まだない分類'; // sim.js だけに分類を足した場合
  assert.deepEqual(Zukan.scan({}, state([x])), []);
});

test('翼竜とコウモリも登録する', () => {
  assert.deepEqual(Zukan.scan({}, state([species('rept/pterosaur', 3), species('mamm/bat', 3)])), ['rept/pterosaur', 'mamm/bat']);
});

test('系統樹の記録から、絶滅した種も拾う', () => {
  const rec = (id, peak, n) => ({ g: { ...Zukan.sample(id) }, n, m: 900, at: 2, s: [10, .1, 20, peak, 30, 0] });
  const book = {};
  const added = Zukan.backfill(book, state([], [rec('cnid/jelly', 4, '栄えた種'), rec('worm/rag', .5, '栄えなかった種')]));
  assert.deepEqual(added, ['cnid/jelly']);
  assert.equal(book['cnid/jelly'].n, '栄えた種');
  assert.equal(book['cnid/jelly'].m, 900);
  assert.equal(book['cnid/jelly'].h, 2);
});

test('保存して読み直しても同じ内容になる', () => {
  const book = {};
  Zukan.scan(book, state([species('mind:moll', 3), species('fern/fern', 2)]));
  assert.deepEqual(Zukan.parse(Zukan.stringify(book)), { book, broken: false });
});

test('保存データがなければ空の図鑑になる', () => {
  assert.deepEqual(Zukan.parse(null), { book: {}, broken: false });
});

test('読めない保存データは、こわれていると分かる', () => {
  for (const text of ['', '{', 'null', '[]', '1', '{"v":1}', '{"v":1,"e":[]}']) assert.deepEqual(Zukan.parse(text), { book: {}, broken: true }, text);
});

test('おかしい枠だけを捨てる', () => {
  const book = {};
  Zukan.scan(book, state([species('fish/bony', 3), species('fern/fern', 3), species('mamm/deer', 3), species('bird/small', 3), species('moss/moss', 3)]));
  const raw = JSON.parse(Zukan.stringify(book));
  raw.e.unknown = raw.e['fish/bony'];              // 知らない枠
  raw.e.constructor = raw.e['fish/bony'];          // オブジェクトがもともと持つ名前
  raw.e['mind:mamm'] = raw.e['mamm/deer'];         // 知性の条件を満たさない
  raw.e['amph/frog'] = raw.e['fish/bony'];         // 分類が違う
  raw.e['fish/shark'] = raw.e['fish/bony'];        // なかまが違う
  delete raw.e['fern/fern'].g.size;                // 足りない遺伝子
  raw.e['bird/small'].g.size = 1e6;                // 絵を描けない大きさ
  raw.e['moss/moss'] = null;
  assert.deepEqual(Object.keys(Zukan.parse(JSON.stringify(raw)).book).sort(), ['fish/bony', 'mamm/deer']);
});

test('前の形式の記録を、なかまに分けて引き継ぐ', () => {
  const r = id => ({ n: id, g: Zukan.sample(id), h: 4, m: 900, t: '水の星', s: 1 });
  const old = { v: 1, e: { amph: r('amph/newt'), mamm: r('mamm/whale'), dino: r('mind:dino'), 'mind:dino': r('mind:dino'), fish: { n: 'こわれた記録' } } };
  const { book, broken } = Zukan.parse(JSON.stringify(old));
  assert.equal(broken, false);
  assert.deepEqual(Object.keys(book).sort(), ['amph/newt', 'mamm/whale', 'mind:dino']);
  assert.equal(book['amph/newt'].n, 'amph/newt');
  assert.equal(book['amph/newt'].s, 1);
});

test('分類の枠は、出会った数と代表の記録を返す', () => {
  const book = {};
  assert.deepEqual(Zukan.progress(book, 'mamm'), [0, 12]);
  assert.equal(Zukan.cover(book, 'mamm'), '');
  Zukan.scan(book, state([species('mamm/whale', 3), species('mamm/mouse', 3)]));
  assert.deepEqual(Zukan.progress(book, 'mamm'), [2, 12]);
  assert.equal(Zukan.cover(book, 'mamm'), 'mamm/mouse');
  assert.deepEqual(Zukan.progress(book, 'mind:mamm'), [0, 1]);
});

test('2つの図鑑を合わせると、先にある記録と見た印が残る', () => {
  const a = {}, b = {};
  Zukan.scan(a, state([species('fish/bony', 3, '先')]));
  Zukan.scan(b, state([species('fish/bony', 3, '後'), species('fern/fern', 3)]));
  b['fish/bony'].s = 1;
  const m = Zukan.merge(a, b);
  assert.equal(m['fish/bony'].n, '先');
  assert.equal(m['fish/bony'].s, 1);
  assert.ok(m['fern/fern']);
  assert.equal(a['fish/bony'].s, 0, '元の図鑑は変えない');
});

test('分類のヒントは、元の分類に出会うまで名前を伏せる', () => {
  assert.equal(Zukan.hint({}, 'rept'), 'まだ見ぬ生き物から枝分かれする。');
  assert.equal(Zukan.hint({ 'amph/newt': {} }, 'rept'), '両生類から枝分かれする。');
  for (const s of Zukan.SLOTS) for (const id of [s.id, ...s.kinds]) assert.ok(Zukan.hint({}, id).length > 5, id);
});

test('なかまのヒントは、特徴とすみかを伝える', () => {
  const book = { 'mamm/deer': {}, 'arac/scorpion': {} };
  assert.equal(Zukan.hint(book, 'mamm/mammoth'), '雪山のあたり。大きな体・植物食・寒さに強い。');
  assert.match(Zukan.hint(book, 'arac/bigspider'), /主役の座についた系統に現れる。$/);
  assert.doesNotMatch(Zukan.hint(book, 'arac/spider'), /主役/);
});

test('影の見本となかまの名前が、sim.js の判定と一致する', () => {
  for (const { c, mind, kinds } of Zukan.SLOTS) for (const id of kinds) {
    const g = Zukan.sample(id), q = Sim.CLS[c];
    assert.equal(g.c, c); assert.equal(g.kind, q.k);
    assert.equal(Sim.isMind(g), mind, id);
    assert.equal(Sim.sub(g), Zukan.nameOf(id), id);
    assert.ok(g.hab >= q.hab[0] && g.hab <= q.hab[1], id + ' のすみか');
  }
});

test('実際に星を進めると図鑑が埋まり、保存データも正しく読める', () => {
  const s = Sim.create(), book = {};
  for (let i = 0; i < 2500; i++) {
    Sim.step(s);
    for (const id of Zukan.scan(book, s)) assert.ok(Zukan.nameOf(id));
    for (const x of s.species) if (x.N >= .8) assert.ok(Object.keys(book).some(id => Zukan.nameOf(id) === Sim.sub(x.g)), '一覧にないなかま: ' + Sim.sub(x.g));
  }
  for (const id of ['bact', 'cyan', 'prot']) assert.ok(Zukan.progress(book, id)[0], id);
  assert.deepEqual(Zukan.parse(Zukan.stringify(book)).book, book);
});

/* ---------- 星の種類 ---------- */
const on = (type, list, tree) => ({ ...state(list, tree), type });

test('星の種類の一覧が、sim.js の種類と一致する', () => {
  assert.deepEqual(Zukan.STARS.map(s => s.n), Sim.TYPES.map(t => t[0]));
  assert.equal(new Set(Zukan.STARS.map(s => s.id)).size, 8);
  for (const s of Zukan.STARS) assert.equal(Zukan.starOf(s.n), s.id);
  assert.equal(Zukan.starOf('名もない星'), ''); assert.equal(Zukan.starOf(undefined), '');
});

test('星の種類ごとに、最初の出会いを分けて残す', () => {
  const stars = {};
  assert.equal(Zukan.visit(stars, on('水の星', [species('fish/bony', 3, '水の魚')])), true);
  assert.equal(Zukan.visit(stars, on('水の星', [species('fish/bony', 3, '次の魚')])), false, '変わらなければ保存しない');
  assert.equal(Zukan.visit(stars, on('氷の星', [species('fish/bony', 3, '氷の魚'), species('fern/fern', .5)])), true);
  assert.equal(stars.water['fish/bony'].n, '水の魚'); assert.equal(stars.ice['fish/bony'].n, '氷の魚');
  assert.deepEqual(Object.keys(stars.ice), ['fish/bony']); assert.deepEqual(Object.keys(stars).sort(), ['ice', 'water']);
});

test('生き物に出会う前でも、訪れた星として残る', () => {
  const stars = {};
  assert.equal(Zukan.visit(stars, on('砂の星', [])), true); assert.deepEqual(stars, { sand: {} });
  assert.equal(Zukan.visit(stars, on('知らない星', [species('fish/bony', 3)])), false); assert.deepEqual(stars, { sand: {} });
});

test('遊びかけの星では、絶滅した種も星の記録に拾う', () => {
  const stars = {}, r = { g: { ...Zukan.sample('cnid/jelly') }, n: '昔のクラゲ', m: 900, at: 2, s: [10, 4] };
  Zukan.visit(stars, on('水の星', [], [r]), true); assert.equal(stars.water['cnid/jelly'].n, '昔のクラゲ');
});

test('星の記録がないときは、図鑑とこれまでの星から作る', () => {
  const book = {}; Zukan.scan(book, on('水の星', [species('fish/bony', 3)])); Zukan.scan(book, on('名もない星', [species('fern/fern', 3)]));
  const stars = Zukan.seedStars(book, ['氷の星', '名もない星', undefined]);
  assert.deepEqual(Object.keys(stars).sort(), ['ice', 'water']); assert.deepEqual(Object.keys(stars.water), ['fish/bony']); assert.deepEqual(stars.ice, {});
  assert.equal(book['fish/bony'].s, 0, '元の図鑑は変えない');
});

test('星の記録を保存して読み直せる。おかしいものだけ捨てる', () => {
  const stars = {}; Zukan.visit(stars, on('水の星', [species('fish/bony', 3), species('mamm/deer', 3)])); Zukan.visit(stars, on('砂の星', []));
  assert.deepEqual(Zukan.parseStars(Zukan.stringifyStars(stars)), { stars, broken: false });
  const raw = JSON.parse(Zukan.stringifyStars(stars));
  raw.p.unknown = {}; raw.p.constructor = {}; raw.p.ice = null; raw.p.water['mamm/deer'].g.size = 1e6;
  assert.deepEqual(Zukan.parseStars(JSON.stringify(raw)), { stars: { water: { 'fish/bony': stars.water['fish/bony'] }, sand: {} }, broken: false });
  for (const t of ['', '{', 'null', '[]', '{"v":1}', '{"p":[]}']) assert.deepEqual(Zukan.parseStars(t), { stars: {}, broken: true }, t);
});

test('2つの星の記録を合わせると、先にある記録が残る', () => {
  const a = {}, b = {}; Zukan.visit(a, on('水の星', [species('fish/bony', 3, '先')]));
  Zukan.visit(b, on('水の星', [species('fish/bony', 3, '後'), species('fern/fern', 3)])); Zukan.visit(b, on('氷の星', []));
  const m = Zukan.mergeStars(a, b);
  assert.equal(m.water['fish/bony'].n, '先'); assert.ok(m.water['fern/fern']); assert.deepEqual(m.ice, {});
  assert.deepEqual(Object.keys(a), ['water']); assert.equal(Object.keys(a.water).length, 1, '元の記録は変えない');
});

test('すべての星のすべての枠が埋まっても、保存できる大きさに収まる', () => {
  const stars = {}; for (const s of Zukan.STARS) stars[s.id] = {};
  for (const slot of Zukan.SLOTS) for (const id of slot.kinds) for (const s of Zukan.STARS) stars[s.id][id] = { n: 'ディノネクバトス', g: { ...Zukan.sample(id), topt: 18.123456789012345, size: .123456789012345678, dry: .4567890123456789, hue: 123.45678901234567, sense: .7654321098765432 }, h: 4, m: 1820.5000000001, t: s.n, s: 1 };
  assert.ok(Zukan.stringifyStars(stars).length < 600 * 1024);
});

/* ---------- イカとタコ ---------- */
test('イカとタコを別のなかまとして登録し、知性を持つイカとタコも分ける', () => {
  const book = {};
  assert.deepEqual(Zukan.scan(book, state([species('moll/squid', 3), species('moll/octopus', 3), species('mind:squid', 3), species('mind:moll', 3)])), ['moll/squid', 'moll/octopus', 'mind:squid', 'mind:moll']);
  assert.equal(Sim.sub(book['moll/squid'].g), 'イカのなかま'); assert.equal(Sim.sub(book['moll/octopus'].g), 'タコのなかま');
  assert.equal(Sim.sub(book['mind:squid'].g), '知恵を持つイカ'); assert.equal(Sim.sub(book['mind:moll'].g), '知恵を持つタコ');
});

test('イカとタコを分ける前の記録を、姿に合うほうへ移す', () => {
  const r = id => ({ n: id, g: Zukan.sample(id), h: 1, m: 900, t: '水の星', s: 1 });
  const e = { 'moll/squid': r('moll/octopus'), 'mind:moll': r('mind:squid') };
  assert.deepEqual(Object.keys(Zukan.parse(JSON.stringify({ v: 2, e })).book).sort(), ['mind:squid', 'moll/octopus']);
  assert.deepEqual(Object.keys(Zukan.parseStars(JSON.stringify({ v: 1, p: { water: e } })).stars.water).sort(), ['mind:squid', 'moll/octopus']);
  const same = { 'moll/squid': r('moll/squid'), 'mind:moll': r('mind:moll') };
  assert.deepEqual(Object.keys(Zukan.parse(JSON.stringify({ v: 2, e: same })).book).sort(), ['mind:moll', 'moll/squid']);
  assert.deepEqual(Zukan.parse(JSON.stringify({ v: 2, e: { 'fish/bony': r('moll/octopus') } })).book, {});
});

test('インクリングは隠し枠で、出会うまで一覧にも総数にも出さない', () => {
  const book = {}, ids = () => Zukan.shown(book).map(s => s.id);
  assert.ok(!ids().includes('mind:ink')); assert.equal(Zukan.total(book), 91);
  Zukan.scan(book, state([species('mind:squid', 3)])); assert.ok(!ids().includes('mind:ink'));
  assert.deepEqual(Zukan.scan(book, state([species('mind:ink', 3)])), ['mind:ink']);
  assert.ok(ids().includes('mind:ink')); assert.equal(Zukan.total(book), 92); assert.equal(Zukan.nameOf('mind:ink'), 'インクリング');
  assert.ok(Zukan.parse(Zukan.stringify(book)).book['mind:ink'], '読み直しても残る');
});

test('前からある図鑑の同じ名前は、全体と星ごとの図鑑でそろえて直す', () => {
  const rec = (id, n) => ({ n, g: Zukan.sample(id), h: 6, m: 10, t: '水の星', s: 1 });
  const book = { 'rept/lizard': rec('rept/lizard', 'クシリドン'), 'rept/croc': rec('rept/croc', 'クシリドン'), 'dino/theropod': rec('dino/theropod', 'クシリドン'), 'bird/small': rec('bird/small', 'アノトプス') };
  const stars = { water: { 'rept/croc': rec('rept/croc', 'クシリドン') } };
  assert.equal(Zukan.tidy(book, stars), true);
  assert.equal(new Set(Object.values(book).map(r => r.n)).size, 4);
  assert.equal(book['dino/theropod'].n, 'クシリドン'); assert.equal(book['bird/small'].n, 'アノトプス');
  assert.ok(book['rept/croc'].n.startsWith('クシリ')); assert.equal(stars.water['rept/croc'].n, book['rept/croc'].n);
  assert.equal(book['rept/croc'].m, 10); assert.equal(Zukan.tidy(book, stars), false);
});

test('同じ語幹の同名がどれだけ多くても、すべて別の名前にできる', () => {
  const book = {}; for (const s of Zukan.SLOTS) for (const id of s.kinds) book[id] = { n: 'クシリドン', g: Zukan.sample(id), h: 6, m: 1, t: '水の星', s: 1 };
  Zukan.tidy(book, {}); const n = Object.values(book).map(r => r.n); assert.equal(new Set(n).size, n.length);
});
