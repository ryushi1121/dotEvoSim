/* 遺伝子 → ドット絵。小さな格子に形を打ち、陰影と輪郭をつけて 4 コマのアニメにする */
(function () {
  'use strict';
  const { CHEMO, PHOTO, HETERO, clamp } = Sim;
  const OUT = 1, DARK = 2, BASE = 3, LITE = 4, BELLY = 5, ACC = 6, ACCD = 7, WHITE = 8, BLACK = 9, GLOW = 10, WOOD = 11, FAR = 12, CLOTH = 13, CLOTHD = 14, TRIM = 15, METAL = 16, METALD = 17, GLASS = 18;

  class Grid {
    constructor(w, h) { this.w = Math.ceil(w); this.h = Math.ceil(h); this.d = new Uint8Array(this.w * this.h); }
    set(x, y, c) { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.d[y * this.w + x] = c; }
    get(x, y) { return x < 0 || y < 0 || x >= this.w || y >= this.h ? 0 : this.d[y * this.w + x]; }
    disc(cx, cy, rx, ry, c) {
      rx = Math.max(rx, .5); ry = Math.max(ry, .5);
      for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
        const a = (x - cx) / (rx + .2), b = (y - cy) / (ry + .2); if (a * a + b * b <= 1) this.set(x, y, c);
      }
    }
    line(x0, y0, x1, y1, r0, r1, c) {
      const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 1.5));
      for (let i = 0; i <= n; i++) { const t = i / n, r = r0 + (r1 - r0) * t, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t; r < .8 ? this.set(x, y, c) : this.disc(x, y, r, r, c); }
    }
    tri(ax, ay, bx, by, cx, cy, c) {
      const x0 = Math.floor(Math.min(ax, bx, cx)), x1 = Math.ceil(Math.max(ax, bx, cx)), y0 = Math.floor(Math.min(ay, by, cy)), y1 = Math.ceil(Math.max(ay, by, cy));
      const e = (px, py, qx, qy, x, y) => (qx - px) * (y - py) - (qy - py) * (x - px);
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const a = e(ax, ay, bx, by, x, y), b = e(bx, by, cx, cy, x, y), d = e(cx, cy, ax, ay, x, y);
        if ((a >= 0 && b >= 0 && d >= 0) || (a <= 0 && b <= 0 && d <= 0)) this.set(x, y, c);
      }
    }
  }

  const hsl = (h, s, l) => 'hsl(' + ((h % 360) + 360) % 360 + ' ' + s + '% ' + l + '%)';
  /* 文明の段階ごとの服の色 [布, 布の影, 飾り]。都市の染めた布だけは、体の色に埋もれないように反対の色で染める */
  const DYE = [null, ['#8f6540', '#5f3f28', '#e0cfa0'], ['#dccb9c', '#a8925f', '#b5643c'], null, ['#44679c', '#2b4066', '#e0a03c'], ['#eef1f6', '#a3aec2', '#ff7a3a']];
  function palette(g, lv) {
    let h = g.hue, h2 = g.hue2, s = 44;
    if (g.kind === PHOTO) { h = g.hab < 2.6 ? [130, 95, 160, 20, 75][Math.floor(g.hue / 72) % 5] : 72 + (g.hue / 360) * 52; h2 = g.hue2; }
    if (g.kind === CHEMO) { h = 20 + g.hue / 9; s = 70; }
    if (g.c === 'mamm') { h = [26, 34, 18, 215, 40, 12][Math.floor(g.hue / 60) % 6]; s = g.hab < 2.65 ? 24 : 34; if (g.hab < 2.65) h = 215; }
    if (g.c === 'amph') h = 70 + g.hue / 4; if (g.c === 'rept' && g.hab > 2.65) h = 40 + g.hue / 3.2; if (g.c === 'arth' && g.hab > 1.5) h = 350 + g.hue / 8;
    let dl = 0; const land = g.hab > 2.65 && g.cx > .3, cold = g.topt < 4, sand = g.dry > .75;
    if (land && g.kind === HETERO) { // すむ土地にとけこむ色
      if (cold) { s *= .4; dl = 24; } else if (sand) { h = 26 + (g.hue / 360) * 22; s = 46; dl = 9; }
      else if (g.dry > .42 && (g.c === 'mamm' || g.c === 'rept' || g.c === 'insc')) { h = 28 + (g.hue / 360) * 34; dl = 4; }
    }
    if (g.kind === PHOTO && land) { if (g.dry > .78) { h = 105 + g.hue / 12; s = 34; } else if (g.dry > .42) h = 62 + g.hue / 14; else if (g.dry < .15) h = 95 + g.hue / 10; if (cold) { h = 150; s = 26; } }
    const p = [];
    p[OUT] = hsl(h + 25, 40, 13); p[DARK] = hsl(h + 16, s, 31 + dl); p[BASE] = hsl(h, s, 47 + dl); p[LITE] = g.kind === PHOTO && cold ? '#eef3f5' : hsl(h - 14, s + 10, Math.min(94, 66 + dl));
    p[BELLY] = hsl(h - 20, dl > 20 ? 12 : 45, dl > 20 ? 92 : 80); p[ACC] = hsl(h2, 66, 58); p[ACCD] = hsl(h2 + 14, 55, 38); p[WHITE] = '#f6f2df'; p[BLACK] = '#15121f';
    p[GLOW] = hsl(h2, 90, 78); p[WOOD] = hsl(24 + h2 / 24, 34, 29); p[FAR] = hsl(h + 20, s - 10, 25);
    if (Sim.isInk(g)) { // インクリング: あざやかなインクの色の髪と、明るい肌
      p[OUT] = '#1d1730'; p[BASE] = hsl(24, 62, 73); p[LITE] = hsl(30, 80, 84); p[DARK] = hsl(16, 45, 57); p[ACC] = hsl(h2, 92, 58); p[ACCD] = hsl(h2 + 10, 85, 40); p[GLOW] = hsl(h2 - 12, 100, 78); p[FAR] = '#3b3854'; p[BELLY] = '#e9ecf2';
    }
    const d = DYE[lv] || [hsl(h + 180, 52, 48), hsl(h + 190, 48, 32), '#f2cf5b']; p[CLOTH] = d[0]; p[CLOTHD] = d[1]; p[TRIM] = d[2]; p[METAL] = '#c3ccd8'; p[METALD] = '#6b7587'; p[GLASS] = '#8fe3f5';
    return p;
  }

  function finish(gr, opt) {
    const o = new Uint8Array(gr.d), W = gr.w, H = gr.h;
    if (opt.shade) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (gr.get(x, y) === BASE) {
      if (!gr.get(x, y - 1)) o[y * W + x] = LITE; else if (!gr.get(x, y + 1) || !gr.get(x, y + 2)) o[y * W + x] = opt.belly ? BELLY : DARK;
      else if (!gr.get(x - 1, y)) o[y * W + x] = DARK;
    }
    if (opt.outline) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (!gr.get(x, y) && (gr.get(x - 1, y) || gr.get(x + 1, y) || gr.get(x, y - 1) || gr.get(x, y + 1))) o[y * W + x] = OUT;
    gr.d = o;
    return gr;
  }

  const lenOf = g => Math.round((g.c === 'dino' ? 11 : 8) + Math.pow(g.size, 1.5) * (g.c === 'dino' || g.c === 'mamm' && g.hab < 2.65 ? 40 : 33));
  const rng = seed => { let a = seed | 0 || 1; return () => { a ^= a << 13; a ^= a >>> 17; a ^= a << 5; return (a >>> 0) / 4294967296; }; };

  function microbe(g, f) {
    const r = 1 + g.cx * 7 + g.size * 3, w = r * 2 + 8, gr = new Grid(w, r * 2 + 5), cx = w - r - 2, cy = gr.h / 2, big = g.cx > .1;
    const long = g.seed % 3 === 0 ? 1.5 : 1;
    gr.disc(cx - (long - 1) * r, cy, r * long, r * (long > 1 ? .75 : 1), BASE);
    if (g.kind === PHOTO) { gr.set(cx - 1, cy, ACC); if (big) gr.set(cx + 1, cy - 1, ACC); }
    if (g.kind === HETERO || big) { const n = 3 + Math.round(g.cx * 10); for (let i = 1; i <= n; i++) gr.set(cx - r * long - (long - 1) * r - i, cy + Math.round(Math.sin(i * 1.4 + f * Math.PI / 2)), DARK); }
    if (big) { gr.set(cx, cy, BLACK); if (r > 2.2) gr.set(cx + 1, cy, WHITE); }
    if (g.diet > .5 && g.cx > .1) gr.set(cx + r, cy, ACC);
    return finish(gr, { shade: r > 1.6, outline: r > 2 });
  }

  function jelly(g, f, L) {
    const r = Math.max(3, L * .32), n = 3 + Math.floor(g.legs * 4), pul = f % 2 ? .6 : 0, gr = new Grid(r * 2 + 6, r * 1.3 + L * .75 + 5), cx = gr.w / 2, cy = r + 2;
    gr.disc(cx, cy, r + pul, r * .85 - pul, BASE);
    for (let x = 0; x < gr.w; x++) for (let y = Math.round(cy + 1.5); y < gr.h; y++) gr.set(x, y, 0);
    for (let i = 0; i < n; i++) {
      const x = cx - r * .75 + (i / (n - 1)) * r * 1.5, len = L * (.35 + .3 * ((i * 7 + g.seed) % 5) / 5);
      for (let k = 1; k < len; k++) gr.set(x + Math.sin(k * .5 + f * Math.PI / 2 + i) * 1.1, cy + k, i % 2 ? ACC : ACCD);
    }
    gr.disc(cx, cy - r * .3, r * .35, r * .25, ACC);
    if (g.sense > .15) { gr.set(cx + r * .5, cy, BLACK); gr.set(cx - r * .2, cy, BLACK); }
    return finish(gr, { shade: true, outline: true });
  }

  function shell(g, f, L) {
    const r = Math.max(3, L * .33), gr = new Grid(L * 1.25 + 6, r * 2 + 6), cx = r + 3, cy = r + 2, land = g.hab > 2.65;
    const hx = cx + r * 1.25, hy = cy + r * .55;
    if (land) gr.line(cx - r, cy + r, hx + 1, cy + r, 1, 1, BELLY);
    else for (let i = 0; i < 4; i++) gr.line(hx, hy, hx + r * .8, hy - 1.5 + i * 1.3 + Math.sin(f * Math.PI / 2 + i), .5, .5, i % 2 ? BELLY : ACCD);
    gr.disc(hx - r * .3, hy, r * .5, r * .42, BELLY);
    gr.disc(cx, cy, r, r, BASE);
    for (let a = 0; a < 15; a += .12) { const q = r * (1 - a / 15.5); gr.set(cx + Math.cos(-a) * q * .82, cy + Math.sin(-a) * q * .82, a % 1 < .5 ? DARK : ACC); }
    if (g.crest > .55) for (let i = 0; i < 5; i++) { const a = Math.PI + i * .75; gr.set(cx + Math.cos(a) * (r + 1), cy + Math.sin(a) * (r + 1), ACC); }
    if (land) gr.line(hx, hy - 1, hx + 1, hy - r * .8, .5, .5, BELLY);
    gr.set(hx, hy - 1, BLACK);
    return finish(gr, { shade: true, outline: true });
  }

  function decorate(gr, g, rnd, x0, x1) {
    const m = g.pat < .35 ? 0 : g.pat < .65 ? 1 : 2; if (!m) return;
    const per = 3 + Math.floor(rnd() * 3), src = new Uint8Array(gr.d);
    for (let y = 0; y < gr.h; y++) for (let x = Math.floor(x0); x < x1; x++) if (src[y * gr.w + x] === BASE && gr.get(x, y - 1) && gr.get(x, y + 1)) {
      if (m === 1 ? (x + (y >> 1)) % per === 0 : (x * 7 + y * 13 + (g.seed % 11)) % (per * 4) === 0) gr.set(x, y, m === 1 ? DARK : ACC);
    }
  }

  function head(gr, g, x, y, r) {
    gr.disc(x, y, r, r * .85, BASE);
    const m = g.c === 'mamm' && g.hab > 2.65, amp = g.c === 'amph';
    if (m) { // 耳と鼻先
      const mind = Sim.isMind(g), e = mind ? 0 : Math.max(1, r * (.5 + g.crest * .7));
      if (mind) { gr.disc(x, y - r * .2, r * 1.05, r, BASE); gr.disc(x + r * .5, y + r * .25, r * .6, r * .5, BELLY); gr.set(x + r * .4, y - r * .25, BLACK); return; } gr.line(x - r * .3, y - r * .6, x - r * .55, y - r * .7 - e, Math.max(.5, r * .28), .5, BASE); if (r > 2) gr.line(x + r * .15, y - r * .6, x + r * .1, y - r * .7 - e, .5, .5, DARK);
      gr.line(x, y + r * .2, x + r * (g.size > .6 ? 1.6 : 1.1), y + r * .4, r * .5, Math.max(.5, r * .35), BASE); gr.set(x + r * (g.size > .6 ? 1.6 : 1.1) + 1, y + r * .3, BLACK);
      if (g.size > .6 && g.diet < .5) { gr.line(x + r * .9, y + r * .7, x + r * 1.9, y + r * .2, .5, .5, WHITE); if (g.neck < .45) gr.line(x + r * 1.5, y + r * .4, x + r * 1.7, y + r * 2.4, Math.max(.5, r * .25), .5, BASE); }
      if (g.crest > .75 && g.diet < .5 && g.size > .25 && r > 1.8) { gr.line(x - r * .2, y - r, x - r * .6, y - r * 2.6, .5, .5, WHITE); gr.line(x - r * .4, y - r * 1.8, x + r * .3, y - r * 2.3, .5, .5, WHITE); }
      gr.set(x + r * .3, y - r * .2, BLACK); return;
    }
    if (amp) { gr.line(x, y + r * .1, x + r * .8, y + r * .2, r * .7, r * .5, BASE); gr.disc(x + r * .2, y - r * .8, Math.max(.5, r * .3), Math.max(.5, r * .3), WHITE); gr.set(x + r * .2 + (r > 2 ? 1 : 0), y - r * .8, BLACK); return; }
    const sn = r * (g.diet > .5 ? 1.35 : .9);
    gr.line(x, y + r * .15, x + sn, y + r * .3, r * .6, Math.max(.5, r * .38), BASE);
    if (r > 2) { for (let i = 0; i < sn; i++) gr.set(x + i + 1, y + r * .5, g.diet > .5 ? (i % 2 ? WHITE : BLACK) : DARK); }
    if (g.crest > .6 && r > 1.5) { gr.line(x - r * .3, y - r * .7, x - r * (1.1), y - r * (1.2 + g.crest), 1, .5, ACC); }
    else if (g.armor > .55 && r > 1.5) gr.line(x + r * .4, y - r * .5, x + r * 1.1, y - r * 1.7, 1, .5, WHITE);
    if (g.sense > .12) { if (r > 2.4) { gr.set(x + r * .25, y - r * .3, WHITE); gr.set(x + r * .25 + 1, y - r * .3, BLACK); if (g.sense > .65 && r > 3.4) { gr.set(x + r * .25, y - r * .3 - 1, WHITE); gr.set(x + r * .25 + 1, y - r * .3 - 1, BLACK); } } else gr.set(x + r * .3, y - r * .2, BLACK); }
  }

  function fish(g, f, L) {
    const rnd = rng(g.seed), sw = Math.sin(f * Math.PI / 2), R = L * (.12 + .11 * g.bulk), nk = g.c === 'rept' && g.neck > .55 ? L * .34 : 0, whale = g.c === 'mamm';
    const worm = g.c === 'worm'; const r = worm ? Math.max(1, L * .07) : Math.max(1.3, R);
    const gr = new Grid(L * 1.35 + nk + 8, r * 2 + L * .55 + 8), cy = gr.h * .55, x0 = L * .3 + 4, x1 = x0 + L * .72, N = Math.ceil(L);
    const sy = t => Math.sin(t * (worm ? 8 : 3.4) - f * Math.PI / 2) * (worm ? 1.8 : .9) * (1 - t * .75);
    if (!worm) {
      const tl = L * (.12 + .16 * g.tail), hgt = r * (.8 + .5 * g.loco) * (1 - .25 * Math.abs(sw)), ty = cy + sy(0);
      if (whale) { gr.line(x0 + 2, ty, x0 - tl * .6, ty + sw, r * .3, .8, BASE); gr.line(x0 - tl * .6, ty + sw, x0 - tl * 1.2, ty - r * .5 + sw * 2, .9, .5, DARK); gr.line(x0 - tl * .6, ty + sw, x0 - tl * 1.2, ty + r * .3 + sw * 2, .9, .5, DARK); }
      else { gr.tri(x0 + 2, ty, x0 - tl, ty - hgt, x0 - tl * .35, ty, ACC); gr.tri(x0 + 2, ty, x0 - tl, ty + hgt, x0 - tl * .35, ty, ACCD); }
      const dx = x0 + L * (.28 + .1 * g.crest), dh = r + L * (.05 + .16 * g.crest);
      if (!nk && !(whale && g.size > .6)) gr.tri(dx, cy - r * .5, dx + L * .22, cy - r * .6, dx - L * .04, cy - (whale ? r + L * .07 : dh), whale ? DARK : ACC);
      if (g.c === 'rept') for (const q of [.25, .6]) gr.line(x0 + L * q, cy + r * .5, x0 + L * q - L * .1, cy + r + L * .1 + sw, r * .32, .5, FAR);
    }
    for (let i = 0; i <= N; i++) {
      const t = i / N, prof = worm ? .8 + .2 * Math.sin(t * N * 1.2) : Math.pow(Math.sin(Math.PI * (.08 + t * .8)), .7) * (.35 + .75 * t);
      gr.disc(x0 + t * (x1 - x0), cy + sy(t), 1, Math.max(.7, r * prof), BASE);
    }
    let hx = x1, hy = cy + sy(1);
    if (nk) { gr.line(x1 - 2, cy, x1 + nk, cy - nk * .55, r * .45, r * .3, BASE); hx = x1 + nk; hy = cy - nk * .55; }
    decorate(gr, g, rnd, x0 + 2, x1 - r * .6);
    head(gr, g, hx, hy, Math.max(1, nk ? r * .5 : r * .72));
    if (g.armor > .28) for (let x = x0 + 2; x < x1 - 1; x += 3) for (let y = 0; y < gr.h; y++) if (gr.get(x, y) === BASE && !gr.get(x, y - 1)) { gr.set(x, y - 1, ACC); gr.set(x + 1, y, ACC); if (g.armor > .55) gr.set(x, y - 2, WHITE); break; }
    if (!worm) gr.line(x0 + L * .5, cy + r * .3, x0 + L * .36, cy + r * .75 + sw * 1.5, Math.max(.6, r * .28), .5, ACC);
    return finish(gr, { shade: true, belly: true, outline: true });
  }

  /* ---------- 文明の段階(lv)に合わせた服と道具 ----------
   * 1 集落: 毛皮と石おの / 2 農耕: 麻の服とくわ / 3 都市: 染めた服と本 / 4 工業: 作業着とスパナ / 5 宇宙: 宇宙服と端末 */
  const HAT = r => Math.ceil(r * 1.3 + 3); // 帽子が絵の上にはみ出さないための余白
  /* 体つきによらず着せられるよう、体の色の点だけを布に塗り替える */
  function drape(gr, lv, x0, x1, y0, y1, skin = [BASE, DARK, BELLY, LITE]) {
    if (!lv) return; y0 = Math.round(y0); y1 = Math.round(y1);
    for (let y = y0; y <= y1; y++) for (let x = Math.floor(x0); x <= x1; x++) if (skin.includes(gr.get(x, y))) gr.set(x, y, y === y0 ? TRIM : lv === 1 && (x + y) % 4 === 0 || y === y1 ? CLOTHD : CLOTH);
  }
  function hat(gr, lv, x, y, r, rx = r * 1.7, ry = r * 1.6) { // x, y は頭の中心
    if (!lv) return; const t = y - r * .75;
    if (lv === 1) { gr.line(x - r, t + 1, x + r * .9, t + 1, .5, .5, TRIM); gr.line(x - r * .8, t, x - r * 1.3, t - r - 1, .5, .5, WHITE); } // 羽かざり
    if (lv === 2) { gr.tri(x - r * 1.1, t, x + r * 1.1, t, x, t - r * 1.1 - 1, CLOTH); gr.line(x - r * 1.7, t, x + r * 1.7, t, .5, .5, CLOTHD); }
    if (lv === 3) { gr.disc(x - r * .2, t - r * .2, r * 1.1, Math.max(1, r * .5), CLOTH); gr.line(x - r, t + 1, x + r * .9, t + 1, .5, .5, TRIM); }
    if (lv === 4) { for (let i = 0; i <= Math.max(2, r * .8); i++) gr.line(x - r * .9, t - i, x + r * .7, t - i, .5, .5, i ? CLOTH : TRIM); gr.line(x + r * .7, t, x + r * 1.6, t, .5, .5, CLOTHD); }
    if (lv === 5) { // 透明なヘルメット。顔が見えるよう、空いている点だけを塗る
      for (let b = Math.floor(y - ry - 1); b <= y + ry + 1; b++) for (let a = Math.floor(x - rx - 1); a <= x + rx + 1; a++) { const d = Math.hypot((a - x) / rx, (b - y) / ry), e = Math.hypot((a - x) / (rx + 1), (b - y) / (ry + 1)); if (e <= 1 && !gr.get(a, b)) gr.set(a, b, d > 1 ? CLOTH : GLASS); }
      gr.set(x + rx * .45, y - ry * .6, WHITE); gr.set(x + rx * .45 + 1, y - ry * .6 + 1, WHITE);
    }
  }
  function walker(g, f, L, lv) { // f が 4, 5 のときは頭を下げて食べる絵
    const eat = f > 3 ? f - 3 : 0; f = eat ? 0 : f; const rnd = rng(g.seed), ph = f * Math.PI / 2, mind = Sim.isMind(g), flyer = g.fly > .4;
    const bug = g.c === 'insc', snake = g.c === 'rept' && !flyer && g.legs < .2 && g.armor <= .4, low = g.c === 'amph' || g.c === 'rept', fur = g.c === 'mamm';
    const biped = mind || (flyer && !bug) || (g.c === 'dino' && (g.diet > .5 || (g.neck < .5 && g.armor <= .35 && g.size < .6)));
    const r = Math.max(1.4, L * (.12 + .09 * g.bulk)), ll = snake ? 0 : Math.max(2, L * (.12 + .13 * g.legs + .1 * g.loco) * (low ? .55 : g.c === 'dino' ? 1.15 : bug ? .8 : 1));
    const nk = L * (.06 + (g.c === 'dino' && g.diet < .5 ? .75 : fur ? .3 : .16) * Math.pow(g.neck, 2)) * (bug || low ? .2 : 1), pad = (flyer ? L * .35 : L * .12) + (mind && lv ? HAT(r) + 2 : 0);
    const gr = new Grid(L * 1.7 + 8, r * 2 + ll + nk + pad + 9), foot = gr.h - 3, cy = foot - ll - r * .85, hip = gr.w * .4, sh = hip + L * (mind ? .1 : .36);
    if (mind) {
      const top = foot - ll - L * .42, x = gr.w * .45;
      for (const [q, c] of [[0, FAR], [Math.PI, BASE]]) { const fx = x + Math.sin(ph + q) * ll * .4; gr.line(x, foot - ll, fx, foot, 1, 1, lv > 3 ? (c === FAR ? FAR : CLOTHD) : c); if (lv > 2) gr.line(fx - .5, foot, fx + 1.5, foot, .5, .5, lv > 4 ? METALD : WOOD); }
      gr.line(x - 1, foot - ll, x - L * .22 * g.tail, foot - ll * .5, 1, .5, BASE);
      gr.line(x, foot - ll, x + 1, top, r * .75, r * .7, BASE);
      decorate(gr, g, rnd, 0, gr.w); const hip = foot - ll, w = Math.max(1.6, r * .85);
      if (!lv) gr.disc(x, hip, r * .8, 1.5, ACC);
      if (lv === 1) { gr.disc(x, hip, w + .4, 2, CLOTH); gr.line(x - w, hip, x + w, top + 1, .8, .8, CLOTH); gr.line(x - w, hip - 2, x + w, hip - 2, .5, .5, TRIM); }
      if (lv === 2) { gr.line(x, hip + ll * .2, x + 1, top + 1, w + .4, w, CLOTH); gr.line(x - w, hip - 1, x + w, hip - 1, .5, .5, TRIM); }
      if (lv === 3) { gr.tri(x - w * 2 - .5, foot - 1, x + w * 2 + .5, foot - 1, x + 1, top - 1, CLOTH); gr.line(x, hip, x + 1, top + 1, w + .3, w, CLOTH); gr.line(x - w * 2, foot - 1, x + w * 2, foot - 1, .5, .5, TRIM); gr.line(x - w, top + 1, x + w, hip, .5, .5, TRIM); }
      if (lv === 4) { gr.line(x, hip, x + 1, top + 1, w + .3, w, CLOTH); gr.line(x - w * .6, top, x + w * .8, top, .7, .7, BELLY); gr.line(x, top, x, hip - 2, .5, .5, CLOTHD); gr.line(x - w, hip - 1, x + w, hip - 1, .5, .5, TRIM); }
      if (lv === 5) { gr.line(x - w - 1.2, top + 2, x - w - 1.2, hip - 1, 1.4, 1.4, METALD); gr.line(x, hip, x + 1, top + 1, w + .7, w + .4, CLOTH); gr.line(x - w, hip - 1, x + w, hip - 1, .5, .5, CLOTHD); gr.set(x + 1, top + 3, TRIM); gr.set(x + 2, top + 3, TRIM); }
      gr.line(x + 1, top + 1, x + L * .22, top + L * .16 + Math.sin(ph), 1, .8, lv > 1 ? CLOTHD : DARK); gr.set(x + L * .22, top + L * .16, BASE);
      head(gr, g, x + 1, top - r * .6, Math.max(2.2, r * .95)); if (bug) { gr.line(x + 2, top - r * 1.2, x + 5, Math.max(1, top - r * 2.4), .5, .5, DARK); gr.line(x, top - r * 1.2, x + 1, Math.max(1, top - r * 2.6), .5, .5, DARK); } hat(gr, lv, x + 1 + (fur ? 0 : r * .3), top - r * .6, Math.max(2.2, r * .95), Math.max(2.2, r * .95) * (fur ? 1.5 : 1.95)); tool(gr, g, x + L * .24, top + L * .14, foot, lv, fur);
      return finish(gr, { shade: true, outline: true });
    }
    const leg = (x, q, c) => {
      const s = Math.sin(ph + q), up = Math.max(0, Math.cos(ph + q)) * ll * .25, w = Math.max(.5, r * (biped ? .34 : .26));
      const kx = x + s * ll * .22 + (biped ? 1 : 0), ky = cy + r * .5 + (foot - cy - r * .5) * .5; gr.line(x, cy + r * .3, kx, ky, w * 1.2, w, c); gr.line(kx, ky, x + s * ll * .5, foot - up, w, Math.max(.5, w * .7), c); gr.set(x + s * ll * .5 + 1, foot - up, c);
    };
    const legs = snake ? [] : bug ? [hip - 1, (hip + sh) / 2, sh] : biped ? [(hip + hip + sh) / 3] : [hip, sh];
    const wing = (c, d, off) => {
      const a = [-1.1, -.45, .35, -.35][f], wl = L * (.45 + .35 * g.fly), wx = (hip + sh) / 2 + off, tx = wx - wl * .55, ty = cy - r * .4 + Math.sin(a) * wl * .8;
      gr.tri(wx + L * .12, cy - r * .5, wx - L * .16, cy - r * .2, tx, ty, c); gr.line(wx + L * .12, cy - r * .5, tx, ty, .5, .5, d);
    };
    if (flyer) wing(ACCD, FAR, 2);
    legs.forEach((x, i) => leg(x + 1, i * 2 + Math.PI, FAR));
    if (!bug) { const tl = L * (fur ? .1 + .22 * g.tail : g.c === 'dino' ? .3 + .25 * g.tail : .14 + .4 * g.tail) * (snake ? 1.5 : 1), tk = fur ? .3 : 1; const ty = snake ? foot - 1 : cy + r * .1 + tl * .25; gr.line(hip, cy, hip - tl * .55, (cy + ty) / 2, r * .7 * tk, r * .4 * tk, BASE); gr.line(hip - tl * .55, (cy + ty) / 2, hip - tl, ty + Math.sin(ph), r * .4 * tk, .5, BASE); }
    if (bug) { gr.disc(hip - r * .8, cy, r * 1.35, r, BASE); gr.disc((hip + sh) / 2 + 1, cy, r * .8, r * .75, BASE); }
    else gr.line(hip, cy, sh, cy - (biped ? r * .5 : 0), r, r * .85, BASE);
    if (snake) gr.line(sh, cy, sh + 2, cy - r, r * .8, r * .7, BASE);
    let hx = sh + Math.max(r * .9, nk * .5) + 1, hy = cy - r * .4 - nk;
    if (eat && !flyer && !snake) { const q = Math.max(1.3, r * (.5 + .22 * g.sense)); hx = Math.min(gr.w - q * 2.2 - 2, sh + r * 1.1 + nk * .55 + 1); hy = foot - q * .7 - (eat > 1 ? Math.max(1, q * .5) : 0); gr.m = [hx + q, foot - 1]; }
    gr.line(sh, cy - r * .2, hx, hy, r * .62, Math.max(.8, r * .4), BASE);
    if (fur && g.dry > .75 && g.size > .3) for (const q of g.seed % 2 ? [.5] : [.25, .8]) gr.disc(hip + (sh - hip) * q, cy - r * .9, r * .55, r * .6, BASE); // こぶ
    if (fur && g.topt < 4 && g.size > .45) for (let x = Math.round(hip - r); x <= sh + r * .5; x++) gr.line(x, cy, x, cy + r * (1.1 + (x % 3) * .22), .5, .5, x % 3 ? BASE : DARK); // 長い毛
    decorate(gr, g, rnd, hip - r, sh + r);
    legs.forEach((x, i) => leg(x, i * 2, BASE));
    if (fur && r > 2) for (let x = Math.round(hip - r); x < sh; x += 2) for (let y = 1; y < gr.h; y++) if (gr.get(x, y) === BASE && !gr.get(x, y - 1)) { gr.set(x, y - 1, LITE); break; }
    if (g.c === 'amph' ? 0 : g.armor > .28 || (g.crest > .7 && !fur)) for (let x = Math.round(hip - r * .8); x <= sh; x += 4) for (let y = 3; y < gr.h; y++) if (gr.get(x, y) === BASE) { const k = Math.round(1 + r * .55 * Math.max(g.armor, g.crest * .6)); gr.tri(x - 1.5, y, x + 1.5, y, x - .5, y - k, ACC); break; }
    head(gr, g, hx, hy, Math.max(1.3, r * (.5 + .22 * g.sense)));
    if (bug) { gr.line(hx, hy - 1, hx + 3, hy - 4, .5, .5, DARK); }
    if (flyer) wing(ACC, WHITE, 0);
    return finish(gr, { shade: true, belly: !bug, outline: true });
  }

  function cactus(g) {
    const rnd = rng(g.seed), H = 7 + g.size * 30, w = Math.max(1, 1 + g.size * 2.2), gr = new Grid(H * .9 + 10, H + 5), cx = gr.w / 2, bot = gr.h - 1;
    if (g.size < .3) { gr.disc(cx, bot - 3, 3.5, 3, BASE); gr.set(cx - 1, bot - 4, DARK); gr.set(cx + 2, bot - 3, DARK); gr.set(cx, bot - 7, ACC); gr.set(cx + 1, bot - 7, ACC); return finish(gr, { shade: true, outline: true }); }
    gr.line(cx, bot, cx, bot - H, w, w * .9, BASE);
    for (const s of [-1, 1]) { const y = bot - H * (.3 + rnd() * .25), a = w + 2 + H * .13, u = H * (.2 + rnd() * .22); gr.line(cx, y, cx + s * a, y, w * .6, w * .6, BASE); gr.line(cx + s * a, y, cx + s * a, y - u, w * .65, w * .55, BASE); gr.set(cx + s * a, y - u - 1, ACC); }
    for (let y = Math.round(bot - H + 2); y < bot; y += 2) gr.set(cx + ((y >> 1) % 2 ? -1 : 1) * Math.floor(w / 2), y, DARK);
    gr.line(cx - 1, bot - H - 1, cx + 1, bot - H - 1, .5, .5, ACC); return finish(gr, { shade: true, outline: true });
  }
  function plant(g, f) {
    if (g.c === 'angi' && g.dry > .78) return cactus(g);
    const rnd = rng(g.seed), sea = g.c === 'alga';
    if (sea) {
      const H = 5 + g.size * 46 + g.cx * 10, n = 2 + Math.floor(rnd() * 3), gr = new Grid(n * 4 + 8, H + 3), leaf = rnd() < .5;
      for (let i = 0; i < n; i++) { const h = H * (.55 + rnd() * .45), x = 4 + i * 4; for (let k = 0; k < h; k++) { const xx = x + Math.sin(k * .32 + f * Math.PI / 2 + i) * (k / h) * 2; gr.set(xx, gr.h - 1 - k, k > h * .7 ? LITE : BASE); if (leaf && k % 3 === 1) gr.set(xx + (k % 2 ? 1 : -1), gr.h - 1 - k, i % 2 ? DARK : BASE); else if (!leaf) gr.set(xx + 1, gr.h - 1 - k, DARK); } if (g.crest > .5) gr.disc(x + Math.sin(h * .32 + f * Math.PI / 2 + i) * 2, gr.h - 1 - h, 1, 1, ACC); }
      return gr;
    }
    if (g.c === 'moss' || g.size < .16) { const gr = new Grid(11, 5); for (let x = 0; x < 11; x++) { const h = 1 + Math.floor(rnd() * 2.6 * Math.sin((x + .5) / 11 * Math.PI) + .5); for (let k = 0; k < h; k++) gr.set(x, 4 - k, k === h - 1 ? LITE : BASE); } if (g.crest > .5) { gr.set(3, 1, ACC); gr.set(7, 1, ACC); } return gr; }
    if (g.size < (g.c === 'fern' ? .48 : .42)) {
      const H = 7 + g.size * 20, gr = new Grid(H * 1.7 + 4, H + 3), cx = gr.w / 2;
      for (let i = -3; i <= 3; i++) { let x = cx, y = gr.h - 1; const n = H * (1.05 - Math.abs(i) * .1); for (let k = 0; k < n; k++) { const t = k / n; x += i * .3 * (.4 + t); y -= (1 - t * 1.15 * Math.abs(i) / 3) * .9; gr.set(x, y, i % 2 ? DARK : BASE); if (k % 2) gr.set(x, y - 1, LITE); } if (g.c === 'angi') { gr.set(x, y, ACC); gr.set(x, y - 1, ACC); } }
      return finish(gr, { outline: false });
    }
    const H = 12 + g.size * 44, type = g.c === 'gymn' ? 0 : g.c === 'fern' ? 3 : g.dry > .42 ? 2 : 1, cr = H * (.24 + .1 * g.bulk), gr = new Grid(cr * 2.9 + 6, H + 6), cx = gr.w / 2, bot = gr.h - 1, tw = Math.max(1, H * .045);
    gr.line(cx, bot, cx + (rnd() - .5) * 3, bot - H * .7, tw * 1.3, tw * .7, WOOD);
    if (type === 0) for (let i = 0; i < 5; i++) { const y = bot - H * (.25 + i * .15), w = cr * (1.05 - i * .19); gr.tri(cx - w, y, cx + w, y, cx, y - H * .24, BASE); }
    else if (type === 1) { gr.disc(cx, bot - H * .72, cr, cr * .8, BASE); gr.disc(cx - cr * .6, bot - H * .6, cr * .6, cr * .5, BASE); gr.disc(cx + cr * .65, bot - H * .63, cr * .6, cr * .5, BASE); }
    else if (type === 2) { gr.disc(cx, bot - H * .82, cr * 1.35, cr * .4, BASE); gr.disc(cx + cr * .5, bot - H * .64, cr * .7, cr * .25, BASE); gr.line(cx, bot - H * .4, cx + cr * .5, bot - H * .62, 1, .6, WOOD); }
    else for (let i = 0; i < 7; i++) { const a = Math.PI * (1.02 + i * .16); let x = cx, y = bot - H * .72; for (let k = 0; k < cr * 1.3; k++) { x += Math.cos(a); y += Math.sin(a) * .75 + k * .07; gr.set(x, y, BASE); gr.set(x, y + 1, DARK); } }
    for (let i = 0; i < H * 1.6; i++) { const x = Math.floor(rnd() * gr.w), y = Math.floor(rnd() * gr.h); if (gr.get(x, y) === BASE) { const c = rnd() < .5 ? DARK : g.c === 'angi' && rnd() < .6 ? ACC : LITE; gr.set(x, y, c); if (rnd() < .5 && gr.get(x + 1, y) === BASE) gr.set(x + 1, y, c); } }
    return finish(gr, { shade: true, outline: true });
  }

  function squid(g, f, L) {
    const r = Math.max(2, L * .2), gr = new Grid(L * 1.5 + 8, r * 2 + 8), cy = gr.h / 2, x0 = L * .7 + 4, pul = f % 2, x1 = x0 + L * .5;
    for (let i = 0; i < 5; i++) for (let k = 0; k < L * (.5 + (i % 2) * .16); k++) gr.set(x0 - k, cy - 2 + i + Math.sin(k * .45 + f * Math.PI / 2 + i) * (k / L) * 3, i % 2 ? ACC : DARK);
    gr.line(x0, cy, x1, cy, r * .8, r * (.9 + pul * .1), BASE); gr.line(x1, cy, x1 + r * 1.6, cy, r * .9, .6, BASE);
    gr.tri(x1 + r * .2, cy - r * .7, x1 + r * 1.5, cy, x1 - r * .2, cy - r * 1.7, ACC); gr.tri(x1 + r * .2, cy + r * .7, x1 + r * 1.5, cy, x1 - r * .2, cy + r * 1.7, ACCD);
    decorate(gr, g, rng(g.seed), x0, x1); gr.set(x0 + 1, cy - 1, WHITE); gr.set(x0 + 1, cy, BLACK);
    return finish(gr, { shade: true, outline: true });
  }
  function octopusSwim(g, f, L) { // 泳ぐタコ。丸い頭と、うしろになびく腕
    const r = Math.max(2.5, L * .23), gr = new Grid(L * 1.5 + 8, r * 2.6 + 8), cy = gr.h / 2, x0 = L * .72 + 3;
    for (let i = 0; i < 6; i++) { const q = (i - 2.5) / 2.5, n = L * (.55 + (i % 2) * .12); for (let k = 0; k < n; k++) { const y = cy + q * r * (.6 + .5 * k / n) + Math.sin(k * .5 + f * Math.PI / 2 + i) * (k / n) * 1.8; gr.set(x0 - k, y, i % 2 ? DARK : BASE); if (k < n * .5) gr.set(x0 - k, y + 1, i % 2 ? DARK : BASE); } }
    gr.disc(x0 + r * .1, cy, r * .75, r * .8, BASE); gr.disc(x0 + r * 1.2, cy - r * .1, r * 1.15, r * (1 + (f % 2) * .08), BASE);
    decorate(gr, g, rng(g.seed), x0 + r * .4, gr.w); for (const y of [-r * .45, r * .3]) { gr.set(x0 + r * .1, cy + y, WHITE); gr.set(x0 + r * .1 - 1, cy + y, BLACK); }
    return finish(gr, { shade: true, outline: true });
  }
  function squidFolk(g, f, L, lv) { // 知恵を持つイカ。腕で立ち、とがった頭とひれを持つ
    const r = Math.max(2.6, L * .17), gr = new Grid(r * 6 + 8, r * 6.4 + 6 + (lv ? HAT(r) : 0)), cx = Math.round(gr.w * .45), bot = gr.h - 2, cy = bot - r * 2.4, top = cy - r * 3.3, ph = f * Math.PI / 2;
    for (let i = 0; i < 5; i++) { const q = (i - 2) / 2, up = (i + f) % 3 === 0 ? 1.5 : 0; gr.line(cx + q * r * .6, cy + r * .5, cx + q * r * 1.3 + Math.sin(ph + i), bot - up, r * .3, .6, i % 2 ? DARK : BASE); }
    gr.tri(cx - r * 1.9, top + r * 1.7, cx + r * 1.9, top + r * 1.7, cx, top - r * .1, ACC);
    gr.line(cx, cy, cx, top + r * 1.2, r * .95, r * .8, BASE); gr.line(cx, top + r * 1.2, cx, top, r * .8, .5, BASE); decorate(gr, g, rng(g.seed), 0, cx);
    for (const k of [-.3, .5]) { const x = Math.round(cx + r * k), y = Math.round(cy - r * .1); gr.set(x, y, WHITE); gr.set(x + 1, y, BLACK); gr.set(x, y - 1, WHITE); gr.set(x + 1, y - 1, BLACK); }
    const hx = cx + r * 1.8; gr.line(cx + r * .7, cy + r * .5, hx, cy + r * .4 + Math.sin(ph) * .6, r * .24, .6, ACC); drape(gr, lv, 0, cx + r * 1.4, cy + r * .45, [0, cy + r * 1.1, cy + r * 1.5, bot - r * .5, bot - r * .3, bot][lv]); hat(gr, lv, cx, lv === 5 ? cy - r * 1.2 : top + r * 1.6, r * .9, r * 1.75, r * 2.3); tool(gr, g, hx, cy + r * .4, bot, lv);
    return finish(gr, { shade: true, outline: true });
  }
  function inkling(g, f, L, lv) { // 文明が進んだイカ。二本の長い腕が髪のように垂れ、目のまわりが黒い
    const u = Math.max(.8, L / 20), gr = new Grid(26 * u + 6, 29 * u + 6 + (lv === 5 ? 3 : 0)), x = Math.round(gr.w * .45), foot = gr.h - 3, hip = foot - 6 * u, neck = hip - 6 * u, hy = neck - 4.2 * u, ph = f * Math.PI / 2, sw = Math.sin(ph), hr = 5.2 * u;
    gr.line(x - 3 * u, hy, x - 5.6 * u - sw * .6, neck + 5.5 * u, 1.9 * u, 1 * u, ACCD); gr.disc(x - 5.8 * u - sw * .6, neck + 5.2 * u, 1.3 * u, 1.3 * u, ACC); // うしろの髪
    gr.line(x - 3 * u, neck + 2 * u, x - 3 * u, hip - 1, 1.5 * u, 1.5 * u, GLOW); gr.line(x - 3.6 * u, neck + 1, x - 2.4 * u, neck + 1, .6, .6, BLACK); // 背中のインク入れ
    for (const [q, c] of [[Math.PI, DARK], [0, BASE]]) { const fx = x + Math.sin(ph + q) * 2.6 * u, up = Math.max(0, Math.cos(ph + q)) * 1.2 * u; gr.line(x, hip, fx, foot - 1 - up, 1 * u, .9 * u, c); gr.line(fx - .6, foot - up, fx + 1.8 * u, foot - up, .8, .8, c === BASE ? ACC : ACCD); }
    gr.line(x, neck + u, x, hip, 1.9 * u, 2.1 * u, BELLY); gr.line(x - 1.8 * u, hip, x + 1.8 * u, hip, .9 * u, .9 * u, FAR); gr.line(x + 1, neck + 2.4 * u, x + 1.8 * u, neck + 2.4 * u, .5, .5, ACC);
    if (lv > 3) { gr.line(x, neck + u, x, hip, 2 * u, 2.2 * u, CLOTH); gr.line(x - 1.8 * u, hip - u, x + 1.8 * u, hip - u, .5, .5, lv > 4 ? CLOTHD : TRIM); if (lv === 4) gr.line(x + .4 * u, neck + 1.5 * u, x + .4 * u, hip - 2 * u, .5, .5, BELLY); else { drape(gr, lv, 0, x + 5 * u, hip + 1, foot - 2, [BASE, DARK]); gr.set(x + 1, neck + 3 * u, TRIM); } }
    gr.disc(x + .6 * u, hy, hr, hr * .88, BASE);
    gr.disc(x - .3 * u, hy - 3 * u, hr * 1.02, hr * .5, ACC); gr.tri(x - 3.5 * u, hy - 4 * u, x + 3 * u, hy - 4 * u, x - 1.2 * u, hy - 8 * u, ACC); gr.line(x - 3.6 * u, hy - 2 * u, x - 3.4 * u, hy + 2 * u, 1.2 * u, 1 * u, ACC); // 頭の先はイカのとがった形
    const ex = x + 1.6 * u, ey = hy + .9 * u; gr.line(ex - 1.7 * u, ey, ex + 3.2 * u, ey, 1.2 * u, 1.2 * u, BLACK);
    for (const k of [-.9, 2.3]) { const a = Math.round(ex + k * u), b = Math.round(ey); gr.set(a, b, WHITE); gr.set(a, b - 1, WHITE); gr.set(a + 1, b - 1, WHITE); gr.set(a + 1, b, GLOW); }
    gr.set(ex + 1.6 * u, hy + 3.2 * u, DARK);
    gr.line(x - 3.2 * u, hy + .6 * u, x - 3.6 * u + sw * .6, neck + 5 * u, 1.5 * u, 1 * u, ACC); gr.disc(x - 3.7 * u + sw * .6, neck + 5.2 * u, 1.3 * u, 1.3 * u, GLOW); // 手前の髪。先だけ色がうすい
    const hx = x + 7 * u, hh = neck + 3.4 * u + sw * .5; if (lv > 3) { if (lv === 4) { gr.line(x - 3.4 * u, hy - 1.6 * u, x + 5.4 * u, hy - 1.6 * u, .8, .8, WOOD); for (const k of [1, 4]) gr.disc(x + k * u, hy - 1.8 * u, 1.2 * u, 1 * u, GLASS); } else hat(gr, 5, x, hy - u, hr, hr * 1.6, hr * 1.75); tool(gr, g, hx, hh, foot, lv); } else { gr.line(hx - .4, hh + 4 * u, hx + 1.4 * u, hh - 6 * u, .5, .5, WOOD); gr.line(hx + 1.2 * u, hh - 6 * u, hx + 1.8 * u, hh - 6 * u, .8, .8, BELLY); gr.disc(hx + 1.7 * u, hh - 8.2 * u, 1.3 * u, 1.8 * u, ACC); gr.set(hx + 1.9 * u, hh - 10.2 * u, GLOW); gr.hand = [hx, hh]; } // インクのついた大きな筆
    gr.line(x + 1.4 * u, neck + 1.8 * u, hx, hh, .9 * u, .8 * u, lv > 3 ? CLOTHD : BASE);
    return finish(gr, { shade: true, outline: true });
  }
  function ant(g, f, L) { // 羽のない虫: アリ、甲虫、巨大な虫
    const r = Math.max(1.6, L * .13), ph = f * Math.PI / 2, gr = new Grid(L * 1.7 + 8, r * 4.6 + 7), bot = gr.h - 2, cy = bot - r * 1.9, cx = gr.w * .48, beetle = g.armor > .3;
    const legs = (c, q) => { for (let i = 0; i < 3; i++) { const x = cx + (i - 1) * r * .7, d = (i - 1) * r * 1.3, sw = Math.sin(ph + i * 2 + q) * r * .5; gr.line(x, cy + r * .3, x + d * .7, cy - r * .5, .5, .5, c); gr.line(x + d * .7, cy - r * .5, x + d * 1.5 + sw, bot, .5, .5, c); } };
    legs(FAR, Math.PI);
    gr.disc(cx - r * 1.9, cy - r * .1, r * 1.65, r * 1.15, BASE); gr.disc(cx, cy, r * .75, r * .65, BASE); gr.disc(cx + r * 1.5, cy - r * .3, r * .95, r * .85, BASE);
    if (beetle) { gr.disc(cx - r * 1.2, cy - r * .5, r * 2.1, r * 1.15, BASE); gr.line(cx - r * 3, cy - r * .1, cx + r * .7, cy - r * .1, .5, .5, DARK); gr.line(cx + r * 2, cy - r * .8, cx + r * 3, cy - r * 2.2, r * .25, .5, ACC); }
    else for (let i = 0; i < 3; i++) gr.line(cx - r * (1.2 + i * .7), cy - r * 1.1, cx - r * (1.3 + i * .7), cy + r * .8, .5, .5, DARK);
    decorate(gr, g, rng(g.seed), 0, cx - r * .5); legs(DARK, 0);
    gr.line(cx + r * 1.8, cy - r, cx + r * 2.3, cy - r * 2, .5, .5, DARK); gr.line(cx + r * 2.3, cy - r * 2, cx + r * 3.1, cy - r * 1.8, .5, .5, DARK); gr.line(cx + r * 2.3, cy + r * .1, cx + r * 3, cy + r * .4, .5, .5, ACC);
    gr.set(cx + r * 1.8, cy - r * .5, BLACK); if (r > 3) gr.set(cx + r * 1.8 + 1, cy - r * .5 - 1, WHITE);
    return finish(gr, { shade: true, outline: true });
  }
  function octopus(g, f, L, lv) { // 陸を歩くタコ。知恵を持つと槍を持つ
    const r = Math.max(3, L * .2), gr = new Grid(r * 5 + 8, r * 4.6 + 6 + (lv ? HAT(r) : 0)), cx = gr.w / 2, bot = gr.h - 2, cy = bot - r * 2.1;
    for (let i = 0; i < 6; i++) { const q = (i - 2.5) / 2.5, up = (i + f) % 3 === 0 ? 1.5 : 0, kx = cx + q * r * 1.5; gr.line(cx + q * r * .6, cy + r * .6, kx, cy + r * 1.2, r * .26, r * .22, i % 2 ? DARK : BASE); gr.line(kx, cy + r * 1.2, cx + q * r * 1.9 + Math.sin(f * Math.PI / 2 + i), bot - up, r * .22, .6, i % 2 ? DARK : BASE); }
    gr.disc(cx - r * .2, cy - r * .5, r * 1.05, r * 1.2, BASE); gr.disc(cx, cy + r * .5, r * .8, r * .5, BASE); decorate(gr, g, rng(g.seed), 0, cx + r * .2);
    gr.set(cx + r * .4, cy, WHITE); gr.set(cx + r * .4 + 1, cy, BLACK); gr.set(cx - r * .3, cy, WHITE); gr.set(cx - r * .3 + 1, cy, BLACK); drape(gr, lv, cx - r * (lv > 2 ? 2.2 : 1.2), cx + r * (lv > 2 ? 2.2 : 1.2), cy + r * .5, [0, cy + r * 1.1, cy + r * 1.3, bot - r * .5, bot - r * .4, bot][lv]); hat(gr, lv, cx - r * .2, cy - r * .5, r * 1.1, r * 1.5, r * 1.6); tool(gr, g, cx + r * 1.6, cy + r * .8, bot, lv);
    return finish(gr, { shade: true, outline: true });
  }
  function tool(gr, g, x, y, bot, lv, bare) { // x, y は手の位置。bare はめばえのころに槍を持たない種
    if (!Sim.isMind(g)) return; gr.hand = [x, y];
    if (lv === 1) { gr.line(x - .5, y + 3, x + 1, y - 6, .5, .5, WOOD); gr.disc(x + 1.5, y - 6, 2, 1.3, METALD); gr.set(x + 3, y - 7, METAL); }
    if (lv === 2) { gr.line(x, Math.min(bot, y + 5), x + 1, y - 8, .5, .5, WOOD); gr.line(x, y - 8, x + 4, y - 8, .5, .5, METAL); gr.line(x + 4, y - 7, x + 4, y - 6, .5, .5, METAL); }
    if (lv === 3) { for (let i = -2; i <= 1; i++) gr.line(x, y + i, x + 4, y + i, .5, .5, i === -2 ? BELLY : TRIM); gr.line(x, y - 2, x, y + 1, .5, .5, WOOD); }
    if (lv === 4) { gr.line(x, y + 2, x + 1, y - 4, .5, .5, METAL); gr.line(x, y - 5, x + 3, y - 5, .5, .5, METAL); gr.set(x, y - 6, METAL); gr.set(x + 3, y - 6, METAL); }
    if (lv === 5) { for (let i = -4; i <= 1; i++) gr.line(x, y + i, x + 4, y + i, .5, .5, METALD); for (let i = -3; i <= 0; i++) gr.line(x + 1, y + i, x + 3, y + i, .5, .5, GLASS); gr.set(x + 1, y - 1, TRIM); }
    if (lv || bare) return; const h = Math.min(y - 2, 13); gr.line(x, Math.min(bot, y + 5), x + 1, y - h, .5, .5, WOOD); gr.set(x + 1, y - h - 1, WHITE); gr.set(x + 1, y - h, WHITE); gr.set(x + 2, y - h, WHITE); }
  function crab(g, f, L, lv) {
    const r = Math.max(2.4, L * .24), gr = new Grid(r * 5 + 8, r * 3 + 6 + (lv ? HAT(r) : 0)), cx = gr.w / 2, cy = gr.h - r * 1.1 - 3, sw = Math.sin(f * Math.PI / 2);
    for (const s of [-1, 1]) { for (let i = 0; i < 3; i++) { const kx = cx + s * (r * (1.1 + i * .3)), up = ((i + f) % 2) * .8; gr.line(cx + s * r * .6, cy, kx, cy - r * .3, .5, .5, DARK); gr.line(kx, cy - r * .3, kx + s * r * .35, gr.h - 2 - up, .5, .5, DARK); }
      const hx = cx + s * r * 1.5, hy = cy - r * 1.05 - sw * s; gr.line(cx + s * r * .8, cy - r * .3, hx, hy, .8, .8, BASE); gr.disc(hx, hy - 1, r * .45, r * .4, ACC); gr.set(hx, hy - 1 - r * .4, 0); gr.line(cx + s * r * .3, cy - r * .5, cx + s * r * .3, cy - r * 1.05, .5, .5, BASE); gr.set(cx + s * r * .3, cy - r * 1.05 - 1, BLACK); }
    gr.disc(cx, cy, r * 1.15, r * .75, BASE); decorate(gr, g, rng(g.seed), 0, gr.w); drape(gr, lv, cx - r * 1.2, cx + r * 1.2, cy + r * [0, .3, .05, -.15, -.1, -.4][lv], cy + r * .75, [BASE, ACC]); hat(gr, lv, cx, lv === 5 ? cy - r * .8 : cy - r * .2, r * .75, r * 1.1, r * .95); tool(gr, g, cx + r * 1.9, cy - r * .4, gr.h - 2, lv);
    return finish(gr, { shade: true, outline: true });
  }
  function shrimp(g, f, L, tri, lv = 0) {
    const n = tri ? 7 : 6, r = Math.max(1.6, L * (tri ? .2 : .15)), gr = new Grid(L * 1.4 + 8, r * 2 + 9 + (lv ? HAT(r) : 0)), cy = gr.h - r - 4, x0 = L * .25 + 3, st = L * .8 / n;
    for (let i = 0; i < n; i++) { const t = i / (n - 1), x = x0 + i * st, q = r * (.45 + .6 * t), y = cy + (tri ? 0 : (1 - t) * (1 - t) * r * 1.2); gr.line(x, y, x - 1 + Math.sin(f * Math.PI / 2 + i) * 1.5, y + q + 2, .5, .5, DARK); gr.disc(x, y, st * .7, q, i % 2 ? DARK : BASE); }
    const hx = x0 + n * st; gr.disc(hx - st * .4, cy, st * 1.1, r * 1.05, BASE); gr.set(hx, cy - r * .4, BLACK);
    gr.line(hx + 1, cy - r * .3, hx + L * .2, cy - r - 2, .5, .5, ACC); gr.line(hx + 1, cy, hx + L * .24, cy - r * .5, .5, .5, ACC);
    if (!tri) { gr.line(x0, cy + r * 1.2, x0 - 3, cy + r * .4, .8, .5, ACC); gr.line(hx, cy + r * .6, hx + r * 1.6, cy + r * .5, .5, .9, ACC); }
    if (Sim.isMind(g)) { drape(gr, lv, x0 + (5 - lv) * st * .5, hx - st * .5, cy - r * .5, cy + r * 1.3, [BASE]); hat(gr, lv, hx - st * .3, cy - r * .2, r * .9, r * 1.4, r * 1.4); tool(gr, g, hx + r * .8, cy + r * .5, gr.h - 2, lv); }
    return finish(gr, { shade: true, outline: true });
  }
  function spider(g, f, L, lv) {
    const r = Math.max(1.8, L * .19), sc = g.tail > .5, gr = new Grid(L * 1.5 + 8, L * .9 + 7 + (lv ? HAT(r) : 0)), cx = gr.w / 2, cy = gr.h - r - 3;
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) { const x = cx + (i - 1.5) * r * .7, k = (i - 1.5) * 1.6 + s * .6, up = (i + f + (s > 0 ? 1 : 0)) % 2; gr.line(x, cy, x + k * r * .6, cy - r * .9, .5, .5, s < 0 ? FAR : DARK); gr.line(x + k * r * .6, cy - r * .9, x + k * r, gr.h - 2 - up, .5, .5, s < 0 ? FAR : DARK); }
    if (sc) { gr.line(cx - r, cy, cx - r * 2.4, cy - r, r * .5, r * .4, BASE); gr.line(cx - r * 2.4, cy - r, cx - r * 1.7, cy - r * 2.7, r * .4, .5, BASE); gr.set(cx - r * 1.5, cy - r * 2.7, ACC); gr.line(cx + r, cy, cx + r * 2.2, cy - r * .5, .5, 1, ACC); }
    else gr.disc(cx - r * 1.1, cy - r * .3, r * 1.25, r, BASE);
    gr.disc(cx + r * .4, cy, r * .85, r * .7, BASE); decorate(gr, g, rng(g.seed), 0, cx); gr.set(cx + r, cy - 1, sc ? BLACK : ACC); if (r > 4) { gr.set(cx + r * .8, cy - 2, WHITE); gr.set(cx + r * .4, cy - 2, WHITE); } drape(gr, lv, cx - r * [0, 1.3, 1.7, 2.1, 2.1, 2.5][lv], cx - r * .3, cy - r * 1.4, cy + r, [BASE, ACC]); hat(gr, lv, cx + r * .4, cy - r * .2, r * .8, r * 1.25, r); tool(gr, g, cx + r * 1.7, cy, gr.h - 2, lv);
    return finish(gr, { shade: true, outline: true });
  }
  function turtle(g, f, L, lv) {
    const r = Math.max(3, L * .33), gr = new Grid(L * 1.5 + 8, r * 1.6 + 8 + (lv ? HAT(r * .5) : 0)), cx = gr.w * .45, bot = gr.h - 3, cy = bot - r * .35, sw = Math.sin(f * Math.PI / 2);
    for (const [q, s] of [[-.65, 1], [.6, -1]]) gr.line(cx + q * r, cy, cx + q * r + sw * s, bot, Math.max(.8, r * .22), Math.max(.6, r * .2), DARK);
    gr.line(cx + r * .7, cy, cx + r * 1.4, cy - r * .3, r * .25, r * .28, BELLY); gr.set(cx + r * 1.5, cy - r * .4, BLACK); gr.line(cx - r, cy, cx - r * 1.3, cy + 1, .6, .5, BELLY);
    gr.disc(cx, cy, r * 1.05, r, BASE); for (let x = 0; x < gr.w; x++) for (let y = Math.round(cy + 1); y < bot - r * .1; y++) if (gr.get(x, y) === BASE) gr.set(x, y, 0);
    for (let x = Math.round(cx - r); x < cx + r; x++) for (let y = 0; y < cy; y++) if (gr.get(x, y) === BASE && gr.get(x, y - 1) && ((x + y) % 5 === 0 || (x - y + 50) % 5 === 0)) gr.set(x, y, ACCD);
    if (Sim.isMind(g)) { drape(gr, lv, cx - r * 1.1, cx + r * 1.1, cy - r * [0, .15, .25, .4, .5, .7][lv], cy, [BASE, ACCD]); hat(gr, lv, cx + r * 1.4, cy - r * .35, Math.max(1.6, r * .32), r * .6, r * .55); tool(gr, g, Math.min(gr.w - 7, cx + r * 1.7), cy + 1, bot, lv, true); }
    return finish(gr, { shade: true, outline: true });
  }
  function frog(g, f, L, lv) {
    const r = Math.max(2, L * .24), hop = f === 1 ? 1 : 0, gr = new Grid(r * 4 + 6, r * 2.6 + 6 + (lv ? HAT(r) : 0)), cx = gr.w * .48, cy = gr.h - r - 3 - hop;
    gr.line(cx - r * .8, cy + r * .3, cx - r * 1.5, cy - r * .1, r * .4, r * .3, DARK); gr.line(cx - r * 1.5, cy - r * .1, cx - r * .9, gr.h - 2, .8, .6, DARK); gr.line(cx + r * .6, cy + r * .4, cx + r * .7, gr.h - 2, .7, .5, DARK);
    gr.line(cx - r * .7, cy + r * .1, cx + r * .5, cy - r * .3, r * .7, r * .75, BASE); decorate(gr, g, rng(g.seed), 0, gr.w); if (Sim.isMind(g)) drape(gr, lv, cx - r * [0, .5, .9, 1.4, 1.2, 1.6][lv], cx + r * (lv > 3 ? 1 : .6), cy - r * 1.1, cy + r * 1.1, lv > 3 ? [BASE, DARK, ACC] : [BASE, ACC]); head(gr, g, cx + r * .8, cy - r * .4, r * .75); if (Sim.isMind(g)) { hat(gr, lv, cx + r * (lv === 5 ? 1.05 : .8), cy - r * (lv === 5 ? .5 : .85), r * .75, r * 1.1, r * 1.1); tool(gr, g, Math.min(gr.w - 7, cx + r * 1.4), cy + r * .5, gr.h - 2, lv, true); }
    return finish(gr, { shade: true, belly: true, outline: true });
  }
  function bird(g, f, L, lv) {
    const eat = f > 3 ? f - 3 : 0; f = eat ? 0 : f;
    const fly = g.fly > .4, r = Math.max(1.8, L * .2), sea = g.hab < 2.65 && !fly, ll = fly ? 1 : sea ? 1.5 : L * .34, nk = L * (fly ? .08 : .1 + .35 * g.neck), wl = L * .6;
    const gr = new Grid(L * 1.5 + 8, r * 2 + ll + nk + (fly ? wl * 1.5 : 3) + 7 + (lv && Sim.isMind(g) ? HAT(r) : 0)), cx = gr.w * .45, bot = gr.h - 3, cy = fly ? gr.h * .58 : bot - ll - r, ph = f * Math.PI / 2;
    const a = [-1, -.4, .5, 0][f], wing = (c, o) => { const wx = cx + o; gr.tri(wx + r * .7, cy - r * .4, wx - r * .8, cy, wx - wl * .5, cy + a * wl, c); gr.line(wx - r * .3, cy + a * wl * .5, wx - wl * .5, cy + a * wl, .6, .5, c === ACC ? WHITE : FAR); };
    if (fly) wing(ACCD, 2); else for (const q of [0, Math.PI]) { const s = Math.sin(ph + q); gr.line(cx, cy + r * .6, cx + s * ll * .35, bot, .6, .5, q ? FAR : ACC); gr.set(cx + s * ll * .35 + 1, bot, ACC); }
    gr.tri(cx - r * .8, cy - r * .2, cx - r * (1.6 + g.tail), cy - r * .6, cx - r * (1.6 + g.tail), cy + r * .5, DARK);
    if (sea) gr.disc(cx, cy, r * .85, r * 1.15, BASE); else gr.disc(cx, cy, r * 1.15, r * .85, BASE);
    let hx = cx + r * (sea ? .3 : 1.2), hy = cy - r * .6 - nk; if (eat && !fly && !sea) { hx = Math.min(gr.w - r * 2 - 3, cx + r * 1.5 + nk * .4); hy = bot - r * .7 - (eat > 1 ? 1.5 : 0); gr.m = [hx + r, bot - 1]; } gr.line(cx + r * .6, cy - r * .2, hx, hy, r * .5, r * .4, BASE); gr.disc(hx, hy, Math.max(1.2, r * .6), Math.max(1.2, r * .55), BASE);
    decorate(gr, g, rng(g.seed), 0, cx); const bk = Math.max(2, r * (g.diet > .5 ? .9 : 1.1)); gr.line(hx + r * .5, hy, hx + r * .5 + bk, hy + (g.diet > .5 ? 1 : .3), Math.max(.5, r * .22), .5, ACC); gr.set(hx + r * .2, hy - (r > 2 ? 1 : 0), BLACK);
    if (g.crest > .6) gr.line(hx - r * .2, hy - r * .5, hx - r * .8, hy - r * 1.2, .5, .5, ACC);
    if (Sim.isMind(g)) { drape(gr, lv, cx - r * [0, .2, .5, .9, .8, 1.2][lv], cx + r * 1.2, cy - r * .5, cy + r, [BASE, DARK, ACC]); hat(gr, lv, hx, hy, Math.max(1.6, r * .62), r * 1.35, r * 1.2); tool(gr, g, cx + r * (fly ? .3 : 1.3), fly ? cy + r + 2 : cy + r * .3, bot, lv, true); }
    if (fly) wing(ACC, 0); else gr.line(cx + r * .3, cy - r * .2, cx - r * .8, cy + r * .3, r * .4, .5, DARK);
    return finish(gr, { shade: true, belly: true, outline: true });
  }

  function build(g, f, lv) {
    if (g.cx < .22) return microbe(g, f);
    if (g.kind === PHOTO) return plant(g, f);
    const L = lenOf(g), sea = g.hab < 2.65;
    switch (g.c) {
      case 'cnid': return jelly(g, f, L); case 'worm': return fish(g, f, L);
      case 'moll': return !Sim.isCeph(g) ? shell(g, f, L) : Sim.isInk(g) ? inkling(g, f, L, lv) : Sim.isSquid(g) && Sim.isMind(g) ? squidFolk(g, f, L, lv) : !sea || Sim.isMind(g) ? octopus(g, f, L, lv) : Sim.isSquid(g) ? squid(g, f, L) : octopusSwim(g, f, L);
      case 'arth': return g.cx < .35 ? shrimp(g, f, L, true) : Sim.benthic(g) ? crab(g, f, L, lv) : shrimp(g, f, L, false, lv);
      case 'arac': return spider(g, f, L, lv); case 'bird': return bird(g, f, L, lv); case 'fish': return fish(g, f, L);
      case 'insc': return g.fly <= .4 && !Sim.isMind(g) ? ant(g, f, L) : walker(g, f, L, lv);
      case 'amph': return g.tail > .45 ? walker(g, f, L, lv) : frog(g, f, L, lv);
      case 'rept': return g.fly > .4 ? walker(g, f, L, lv) : sea ? fish(g, f, L) : g.armor > .4 ? turtle(g, f, L, lv) : walker(g, f, L, lv);
      case 'mamm': return sea && g.fly <= .4 ? fish(g, f, L) : walker(g, f, L, lv);
      default: return walker(g, f, L, lv);
    }
  }

  /* lv は文明の段階。知性を持たない生き物には効かない */
  function render(g, lv = 0) {
    if (!Sim.isMind(g)) lv = 0; const pal = palette(g, lv), frames = [], still = g.kind === PHOTO && g.cx >= .22 && g.c !== 'alga';
    let m = null, hand = null, top = 0; const n = still ? 1 : g.kind === HETERO && g.cx > .3 ? 6 : 4;
    for (let f = 0; f < n; f++) {
      const gr = build(g, f, lv); if (!f && gr.hand) hand = gr.hand.map(Math.round); if (f > 3) { if (!gr.m) break; m = gr.m; } if (!f) { const i = gr.d.findIndex(v => v); top = i < 0 ? 0 : Math.floor(i / gr.w); } const c = document.createElement('canvas'); c.width = gr.w; c.height = gr.h; const x = c.getContext('2d');
      for (let i = 0; i < gr.d.length; i++) if (gr.d[i]) { x.fillStyle = pal[gr.d[i]]; x.fillRect(i % gr.w, Math.floor(i / gr.w), 1, 1); }
      frames.push(c);
    }
    return { frames: frames.slice(0, 4), eat: m && frames.length > 5 ? frames.slice(4) : null, m, hand, top, col: pal[BASE], acc: pal[ACC], w: frames[0].width, h: frames[0].height };
  }

  const cache = new Map();
  const sig = g => [g.c, Math.round(g.topt / 8), g.topt < 4, Math.round(g.dry * 5), g.dry > .78, g.dry > .42, Sim.isMind(g), Sim.benthic(g), Sim.isCeph(g), Sim.isSquid(g), Sim.isInk(g), g.cx < .22, g.cx < .35, g.armor > .4, g.fly > .4, g.armor > .35, Math.round(g.cx * 14), Math.round(g.size * 14), g.hab > 2.65, g.hab > 2.6, Math.round(g.loco * 6), Math.round(g.armor * 7), Math.round(g.sense * 6), Math.round(g.fly * 5), g.warm > .4, g.diet > .5].join();
  function get(sp, lv = 0) {
    const k = sig(sp.g) + ',' + lv; let c = cache.get(sp.id);
    if (!c || c.k !== k) { c = render(sp.g, lv); c.k = k; cache.set(sp.id, c); }
    return c;
  }
  function prune(ids) { for (const k of cache.keys()) if (!ids.has(k)) cache.delete(k); }
  window.Sprites = { get, prune, render, sig, clear: () => cache.clear() };
})();
