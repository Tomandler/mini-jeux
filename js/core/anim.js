// Boîte à outils d'animation partagée (propriété : agent UI & animations).
//
// CONTRAT STABLE : ces signatures ne changent pas.
//   shake(stage, force=1)                       tremblement d'écran (force ~0.5 léger … 3 énorme)
//   popText(stage, text, color='#fff', ms=1100) gros texte qui rebondit au centre (ex. "BUT !") -> l'élément
//   countdown(stage) -> Promise                 "3, 2, 1, GO !" puis résout (~2,3 s)
//   confetti(stage, colors?)                    pluie + canons de confettis (écran de victoire)
//   flash(stage, color='#fff')                  flash plein écran bref
//
// AJOUTS (facultatifs) :
//   reduced() -> bool                           l'utilisateur a demandé « réduire les animations »
//   burst(stage, x, y, opts?)                   gerbe de particules au point (x, y) du repère PAYSAGE de la scène
//   impact(stage, x, y, opts?)                  combo choc : étincelles + onde + petit shake (but, crash…)
//   floatText(stage, x, y, text, color='#fff')  petit texte qui monte et s'efface ("+1", "OUCH")
//   bump(el, scale=1.3)                         « boing » sur n'importe quel élément DOM
//   fxLayer(stage)                              calque canvas de particules posé sur la scène (créé à la demande,
//                                               un seul par scène, s'anime tout seul, coûte 0 quand il est vide)
//                                               -> { burst(x,y,opts), rain(opts), clear(), particles }
//   createParticles(max=800)                    système de particules À DESSINER SOI-MÊME dans son propre canvas :
//       const fx = createParticles();
//       fx.burst(x, y, { colors:['#ff5a4f'], count:20 });   // coordonnées = celles de TON canvas
//       // dans la boucle du jeu, après avoir dessiné la scène :
//       fx.update(dt); fx.draw(ctx);
//
// opts de burst (tous facultatifs) :
//   count=22  colors=[…]  shape='circle'|'square'|'confetti'|'star'|'spark'|'ring'
//   speed=320 (px/s)  angle=-PI/2 (direction moyenne)  spread=2*PI (ouverture totale, 2PI = tout autour)
//   size=9  life=0.75 (s)  gravity=900 (px/s², 0 = flotte)  drag=2.2  outline=false (contour encre)
//   ex. poussière au sol : burst(stage, x, y, { colors:['#fff'], angle:-Math.PI/2, spread:2.4, gravity:300, size:6 })
//   ex. onde de choc     : burst(stage, x, y, { shape:'ring', count:1, size:90, life:.4 })

import { sfx } from './sound.js';

const INK = '#1b1b2f';
const PARTY = ['#ff5a4f', '#22b3f5', '#ffd23f', '#6dffb3', '#ff8fcf', '#ffffff'];
const TAU = Math.PI * 2;
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[(Math.random() * a.length) | 0];

let rmq = null;
export function reduced() {
  try { rmq ??= matchMedia('(prefers-reduced-motion: reduce)'); return rmq.matches; } catch { return false; }
}

// ---------------------------------------------------------------- particules
export function createParticles(max = 800) {
  const P = [];
  const add = p => { if (P.length >= max) P.shift(); P.push(p); };
  const api = {
    get particles() { return P; },
    get count() { return P.length; },
    clear() { P.length = 0; },
    burst(x, y, o = {}) {
      const { count = 22, colors = PARTY, shape = 'circle', speed = 320, angle = -Math.PI / 2, spread = TAU,
        size = 9, life = 0.75, gravity = 900, drag = 2.2, outline = false } = o;
      const n = reduced() ? Math.ceil(count / 3) : count;
      for (let i = 0; i < n; i++) {
        const a = angle + (spread >= TAU ? Math.random() * TAU : rnd(-spread / 2, spread / 2));
        const v = shape === 'ring' ? 0 : speed * rnd(0.35, 1);
        add({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, age: 0, life: life * rnd(0.7, 1.15),
          size: shape === 'ring' ? size : size * rnd(0.6, 1.25), color: pick(colors), shape, outline,
          rot: Math.random() * TAU, vr: rnd(-8, 8), g: gravity, drag, flip: Math.random() * TAU, vf: rnd(6, 14), sway: 0 });
      }
      return api;
    },
    // confettis qui tombent du haut sur toute la largeur w
    rain(o = {}) {
      const { w = 800, count = 120, colors = PARTY, life = 3.2, size = 11 } = o;
      const n = reduced() ? 20 : count;
      for (let i = 0; i < n; i++) {
        add({ x: Math.random() * w, y: -20 - Math.random() * 260, vx: rnd(-40, 40), vy: rnd(80, 220), age: 0,
          life: life * rnd(0.8, 1.2), size: size * rnd(0.7, 1.2), color: pick(colors), shape: 'confetti', outline: false,
          rot: Math.random() * TAU, vr: rnd(-4, 4), g: 160, drag: 0.6, flip: Math.random() * TAU, vf: rnd(5, 12), sway: rnd(40, 90) });
      }
      return api;
    },
    update(dt) {
      dt = Math.min(dt, 0.05);
      for (let i = P.length - 1; i >= 0; i--) {
        const p = P[i];
        p.age += dt;
        if (p.age >= p.life) { P.splice(i, 1); continue; }
        const k = Math.exp(-p.drag * dt);
        p.vx *= k; p.vy = p.vy * k + p.g * dt;
        p.x += (p.vx + (p.sway ? Math.sin(p.age * 3 + p.flip) * p.sway : 0)) * dt; p.y += p.vy * dt;
        p.rot += p.vr * dt; p.flip += p.vf * dt;
      }
    },
    draw(ctx) {
      if (!P.length) return;
      ctx.save();
      for (const p of P) {
        const t = p.age / p.life;
        ctx.globalAlpha = p.shape === 'confetti' ? Math.min(1, (1 - t) * 4) : 1 - t * t;
        ctx.fillStyle = p.color; ctx.strokeStyle = p.outline ? INK : p.color;
        const s = p.shape === 'ring' ? p.size * (0.15 + 0.85 * Math.sqrt(t)) : p.size * (p.shape === 'confetti' ? 1 : 1 - t * 0.6);
        ctx.save(); ctx.translate(p.x, p.y);
        switch (p.shape) {
          case 'ring':
            ctx.lineWidth = Math.max(1, 10 * (1 - t)); ctx.beginPath(); ctx.arc(0, 0, s, 0, TAU); ctx.stroke(); break;
          case 'spark': {
            const a = Math.atan2(p.vy, p.vx), len = Math.min(40, Math.hypot(p.vx, p.vy) * 0.06) + s;
            ctx.rotate(a); ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, s * 0.45); ctx.strokeStyle = p.color;
            ctx.beginPath(); ctx.moveTo(-len, 0); ctx.lineTo(0, 0); ctx.stroke(); break;
          }
          case 'square':
            ctx.rotate(p.rot); ctx.fillRect(-s / 2, -s / 2, s, s);
            if (p.outline) { ctx.lineWidth = 2.5; ctx.strokeRect(-s / 2, -s / 2, s, s); } break;
          case 'confetti':
            ctx.rotate(p.rot); ctx.scale(1, Math.cos(p.flip)); ctx.fillRect(-s / 2, -s * 0.3, s, s * 0.6); break;
          case 'star':
            ctx.rotate(p.rot); star(ctx, s * 0.75); ctx.fill();
            if (p.outline) { ctx.lineWidth = 2.5; ctx.lineJoin = 'round'; ctx.stroke(); } break;
          default:
            ctx.beginPath(); ctx.arc(0, 0, s / 2, 0, TAU); ctx.fill();
            if (p.outline) { ctx.lineWidth = 2.5; ctx.stroke(); }
        }
        ctx.restore();
      }
      ctx.restore();
    },
  };
  return api;
}
function star(ctx, r) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
  ctx.closePath();
}

// Calque canvas de particules sur la scène (un par scène, au-dessus du jeu et des écrans de fin).
const layers = new WeakMap();
export function fxLayer(stage) {
  let L = layers.get(stage);
  if (L && L.cv.isConnected) return L;
  const cv = document.createElement('canvas');
  cv.className = 'fxlayer';
  stage.hud.append(cv);
  const ctx = cv.getContext('2d');
  const ps = createParticles();
  let raf = 0, last = 0;
  const tick = now => {
    raf = 0;
    if (!cv.isConnected) { ps.clear(); return; }
    const dt = last ? (now - last) / 1000 : 1 / 60; last = now;
    const { w, h } = stage.size(), dpr = Math.min(devicePixelRatio || 1, 2);
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ps.update(dt); ps.draw(ctx);
    if (ps.count) raf = requestAnimationFrame(tick); else last = 0;
  };
  const wake = () => { if (!raf) raf = requestAnimationFrame(tick); };
  L = {
    cv, particles: ps,
    burst(x, y, o) { ps.burst(x, y, o); wake(); return L; },
    rain(o = {}) { ps.rain({ w: stage.size().w, ...o }); wake(); return L; },
    clear() { ps.clear(); },
  };
  layers.set(stage, L);
  return L;
}
export function burst(stage, x, y, opts) { return fxLayer(stage).burst(x, y, opts); }
export function impact(stage, x, y, { color = '#ffd23f', force = 1 } = {}) {
  const L = fxLayer(stage);
  L.burst(x, y, { shape: 'ring', count: 1, size: 70 * force, life: 0.45, colors: ['#fff'] });
  L.burst(x, y, { shape: 'spark', count: 14, speed: 650 * force, size: 8, life: 0.4, gravity: 300, colors: [color, '#fff'] });
  L.burst(x, y, { shape: 'circle', count: 10, speed: 300 * force, size: 10, life: 0.6, gravity: 600, colors: [color, '#fff'], outline: true });
  shake(stage, 0.6 * force);
}

// ---------------------------------------------------------------- DOM
export function bump(el, scale = 1.3) {
  if (!el || reduced()) return;
  el.animate([{ scale: '1' }, { scale: `${scale}`, offset: 0.3 }, { scale: `${1 - (scale - 1) * 0.25}`, offset: 0.65 }, { scale: '1' }],
    { duration: 480, easing: 'ease-out' });
}

export function shake(stage, force = 1) {
  if (reduced() || !stage?.el) return;
  const k = [], n = 9;
  for (let i = 0; i <= n; i++) {
    const d = (1 - i / n) * 9 * force;
    k.push({ translate: i === 0 || i === n ? '0 0' : `${rnd(-d, d).toFixed(1)}px ${rnd(-d, d).toFixed(1)}px` });
  }
  stage.el.animate(k, { duration: 320 + 60 * force, easing: 'linear' });
}

export function popText(stage, text, color = '#fff', ms = 1100) {
  const d = document.createElement('div');
  d.className = 'poptext'; d.textContent = text; d.style.color = color;
  stage.hud.append(d);
  const C = 'translate(-50%,-50%)';
  const frames = reduced()
    ? [{ transform: `${C}`, opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 1, offset: 0.8 }, { transform: `${C}`, opacity: 0 }]
    : [
        { transform: `${C} scale(.2) rotate(-12deg)`, opacity: 0 },
        { transform: `${C} scale(1.22) rotate(4deg)`, opacity: 1, offset: 0.18 },
        { transform: `${C} scale(.94) rotate(-2deg)`, opacity: 1, offset: 0.3 },
        { transform: `${C} scale(1) rotate(0)`, opacity: 1, offset: 0.78 },
        { transform: `${C} translateY(-18%) scale(1.25)`, opacity: 0 },
      ];
  d.animate(frames, { duration: ms, easing: 'ease-out', fill: 'forwards' }).onfinish = () => d.remove();
  return d;
}

export async function countdown(stage) {
  const steps = [['3', '#fff'], ['2', '#fff'], ['1', '#fff'], ['GO !', '#ffd23f']];
  for (const [t, c] of steps) {
    const go = t === 'GO !';
    sfx(go ? 'go' : 'count');
    const el = popText(stage, t, c, go ? 800 : 650);
    if (go) el.classList.add('go');
    const { w, h } = stage.size();
    burst(stage, w / 2, h * 0.45, { shape: 'ring', count: 1, size: go ? 190 : 120, life: 0.45, colors: [go ? '#ffd23f' : '#ffffff'] });
    if (go) burst(stage, w / 2, h * 0.45, { shape: 'star', count: 16, speed: 520, size: 16, life: 0.7, gravity: 400, outline: true, colors: ['#ffd23f', '#fff'] });
    await new Promise(r => setTimeout(r, go ? 300 : 650));
  }
}

export function confetti(stage, colors = PARTY) {
  const L = fxLayer(stage), { w, h } = stage.size();
  L.rain({ colors, count: 110 });
  if (reduced()) return;
  const cannon = (x, dir, delay) => setTimeout(() => L.burst(x, h + 10, {
    shape: 'confetti', count: 55, colors, speed: h * 2.3, angle: -Math.PI / 2 + dir * 0.42, spread: 0.6, size: 12, life: 2.4, gravity: h * 1.6, drag: 1.4 }), delay);
  cannon(w * 0.04, 1, 60); cannon(w * 0.96, -1, 220);
  cannon(w * 0.04, 1, 900); cannon(w * 0.96, -1, 1050);
}

export function flash(stage, color = '#fff') {
  const d = document.createElement('div'); d.className = 'flash'; d.style.background = color; stage.hud.append(d);
  d.animate([{ opacity: reduced() ? 0.35 : 0.85 }, { opacity: 0 }], { duration: 320, easing: 'ease-out' }).onfinish = () => d.remove();
}

export function floatText(stage, x, y, text, color = '#fff') {
  const d = document.createElement('div');
  d.className = 'floattext'; d.textContent = text; d.style.color = color; d.style.left = x + 'px'; d.style.top = y + 'px';
  stage.hud.append(d);
  d.animate([
    { transform: 'translate(-50%,-50%) scale(.4)', opacity: 0 },
    { transform: 'translate(-50%,-90%) scale(1.15)', opacity: 1, offset: 0.2 },
    { transform: 'translate(-50%,-160%) scale(1)', opacity: 1, offset: 0.7 },
    { transform: 'translate(-50%,-220%) scale(.9)', opacity: 0 },
  ], { duration: 900, easing: 'ease-out', fill: 'forwards' }).onfinish = () => d.remove();
  return d;
}
