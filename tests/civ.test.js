'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Sim = require('../src/frontend/sim.js');
const Zukan = require('../src/frontend/zukan.js');

/* 知性を持つ種を、個体数 N で1つ置く。進化の乱数に左右されないよう、文明の処理だけを動かして確かめる */
function settle(s, c, N, h) {
  const g = Zukan.sample('mind:' + c), pop = new Array(Sim.NH).fill(0);
  if (h === undefined) h = g.hab > 2.65 ? 6 : 1;
  pop[h] = N;
  const x = { id: s.nextId++, g, pop, N, peak: N, born: s.step, bornMyr: s.myr, parent: 0, root: 'テスト', name: 'テスト' + s.nextId, shown: true };
  s.species.push(x); if (!s.cls[g.c]) s.cls[g.c] = { b: s.step, p: '', s: [] };
  return x;
}
function go(s, n) { for (let i = 0; i < n; i++) { s.step++; Sim.civilize(s); } }
function until(s, ok, max = 5000) { let n = 0; while (!ok() && n < max) { go(s, 1); n++; } assert.ok(ok(), max + 'ステップ以内に条件を満たす'); return n; }
const set = (x, N) => { const h = Sim.mainHab(x); x.pop[h] = N; x.N = N; };
const titles = s => s.chron.map(e => e.title);

test('知性を持つ種がいなければ、文明は生まれない', () => {
  const s = Sim.create(); go(s, 50);
  assert.equal(s.civ, null);
});

test('知性を持つ種がいれば、めばえから1段階ずつ進む', () => {
  const s = Sim.create(); settle(s, 'dino', 60); go(s, 1);
  assert.equal(s.civ.c, 'dino'); assert.equal(s.civ.lv, 0); assert.equal(s.civ.sea, false);
  let last = 0;
  until(s, () => { const lv = s.civ ? s.civ.lv : last; assert.ok(lv === last || lv === last + 1); last = lv; return !s.civ; });
  assert.equal(last, Sim.STAGE.length - 1);
});

test('個体数が多いほど早く進み、増えすぎても速さには上限がある', () => {
  const time = N => { const s = Sim.create(); settle(s, 'dino', N); go(s, 1); return until(s, () => s.civ.lv === 1); };
  const few = time(30), mid = time(60), many = time(90), huge = time(900);
  assert.ok(few > mid && mid > many); assert.equal(many, huge);
});

test('災害の影響が続いている間は、発展が遅くなる', () => {
  const gain = shock => { const s = Sim.create(); settle(s, 'dino', 60); go(s, 1); if (shock) s.shocks.push({ type: 'ice', at: s.step, dur: 520 }); const p = s.civ.pt; go(s, 10); return s.civ.pt - p; };
  assert.ok(gain(true) < gain(false) * .5); assert.ok(gain(true) > 0);
});

test('急に数が減ると1段階だけ戻り、200ステップは続けて戻らない', () => {
  const s = Sim.create(), x = settle(s, 'dino', 60); until(s, () => s.civ && s.civ.lv === 3); go(s, 100);
  set(x, 5); go(s, 1); assert.equal(s.civ.lv, 2);
  set(x, 1); go(s, 199); assert.equal(s.civ.lv, 2);
  assert.ok(titles(s).some(t => t.includes('衰退')));
});

test('60ステップいなくなると滅び、建物は遺跡になる', () => {
  const s = Sim.create(), x = settle(s, 'dino', 60); until(s, () => s.civ && s.civ.lv === 2); const n = s.civ.sites.length; assert.ok(n > 0);
  set(x, 0); go(s, 59); assert.ok(s.civ, '59ステップではまだ続く');
  set(x, 30); go(s, 1); assert.equal(s.civ.gone, 0); 
  set(x, 0); go(s, 60); assert.equal(s.civ, null); assert.equal(s.ruins.length, n);
  assert.ok(s.ruins.every(r => r[2] <= 2)); assert.ok(titles(s).some(t => t.includes('滅び')));
  assert.equal(s.left.length, 0);
});

test('めばえのうちに消えたときは、遺跡もお知らせも残さない', () => {
  const s = Sim.create(), x = settle(s, 'dino', 1), n = s.chron.length; go(s, 5); set(x, 0); go(s, 60);
  assert.equal(s.civ, null); assert.equal(s.ruins.length, 0); assert.equal(s.chron.length, n);
});

test('種が入れ替わっても、同じ分類なら文明が続く', () => {
  const s = Sim.create(), x = settle(s, 'dino', 60); until(s, () => s.civ && s.civ.lv === 2);
  settle(s, 'dino', 40); s.species.splice(s.species.indexOf(x), 1); go(s, 100);
  assert.equal(s.civ.c, 'dino'); assert.ok(s.civ.lv >= 2);
});

test('別の分類が知性を持っても、文明は同時に1つだけ', () => {
  const s = Sim.create(); settle(s, 'dino', 20); go(s, 1); settle(s, 'mamm', 90); go(s, 100);
  assert.equal(s.civ.c, 'dino');
});

test('旅立つと、文明の種だけが星を去り、絶滅の記録は出ず、星は続く', () => {
  const s = Sim.create(), x = settle(s, 'dino', 90), y = settle(s, 'mamm', 5); s.lord = ['', 'dino']; s.ext.dino = .97; go(s, 1);
  until(s, () => !s.civ);
  assert.equal(x.N, 0); assert.equal(y.N, 5); assert.deepEqual(s.left, ['dino']);
  assert.equal(s.lord[1], ''); assert.ok(!s.ext.dino); assert.ok(s.ruins.length > 0);
  assert.ok(titles(s).some(t => t.includes('旅立')));
  for (let i = 0; i < 5; i++) Sim.step(s);
  assert.ok(!s.species.includes(x));
  assert.ok(![...s.log, ...s.chron].some(e => e.title === x.name + 'が絶滅'));
  assert.ok(!titles(s).includes('陸の主役が倒れた'));
});

test('文明が終わってから300ステップは、次の文明が生まれない', () => {
  const s = Sim.create(); settle(s, 'dino', 90); until(s, () => s.civ); until(s, () => !s.civ); settle(s, 'mamm', 50);
  go(s, 299); assert.equal(s.civ, null); go(s, 1); assert.equal(s.civ.c, 'mamm');
  assert.ok(titles(s).some(t => t.includes('ふたたび')));
});

test('工業の間だけ気温が上がり、8℃を超えず、終わると0に戻る', () => {
  const s = Sim.create(), x = settle(s, 'dino', 60); let top = 0; s.drift = false;
  until(s, () => s.civ && s.civ.lv === 4); assert.equal(s.civ.heat, 0);
  until(s, () => { top = Math.max(top, s.civ.heat); return s.civ.lv === 5; }); assert.ok(top > 5 && top <= 8);
  const hot = Sim.computeEnv(s).temp; assert.ok(hot > s.env.temp + 2);
  set(x, 0); go(s, 60); assert.equal(s.civ, null); assert.ok(s.heat > 0);
  go(s, 500); assert.equal(s.heat, 0); assert.equal(Sim.computeEnv(s).temp, s.env.temp);
});

test('建物は12か所まで。湖を避け、陸の文明は陸に、海の文明は海に建つ', () => {
  for (const c of ['dino', 'moll', 'arth', 'bird']) {
    const s = Sim.create(); const x = settle(s, c, 60); if (c === 'moll' || c === 'arth') { x.g = { ...x.g, hab: 1.4 }; x.pop.fill(0); x.pop[1] = 60; }
    if (!Sim.isMind(x.g)) continue;
    until(s, () => s.civ && s.civ.lv === 5);
    const { sites, sea } = s.civ; assert.ok(sites.length > 2 && sites.length <= 12, c);
    assert.equal(sea, x.g.hab < 2.65);
    for (const [p, h] of sites) { assert.ok(sea ? h < 3 : h >= 3, c); assert.ok(!Sim.LAKES.some(l => p >= l[0] && p <= l[1])); }
    assert.equal(new Set(sites.map(q => q[0])).size, sites.length, '同じ場所に重ねない');
  }
});

test('遺跡は、文明をくり返しても12か所を超えない', () => {
  const s = Sim.create();
  for (const c of ['dino', 'mamm', 'rept']) { settle(s, c, 90); until(s, () => s.civ); until(s, () => !s.civ); }
  assert.ok(s.ruins.length <= 12); assert.deepEqual(s.left, ['dino', 'mamm', 'rept']);
});

test('文明を持つ種は、適応で知性の条件を外れない', () => {
  const s = Sim.create(); for (let i = 0; i < 20; i++) Sim.step(s);
  s.o2 = 25; s.iron = 0; const x = settle(s, 'dino', 60); x.g = { ...x.g, sense: .73, topt: s.eff.lt[6], dry: s.eff.dry[6] }; s.ext.dino = .97; s.env.ray = 3;
  for (let i = 0; i < 400 && s.species.includes(x); i++) { const had = s.civ; Sim.step(s); if (had) assert.ok(Sim.isMind(x.g)); }
});

test('文明の項目がない前の保存データでも動く', () => {
  const s = Sim.create(); for (const k of ['civ', 'ruins', 'heat', 'civEnd', 'left']) delete s[k];
  for (let i = 0; i < 10; i++) Sim.step(s);
  settle(s, 'dino', 90); until(s, () => s.civ); until(s, () => !s.civ);
  assert.deepEqual(s.left, ['dino']); assert.ok(Number.isFinite(Sim.computeEnv(s).temp));
});

test('保存して読み直しても、続きから同じように進む', () => {
  const s = Sim.create(); settle(s, 'dino', 60); go(s, 700); const t = JSON.parse(JSON.stringify(s)); go(s, 900); go(t, 900);
  assert.deepEqual(t.civ, s.civ); assert.deepEqual(t.ruins, s.ruins);
});

test('旅立ちの合図に、街の場所と分類が入る。滅びたときは合図を出さない', () => {
  const s = Sim.create(); settle(s, 'dino', 90); until(s, () => s.civ && s.civ.lv === 5);
  const sites = s.civ.sites.map(q => q.slice()); until(s, () => !s.civ);
  const f = s.fx.filter(e => e.t === 'leave'); assert.equal(f.length, 1);
  assert.equal(f[0].town.c, 'dino'); assert.equal(f[0].town.sea, false); assert.deepEqual(f[0].town.sites, sites);
  const t = Sim.create(), y = settle(t, 'dino', 60); until(t, () => t.civ && t.civ.lv === 5); set(y, 0); go(t, 60);
  assert.equal(t.civ, null); assert.ok(!t.fx.some(e => e.t === 'leave'));
});

test('イカの文明は都市まで進むとインクリングの文明になり、タコの文明とは別に数える', () => {
  const s = Sim.create(), x = settle(s, 'squid', 60), y = settle(s, 'moll', 5); go(s, 1);
  assert.equal(s.civ.k, 'squid'); assert.equal(s.civ.c, 'moll');
  until(s, () => { if (s.civ.lv < 3) { assert.equal(Sim.sub(x.g), '知恵を持つイカ'); assert.equal(Sim.civInfo(s).name, 'イカの文明'); assert.equal(Sim.era(s), 'イカの文明'); } return s.civ.lv === 3; });
  assert.equal(Sim.sub(x.g), 'インクリング'); assert.equal(Sim.civInfo(s).name, 'インクリングの文明'); assert.equal(Sim.era(s), 'インクリングの文明');
  assert.equal(titles(s).filter(t => t === 'インクリングの誕生').length, 1); assert.equal(Sim.sub(y.g), '知恵を持つタコ');
  until(s, () => !s.civ); assert.deepEqual(s.left, ['ink']); assert.equal(Sim.MIND.ink, 'インクリング');
  assert.equal(x.N, 0); assert.equal(y.N, 5, 'タコは残る');
  const t = Sim.create(); settle(t, 'moll', 60); go(t, 1); assert.equal(Sim.civInfo(t).name, 'タコの文明');
});

test('イカとタコを分ける前の文明も、そのまま続く', () => {
  for (const c of ['squid', 'moll', 'dino']) {
    const s = Sim.create(); settle(s, c, 60); until(s, () => s.civ && s.civ.lv === 2); delete s.civ.k;
    assert.ok(Sim.era(s)); assert.ok(Sim.civInfo(s).name); go(s, 100);
    assert.ok(s.civ && s.civ.lv >= 2, c); assert.equal(s.civ.k, c);
  }
});

test('知性を持つイカの子孫は、イカのまま', () => {
  const x = Zukan.sample('mind:squid'), y = Zukan.sample('mind:moll');
  for (let i = 0; i < 200; i++) { const g = { ...x, tail: Math.random() }, h = { ...y, tail: Math.random() }; Sim.keepArms(g, x); Sim.keepArms(h, y); assert.ok(Sim.isSquid(g)); assert.ok(!Sim.isSquid(h)); }
});

test('インクリングになったあとは、衰退しても、読み直しても、あとから加わった種もインクリングのまま', () => {
  let s = Sim.create(); settle(s, 'squid', 60); until(s, () => s.civ && s.civ.lv === 3);
  s = JSON.parse(JSON.stringify(s)); s.fx = []; go(s, 250); set(s.species.at(-1), 10); go(s, 1);
  assert.equal(s.civ.lv, 2); assert.equal(Sim.civInfo(s).name, 'インクリングの文明');
  const kid = settle(s, 'squid', 5); go(s, 1); assert.equal(Sim.sub(kid.g), 'インクリング');
  assert.equal(titles(s).filter(t => t === 'インクリングの誕生').length, 1);
});

test('イカ以外の文明は、都市まで進んでもインクリングにならない', () => {
  for (const c of ['moll', 'dino']) { const s = Sim.create(), x = settle(s, c, 60); until(s, () => s.civ && s.civ.lv === 3); go(s, 5); assert.equal(Sim.sub(x.g), Sim.MIND[c]); assert.ok(!x.g.ink); }
});

test('衰退すると人の住む建物は段階に見合う数に減り、再び進むと、増やさずに建て直す', () => {
  const s = Sim.create(), x = settle(s, 'dino', 90); let most = 0;
  for (let i = 0; i < 6; i++) {
    until(s, () => s.civ && s.civ.lv === 1); go(s, 100);
    const at = s.civ.sites.map(q => q.slice()); assert.equal(at.length, 3); assert.equal(Sim.homes(s.civ), 3); most = Math.max(most, at.length);
    set(x, 5); until(s, () => s.civ.lv === 0, 300); assert.equal(Sim.homes(s.civ), 0, 'めばえに戻ったら、だれも住んでいない'); assert.deepEqual(s.civ.sites, at, '跡は残る');
    set(x, 90); until(s, () => s.civ.lv === 1); assert.deepEqual(s.civ.sites, at, '同じ場所に建て直す');
  }
  until(s, () => s.civ.lv === 2); assert.equal(s.civ.sites.length, 6, '跡がなくなってから、新しい場所に建てる');
});

test('衰退してめばえに戻った文明が滅んでも、建物の跡は遺跡として残る', () => {
  const s = Sim.create(), x = settle(s, 'dino', 90); until(s, () => s.civ && s.civ.lv === 1); go(s, 100);
  set(x, 5); until(s, () => s.civ.lv === 0, 300); const at = s.civ.sites.map(q => q[0]);
  set(x, 0); go(s, 60); assert.equal(s.civ, null); assert.deepEqual(s.ruins.map(r => r[0]), at);
});

test('前の版で建てすぎた家も、段階に見合う数だけに人が住む', () => {
  const v = { lv: 1, sites: Array.from({ length: 12 }, (_, i) => [1500 + i * 40, 5]) };
  assert.equal(Sim.homes(v), 3); assert.equal(Sim.homes(Object.assign({}, v, { lv: 5 })), 12);
});

test('文明の段階は、その文明を持つ種だけに付く', () => {
  const s = Sim.create(), me = settle(s, 'moll', 60);
  assert.equal(Sim.civLv(s, me.g), 0);
  go(s, 1); s.civ.lv = 3;
  assert.equal(Sim.civLv(s, me.g), 3);
  assert.equal(Sim.civLv(s, Zukan.sample('mind:squid')), 0); // 同じ軟体動物でも、イカとタコの文明は別
  assert.equal(Sim.civLv(s, Zukan.sample('moll')), 0);
  s.civ = null; assert.equal(Sim.civLv(s, me.g), 0);
});
