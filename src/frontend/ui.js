(function () {
  'use strict';
  const $ = id => document.getElementById(id), KEY = 'dot-planet-v3', { clamp } = Sim;
  const cv = $('world'), tree = $('tree'), view = World.view;
  let S = load() || Sim.create(), speed = 1, lastSpeed = 1, acc = 0, last = 0, hover = 0, group = '', toastQ = [], toastT = 0, uiT = 0, saveT = 0, logSeen = null, armed = 0;

  function load() { try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && (s.v === 3 || s.v === 4) && Array.isArray(s.species)) { if (s.v === 3) Sim.migrate(s); Sim.splitLog(s); s.fx = []; Sim.computeEnv(s); return s; } } catch (e) { /* 壊れた保存は無視 */ } return null; }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* 保存できなくても遊べる */ } }

  /* ---------- 環境スライダー ---------- */
  const SL = [
    ['temp', '気温', -15, 45, 1, v => Math.round(v) + '℃'], ['light', '日光', .1, 1.8, .05, v => Math.round(v * 100) + '%'],
    ['sea', '海面', -1, 1, .05, v => (v >= 0 ? '+' : '−') + Math.round(Math.abs(v) * 200) + 'm'], ['rain', '雨', 0, 2, .05, v => Math.round(v * 100) + '%'],
    ['volc', '火山活動', 0, 2, .05, v => Math.round(v * 100) + '%'], ['ray', '突然変異', 0, 4, .1, v => v.toFixed(1) + '倍']
  ];
  const outs = {};
  for (const [k, name, a, b, st, f] of SL) {
    const l = document.createElement('label'); l.className = 'sl'; const s = document.createElement('span'), o = document.createElement('output'), i = document.createElement('input');
    s.textContent = name; Object.assign(i, { type: 'range', min: a, max: b, step: st }); i.addEventListener('input', () => { S.env[k] = +i.value; Sim.computeEnv(S); panel(); }); l.append(s, o, i); $('sliders').append(l); outs[k] = [o, i, f];
  }
  $('drift').addEventListener('change', e => { S.drift = e.target.checked; Sim.computeEnv(S); });
  $('dis').addEventListener('click', e => { const d = e.target.dataset.d; if (d) { Sim.disaster(S, d); drain(); } });

  function setSpeed(v) { speed = v; if (v) lastSpeed = v; for (const b of document.querySelectorAll('[data-speed]')) b.setAttribute('aria-pressed', +b.dataset.speed === v); }
  document.querySelector('.seg').addEventListener('click', e => { if (e.target.dataset.speed) setSpeed(+e.target.dataset.speed); });
  function setAuto(v) { view.auto = v; view.star = null; view.autoT = 0; if (v) { view.follow = false; } else view.z = World.homeZ(cv); $('b-auto').setAttribute('aria-pressed', v); }
  $('b-auto').addEventListener('click', () => setAuto(!view.auto));
  function bare(v) { document.body.classList.toggle('bare', v); $('b-show').hidden = !v; }
  $('b-hide').addEventListener('click', () => bare(true)); $('b-show').addEventListener('click', () => bare(false));
  $('reset').addEventListener('click', e => {
    if (!armed) { armed = setTimeout(() => { armed = 0; e.target.textContent = '新しい星ではじめる'; }, 3500); e.target.textContent = 'もう一度押すと次の星へ'; return; }
    clearTimeout(armed); armed = 0; e.target.textContent = '新しい星ではじめる'; remember(); S = Sim.create(); toastQ = []; toastT = 0; start(); save();
  });
  addEventListener('keydown', e => {
    if ($('zukan').open || e.target === $('zukan')) return; // 図鑑を見ている間に、うしろの星を動かさない
    if (e.target.tagName === 'INPUT' || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'h' || e.key === 'H') bare(!document.body.classList.contains('bare'));
    else if (e.key === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); setSpeed(speed ? 0 : lastSpeed); }
    else if (e.key === 'Escape') select(0);
    else if (e.target === cv && e.key.startsWith('Arrow')) { e.preventDefault(); stopCam(); view.x += e.key === 'ArrowLeft' ? -40 : e.key === 'ArrowRight' ? 40 : 0; view.y += e.key === 'ArrowUp' ? -20 : e.key === 'ArrowDown' ? 20 : 0; }
    else if (e.key === '+' || e.key === '=') view.z++; else if (e.key === '-') view.z--;
  });

  /* ---------- 画面の操作 ---------- */
  const px = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height]; };
  const stopCam = () => { view.follow = false; if (view.auto) { view.auto = false; $('b-auto').setAttribute('aria-pressed', false); } followLabel(); };
  const ptr = new Map(); let moved = 0, pinch = 0;
  cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); ptr.set(e.pointerId, px(e)); if (ptr.size === 1) moved = 0; view.drag = true; cv.classList.add('drag'); });
  cv.addEventListener('pointermove', e => {
    const o = ptr.get(e.pointerId); if (!o) return; const n = px(e); ptr.set(e.pointerId, n);
    if (ptr.size === 2) { const [a, b] = [...ptr.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (!pinch) pinch = d; if (d > pinch * 1.3) { view.z++; pinch = d; } else if (d < pinch / 1.3) { view.z--; pinch = d; } moved = 99; return; }
    moved += Math.abs(n[0] - o[0]) + Math.abs(n[1] - o[1]); if (moved > 6) { stopCam(); view.x -= (n[0] - o[0]) / view.z; if (Math.abs(n[1] - o[1]) > Math.abs(n[0] - o[0])) view.autoY = false; if (!view.autoY) view.y -= (n[1] - o[1]) / view.z; }
  });
  const up = e => { if (!ptr.has(e.pointerId)) return; ptr.delete(e.pointerId); pinch = 0; if (!ptr.size) { view.drag = false; cv.classList.remove('drag'); if (moved <= 6 && e.type === 'pointerup') { const a = World.hit(...px(e)); select(a ? a.sp.id : 0); if (a) view.star = a; } } };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  let wheel = 0; cv.addEventListener('wheel', e => {
    e.preventDefault(); wheel += e.deltaY; if (Math.abs(wheel) < 40) return; const [x, y] = px(e), z0 = view.z, wx = view.x + (x - cv.width / 2) / z0, wy = view.y + (y - cv.height / 2) / z0, m = World.minZ(cv);
    view.z = clamp(wheel < 0 ? Math.floor(z0) + 1 : Math.ceil(z0) - 1, m, m + 6); wheel = 0; if (!view.follow && !view.auto) { view.x = wx - (x - cv.width / 2) / view.z; view.y = wy - (y - cv.height / 2) / view.z; }
  }, { passive: false });

  /* ---------- 全体地図 ---------- */
  const map = $('map'), PLACE = [['海', 0, 330], ['浅瀬', 330, 480], ['海辺', 480, 640], ['湿地', 640, 885], ['森', 885, 1230], ['草原', 1230, 1585], ['山', 1585, 2015], ['砂漠', 2015, 2435], ['海辺', 2435, 2590], ['海', 2590, 2800]].map(([n, a, b]) => [n, a * Sim.SX, b * Sim.SX]);
  let mapZ = null, mapSea = null;
  function drawMap() {
    const w = map.clientWidth; if (!w) return; const d = Math.min(2, devicePixelRatio || 1), H = 52; if (map.width !== Math.round(w * d)) { map.width = Math.round(w * d); map.height = H * d; }
    const c = map.getContext('2d'), k = w / Sim.W, sea = Sim.seaY(S.eff.sea); c.setTransform(d, 0, 0, d, 0, 0); if (sea !== mapSea) { mapSea = sea; mapZ = Sim.zoneMap(S.eff.sea); }
    c.fillStyle = '#11152a'; c.fillRect(0, 0, w, H);
    for (let i = 0; i < w; i += 2) { const x = Math.min(Sim.W - 1, Math.floor(i / k)), h = mapZ[x], y = Sim.terrain[x] / 320 * 34, ys = sea / 320 * 34; if (h < 3) { c.fillStyle = '#23699f'; c.fillRect(i, ys, 2, Math.max(1, y - ys)); c.fillStyle = '#47505f'; } else c.fillStyle = 'rgb(' + World.SOIL[h][h === 8 ? 2 : 0].join() + ')'; c.fillRect(i, y, 2, 34 - y); }
    if (view.sel) { c.fillStyle = '#ffd36b'; for (const a of World.actors) if (a.sp.id === view.sel) c.fillRect(Math.round(a.x * k) - 1, Math.max(0, Math.round(a.y / 320 * 34) - 3), 3, 3); }
    c.font = '12px DotGothic16, monospace'; c.textAlign = 'center'; c.textBaseline = 'middle'; for (const [n, a, b] of PLACE) { const on = view.x >= a && view.x < b; c.fillStyle = on ? '#ffd36b' : '#a3abc9'; if (on || (b - a) * k > n.length * 12 + 2) c.fillText(n, clamp((a + b) / 2 * k, 14, w - 14), 43); }
    c.strokeStyle = '#ffd36b'; c.lineWidth = 2; c.strokeRect(Math.max(1, (view.x - view.hw) * k), 1, Math.min(w - 2, view.hw * 2 * k), 33);
  }
  const jump = e => { const r = map.getBoundingClientRect(); stopCam(); view.autoY = true; view.x = (e.clientX - r.left) / r.width * Sim.W; };
  map.addEventListener('pointerdown', e => { map.setPointerCapture(e.pointerId); jump(e); }); map.addEventListener('pointermove', e => { if (e.buttons) jump(e); });
  map.addEventListener('keydown', e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); stopCam(); view.x += e.key === 'ArrowLeft' ? -120 : 120; } });

  /* ---------- 種カード ---------- */
  const alive = id => S.species.find(x => x.id === id);
  const rec = id => S.tree.find(t => t.id === id);
  const paused = () => !$('card').hidden && !document.body.classList.contains('bare') && alive(view.sel);
  /* 絶滅した種も、記録が残っていれば見られる */
  function select(id) {
    if (id && !alive(id) && !rec(id)) id = 0;
    view.sel = id; if (!id) view.follow = false; $('card').hidden = !id; card();
    if (id) { const c = (alive(id) || rec(id)).g.c; if (group !== c) { group = c; $('treescroll').scrollTop = 0; } }
    drawTree(); if (id && geo && geo.rows) { const i = geo.rows.findIndex(t => t.id === id), b = $('treescroll'), y = 18 + i * geo.lh; if (i >= 0 && (y < b.scrollTop + 18 || y > b.scrollTop + b.clientHeight - 14)) b.scrollTop = y - b.clientHeight / 2; }
  }
  function followLabel() { $('c-follow').textContent = view.follow ? '追うのをやめる' : '追いかける'; $('c-follow').setAttribute('aria-pressed', view.follow); $('card').classList.toggle('chase', view.follow && !!alive(view.sel)); }
  $('card-x').addEventListener('click', () => select(0));
  $('c-follow').addEventListener('click', () => { const v = !view.follow; if (v) { stopCam(); view.follow = true; view.z = Math.max(view.z, World.homeZ(cv) * 1.5); } else view.follow = false; followLabel(); });
  function pathOf(c) { const o = []; for (let k = c, i = 0; k && i < 12; k = S.cls[k] && S.cls[k].p, i++) o.unshift(Sim.CLS[k].n); return o.join(' → '); }
  function card() {
    const x = alive(view.sel), t = rec(view.sel); if (!x && !t) { view.sel = 0; view.follow = false; $('card').hidden = true; return; }
    const g = (x || t).g, q = Sim.CLS[g.c], h = x ? Sim.mainHab(x) : t.at;
    $('c-name').textContent = x ? x.name : t.n; $('c-cls').textContent = q.n + (Sim.sub(g) === q.n ? '' : '／' + Sim.sub(g)); $('c-cls').style.color = q.col;
    $('c-desc').textContent = (x ? '' : '絶滅した種。') + lifeOf(g, h);
    const T = g.kind === Sim.HETERO ? [['体の大きさ', g.size, '#ffd36b'], ['複雑さ', g.cx, '#c79bf2'], ['速さ', g.loco, '#5db7d8'], ['装甲', g.armor, '#b8bfcc'], ['感覚と脳', g.sense, '#8cc65a'], ['翼', g.fly, '#f2a0c0'], ['体温維持', g.warm, '#f2705a']] : [['体の大きさ', g.size, '#ffd36b'], ['複雑さ', g.cx, '#c79bf2']];
    $('c-bars').innerHTML = T.filter(v => v[1] > .02).map(([n, v, c]) => '<div class="tr"><span>' + n + '</span><i style="--w:' + Math.round(v * 100) + '%;--c:' + c + '" role="img" aria-label="' + Math.round(v * 100) + '%"></i></div>').join('');
    const p = rec(x ? x.parent : t.p), m0 = x ? x.bornMyr : t.m;
    $('c-line').textContent = '好む気温 ' + Math.round(g.topt) + '℃。' + (p ? p.n + 'から分かれて' : '生まれて') + Sim.fmt((x ? S.myr : t.e) - m0) + (x ? '。' : 'で絶滅。');
    $('c-path').textContent = pathOf(g.c); $('c-follow').hidden = $('c-slow').hidden = !x; followLabel();
  }
  const lifeOf = (g, h) => Sim.HAB[h] + 'に' + (g.kind === Sim.PHOTO && g.cx >= .22 ? '生える・' : 'すむ・') + Sim.FOOD(g);
  const SKY = ['#0f2140', '#23699f', '#3f94b8', '#7fb9c0', '#6f9d86', '#5f9a72', '#b5c777', '#f0d29a', '#9aa9bd', '#c9d8e8'], GROUND = ['', '', '', '#d9b877', '#5f5238', '#4f5a38', '#a47e4e', '#d8a058', '#766c69', '#eef3f5'];
  const pics = new Map();
  function portrait() {
    const x = alive(view.sel), t = x ? null : rec(view.sel); if (!x && !t) return; let s;
    if (x) s = Sprites.get(x); else { s = pics.get(t.id); if (!s) { s = Sprites.render(t.g); if (pics.size > 40) pics.clear(); pics.set(t.id, s); } }
    const g = (x || t).g, c = $('portrait'), f = s.frames[Math.floor(performance.now() / 220) % s.frames.length], h = x ? Sim.mainHab(x) : t.at;
    paintPic(c, f, s, g, x ? SKY[h] : '#5b5a63', h > 2 ? (x ? GROUND[h] : '#3c3a45') : '');
  }
  function paintPic(c, f, s, g, back, ground) {
    const q = c.getContext('2d'); q.imageSmoothingEnabled = false; q.fillStyle = back; q.fillRect(0, 0, 88, 66); if (ground) { q.fillStyle = ground; q.fillRect(0, 58, 88, 8); }
    const k = Math.max(1, Math.min(5, Math.floor(Math.min(84 / s.w, 56 / s.h)))), fit = Math.min(1, 84 / s.w, 58 / s.h), w = Math.round(s.w * k * fit), hh = Math.round(s.h * k * fit);
    q.drawImage(f, Math.round(44 - w / 2), ground && g.fly <= .4 && g.cx >= .22 ? 60 - hh : Math.round(33 - hh / 2), w, hh);
  }

  /* ---------- 生き物図鑑 ---------- */
  const ZKEY = 'dot-planet-zukan', zk = $('zukan'), zpics = new Map(); let book = {}, zSel = '', zIn = '', zDirty = false;
  function readZukan() { try { return Zukan.parse(localStorage.getItem(ZKEY)); } catch (e) { return { book: {}, broken: false }; } }
  function loadZukan() {
    const r = readZukan(); book = r.book;
    if (r.broken) try { localStorage.setItem(ZKEY + '-broken', localStorage.getItem(ZKEY)); localStorage.removeItem(ZKEY); } catch (e) { /* 控えを残せなくても遊べる */ }
  }
  function saveZukan() {
    book = Zukan.merge(readZukan().book, book); // 別のタブで増えた記録を消さない
    try { localStorage.setItem(ZKEY, Zukan.stringify(book)); zDirty = false; } catch (e) { zDirty = true; }
    $('z-error').hidden = !zDirty; zCount();
  }
  function zCount() { const n = Object.keys(book).length + ' / ' + Zukan.TOTAL; $('z-count').textContent = $('z-total').textContent = n; $('z-new').hidden = !Object.values(book).some(r => !r.s); }
  function meet(old) { if ((old ? Zukan.backfill : Zukan.scan)(book, S).length) saveZukan(); }
  function zPic(id) {
    const r = book[id], key = r ? id : '?' + id; let p = zpics.get(key); if (p) return p;
    const g = r ? r.g : Zukan.sample(id), s = Sprites.render(g); p = { g, s, frames: s.frames };
    if (!r) { const c = document.createElement('canvas'), q = c.getContext('2d'); c.width = s.w; c.height = s.h; q.drawImage(s.frames[0], 0, 0); q.globalCompositeOperation = 'source-in'; q.fillStyle = '#4a5688'; q.fillRect(0, 0, s.w, s.h); p.frames = [c]; }
    zpics.set(key, p); return p;
  }
  function zPaint(c, id, i) { const r = book[id], p = zPic(id); paintPic(c, p.frames[i % p.frames.length], p.s, p.g, r ? SKY[r.h] : '#11152a', r ? GROUND[r.h] : ''); }
  function zTile(id, slot) {
    const b = document.createElement('button'), c = document.createElement('canvas'), t = document.createElement('span'), pic = slot ? Zukan.cover(book, slot.id) || slot.kinds[0] : id, r = book[pic];
    c.width = 88; c.height = 66; c.setAttribute('aria-hidden', 'true'); t.textContent = r ? Zukan.nameOf(id) : '？？？'; b.dataset.id = id; b.className = r ? '' : 'yet'; if (!r) b.setAttribute('aria-label', 'まだ出会っていない生き物'); b.append(c, t);
    if (r && slot && slot.kinds.length > 1) { const n = document.createElement('small'); n.textContent = Zukan.progress(book, id).join(' / '); b.append(n); }
    if (slot ? slot.kinds.some(i => book[i] && !book[i].s) : r && !r.s) { const n = document.createElement('em'); n.textContent = 'NEW'; b.append(n); }
    zPaint(c, pic, 0); return b;
  }
  /* c が空なら分類の一覧、分類なら、そのなかまの一覧 */
  function zList(c) {
    zIn = c; const groups = new Map(), kinds = c ? Zukan.SLOTS.find(s => s.id === c).kinds : [];
    $('z-nav').hidden = !c; if (c) { $('z-class').textContent = Sim.CLS[c].n; $('z-class').style.color = Sim.CLS[c].col; $('z-part').textContent = Zukan.progress(book, c).join(' / '); }
    for (const [name, id, slot] of c ? kinds.map(id => ['', id]) : Zukan.SLOTS.map(s => [s.group, s.id, s])) {
      if (!groups.has(name)) { const h = document.createElement('h3'), d = document.createElement('div'); h.textContent = name; d.className = 'z-grid'; groups.set(name, name ? [h, d] : [d]); }
      groups.get(name).at(-1).append(zTile(id, slot));
    }
    $('z-list').replaceChildren(...[...groups.values()].flat()); $('z-list').scrollTop = 0;
  }
  const zButton = id => $('z-list').querySelector('button[data-id="' + id + '"]');
  function zShow(id) {
    const slot = Zukan.SLOTS.find(s => s.id === id), one = slot ? Zukan.cover(book, id) || slot.kinds[0] : id, r = book[one]; zSel = one;
    for (const b of $('z-list').querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.id === id);
    $('z-name').textContent = r ? Zukan.nameOf(one) : '？？？'; $('z-name').style.color = r ? Sim.CLS[r.g.c].col : '';
    $('z-sp').textContent = r ? r.n : 'まだ出会っていない'; $('z-when').textContent = r ? r.t + 'の' + Sim.fmt(r.m) + 'に出会った' : Zukan.hint(book, id);
    $('z-life').textContent = r ? lifeOf(r.g, r.h) : ''; zPaint($('z-pic'), one, 0);
  }
  const zNext = ids => ids.find(i => book[i] && !book[i].s) || ids.find(i => book[i]) || ids[0];
  function zPick(id) {
    const slot = zIn ? null : Zukan.SLOTS.find(s => s.id === id);
    if (slot && slot.kinds.length > 1 && Zukan.cover(book, id)) { zList(id); zShow(zNext(slot.kinds)); $('z-back').focus(); } else zShow(id);
  }
  function openZukan() {
    if (zDirty) saveZukan(); zpics.clear(); zList(''); zk.showModal();
    zShow(Zukan.slotOf(zNext(Zukan.SLOTS.flatMap(s => s.kinds))));
  }
  $('z-back').addEventListener('click', () => { const c = zIn; zList(''); zShow(c); zButton(c).focus(); });
  $('b-zukan').addEventListener('click', openZukan); $('z-x').addEventListener('click', () => zk.close());
  $('z-list').addEventListener('click', e => { const b = e.target.closest('button'); if (b) zPick(b.dataset.id); });
  zk.addEventListener('close', () => { let n = 0; for (const r of Object.values(book)) if (!r.s) { r.s = 1; n++; } if (n) saveZukan(); });

  /* ---------- 系統樹 ----------
   * 全体: 分類ごとの栄枯盛衰を帯の太さで表す / 分類を選ぶと、その中の種の枝分かれを表す */
  let geo = null;
  const fine = matchMedia('(pointer:fine)').matches;
  function prep(rows, minH) {
    const box = $('treescroll'), W = box.clientWidth, d = Math.min(2, devicePixelRatio || 1), lh = Math.max(minH, Math.min(26, Math.floor((box.clientHeight - 20) / Math.max(1, rows)))), H = Math.max(box.clientHeight - 1, rows * lh + 20);
    const cw = Math.round(W * d), ch = Math.round(H * d); if (tree.width !== cw || tree.height !== ch) { tree.width = cw; tree.height = ch; tree.style.height = H + 'px'; }
    const c = tree.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0); c.fillStyle = '#14182b'; c.fillRect(0, 0, W, H); c.textBaseline = 'middle'; return { c, W, H, lh };
  }
  function marks(c, X, H, x0, x1) {
    c.font = '12px DotGothic16, monospace'; let lx = -99;
    for (const [s, n] of S.marks || []) { const x = X(s); if (x < x0 || x > x1) continue; c.fillStyle = '#6d3a48'; for (let y = 16; y < H; y += 4) c.fillRect(x, y, 1, 2); const tw = c.measureText(n).width, tx = Math.min(x, x1 - tw); if (tx > lx) { c.fillStyle = '#f2705a'; c.fillText(n, tx, 8); lx = tx + tw + 10; } }
  }
  function drawTree() {
    if (!$('treescroll').clientWidth) return; group && S.cls[group] ? drawGroup() : drawAll();
  }
  const ORDER = ['mamm', 'bird', 'dino', 'rept', 'amph', 'fish', 'insc', 'arac', 'arth', 'moll', 'worm', 'cnid', 'prot', 'angi', 'gymn', 'fern', 'moss', 'alga', 'cyan', 'bact'];
  function drawAll() {
    const rows = ORDER.filter(c => S.cls[c]), { c, W, H, lh } = prep(rows.length, 17), L = W < 520 ? 104 : 132, R = 34, X = s => Math.round(L + s / Math.max(400, S.step) * (W - L - R)), Y = i => 18 + i * lh + (lh >> 1);
    $('t-all').hidden = true; $('t-name').textContent = ''; $('t-help').textContent = '帯の太さは個体数。' + (fine ? 'クリック' : 'タップ') + 'でその分類の種を見る';
    marks(c, X, H, L, W - R);
    const n = {}; for (const x of S.species) n[x.g.c] = (n[x.g.c] || 0) + 1;
    rows.forEach((k, i) => {
      const q = Sim.CLS[k], r = S.cls[k], y = Y(i), on = hover === k, a = r.s, half = (lh - 3) / 2, x0 = X(r.b);
      if (on) { c.fillStyle = '#232b50'; c.fillRect(0, y - (lh >> 1), W, lh); }
      const pi = rows.indexOf(r.p); if (pi >= 0) { c.fillStyle = '#5c6796'; const yp = Y(pi); for (let yy = Math.min(y, yp); yy <= Math.max(y, yp); yy += 3) c.fillRect(x0, yy, 1, 2); }
      c.fillStyle = q.col; let px = x0; for (let j = 0; j < a.length; j += 2) { const xx = X(a[j]); if (xx <= px) continue; const v = a[j + 1]; if (v > 0) { const t = Math.max(1, Math.round(Math.min(1, Math.sqrt(v / 150)) * half * 2)); c.fillRect(px, y - (t >> 1), xx - px, t); } px = xx; }
      c.font = Math.min(14, lh) + 'px DotGothic16, monospace'; c.fillStyle = n[k] ? q.col : '#6d7599'; c.fillText(q.n, 2, y); c.fillStyle = n[k] ? '#ece7d3' : '#6d7599'; c.fillText(n[k] ? n[k] + '種' : '絶滅', W - R + 4, y);
    });
    geo = { all: rows, lh };
  }
  function drawGroup() {
    const q = Sim.CLS[group], live = new Map(S.species.map(x => [x.id, x])), mem = S.tree.filter(t => t.c === group), ids = new Set(mem.map(t => t.id)), kids = new Map(), roots = [];
    for (const t of mem) if (ids.has(t.p)) { if (!kids.has(t.p)) kids.set(t.p, []); kids.get(t.p).push(t); } else roots.push(t);
    const rows = [], walk = t => { rows.push(t); (kids.get(t.id) || []).sort((a, b) => b.b - a.b).forEach(walk); }; roots.forEach(walk);
    const { c, W, H, lh } = prep(rows.length, 17), R = W < 520 ? 118 : 250, t0 = mem.reduce((m, t) => Math.min(m, t.b), S.step), span = Math.max(120, S.step - t0), X = s => Math.round(6 + (s - t0) / span * (W - R - 12)), Y = i => 18 + i * lh + (lh >> 1), at = new Map(rows.map((t, i) => [t.id, i]));
    $('t-all').hidden = false; $('t-name').textContent = q.n; $('t-name').style.color = q.col; $('t-help').textContent = '今いるのは' + mem.filter(t => live.has(t.id)).length + '種。絶滅した種も' + (fine ? 'クリック' : 'タップ') + 'で見られる';
    marks(c, X, H, 0, W - R);
    const line = new Set(); for (let i = at.get(view.sel); i !== undefined; i = at.get(rows[i].p)) line.add(rows[i].id);
    rows.forEach((t, i) => {
      const y = Y(i), on = live.has(t.id), end = on ? S.step : t.d || S.step, sel = t.id === view.sel; if (sel || hover === t.id) { c.fillStyle = sel ? '#39406b' : '#232b50'; c.fillRect(0, y - (lh >> 1), W, lh); }
      c.fillStyle = q.col; c.globalAlpha = line.has(t.id) ? 1 : on ? .85 : .4; const pi = at.get(t.p); if (pi !== undefined) c.fillRect(X(t.b), Math.min(y, Y(pi)), 1, Math.abs(y - Y(pi)));
      let a = t.b, th = 1; for (let j = 0; j <= t.s.length; j += 2) { const b = j < t.s.length ? t.s[j] : end, xa = X(Math.max(a, t0)), xx = X(b); if (xx > xa) c.fillRect(xa, y - (th >> 1), xx - xa, th); a = b; if (j < t.s.length) th = clamp(Math.round(Math.sqrt(t.s[j + 1]) * 1.6), 1, lh - 6); }
      c.globalAlpha = 1; c.font = '14px DotGothic16, monospace'; const nx = X(end) + 6; c.fillStyle = sel ? '#ffd36b' : on ? '#ece7d3' : '#848cb0'; c.fillText((on ? '' : '†') + t.n + (R > 200 ? ' ' + Sim.sub(t.g) : ''), nx, y);
    });
    geo = { rows, lh };
  }
  function treeAt(e) { if (!geo) return 0; const i = Math.floor((e.clientY - tree.getBoundingClientRect().top - 18) / geo.lh), v = (geo.all || geo.rows)[i]; return v ? v.id || v : 0; }
  function openGroup(c) { group = c; hover = 0; $('treescroll').scrollTop = 0; drawTree(); }
  $('t-all').addEventListener('click', () => { if (view.sel) select(0); openGroup(''); });
  tree.addEventListener('pointermove', e => { const id = treeAt(e); if (id !== hover) { hover = id; drawTree(); } });
  tree.addEventListener('pointerleave', () => { hover = 0; drawTree(); });
  tree.addEventListener('click', e => { const id = treeAt(e); if (!id) return; if (geo.all) openGroup(id); else select(id); });

  /* ---------- 記録とお知らせ ---------- */
  function logItem(e) {
    const li = document.createElement('li'); li.className = e.type + (e.big ? ' big' : ''); const b = document.createElement('b'); b.textContent = e.title; if (e.big) { const t = document.createElement('small'); t.textContent = Sim.fmt(e.myr); li.append(t); } li.append(b, e.text); if (e.id) li.dataset.id = e.id; return li;
  }
  function drain() {
    for (const f of S.fx) { if (f.t === 'note') { const l = $(f.e.big ? 'chron' : 'log'), keep = l.scrollTop > 30, h0 = l.scrollHeight; l.prepend(logItem(f.e)); if (keep) l.scrollTop += l.scrollHeight - h0; while (l.children.length > (f.e.big ? 400 : 90)) l.lastChild.remove(); if (f.e.big) { if (f.e.type === 'dis') { toastQ = [f.e]; toastT = 0; } else { if (toastQ.length > 2) toastQ.shift(); toastQ.push(f.e); } } if (view.auto && f.e.id && f.e.type !== 'dead') { view.want = f.e.id; if (f.e.big) view.autoT = 0; } } else World.fx(f); }
    S.fx.length = 0;
  }
  for (const l of ['chron', 'log']) $(l).addEventListener('click', e => { const li = e.target.closest('li[data-id]'), id = li && +li.dataset.id; if (id && (alive(id) || rec(id))) select(id); }); // 古い種は系統樹からも消えていることがある
  function showLog(k) { for (const b of $('logtabs').children) { const on = b.dataset.log === k; b.setAttribute('aria-pressed', on); $(b.dataset.log).hidden = !on; } }
  $('logtabs').addEventListener('click', e => { if (e.target.dataset.log) showLog(e.target.dataset.log); });
  function toast(dt) {
    const t = $('toast'); if ((toastT -= dt) > 0) return; if (!toastQ.length) { t.hidden = true; return; }
    const e = toastQ.shift(); t.hidden = true; t.className = e.type; t.children[0].textContent = e.title; t.children[1].textContent = e.text; void t.offsetWidth; t.hidden = false; toastT = 5;
  }
  function panel() {
    const e = S.eff; for (const [k, , , , , f] of SL) { const [o, i] = outs[k]; o.textContent = f(e[k]); if (document.activeElement !== i || +i.value !== S.env[k]) i.value = S.env[k]; }
    $('drift').checked = S.drift; $('era').textContent = Sim.era(S); $('s-time').textContent = Sim.fmt(S.myr); $('s-o2').textContent = S.o2.toFixed(S.o2 < 10 ? 1 : 0) + '%'; $('s-temp').textContent = Math.round(e.temp) + '℃'; $('s-sp').textContent = S.species.length; story();
  }

  /* ---------- この星の道筋と、これまでの星 ---------- */
  const PAST = 'dot-planet-past', esc = t => { const s = document.createElement('span'); s.textContent = t; return s; };
  const route = s => { const o = []; for (const p of s.path || []) if (p[0] === 1 && o[o.length - 1] !== p[1]) o.push(p[1]); return o; };
  function favor() {
    const pick = (m, list) => list.map(c => [m[c], c]).sort((a, b) => b[0] - a[0]).slice(0, 2).map(v => Sim.CLS[v[1]].n).join('・');
    $('favor').replaceChildren(esc('いまの環境に向くのは'), Object.assign(esc('陸 ' + pick(now.land, Sim.LANDER)), { className: 'ld' }), Object.assign(esc('海 ' + pick(now.sea, Sim.SWIMMER)), { className: 'se' }));
  }
  let now = null;
  function story() {
    now = Sim.affinity(Object.assign({}, S.eff, { o2: S.flags.multi ? Sim.o2goal(S) : 21 }), S.luck || {}); favor();
    const L = S.lord || ['', '']; $('s-lord').textContent = S.flags.multi ? '陸の主役 ' + (L[1] ? Sim.CLS[L[1]].n : '空席') + '　海の主役 ' + (L[0] ? Sim.CLS[L[0]].n : '空席') : S.type || '';
    const r = route(S).slice(-7), p = $('path'), key = r.join() + S.type; if (p.dataset.k !== key) { p.dataset.k = key; p.replaceChildren(esc((S.type || 'この星') + (r.length ? ' 陸の主役:' : ''))); r.forEach((c, i) => { const b = esc((i ? '→ ' : '') + Sim.CLS[c].n); b.style.color = Sim.CLS[c].col; p.append(b); }); }
  }
  function readPast() { try { return JSON.parse(localStorage.getItem(PAST)) || []; } catch (e) { return []; } }
  function remember() { if (!S.flags.multi) return; const l = readPast(); l.unshift({ t: S.type || '名もない星', m: S.myr, r: route(S).slice(-8), e: Sim.era(S), i: S.species.some(x => Sim.isMind(x.g)) }); try { localStorage.setItem(PAST, JSON.stringify(l.slice(0, 30))); } catch (e) { /* 残せなくても遊べる */ } }
  function drawPast() { const l = readPast(); $('past').replaceChildren(...(l.length ? l.map(o => { const li = document.createElement('li'), b = document.createElement('b'); b.textContent = o.t + ' ' + Sim.fmt(o.m); if (o.i) b.className = 'mind'; li.append(b, (o.r.length ? o.r.map(c => Sim.CLS[c] ? Sim.CLS[c].n : '').join(' → ') : '陸に主役は現れなかった') + '。最後は「' + o.e + '」'); return li; }) : [Object.assign(document.createElement('li'), { textContent: '新しい星をはじめると、今の星の歩みがここに残る。' })])); }

  function start() { drawPast(); World.setState(S); mapSea = null; if (!S.flags.multi) view.x = 0; else if (!view.x) view.x = 1050 * Sim.SX; view.y = 118; group = ''; pics.clear(); $('log').replaceChildren(...S.log.slice(-90).reverse().map(logItem)); $('chron').replaceChildren(...S.chron.slice().reverse().map(logItem)); for (const f of S.fx) if (f.e && f.e.big) toastQ.push(f.e); S.fx.length = 0; select(0); panel(); drawTree(); meet(true); }
  function size() { const r = cv.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1), w = Math.round(r.width * d), h = Math.round(r.height * d); if (w && h && (cv.width !== w || cv.height !== h)) { cv.width = w; cv.height = h; if (!view.follow && !view.auto) view.z = World.homeZ(cv); } }
  new ResizeObserver(() => { size(); drawTree(); }).observe($('scene'));
  function loop(t) {
    const dt = Math.min(.1, (t - last) / 1000 || 0); last = t;
    const reading = zk.open; acc = Math.min(acc + dt * (reading ? 0 : speed) * (S.flags.multi ? 4.5 : 11) * (paused() ? .2 : 1), 24); const end = performance.now() + 12; while (acc >= 1 && !reading) { Sim.step(S); meet(); acc--; if (performance.now() > end) { acc = 0; break; } }
    if (S.fx.length) drain(); World.frame(dt); World.present(cv, dt); if (reading) zPaint($('z-pic'), zSel, Math.floor(t / 220)); else toast(dt); drawMap();
    if ((uiT -= dt) < 0) { uiT = .3; panel(); drawTree(); if (view.sel) card(); } if (view.sel) portrait();
    if ((saveT -= dt) < 0) { saveT = 10; save(); } requestAnimationFrame(loop);
  }
  addEventListener('pagehide', save);
  window.Game = { get state() { return S; }, run(n) { for (let i = 0; i < n; i++) { Sim.step(S); meet(); } drain(); }, select };
  loadZukan(); zCount(); showLog('chron'); size(); start(); setSpeed(1); requestAnimationFrame(loop);
})();
