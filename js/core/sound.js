// SON (Web Audio, tout est synthétisé : aucun fichier audio, 100 % hors-ligne) — CONTRAT STABLE.
//   sfx(name, { vol=1, pitch=1, pan=0 })   joue un bruitage. Noms : voir SFX_NAMES. (vol 0..2, pitch = multiplicateur de fréquence, pan -1..1)
//   music(name|null)                      lance/arrête une boucle musicale ('menu' | 'game' | null), fondu enchaîné
//   setMuted(bool) / isMuted()             coupe tout (mémorisé dans localStorage 'duels.muted')
//   unlockAudio()                          à appeler sur un geste utilisateur (iOS) — fait automatiquement au 1er toucher
// Sans AudioContext (ou avant le premier toucher) toutes les fonctions sont des no-op silencieux : rien ne peut planter.
export const SFX_NAMES = ['tap', 'swoosh', 'count', 'go', 'kick', 'jump', 'land', 'bounce', 'post', 'bumper', 'tramp', 'goal', 'crowd', 'whistle',
  'win', 'lose', 'engine', 'crash', 'boing', 'splash', 'horn', 'point', 'place', 'delete', 'save', 'error'];

const KEY = 'duels.muted';
const MASTER = 0.9, MUSIC_VOL = 0.17;
const MAX_VOICES = 24, MAX_VOICES_PRIO = 36;       // limiteur de polyphonie (les sons importants ont un peu plus de marge)
const PRIO = new Set(['goal', 'win', 'lose', 'go', 'whistle', 'count']);
const GAP = { engine: 70, tap: 30, bounce: 40, land: 45, crowd: 400, win: 800, goal: 600, whistle: 150 }; // anti-spam (ms) ; défaut 35
const TRIM = { tap: 1.8, jump: 2, place: 2, delete: 2.5, bounce: 1.3, land: 1.3, kick: 1.3 }; // égalisation de volume par son
const IGNORE_SILENT_SWITCH = false;                // true : joue même si l'interrupteur « silencieux » de l'iPhone est activé

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const hz = m => 440 * Math.pow(2, (m - 69) / 12);

let muted = false;
try { muted = localStorage.getItem(KEY) === 'true'; } catch {}

let ctx = null, master = null, sfxBus = null, musicBus = null, noiseBuf = null;
let voices = 0, failed = false, testMode = false, last = {};

// ---------------------------------------------------------------- contexte
function build(c) {
  ctx = c; voices = 0; last = {}; tracks = []; clearInterval(timer); timer = null;
  const comp = c.createDynamicsCompressor();
  comp.threshold.value = -14; comp.knee.value = 14; comp.ratio.value = 8; comp.attack.value = 0.003; comp.release.value = 0.18;
  master = c.createGain(); master.gain.value = muted ? 0 : MASTER;
  sfxBus = c.createGain(); musicBus = c.createGain(); musicBus.gain.value = MUSIC_VOL;
  sfxBus.connect(master); musicBus.connect(master); master.connect(comp); comp.connect(c.destination);
  const n = Math.floor(c.sampleRate * 2.6), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  noiseBuf = b;
  try { c.onstatechange = () => { if (c.state === 'running') reconcile(); }; } catch {}
}
function getCtx(create) {
  if (ctx || !create || failed) return ctx;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { failed = true; return null; }
    if (IGNORE_SILENT_SWITCH) { try { navigator.audioSession.type = 'playback'; } catch {} }
    build(new AC());
  } catch { failed = true; ctx = null; }
  return ctx;
}
const running = () => !!ctx && (testMode || ctx.state === 'running');

export function unlockAudio() {
  try {
    const c = getCtx(true);
    if (!c || testMode) return;
    if (c.state !== 'running' && !muted) {
      const p = c.resume(); p?.catch?.(() => {});
      // buffer silencieux : réveille la sortie audio d'iOS
      const s = c.createBufferSource(); s.buffer = c.createBuffer(1, 1, 22050); s.connect(c.destination); s.start(0);
    }
    if (c.state === 'running') reconcile();
  } catch {}
}
// Déverrouillage automatique : tout geste tant que le contexte n'est pas « running » (iOS peut aussi le repasser en « interrupted »).
if (typeof window !== 'undefined' && window.addEventListener) {
  const kick = () => { if (!muted && (!ctx || ctx.state !== 'running')) unlockAudio(); };
  for (const ev of ['pointerdown', 'touchend', 'pointerup', 'click', 'keydown']) window.addEventListener(ev, kick, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => {
    if (!ctx || testMode) return;
    try {
      if (document.hidden) ctx.suspend?.();
      else if (!muted) { const p = ctx.resume?.(); p?.catch?.(() => {}); }
    } catch {}
  });
  window.addEventListener('pageshow', () => { if (ctx && !muted && !document.hidden && !testMode) { try { ctx.resume?.()?.catch?.(() => {}); } catch {} } });
}

// ---------------------------------------------------------------- briques de synthèse
function env(g, t, vol, atk, dur, hold = 0) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + atk);
  if (hold) g.gain.setValueAtTime(vol, t + atk + hold);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
}
function reg(node) { voices++; node.onended = () => { voices--; try { node.disconnect(); } catch {} }; }
function filt(type, f, q = 0.7) { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }

// oscillateur à enveloppe : { type, f0, f1, t, dur, vol, atk, hold, glide, lp, dest }
function tone(o) {
  const c = ctx, t0 = c.currentTime + (o.t || 0), dur = o.dur || 0.2;
  const osc = c.createOscillator(), g = c.createGain();
  osc.type = o.type || 'sine';
  osc.frequency.setValueAtTime(o.f0, t0);
  if (o.f1 && o.f1 !== o.f0) osc.frequency.exponentialRampToValueAtTime(o.f1, t0 + dur * (o.glide || 1));
  env(g, t0, o.vol ?? 0.3, o.atk ?? 0.004, dur, o.hold || 0);
  osc.connect(g);
  let n = g; if (o.lp) { const f = filt('lowpass', o.lp, 0.5); g.connect(f); n = f; }
  n.connect(o.dest);
  reg(osc); osc.start(t0); osc.stop(t0 + dur + 0.05);
  return osc;
}
// bruit filtré : { type, f0, f1, q, t, dur, vol, atk, am (Hz), amDepth, dest }
function noise(o) {
  const c = ctx, t0 = c.currentTime + (o.t || 0), dur = o.dur || 0.2;
  const s = c.createBufferSource(); s.buffer = noiseBuf;
  const f = filt(o.type || 'bandpass', o.f0, o.q ?? 1);
  if (o.f1 && o.f1 !== o.f0) { f.frequency.setValueAtTime(o.f0, t0); f.frequency.exponentialRampToValueAtTime(o.f1, t0 + dur); }
  const g = c.createGain();
  env(g, t0, o.vol ?? 0.3, o.atk ?? 0.004, dur, o.hold || 0);
  s.connect(f); f.connect(g);
  let n = g;
  if (o.am) { // modulation d'amplitude (foule qui « ondule »)
    const a = c.createGain(); a.gain.value = 1 - (o.amDepth ?? 0.3);
    const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = o.am; lg.gain.value = o.amDepth ?? 0.3;
    l.connect(lg); lg.connect(a.gain); g.connect(a); n = a;
    reg(l); l.start(t0); l.stop(t0 + dur + 0.05);
  }
  n.connect(o.dest);
  reg(s); s.start(t0, Math.random() * (noiseBuf.duration - dur - 0.1)); s.stop(t0 + dur + 0.05);
}
// « boing » élastique : glissando montant puis retombée, avec vibrato décroissant
function boing(d, f0, f1, dur, vol = 0.4, wob = 24) {
  const c = ctx, t0 = c.currentTime;
  const o = c.createOscillator(), g = c.createGain(); o.type = 'triangle';
  o.frequency.setValueAtTime(f0, t0);
  o.frequency.exponentialRampToValueAtTime(f1, t0 + dur * 0.2);
  o.frequency.exponentialRampToValueAtTime(f0 * 1.25, t0 + dur);
  const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = wob;
  lg.gain.setValueAtTime(f1 * 0.2, t0); lg.gain.exponentialRampToValueAtTime(0.5, t0 + dur);
  l.connect(lg); lg.connect(o.frequency);
  env(g, t0, vol, 0.005, dur, dur * 0.1);
  o.connect(g); g.connect(d);
  reg(o); reg(l); o.start(t0); l.start(t0); o.stop(t0 + dur + 0.05); l.stop(t0 + dur + 0.05);
}

// ---------------------------------------------------------------- bruitages  (d = destination, p = pitch)
const S = {
  tap(d, p) {
    tone({ type: 'sine', f0: 700 * p, f1: 980 * p, dur: 0.07, vol: 0.22, dest: d });
    tone({ type: 'square', f0: 1200 * p, f1: 1600 * p, dur: 0.045, vol: 0.07, lp: 4000, dest: d });
  },
  swoosh(d, p) { noise({ type: 'bandpass', f0: 450 * p, f1: 3400 * p, q: 1.1, dur: 0.24, atk: 0.08, vol: 0.45, dest: d }); },
  count(d, p) {
    tone({ type: 'square', f0: 660 * p, dur: 0.17, vol: 0.15, atk: 0.006, hold: 0.07, lp: 2600, dest: d });
    tone({ type: 'sine', f0: 1320 * p, dur: 0.13, vol: 0.1, dest: d });
  },
  go(d, p) {
    tone({ type: 'square', f0: 880 * p, dur: 0.12, vol: 0.15, hold: 0.04, lp: 3200, dest: d });
    tone({ type: 'square', f0: 1320 * p, t: 0.1, dur: 0.45, vol: 0.16, hold: 0.2, lp: 3600, dest: d });
    tone({ type: 'triangle', f0: 1760 * p, t: 0.1, dur: 0.45, vol: 0.14, hold: 0.15, dest: d });
  },
  kick(d, p) {
    tone({ type: 'sine', f0: 200 * p, f1: 52 * p, dur: 0.17, vol: 0.75, glide: 0.7, dest: d });
    noise({ type: 'lowpass', f0: 1800, f1: 220, q: 0.7, dur: 0.07, vol: 0.4, dest: d });
  },
  jump(d, p) {
    tone({ type: 'triangle', f0: 260 * p, f1: 720 * p, dur: 0.17, vol: 0.32, dest: d });
    tone({ type: 'square', f0: 520 * p, f1: 1050 * p, dur: 0.11, vol: 0.05, lp: 3000, dest: d });
  },
  land(d, p) {
    tone({ type: 'sine', f0: 115 * p, f1: 42 * p, dur: 0.15, vol: 0.65, dest: d });
    noise({ type: 'lowpass', f0: 900, f1: 120, dur: 0.12, vol: 0.3, dest: d });
  },
  bounce(d, p) { // p : ~0.7 gros ballon … ~1.6 petit
    tone({ type: 'sine', f0: 320 * p, f1: 110 * p, dur: 0.14, vol: 0.6, glide: 0.8, dest: d });
    tone({ type: 'triangle', f0: 640 * p, f1: 230 * p, dur: 0.08, vol: 0.14, dest: d });
    noise({ type: 'lowpass', f0: 1200, f1: 300, dur: 0.04, vol: 0.14, dest: d });
  },
  post(d, p) { // poteau métallique : partiels inharmoniques
    [[1, 0.3, 0.55], [2.76, 0.2, 0.38], [5.4, 0.12, 0.25], [8.93, 0.07, 0.16]].forEach(([r, v, du]) =>
      tone({ type: 'sine', f0: 640 * r * p, dur: du, vol: v, atk: 0.002, dest: d }));
    noise({ type: 'highpass', f0: 2500, q: 0.7, dur: 0.03, vol: 0.2, dest: d });
  },
  bumper(d, p) {
    tone({ type: 'triangle', f0: 700 * p, f1: 1500 * p, dur: 0.09, vol: 0.2, dest: d });
    tone({ type: 'sine', f0: 1568 * p, t: 0.02, dur: 0.38, vol: 0.28, dest: d });
    tone({ type: 'sine', f0: 2350 * p, t: 0.02, dur: 0.22, vol: 0.1, dest: d });
  },
  tramp(d, p) { boing(d, 140 * p, 470 * p, 0.5, 0.5, 22); },
  goal(d, p) {
    [72, 76, 79, 84].forEach((m, i) => {
      tone({ type: 'square', f0: hz(m) * p, t: i * 0.09, dur: 0.16, vol: 0.13, hold: 0.04, lp: 3600, dest: d });
      tone({ type: 'triangle', f0: hz(m - 12) * p, t: i * 0.09, dur: 0.16, vol: 0.18, dest: d });
    });
    [72, 76, 79, 84].forEach(m => tone({ type: 'square', f0: hz(m) * p, t: 0.38, dur: 0.75, vol: 0.07, hold: 0.25, lp: 3000, dest: d }));
    [60, 67].forEach(m => tone({ type: 'triangle', f0: hz(m) * p, t: 0.38, dur: 0.75, vol: 0.2, hold: 0.25, dest: d }));
    noise({ type: 'highpass', f0: 6000, q: 0.5, t: 0.36, dur: 0.6, vol: 0.1, atk: 0.01, dest: d });
  },
  crowd(d, p) { // clameur de foule ~1,6 s
    noise({ type: 'bandpass', f0: 620 * p, f1: 1000 * p, q: 0.45, dur: 1.65, atk: 0.35, vol: 0.55, am: 7.5, amDepth: 0.3, dest: d });
    noise({ type: 'bandpass', f0: 2300 * p, f1: 1500 * p, q: 0.6, dur: 1.5, atk: 0.4, vol: 0.2, am: 13, amDepth: 0.55, dest: d });
    noise({ type: 'lowpass', f0: 380 * p, q: 0.5, dur: 1.6, atk: 0.3, vol: 0.35, dest: d });
  },
  whistle(d, p) { // sifflet à bille
    const c = ctx, t0 = c.currentTime;
    const o = c.createOscillator(), g = c.createGain(), l = c.createOscillator(), lg = c.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(2750 * p, t0); o.frequency.linearRampToValueAtTime(3050 * p, t0 + 0.4);
    l.frequency.value = 42; lg.gain.value = 130 * p; l.connect(lg); lg.connect(o.frequency);
    env(g, t0, 0.22, 0.015, 0.42, 0.28);
    o.connect(g); g.connect(d); reg(o); reg(l); o.start(t0); l.start(t0); o.stop(t0 + 0.47); l.stop(t0 + 0.47);
    noise({ type: 'bandpass', f0: 3300 * p, q: 3, dur: 0.4, vol: 0.07, atk: 0.02, hold: 0.25, dest: d });
  },
  win(d, p) {
    [[72, 0, 0.11], [76, 0.11, 0.11], [79, 0.22, 0.11], [84, 0.33, 0.24], [79, 0.6, 0.1], [84, 0.7, 0.7]].forEach(([m, t, du]) => {
      tone({ type: 'square', f0: hz(m) * p, t, dur: du + 0.08, vol: 0.13, hold: du * 0.6, lp: 3800, dest: d });
      tone({ type: 'triangle', f0: hz(m - 12) * p, t, dur: du + 0.08, vol: 0.2, hold: du * 0.6, dest: d });
    });
    [64, 67, 72].forEach(m => tone({ type: 'triangle', f0: hz(m) * p, t: 0.7, dur: 0.9, vol: 0.12, hold: 0.4, dest: d }));
    noise({ type: 'highpass', f0: 6500, q: 0.5, t: 0.7, dur: 0.7, vol: 0.09, atk: 0.01, dest: d });
  },
  lose(d, p) { // « wah wah wah waaah »
    [[67, 0, 0.22], [66, 0.26, 0.22], [65, 0.52, 0.22], [64, 0.78, 0.8]].forEach(([m, t, du], i) => {
      tone({ type: 'sawtooth', f0: hz(m) * p, f1: hz(m) * p * (i === 3 ? 0.9 : 0.98), t, dur: du, vol: 0.2, hold: du * 0.5, lp: 650, dest: d });
      tone({ type: 'square', f0: hz(m - 12) * p, t, dur: du, vol: 0.06, hold: du * 0.5, lp: 400, dest: d });
    });
  },
  engine(d, p) { // court et doux ; l'appelant fait varier pitch (≈ 0.7..2) avec la vitesse
    tone({ type: 'sawtooth', f0: 68 * p, f1: 74 * p, dur: 0.17, vol: 0.2, atk: 0.025, hold: 0.05, lp: 420 + 150 * p, dest: d });
    tone({ type: 'square', f0: 102 * p, f1: 110 * p, dur: 0.15, vol: 0.05, atk: 0.025, lp: 500, dest: d });
    noise({ type: 'lowpass', f0: 260 * p, q: 0.5, dur: 0.15, vol: 0.06, atk: 0.03, dest: d });
  },
  crash(d, p) {
    tone({ type: 'sine', f0: 150 * p, f1: 38 * p, dur: 0.24, vol: 0.7, dest: d });
    noise({ type: 'bandpass', f0: 2200, f1: 500, q: 0.6, dur: 0.38, vol: 0.55, dest: d });
    noise({ type: 'lowpass', f0: 1200, f1: 200, t: 0.05, dur: 0.3, vol: 0.3, dest: d });
    [233, 371, 563, 827].forEach((f, i) => tone({ type: 'square', f0: f * p, t: i * 0.012, dur: 0.3, vol: 0.05, lp: 2500, dest: d }));
  },
  boing(d, p) { boing(d, 260 * p, 640 * p, 0.3, 0.4, 30); },
  splash(d, p) {
    noise({ type: 'bandpass', f0: 1900 * p, f1: 650 * p, q: 0.8, dur: 0.5, atk: 0.02, vol: 0.45, dest: d });
    noise({ type: 'highpass', f0: 4200, q: 0.6, dur: 0.2, atk: 0.005, vol: 0.14, dest: d });
    for (let i = 0; i < 4; i++) {
      const f = (480 + Math.random() * 500) * p;
      tone({ type: 'sine', f0: f, f1: f * 1.7, t: 0.06 + i * 0.07 + Math.random() * 0.04, dur: 0.07, vol: 0.12, dest: d });
    }
  },
  horn(d, p) { // pouet à deux tons
    tone({ type: 'sawtooth', f0: 372 * p, f1: 349 * p, dur: 0.3, vol: 0.14, hold: 0.18, glide: 0.2, lp: 1700, dest: d });
    tone({ type: 'sawtooth', f0: 468 * p, f1: 440 * p, dur: 0.3, vol: 0.12, hold: 0.18, glide: 0.2, lp: 1700, dest: d });
  },
  point(d, p) {
    tone({ type: 'square', f0: 988 * p, dur: 0.08, vol: 0.14, hold: 0.03, lp: 4000, dest: d });
    tone({ type: 'square', f0: 1319 * p, t: 0.075, dur: 0.36, vol: 0.14, hold: 0.12, lp: 4000, dest: d });
    tone({ type: 'sine', f0: 2637 * p, t: 0.075, dur: 0.25, vol: 0.06, dest: d });
  },
  place(d, p) {
    tone({ type: 'triangle', f0: 380 * p, f1: 640 * p, dur: 0.1, vol: 0.32, dest: d });
    noise({ type: 'bandpass', f0: 2000, q: 1, dur: 0.03, vol: 0.14, dest: d });
  },
  delete(d, p) {
    tone({ type: 'sawtooth', f0: 420 * p, f1: 170 * p, dur: 0.15, vol: 0.2, lp: 900, dest: d });
    noise({ type: 'bandpass', f0: 1000, f1: 200, dur: 0.13, vol: 0.2, dest: d });
  },
  save(d, p) {
    [1047, 1319, 1568, 2093].forEach((f, i) => tone({ type: 'sine', f0: f * p, t: i * 0.07, dur: i === 3 ? 0.4 : 0.18, vol: 0.2, dest: d }));
  },
  error(d, p) {
    [0, 0.14].forEach(t => tone({ type: 'square', f0: 175 * p, f1: 140 * p, t, dur: 0.11, vol: 0.15, hold: 0.04, lp: 900, dest: d }));
  },
};

export function sfx(name, opts) {
  try {
    if (muted) return;
    const fn = S[name];
    if (!fn || !running()) return;
    if (!testMode && ctx.state !== 'running') return;
    const now = performance.now();
    if (now - (last[name] ?? -1e9) < (GAP[name] ?? 35)) return;
    if (voices >= (PRIO.has(name) ? MAX_VOICES_PRIO : MAX_VOICES)) return;
    last[name] = now;
    const o = opts || {};
    const vol = clamp((Number.isFinite(o.vol) ? o.vol : 1) * (TRIM[name] || 1), 0, 2), pitch = clamp(Number.isFinite(o.pitch) ? o.pitch : 1, 0.25, 4), pan = clamp(+o.pan || 0, -1, 1);
    const out = ctx.createGain(); out.gain.value = vol;
    if (pan && ctx.createStereoPanner) { const sp = ctx.createStereoPanner(); sp.pan.value = pan; out.connect(sp); sp.connect(sfxBus); }
    else out.connect(sfxBus);
    fn(out, pitch);
  } catch (e) { /* le son ne doit jamais casser le jeu */ }
}

// ---------------------------------------------------------------- musique (séquenceur à anticipation)
let tracks = [], timer = null, desired = null;

function mnote(dest, type, f, t, dur, vol, lp) {
  const c = ctx, o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.value = f;
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g);
  if (lp) { const b = filt('lowpass', lp, 0.5); g.connect(b); b.connect(dest); } else g.connect(dest);
  o.start(t); o.stop(t + dur + 0.03);
  o.onended = () => { try { o.disconnect(); } catch {} };
}
function mnoise(dest, t, dur, vol, type, f) {
  const c = ctx, s = c.createBufferSource(), g = c.createGain(), b = filt(type, f, 0.7);
  s.buffer = noiseBuf; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(b); b.connect(g); g.connect(dest);
  s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.02);
  s.onended = () => { try { s.disconnect(); } catch {} };
}

const MENU = {
  step: 0.3, len: 64,
  chords: [[60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62]], roots: [48, 45, 41, 43],
  mel: [76, 0, 79, 0, 76, 0, 74, 72, 72, 0, 76, 0, 81, 0, 79, 76, 69, 0, 72, 0, 77, 0, 76, 72, 74, 0, 79, 0, 83, 0, 81, 79,
    79, 0, 76, 0, 72, 0, 76, 79, 81, 0, 79, 76, 0, 0, 72, 76, 77, 0, 76, 72, 0, 0, 69, 72, 74, 0, 0, 71, 74, 0, 79, 0],
  play(i, t, o) {
    const bar = (i >> 3) & 3, s = i & 7, ch = this.chords[bar];
    if (s === 0 || s === 4) mnote(o, 'triangle', hz(this.roots[bar]), t, 0.55, 0.55);
    if (s & 1) mnote(o, 'sine', hz(ch[(s >> 1) % 3] + 12), t, 0.28, 0.16);
    const m = this.mel[i]; if (m) mnote(o, 'triangle', hz(m), t, 0.42, 0.32, 2400);
    if (s === 0) mnote(o, 'sine', hz(ch[0] + 12), t, 1.1, 0.1);
  },
};
const GAME = {
  step: 0.2, len: 64,
  chords: [[57, 60, 64], [53, 57, 60], [60, 64, 67], [55, 59, 62]], roots: [45, 41, 48, 43],
  hook: [81, 0, 79, 81, 84, 0, 81, 79, 77, 0, 76, 77, 81, 0, 77, 76, 79, 0, 76, 79, 84, 0, 79, 76, 83, 0, 79, 83, 86, 0, 83, 79],
  play(i, t, o) {
    const sec = i >> 5, bar = (i >> 3) & 3, s = i & 7, ch = this.chords[bar];
    const off = [0, 0, 12, 0, 0, 0, 12, 7][s];
    mnote(o, 'square', hz(this.roots[bar] + off), t, 0.17, 0.3, 700);
    if (s === 0 || s === 4) { // grosse caisse
      const c = ctx, os = c.createOscillator(), g = c.createGain();
      os.frequency.setValueAtTime(150, t); os.frequency.exponentialRampToValueAtTime(42, t + 0.12);
      g.gain.setValueAtTime(0.7, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
      os.connect(g); g.connect(o); os.start(t); os.stop(t + 0.16); os.onended = () => { try { os.disconnect(); } catch {} };
    }
    if (s === 2 || s === 6) mnoise(o, t, 0.1, 0.3, 'bandpass', 1800);
    if (s & 1) mnoise(o, t, 0.035, 0.12, 'highpass', 7000);
    if (sec === 0) { const k = [0, 1, 2, 1, 0, 1, 2, 2][s]; mnote(o, 'square', hz(ch[k] + 12), t, 0.15, 0.16, 3000); }
    else { const m = this.hook[i - 32]; if (m) mnote(o, 'square', hz(m), t, 0.18, 0.2, 3400); mnote(o, 'triangle', hz(ch[(s >> 1) % 3]), t, 0.18, 0.1); }
  },
};
const DEFS = { menu: MENU, game: GAME };

function tick() {
  const c = ctx;
  if (!c || c.state !== 'running') return;
  const horizon = c.currentTime + 0.16;
  for (const tr of tracks) {
    if (tr.dead) continue;
    if (tr.next < c.currentTime - 0.05) tr.next = c.currentTime + 0.03; // rattrape après une pause
    while (tr.next < horizon) { try { tr.def.play(tr.i, tr.next, tr.out); } catch {} tr.next += tr.def.step; tr.i = (tr.i + 1) % tr.def.len; }
  }
}
function fadeOutTrack(tr, s = 0.7) {
  if (tr.dead) return; tr.dead = true;
  const c = ctx, t = c.currentTime;
  try { tr.out.gain.cancelScheduledValues(t); tr.out.gain.setValueAtTime(tr.out.gain.value, t); tr.out.gain.linearRampToValueAtTime(0, t + s); } catch {}
  setTimeout(() => { try { tr.out.disconnect(); } catch {} tracks = tracks.filter(x => x !== tr); if (!tracks.length) { clearInterval(timer); timer = null; } }, s * 1000 + 250);
}
// aligne la musique réellement jouée sur la musique voulue (appelé à chaque changement d'état)
function reconcile() {
  try {
    if (!ctx) return;
    const live = tracks.find(t => !t.dead);
    const want = muted || !DEFS[desired] ? null : desired;
    if ((live?.name ?? null) === want) return;
    if (live) fadeOutTrack(live, muted ? 0.05 : 0.7);
    if (want && ctx.state === 'running') {
      const out = ctx.createGain(), t = ctx.currentTime;
      out.gain.setValueAtTime(0.0001, t); out.gain.linearRampToValueAtTime(1, t + (live ? 1.0 : 0.5));
      out.connect(musicBus);
      tracks.push({ name: want, def: DEFS[want], out, i: 0, next: t + 0.06, dead: false });
      if (!timer) timer = setInterval(tick, 40);
      tick();
    }
  } catch {}
}
export function music(name) {
  desired = DEFS[name] ? name : null;
  reconcile();
}

// ---------------------------------------------------------------- mute
export function isMuted() { return muted; }
export function setMuted(m) {
  muted = !!m;
  try { localStorage.setItem(KEY, muted ? 'true' : 'false'); } catch {}
  try {
    if (ctx) {
      const t = ctx.currentTime;
      master.gain.cancelScheduledValues(t); master.gain.setTargetAtTime(muted ? 0 : MASTER, t, 0.02);
      if (!testMode) {
        if (muted) setTimeout(() => { if (muted && ctx.state === 'running') ctx.suspend().catch(() => {}); }, 150);
        else if (ctx.state !== 'running') ctx.resume().catch(() => {});
      }
    } else if (!muted) unlockAudio();
    reconcile();
  } catch {}
}

// ---------------------------------------------------------------- hooks de test (rendu hors-ligne)
export function _testUseContext(c) { testMode = true; build(c); }
export function _testMusic(name, sec) { // programme d'un coup `sec` secondes de musique (contexte hors-ligne)
  const def = DEFS[name], out = ctx.createGain(); out.connect(musicBus);
  for (let i = 0, t = 0.05; t < sec; i++, t += def.step) def.play(i % def.len, t, out);
}
export function _debug() { return { state: ctx?.state ?? null, voices, tracks: tracks.filter(t => !t.dead).map(t => t.name), muted, failed }; }
