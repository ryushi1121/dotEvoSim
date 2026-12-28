'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Sim = require('../src/frontend/sim.js');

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
