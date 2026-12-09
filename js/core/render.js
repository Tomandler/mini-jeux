// Outils de dessin partagés : canvas HiDPI, fonds de thème, formes à gros contours.
import { OUTLINE } from './themes.js';

// Crée un canvas qui suit la taille de la scène. resize() renvoie {w, h} en px CSS.
export function createCanvas(stage) {
  const cv = document.createElement('canvas');
  stage.el.prepend(cv);
  const ctx = cv.getContext('2d');
  const fit = () => {
    const { w, h } = stage.size();
    const dpr = Math.min(devicePixelRatio || 1, 3);
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { w, h };
  };
  return { cv, ctx, fit, remove: () => cv.remove() };
}

// Boucle à pas fixe (physique stable) + rendu à chaque frame.
export function loop(step, draw, dt = 1 / 60) {
  let raf, last = performance.now(), acc = 0, stopped = false;
  const tick = now => {
    if (stopped) return;
    acc += Math.min(0.1, (now - last) / 1000); last = now;
    while (acc >= dt) { step(dt); acc -= dt; }
    draw(now / 1000);
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  return { stop() { stopped = true; cancelAnimationFrame(raf); } };
}

// Générateur pseudo-aléatoire stable (décor identique à chaque frame)
export function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// Fond : dégradé + décor d'ambiance du thème. (coordonnées écran)
export function drawBackground(ctx, theme, w, h, t, groundY = h) {
  const g = ctx.createLinearGradient(0, 0, 0, groundY);
  g.addColorStop(0, theme.sky[0]); g.addColorStop(1, theme.sky[1]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  const r = rng(7);
  ctx.save();
  switch (theme.deco) {
    case 'clouds':
      ctx.fillStyle = 'rgba(255,255,255,.85)';
      for (let i = 0; i < 6; i++) {
        const x = ((r() * w * 1.4 + t * (8 + r() * 10)) % (w * 1.4)) - w * .2, y = r() * groundY * .5 + 10, s = 20 + r() * 30;
        ctx.beginPath(); ctx.arc(x, y, s, 0, 7); ctx.arc(x + s, y - s * .4, s * .9, 0, 7); ctx.arc(x + s * 2, y, s * .8, 0, 7); ctx.fill();
      }
      break;
    case 'stars':
      for (let i = 0; i < 60; i++) {
        const x = r() * w, y = r() * groundY, s = 1 + r() * 2.5;
        ctx.globalAlpha = .4 + .6 * Math.abs(Math.sin(t * (1 + r() * 2) + i));
        ctx.fillStyle = '#fff'; ctx.fillRect(x, y, s, s);
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = theme.accent; ctx.beginPath(); ctx.arc(w * .82, groundY * .25, 28, 0, 7); ctx.fill();
      break;
    case 'sun':
      ctx.fillStyle = theme.accent; ctx.globalAlpha = .9;
      ctx.beginPath(); ctx.arc(w * .78, groundY * .3, 46, 0, 7); ctx.fill();
      ctx.globalAlpha = .25; ctx.beginPath(); ctx.arc(w * .78, groundY * .3, 70 + Math.sin(t * 2) * 6, 0, 7); ctx.fill();
      break;
    case 'snow':
      ctx.fillStyle = '#fff';
      for (let i = 0; i < 70; i++) {
        const sp = 20 + r() * 30, x = (r() * w + Math.sin(t + i) * 12), y = (r() * h + t * sp) % h;
        ctx.beginPath(); ctx.arc(x, y, 1.5 + r() * 2.5, 0, 7); ctx.fill();
      }
      break;
    case 'embers':
      for (let i = 0; i < 40; i++) {
        const sp = 15 + r() * 40, x = r() * w + Math.sin(t * 2 + i) * 10, y = h - ((r() * h + t * sp) % h);
        ctx.fillStyle = i % 2 ? '#ffb02e' : '#ff6b3d'; ctx.fillRect(x, y, 3, 3);
      }
      break;
    case 'trees':
      for (let i = 0; i < 9; i++) {
        const x = r() * w, s = 30 + r() * 40;
        ctx.fillStyle = theme.groundEdge; ctx.globalAlpha = .45;
        ctx.beginPath(); ctx.arc(x, groundY - s * .9, s * .7, 0, 7); ctx.fill();
        ctx.fillRect(x - 5, groundY - s * .5, 10, s * .5);
      }
      break;
    case 'city':
      ctx.fillStyle = theme.groundEdge; ctx.globalAlpha = .3;
      for (let x = 0; x < w; x += 60 + r() * 40) {
        const bh = 60 + r() * groundY * .5, bw = 40 + r() * 40;
        ctx.fillRect(x, groundY - bh, bw, bh);
      }
      break;
  }
  ctx.restore();
}

// Formes "plates à gros contour"
export function outlined(ctx, fill, lw, path) {
  ctx.beginPath(); path(ctx);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (lw) { ctx.lineWidth = lw; ctx.strokeStyle = OUTLINE; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke(); }
}
export function rrect(ctx, x, y, w, h, r) {
  r = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
