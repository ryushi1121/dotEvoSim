/* 生き物図鑑の中身。出会いの判定・読み書き・ヒント(描画には依存しない。Node でも動く) */
(function (root) {
  'use strict';
  const Sim = root.Sim || require('./sim.js');
  const { CLS, MIND, BRANCH } = Sim;
  const MET = .8; // できごと欄の「○○の登場」と同じ基準にして、お知らせと図鑑の食い違いを防ぐ

  const ANIMAL = ['mamm', 'bird', 'dino', 'rept', 'amph', 'fish', 'insc', 'arac', 'arth', 'moll', 'worm', 'cnid'];
  const OTHER = ['angi', 'gymn', 'fern', 'moss', 'alga', 'cyan', 'prot', 'bact'];
  const slot = (group, mind) => c => ({ id: mind ? 'mind:' + c : c, c, mind, group });
  const SLOTS = [
    ...ANIMAL.map(slot('動物', false)),
    ...OTHER.map(slot('植物・微生物', false)),
    ...ANIMAL.filter(c => MIND[c]).map(slot('知性を持つもの', true))
  ];
  const byId = new Map(SLOTS.map(s => [s.id, s]));
  const nameOf = id => { const s = byId.get(id); return s.mind ? MIND[s.c] : CLS[s.c].n; };

  /* ---------- 影の見本 ----------
   * 出会う前は遺伝子がないので、その分類らしい形を決めておく */
  const PLAIN = { cx: .5, size: .4, hab: 4.1, dry: .3, topt: 18, diet: .2, loco: .4, armor: 0, sense: .3, fly: 0, warm: 0, hue: 120, hue2: 200, neck: .4, tail: .5, bulk: .5, crest: .3, pat: .2, legs: .6, seed: 7 };
  const LOOK = {
    bact: { cx: .05, size: .1, hab: 0 }, cyan: { cx: .08, size: .1, hab: 1 }, alga: { cx: .3, hab: 1.5 }, moss: { cx: .3, size: .2, hab: 3.5 }, fern: { cx: .45, size: .5 }, gymn: { cx: .6, size: .9 }, angi: { cx: .75, size: .8, crest: .8 },
    prot: { cx: .15, size: .15, hab: 1 }, cnid: { cx: .3, size: .5, hab: 1 }, worm: { cx: .3, size: .25, hab: 2 }, moll: { cx: .35, size: .5, hab: 1.5, neck: .7 }, arth: { cx: .45, hab: 2 }, arac: { cx: .45, size: .27, tail: .2 },
    insc: { size: .27, fly: .6 }, fish: { size: .5, hab: 1, loco: .6 }, amph: { hab: 3.5, tail: .2 }, rept: { cx: .65, size: .5 }, dino: { cx: .75, size: .9, diet: .8 }, bird: { cx: .85, size: .35, fly: .7, warm: .8 }, mamm: { cx: .8, size: .5, warm: .8 }
  };
  const WISE = { cx: .95, sense: .9, size: .5, fly: 0, armor: .1, diet: .5 };
  function sample(id) {
    const { c, mind } = byId.get(id), g = Object.assign({}, PLAIN, LOOK[c], { c, kind: CLS[c].k });
    if (mind) Object.assign(g, WISE, c === 'moll' ? { hab: 3.5 } : c === 'arth' ? { hab: 3.1 } : c === 'bird' ? { fly: .6 } : {});
    return g;
  }

  /* ---------- 出会いの判定 ---------- */
  function add(book, g, name, home, myr, type) {
    const got = [];
    for (const id of Sim.isMind(g) ? [g.c, 'mind:' + g.c] : [g.c]) {
      if (book[id] || !byId.has(id)) continue;
      book[id] = { n: name, g: Object.assign({}, g), h: home, m: myr, t: type || '名もない星', s: 0 }; got.push(id);
    }
    return got;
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

  /* ---------- 読み書き ---------- */
  const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const RATIO = ['cx', 'size', 'dry', 'diet', 'loco', 'armor', 'sense', 'fly', 'warm', 'neck', 'tail', 'bulk', 'crest', 'pat', 'legs'], FREE = ['topt', 'hue', 'hue2', 'seed'];
  /* 範囲の外の値は、絵を描くときに画面が固まるおそれがあるので受けつけない */
  function valid(id, r) {
    const q = byId.get(id); if (!q || !isObj(r) || !isObj(r.g)) return false; const g = r.g;
    return g.c === q.c && g.kind === CLS[q.c].k && RATIO.every(k => g[k] >= 0 && g[k] <= 1 && typeof g[k] === 'number') && FREE.every(k => Number.isFinite(g[k])) && Number.isFinite(g.hab) && g.hab >= 0 && g.hab <= 5
      && (!q.mind || Sim.isMind(g)) && typeof r.n === 'string' && typeof r.t === 'string' && Number.isFinite(r.m) && Number.isInteger(r.h) && r.h >= 0 && r.h < Sim.NH;
  }
  function parse(text) {
    if (text === null) return { book: {}, broken: false };
    let d; try { d = JSON.parse(text); } catch (e) { return { book: {}, broken: true }; }
    if (!isObj(d) || !isObj(d.e)) return { book: {}, broken: true };
    const book = {}; for (const id of Object.keys(d.e)) if (valid(id, d.e[id])) { const { n, g, h, m, t, s } = d.e[id]; book[id] = { n, g, h, m, t, s: s ? 1 : 0 }; }
    return { book, broken: false };
  }
  const stringify = book => JSON.stringify({ v: 1, e: book });
  /* 別のタブの記録と合わせる。a にある記録を優先する */
  function merge(a, b) {
    const o = {}; for (const { id } of SLOTS) { const x = a[id] || b[id]; if (x) o[id] = Object.assign({}, x, { s: (a[id] && a[id].s) || (b[id] && b[id].s) ? 1 : 0 }); }
    return o;
  }

  /* ---------- ヒント ---------- */
  const EARLY = { bact: '星に最初に生まれる命。', cyan: '太陽の光を食べはじめた、小さな命。', prot: '酸素がたまりはじめると現れる、小さな命。' };
  function hint(book, id) {
    const { c, mind } = byId.get(id);
    if (mind) return '主役の座を長く守った系統に、知性がめばえることがある。';
    if (EARLY[c]) return EARLY[c];
    const from = BRANCH.find(b => b[1] === c)[0];
    return (book[from] ? CLS[from].n : 'まだ見ぬ生き物') + 'から枝分かれする。';
  }

  const Zukan = { SLOTS, nameOf, sample, scan, backfill, parse, stringify, merge, hint };
  root.Zukan = Zukan;
  if (typeof module !== 'undefined') module.exports = Zukan;
})(typeof window !== 'undefined' ? window : globalThis);
