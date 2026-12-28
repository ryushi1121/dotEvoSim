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
  assert.equal(Zukan.SLOTS.length, 29);
  assert.deepEqual(Zukan.SLOTS.map(s => s.id).sort(), want.sort());
});

test('個体数が 0.8 以上になってから登録する', () => {
  const book = {};
  assert.deepEqual(Zukan.scan(book, state([species('amph', .79)])), []);
  assert.deepEqual(Zukan.scan(book, state([species('amph', .8)])), ['amph']);
  assert.deepEqual({ ...book.amph, g: null }, { n: 'テスト種', g: null, h: 4, m: 1820, t: '水の星', s: 0 });
});

test('最初に出会った種を上書きしない', () => {
  const book = {};
  Zukan.scan(book, state([species('fish', 5, '最初')]));
  assert.deepEqual(Zukan.scan(book, state([species('fish', 9, '次')])), []);
  assert.equal(book.fish.n, '最初');
});

test('登録したあとに種の遺伝子が変わっても、記録は変わらない', () => {
  const book = {}, x = species('fish', 5), size = x.g.size;
  Zukan.scan(book, state([x]));
  x.g.size = .01;
  assert.equal(book.fish.g.size, size);
});

test('知性を持つ種は、ふつうの枠と特別枠の両方に登録する', () => {
  const book = {};
  assert.deepEqual(Zukan.scan(book, state([species('mind:dino', 3)])).sort(), ['dino', 'mind:dino']);
});

test('系統樹の記録から、絶滅した種も拾う', () => {
  const rec = (id, peak, n) => ({ g: { ...Zukan.sample(id) }, n, m: 900, at: 2, s: [10, .1, 20, peak, 30, 0] });
  const book = {};
  const added = Zukan.backfill(book, state([], [rec('cnid', 4, '栄えた種'), rec('worm', .5, '栄えなかった種')]));
  assert.deepEqual(added, ['cnid']);
  assert.equal(book.cnid.n, '栄えた種');
  assert.equal(book.cnid.m, 900);
  assert.equal(book.cnid.h, 2);
});

test('保存して読み直しても同じ内容になる', () => {
  const book = {};
  Zukan.scan(book, state([species('mind:moll', 3), species('fern', 2)]));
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
  Zukan.scan(book, state([species('fish', 3), species('fern', 3), species('mamm', 3), species('bird', 3), species('moss', 3)]));
  const raw = JSON.parse(Zukan.stringify(book));
  raw.e.unknown = raw.e.fish;         // 知らない枠
  raw.e.constructor = raw.e.fish;     // オブジェクトがもともと持つ名前
  raw.e['mind:mamm'] = raw.e.mamm;    // 知性の条件を満たさない
  raw.e.amph = raw.e.fish;            // 分類が違う
  delete raw.e.fern.g.size;           // 足りない遺伝子
  raw.e.bird.g.size = 1e6;            // 絵を描けない大きさ
  raw.e.moss = null;
  assert.deepEqual(Object.keys(Zukan.parse(JSON.stringify(raw)).book).sort(), ['fish', 'mamm']);
});

test('2つの図鑑を合わせると、先にある記録と見た印が残る', () => {
  const a = {}, b = {};
  Zukan.scan(a, state([species('fish', 3, '先')]));
  Zukan.scan(b, state([species('fish', 3, '後'), species('fern', 3)]));
  b.fish.s = 1;
  const m = Zukan.merge(a, b);
  assert.equal(m.fish.n, '先');
  assert.equal(m.fish.s, 1);
  assert.ok(m.fern);
  assert.equal(a.fish.s, 0, '元の図鑑は変えない');
});

test('ヒントは、元の分類に出会うまで名前を伏せる', () => {
  assert.equal(Zukan.hint({}, 'rept'), 'まだ見ぬ生き物から枝分かれする。');
  assert.equal(Zukan.hint({ amph: {} }, 'rept'), '両生類から枝分かれする。');
  for (const s of Zukan.SLOTS) assert.ok(Zukan.hint({}, s.id).length > 5, s.id);
});

test('影の見本が、その枠の姿になっている', () => {
  for (const { id, c, mind } of Zukan.SLOTS) {
    const g = Zukan.sample(id), q = Sim.CLS[c];
    assert.equal(g.c, c); assert.equal(g.kind, q.k);
    assert.equal(Sim.isMind(g), mind, id);
    assert.ok(g.hab >= q.hab[0] && g.hab <= q.hab[1], id + ' のすみか');
    if (!mind) assert.ok(g.cx >= q.cx[0] && g.cx <= q.cx[1], id + ' の複雑さ');
  }
});

test('実際に星を進めると図鑑が埋まり、保存データも正しく読める', () => {
  const s = Sim.create(), book = {};
  for (let i = 0; i < 1500; i++) { Sim.step(s); Zukan.scan(book, s); }
  for (const id of ['bact', 'cyan', 'prot']) assert.ok(book[id], id);
  assert.deepEqual(Zukan.parse(Zukan.stringify(book)).book, book);
});
