/* 世界の描画。世界と同じ大きさ（と、その上の空）の小さな画面に描いてから、拡大して表示する */
(function () {
  'use strict';
  const { W, H, PHOTO, CHEMO, HETERO, terrain, clamp, smooth } = Sim;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  /* 世界の上に足す空の高さ。陸を見るとき、生き物のいない地中の代わりに空を見せるため。シミュレーションの座標は変えず、y が負の場所として描く */
  const SKY = 96;
  /* 世界全体を毎回写すと重いので、buf には見えている幅だけを描く。[seen0, seen1] は、いま buf に描いてある範囲 */
  const buf = document.createElement('canvas'); buf.width = 512; buf.height = H + SKY; let bx = buf.getContext('2d'); let seen0 = 0, seen1 = 0;
  const sky = document.createElement('canvas'); sky.width = W; sky.height = H + SKY; const sx = sky.getContext('2d'); const skyI = sx.createImageData(W, H + SKY);
  const gnd = document.createElement('canvas'); gnd.width = W; gnd.height = H; const gx = gnd.getContext('2d'); const gndI = gx.createImageData(W, H);
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + .5) / 16);
  const noise = new Float32Array(W * H); { let a = 77; for (let i = 0; i < noise.length; i++) { a = (a * 1103515245 + 12345) & 0x7fffffff; noise[i] = a / 0x7fffffff; } }
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const hex = h => [1, 3, 5].map(i => parseInt(h.substr(i, 2), 16));
  const ramp = (arr, t) => { t = clamp(t, 0, .9999) * (arr.length - 1); const i = Math.floor(t); return mix(arr[i], arr[i + 1], t - i); };
  const C = {
    skyOld: ['#8a4b3a', '#c9774a', '#e9ac6a'].map(hex), skyNew: ['#3f7fc4', '#74b3dd', '#bfe3e4'].map(hex), night: ['#0b0e26', '#161b3f', '#2b2f5c'].map(hex), dusk: ['#3d3468', '#a8557a', '#f09a5c'].map(hex), ash: hex('#4b423f'),
    seaOld: ['#5b8f63', '#33685a', '#1c4547', '#10262f'].map(hex), seaNew: ['#3fa3c4', '#23699f', '#173f73', '#0c1a3a'].map(hex),
    rock: [hex('#7a5a48'), hex('#5d4540'), hex('#453640'), hex('#2f2836')], sand: hex('#d9b877'), dryG: hex('#d2c763'), desert: hex('#c58a52'), bare: hex('#94684c'), green: hex('#5f9f42'), green2: hex('#3d7a3c'), snow: hex('#eef3f5'), snow2: hex('#c3d3e2'), bed: hex('#5c6a6c'), stone: hex('#77696a')
  };

  const actors = [], parts = [], clouds = []; for (let i = 0; i < 38; i++) clouds.push({ x: Math.random() * W, y: 48 - Math.random() * (40 + SKY * .7), w: 22 + Math.random() * 34, v: 1 + Math.random() * 2, s: Math.floor(Math.random() * 99) });
  const stars = []; for (let i = 0; i < 150; i++) stars.push([Math.floor(Math.random() * 760), Math.floor(Math.random() * (130 + SKY)) - SKY, Math.random()]);
  const view = { autoY: true, hw: 350, x: 0, y: 160, z: 2, tz: 2, sel: 0, follow: false, auto: false, autoT: 0, drag: false };
  let launch = null, town = null, S = null, zones = null, zSea = null, day = .3, bgT = 0, syncT = 0, meteor = null, flash = 0, shake = 0, clock = 0, painted = [0, 0], zmap = null;
  const cover = new Float32Array(Sim.NH);
  let sm = { o2: 0, light: 1, temp: 18, sea: 150, rain: 1 };

  function setState(s) { S = s; actors.length = 0; parts.length = 0; launch = null; Sprites.clear(); zSea = null; view.sel = 0; const e = s.eff; sm = { o2: s.o2, light: e.light, temp: e.temp, sea: Sim.seaY(e.sea), rain: e.rain }; bgT = syncT = 0; }

  /* 土地ごとの地面の色 [草の上, 草の下, 土] */
  const SOIL = { 3: ['#a9b95e', '#c4a765', '#d9b877'], 4: ['#6a9a44', '#456f3a', '#5f5238'], 5: ['#469443', '#2d6b38', '#6d4f38'], 6: ['#a9bf50', '#83993c', '#a47e4e'], 7: ['#efc678', '#d8a058', '#e3b066'], 8: ['#7f9a5c', '#766c69', '#8d827c'], 9: ['#eef3f5', '#c3d3e2', '#8d827c'] };
  for (const k in SOIL) SOIL[k] = SOIL[k].map(hex);
  /* 遠くの景色の稜線 */
  const far = new Float32Array(W), farC = { 3: hex('#8fa58a'), 4: hex('#5f8a68'), 5: hex('#3f7a5a'), 6: hex('#93a868'), 7: hex('#d9a069'), 8: hex('#77809a'), 9: hex('#77809a') };
  { const base = Sim.zoneMap(0), amp = { 0: 0, 2: 0, 3: 4, 4: 32, 5: 46, 6: 38, 7: 44, 8: 78, 9: 78 }, a = new Float32Array(W); for (let x = 0; x < W; x++) a[x] = amp[base[x]] || 0;
    for (let x = 0; x < W; x++) { let t = 0, n = 0; for (let k = -140; k <= 140; k += 10) { const q = a[x + k]; if (q !== undefined) { t += q; n++; } } t = t / n * smooth(148 - terrain[x], 4, 20); const b = base[x], jag = b === 5 ? Math.abs(Math.sin(x * .42)) * 5 + Math.abs(Math.sin(x * .19)) * 4 : b >= 8 ? Math.abs(((x * .031) % 2) - 1) * 24 + Math.abs(((x * .083) % 2) - 1) * 7 : 0; far[x] = 146 - t * (.75 + .25 * Math.sin(x * .017) + .12 * Math.sin(x * .041)) - jag * Math.min(1, t / 30); } }
  /* 地中の色は境目をなめらかに */
  const sandy = new Float32Array(W), stony = new Float32Array(W);
  { const base = Sim.zoneMap(0); for (let x = 0; x < W; x++) { let a = 0, b = 0, n = 0; for (let k = -70; k <= 70; k += 5) { const q = base[x + k]; if (q !== undefined) { n++; a += q === 7; b += q >= 8; } } sandy[x] = a / n * .34; stony[x] = b / n * .34; } }
  const lakeAt = x => { for (const l of Sim.LAKES) if (x >= l[0] && x <= l[1]) return l[2]; return 0; };
  const V = () => [Math.max(0, Math.floor(view.x - view.hw) - 4), Math.min(W, Math.ceil(view.x + view.hw) + 4)];

  function skyColors() {
    const n = nightness(), o = smooth(sm.o2, 1, 14), d = 1 - smooth(Math.abs(Math.sin(day * Math.PI * 2)), .05, .4);
    return C.skyOld.map((c, i) => { let k = mix(c, C.skyNew[i], o); k = mix(k, C.dusk[i], d * .75 * (1 - n * .4)); k = mix(k, C.night[i], n); const ash = clamp(1 - sm.light, 0, .85); return mix(k, C.ash, ash); });
  }
  const nightness = () => smooth(-Math.sin(day * Math.PI * 2), -.05, .45);

  function paintBG() {
    let [X0, X1] = V(); X0 = Math.max(0, X0 - 50); X1 = Math.min(W, X1 + 50); painted = [X0, X1]; const E = S.eff;
    const sea = Math.round(sm.sea), cols = skyColors(), sd = skyI.data, gd = gndI.data, o = smooth(sm.o2, 1, 14), lit = clamp(.45 + .5 * sm.light, .4, 1.1) * (1 - .35 * nightness());
    for (let y = 0; y < H + SKY; y++) {
      const bands = 14, v = clamp(y / (Math.max(80, sea) + SKY), 0, 1) * bands;
      for (let x = X0; x < X1; x++) {
        const q = Math.min(bands, Math.floor(v + BAYER[(y & 3) * 4 + (x & 3)])), i = (y * W + x) * 4; let c = paintBG.c[q]; if (!c || paintBG.k !== y) { if (paintBG.k !== y) { paintBG.c = []; paintBG.k = y; } c = paintBG.c[q] = ramp(cols, q / bands); }
        sd[i] = c[0]; sd[i + 1] = c[1]; sd[i + 2] = c[2]; sd[i + 3] = 255;
      }
    }
    const seaC = []; for (let q = 0; q <= 12; q++) { const c = mix(ramp(C.seaOld, q / 12), ramp(C.seaNew, q / 12), o); seaC.push(c.map(v => v * (q > 8 ? 1 : lit))); }
    const ice = sm.temp < -1, hz = cols[2], day1 = 1 - .55 * nightness();
    const FC = {}; for (const k in farC) FC[k] = [mix(mix(C.rock[0], farC[k], k === '7' ? 1 : .35 + .65 * cover[k]), hz, .42), mix(mix(C.rock[1], farC[k], .5 + .5 * cover[k]), hz, .22)].map(c => c.map(v => v * day1));
    for (let x = X0; x < X1; x++) {
      const t = terrain[x], el = sea - t, nx = noise[x + W], lake = lakeAt(x), ridge = t + (Math.min(far[x], t) - t) * smooth(el, 4, 26), nb = clamp(Math.round(x + (noise[x + 2 * W] - .5) * 26), 0, W - 1);
      let h = zmap[x]; if (h >= 4 && zmap[nb] >= 4) h = zmap[nb];
      const lt = sm.temp + (h >= 3 ? Sim.BIO[h].dT : 0), soil = SOIL[h] || SOIL[3], arid = h >= 4 && h <= 6 ? smooth(E.dry[h], .75, 1.05) : 0;
      const snow = el <= 0 ? 0 : h === 9 ? smooth(18 - lt, 0, 8) : smooth(1 - lt, 0, 6), g = h === 7 ? 0 : (cover[h] || 0) * (h === 8 ? .75 : h === 3 ? .4 : 1) * smooth(el, 1, 8) * (1 - arid);
      for (let y = 0; y < H; y++) {
        const i = (y * W + x) * 4, n = noise[y * W + x], b = BAYER[(y & 3) * 4 + (x & 3)];
        let c;
        if (y < t) {
          if (lake && y >= lake) { const d = y - lake; c = ice ? (d < 3 ? C.snow : C.snow2) : d === 0 ? [205, 236, 232] : seaC[Math.min(12, Math.floor(d / 14 + b + 1))]; }
          else if (y < sea) {
            if (h === 6 && g > .35 && t - y <= 1 + nx * 3 && noise[x + 3 * W] > .5) c = (x + y) % 2 ? C.dryG : soil[0];
            else if (h >= 3 && y >= ridge) { const f = FC[h] || FC[3], d = (y - ridge) / 40; c = h >= 8 && y < 92 && d * 40 < 7 + nx * 3 ? [225 * day1, 232 * day1, 242 * day1] : d > b * 1.2 ? f[1] : f[0]; }
            else { gd[i + 3] = 0; continue; }
          } else {
            const d = y - sea; c = d === 0 ? [205, 236, 232] : seaC[Math.min(12, Math.floor(d / 150 * 12 + b))];
            if (ice && d < clamp(-sm.temp * .5, 1, 7)) c = b < .2 ? C.snow2 : C.snow;
            if (d === 0 && !ice) c = mix(c, seaC[0], .35);
          }
        } else {
          const d = y - t;
          if (el < 0 && h < 3) c = d < 2 ? (el > -22 ? mix(C.sand, seaC[2], .35) : mix(C.bed, seaC[Math.min(12, Math.floor(-el / 14))], .6)) : null;
          else if (d < (h === 7 ? 9 : h === 9 ? 6 : 3) + nx * 4) {
            c = snow > b ? (d < 2 ? C.snow : C.snow2) : h === 7 ? ((x + d * 5 + Math.floor(Math.sin(x * .07) * 4)) % 13 < 3 ? soil[1] : soil[d ? 2 : 0]) : g > b ? (d < 1 + nx ? soil[0] : soil[1]) : arid > b ? C.desert : soil[2];
          }
          if (!c) { const st = (y + Math.sin(x * .02) * 7 + Math.sin(x * .07) * 2) / 17; c = C.rock[clamp(Math.floor(d / 34 + b * .9), 0, 3)]; if (sandy[x]) c = mix(c, [205, 120, 62], sandy[x]); if (stony[x]) c = mix(c, [112, 112, 128], stony[x]); if (Math.floor(st) % 2) c = mix(c, [20, 14, 26], .13); if (n > .965) c = mix(c, [255, 235, 200], .16); if (el < 0 && d < 9) c = mix(c, seaC[Math.min(12, Math.floor(-el / 14))], .4 * (1 - d / 9)); }
          const l = el < 0 ? 1 : 1 - (.45 - .45 * Math.min(1, lit)) * clamp(1 - d / 40, 0, 1) * clamp(el / 8, 0, 1); c = [c[0] * l, c[1] * l, c[2] * l];
        }
        gd[i] = c[0]; gd[i + 1] = c[1]; gd[i + 2] = c[2]; gd[i + 3] = 255;
      }
    }
    sx.putImageData(skyI, 0, 0, X0, 0, X1 - X0, H + SKY); gx.putImageData(gndI, 0, 0, X0, 0, X1 - X0, H);
  }
  paintBG.c = []; paintBG.k = -1;

  /* ---------- 個体 ---------- */
  const swims = g => g.hab < 2.65 && g.fly <= .4 && g.c !== 'bird';
  function groundY(x) { return terrain[clamp(Math.round(x), 0, W - 1)]; }
  function range(a) {
    const g = a.sp.g, sea = sm.sea, t = groundY(a.x), hh = a.spr ? a.spr.h / 2 : 3;
    if (g.fly > .4) return a.goal || a.act || a.prey ? [12, Math.min(t - hh + 3, sea + 8)] : [Math.max(12, Math.min(t, sea) - 62), Math.min(t, sea) - 16];
    if (a.h === 0) return [Math.min(sea + 74 + a.off * 36, t - hh - 1 - a.off * 6), t - hh];
    if (a.h === 1) return [sea + hh + 1, Math.min(sea + 64, t - hh)];
    return [sea + Math.min(hh, 6) + 1, Math.max(sea + Math.min(hh, 6) + 1, t - hh)];
  }
  /* その体で居られる場所か(魚は水の中、歩く生き物は陸) */
  const wetPlant = g => g.c === 'alga' && g.cx >= .22;
  function fits(g, h) { if (g.cx < .22) return h <= 3; return g.kind === PHOTO ? (wetPlant(g) ? h <= 2 : h >= 3) : Sim.benthic(g) && swims(g) ? h !== 1 && h <= 3 : swims(g) ? h <= 3 : h >= 3 || (g.fly > .4 && h > 0); }
  function okX(a, x) {
    x = clamp(Math.round(x), 0, W - 1); const g = a.sp.g, dep = terrain[x] - sm.sea, z = zmap[x], lk = lakeAt(x), deep = lk ? terrain[x] - lk : 0;
    if (z !== (a.h === 1 ? 0 : a.h)) return false;
    if (deep > 3 && g.fly <= .4 && (g.kind === PHOTO || !(g.c === 'amph' || g.size > .55 || g.c === 'rept'))) return false;
    if (g.cx < .22) return dep > 2; if (g.fly > .4) return true;
    if (g.kind === PHOTO) return wetPlant(g) ? dep > a.spr.h * .8 || a.h <= 1 : dep <= 0;
    return swims(g) ? dep > a.spr.h * .9 : dep <= 4;
  }
  function pickX(a, near) {
    const z = zones[a.h]; if (!z.length) return -1;
    for (let i = 0; i < 14; i++) { let x = z[Math.floor(Math.random() * z.length)]; if (near) x = clamp(Math.round(a.x + (Math.random() - .5) * 170), z[0], z[z.length - 1]); if (okX(a, x)) return x; }
    return -1;
  }
  function place(a) {
    a.x = pickX(a); if (a.x < 0) return false; target(a); const r = range(a); a.y = r[0] + Math.random() * (r[1] - r[0]); return true;
  }
  function target(a) {
    const x = pickX(a, true); a.tx = x < 0 ? a.x : x; const r = range(a); a.ty = r[0] + Math.random() * (r[1] - r[0]); a.wait = Math.random() * 2.5;
  }
  function sync() {
    const e = S.eff, y = Math.round(sm.sea); if (y !== zSea) { zSea = y; zones = Sim.zones((150 - y) / 55); zmap = Sim.zoneMap((150 - y) / 55); }
    const P = new Array(Sim.NH).fill(0); for (const x of S.species) if (x.g.kind === PHOTO && x.g.cx > .2) x.pop.forEach((v, h) => { P[h] += v; });
    for (let h = 3; h < Sim.NH; h++) cover[h] += (clamp(P[h] / (e.area[h] * 26 * Sim.BIO[h].nut + 1), 0, 1) - cover[h]) * .3;
    const want = new Map(), wide = h => h < 2 ? zones[h].length / (zones[h].length - (W - Sim.CORE)) : 1; let tot = 0; // 沖を広げた分だけ多く見せないと、海がまばらになる
    for (const x of S.species) for (let h = 0; h < Sim.NH; h++) if (x.pop[h] > .25 && x.pop[h] > Math.max(...x.pop) * (h < 3 ? .12 : .16) && zones[h].length && fits(x.g, h)) { const n = clamp(Math.sqrt(x.pop[h]) * (x.g.cx < .22 ? 1.8 : x.g.kind === PHOTO ? 1.7 : 1.1 - .7 * x.g.size), 1, x.g.kind === PHOTO ? 14 : 8 - 5 * x.g.size) * wide(h); want.set(x.id + ':' + h, [x, h, n]); tot += n; }
    /* 土地の広さに見合う数だけ見せる(多い種から順に) */
    for (let h = 0; h < Sim.NH; h++) {
      const L = zones[h].length, here = [...want].filter(v => v[1][1] === h && v[1][0].g.cx >= .22).sort((a, b) => b[1][0].pop[h] - a[1][0].pop[h]);
      for (const [test, room] of [[g => g.kind === PHOTO, h === 7 ? .32 : h >= 8 ? .5 : h === 6 ? .5 : h === 5 ? 1.5 : .8], [g => g.fly > .4, .16], [g => g.kind === HETERO && g.fly <= .4, h < 3 ? .8 : .42]]) {
        const list = here.filter(v => test(v[1][0].g)); let sum = 0, used = 0; for (const [, v] of list) sum += v[2] * picOf(v[0]).w;
        const f = Math.min(h < 3 ? 1.3 : 4, L * room / (sum || 1)); for (const [key, v] of list) { const w = picOf(v[0]).w; if (used + w > L * room && used > 0) { want.delete(key); continue; } v[2] = Math.max(1, v[2] * f); used += v[2] * w; }
      }
    }
    tot = 0; for (const v of want.values()) tot += v[2];
    const k = Math.min(1, 620 / tot), have = new Map(), ids = new Map(S.species.map(x => [x.id, x]));
    for (const a of actors) { const key = a.sp.id + ':' + a.h; if (ids.has(a.sp.id)) a.sp = ids.get(a.sp.id); if (!a.out) have.set(key, (have.get(key) || 0) + 1); }
    for (const [key, [x, h, n0]] of want) { const n = Math.max(1, Math.round(n0 * k)), c = have.get(key) || 0; for (let i = c; i < Math.min(n, c + 3); i++) { const a = { sp: x, h, x: 0, y: 0, dir: Math.random() < .5 ? 1 : -1, t: Math.random() * 9, wait: 0, a: 0, off: Math.random(), spr: picOf(x) }; if (place(a)) actors.push(a); } if (c > n) { let d = c - n; for (const a of actors) if (d && !a.out && a.sp.id === x.id && a.h === h) { a.out = true; d--; } } }
    for (const a of actors) { if (!want.has(a.sp.id + ':' + a.h)) a.out = true; else { a.spr = picOf(a.sp); if (!okX(a, a.x)) a.out = true; } }
    Sprites.prune(new Set([...ids.keys(), ...actors.map(a => a.sp.id)]));
  }
  function burst(x, y, c, n) { for (let i = 0; i < n; i++) parts.push({ x, y, vx: (Math.random() - .5) * 34, vy: -Math.random() * 28, g: 60, l: .4 + Math.random() * .4, c }); }

  /* ---------- 食べる・狩る・逃げる ----------
     見た目の行動だけで、進化の計算(sim.js)には影響しない */
  const onFoot = g => g.fly <= .4 && (!swims(g) || Sim.benthic(g)); // 地面や海底を歩く
  const LEAF = ['#7fbf4f', '#a9bf50', '#5f9f42'];
  function mouth(a) { const [x, y, w, h] = box(a), m = a.act && a.act.low && a.spr.m ? a.spr.m : [w * .82, h * .5]; return [a.dir > 0 ? x + m[0] : x + w - m[0], y + m[1]]; }
  function crumbs(a, cols, n) { if (!seen(a)) return; const [x, y] = mouth(a), wet = swims(a.sp.g); for (let i = 0; i < n; i++) parts.push({ x, y, vx: (Math.random() - .5) * 18, vy: wet ? (Math.random() - .5) * 8 : -4 - Math.random() * 12, g: wet ? 4 : 60, l: .35 + Math.random() * .4, c: cols[Math.floor(Math.random() * cols.length)] }); }
  function rest(a, lo, hi) { a.goal = a.act = null; a.hungry = lo + Math.random() * (hi - lo); target(a); }
  const reach = a => (a.spr.m ? a.spr.m[0] : a.spr.w * .82) - a.spr.w / 2; // 体の中心から口まで

  /* 近くの食べものを探して、口が届く位置を目的地にする */
  function forage(a) {
    const g = a.sp.g, foot = onFoot(g), wet = swims(g), fly = g.fly > .4; let b = null, bd = 150;
    for (const o of actors) {
      if (o.h !== a.h || o.out || o.dead) continue; const q = o.sp.g, bug = q.cx < .22; if (bug ? !wet || foot : q.kind !== PHOTO || o.bite > .3) continue;
      if (!bug && foot && wet && a.h < 2) continue;
      const d = Math.abs(o.x - a.x) + Math.random() * 60 + (o.eater && !o.eater.out && o.eater.goal ? 60 : 0) + (wet && !foot && bug ? Math.abs(o.y - a.y) : 0); if (d < bd) { bd = d; b = o; }
    }
    if (foot && (!b || Math.random() < .3)) { // 足もとの草や、海底のかけらを食べる
      if (wet || cover[a.h] > .25) { a.goal = { k: 'graze', x: a.x + (Math.random() - .5) * 30, low: true, t: 2.5 + Math.random() * 3 }; if (okX(a, a.goal.x)) return true; a.goal = null; return false; }
      if (!b) return false;
    }
    if (!b) return false;
    const [, y, w, h] = box(b), side = a.x < b.x ? -1 : 1;
    if (b.sp.g.cx < .22) a.goal = { k: 'sip', o: b, x: b.x, y: b.y, t: .5 };
    else if (foot) { const tall = h > 24, high = tall && a.spr.h > h * .42; a.goal = { k: 'plant', o: b, tall, low: !high, x: b.x + side * (reach(a) + (tall ? w * (high ? .22 : .08) : 0)), dir: -side, t: 3 + Math.random() * 3 }; }
    else a.goal = { k: fly ? 'fly' : 'plant', o: b, tall: h > 24, x: b.x + side * (a.spr.w * .4), y: y + Math.min(h * .4, 3 + Math.random() * 12), dir: -side, t: 2 + Math.random() * 2.5 };
    if (!okX(a, a.goal.x)) { a.goal = null; return false; } b.eater = a; return true;
  }
  const canHunt = (g, q) => q.kind === HETERO && q.cx >= .22 && !Sim.isMind(q) && q.size < g.size * 1.4 + .08 && (q.fly <= .4 || g.fly > .4) && (g.fly > .4 ? !swims(q) || !Sim.benthic(q) : swims(q) === swims(g) && (!onFoot(g) || onFoot(q)));
  function findPrey(a) {
    const g = a.sp.g; let b = null, bd = 130;
    for (const o of actors) {
      if (o.h !== a.h || o.out || o === a) continue; const q = o.sp.g, d = Math.abs(o.x - a.x) + (onFoot(g) ? 0 : Math.abs(o.y - a.y) * .6); if (d >= bd) continue;
      if (o.dead) { if (o.bite < .5 && !swims(o.sp.g) && onFoot(g) && (o.eaters || 0) < 3) { a.goal = { k: 'meat', o, low: true, x: o.x + (a.x < o.x ? -1 : 1) * reach(a), dir: a.x < o.x ? 1 : -1, t: 5 }; return null; } continue; }
      if (o.sp.id === a.sp.id || o.hunted || q.diet > .6 || !canHunt(g, q) || (g.fly > .4 && swims(q) && o.y > sm.sea + 34)) continue; bd = d; b = o;
    }
    return b;
  }
  function letGo(a, w) { const p = a.prey; if (p) p.hunted = null; a.prey = null; a.hunt = w + Math.random() * 9; }
  function startle(a, p) { // 狙われた者と、そばの仲間が逃げだす
    p.flee = a; p.alert = .8; for (const o of actors) if (o !== p && o.h === p.h && o.sp.id === p.sp.id && !o.dead && Math.abs(o.x - p.x) < 60) { o.flee = a; o.alert = .5; }
  }
  function caught(a, p) {
    const g = a.sp.g, wet = swims(p.sp.g), gulp = p.spr.w < a.spr.w * .45 || (g.fly > .4 && wet) || (wet && !onFoot(g) && p.spr.w < a.spr.w * .7); p.flee = p.goal = p.act = p.prey = null; p.alert = 0; letGo(a, 14);
    burst(p.x, box(p)[1] + p.spr.h / 2, '#e4572e', gulp ? 5 : 9); if (g.fly > .4 && wet) burst(p.x, sm.sea, '#d8f3ee', 10);
    if (gulp) { p.out = true; p.a = Math.min(p.a, .3); a.act = { k: 'gulp', low: !!a.spr.eat, t: 1 }; return; }
    p.dead = true; p.bite = 0; p.rot = 14; p.y = box(p)[1] + p.spr.h / 2; const side = a.x < p.x ? -1 : 1; a.goal = { k: 'meat', o: p, low: true, x: p.x + side * reach(a), y: p.y, dir: -side, t: 5 + p.sp.g.size * 4 };
  }
  /* 食べている最中の 1 コマ */
  function feed(a, dt) {
    const c = a.act, o = c.o; c.t -= dt; a.moving = false; if (c.dir) a.dir = c.dir;
    if (c.t <= 0 || (o && (o.out || o.bite >= 1))) { if (c.k === 'meat' && o) o.eaters--; rest(a, c.k === 'sip' ? 1.5 : 6, c.k === 'sip' ? 5 : 16); return; }
    if ((a.bitT = (a.bitT || 0) - dt) > 0) return; a.bitT = .24 + a.sp.g.size * .12; a.chew = !a.chew; if (a.chew) return;
    if (c.k === 'meat') { o.bite = Math.min(1, o.bite + .05 + .07 * a.sp.g.size / (.2 + o.sp.g.size)); o.rot = 6; crumbs(a, ['#e4572e', '#b8402c'], 2); }
    else if (c.k === 'graze') crumbs(a, swims(a.sp.g) ? ['#b9a98a', '#8d8583'] : a.h === 9 ? ['#eef3f5', '#7f9a5c'] : LEAF, 2);
    else if (o) { if (c.tall) o.shake = .22; else o.bite = Math.min(.75, (o.bite || 0) + .03 + a.sp.g.size * .09); crumbs(a, [o.spr.col, o.spr.col, o.spr.acc], c.k === 'fly' ? 1 : 3); if (!c.tall && o.bite >= .75) c.t = Math.min(c.t, .3); }
  }
  /* カエルの舌 */
  function lick(a, dt) {
    if (a.lick) {
      const l = a.lick, o = l.o; l.t += dt; if (l.t < .18) return; const [mx, my] = mouth(a), k = Math.min(1, dt * 14); l.x += (mx - l.x) * k; l.y += (my - l.y) * k; o.x = l.x; o.y = l.y;
      if (l.t > .5) { o.out = true; o.a = 0; a.lick = null; a.tng = 7 + Math.random() * 12; } return;
    }
    if ((a.tng = (a.tng === undefined ? Math.random() * 8 : a.tng) - dt) > 0) return; a.tng = .4;
    for (const o of actors) if (o.sp.g.c === 'insc' && o.h === a.h && !o.out && !o.dead && !o.act && o.sp.g.size < .3 && o.spr.w < a.spr.w && Math.abs(o.x - a.x) < 34 + a.spr.w / 2) { const b = box(o), y = b[1] + b[3] / 2; if (Math.abs(y - mouth(a)[1]) > 46) continue; a.dir = o.x > a.x ? 1 : -1; o.held = true; o.goal = o.flee = null; a.lick = { o, t: 0, x: o.x, y }; return; }
  }

  function moveActors(dt) {
    for (let i = actors.length - 1; i >= 0; i--) {
      const a = actors[i], g = a.sp.g; a.t += dt; a.a = clamp(a.a + (a.out ? -dt * 1.6 : dt * 1.6), 0, 1);
      if (a.out && a.a <= 0) { if (a.act && a.act.k === 'meat') a.act.o.eaters--; actors.splice(i, 1); continue; }
      if (g.kind === PHOTO && g.cx >= .22) { if (a.bite > 0) a.bite = Math.max(0, a.bite - dt / 45); if (a.shake > 0) a.shake -= dt; continue; }
      if (a.alert > 0) a.alert -= dt;
      if (a.dead) { a.rot -= dt; if (a.rot < 0) a.out = true; const t = groundY(a.x) - a.spr.h / 2 + 1; if (a.y < t) a.y = Math.min(t, a.y + dt * (swims(g) ? 7 : 90)); continue; }
      if (a.held) { if (!actors.some(o => o.lick && o.lick.o === a)) a.held = false; continue; }
      const beast = g.kind === HETERO && g.cx >= .22 && !a.out, foot = onFoot(g);
      if (beast && g.c === 'amph' && a.h >= 3) { lick(a, dt); if (a.lick) { a.moving = false; continue; } }
      let sp = 3 + g.loco * 24, tx = a.goal ? a.goal.x : a.tx, ty = a.goal && a.goal.y !== undefined ? a.goal.y : a.ty;
      if (a.flee && (a.flee.out || !a.flee.prey)) a.flee = null;
      if (a.flee) { if (a.act && a.act.k === 'meat') a.act.o.eaters--; a.act = a.goal = null; }
      if (beast && g.diet > .5 && !a.flee && !a.act) {
        a.hunt = (a.hunt === undefined ? 2 + Math.random() * 12 : a.hunt) - dt;
        if (!a.prey && !a.goal && a.hunt < 0) { const p = findPrey(a); a.hunt = 3; if (p) { a.prey = p; p.hunted = a; a.hunt = 9; a.dash = false; a.luck = .65 + Math.random() * .5; } }
        const p = a.prey;
        if (p) {
          const d = Math.abs(p.x - a.x) + (foot ? 0 : Math.abs(p.y - a.y)); tx = p.x; ty = p.y; a.wait = 0;
          if (p.out || p.dead || p.held || a.hunt < 0) letGo(a, 4);
          else if (!a.dash) { sp *= .75; if (d < 44) { a.dash = true; a.hunt = 4.5; startle(a, p); } } // 忍び寄る → 飛び出す
          else { sp = (sp * 1.8 + 8) * a.luck; if (Math.abs(p.x - a.x) < 4 + a.spr.w * .3 && (foot || Math.abs(p.y - a.y) < 8 + a.spr.h * .3)) caught(a, p); }
        }
      }
      if (a.act) { feed(a, dt); const r = range(a); a.y += (clamp(a.y, r[0], r[1]) - a.y) * Math.min(1, dt * 5); continue; }
      if (beast && g.diet <= .5 && !a.goal && !a.flee) { a.hungry = (a.hungry === undefined ? Math.random() * 9 : a.hungry) - dt; if (a.hungry < 0) { a.hungry = 3; if (forage(a)) { a.wait = 0; a.goal.lim = 14; } } }
      if (a.goal) {
        const q = a.goal, o = q.o; if (o && (o.out || (o.dead && q.k !== 'meat'))) { rest(a, 1, 4); continue; } if (q.lim !== undefined && (q.lim -= dt) < 0) { rest(a, 2, 6); continue; }
        if (q.k === 'sip') { q.x = o.x; q.y = o.y; sp *= 1.3; } tx = q.x; ty = q.y === undefined ? a.y : q.y; if (q.k === 'meat') { sp = sp * 1.3 + 4; a.wait = 0; if (q.lim === undefined) q.lim = 8; }
        if (Math.abs(tx - a.x) < 2.5 && (foot || Math.abs(ty - a.y) < 4)) {
          a.goal = null; if (q.k === 'sip') { o.out = true; o.a = Math.min(o.a, .35); crumbs(a, ['#d8f3ee', o.spr.col], 3); }
          if (q.k === 'meat') o.eaters = (o.eaters || 0) + 1; a.act = q; a.bitT = 0; if (q.k === 'sip') q.o = null; continue;
        }
      }
      if (a.flee) { const z = zones[a.h]; tx = clamp(a.x + (a.x > a.flee.x ? 30 : -30), z[0], z[z.length - 1]); ty = a.y; sp = sp * 1.5 + 6; a.wait = 0; }
      if (a.wait > 0 && !a.goal) { a.wait -= dt; a.moving = false; } else {
        const dx = tx - a.x, dy = foot ? 0 : ty - a.y, d = Math.hypot(dx, dy); a.moving = true;
        if (d < 2) { if (!a.goal) target(a); } else { const st = Math.min(d, sp * dt); a.x += dx / d * st; a.y += dy / d * st * .8; if (Math.abs(dx) > 1) a.dir = dx > 0 ? 1 : -1; if (!okX(a, a.x)) { a.x -= dx / d * st; a.goal = null; if (a.prey) letGo(a, 4); target(a); a.flee = null; } }
      }
      a.x = clamp(a.x, 1, W - 2); const r = range(a); a.y += (clamp(a.y, r[0], r[1]) - a.y) * Math.min(1, dt * 5);
    }
  }
  const seen = a => a.x > view.x - view.hw - 60 && a.x < view.x + view.hw + 60;
  const picOf = sp => Sprites.get(sp, Sim.civLv(S, sp.g));
  function box(a) {
    const g = a.sp.g, s = a.spr, x = Math.round(a.x - s.w / 2); let y; const t = groundY(a.x), sea = Math.round(sm.sea);
    if (a.dead && !swims(g)) y = Math.min(t - s.h + 1 + s.top, Math.round(a.y - s.h / 2) + s.top);
    else if (g.kind === PHOTO && g.cx >= .22) y = wetPlant(g) && a.h <= 1 ? sea + 2 + Math.round(a.off * 18) : t - s.h + 1;
    else if (g.cx < .22 && a.h >= 3) y = Math.max(Math.round(a.y - s.h / 2), sea);
    else if (swims(g) && Sim.benthic(g)) y = t - s.h + 2;
    else if (swims(g) || g.fly > .4) y = Math.round(a.y - s.h / 2);
    else { const lk = lakeAt(Math.round(a.x)); y = Math.min(t, sea + 4, lk ? lk + Math.max(3, Math.round(s.h * .45)) : 999) - s.h + 3; }
    return [x, y, s.w, s.h];
  }
  function drawActor(a, plants) {
    const g = a.sp.g, isP = g.kind === PHOTO && g.cx >= .22; if (isP !== plants || !seen(a)) return;
    const [x0, y] = box(a), s = a.spr, act = a.act, low = act && act.low && s.eat, x = x0 + (isP && a.shake > 0 && !calm ? Math.round(Math.sin(clock * 22)) : act && !low && a.chew ? a.dir : 0), n = s.frames.length, f = low ? (a.chew ? 1 : 0) : a.dead ? 0 : act && act.k !== 'fly' && g.fly <= .4 ? (swims(g) ? Math.floor(a.t * 3) % n : 0) : n === 1 ? 0 : Math.floor(a.t * (isP ? 1.6 : a.moving ? 4 + g.loco * 5 : g.fly > .4 || swims(g) ? 2.5 : 0)) % n;
    bx.globalAlpha = a.a < 1 ? Math.ceil(a.a * 4) / 4 : 1;
    const im = low ? s.eat[f] : s.frames[f], flip = a.dir < 0 && !isP;
    if (a.dead || a.bite > .02) { // かじられた形: 上から不ぞろいに減っていく
      if (a.dead && !swims(g) && a.bite > .55) bones(x + s.w / 2, y + s.h - s.top, Math.max(5, s.w * .5));
      if (!a.dead || a.bite < .85) { bx.save(); bx.translate(flip ? x + s.w : x, y); bx.scale(flip ? -1 : 1, 1); for (let i = 0; i < s.w; i += 3) { const cut = clamp(Math.round(s.h * (a.bite || 0) + ((i * 7 + 3) % 5 - 2) * Math.min(1, (a.bite || 0) * 5)), 0, s.h - 1), w = Math.min(3, s.w - i); if (a.dead) { bx.save(); bx.translate(0, s.h); bx.scale(1, -1); bx.drawImage(im, i, 0, w, s.h - cut, i, 0, w, s.h - cut); bx.restore(); } else bx.drawImage(im, i, cut, w, s.h - cut, i, cut, w, s.h - cut); } bx.restore(); }
    } else if (flip) { bx.save(); bx.translate(x + s.w, y); bx.scale(-1, 1); bx.drawImage(im, 0, 0); bx.restore(); } else bx.drawImage(im, x, y);
    if (a.alert > 0) { const ax = Math.round(a.x), ay = y + s.top - 9; rect('#15121f', ax - 1, ay - 1, 4, 8); rect('#ffe08a', ax, ay, 2, 4); rect('#ffe08a', ax, ay + 5, 2, 1); }
    if (a.lick) { const [mx, my] = mouth(a), k = a.lick.t < .18 ? a.lick.t / .18 : 1, q = Math.ceil(Math.hypot(a.lick.x - mx, a.lick.y - my) * k); for (let i = 0; i < q; i++) rect('#f27ba0', mx + (a.lick.x - mx) * i / q * k, my + (a.lick.y - my) * i / q * k, i > q - 3 ? 2 : 1, i > q - 3 ? 2 : 1); }
    bx.globalAlpha = 1;
  }

  function bones(x, y, w) { x = Math.round(x - w / 2); w = Math.round(w); rect('#f6f2df', x, y - 3, w, 1); for (let i = 1; i < w - 1; i += 2) rect('#d9d2bb', x + i, y - 2, 1, 2); rect('#f6f2df', x + w, y - 4, 3, 3); rect('#15121f', x + w + 1, y - 3, 1, 1); }

  /* ---------- 文明の建物 ----------
     場所と段階は sim.js が決め、ここでは見た目だけを作る。明かりは夜の暗さに負けないよう、あとからまとめて描く */
  const LAND_C = { wall: '#c9ad82', shade: '#a3855f', stone: '#a7a3a8', stoneD: '#7d7985', roof: '#a5643c', roofD: '#7f4a30', dark: '#3a3044', wood: '#7a5636', leaf: '#86b34a', ripe: '#e8c95a', metal: '#8a8f9f', metalD: '#5f6475', light: '#ffd87a', glow: '#ffb347', moss: '#5f7d4a' };
  const SEA_C = { wall: '#7fb0a8', shade: '#578a8a', stone: '#7ea6b4', stoneD: '#557d92', roof: '#b06f8f', roofD: '#85506f', dark: '#1f3550', wood: '#4d7a72', leaf: '#4f9a5c', ripe: '#9cc75a', metal: '#7593a8', metalD: '#4c6a82', light: '#8df7e2', glow: '#4fe0d0', moss: '#3f7d68' };
  const townCol = v => v.ink ? '#ff5fa2' : Sim.CLS[v.c].col;
  const lamps = [], wetC = new Map(), glowC = document.createElement('canvas'); glowC.width = buf.width; glowC.height = H + SKY; const glowX = glowC.getContext('2d');
  const soak = c => { if (!wetC.has(c)) wetC.set(c, 'rgb(' + mix(hex(c), [28, 84, 122], .4).map(Math.round).join() + ')'); return wetC.get(c); };
  /* x を左端とした、地面の上に立つ筆。地面のくぼみは土台の色で埋める */
  function stand(x, w, wet, base) {
    let y = H; for (let i = 0; i < w; i++) y = Math.min(y, groundY(x + i));
    const paint = (c, dx, up, pw, ph) => rect(wet ? soak(c) : c, x + dx, y - up, pw, ph);
    if (base) for (let i = 0; i < w; i++) { const d = groundY(x + i) - y; if (d > 0) paint(base, i, 0, 1, d); }
    paint.lamp = (dx, up, pw, ph) => lamps.push([x + dx, y - up, pw, ph, wet]); paint.y = y;
    return paint;
  }
  function hut(x, C, wet, col) {
    const p = stand(x, 13, wet, C.shade); p(C.wall, 1, 7, 11, 7); p(C.shade, 9, 7, 3, 7);
    for (let i = 0; i < 6; i++) p(i % 2 ? C.roofD : C.roof, i, 7 + i, 13 - i * 2, 1); p(col, 5, 13, 3, 1);
    p(C.dark, 3, 5, 3, 5); p(C.dark, 8, 5, 2, 2); p.lamp(8, 5, 2, 2); p.lamp(4, 4, 1, 4);
  }
  function house(x, C, wet, col) {
    const p = stand(x, 13, wet, C.stoneD); p(C.stone, 1, 14, 11, 14); p(C.stoneD, 9, 14, 3, 14);
    for (let i = 0; i < 4; i++) p(i ? C.roof : C.roofD, i, 15 + i, 13 - i * 2, 1); p(col, 4, 18, 5, 1);
    p(C.dark, 5, 5, 3, 5); for (const [a, b] of [[3, 12], [7, 12], [3, 8], [8, 8]]) { p(C.dark, a, b, 2, 2); p.lamp(a, b, 2, 2); }
  }
  function field(x, C, wet, sea) {
    for (let i = 0; i < 26; i++) { const gy = groundY(x + i), q = wet ? soak : c => c; rect(q(C.wood), x + i, gy, 1, 2);
      if (i % 3 === 1) { const h = sea ? 7 + (i * 5) % 5 : 4 + (i * 5) % 2, s = sea && !calm ? Math.round(Math.sin(clock * 1.4 + i)) : 0; rect(q(C.leaf), x + i, gy - h, 1, h); rect(q(C.ripe), x + i + s, gy - h - 1, sea ? 1 : 2, 2); }
      if (i % 25 === 0 || i === 12) rect(q(C.wood), x + i, gy - 6, 1, 6); rect(q(C.wood), x + i, gy - 3, 1, 1); }
  }
  function tower(x, C, wet, col) {
    const p = stand(x, 11, wet, C.stoneD); p(C.stone, 1, 32, 9, 32); p(C.stoneD, 7, 32, 3, 32); p(C.stone, 0, 35, 11, 4); p(C.stoneD, 8, 35, 3, 4);
    for (const i of [0, 4, 8]) p(C.stone, i, 38, 3, 3); p(C.wood, 5, 48, 1, 10); const s = calm ? 0 : Math.round(Math.sin(clock * 3)); p(col, 6, 48, 5, 2); p(col, 6, 46 + (s > 0 ? 1 : 0), 4, 2);
    p(C.dark, 4, 6, 3, 6); for (const up of [28, 21, 14]) { p(C.dark, 3, up, 2, 3); p.lamp(3, up, 2, 3); p(C.dark, 6, up - 3, 2, 3); p.lamp(6, up - 3, 2, 3); }
  }
  function works(x, C, wet, col, dt) {
    const p = stand(x, 28, wet, C.stoneD); for (const [a, h] of [[17, 34], [23, 28]]) { p(C.roof, a, h, 4, h); p(C.roofD, a + 2, h, 2, h); p(col, a, h - 3, 4, 2); }
    p(C.stone, 0, 12, 28, 12); p(C.stoneD, 0, 3, 28, 3); for (let k = 0; k < 2; k++) for (let i = 0; i < 6; i++) p(C.metalD, k * 8, 13 + i, 2 + i < 8 ? 8 - i : 1, 1);
    for (let i = 0; i < 5; i++) { p(C.dark, 2 + i * 5, 9, 3, 3); p.lamp(2 + i * 5, 9, 3, 3); }
    for (const [a, h] of [[19, 35], [25, 29]]) {
      if (calm) { if (!wet) for (let i = 0; i < 3; i++) rect('#8b8790', x + a - 1 + i * 2, p.y - h - 3 - i * 4, 3 + i, 3); }
      else if (Math.random() < dt * 2.4) parts.push(wet ? { x: x + a, y: p.y - h, vx: 0, vy: -10 - Math.random() * 6, w: 1, g: 0, l: 5, c: '#bfeee8', sea: 1 } : { x: x + a, y: p.y - h, vx: 3 + Math.random() * 3, vy: -7 - Math.random() * 4, w: 1, g: 0, l: 3 + Math.random() * 2, c: Math.random() < .5 ? '#77727c' : '#96919a', r: 2 + Math.floor(Math.random() * 2) });
    }
  }
  function ship(p, C, col) { p('#e9ecf2', 13, 32, 8, 27); p('#b9c0d0', 18, 32, 3, 27); p('#e9ecf2', 14, 35, 6, 3); p(col, 15, 38, 4, 3); p(col, 16, 40, 2, 2); p(col, 13, 14, 8, 2); p(col, 10, 10, 3, 6); p(col, 21, 10, 3, 6); p(C.dark, 14, 5, 6, 1); p(C.dark, 15, 27, 3, 3); }
  function pad(x, C, wet, sea, col, gone) {
    let p; if (sea) { const y = Math.round(sm.sea) + 1; p = (c, dx, up, w, h) => rect(c, x + dx, y - up, w, h); p.lamp = (dx, up, w, h) => lamps.push([x + dx, y - up, w, h, false]); p(C.roof, 0, 1, 28, 2); p(C.stoneD, 2, -1, 24, 2); for (const i of [3, 23]) p(C.metalD, i, -3, 2, 7); } // 海の文明の発射台は、海面に浮かべる
    else p = stand(x, 28, wet, C.stoneD);
    p(C.stoneD, 0, 3, 28, 3); p(C.stone, 0, 4, 28, 1);
    p(C.metalD, 3, 40, 1, 36); p(C.metalD, 7, 40, 1, 36); for (let i = 5; i < 40; i += 5) { p(C.metal, 3, i + (i % 2), 5, 1); } p(C.metal, 7, 31, 6, 1); p(C.metal, 7, 18, 6, 1);
    if (!gone) { ship(p, C, col); p.lamp(15, 27, 3, 3); } if (calm || clock % 1.6 < .8) p.lamp(5, 41, 1, 1);
  }
  /* 遺跡。くずれ方は場所ごとに変え、見るたびに変わらないようにする */
  function ruin(x, h, lv) {
    const C = h < 3 ? SEA_C : LAND_C, wet = terrainWet(x), k = lv >= 3 ? x % 3 : 0, q = c => wet ? soak(c) : c, p = stand(x - 6, 14, wet, k ? C.stoneD : '');
    for (let i = 0; i < 26; i++) { const n = noise[x + i + W * 5], m = k === 0 ? (i < 9 || i > 15 ? 3 + n * 6 : n * 3) : 1 + n * 3, u = Math.ceil(m), gx = x - 13 + i, gy = groundY(gx); if (n > .2) { rect(q(i % 5 ? C.stone : C.stoneD), gx, gy - u, 1, u); if (n > .5) rect(q(C.moss), gx, gy - u, 1, 1); } } // がれきは坂に沿わせる
    if (k === 1) for (let i = 0; i < 9; i++) { const m = 12 + Math.round(i * 1.1 + noise[x + i + W * 6] * 5); p(i > 5 ? C.stoneD : C.stone, 2 + i, m, 1, m); if (i % 3 === 0) p(C.moss, 2 + i, m, 1, 2 + i % 4); } if (k === 1) for (const up of [15, 8]) p(C.dark, 6, up, 2, 3);
    if (k === 2) { const m = lv >= 4 ? 19 : 13; for (const a of [0, 10]) { p(C.stone, a, m - a % 4, 4, m - a % 4); p(C.stoneD, a + 2, m - a % 4, 2, m - a % 4); p(C.moss, a, m - a % 4, 3, 1); p(C.moss, a + 3, 7, 1, 4); } p(C.stoneD, 4, 3, 6, 3); }
  }
  const terrainWet = x => groundY(x) > sm.sea + 3;
  /* 海の文明が生まれたばかりのしるし。まだ建物の場所がないので、浅い海の底から決まった順に探す */
  let cairn = null;
  function pile() {
    const v = S.civ; if (!cairn || cairn.v !== v.at) { cairn = { v: v.at, x: -1 }; for (let i = 0; i < 400 && cairn.x < 0; i++) { const x = Math.floor((v.at * .137 + i * .271) % 1 * (W - 40)) + 20, d = groundY(x) - sm.sea; if (d > 14 && d < 60) cairn.x = x; } }
    return cairn.x;
  }
  function towns(v0, v1, dt) {
    lamps.length = 0; const v = town = S.civ || (launch && launch.town), near = x => x > v0 - 20 && x < v1 + 20;
    for (const [x, h, lv] of S.ruins || []) if (near(x) && !(v && v.sites.some(q => Math.abs(q[0] - x) < 28))) ruin(x, h, lv); // 新しい街は遺跡の上に建つ
    if (!v) return; const col = townCol(v), C = v.sea ? SEA_C : LAND_C;
    if (!v.lv && v.sea) { const x = pile(); if (x > 0 && near(x)) { const p = stand(x - 5, 10, true, C.stoneD); p(C.stoneD, 0, 3, 10, 3); p(C.stone, 1, 6, 7, 3); p(C.stoneD, 2, 9, 5, 3); p(col, 3, 11, 3, 2); } }
    v.sites.forEach(([x, h], i) => {
      if (!near(x)) return; if (i >= Sim.homes(v)) { ruin(x, h, Math.floor(i / 3) + 1); return; } // 衰退で空いた建物
      const wet = terrainWet(x), k = Math.min(Math.floor(i / 3) + 1, Math.max(1, v.lv)), L = x - 14; // 早くからある場所ほど古い建物
      if (v.lv >= 5 && i === 0) pad(L, C, wet, v.sea, col, v !== S.civ);
      else if (k === 1) { const f = v.lv >= 3 ? house : hut; f(L, C, wet, col); f(L + 15, C, wet, col); }
      else if (k === 2) field(L + 1, C, wet, v.sea);
      else if (k === 3) { tower(L + 2, C, wet, col); house(L + 15, C, wet, col); }
      else works(L, C, wet, col, dt);
    });
  }
  /* 陸の街は夜に、海の底の街はいつも光る */
  function townLights(nt) {
    if (!lamps.length || (launch && town === launch.town && launch.t > 3)) return; const C = town.sea ? SEA_C : LAND_C, on = q => nt > .3 || (q[4] && town.sea); // 旅立ったあとの街は、明かりが消える
    const lit = lamps.filter(on); if (!lit.length) return;
    /* 明かりは夜の暗さのあとに重ねるので、そのまま描くと手前の生き物まで隠してしまう。別の紙に描き、生き物の形をくり抜いてから重ねる */
    const main = bx; if (glowC.width !== buf.width) glowC.width = buf.width; bx = glowX;
    bx.setTransform(1, 0, 0, 1, 0, 0); bx.clearRect(0, 0, glowC.width, glowC.height); bx.setTransform(1, 0, 0, 1, -seen0, SKY);
    bx.globalAlpha = .1; for (const q of lit) disc(q[0] + q[2] / 2, q[1] + q[3] / 2, 6, C.glow);
    bx.globalAlpha = 1; for (const q of lit) rect(C.light, q[0], q[1], q[2], q[3]);
    bx.globalCompositeOperation = 'destination-out';
    for (const a of actors) { if (!seen(a)) continue; const [x, y, w, h] = box(a); if (lit.some(q => q[0] + q[2] + 7 > x && q[0] - 7 < x + w && q[1] + q[3] + 7 > y && q[1] - 7 < y + h)) drawActor(a, false); }
    bx.globalCompositeOperation = 'source-over'; bx = main; bx.drawImage(glowC, seen0, -SKY);
  }

  /* ---------- 旅立ち ----------
     sim.js では一瞬で終わるので、星の時間とは別に、画面の時間で見せる。その間だけ、消えた街も描きつづける */
  const IGNITE = 1.8, SHOW = 10.5, climb = t => t <= 0 ? 0 : 6 * t + 11 * t * t;
  function depart(tn) {
    if (!tn || !tn.sites.length) return; // 建物のない文明は、お知らせだけにする
    const [x] = tn.sites[0]; launch = { t: 0, x, town: Object.assign({ lv: 5 }, tn), cam: !(view.follow && view.star), px: null, up: 0 };
  }
  function flame(x, y, k) {
    const f = calm ? 1 : .75 + .25 * Math.sin(clock * 31) + .2 * Math.sin(clock * 47), n = Math.round(15 * k * f);
    bx.globalAlpha = .16; disc(x, y + 5 * k, 15 * k, '#ffb347'); bx.globalAlpha = 1;
    for (let i = 0; i < n; i++) { const w = Math.max(1, Math.round(6 * k * (1 - i / n))); rect(i < n * .35 ? '#fff6d0' : i < n * .7 ? '#ffb02e' : '#e4602e', x - w / 2, y + i, w, 1); }
  }
  function drawLaunch(dt) {
    if (!launch) return; const l = launch, tn = l.town, C = tn.sea ? SEA_C : LAND_C, col = townCol(tn), L = l.x - 14, sea = Math.round(sm.sea); l.t += dt;
    for (const [id, at] of [['ignite', .4], ['lift', IGNITE], ['star', 7.2]]) if (passed(l.t, dt, at)) cues.push(id);
    let y = H; if (tn.sea) y = sea + 1; else for (let i = 0; i < 28; i++) y = Math.min(y, groundY(L + i));
    const base = y; l.up = climb(l.t - IGNITE); y -= Math.round(l.up); const shy = !calm && l.t < IGNITE && l.t > .5 ? Math.round(Math.sin(clock * 50) * .6) : 0;
    if (y > -SKY - 50) {
      if (l.t > .4) flame(L + 17, y - 4, l.t < IGNITE ? .8 : 1.8);
      ship((c, dx, up, w, h) => rect(c, L + dx + shy, y - up, w, h), C, col);
      if (!calm && l.t > .4 && Math.random() < dt * 45) { const low = l.up < 40, d = Math.random() < .5 ? -1 : 1; parts.push({ x: L + 15 + Math.random() * 4, y: low ? base - 4 : y + 12, vx: low ? d * (10 + Math.random() * 26) : (Math.random() - .5) * 5, vy: low ? -2 - Math.random() * 6 : 4, g: 0, l: 1.6 + Math.random() * 1.8, c: Math.random() < .5 ? '#e4e2e6' : '#b9b5bf', r: 2 + Math.floor(Math.random() * 3) }); }
    }
    tn.sites.slice(1).filter((q, i) => i % 3 === 1).forEach(([x], i) => { // ほかの街からも、小さな船があとを追う
      const t = l.t - 3 - i * .7; if (t < 0) return; const y = Math.min(sea, groundY(x)) - 6 - Math.round(climb(t)); if (y < -SKY - 20) return;
      flame(x + 2, y, .6); rect('#e9ecf2', x, y - 10, 4, 10); rect('#b9c0d0', x + 3, y - 10, 1, 10); rect(col, x + 1, y - 12, 2, 2); rect(col, x - 1, y - 3, 1, 3); rect(col, x + 4, y - 3, 1, 3);
    });
    const q = l.t - 7.2; if (q > 0 && q < 2.4) { const r = Math.round(6 * Math.sin(q / 2.4 * Math.PI)), sy = Math.max(-SKY + 14, Math.round(l.top || 0) + 14); rect('#fff6d0', L + 17 - r, sy, r * 2 + 1, 1); rect('#fff6d0', L + 17, sy - r, 1, r * 2 + 1); } // 空のむこうで、ひとつ光る
    if (l.t > SHOW) launch = null;
  }
  /* 見のがさないように、旅立ちの場所へカメラを向ける。遊ぶ人がカメラを動かしたら、すぐにやめる。
     画面の下に出るお知らせで発射台が隠れないよう、地面をいつもより上に映す */
  function launchCam(hw, hh, dt) {
    const l = launch; if (!l || !l.cam) return false;
    if (view.drag || view.follow || (l.px !== null && Math.abs(view.x - l.px) > .5) || (l.pz && view.z !== l.pz)) { l.cam = false; return false; }
    const far = Math.abs(l.x - view.x) > view.hw * 1.6; view.x += (l.x - view.x) * (calm || far ? 1 : Math.min(1, dt * 2.5));
    const rest = restY(hh) + hh * .34, sky = hh - SKY, up = calm ? 0 : smooth(l.up, 30, 200) * (1 - smooth(l.t, 8.6, 10.3)); // ロケットを追って見上げ、最後に地上へもどる
    view.y += (rest + (Math.min(rest, sky) - rest) * up - view.y) * (calm || far ? 1 : Math.min(1, dt * 4)); return true;
  }

  /* ---------- 毎フレーム ---------- */
  /* 絵と同じ瞬間に鳴らす音の合図。ui.js が毎フレーム取り出す */
  const cues = [], passed = (t, dt, at) => t >= at && t - dt < at;
  function fx(e) {
    if (e.t === 'meteor') meteor = { t: 0, x: clamp(view.x + (Math.random() - .3) * 260, 300, W - 60) };
    if (e.t === 'erupt') { shake = calm ? 0 : 1.2; for (let i = 0; i < 70; i++) lava(1.6); }
    if (e.t === 'leave') depart(e.town);
    if (e.t === 'flare') flash = Math.max(flash, .35);
  }
  function lava(k) { parts.push({ x: Sim.VOLC + Math.random() * 6 - 3, y: 50, vx: (Math.random() - .5) * 60 * k, vy: -50 - Math.random() * 60 * k, g: 95, l: 1.2 + Math.random(), c: Math.random() < .5 ? '#ffb02e' : '#e4482e' }); }
  function rect(c, x, y, w, h) { bx.fillStyle = c; bx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); }

  function frame(dt) {
    if (!S) return; clock += dt; const e = S.eff, k = Math.min(1, dt * 1.8);
    sm.o2 += (S.o2 - sm.o2) * k; sm.light += (e.light - sm.light) * k; sm.temp += (e.temp - sm.temp) * k; sm.rain += (e.rain - sm.rain) * k; sm.sea += (Sim.seaY(e.sea) - sm.sea) * k;
    day = (day + dt / 70) % 1;
    if ((syncT -= dt) < 0) { syncT = .4; sync(); } if ((bgT -= dt) < 0) { bgT = .35; paintBG(); } else { const [a, b] = V(); if (a < painted[0] || b > painted[1]) paintBG(); }
    moveActors(dt);
    const sea = Math.round(sm.sea), nt = nightness(), erupt = S.shocks.some(q => q.type === 'erupt'), ice = S.shocks.some(q => q.type === 'ice'), [v0, v1] = V(), vw = v1 - v0;
    if (buf.width < vw) buf.width = Math.min(W, Math.ceil(vw * 1.25)); bx.setTransform(1, 0, 0, 1, -v0, SKY); seen0 = v0; seen1 = v1;

    bx.drawImage(sky, v0, 0, vw, H + SKY, v0, -SKY, vw, H + SKY);
    const dim = clamp(sm.light, 0, 1);
    if (nt > .3 && dim > .5) for (const [x, y, p] of stars) if ((p * 9 + clock * .4) % 1 > .12 && p < nt) rect(p > .8 ? '#ffe9a8' : '#cdd6ff', v0 + x, y, 1, 1);
    const an = day * Math.PI * 2, orb = (a, r, c1, c2) => { const x = v0 + vw / 2 - Math.cos(a) * (vw / 2 - 30), y = 165 - Math.sin(a) * 165; if (y > sea + 20) return; bx.globalAlpha = .25 + .75 * dim; disc(x, y, r + 3, c2); disc(x, y, r, c1); bx.globalAlpha = 1; };
    orb(an, Math.round(8 + 4 * sm.light), '#fff3b8', '#ffd36b'); orb(an + Math.PI, 7, '#e9ecf5', '#8d97c4');
    for (const c of clouds) { c.x += c.v * dt; if (c.x > W + 50) c.x = -60; if (c.s % 10 > 2 + sm.rain * 5) continue; const col = sm.light < .6 ? '#5a504e' : nt > .5 ? '#3a4170' : sm.rain > 1.3 ? '#a9b4c2' : '#f2f4ea', cx = Math.round(c.x), cy = Math.round(c.y); for (let i = 0; i < 5; i++) { const w = Math.round(c.w * (.35 + ((c.s >> i) & 3) * .12)), hh = 3 + ((c.s + i * 5) % 4); rect(col, cx + i * c.w / 6, cy - hh + 3, w, hh); } }
    bx.drawImage(gnd, v0, 0, vw, H, v0, 0, vw, H);
    if (sm.temp > -1) for (let x = v0 - v0 % 5; x < v1; x += 5) if (terrain[x] > sea && zmap[x] < 4) { const q = Math.sin(x * .2 + clock * 1.6); if (q > .3) rect('#d8f3ee', x + Math.sin(clock + x) * 2, sea + (q > .8 ? 1 : 0), 3, 1); }

    /* 熱水噴出孔 */
    for (const vx of [48, 125, 195]) { const vy = terrain[vx]; if (vy < sea) continue; for (let i = 0; i < 9; i++) rect(i > 6 ? '#e4602e' : i % 2 ? '#3a2f3b' : '#51414a', vx - 3 + (i >> 2), vy - i, 7 - (i >> 1), 1); if (Math.random() < dt * (2 + 5 * e.volc)) parts.push({ x: vx + Math.random() * 3, y: vy - 9, vx: 0, vy: -9 - Math.random() * 8, w: 1, g: 0, l: 3 + Math.random() * 3, c: Math.random() < .3 ? '#ffb45e' : '#7d8794', sea: 1 }); }
    if (Math.random() < dt * (1 + 9 * e.volc)) parts.push({ x: Sim.VOLC + Math.random() * 5, y: 48, vx: 3 + Math.random() * 5, vy: -7 - Math.random() * 7, w: 1, g: 0, l: 2 + Math.random() * 3, c: erupt ? '#3d3436' : '#8d8583', r: erupt ? 5 : 2 + Math.floor(Math.random() * 2) });
    if (erupt) { if (Math.random() < dt * 40) lava(1); rect('#ff8a2e', Sim.VOLC - 6, 51, 13, 2); for (let x = Sim.VOLC - 8; x > Sim.VOLC - 130; x--) if ((x + Math.floor(clock * 7)) % 5 < 3) rect('#f2622e', x, terrain[x] - 1, 1, 3); }

    for (const a of actors) drawActor(a, true);
    towns(v0, v1, dt); // 木に隠れず、生き物はその前を歩けるように、植物と動物のあいだに描く
    for (const a of actors) drawActor(a, false);

    for (let i = parts.length - 1; i >= 0; i--) { const p = parts[i]; p.l -= dt; p.vy += p.g * dt; p.x += (p.vx + (p.w ? Math.sin(clock * 3 + i) * 3 : 0)) * dt; p.y += p.vy * dt; if (p.l <= 0 || (p.sea && p.y < sea)) { parts.splice(i, 1); continue; } rect(p.c, p.x, p.y, p.r || 1, p.r || 1); }
    if (parts.length > 500) parts.splice(0, parts.length - 500);

    const rn = Math.floor(clamp(sm.rain - .55, 0, 1.6) * 60 * (.5 + .5 * Math.sin(clock * .11)) + (ice ? 60 : 0)), snowy = sm.temp < 3;
    for (let i = 0; i < rn * 2.3; i++) {
      const x0 = Math.floor(v0 + (((i * 97.3 + clock * 18 - v0) % vw) + vw) % vw), h = zmap[clamp(x0, 0, W - 1)] || 0, sn = snowy || h === 9 || (h === 8 && sm.temp < 14), y = (i * 53.7 + clock * (sn ? 14 : 130) * (1 + (i % 5) * .1)) % (200 + SKY) - SKY, lim = Math.min(sea, groundY(x0));
      if ((h === 7 && sm.rain < 1.5 && !snowy) || (h === 6 && i % 2)) continue; if (y < lim) rect(sn ? '#f4f8fa' : '#a8cfe0', x0, y, 1, sn ? 1 : 3);
    }
    if (!snowy) for (let i = 0; i < 42; i++) { const x = Math.floor(Sim.SX * 2015 + (i * 61.7 + clock * (22 + i % 7 * 5)) % (420 * Sim.SX)); if (x > v0 && x < v1 && zmap[x] === 7) rect('#f0cf90', x, groundY(x) - 2 - (i * 7) % 26 + Math.sin(clock * 2 + i) * 2, 2, 1); } // 砂ぼこり
    if (nt > .05 || sm.light < .7) { bx.globalAlpha = clamp(nt * .3 + (1 - dim) * .35, 0, .6); rect('#0a0d2a', v0, -SKY, vw, H + SKY); bx.globalAlpha = 1; }
    townLights(nt);
    for (const a of actors) {
      if (!seen(a)) continue; const g = a.sp.g, [x, y, w, h] = box(a);
      if (a.h === 0 && g.kind !== PHOTO && a.a > .6 && (g.seed % 3 || g.cx < .2)) { if (Math.sin(clock * 2 + a.t) > -.3) { rect('hsl(' + g.hue2 + ' 90% 75%)', x + w * (a.dir > 0 ? .7 : .3), y + h * .45, 1, 1); if (w > 14) rect('hsl(' + g.hue2 + ' 90% 75%)', x + w * .45, y + h * .5, 1, 1); } }
      if (Sim.isMind(g) && a.h >= 3 && nt > .3) handLight(a, x, y, w, h);
    }
    drawLaunch(dt);
    if (meteor) { meteor.t += dt / 1.1; const t = meteor.t, x = meteor.x - 260 * (1 - t), y = -SKY - 30 + (Math.min(sea, groundY(meteor.x)) + SKY + 30) * t; for (let i = 0; i < 16; i++) disc(x - i * 5, y - i * 3.3, Math.max(1, 6 - i * .35), i < 2 ? '#fff6d0' : i < 6 ? '#ffb02e' : '#c8482e'); if (t >= 1) { cues.push('impact'); flash = calm ? .3 : 1; shake = calm ? 0 : 1.8; burst(x, y, '#ffb02e', 60); for (let i = 0; i < 40; i++) parts.push({ x, y, vx: (Math.random() - .5) * 60, vy: -20 - Math.random() * 40, g: 6, l: 3 + Math.random() * 2, c: '#54484a', r: 4 }); meteor = null; } }
    if (flash > 0) { bx.globalAlpha = Math.min(.9, flash); rect('#fff4d8', v0, -SKY, vw, H + SKY); bx.globalAlpha = 1; flash -= dt * .9; }
    if (S.shocks.some(q => q.type === 'flare')) { const c = ['#5ef2b8', '#8f7bff', '#f27bd0']; for (let x = v0; x < v1; x += 3) { const y = 22 + Math.sin(x * .02 + clock * .5) * 10 + Math.sin(x * .05 - clock) * 5; bx.globalAlpha = .28; rect(c[Math.floor(x / 90) % 3 | 0], x, y, 2, 16 + 8 * Math.sin(x * .09 + clock)); } bx.globalAlpha = 1; }
    shake = Math.max(0, shake - dt);
  }
  /* 夜に手に持つ明かり。文明の段階が進むと、たいまつ → ランプ → ランタン → 白いライトに変わる */
  function handLight(a, x, y, w, h) {
    const lv = Sim.civLv(S, a.sp.g), p = a.spr.hand || [w * .72, h * .4], lx = Math.round(a.dir > 0 ? x + p[0] : x + w - 1 - p[0]), ly = Math.round(y + p[1]), q = Math.floor(clock * 8 + a.off * 9) % 3, glow = (gx, gy, r, c) => { bx.globalAlpha = .16; disc(gx, gy, r, c); bx.globalAlpha = 1; };
    if (lv < 2) { const fx = lx + a.dir * 3, fy = ly - 5; glow(fx, fy, 11 + q, '#ffb347'); rect('#5a3a28', fx, fy + 1, 1, 6); rect('#ff7a2e', fx - 1, fy - 1, 3, 3); rect('#ffe08a', fx, fy - 1 - (q > 0), 1, 3); }
    else if (lv === 2) { glow(lx, ly + 1, 9 + (q > 0), '#ffb347'); rect('#a5643c', lx - 1, ly + 2, 4, 2); rect('#ff9a3e', lx, ly, 2, 2); rect('#ffe08a', lx, ly - (q > 1), 1, 2); }
    else if (lv < 5) { const c = lv > 3 ? '#fff0b8' : '#ffd87a'; glow(lx, ly + 4, lv > 3 ? 16 : 13, c); rect('#3a3044', lx - 1, ly + 1, 3, 1); rect(c, lx - 1, ly + 2, 3, 3); rect('#3a3044', lx - 1, ly + 5, 3, 1); }
    else { glow(lx + a.dir * 9, ly + 1, 9, '#dff4ff'); glow(lx + a.dir * 3, ly, 5, '#dff4ff'); rect('#ffffff', lx + a.dir, ly - 1, 2, 2); }
  }
  function disc(x, y, r, c) { bx.fillStyle = c; x = Math.round(x); y = Math.round(y); for (let i = -Math.floor(r); i <= r; i++) { const w = Math.floor(Math.sqrt(r * r - i * i)); bx.fillRect(x - w, y + i, w * 2 + 1, 1); } }

  /* ---------- カメラ ---------- */
  const minZ = c => Math.max(1, c.width / W, c.height / H), homeZ = c => Math.max(minZ(c), c.height / 245);
  /* 地面が画面の上から8割ほどの所に来る高さ */
  const landY = (ground, hh) => ground - hh * .6;
  /* 山のふもとまで映るように、見えている陸でいちばん低い地面に合わせる */
  function restY(hh) { let g = 0; for (let x = Math.floor(view.x - view.hw * .8); x <= view.x + view.hw * .8; x += 8) g = Math.max(g, Math.min(156, groundY(x))); const l = landY(g, hh); return l + (206 - l) * smooth(groundY(view.x), 160, 262); }
  function fitCam(c) { const m = minZ(c), z = Math.max(m, view.z); view.z = clamp(z, m, m + 6); const w = c.width / view.z / 2, h = c.height / view.z / 2; view.x = clamp(view.x, w, W - w); view.y = clamp(view.y, h - SKY, H - h); view.hw = w; return [w, h]; }
  function present(cv, dt) {
    if (!view.follow && !view.auto) view.star = null;
    const led = launchCam(cv.width / view.z / 2, cv.height / view.z / 2, dt); if (led) view.star = null;
    if (!led && (view.follow || view.auto) && !view.drag) {
      if (view.auto) { view.autoT -= dt; if (!view.star || view.star.out || view.autoT < 0) { const live = actors.filter(a => !a.out), best = live.filter(a => a.sp.id === view.want), an = live.filter(a => a.sp.g.kind === HETERO && a.sp.g.cx > .22), busy = an.filter(a => a.prey || (a.act && a.act.k === 'meat')), l = best.length ? best : busy.length && Math.random() < .7 ? busy : an.length ? an : live; view.star = l[Math.floor(Math.random() * l.length)]; view.want = 0; view.autoT = 18; view.z = homeZ(cv) * 1.5; } }
      else if (!view.star || view.star.out || view.star.sp.id !== view.sel) view.star = actors.find(a => a.sp.id === view.sel && !a.out);
      if (view.star) { const b = box(view.star), q = Math.abs(b[0] - view.x) > view.hw * 1.6 ? 1 : Math.min(1, dt * 1.8); view.x += (b[0] + b[2] / 2 - view.x) * q; const g = groundY(b[0] + b[2] / 2), my = b[1] + b[3] / 2; view.y += ((g < sm.sea ? Math.min(my, landY(g, cv.height / view.z / 2)) : my) - view.y) * q; }
    }
    if (view.autoY && !view.star && !led) view.y += (restY(cv.height / view.z / 2) - view.y) * Math.min(1, dt * 4);
    const [hw, hh] = fitCam(cv); if (led) { launch.px = view.x; launch.pz = view.z; launch.top = view.y - hh; } const z = view.z, c = cv.getContext('2d'); c.imageSmoothingEnabled = false;
    const j = shake > 0 ? Math.round(Math.sin(clock * 60) * 2 * Math.min(1, shake)) * z : 0;
    const ox = Math.round((hw - view.x) * z) + j, oy = Math.round((hh - view.y) * z);
    { const a = Math.max(0, Math.floor(view.x - hw) - 3), b = Math.min(W, Math.ceil(view.x + hw) + 3); if (a < seen0 || b > seen1) frame(0); // カメラが大きく動いて、まだ描いていない所が見えるとき
      c.fillStyle = '#14182b'; c.fillRect(0, 0, cv.width, cv.height); c.drawImage(buf, a - seen0, 0, b - a, H + SKY, ox + a * z, oy - SKY * z, (b - a) * z, (H + SKY) * z); }
    if (view.sel) { c.fillStyle = '#ffe08a'; for (const a of actors) if (a.sp.id === view.sel && a.a > .5) { let [x, y, w, h] = box(a); x = Math.round(ox + (x - 1) * z); y = Math.round(oy + (y - 1) * z); w = Math.round((w + 2) * z); h = Math.round((h + 2) * z); const l = Math.round(2 * z), t = Math.max(1, Math.floor(z / 2)); for (const [px, py, dx, dy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]]) { c.fillRect(px, py, l * dx, t * dy); c.fillRect(px, py, t * dx, l * dy); } } }
    view.ox = ox; view.oy = oy;
  }
  function hit(px, py) {
    const x = (px - view.ox) / view.z, y = (py - view.oy) / view.z; let b = null, bd = 1e9;
    for (const a of actors) { if (a.out) continue; const q = box(a), dx = Math.max(q[0] - x, 0, x - q[0] - q[2]), dy = Math.max(q[1] - y, 0, y - q[1] - q[3]), d = Math.hypot(dx, dy) * 100 + Math.hypot(q[0] + q[2] / 2 - x, q[1] + q[3] / 2 - y) + (a.sp.g.kind === PHOTO ? 25 : 0); if (d < bd) { bd = d; b = a; } }
    return b && bd < 700 ? b : null;
  }
  window.World = { cues, SOIL, frame, present, setState, fx, view, hit, minZ, homeZ, actors };
})();
