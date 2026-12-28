(function () {
  'use strict';
  const $ = id => document.getElementById(id), KEY = 'dot-planet-v3', { clamp } = Sim;
  const cv = $('world'), tree = $('tree'), view = World.view;
  let S = load() || Sim.create(), speed = 1, lastSpeed = 1, acc = 0, last = 0, hover = 0, group = '', toastQ = [], toastT = 0, uiT = 0, saveT = 0, logSeen = null, atTitle = true;

  function load() { try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && (s.v === 3 || s.v === 4) && Array.isArray(s.species)) { if (s.v === 3) Sim.migrate(s); Sim.splitLog(s); s.fx = []; Sim.computeEnv(s); return s; } } catch (e) { /* 壊れた保存は無視 */ } return null; }
  /* 保存できなくても遊べるが、気づかずに閉じると歩みが消えるので、画面で知らせる。savedAt は最後に保存できた時点(まだ一度もなければ null) */
  let savedAt = S.step ? S.myr : null, failed = false;
  function save() {
    if (!atTitle || failed) try { localStorage.setItem(KEY, JSON.stringify(S)); failed = false; savedAt = S.myr; } catch (e) { failed = true; } // タイトルを開いたままのタブが、別のタブで進めた星を古い内容で上書きしないように
    if (zDirty) saveZukan(); if (sDirty) saveStars(); warn();
  }
  function warn() {
    const bad = failed || zDirty || sDirty, p = $('unsaved').firstElementChild, t = !bad ? '' : (failed ? '星を保存できていません。いま閉じると、' + (savedAt === null ? 'この星の歩み' : Sim.fmt(savedAt) + 'より後の歩み') + 'が消えます。' : '図鑑の新しい記録を保存できていません。') + 'ブラウザの空き容量や設定を確かめてください。';
    if (p.textContent !== t) p.textContent = t; $('unsaved').hidden = !bad; $('scene').classList.toggle('warned', bad); // 同じ文を入れ直すと、読み上げが何度もくり返される
    $('scene').style.setProperty('--warn', $('unsaved').offsetHeight + 'px');
  }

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
  $('drift').addEventListener('change', e => { Sim.setDrift(S, e.target.checked); panel(); });
  $('dis').addEventListener('click', e => { const d = e.target.dataset.d; if (d) { Sim.disaster(S, d); drain(); } });

  function setSpeed(v) { speed = v; if (v) lastSpeed = v; for (const b of document.querySelectorAll('[data-speed]')) b.setAttribute('aria-pressed', +b.dataset.speed === v); }
  document.querySelector('.seg').addEventListener('click', e => { if (e.target.dataset.speed) setSpeed(+e.target.dataset.speed); });
  function setAuto(v) { view.auto = v; view.star = null; view.autoT = 0; if (v) { view.follow = false; } else view.z = World.homeZ(cv); $('b-auto').setAttribute('aria-pressed', v); }
  $('b-auto').addEventListener('click', () => setAuto(!view.auto));
  function bare(v) { document.body.classList.toggle('bare', v); $('b-show').hidden = !v; }
  $('b-hide').addEventListener('click', () => bare(true)); $('b-show').addEventListener('click', () => bare(false));
  $('reset').addEventListener('click', () => openTitle('ti-pick')); $('b-title').addEventListener('click', () => openTitle('ti-main'));
  const openHelp = () => { logo($('h-logo'), 0); $('help').showModal(); }; $('b-help').addEventListener('click', openHelp); $('h-x').addEventListener('click', () => $('help').close());
  $('help').addEventListener('click', e => { if (e.target === $('help')) $('help').close(); }); // 外側の暗い所を押しても閉じる
  addEventListener('keydown', e => {
    if (document.querySelector('dialog[open]') || e.target.tagName === 'DIALOG') return; // 図鑑や遊び方を見ている間に、うしろの星を動かさない
    if (e.target.tagName === 'INPUT' || e.ctrlKey || e.metaKey || e.altKey) return;
    if (atTitle) { if (e.key === 'Escape') tiShow('ti-main'); else if (e.key === '?') openHelp(); return; }
    if (e.key === 'h' || e.key === 'H') bare(!document.body.classList.contains('bare'));
    else if ((e.key === 'm' || e.key === 'M') && snd && !e.repeat) turn();
    else if (e.key === '?') openHelp();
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
  const map = $('map'), PLACE = [['海', 0, 330], ['浅瀬', 330, 480], ['海辺', 480, 640], ['湿地', 640, 885], ['森', 885, 1230], ['草原', 1230, 1585], ['山', 1585, 2015], ['砂漠', 2015, 2435], ['海辺', 2435, 2590], ['海', 2590, 3040]].map(([n, a, b]) => [n, a * Sim.SX, b * Sim.SX]);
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

  /* ---------- 効果音 ---------- */
  const NKEY = 'dot-planet-sound', mix = Sound.mixer(), snd = Sound.player(); let loud = 'off';
  try { loud = Sound.level(localStorage.getItem(NKEY)); } catch (e) { /* 覚えていなくても、切から始められる */ }
  /* 音が出せない間の合図はためない。あとからまとめて鳴ると、何の音か分からないため */
  function hear(id) { if (id && loud !== 'off' && snd.ready) mix.push(id); }
  function volume() { const n = { off: '切', low: '小', high: '大' }[loud], b = $('b-sound'); b.textContent = '音 ' + n; b.setAttribute('aria-label', '効果音 ' + n); if (snd) snd.volume(Sound.VOLUME[loud]); }
  function turn() {
    loud = Sound.next(loud); try { localStorage.setItem(NKEY, loud); } catch (e) { /* 覚えられなくても、その場では切り替わる */ }
    volume(); if (loud === 'off') { mix.clear(); snd.hush(); } else { snd.unlock(); setTimeout(() => hear('pico'), 120); } // 大きさが分かるように、1つ鳴らす
  }
  if (!snd) loud = 'off'; else {
    $('b-sound').hidden = false; $('b-sound').addEventListener('click', turn);
    for (const k of ['pointerup', 'keydown']) addEventListener(k, () => { if (loud !== 'off' && !snd.ready) snd.unlock(); });
    document.addEventListener('visibilitychange', () => snd.sleep(document.hidden));
  }
  volume();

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
    $('c-desc').textContent = (x ? '' : t.l ? '星の海へ旅立った種。' : '絶滅した種。') + lifeOf(g, h);
    const T = g.kind === Sim.HETERO ? [['体の大きさ', g.size, '#ffd36b'], ['複雑さ', g.cx, '#c79bf2'], ['速さ', g.loco, '#5db7d8'], ['装甲', g.armor, '#b8bfcc'], ['感覚と脳', g.sense, '#8cc65a'], ['翼', g.fly, '#f2a0c0'], ['体温維持', g.warm, '#f2705a']] : [['体の大きさ', g.size, '#ffd36b'], ['複雑さ', g.cx, '#c79bf2']];
    $('c-bars').innerHTML = T.filter(v => v[1] > .02).map(([n, v, c]) => '<div class="tr"><span>' + n + '</span><i style="--w:' + Math.round(v * 100) + '%;--c:' + c + '" role="img" aria-label="' + Math.round(v * 100) + '%"></i></div>').join('');
    const p = rec(x ? x.parent : t.p), m0 = x ? x.bornMyr : t.m;
    $('c-line').textContent = '好む気温 ' + Math.round(g.topt) + '℃。' + (p ? p.n + 'から分かれて' : '生まれて') + Sim.fmt((x ? S.myr : t.e) - m0) + (x ? '。' : t.l ? 'で旅立った。' : 'で絶滅。');
    const v = x && S.civ && Sim.isMind(g) && (S.civ.k || S.civ.c) === Sim.mindKey(g) ? Sim.civInfo(S) : null; $('c-civ').hidden = !v; if (v) $('c-civ').textContent = '文明の段階は「' + v.stage + '」。' + (v.stage === '宇宙' ? '旅立ち' : '次の段階') + 'まで' + v.rate + '%。';
    $('c-path').textContent = pathOf(g.c); $('c-follow').hidden = $('c-slow').hidden = !x; followLabel();
  }
  const lifeOf = (g, h) => Sim.HAB[h] + 'に' + (g.kind === Sim.PHOTO && g.cx >= .22 ? '生える・' : 'すむ・') + Sim.FOOD(g);
  const SKY = ['#0f2140', '#23699f', '#3f94b8', '#7fb9c0', '#6f9d86', '#5f9a72', '#b5c777', '#f0d29a', '#9aa9bd', '#c9d8e8'], GROUND = ['', '', '', '#d9b877', '#5f5238', '#4f5a38', '#a47e4e', '#d8a058', '#766c69', '#eef3f5'];
  const pics = new Map();
  function portrait() {
    const x = alive(view.sel), t = x ? null : rec(view.sel); if (!x && !t) return; let s;
    if (x) s = Sprites.get(x, Sim.civLv(S, x.g)); else { s = pics.get(t.id); if (!s) { s = Sprites.render(t.g); if (pics.size > 40) pics.clear(); pics.set(t.id, s); } }
    const g = (x || t).g, c = $('portrait'), f = s.frames[Math.floor(performance.now() / 220) % s.frames.length], h = x ? Sim.mainHab(x) : t.at;
    paintPic(c, f, s, g, x ? SKY[h] : '#5b5a63', h > 2 ? (x ? GROUND[h] : '#3c3a45') : '');
  }
  function paintPic(c, f, s, g, back, ground) {
    const q = c.getContext('2d'); q.imageSmoothingEnabled = false; q.fillStyle = back; q.fillRect(0, 0, 88, 66); if (ground) { q.fillStyle = ground; q.fillRect(0, 58, 88, 8); }
    const k = Math.max(1, Math.min(5, Math.floor(Math.min(84 / s.w, 56 / s.h)))), fit = Math.min(1, 84 / s.w, 58 / s.h), w = Math.round(s.w * k * fit), hh = Math.round(s.h * k * fit);
    q.drawImage(f, Math.round(44 - w / 2), ground && g.fly <= .4 && g.cx >= .22 ? 60 - hh : Math.round(33 - hh / 2), w, hh);
  }

  /* ---------- 生き物図鑑 ---------- */
  const ZKEY = 'dot-planet-zukan', zk = $('zukan'), SKEY = 'dot-planet-zukan-stars', zpics = new Map(); let book = {}, stars = {}, zSel = '', zIn = '', zStar = '', zTab = 'life', zDirty = false, sDirty = false;
  /* いま開いている図鑑。星の種類を選んでいれば、その種類の星で出会ったものだけ */
  const zBook = () => zStar ? stars[zStar] || {} : book;
  function readZukan() { try { return Zukan.parse(localStorage.getItem(ZKEY)); } catch (e) { return { book: {}, broken: false }; } }
  function loadZukan() {
    const r = readZukan(); book = r.book;
    if (r.broken) try { localStorage.setItem(ZKEY + '-broken', localStorage.getItem(ZKEY)); localStorage.removeItem(ZKEY); } catch (e) { /* 控えを残せなくても遊べる */ }
  }
  function readStars() { try { const t = localStorage.getItem(SKEY); return t === null ? null : Zukan.parseStars(t); } catch (e) { return null; } }
  function loadStars() {
    const r = readStars(); stars = r && !r.broken ? r.stars : Zukan.seedStars(book, readPast().map(o => o.t));
    if (r && r.broken) try { localStorage.setItem(SKEY + '-broken', localStorage.getItem(SKEY)); } catch (e) { /* 控えを残せなくても遊べる */ }
    if (!r || r.broken) try { localStorage.setItem(SKEY, Zukan.stringifyStars(stars)); } catch (e) { sDirty = true; }
  }
  function saveStars() {
    const r = readStars(); if (r) stars = Zukan.mergeStars(r.stars, stars);
    try { localStorage.setItem(SKEY, Zukan.stringifyStars(stars)); sDirty = false; } catch (e) { sDirty = true; }
    $('z-error').hidden = !zDirty && !sDirty; warn();
  }
  function saveZukan() {
    book = Zukan.merge(readZukan().book, book); // 別のタブで増えた記録を消さない
    try { localStorage.setItem(ZKEY, Zukan.stringify(book)); zDirty = false; } catch (e) { zDirty = true; }
    $('z-error').hidden = !zDirty && !sDirty; warn(); zCount();
  }
  function zCount() { const n = Object.keys(book).length + ' / ' + Zukan.total(book); $('z-count').textContent = $('z-total').textContent = n; $('z-new').hidden = !Object.values(book).some(r => !r.s); }
  function meet(old) { if ((old ? Zukan.backfill : Zukan.scan)(book, S).length) { saveZukan(); if (!old) hear('pico'); } if (Zukan.visit(stars, S, old)) saveStars(); }
  function zPic(id) {
    const r = zBook()[id], key = r ? id : '?' + id; let p = zpics.get(key); if (p) return p;
    const g = r ? r.g : Zukan.sample(id), s = Sprites.render(g); p = { g, s, frames: s.frames };
    if (!r) { const c = document.createElement('canvas'), q = c.getContext('2d'); c.width = s.w; c.height = s.h; q.drawImage(s.frames[0], 0, 0); q.globalCompositeOperation = 'source-in'; q.fillStyle = '#4a5688'; q.fillRect(0, 0, s.w, s.h); p.frames = [c]; }
    zpics.set(key, p); return p;
  }
  /* タイトルと遊び方の題字。1文字を5×7の点で持ち、2倍にして描く。下には、細胞から宇宙へ行く人までを並べる */
  const GLYPH = { P: '1e11111e101010', I: '0e04040404040e', X: '11110a040a1111', E: '1f10101e10101f', L: '1010101010101f', S: '0f10100e01011e', T: '1f040404040404', A: '0e11111f111111' };
  let parade = null;
  function logo(c, f) { // f は行進の何コマ目か
    const q = c.getContext('2d');
    const dot = (col, x, y, w = 1, h = 1) => { q.fillStyle = col; q.fillRect(x, y, w, h); }, sky = ['#0b0e1a', '#121736', '#1f2452', '#3a2f63', '#6b3f6b'];
    for (let y = 0; y < 56; y++) dot(sky[Math.min(4, Math.floor((y + (y % 2 ? 1.5 : 0)) / 11.5))], 0, y, 176, 1);
    for (let i = 0; i < 46; i++) dot(i % 5 ? '#8f9ac4' : '#fff6d0', (i * 61 + 7) % 176, (i * 29 + 3) % 40);
    dot('#2b2140', 0, 56, 176, 8); dot('#5f9a72', 0, 56, 176, 2); for (let x = 2; x < 176; x += 7) dot('#8cc65a', x, 55);
    const word = (col, dx, dy) => { let x = 18; for (const ch of 'PIXEL STELLA') { const g = GLYPH[ch]; if (g) for (let r = 0; r < 7; r++) { const v = parseInt(g.slice(r * 2, r * 2 + 2), 16); for (let b = 0; b < 5; b++) if (v >> (4 - b) & 1) dot(col || ['#fff6d0', '#ffe08a', '#ffd36b', '#ffb84a', '#ff9a4a', '#f2705a', '#d94f7a'][r], x + b * 2 + dx, 7 + r * 2 + dy, 2, 2); } x += g ? 12 : 8; } };
    for (const [a, b] of [[-1, 0], [1, 0], [0, -1], [0, 1], [1, 1], [2, 2]]) word('#1d1730', a, b); word('', 0, 0);
    parade = parade || [['prot/hunter', { size: .1 }, 0, 6], ['fish/bony', { size: .12 }, 0, 6], ['amph/newt', { size: .15 }, 0, 0], ['dino/theropod', { size: .3 }, 0, 0], ['mind:mamm', { size: .22 }, 1, 0], ['mind:mamm', { size: .22 }, 5, 0]].map(([id, look, lv, up]) => [Sprites.render(Object.assign(Zukan.sample(id), look), lv), up]);
    const gap = (168 - parade.reduce((n, [s]) => n + s.w, 0)) / parade.length; let x = 4 + gap / 2; for (const [s, up] of parade) { q.drawImage(s.frames[f % s.frames.length], Math.round(x), 58 - s.h - up); x += s.w + gap; }
  }
  /* 星の絵 [海, 陸, 高い所, 陸の多さ]。模様は番号から決め、いつも同じ形にする */
  const PLANET = { calm: ['#3a7fb8', '#5f9f42', '#eef3f5', .5], water: ['#23699f', '#6fae5a', '#8fd0e0', .08], sand: ['#c58a52', '#efc678', '#f7e2ae', .55], ice: ['#7fa8c9', '#eef3f5', '#ffffff', .62], jungle: ['#1f6a5c', '#2f8a3a', '#7cc04a', .72], volcano: ['#3a2a30', '#5d4540', '#ff7a2e', .6], bright: ['#5db7d8', '#e8d95a', '#fff6c8', .5], dim: ['#23294f', '#4b4a72', '#7a78a8', .5] };
  function starPaint(c, id, met = !!stars[id]) {
    const q = c.getContext('2d'), P = PLANET[id], n = Zukan.STARS.findIndex(s => s.id === id) + 1; q.fillStyle = '#0b0e1a'; q.fillRect(0, 0, 88, 66);
    const hash = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7 + n * 74.7) * 43758.5453; return v - Math.floor(v); }, soft = (x, y) => { const a = Math.floor(x), b = Math.floor(y), u = x - a, v = y - b, s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v); return (hash(a, b) * (1 - s) + hash(a + 1, b) * s) * (1 - t) + (hash(a, b + 1) * (1 - s) + hash(a + 1, b + 1) * s) * t; };
    if (met) for (let i = 0; i < 16; i++) { q.fillStyle = i % 4 ? '#6d7599' : '#ece7d3'; q.fillRect(Math.floor(hash(i, 50) * 44) * 2, Math.floor(hash(i, 60) * 33) * 2, 1, 1); }
    for (let y = -12; y <= 12; y++) for (let x = -12; x <= 12; x++) {
      if (x * x + y * y > 150) continue; const h = soft(x / 4.2 + 20, y / 3.4 + 20) * .7 + soft(x / 1.9 + 50, y / 1.7 + 50) * .3;
      q.fillStyle = !met ? '#4a5688' : h > 1 - P[3] * .28 - (id === 'ice' && Math.abs(y) > 8 ? .3 : 0) ? P[2] : h > .74 - P[3] * .5 ? P[1] : P[0]; q.fillRect(44 + x * 2, 32 + y * 2, 2, 2);
      if (met && x + y > 7 + (x & 1)) { q.fillStyle = '#0b0e1a66'; q.fillRect(44 + x * 2, 32 + y * 2, 2, 2); }
    }
  }
  /* 星の絵は動かないので、選んだときに一度だけ描く */
  function zPaint(c, id, i) { if (id.startsWith('star:')) return; const r = zBook()[id], p = zPic(id); paintPic(c, p.frames[i % p.frames.length], p.s, p.g, r ? SKY[r.h] : '#11152a', r ? GROUND[r.h] : ''); }
  function zTile(id, slot) {
    const b = document.createElement('button'), c = document.createElement('canvas'), t = document.createElement('span'), mine = zBook(), pic = slot ? Zukan.cover(mine, slot.id) || slot.kinds[0] : id, r = mine[pic], known = slot ? Zukan.cover(book, slot.id) : book[id]; // ほかの種類の星で出会っていれば、名前は伏せない
    c.width = 88; c.height = 66; c.setAttribute('aria-hidden', 'true'); t.textContent = known ? Zukan.nameOf(id) : '？？？'; b.dataset.id = id; b.className = r ? '' : 'yet'; if (!r) b.setAttribute('aria-label', known ? Zukan.nameOf(id) + '（この種類の星ではまだ出会っていない）' : 'まだ出会っていない生き物'); b.append(c, t);
    if ((zStar ? known : r) && slot && slot.kinds.length > 1) { const n = document.createElement('small'); n.textContent = Zukan.progress(mine, id).join(' / '); b.append(n); }
    if (!zStar && (slot ? slot.kinds.some(i => book[i] && !book[i].s) : r && !r.s)) { const n = document.createElement('em'); n.textContent = 'NEW'; b.append(n); }
    zPaint(c, pic, 0); return b;
  }
  function zTabs() {
    for (const b of $('z-tabs').children) b.setAttribute('aria-pressed', b.dataset.tab === zTab);
    $('z-stars').textContent = Object.keys(stars).length + ' / ' + Zukan.STARS.length;
  }
  function zOpen(tab, star) { zTab = tab; zStar = star || ''; zpics.clear(); zTabs(); }
  const starInfo = id => { const s = Zukan.STARS.find(s => s.id === id); return { n: s.n, text: Sim.TYPES.find(t => t[0] === s.n)[1], met: !!stars[id], count: Object.keys(stars[id] || {}).length }; };
  /* 星の種類の一覧 */
  function zStarList() {
    zOpen('star'); zIn = ''; $('z-nav').hidden = true; const d = document.createElement('div'); d.className = 'z-grid';
    for (const { id } of Zukan.STARS) {
      const i = starInfo(id), b = document.createElement('button'), c = document.createElement('canvas'), t = document.createElement('span'); c.width = 88; c.height = 66; c.setAttribute('aria-hidden', 'true'); starPaint(c, id);
      b.dataset.id = 'star:' + id; b.className = i.met ? '' : 'yet'; t.textContent = i.met ? i.n : '？？？'; if (!i.met) b.setAttribute('aria-label', 'まだ訪れていない星'); b.append(c, t);
      if (i.met) { const n = document.createElement('small'); n.textContent = i.count + ' / ' + Zukan.total(book); b.append(n); }
      d.append(b);
    }
    $('z-list').replaceChildren(d); $('z-list').scrollTop = 0;
  }
  function zStarShow(id) {
    const i = starInfo(id); zSel = 'star:' + id; for (const b of $('z-list').querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.id === zSel);
    $('z-name').textContent = i.met ? i.n : '？？？'; $('z-name').style.color = i.met ? 'var(--sun)' : ''; $('z-sp').textContent = i.met ? '出会った生き物 ' + i.count + ' / ' + Zukan.total(book) : 'まだ訪れていない';
    $('z-when').textContent = i.met ? i.text : '「新しい星」で選ぶか、おまかせではじめると訪れられる。'; $('z-life').textContent = i.met && S.step && Zukan.starOf(S.type) === id ? 'いま眺めている星。' : ''; starPaint($('z-pic'), id);
  }
  /* c が空なら分類の一覧、分類なら、そのなかまの一覧 */
  function zList(c) {
    zIn = c; const groups = new Map(), kinds = c ? Zukan.SLOTS.find(s => s.id === c).kinds : [];
    const star = zStar ? starInfo(zStar) : null; $('z-nav').hidden = !c && !star; $('z-back').textContent = !star ? '全体にもどる' : c ? star.n + 'にもどる' : '星の一覧にもどる';
    if (c) { $('z-class').textContent = (star ? star.n + 'の' : '') + Sim.CLS[c].n; $('z-class').style.color = Sim.CLS[c].col; $('z-part').textContent = Zukan.progress(zBook(), c).join(' / '); }
    else if (star) { $('z-class').textContent = star.n; $('z-class').style.color = 'var(--sun)'; $('z-part').textContent = star.count + ' / ' + Zukan.total(book); }
    for (const [name, id, slot] of c ? kinds.map(id => ['', id]) : Zukan.shown(book).map(s => [s.group, s.id, s])) {
      if (!groups.has(name)) { const h = document.createElement('h3'), d = document.createElement('div'); h.textContent = name; d.className = 'z-grid'; groups.set(name, name ? [h, d] : [d]); }
      groups.get(name).at(-1).append(zTile(id, slot));
    }
    $('z-list').replaceChildren(...[...groups.values()].flat()); $('z-list').scrollTop = 0;
  }
  const zButton = id => $('z-list').querySelector('button[data-id="' + id + '"]');
  function zShow(id) {
    const slot = Zukan.SLOTS.find(s => s.id === id), mine = zBook(), one = slot ? Zukan.cover(mine, id) || (zStar && Zukan.cover(book, id)) || slot.kinds[0] : id, r = mine[one], known = r || book[one]; zSel = one;
    for (const b of $('z-list').querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.id === id);
    $('z-name').textContent = known ? Zukan.nameOf(one) : '？？？'; $('z-name').style.color = known ? Sim.CLS[known.g.c].col : '';
    $('z-sp').textContent = r ? r.n : known ? 'この種類の星では、まだ出会っていない' : 'まだ出会っていない'; $('z-when').textContent = r ? r.t + 'の' + Sim.fmt(r.m) + 'に出会った' : known ? 'はじめて出会ったのは' + known.t + '。' : Zukan.hint(book, id);
    $('z-life').textContent = r ? lifeOf(r.g, r.h) : ''; zPaint($('z-pic'), one, 0);
  }
  const zNext = ids => { const b = zBook(); return ids.find(i => b[i] && !b[i].s) || ids.find(i => b[i]) || ids[0]; };
  function zPick(id) {
    if (id.startsWith('star:')) { const s = id.slice(5); if (!stars[s]) return zStarShow(s); zOpen('star', s); zList(''); zStarShow(s); $('z-back').focus(); return; }
    const slot = zIn ? null : Zukan.SLOTS.find(s => s.id === id);
    if (slot && slot.kinds.length > 1 && Zukan.cover(book, id)) { zList(id); zShow(zNext(slot.kinds)); $('z-back').focus(); } else zShow(id);
  }
  function openZukan() {
    if (zDirty) saveZukan(); if (sDirty) saveStars(); zOpen('life'); zList(''); zk.showModal();
    zShow(Zukan.slotOf(zNext(Zukan.shown(book).flatMap(s => s.kinds))));
  }
  $('z-back').addEventListener('click', () => {
    const c = zIn, s = zStar; if (!c && s) { zStarList(); zStarShow(s); zButton('star:' + s).focus(); return; }
    zList(''); zShow(c); zButton(c).focus();
  });
  $('z-tabs').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.tab === 'star') { zStarList(); zStarShow(Zukan.starOf(S.type) || Zukan.STARS[0].id); } else { zOpen('life'); zList(''); zShow(Zukan.slotOf(zNext(Zukan.shown(book).flatMap(s => s.kinds)))); }
  });
  $('b-zukan').addEventListener('click', openZukan); $('z-x').addEventListener('click', () => zk.close());
  $('z-list').addEventListener('click', e => { const b = e.target.closest('button'); if (b) zPick(b.dataset.id); });
  zk.addEventListener('close', () => { let n = 0; for (const r of Object.values(book)) if (!r.s) { r.s = 1; n++; } if (n) saveZukan(); });

  /* ---------- 系統樹 ----------
   * 全体: 分類ごとの栄枯盛衰を帯の太さで表す / 分類を選ぶと、その中の種の枝分かれを表す */
  /* 全体をいつも同じ幅に詰めると、長く遊んだ星では1ドット進むのに何十ステップもかかり、止まって見える。ふだんは最近の RECENT ステップだけを映す */
  const RECENT = 6000; let geo = null, whole = false;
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
    const rows = ORDER.filter(c => S.cls[c]), { c, W, H, lh } = prep(rows.length, 17), L = W < 520 ? 104 : 132, R = 34, from = whole ? 0 : Math.max(0, S.step - RECENT), X = s => Math.round(L + (s - from) / Math.max(400, S.step - from) * (W - L - R)), Y = i => 18 + i * lh + (lh >> 1);
    $('t-all').hidden = true; $('t-span').hidden = S.step <= RECENT; $('t-span').textContent = whole ? '最近だけ見る' : '最初から見る'; $('t-name').textContent = ''; $('t-help').textContent = '帯の太さは個体数。' + (fine ? 'クリック' : 'タップ') + 'でその分類の種を見る';
    marks(c, X, H, L, W - R);
    const n = {}; for (const x of S.species) n[x.g.c] = (n[x.g.c] || 0) + 1;
    rows.forEach((k, i) => {
      const q = Sim.CLS[k], r = S.cls[k], y = Y(i), on = hover === k, a = r.s, half = (lh - 3) / 2, x0 = X(Math.max(r.b, from));
      if (on) { c.fillStyle = '#232b50'; c.fillRect(0, y - (lh >> 1), W, lh); }
      const pi = rows.indexOf(r.p); if (pi >= 0 && r.b >= from) { c.fillStyle = '#5c6796'; const yp = Y(pi); for (let yy = Math.min(y, yp); yy <= Math.max(y, yp); yy += 3) c.fillRect(x0, yy, 1, 2); }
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
    const gone = !S.species.some(x => x.g.c === group), press = fine ? 'クリック' : 'タップ'; // 絶滅した分類は、時間が進んでも絵が変わらない。止まったと間違えないように、はっきり示す
    $('t-all').hidden = false; $('t-all').classList.toggle('gone', gone); $('t-span').hidden = true; $('t-name').textContent = q.n + (gone ? '（絶滅）' : ''); $('t-name').style.color = q.col;
    $('t-help').textContent = gone ? (rows.length ? '昔の種は' + press + 'で見られる' : '') : '今いるのは' + mem.filter(t => live.has(t.id)).length + '種。絶滅した種も' + press + 'で見られる';
    if (!rows.length) { c.font = '14px DotGothic16, monospace'; c.fillStyle = '#848cb0'; c.fillText('ずっと昔に絶滅して、種の記録は残っていない。', 6, 28); }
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
  $('t-span').addEventListener('click', () => { whole = !whole; drawTree(); });
  $('t-all').addEventListener('click', () => { if (view.sel) select(0); openGroup(''); });
  tree.addEventListener('pointermove', e => { const id = treeAt(e); if (id !== hover) { hover = id; drawTree(); } });
  tree.addEventListener('pointerleave', () => { hover = 0; drawTree(); });
  tree.addEventListener('click', e => { const id = treeAt(e); if (!id) return; if (geo.all) openGroup(id); else select(id); });

  /* ---------- 記録とお知らせ ---------- */
  function logItem(e) {
    const li = document.createElement('li'); li.className = e.type + (e.big ? ' big' : ''); const b = document.createElement('b'); b.textContent = e.title; if (e.big) { const t = document.createElement('small'); t.textContent = Sim.fmt(e.myr); li.append(t); } li.append(b, e.text); if (e.id) li.dataset.id = e.id; return li;
  }
  function drain() {
    for (const f of S.fx) { hear(Sound.cueOf(f)); if (f.t === 'note') { const l = $(f.e.big ? 'chron' : 'log'), keep = l.scrollTop > 30, h0 = l.scrollHeight; l.prepend(logItem(f.e)); if (keep) l.scrollTop += l.scrollHeight - h0; while (l.children.length > (f.e.big ? 400 : 90)) l.lastChild.remove(); if (f.e.big) { if (f.e.type === 'dis') { toastQ = [f.e]; toastT = 0; } else { if (toastQ.length > 2) toastQ.shift(); toastQ.push(f.e); } } if (view.auto && f.e.id && f.e.type !== 'dead') { view.want = f.e.id; if (f.e.big) view.autoT = 0; } } else World.fx(f); }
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
    { const w = Sim.causes(S), t = w.length ? 'つまみの値からのずれ: ' + w.join('・') : ''; if ($('why').textContent !== t) $('why').textContent = t; $('why').hidden = !t; }
    $('drift').checked = S.drift; $('era').textContent = Sim.era(S); $('s-time').textContent = Sim.fmt(S.myr); $('s-o2').textContent = S.o2.toFixed(S.o2 < 10 ? 1 : 0) + '%'; $('s-temp').textContent = Math.round(e.temp) + '℃'; $('s-sp').textContent = S.species.length;
    const v = Sim.civInfo(S); $('s-civ').hidden = !v; if (v) $('s-civ').textContent = '文明の段階 ' + v.stage; story();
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
    now = Sim.affinity(Object.assign({}, S.eff, S.eff.calm, { o2: S.flags.multi ? Sim.o2goal(S) : 21 }), S.luck || {}); favor();
    const L = S.lord || ['', '']; $('s-lord').textContent = S.flags.multi ? '陸の主役 ' + (L[1] ? Sim.CLS[L[1]].n : '空席') + '　海の主役 ' + (L[0] ? Sim.CLS[L[0]].n : '空席') : S.type || '';
    const r = route(S).slice(-7), p = $('path'), key = r.join() + S.type + p.clientWidth; if (p.dataset.k !== key) { p.dataset.k = key; p.replaceChildren(esc((S.type || 'この星') + (r.length ? ' 陸の主役:' : ''))); r.forEach((c, i) => { const b = esc((i ? '→ ' : '') + Sim.CLS[c].n); b.style.color = Sim.CLS[c].col; p.append(b); }); while (p.scrollWidth > p.clientWidth && p.children.length > 2) p.children[1].remove(); } // 入りきらないときは古いほうから省き、今の主役を必ず見せる
  }
  function readPast() { try { return JSON.parse(localStorage.getItem(PAST)) || []; } catch (e) { return []; } }
  function remember() { if (!S.flags.multi) return; const l = readPast(); l.unshift({ t: S.type || '名もない星', m: S.myr, r: route(S).slice(-8), e: Sim.era(S), i: S.species.some(x => Sim.isMind(x.g)) || (S.left || []).length > 0, l: S.left || [] }); try { localStorage.setItem(PAST, JSON.stringify(l.slice(0, 30))); } catch (e) { /* 残せなくても遊べる */ } }
  function pastItem(o) { const li = document.createElement('li'), b = document.createElement('b'); b.textContent = o.t + ' ' + Sim.fmt(o.m); if (o.i) b.className = 'mind'; li.append(b, (o.r.length ? o.r.map(c => Sim.CLS[c] ? Sim.CLS[c].n : '').join(' → ') : '陸に主役は現れなかった') + '。最後は「' + o.e + '」' + (o.l && o.l.length ? '。' + o.l.map(c => Sim.MIND[c]).filter(Boolean).join('と') + 'が、星の海へ旅立った' : '')); return li; }
  const noPast = () => Object.assign(document.createElement('li'), { textContent: '新しい星をはじめると、今の星の歩みがここに残る。' });
  function drawPast() { const l = readPast(); $('past').replaceChildren(...(l.length ? l.map(pastItem) : [noPast()])); }

  /* ---------- タイトル画面 ---------- */
  let tiPick = '';
  const starPic = id => { const c = document.createElement('canvas'); c.width = 88; c.height = 66; c.setAttribute('aria-hidden', 'true'); if (id) starPaint(c, id, true); else luckyPaint(c); return c; };
  /* おまかせの絵。8種類の星の色を1つに集め、真ん中に「？」を置く */
  function luckyPaint(c) {
    const q = c.getContext('2d'), P = Object.values(PLANET); q.fillStyle = '#0b0e1a'; q.fillRect(0, 0, 88, 66);
    for (let y = -12; y <= 12; y++) for (let x = -12; x <= 12; x++) if (x * x + y * y <= 150) { q.fillStyle = P[Math.floor((Math.atan2(y, x) / Math.PI + 1) * 4) % 8][1]; q.fillRect(44 + x * 2, 32 + y * 2, 2, 2); }
    for (const [col, d] of [['#1d1730', 2], ['#fff6d0', 0]]) ['01110', '10001', '00001', '00110', '00100', '00000', '00100'].forEach((r, j) => [...r].forEach((v, i) => { if (+v) { q.fillStyle = col; q.fillRect(35 + i * 4 + d, 19 + j * 4 + d, 4, 4); } }));
  }
  function tiShow(id) {
    for (const v of ['ti-main', 'ti-pick', 'ti-list']) $(v).hidden = v !== id; $('title').scrollTop = 0;
    if (id === 'ti-main') {
      const civ = Sim.civInfo(S), n = readPast().length; $('ti-go').hidden = !S.step; $('ti-now').textContent = (S.type || '名もない星') + ' ' + Sim.fmt(S.myr) + '。' + Sim.era(S) + (civ ? '、文明の段階は' + civ.stage : '');
      $('ti-count').textContent = n ? n + 'この星の歩み' : 'まだない'; tiBook(); $(S.step ? 'ti-go' : 'ti-new').focus();
    } else {
      if (id === 'ti-pick') {
        const tile = (key, name) => { const b = document.createElement('button'), t = document.createElement('span'); t.textContent = name; b.dataset.star = key; b.append(starPic(key), t); if (key && !stars[key]) { const n = document.createElement('em'); n.textContent = 'はじめて'; b.append(n); } return b; };
        $('ti-stars').replaceChildren(tile('', 'おまかせ'), ...Zukan.STARS.map(s => tile(s.id, s.n))); tiChoose('');
        $('ti-warn').hidden = !S.step; $('ti-warn').textContent = '今の' + (S.type || '星') + '（' + Sim.fmt(S.myr) + '）はここで終わり、続きは見られなくなる。' + (S.flags.multi ? '歩みは「これまでの星」に残る。' : 'まだ若い星なので、「これまでの星」には残らない。');
      } else $('ti-log').replaceChildren(...(readPast().map(o => { const li = pastItem(o), d = document.createElement('div'), id = Zukan.starOf(o.t); d.append(...li.childNodes); if (id) li.append(starPic(id)); li.append(d); return li; })));
      if (id === 'ti-list' && !$('ti-log').children.length) $('ti-log').append(noPast());
      $(id).querySelector('h2').focus();
    }
  }
  function tiBook() { $('ti-book').textContent = $('z-count').textContent; }
  function tiChoose(id) {
    tiPick = id; for (const b of $('ti-stars').children) b.setAttribute('aria-pressed', b.dataset.star === id);
    $('ti-name').textContent = id ? starInfo(id).n : 'おまかせ'; $('ti-text').textContent = id ? starInfo(id).text : 'どの種類の星になるかは、はじめてからのお楽しみ。'; $('ti-start').textContent = id ? 'この星ではじめる' : 'おまかせではじめる';
  }
  function openTitle(id) { save(); atTitle = true; if (snd) snd.hush(); $('title').hidden = false; $('app').inert = true; tiShow(id); }
  function leaveTitle() { atTitle = false; acc = 0; $('title').hidden = true; $('app').inert = false; cv.focus(); }
  function begin() {
    if (S.step) remember(); const drift = S.drift; S = Sim.create(tiPick ? starInfo(tiPick).n : ''); Sim.setDrift(S, drift); // 切にしたのに、星を変えるたびに入に戻ると、勝手に環境が変わって見える
    savedAt = null; toastQ = []; toastT = 0; start(); leaveTitle(); meet(true); save();
  }
  $('ti-go').addEventListener('click', leaveTitle); $('ti-new').addEventListener('click', () => tiShow('ti-pick')); $('ti-past').addEventListener('click', () => tiShow('ti-list'));
  $('ti-zukan').addEventListener('click', openZukan); zk.addEventListener('close', tiBook); $('ti-help').addEventListener('click', openHelp);
  $('ti-stars').addEventListener('click', e => { const b = e.target.closest('button'); if (b) tiChoose(b.dataset.star); }); $('ti-start').addEventListener('click', begin);
  for (const b of document.querySelectorAll('.ti-back')) b.addEventListener('click', () => tiShow('ti-main'));

  function start() { mix.clear(); if (snd) snd.hush(); World.cues.length = 0; drawPast(); World.setState(S); mapSea = null; if (!S.flags.multi) view.x = 0; else if (!view.x) view.x = 1050 * Sim.SX; view.y = 118; group = ''; whole = false; pics.clear(); $('log').replaceChildren(...S.log.slice(-90).reverse().map(logItem)); $('chron').replaceChildren(...S.chron.slice().reverse().map(logItem)); for (const f of S.fx) if (f.e && f.e.big) toastQ.push(f.e); S.fx.length = 0; select(0); panel(); drawTree(); if (S.step) meet(true); } // まだ始めていない星は、図鑑の「訪れた星」に数えない
  function size() { const r = cv.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1), w = Math.round(r.width * d), h = Math.round(r.height * d); if (w && h && (cv.width !== w || cv.height !== h)) { cv.width = w; cv.height = h; if (!view.follow && !view.auto) view.z = World.homeZ(cv); } }
  new ResizeObserver(() => { size(); drawTree(); }).observe($('scene'));
  new ResizeObserver(() => { const h = $('hud'); if (h.offsetHeight) $('scene').style.setProperty('--hud', h.offsetTop + h.offsetHeight + 'px'); }).observe($('hud')); // 文明の行が出ると高さが変わるので、小さなカードの位置を合わせる
  const calm = matchMedia('(prefers-reduced-motion:reduce)');
  function loop(t) {
    const dt = Math.min(.1, (t - last) / 1000 || 0); last = t;
    if (atTitle) { if (zk.open) zPaint($('z-pic'), zSel, Math.floor(t / 220)); else if (!$('ti-main').hidden && (uiT -= dt) < 0) { uiT = .22; logo($('ti-logo'), calm.matches ? 0 : Math.floor(t / 220)); } requestAnimationFrame(loop); return; }
    const reading = zk.open || $('help').open; acc = Math.min(acc + dt * (reading ? 0 : speed) * (S.flags.multi ? 4.5 : 11) * (paused() ? .2 : 1), 24); const end = performance.now() + 12; while (acc >= 1 && !reading) { Sim.step(S); meet(); acc--; if (performance.now() > end) { acc = 0; break; } }
    if (S.fx.length) drain(); World.frame(dt); World.present(cv, dt); World.cues.splice(0).forEach(hear); if (loud !== 'off' && snd.ready) snd.run(mix.tick(t / 1000, speed)); if (zk.open) zPaint($('z-pic'), zSel, Math.floor(t / 220)); else if (!reading) toast(dt); drawMap();
    if ((uiT -= dt) < 0) { uiT = .3; panel(); drawTree(); if (view.sel) card(); } if (view.sel) portrait();
    if ((saveT -= dt) < 0) { saveT = 10; save(); } requestAnimationFrame(loop);
  }
  $('b-save').addEventListener('click', save);
  addEventListener('beforeunload', e => { save(); if (failed) e.preventDefault(); }); // 保存できないまま閉じようとしたら、ブラウザに確かめてもらう
  addEventListener('pagehide', save);
  window.Game = { get state() { return S; }, run(n) { for (let i = 0; i < n; i++) { Sim.step(S); meet(); } drain(); }, select };
  loadZukan(); loadStars();
  if (Zukan.tidy(book, stars)) try { localStorage.setItem(ZKEY, Zukan.stringify(book)); localStorage.setItem(SKEY, Zukan.stringifyStars(stars)); } catch (e) { zDirty = sDirty = true; } // saveZukan は保存ずみの記録を優先するので、直した名前はそのまま書きこむ
  zCount(); showLog('chron'); size(); start(); setSpeed(1); logo($('ti-logo'), 0); openTitle('ti-main'); requestAnimationFrame(loop);
})();
