'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Sim = require('../src/frontend/sim.js');
const Zukan = require('../src/frontend/zukan.js');
const Sound = require('../src/frontend/sound.js');

const ids = r => r.play.map(p => p.id);
/* 0.1秒きざみで sec 秒まで進め、鳴った音を [時刻, 音] で返す */
function listen(m, from, sec, speed, feed = () => []) {
  const out = [];
  for (let i = 0; i <= sec * 10; i++) { const t = from + i / 10; for (const c of feed(i / 10)) m.push(c); for (const id of ids(m.tick(t, speed))) out.push([t, id]); }
  return out;
}

test('sim.js が出す合図には、すべて音が決めてある', () => {
  const seen = new Set(), check = s => { for (const f of s.fx) { const id = Sound.cueOf(f); assert.notEqual(id, undefined, JSON.stringify(f)); if (id) { assert.ok(Sound.LIST[id], id); seen.add(id); } } s.fx.length = 0; };
  for (let k = 0; k < 3; k++) { const s = Sim.create(); for (let i = 0; i < 2500; i++) { Sim.step(s); check(s); } for (const d of ['meteor', 'erupt', 'ice', 'flare', 'plague']) { Sim.disaster(s, d); check(s); } }
  for (const id of ['bell', 'rise', 'pop', 'meteor', 'erupt', 'ice', 'flare', 'plague']) assert.ok(seen.has(id), id);
});

test('文明の合図にも音があり、インクリングには専用の音が鳴る', () => {
  const s = Sim.create(); s.fx.length = 0; const g = Zukan.sample('mind:squid'), pop = new Array(Sim.NH).fill(0); pop[g.hab > 2.65 ? 6 : 1] = 80;
  s.species.push({ id: s.nextId++, g, pop, N: 80, peak: 80, born: 0, bornMyr: 0, parent: 0, root: 'テ', name: 'テスト', shown: true }); s.cls.moll = { b: 0, p: '', s: [] };
  const got = []; for (let i = 0; i < 4000 && !(s.left || []).length; i++) { s.step++; Sim.civilize(s); for (const f of s.fx) { const id = Sound.cueOf(f); assert.notEqual(id, undefined, JSON.stringify(f)); if (id) got.push(id); } s.fx.length = 0; }
  assert.equal(got.filter(i => i === 'ink').length, 1); assert.ok(got.filter(i => i === 'civ').length >= 5);
});

test('合図の印は、保存データに入らない', () => {
  const s = Sim.create(); for (let i = 0; i < 1500; i++) Sim.step(s);
  for (const e of [...s.chron, ...s.log]) assert.ok(!('k' in e));
});

test('年表の音は1.5秒に1回までで、重なったらいちばん大事な音だけを残す', () => {
  const m = Sound.mixer();
  m.push('bell'); m.push('rise'); assert.deepEqual(ids(m.tick(0, 1)), ['rise']);
  m.push('bell'); m.push('ink'); m.push('rise');
  assert.deepEqual(listen(m, .1, 3, 1).map(p => p[1]), ['ink'], '待っていた中でいちばん大事な1つ');
  const all = listen(Sound.mixer(), 0, 20, 1, () => ['bell']).map(p => p[0]);
  for (let i = 1; i < all.length; i++) assert.ok(all[i] - all[i - 1] >= 1.5 - 1e-9);
});

test('誕生の音は3秒に1回までで、1倍より速いと鳴らない', () => {
  const at = speed => listen(Sound.mixer(), 0, 12, speed, () => ['pop']).map(p => p[0]);
  for (const v of [.2, .5, 1]) { const a = at(v); assert.ok(a.length >= 4); for (let i = 1; i < a.length; i++) assert.ok(a[i] - a[i - 1] >= 3 - 1e-9); }
  for (const v of [3, 10]) assert.equal(at(v).length, 0);
});

test('同時に鳴るのは6音までで、あふれたら大事でない音を止める', () => {
  const m = Sound.mixer(); let on = new Map();
  const step = t => { const r = m.tick(t, 1); for (const k of r.stop) assert.ok(on.delete(k)); for (const p of r.play) on.set(p.key, p.id); assert.ok(on.size <= Sound.MAX, String(on.size)); };
  for (const id of ['pop', 'pico', 'bell', 'ice', 'flare', 'erupt']) m.push(id); step(0); assert.equal(on.size, 6);
  m.push('meteor'); step(.05); assert.ok([...on.values()].includes('meteor')); assert.ok(![...on.values()].includes('pop'), 'いちばん大事でない音が止まる');
});

test('鳴り終わった音は数に入らず、clear でたまった合図が消える', () => {
  const m = Sound.mixer(); for (const id of ['ice', 'flare', 'erupt', 'meteor', 'plague', 'lift']) m.push(id);
  assert.equal(m.tick(0, 1).play.length, 6); m.push('pico'); assert.deepEqual(ids(m.tick(60, 1)), ['pico']);
  m.push('bell'); m.clear(); assert.deepEqual(ids(m.tick(70, 1)), []);
});

test('音の大きさは切・小・大の順に変わり、変な値は切として読む', () => {
  assert.equal(Sound.next('off'), 'low'); assert.equal(Sound.next('low'), 'high'); assert.equal(Sound.next('high'), 'off');
  for (const v of [null, '', 'x', '{}', 'constructor']) assert.equal(Sound.level(v), 'off');
  assert.equal(Sound.level('low'), 'low'); assert.equal(Sound.VOLUME.off, 0);
});
