/* 効果音。前半は「どの音を鳴らすか」の判断で、音の機能も画面も使わない（Node でテストするため）。後半は、その場で音を作る部分 */
(function (root) {
  'use strict';

  /* ---------- 音の一覧 ----------
   * [大事さ, 長さ(秒), 組, 組の中で次を鳴らすまでの間隔(秒)]。大事な音ほど、あふれたときに残る */
  const LIST = Object.fromEntries(Object.entries({
    meteor: [6, 1.2], impact: [6, 2.2], erupt: [6, 2.6], ice: [6, 2.4], flare: [6, 1.6], plague: [6, 1.1], ignite: [6, 1.6], lift: [6, 6], star: [6, 1.6],
    ink: [5, 1.5, 'chron', 1.5], civ: [4, 1.6, 'chron', 1.5], fall: [4, 1.6, 'chron', 1.5], rise: [3, 1, 'chron', 1.5], bell: [2, .7, 'chron', 1.5], pico: [1, .3, 'pico', 1.5], pop: [0, .12, 'pop', 3]
  }).map(([id, [rank, len, group, gap]]) => [id, { rank, len, group: group || '', gap: gap || 0 }]));
  const MAX = 6;

  /* 年表のお知らせの印(sim.js の note の k) → 音。null は、鳴らさないと決めたもの */
  const NOTE = {
    star: null, dis: null, leave: null, // 星のはじまりは静かに。災害と旅立ちは、絵に合わせた別の音がある
    life: 'bell', void: 'fall', lost: 'fall', mass: 'fall', decline: 'fall', ruin: 'fall', crown: 'rise', again: 'civ', stage: 'civ', mind: 'civ', ink: 'ink',
    multi: 'rise', o2: 'rise', lplant: 'rise', lanimal: 'rise', fly: 'rise', giant: 'rise',
    photo: 'bell', hetero: 'bell', euk: 'bell', pred: 'bell', eye: 'bell', forest: 'bell', back: 'bell',
    cnid: 'bell', arth: 'bell', moll: 'bell', fish: 'bell', insc: 'bell', arac: 'bell', amph: 'bell', rept: 'bell', dino: 'bell', mamm: 'bell', bird: 'bell', fern: 'bell', gymn: 'bell', angi: 'bell'
  };
  const FX = { meteor: 'meteor', erupt: 'erupt', ice: 'ice', flare: 'flare', plague: 'plague', leave: null }, SMALL = { born: 'pop', dead: null, turn: null };
  const look = (m, k) => Object.hasOwn(m, k) ? m[k] : undefined;
  /* 音の名前。鳴らさないものは null、決めていないものは undefined（テストで見つけるため） */
  const cueOf = f => f.t !== 'note' ? look(FX, f.t) : f.e.big ? look(NOTE, f.k) : look(SMALL, f.e.type);

  /* ---------- 鳴らす数を抑える ---------- */
  function mixer() {
    let wait = [], live = [], key = 0; const last = {};
    return {
      push(id) { if (id && LIST[id]) wait.push(id); },
      clear() { wait = []; },
      tick(now, speed) {
        const play = [], stop = [], keep = [], best = {}, go = []; live = live.filter(v => v.end > now);
        for (const id of wait) {
          const q = LIST[id]; if (id === 'pop' && speed > 1) continue;
          if (!q.group) go.push(id); else if (!best[q.group] || LIST[best[q.group]].rank < q.rank) best[q.group] = id;
        }
        for (const g in best) {
          const id = best[g]; if (last[g] === undefined || now - last[g] >= LIST[id].gap - 1e-9) { go.push(id); last[g] = now; }
          else if (g !== 'pop') keep.push(id); // 遅れて鳴る誕生の音は意味がないので捨てる
        }
        wait = keep; go.sort((a, b) => LIST[b].rank - LIST[a].rank);
        for (const id of go) {
          if (live.length >= MAX) {
            const low = live.reduce((a, b) => b.rank < a.rank ? b : a); if (low.rank >= LIST[id].rank) continue;
            live.splice(live.indexOf(low), 1); stop.push(low.key);
          }
          const v = { id, key: ++key, rank: LIST[id].rank, end: now + LIST[id].len }; live.push(v); play.push({ id, key: v.key });
        }
        return { play, stop };
      }
    };
  }

  const VOLUME = { off: 0, low: .3, high: .8 }, LEVELS = Object.keys(VOLUME);
  const level = v => LEVELS.includes(v) ? v : 'off', next = v => LEVELS[(LEVELS.indexOf(level(v)) + 1) % LEVELS.length];

  /* ---------- 音を作る ----------
   * 音の高さは、重なっても濁りにくいドレミソラにそろえる。数字は鍵盤の番号(60 がまん中のド) */
  const hz = n => 440 * Math.pow(2, (n - 69) / 12);
  function build(ac, dest, id, t) {
    /* 高い成分は耳に刺さるので、どの音も最後に丸める */
    const out = ac.createBiquadFilter(); out.type = 'lowpass'; out.frequency.value = 1600; out.Q.value = .5; out.connect(dest);
    /* 急に鳴らしたり止めたりすると「プツッ」と鳴るので、必ず音量をなめらかに上げ下げする */
    const env = (at, len, vol, up) => { const g = ac.createGain(); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + up); g.gain.setTargetAtTime(0, at + Math.max(up, len * .35), len * .16); g.gain.linearRampToValueAtTime(0, at + len); g.connect(out); return g; };
    const tone = (from, at, len, vol, type, to, up) => { const o = ac.createOscillator(); o.type = type || 'triangle'; o.frequency.setValueAtTime(from, t + at); if (to) o.frequency.exponentialRampToValueAtTime(to, t + at + len); o.connect(env(t + at, len, vol, up || .03)); o.start(t + at); o.stop(t + at + len); return o; };
    const hiss = (at, len, vol, kind, from, to, up) => {
      const n = Math.ceil(ac.sampleRate * len), b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      const s = ac.createBufferSource(), f = ac.createBiquadFilter(); s.buffer = b; f.type = kind; f.frequency.setValueAtTime(from, t + at); f.frequency.exponentialRampToValueAtTime(to, t + at + len); s.connect(f); f.connect(env(t + at, len, vol, up || .01)); s.start(t + at); s.stop(t + at + len);
    };
    const run = (notes, gap, len, vol, type) => notes.forEach((n, i) => tone(hz(n), i * gap, len, vol, type));
    ({
      pop() { tone(240, 0, .12, .12, 'sine', 380); },
      pico() { run([67, 72], .09, .2, .13, 'sine'); },
      bell() { tone(hz(64), 0, .55, .2, 'sine'); tone(hz(67), .15, .55, .18, 'sine'); },
      rise() { run([60, 64, 67, 72], .13, .58, .17, 'sine'); run([48, 52, 55, 60], .13, .58, .06); },
      civ() { run([48, 55, 60, 64, 69], .14, 1, .14); tone(hz(48), 0, 1.55, .12, 'sine', 0, .1); },
      ink() { [[60, 67, 0], [64, 69, .2], [67, 76, .4], [72, 79, .72]].forEach(([a, b, at]) => { tone(hz(a), at, .24, .18, 'triangle', hz(b)); hiss(at + .05, .16, .1, 'bandpass', 900, 350, .03); }); tone(hz(72), .95, .5, .14, 'sine'); tone(hz(67), .95, .5, .1, 'sine'); },
      fall() { run([64, 60, 57, 55], .24, .85, .15, 'sine'); run([52, 48, 45, 43], .24, .85, .14); },
      meteor() { tone(700, 0, 1.2, .12, 'sine', 110, .5); hiss(0, 1.2, .2, 'bandpass', 1000, 280, .9); },
      impact() { tone(130, 0, 1.5, .5, 'sine', 36); hiss(0, 2.2, .45, 'lowpass', 1300, 80, .02); },
      erupt() { hiss(0, 2.6, .5, 'lowpass', 420, 120, .3); tone(74, 0, 2.4, .3, 'triangle', 42, .2); for (const at of [.3, .75, 1.15, 1.7]) hiss(at, .4, .26, 'lowpass', 800, 150, .04); },
      ice() { [[76, 0], [72, .16], [79, .34], [69, .56], [76, .8], [67, 1.05], [72, 1.35]].forEach(([n, at]) => tone(hz(n), at, .95, .09, 'sine', 0, .05)); },
      flare() { const o = tone(hz(60), 0, 1.6, .14, 'sine', hz(72), .3), w = ac.createOscillator(), d = ac.createGain(); w.frequency.value = 6; d.gain.value = 14; w.connect(d); d.connect(o.frequency); w.start(t); w.stop(t + 1.6); tone(hz(48), 0, 1.4, .1, 'triangle', hz(60), .3); },
      plague() { tone(hz(52), 0, 1.1, .16, 'triangle', hz(47), .08); tone(hz(53), 0, 1.1, .1, 'sine', hz(47.5), .08); },
      ignite() { hiss(0, 1.6, .36, 'lowpass', 200, 800, 1); tone(48, 0, 1.6, .24, 'triangle', 82, .6); },
      lift() { hiss(0, 6, .44, 'lowpass', 900, 140, .2); tone(70, 0, 5.4, .16, 'triangle', 220, .3); },
      star() { tone(hz(79), 0, 1.5, .12, 'sine', 0, .06); tone(hz(72), .06, 1.3, .1, 'sine', 0, .06); }
    })[id]();
  }

  /* 音を出す係。ブラウザは一度操作されるまで音を許さないので、unlock は必ず操作の中から呼ぶ */
  function player() {
    const AC = root.AudioContext || root.webkitAudioContext; if (!AC) return null;
    let ac = null, master = null, vol = 0; const live = new Map();
    const fade = g => { g.gain.setTargetAtTime(0, ac.currentTime, .03); setTimeout(() => g.disconnect(), 300); };
    return {
      unlock() { try { if (!ac) { ac = new AC(); const c = ac.createDynamicsCompressor(); master = ac.createGain(); master.gain.value = vol; master.connect(c); c.connect(ac.destination); } if (ac.state !== 'running' && !root.document.hidden) ac.resume().catch(() => {}); } catch (e) { ac = null; } },
      volume(v) { vol = v; if (ac) master.gain.setTargetAtTime(v, ac.currentTime, .02); },
      hush() { for (const g of live.values()) fade(g); live.clear(); },
      sleep(v) { if (ac) (v ? ac.suspend() : ac.resume()).catch(() => {}); },
      get ready() { return !!ac && ac.state === 'running'; },
      run({ play, stop }) {
        if (!this.ready) return; for (const k of stop) if (live.has(k)) { fade(live.get(k)); live.delete(k); }
        for (const { id, key } of play) { const g = ac.createGain(); g.connect(master); live.set(key, g); build(ac, g, id, ac.currentTime + .01); setTimeout(() => { if (live.delete(key)) g.disconnect(); }, LIST[id].len * 1000 + 300); }
      }
    };
  }

  const Sound = { LIST, MAX, VOLUME, cueOf, mixer, level, next, build, player };
  root.Sound = Sound;
  if (typeof module !== 'undefined') module.exports = Sound;
})(typeof window !== 'undefined' ? window : globalThis);
