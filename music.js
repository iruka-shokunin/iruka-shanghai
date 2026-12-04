/* 通信イルカのパズル 其の壱 〜牌つなぎ〜 — BGM (v1.6.3)
   Old-jazz songs made by the author with Suno (paid Pro plan), packed as MP3 files in audio/.
   Same API as the old synthesized engine: IrukaMusic.attach / play(id, endCb) / stop(fast) / setVolume / setDuck / current.
   title = タイトル, play1..play4 = 対局中 (one per game, in this order), clear = クリア後 (plays once, then back to title). */
(function (root) {
'use strict';
const TRACKS = {
  title: { file: 'coffee-house-afternoon.mp3', name: 'Coffee House Afternoon', scene: 'タイトル' },
  play1: { file: 'smoky-piano-corner.mp3', name: 'Smoky Piano Corner', scene: '対局中' },
  play2: { file: 'velvet-vibraphone.mp3', name: 'Velvet Vibraphone', scene: '対局中' },
  play3: { file: 'gentle-guitar-swing.mp3', name: 'Gentle Guitar Swing', scene: '対局中' },
  play4: { file: 'rainy-window-ballad.mp3', name: 'Rainy Window Ballad', scene: '対局中' },
  clear: { file: 'dawn-after-the-show.mp3', name: 'Dawn After the Show', scene: 'クリア後', once: true },
};
const PLAY_ORDER = ['play1', 'play2', 'play3', 'play4'];
/* ---- FileCore: plays one MP3 at a time with a single <audio> element (no fetch/XHR, no full-song PCM decode) ----
   Web (http/https): the element is routed through the game's AudioContext (MediaElementSource -> gain), so volume,
   ducking and fades work on iPhone too (iOS ignores element.volume) and follow the "playback" audio session.
   App (file:///android_asset): file:// media would be cross-origin for Web Audio (silent), so element.volume is used.
   Loops: the files are pre-cut with a crossfade baked in (end flows into start), so element.loop is seamless. */
function FileCore(TRACKS, base) {
  const IN_APP = typeof location !== 'undefined' && location.protocol === 'file:';
  let el = null, ac = null, gain = null, cur = null, pend = null, lastStop = null, level = .5, duck = 1, fade = 0;
  let fadeTimer = 0, afterFade = null, lastTry = 0, unlocked = IN_APP, err = '', log = [];
  const note = s => { log.push(s); if (log.length > 30) log.shift(); };
  function elem() {
    if (el) return el;
    el = document.createElement('audio'); el.preload = 'auto';
    el.setAttribute('playsinline', ''); el.setAttribute('webkit-playsinline', ''); el.setAttribute('x-webkit-airplay', 'deny');
    el.addEventListener('ended', () => { if (cur && cur.once) { const cb = cur.cb; note('ended ' + cur.id); lastStop = null; cur = null; if (cb) { try { cb(); } catch (e) {} } } });
    el.addEventListener('error', () => { err = 'media error ' + (el.error ? el.error.code : '?') + ' ' + (el.currentSrc || ''); });
    el.addEventListener('playing', () => { err = ''; });
    return el;
  }
  function out() {
    if (!el) return; const v = Math.max(0, Math.min(1, level * duck * fade));
    if (gain) { try { gain.gain.setTargetAtTime(v, ac.currentTime, .025); } catch (e) { gain.gain.value = v; } if (el.volume !== 1) el.volume = 1; }
    else el.volume = v;
  }
  function ramp(to, secs, then) {
    clearInterval(fadeTimer); fadeTimer = 0; afterFade = then || null;
    const done = () => { clearInterval(fadeTimer); fadeTimer = 0; const f = afterFade; afterFade = null; if (f) f(); };
    if (!(secs > 0)) { fade = to; out(); done(); return; }
    const steps = Math.max(1, Math.round(secs * 1000 / 40)), d = (to - fade) / steps; let k = 0;
    fadeTimer = setInterval(() => { k++; fade = k >= steps ? to : fade + d; out(); if (k >= steps) done(); }, 40);
  }
  function attach(c) {
    if (!c || ac === c) return; ac = c;
    if (IN_APP || !c.createMediaElementSource) return;
    try { const n = c.createMediaElementSource(elem()); gain = c.createGain(); gain.gain.value = 0; n.connect(gain); gain.connect(c.destination); el.volume = 1; }
    catch (e) { gain = null; err = 'route: ' + (e && e.message || e); }
  }
  function kick() {
    if (!cur || !el || !el.paused) return; lastTry = Date.now();
    try { const p = el.play(); if (p && p.then) p.then(() => { unlocked = true; }, x => { err = 'play: ' + (x && x.name || x); }); } catch (x) { err = 'play: ' + x; }
  }
  function begin(id, fadeIn, cb) {
    const tr = TRACKS[id], e = elem(), url = base + tr.file;
    const t0 = lastStop && lastStop.id === id ? lastStop.t : 0; lastStop = null;
    cur = { id, once: !!tr.once, cb: cb || null }; note('play ' + id + ' ' + tr.file + (t0 ? ' @' + t0.toFixed(1) : ''));
    e.loop = !tr.once;
    if (e.getAttribute('src') !== url) {
      e.src = url;
      if (t0) e.addEventListener('loadedmetadata', function f() { e.removeEventListener('loadedmetadata', f); try { e.currentTime = t0; } catch (x) {} });
    } else { try { e.currentTime = t0; } catch (x) {} }
    fade = 0; out(); kick(); ramp(1, fadeIn);
  }
  // play(id, cb, fadeIn): no-op if already playing id (retries a refused play() at most once a second)
  function play(id, cb, fadeIn) {
    if (!TRACKS[id]) return;
    if (fadeIn == null) fadeIn = TRACKS[id].once ? .05 : 1.2;
    if (pend) { pend = { id, cb, fadeIn }; return; }
    if (cur && cur.id === id) { if (cb && !cur.cb) cur.cb = cb; if (el.paused && Date.now() - lastTry > 900) kick(); return; }
    if (cur && el && !el.paused) { pend = { id, cb, fadeIn }; cur = null; ramp(0, .6, () => { const p = pend; pend = null; el.pause(); if (p) begin(p.id, p.fadeIn, p.cb); }); return; }
    begin(id, fadeIn, cb);
  }
  // stop(fast): fast = pause right now (background/app pause); remembers the position so the same song resumes there
  function stop(fast) {
    if (!cur && !pend) { if (fast && el && !el.paused) { ramp(0, 0); el.pause(); } return; }
    pend = null;
    if (cur && el) lastStop = { id: cur.id, t: el.currentTime || 0 };
    if (cur) note('stop ' + cur.id + (fast ? ' fast' : ''));
    cur = null; if (!el) return;
    if (fast) { ramp(0, 0); el.pause(); } else ramp(0, .7, () => { if (!cur && !pend) el.pause(); });
  }
  // call inside a tap: iOS Safari only lets an <audio> element start from a user gesture the first time
  function unlock() {
    if (unlocked) return; const e = elem();
    if (cur) { if (e.paused) kick(); return; }
    if (!e.getAttribute('src')) { const k = Object.keys(TRACKS)[0]; e.src = base + TRACKS[k].file; }
    fade = 0; out();
    try { const p = e.play(); if (p && p.then) p.then(() => { unlocked = true; if (!cur && !pend) e.pause(); }, () => {}); } catch (x) {}
  }
  function setLevel(v) { level = Math.max(0, Math.min(1, v)); out(); }
  function setDuck(d) { if (d === duck) return; duck = d; out(); }
  function info() { return { current: cur ? cur.id : null, pending: pend ? pend.id : null, src: el ? el.getAttribute('src') : null, paused: el ? el.paused : null, t: el ? +(el.currentTime || 0).toFixed(1) : 0, vol: +(level * duck * fade).toFixed(3), routed: !!gain, unlocked, err, log: log.slice() }; }
  return { attach, play, stop, unlock, setLevel, setDuck, info, get current() { return pend ? pend.id : cur ? cur.id : null; }, get el() { return el; } };
}
const C = FileCore(TRACKS, 'audio/');
let vol = .5;
function attach(c) { C.attach(c); C.setLevel(vol); }
function setVolume(v) { vol = Math.max(0, Math.min(1, v)); C.setLevel(vol); }
function setDuck(d) { C.setDuck(d); }
function play(id, endCb) { C.play(id, endCb); }
function stop(fast) { C.stop(fast); }
root.IrukaMusic = { TRACKS, PLAY_ORDER, attach, play, stop, setVolume, setDuck, unlock: C.unlock, info: C.info, get current() { return C.current; }, get el() { return C.el; } };
})(typeof window !== 'undefined' ? window : this);
