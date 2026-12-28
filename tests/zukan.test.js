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

test('集める対象は、なかま 80 と知性 9 の合計 89', () => {
  const ids = Zukan.SLOTS.flatMap(s => s.kinds);
  assert.equal(Zukan.TOTAL, 89);
  assert.equal(ids.length, 89);
  assert.equal(new Set(ids).size, 89);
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
