'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Sim = require('../src/frontend/sim.js');
const Zukan = require('../src/frontend/zukan.js');

/* sprites.js は画面用なので、塗った点だけを覚える偽の Canvas を渡して読み込む */
function canvas() {
  const c = { width: 0, height: 0, px: [] };
  const x = { fillStyle: '', fillRect: (a, b) => { c.px.push(a + ',' + b + x.fillStyle); } };
  c.getContext = () => x; return c;
}
const box = { Sim, window: {}, document: { createElement: canvas } };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../src/frontend/sprites.js'), 'utf8'), box);
const { Sprites } = box.window;
const look = (g, lv) => Sprites.render(g, lv).frames.map(f => f.width + 'x' + f.height + ':' + f.px.join(' ')).join('|');
const minds = Object.keys(Sim.MIND), LV = Sim.STAGE.map((_, i) => i);
/* 体つきで絵の描き方が変わる種族も、もれなく確かめる */
const bodies = [...minds.map(k => [k, Zukan.sample('mind:' + k)]), ['カメ型', Object.assign(Zukan.sample('mind:rept'), { armor: .6 })], ['サンショウウオ型', Object.assign(Zukan.sample('mind:amph'), { tail: .8 })], ['カエル型', Object.assign(Zukan.sample('mind:amph'), { tail: .2 })], ['歩く鳥', Object.assign(Zukan.sample('mind:bird'), { fly: 0 })], ['エビ型', Object.assign(Zukan.sample('mind:arth'), { neck: .8, hab: 1 })]];

test('知性を持つ種族は、文明の段階ごとに姿が変わる', () => {
  for (const [k, g] of bodies) {
    assert.ok(Sim.isMind(g), k);
    const n = new Set(LV.map(lv => look(g, lv))).size;
    assert.equal(n, k === 'ink' ? 3 : LV.length, k); // インクリングは都市で生まれ、それより前の段階の姿を持たない
  }
});

test('段階を渡さなければ、めばえの姿になる', () => {
  for (const [k, g] of bodies) assert.equal(look(g), look(g, 0), k);
});

test('知性を持たない生き物の姿は、段階を渡しても変わらない', () => {
  for (const id of ['dino', 'mamm', 'insc', 'moll', 'arth', 'bird', 'angi']) { const g = Zukan.sample(id); assert.equal(look(g, 5), look(g, 0), id); }
});

test('明かりを持つ手の位置が、どの段階でも絵の中にある', () => {
  for (const [k, g] of bodies) for (const lv of LV) {
    const s = Sprites.render(g, lv); assert.ok(s.hand, k + lv);
    assert.ok(s.hand[0] >= 0 && s.hand[0] < s.w && s.hand[1] >= 0 && s.hand[1] < s.h, k + lv);
  }
});

test('段階が変わると、覚えてある絵を描き直す', () => {
  const sp = { id: 1, g: Zukan.sample('mind:mamm') }, a = Sprites.get(sp, 1);
  assert.equal(Sprites.get(sp, 1), a); assert.notEqual(Sprites.get(sp, 2), a);
});
