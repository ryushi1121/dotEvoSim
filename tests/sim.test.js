'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Sim = require('../src/frontend/sim.js');
const Zukan = require('../src/frontend/zukan.js');

function run(steps) {
  const s = Sim.create();
  for (let i = 0; i < steps; i++) Sim.step(s);
  return s;
}

// 進化は乱数で変わるため、結果そのものではなく常に成り立つ条件を確かめる
function assertHealthy(s) {
  assert.ok(s.species.length > 0, '種が 1 つ以上いる');
  for (const sp of s.species) {
    assert.equal(sp.pop.length, Sim.NH);
    for (const n of sp.pop) assert.ok(Number.isFinite(n) && n >= 0, `個体数が不正: ${n}`);
  }
  assert.ok(Number.isFinite(s.o2) && s.o2 >= 0, `酸素が不正: ${s.o2}`);
}

test('新しい星に最初の生命がいる', () => assertHealthy(Sim.create()));

test('長く進めても状態が壊れない', () => assertHealthy(run(3000)));

test('保存データを JSON から復元して続きを進められる', () => {
  const s = JSON.parse(JSON.stringify(run(500)));
  s.fx = [];
  Sim.computeEnv(s);
  for (let i = 0; i < 100; i++) Sim.step(s);
  assertHealthy(s);
});

for (const type of ['meteor', 'erupt', 'ice', 'flare', 'plague']) {
  test(`天変地異のあとも進行できる: ${type}`, () => {
    const s = run(1000);
    Sim.disaster(s, type);
    for (let i = 0; i < 200; i++) Sim.step(s);
    assertHealthy(s);
  });
}

const beast = (c, more) => ({ c, kind: Sim.HETERO, cx: .7, size: .5, hab: 4.1, dry: .3, topt: 18, diet: .2, loco: .4, armor: 0, sense: .4, fly: .2, warm: 0, neck: .4, tail: .5, bulk: .5, crest: .3, pat: .2, legs: .6, ...more });
const winged = (g, flying, r) => { Sim.takeOff(g, flying, r); return g.fly > .4; };

test('爬虫類と哺乳類は、まれに枝分かれで翼を持ち、小さな体になる', () => {
  for (const [c, name] of [['rept', '翼竜のなかま'], ['mamm', 'コウモリのなかま']]) {
    const g = beast(c);
    assert.ok(winged(g, 0, 0), c);
    assert.ok(g.size <= .3);
    assert.equal(Sim.sub(g), name);
  }
});

test('翼を持たない枝は、半端な翼を残さない', () => {
  const g = beast('rept');
  Sim.takeOff(g, 0, .999);
  assert.equal(g.fly, 0);
  assert.equal(g.size, .5);
});

test('空を飛ぶなかまがすでにいる・水中・知性を持つ種では、翼は生まれない', () => {
  assert.equal(winged(beast('mamm'), 1, 0), false);
  assert.equal(winged(beast('mamm', { hab: 1 }), 0, 0), false);
  assert.equal(winged(beast('mamm', { cx: .95, sense: .9, fly: 0 }), 0, 0), false);
});

test('大きなできごとは年表に、誕生と絶滅は別の記録に残る', () => {
  const s = run(3000);
  assert.ok(s.chron.length > 5);
  assert.ok(s.chron.every(e => e.big));
  assert.ok(s.log.length > 5);
  assert.ok(s.log.every(e => !e.big));
  assert.ok(s.chron.some(e => e.title === '生命の誕生'), '最初のできごとが押し流されない');
});

test('年表は、天変地異を何度起こしても際限なく増えない', () => {
  const s = Sim.create();
  for (let i = 0; i < 1000; i++) Sim.disaster(s, 'ice');
  assert.equal(s.chron.length, 400);
});

test('年表がない前の保存データは、残っている記録から年表を作る', () => {
  const s = Sim.create(), big = { title: '大', big: true }, small = { title: '小', big: false };
  delete s.chron; s.log = [big, small, big];
  Sim.splitLog(s);
  assert.deepEqual(s.chron, [big, big]);
  assert.deepEqual(s.log, [small]);
  Sim.splitLog(s);
  assert.deepEqual(s.chron, [big, big], '2回目は何も変えない');
});

test('複雑さが育ちやすくなるのは、主役でいる間の軟体動物だけ', () => {
  const s = Sim.create(), land = { c: 'moll', hab: 3.5 }, sea = { c: 'moll', hab: 1 };
  assert.equal(Sim.wit(land, s), 0); assert.equal(Sim.wit(sea, s), 0);
  s.lord = ['', 'moll']; assert.ok(Sim.wit(land, s) > 0); assert.equal(Sim.wit(sea, s), 0, '主役の座は陸と海で別');
  s.lord = ['moll', 'dino']; assert.ok(Sim.wit(sea, s) > 0); assert.equal(Sim.wit(land, s), 0);
  assert.equal(Sim.wit({ c: 'dino', hab: 3.5 }, s), 0);
});

test('左右どちらの端も、広い画面で海底が映るだけの沖がある', () => {
  // カメラは画面の真ん中の地面で高さを決めるので、端から画面の半分までが深い海でないと、空ばかりが映る
  for (let i = 0; i < 440; i++) for (const x of [i, Sim.W - 1 - i]) assert.ok(Sim.terrain[x] >= 258, x + ':' + Sim.terrain[x]);
});

test('右に足した沖は、いつも深海で、すめる広さには数えない', () => {
  for (let sea = -1.2; sea <= 1.2; sea += .1) { const m = Sim.zoneMap(sea); for (let x = Sim.CORE; x < Sim.W; x++) assert.equal(m[x], 0); }
  const s = Sim.create(); Sim.computeEnv(s); const m = Sim.zoneMap(s.eff.sea); let deep = 0; for (let x = 0; x < Sim.CORE; x++) deep += m[x] === 0;
  for (const h of [0, 1]) assert.equal(s.eff.area[h], deep / Sim.SX / 120);
});

test('星の種類を選ぶと、その種類の環境で始まる', () => {
  for (const [name, , env] of Sim.TYPES) {
    const s = Sim.create(name); assert.equal(s.type, name);
    for (const k in env) if (k !== 'temp') assert.equal(s.env[k], env[k], name + ' ' + k); else assert.ok(Math.abs(s.env.temp - env.temp) <= 2, name);
    for (let i = 0; i < 30; i++) Sim.step(s);
    assert.ok(s.species.length > 0, name);
  }
});

test('種類を選ばないか、知らない名前なら、おまかせで決まる', () => {
  const names = Sim.TYPES.map(t => t[0]), seen = new Set();
  for (let i = 0; i < 300; i++) seen.add(Sim.create().type);
  assert.deepEqual([...seen].sort(), [...names].sort());
  assert.ok(names.includes(Sim.create('ない星').type));
});

test('なかまが変わった種は、新しい名前になる。元のなかまに戻れば、元の名前に戻る', () => {
  const s = Sim.create(), x = s.species[0], lizard = Zukan.sample('rept/lizard'), croc = Zukan.sample('rept/croc');
  x.g = { ...lizard }; const a = x.name; x.shown = true;
  Sim.evolve(s, x, { ...lizard, hue: 5 }); assert.equal(x.name, a);
  Sim.evolve(s, x, { ...croc }); const b = x.name;
  assert.notEqual(b, a); assert.equal(s.tree.find(t => t.id === x.id).n, b);
  assert.ok(s.log.some(e => e.title === a + 'が' + b + 'に変化' && e.text.includes('ワニのなかま')));
  Sim.evolve(s, x, { ...lizard }); assert.equal(x.name, a);
  Sim.evolve(s, x, { ...croc }); assert.equal(x.name, b);
});

test('名前の語尾は、分類ごとに分かれている', () => {
  const all = Object.values(Sim.ENDS).flat();
  assert.deepEqual(Object.keys(Sim.ENDS).sort(), Object.keys(Sim.CLS).sort()); assert.equal(new Set(all).size, all.length);
});

test('進化が進んでも、1つの星で別のなかまが同じ名前で図鑑に載らない', () => {
  for (let k = 0; k < 3; k++) {
    const s = Sim.create(), book = {}; for (let i = 0; i < 1500; i++) { Sim.step(s); Zukan.scan(book, s); }
    const n = Object.values(book).map(r => r.n); assert.equal(new Set(n).size, n.length, n.join());
  }
});

test('ゆらぎを切ると、自然の災害は終わり、自分で起こした災害は残る', () => {
  const s = Sim.create();
  Sim.disaster(s, 'erupt', true); Sim.disaster(s, 'ice');
  Sim.setDrift(s, false);
  assert.deepEqual(s.shocks.map(k => k.type), ['ice']);
  assert.deepEqual(Sim.causes(s), ['氷期']);
});

test('ゆらぎを切って災害も文明もなければ、環境はつまみの値から動かない', () => {
  const s = Sim.create(); Sim.setDrift(s, false);
  for (let i = 0; i < 1500; i++) {
    Sim.step(s);
    for (const k of ['temp', 'light', 'sea', 'rain', 'volc', 'ray']) assert.equal(s.eff[k], s.env[k]);
  }
  assert.deepEqual(Sim.causes(s), []);
});

test('隕石の冬は、主役を決める長い目の気候に数えない', () => {
  const s = Sim.create(); Sim.setDrift(s, false); s.env.temp = 23; Sim.computeEnv(s); s.clim.temp = 23;
  Sim.disaster(s, 'meteor');
  for (let i = 0; i < 200; i++) Sim.step(s);
  assert.ok(s.eff.temp < 20, '気温は下がっている');
  assert.ok(Math.abs(s.clim.temp - 23) < .01, `長い目の気候: ${s.clim.temp}`);
});

test('ひんやりした長雨では、哺乳類より軟体動物が向く', () => {
  const A = Sim.affinity({ temp: 12, rain: 1.8, sea: 0, volc: .5, o2: 21 }, {}).land;
  assert.ok(A.moll > A.mamm * 1.5);
});
