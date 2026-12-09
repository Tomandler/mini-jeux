// Outils de dessin partagés : canvas HiDPI, fonds de thème animés, sols texturés, formes à gros contours.
//
// API (coordonnées ÉCRAN en px CSS, sauf mention) :
//   createCanvas(stage)                         -> { cv, ctx, fit(), remove() }
//   loop(step, draw, dt)                        boucle à pas fixe
//   rng(seed)                                   pseudo-aléatoire stable
//   drawBackground(ctx, theme, w, h, t, gy=h)   ciel + couches de parallaxe + décor animé (sol NON compris)
//   drawGround(ctx, theme, x0, y0, w, h, s=30)  bande de sol texturée (herbe à bandes, sable, neige…) ; s = px par mètre
//   groundPattern(ctx, theme, s=30)             motif du sol (fillStyle) pour remplir n'importe quel chemin (arènes…)
//   drawWater(ctx, theme, x0, y0, w, h, t, s)   liquide animé (eau, lave, sirop…) avec vagues en surface
//   outlined(ctx, fill, lw, path), rrect(ctx, x, y, w, h, r)
//   mix(a, b, k), shade(c, k), alpha(c, a)      utilitaires couleurs
// Performances : tout ce qui est statique est pré-rendu une fois dans des canvas hors-écran (cache par thème+taille).
// Une frame = 2 à 4 drawImage + quelques dizaines de particules.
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

// ======================================================================
// Couleurs
// ======================================================================
const hexRgb = c => {
  c = c.replace('#', ''); if (c.length === 3) c = c.split('').map(x => x + x).join('');
  const n = parseInt(c, 16); return [n >> 16 & 255, n >> 8 & 255, n & 255];
};
// mélange a -> b (k = 0..1)
export function mix(a, b, k) {
  const A = hexRgb(a), B = hexRgb(b);
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * k).toString(16).padStart(2, '0')).join('');
}
// k > 0 éclaircit, k < 0 assombrit (vers un violet nuit, plus joli que le noir)
export function shade(c, k) { return k >= 0 ? mix(c, '#ffffff', k) : mix(c, '#1d1640', -k); }
export function alpha(c, a) { const [r, g, b] = hexRgb(c); return `rgba(${r},${g},${b},${a})`; }

const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const hash = (a, b = 0) => { let x = (a * 374761393 + b * 668265263) | 0; x = (x ^ (x >>> 13)) * 1274126177 | 0; return ((x ^ (x >>> 16)) >>> 0) / 4294967296; };
const bgDpr = () => Math.min(devicePixelRatio || 1, 2);
const fgDpr = () => Math.min(devicePixelRatio || 1, 3);

function makeCanvas(w, h, scale) {
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.ceil(w * scale)); cv.height = Math.max(1, Math.ceil(h * scale));
  const c = cv.getContext('2d'); c.scale(scale, scale);
  return { cv, c, w, h };
}
// petit sprite centré : draw(c, w, h) ; renvoie { cv, w, h }
function sprite(w, h, draw) { const s = makeCanvas(w, h, bgDpr()); draw(s.c, w, h); return s; }
const blit = (ctx, s, x, y, k = 1) => ctx.drawImage(s.cv, x - s.w * k / 2, y - s.h * k / 2, s.w * k, s.h * k);

// Bruit 1D périodique (fréquences entières : se raccorde parfaitement sur u = 0..1)
function noise(seed, oct = 3, base = 1) {
  const r = rng(seed * 7919 + 13), H = []; let n = 0;
  for (let i = 0; i < oct; i++) { const a = 1 / (1 + i * 1.3); H.push([base * (i + 1) + (i ? (r() * 2 | 0) : 0), r() * TAU, a]); n += a; }
  return u => { let s = 0; for (const [f, p, a] of H) s += a * Math.sin(u * TAU * f + p); return s / n; };
}

// ======================================================================
// Primitives de décor (formes plates, sans contour : le fond reste discret)
// ======================================================================
function ridge(c, w, H, yf, step = 4) {
  c.beginPath(); c.moveTo(-4, H);
  for (let x = -4; x <= w + 4; x += step) c.lineTo(x, yf(x));
  c.lineTo(w + 4, yf(w + 4)); c.lineTo(w + 4, H); c.closePath(); c.fill();
}
// Collines douces : renvoie la fonction de hauteur (pour poser des objets dessus)
function hills(c, B, col, base, amp, seed, oct = 3, freq = 1) {
  const n = noise(seed, oct, freq), w = B.w;
  const yf = x => base - amp * (.5 + .5 * n(x / w));
  c.fillStyle = col; ridge(c, w, B.h, yf);
  return yf;
}
// Liseré clair sur le haut d'une colline (effet "lumière du haut")
function rim(c, B, yf, col, lw) {
  c.strokeStyle = col; c.lineWidth = lw; c.lineJoin = 'round'; c.beginPath();
  for (let x = -4; x <= B.w + 4; x += 4) c.lineTo(x, yf(x) + lw / 2);
  c.stroke();
}
// Montagnes à facettes (face droite à l'ombre) + calottes de neige
function peaks(c, B, o) {
  const r = rng(o.seed), w = B.w, pts = [];
  const sp = w / o.n;
  for (let x = -sp * .6 + r() * sp * .3; x < w + sp; x += sp * (.75 + r() * .5)) {
    const hh = o.hmin + r() * (o.hmax - o.hmin);
    pts.push({ x, y: o.base - hh, vy: o.base - hh * (.25 + r() * .3) });
  }
  // contour
  c.fillStyle = o.col; c.beginPath(); c.moveTo(-10, B.h); c.lineTo(-10, pts[0].vy);
  const V = [];
  pts.forEach((p, i) => {
    c.lineTo(p.x, p.y);
    const q = pts[i + 1];
    const vx = q ? p.x + (q.x - p.x) * (.4 + r() * .2) : w + 20, vy = q ? Math.max(p.vy, q.vy) : p.vy;
    V.push({ x: vx, y: vy }); c.lineTo(vx, vy);
  });
  c.lineTo(w + 20, B.h); c.closePath(); c.fill();
  pts.forEach((p, i) => {
    const vr = V[i], vl = i ? V[i - 1] : { x: p.x - (vr.x - p.x), y: vr.y };
    // face ombrée
    if (o.dark) {
      c.fillStyle = o.dark; c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(vr.x, vr.y);
      c.lineTo(vr.x - (vr.x - p.x) * .1, B.h); c.lineTo(p.x + (vr.x - p.x) * .12, B.h); c.closePath(); c.fill();
    }
    // neige
    if (o.cap && o.base - p.y > (o.capMin || 0)) {
      const f = o.capF || .3, L = [p.x + (vl.x - p.x) * f, p.y + (vl.y - p.y) * f], R = [p.x + (vr.x - p.x) * f, p.y + (vr.y - p.y) * f];
      const zig = k => [L[0] + (R[0] - L[0]) * k, L[1] + (R[1] - L[1]) * k + (k * 4 % 2 < 1 ? 1 : -.4) * (R[0] - L[0]) * .12];
      c.fillStyle = o.cap; c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(...L);
      for (const k of [.2, .38, .55, .75]) c.lineTo(...zig(k));
      c.lineTo(...R); c.closePath(); c.fill();
      if (o.capDark) {
        c.fillStyle = o.capDark; c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(...R); c.lineTo(...zig(.75)); c.lineTo(...zig(.55));
        c.lineTo(p.x + (R[0] - p.x) * .1, p.y + (L[1] - p.y) * .9); c.closePath(); c.fill();
      }
    }
  });
  return pts;
}
function pine(c, x, y, h, col, dark, snow, trunk) {
  c.fillStyle = trunk || dark; c.fillRect(x - h * .045, y - h * .2, h * .09, h * .2);
  c.lineJoin = 'round'; c.lineWidth = h * .04;
  for (let k = 0; k < 3; k++) {
    const by = y - h * (.12 + k * .25), ty = k === 2 ? y - h : by - h * .42, hw = h * (.3 - k * .07);
    c.fillStyle = c.strokeStyle = col;
    c.beginPath(); c.moveTo(x, ty); c.lineTo(x + hw, by); c.lineTo(x - hw, by); c.closePath(); c.fill(); c.stroke();
    if (dark) { c.fillStyle = dark; c.beginPath(); c.moveTo(x, ty); c.lineTo(x + hw + h * .02, by + h * .02); c.lineTo(x, by + h * .02); c.closePath(); c.fill(); }
    if (snow) {
      const f = k === 2 ? .5 : .32;
      c.fillStyle = snow; c.beginPath(); c.moveTo(x, ty); c.lineTo(x + hw * f, ty + (by - ty) * f);
      c.lineTo(x + hw * f * .4, ty + (by - ty) * f * .8); c.lineTo(x, ty + (by - ty) * f * 1.05);
      c.lineTo(x - hw * f * .5, ty + (by - ty) * f * .85); c.lineTo(x - hw * f, ty + (by - ty) * f); c.closePath(); c.fill();
    }
  }
}
function roundTree(c, x, y, h, col, dark, trunk, light) {
  c.fillStyle = trunk; c.beginPath(); c.moveTo(x - h * .06, y); c.lineTo(x - h * .04, y - h * .55); c.lineTo(x + h * .04, y - h * .55); c.lineTo(x + h * .06, y); c.fill();
  const r = h * .3, cy = y - h * .66;
  const blob = (dx, dy, s) => { c.beginPath(); c.arc(x + dx, cy + dy, r * s, 0, TAU); c.fill(); };
  c.fillStyle = dark; blob(0, 0, 1); blob(-r * .72, r * .38, .72); blob(r * .72, r * .38, .72);
  c.fillStyle = col; blob(-r * .1, -r * .1, .88); blob(-r * .8, r * .26, .58); blob(r * .58, r * .24, .56);
  if (light) { c.fillStyle = light; blob(-r * .32, -r * .36, .36); }
}
function lolliTree(c, x, y, h, col, dark, trunk) {
  c.strokeStyle = trunk; c.lineWidth = h * .07; c.lineCap = 'round';
  c.beginPath(); c.moveTo(x, y); c.lineTo(x, y - h * .6); c.stroke();
  c.fillStyle = dark; c.beginPath(); c.arc(x, y - h * .68, h * .32, 0, TAU); c.fill();
  c.fillStyle = col; c.beginPath(); c.arc(x - h * .04, y - h * .72, h * .28, 0, TAU); c.fill();
}
function bush(c, x, y, s, col, dark) {
  c.fillStyle = dark; for (const [dx, dy, k] of [[-.6, -.3, .55], [0, -.5, .7], [.6, -.3, .55]]) { c.beginPath(); c.arc(x + dx * s, y + dy * s, k * s, 0, TAU); c.fill(); }
  c.fillStyle = col; for (const [dx, dy, k] of [[-.66, -.36, .45], [-.06, -.58, .58], [.5, -.4, .42]]) { c.beginPath(); c.arc(x + dx * s, y + dy * s, k * s, 0, TAU); c.fill(); }
  c.fillRect(x - s * 1.1, y - s * .3, s * 2.2, s * .3);
}
function palm(c, x, y, h, lean, trunk, leaf, leafDark) {
  const tx = x + lean * h * .35, ty = y - h;
  // tronc segmenté
  const seg = 7;
  for (let i = 0; i < seg; i++) {
    const k0 = i / seg, k1 = (i + 1) / seg;
    const p = k => [x + lean * h * .35 * k * k, y - h * k], w0 = h * (.07 - .025 * k0), w1 = h * (.07 - .025 * k1);
    const [x0, y0] = p(k0), [x1, y1] = p(k1);
    c.fillStyle = i % 2 ? trunk : shade(trunk, -.12);
    c.beginPath(); c.moveTo(x0 - w0, y0); c.lineTo(x1 - w1 * 1.15, y1); c.lineTo(x1 + w1 * 1.15, y1); c.lineTo(x0 + w0, y0); c.closePath(); c.fill();
  }
  const fr = (dir, lift, len, col) => {
    const ex = tx + dir * len, ey = ty + len * (.5 - lift), cx = tx + dir * len * .55, cy = ty - len * (.28 + lift * .45), wv = len * .13;
    c.fillStyle = col; c.beginPath(); c.moveTo(tx, ty - h * .01);
    c.quadraticCurveTo(cx, cy - wv, ex, ey); c.quadraticCurveTo(cx, cy + wv, tx, ty + h * .03); c.fill();
  };
  const L = h * .5;
  for (const [d, l] of [[-1, .05], [1, .05], [-.55, .55], [.6, .5]]) fr(d, l, L * .95, leafDark);
  for (const [d, l] of [[-.95, .3], [.95, .28], [-.3, .8], [.35, .78], [-.75, -.05], [.8, -.08]]) fr(d, l, L, leaf);
  c.fillStyle = shade(trunk, -.25); for (const d of [-1, 1]) { c.beginPath(); c.arc(tx + d * h * .03, ty + h * .045, h * .035, 0, TAU); c.fill(); }
}
function cloudShape(c, x, y, s, seed = 1) {
  const r = rng(seed), n = 3 + (r() * 2 | 0), wdt = s * (2.2 + r() * .8);
  c.beginPath(); rrect(c, x - wdt / 2, y - s * .5, wdt, s * .5, s * .25); c.fill();
  for (let i = 0; i < n; i++) {
    const k = (i + .5) / n, rr = s * (.38 + r() * .3) * (1 - Math.abs(k - .5) * .8);
    c.beginPath(); c.arc(x - wdt / 2 + wdt * k, y - s * .45, rr, 0, TAU); c.fill();
  }
}
function buildings(c, B, o) {
  const r = rng(o.seed); let x = -r() * 20;
  while (x < B.w + 10) {
    const bw = o.wmin + r() * (o.wmax - o.wmin), bh = o.hmin + r() * (o.hmax - o.hmin), top = o.base - bh;
    const col = o.tint ? mix(o.col, o.tint[(r() * o.tint.length) | 0], o.tintK || .22) : o.col;
    c.fillStyle = col; c.fillRect(x, top, bw, B.h - top);
    const v = r();
    if (v < .18) { c.fillRect(x + bw * .2, top - bh * .08, bw * .6, bh * .08); c.fillRect(x + bw * .45, top - bh * .2, bw * .1, bh * .12); }
    else if (v < .3) { c.fillRect(x + bw * .48, top - bh * .22, 2 * B.U, bh * .22); }
    else if (v < .4) { c.beginPath(); c.moveTo(x, top); c.lineTo(x + bw / 2, top - bw * .35); c.lineTo(x + bw, top); c.fill(); }
    else if (v < .5) { c.beginPath(); c.arc(x + bw / 2, top, bw * .3, Math.PI, 0); c.fill(); }
    else if (v < .58 && o.tower) { const tw = bw * .3; c.fillRect(x + bw * .2, top - tw * 1.1, tw, tw * .8); c.fillRect(x + bw * .22, top - tw * .3, 2, tw * .3); c.fillRect(x + bw * .2 + tw - 4, top - tw * .3, 2, tw * .3); }
    if (o.win) {
      const ww = Math.max(3, bw * .14), wh = Math.max(3, ww * 1.3), gx = ww * .9, gyy = wh * .9;
      const cols = Math.max(1, Math.floor((bw - gx) / (ww + gx))), off = (bw - cols * (ww + gx) + gx) / 2;
      for (let yy = top + gyy * 1.4; yy < o.base - wh; yy += wh + gyy)
        for (let i = 0; i < cols; i++) {
          const lit = o.lit && r() < o.lit;
          if (!lit && o.sparse && r() < o.sparse) continue;
          c.fillStyle = lit ? o.litCol : (o.tint ? shade(col, .16) : o.win); c.fillRect(x + off + i * (ww + gx), yy, ww, wh);
        }
    }
    x += bw + (o.gap ? r() * o.gap : 0);
  }
}
function house(c, x, y, s, wall, roof, win) {
  c.fillStyle = wall; c.fillRect(x - s * .5, y - s * .7, s, s * .7);
  c.fillStyle = roof; c.beginPath(); c.moveTo(x - s * .62, y - s * .66); c.lineTo(x, y - s * 1.15); c.lineTo(x + s * .62, y - s * .66); c.fill();
  c.fillRect(x + s * .2, y - s * 1.08, s * .14, s * .3);
  if (win) { c.fillStyle = win; c.fillRect(x - s * .3, y - s * .5, s * .2, s * .2); c.fillRect(x + s * .1, y - s * .5, s * .2, s * .2); }
}

// ======================================================================
// Scènes : chacune empile des couches statiques (B.S) et animées (B.A)
// ======================================================================
// Haze : voile de la couleur d'horizon entre deux couches (profondeur atmosphérique)
function haze(B, y0, y1, a = .35, col) {
  B.S(c => {
    const g = c.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, alpha(col || B.th.sky[1], 0)); g.addColorStop(1, alpha(col || B.th.sky[1], a));
    c.fillStyle = g; c.fillRect(0, y0, B.w, y1 - y0);
    c.fillStyle = alpha(col || B.th.sky[1], a); c.fillRect(0, y1, B.w, B.h - y1);
  }, y0);
}

const SCENES = {
  hills(B) {
    const { th, gy, w, U } = B;
    B.S(c => { hills(c, B, th.far, gy * .6, gy * .16, 11, 3, 1); }, gy * .38);
    haze(B, gy * .55, gy * .8, .25);
    B.S(c => {
      const yf = hills(c, B, th.mid, gy * .76, gy * .12, 23, 2, 1);
      rim(c, B, yf, shade(th.mid, .12), 3 * U);
      const r = rng(5);
      for (let x = r() * 60; x < w; x += 50 * U + r() * 140 * U) roundTree(c, x, yf(x) + 6 * U, (34 + r() * 20) * U, shade(th.mid, -.08), shade(th.mid, -.2), shade(th.mid, -.35), shade(th.mid, .05));
    }, gy * .5);
    B.S(c => {
      const yf = hills(c, B, th.near, gy * .93, gy * .09, 37, 2, 2);
      rim(c, B, yf, shade(th.near, .12), 3 * U);
      const r = rng(8);
      for (let x = r() * 80; x < w; x += 90 * U + r() * 160 * U) bush(c, x, yf(x) + 4 * U, (9 + r() * 6) * U, shade(th.near, .06), shade(th.near, -.1));
      const fl = ['#ffffff', '#ffd23f', '#ff8fb0'];
      for (let i = 0; i < w / 14; i++) { const x = r() * w; c.fillStyle = fl[i % 3]; c.beginPath(); c.arc(x, yf(x) + (8 + r() * 30) * U, 1.8 * U, 0, TAU); c.fill(); }
    }, gy * .7);
  },

  dusk(B) {
    const { th, gy, w, U } = B;
    B.S(c => { hills(c, B, th.far, gy * .72, gy * .14, 4, 3, 1); }, gy * .5);
    B.S(c => {
      const yf = hills(c, B, th.mid, gy * .84, gy * .1, 9, 2, 1);
      const r = rng(3);
      for (let x = r() * 40; x < w; x += 18 * U + r() * 70 * U) pine(c, x, yf(x) + 4 * U, (26 + r() * 22) * U, th.mid, null);
    }, gy * .55);
    B.S(c => {
      const yf = hills(c, B, th.near, gy * .95, gy * .08, 17, 2, 2);
      const r = rng(4);
      for (const x of [w * .06, w * .94]) roundTree(c, x, yf(x) + 8 * U, 110 * U, th.near, th.near, shade(th.near, -.1));
      for (let x = w * .18; x < w * .85; x += 120 * U + r() * 100 * U) bush(c, x, yf(x) + 4 * U, 10 * U, th.near, th.near);
    }, gy * .5);
  },

  desert(B) {
    const { th, gy, w, U } = B;
    // mesas
    B.S(c => {
      const r = rng(4);
      const mesa = (x, mw, mh, col) => {
        const base = gy * .74, top = base - mh;
        c.fillStyle = col; c.beginPath(); c.moveTo(x - mw * .62, base); c.lineTo(x - mw * .5, top + mh * .12); c.lineTo(x - mw * .44, top);
        c.lineTo(x + mw * .44, top); c.lineTo(x + mw * .5, top + mh * .14); c.lineTo(x + mw * .6, base); c.fill();
        c.fillStyle = shade(col, -.06); c.fillRect(x - mw * .5, top + mh * .3, mw, mh * .07); c.fillRect(x - mw * .53, top + mh * .55, mw * 1.06, mh * .05);
        c.fillStyle = shade(col, -.1); c.beginPath(); c.moveTo(x + mw * .2, top); c.lineTo(x + mw * .44, top); c.lineTo(x + mw * .6, base); c.lineTo(x + mw * .3, base); c.fill();
      };
      mesa(w * .12, 150 * U, gy * .2, th.far); mesa(w * .45, 90 * U, gy * .13, th.far); mesa(w * .9, 190 * U, gy * .24, th.far);
      void r;
    }, gy * .45);
    B.S(c => {
      const yf = hills(c, B, th.mid, gy * .8, gy * .1, 12, 2, 1);
      rim(c, B, yf, shade(th.mid, .18), 3 * U);
    }, gy * .6);
    B.S(c => {
      const yf = hills(c, B, th.near, gy * .95, gy * .08, 31, 2, 2);
      rim(c, B, yf, shade(th.near, .16), 3 * U);
      const cac = (x, s) => {
        const y = yf(x) + 6 * U, col = '#6fae5c', dk = '#5a9a4c';
        c.fillStyle = col; c.strokeStyle = col; c.lineCap = 'round';
        c.lineWidth = s * .22; c.beginPath(); c.moveTo(x, y); c.lineTo(x, y - s); c.stroke();
        c.lineWidth = s * .15;
        c.beginPath(); c.moveTo(x, y - s * .45); c.lineTo(x - s * .3, y - s * .45); c.lineTo(x - s * .3, y - s * .75); c.stroke();
        c.beginPath(); c.moveTo(x, y - s * .6); c.lineTo(x + s * .28, y - s * .6); c.lineTo(x + s * .28, y - s * .85); c.stroke();
        c.strokeStyle = dk; c.lineWidth = s * .03; c.beginPath(); c.moveTo(x + s * .04, y); c.lineTo(x + s * .04, y - s * .95); c.stroke();
      };
      cac(w * .08, 58 * U); cac(w * .3, 34 * U); cac(w * .76, 46 * U); cac(w * .95, 30 * U);
      const r = rng(2); c.fillStyle = shade(th.near, -.1);
      for (let i = 0; i < 6; i++) { const x = r() * w; c.beginPath(); c.ellipse(x, yf(x) + 10 * U, 9 * U, 5 * U, 0, Math.PI, 0); c.fill(); }
    }, gy * .65);
  },

  savanna(B) {
    const { th, gy, w, U } = B;
    B.S(c => { hills(c, B, th.far, gy * .78, gy * .06, 6, 2, 1); }, gy * .6);
    B.S(c => {
      const yf = hills(c, B, th.mid, gy * .88, gy * .05, 14, 2, 1);
      const acacia = (x, s) => {
        const y = yf(x) + 4 * U; c.fillStyle = c.strokeStyle = th.near; c.lineCap = 'round';
        c.lineWidth = s * .07; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x - s * .05, y - s * .4, x - s * .25, y - s * .72);
        c.moveTo(x - s * .03, y - s * .35); c.quadraticCurveTo(x + s * .15, y - s * .5, x + s * .3, y - s * .7); c.stroke();
        for (const [dx, dy, rx, ry] of [[-.3, -.78, .42, .1], [.25, -.76, .38, .09], [0, -.86, .5, .1]]) { c.beginPath(); c.ellipse(x + dx * s, y + dy * s, rx * s, ry * s, 0, 0, TAU); c.fill(); }
      };
      acacia(w * .16, 120 * U); acacia(w * .8, 90 * U); acacia(w * .55, 50 * U);
      // girafe
      const gx = w * .34, gyy = yf(w * .34) + 3 * U, s = 70 * U;
      c.fillStyle = c.strokeStyle = th.near; c.lineCap = 'round'; c.lineWidth = s * .05;
      c.beginPath(); c.ellipse(gx, gyy - s * .5, s * .2, s * .1, -.1, 0, TAU); c.fill();
      for (const dx of [-.14, -.08, .1, .16]) { c.beginPath(); c.moveTo(gx + dx * s, gyy - s * .48); c.lineTo(gx + dx * s, gyy); c.stroke(); }
      c.lineWidth = s * .07; c.beginPath(); c.moveTo(gx + s * .14, gyy - s * .54); c.lineTo(gx + s * .3, gyy - s * 1.05); c.stroke();
      c.beginPath(); c.ellipse(gx + s * .35, gyy - s * 1.06, s * .09, s * .045, .3, 0, TAU); c.fill();
      c.lineWidth = s * .02; c.beginPath(); c.moveTo(gx + s * .29, gyy - s * 1.08); c.lineTo(gx + s * .28, gyy - s * 1.15); c.stroke();
    }, gy * .4);
    B.S(c => {
      const yf = hills(c, B, mix(th.near, th.mid, .55), gy * .97, gy * .04, 29, 2, 2);
      const r = rng(9); c.strokeStyle = mix(th.near, th.mid, .55); c.lineWidth = 2 * U; c.lineCap = 'round';
      c.beginPath(); for (let x = 0; x < w; x += 5 * U + r() * 6 * U) { const y = yf(x) + 2; c.moveTo(x, y); c.lineTo(x + (r() - .5) * 6 * U, y - (6 + r() * 10) * U); } c.stroke();
    }, gy * .75);
  },

  snowpeaks(B) {
    const { th, gy, w, U } = B;
    B.S(c => peaks(c, B, { seed: 3, n: 4, base: gy * .72, hmin: gy * .22, hmax: gy * .42, col: th.far, dark: shade(th.far, -.07), cap: '#ffffff', capDark: '#e6eefc', capF: .34 }), gy * .2);
    haze(B, gy * .5, gy * .78, .45);
    B.S(c => peaks(c, B, { seed: 8, n: 5, base: gy * .84, hmin: gy * .12, hmax: gy * .26, col: th.mid, dark: shade(th.mid, -.08), cap: '#ffffff', capDark: '#dfe8f8', capF: .42 }), gy * .45);
    B.S(c => {
      const yf = hills(c, B, '#f4f8ff', gy * .95, gy * .08, 41, 2, 2);
      rim(c, B, yf, '#ffffff', 3 * U);
      const r = rng(6);
      for (let x = r() * 30; x < w; x += 30 * U + r() * 90 * U) {
        if (x > w * .25 && x < w * .75 && r() < .6) continue;
        pine(c, x, yf(x) + 5 * U, (40 + r() * 34) * U, th.near, shade(th.near, -.15), '#ffffff', '#6d5a6a');
      }
    }, gy * .6);
  },

  alps(B) {
    const { th, gy, w, U } = B;
    B.S(c => peaks(c, B, { seed: 21, n: 3, base: gy * .7, hmin: gy * .3, hmax: gy * .5, col: th.far, dark: shade(th.far, -.08), cap: '#ffffff', capDark: '#e2ebf8', capF: .42 }), gy * .1);
    haze(B, gy * .4, gy * .72, .5);
    B.S(c => peaks(c, B, { seed: 5, n: 4, base: gy * .8, hmin: gy * .16, hmax: gy * .3, col: th.mid, dark: shade(th.mid, -.1), cap: '#f4f8ff', capDark: '#d5e1f2', capF: .3, capMin: gy * .22 }), gy * .4);
    B.S(c => {
      const yf = hills(c, B, '#9fd47a', gy * .86, gy * .07, 15, 2, 1);
      rim(c, B, yf, '#b6e08f', 3 * U);
      // chalet
      const x = w * .66, y = yf(w * .66) + 3 * U, s = 28 * U;
      c.fillStyle = '#b5784a'; c.fillRect(x - s * .55, y - s * .6, s * 1.1, s * .6);
      c.fillStyle = '#7a4a2e'; c.beginPath(); c.moveTo(x - s * .8, y - s * .55); c.lineTo(x, y - s * 1.05); c.lineTo(x + s * .8, y - s * .55); c.fill();
      c.fillStyle = '#ffe9a8'; c.fillRect(x - s * .3, y - s * .42, s * .18, s * .18); c.fillRect(x + s * .12, y - s * .42, s * .18, s * .18);
    }, gy * .55);
    B.S(c => {
      const yf = hills(c, B, th.near, gy * .97, gy * .06, 33, 2, 2);
      const r = rng(12);
      for (let x = -10; x < w + 10; x += 14 * U + r() * 30 * U) {
        if (x > w * .2 && x < w * .8 && r() < .75) continue;
        pine(c, x, yf(x) + 6 * U, (36 + r() * 40) * U, shade(th.near, .05), shade(th.near, -.15));
      }
    }, gy * .6);
  },

  village(B) {
    const { th, gy, w, U } = B;
    B.S(c => { hills(c, B, th.far, gy * .7, gy * .14, 7, 3, 1); }, gy * .45);
    B.S(c => {
      const yf = hills(c, B, th.mid, gy * .84, gy * .08, 18, 2, 1);
      const r = rng(4);
      for (let x = w * .08 + r() * 40; x < w; x += 70 * U + r() * 120 * U) {
        const s = (22 + r() * 10) * U;
        house(c, x, yf(x) + 4 * U, s, shade(th.mid, .08), shade(th.mid, -.12), r() < .8 ? '#ffd86a' : null);
      }
      for (let x = r() * 50; x < w; x += 40 * U + r() * 80 * U) pine(c, x, yf(x) + 4 * U, (24 + r() * 16) * U, shade(th.mid, -.1), null);
    }, gy * .5);
    B.S(c => {
      const yf = hills(c, B, th.near, gy * .96, gy * .07, 27, 2, 2);
      for (const [x, s] of [[w * .05, 120], [w * .13, 80], [w * .9, 130], [w * .97, 70]]) roundTree(c, x, yf(x) + 8 * U, s * U, shade(th.near, .04), th.near, th.near);
    }, gy * .45);
  },

  candy(B) {
    const { th, gy, w, U } = B;
    B.S(c => {
      c.fillStyle = th.far; const r = rng(2);
      for (let x = -20; x < w + 40; x += 40 * U + r() * 40 * U) { const rr = (40 + r() * 40) * U; c.beginPath(); c.arc(x, gy * .7, rr, 0, TAU); c.fill(); }
      c.fillRect(0, gy * .7, w, B.h);
    }, gy * .3);
    B.S(c => {
      const yf = hills(c, B, th.mid, gy * .82, gy * .08, 5, 2, 1);
      const r = rng(7), cols = ['#ff6fa8', '#7be0ff', '#ffd23f', '#a98bff', '#6fe0a8'];
      const lolli = (x, s, col) => {
        const y = yf(x) + 4 * U;
        c.fillStyle = '#ffffff'; c.fillRect(x - s * .04, y - s, s * .08, s);
        c.fillStyle = col; c.beginPath(); c.arc(x, y - s, s * .3, 0, TAU); c.fill();
        c.strokeStyle = '#ffffff'; c.lineWidth = s * .06; c.beginPath();
        for (let a = 0; a < 12; a += .2) { const rr = s * .26 * a / 12; c.lineTo(x + Math.cos(a) * rr, y - s + Math.sin(a) * rr); } c.stroke();
      };
      const cane = (x, s) => {
        const y = yf(x) + 4 * U; c.lineCap = 'round'; c.lineWidth = s * .1;
        const path = () => { c.beginPath(); c.moveTo(x, y); c.lineTo(x, y - s * .75); c.arc(x + s * .15, y - s * .75, s * .15, Math.PI, 0); c.lineTo(x + s * .3, y - s * .65); };
        c.strokeStyle = '#ffffff'; path(); c.stroke();
        c.strokeStyle = '#ff5a6f'; c.setLineDash([s * .08, s * .1]); path(); c.stroke(); c.setLineDash([]);
      };
      for (let x = 30 * U, i = 0; x < w; x += 80 * U + r() * 90 * U, i++) (i % 3 === 2 ? cane(x, (50 + r() * 20) * U) : lolli(x, (40 + r() * 40) * U, cols[i % cols.length]));
    }, gy * .3);
    B.S(c => {
      const yf = hills(c, B, th.near, gy * .95, gy * .06, 19, 2, 2);
      // glaçage blanc qui coule
      c.fillStyle = '#ffffff'; c.beginPath(); c.moveTo(-4, yf(-4));
      for (let x = -4; x <= w + 4; x += 4) c.lineTo(x, yf(x) - 2);
      for (let x = w + 4; x >= -4; x -= 4) { const d = Math.max(0, Math.sin(x * .045) * Math.sin(x * .013 + 1)) * 16 * U; c.lineTo(x, yf(x) + 5 * U + d); }
      c.fill();
      const r = rng(3), cols = ['#ff5a6f', '#7be0ff', '#ffd23f', '#6fe0a8', '#a98bff'];
      for (let i = 0; i < w / 10; i++) { const x = r() * w, y = yf(x) + (14 + r() * 40) * U; c.save(); c.translate(x, y); c.rotate(r() * 3); c.fillStyle = cols[i % 5]; c.beginPath(); rrect(c, -3 * U, -1.2 * U, 6 * U, 2.4 * U, 1.2 * U); c.fill(); c.restore(); }
      // gumdrops
      for (const [x, s, col] of [[w * .06, 34, '#ff6fa8'], [w * .94, 40, '#7be0ff'], [w * .86, 22, '#ffd23f']]) {
        const y = yf(x) + 6 * U, S2 = s * U; c.fillStyle = col; c.beginPath(); c.moveTo(x - S2, y); c.quadraticCurveTo(x - S2, y - S2 * 1.3, x, y - S2 * 1.3); c.quadraticCurveTo(x + S2, y - S2 * 1.3, x + S2, y); c.fill();
        c.fillStyle = 'rgba(255,255,255,.5)'; c.beginPath(); c.ellipse(x - S2 * .4, y - S2 * .8, S2 * .15, S2 * .3, -.4, 0, TAU); c.fill();
      }
    }, gy * .6);
  },

  volcano(B) {
    const { th, gy, w, U } = B;
    const vx = w * .64, top = gy * .3, base = gy * .8, crater = 34 * U;
    B.crater = [vx, top];
    B.S(c => {
      hills(c, B, shade(th.far, .06), gy * .74, gy * .1, 3, 2, 1);
      c.fillStyle = th.far; c.beginPath(); c.moveTo(vx - w * .4, base); c.quadraticCurveTo(vx - w * .1, base - gy * .1, vx - crater, top);
      c.lineTo(vx + crater, top); c.quadraticCurveTo(vx + w * .1, base - gy * .1, vx + w * .42, base); c.fill();
      c.fillStyle = shade(th.far, -.12); c.beginPath(); c.moveTo(vx + crater * .2, top); c.lineTo(vx + crater, top); c.quadraticCurveTo(vx + w * .1, base - gy * .1, vx + w * .42, base); c.lineTo(vx + w * .1, base); c.fill();
      // coulées
      c.strokeStyle = '#ff8a2e'; c.lineCap = 'round'; c.lineJoin = 'round';
      for (const [dx, len, lw] of [[-.6, .6, 7], [.3, .45, 5], [-.1, .8, 4]]) {
        c.lineWidth = lw * U; c.beginPath(); c.moveTo(vx + dx * crater, top + 2);
        for (let k = 0; k <= 1; k += .1) c.lineTo(vx + dx * crater + dx * k * w * .12 + Math.sin(k * 9 + dx * 5) * 6 * U, top + k * (base - top) * len);
        c.stroke();
      }
      c.fillStyle = '#ffb02e'; c.beginPath(); c.ellipse(vx, top + 2, crater * .9, 6 * U, 0, 0, TAU); c.fill();
    }, gy * .2);
    B.A((ctx, t) => { // lueur du cratère
      const p = .6 + .4 * Math.sin(t * 2.2) * Math.sin(t * .7 + 1);
      ctx.globalAlpha = .35 + .25 * p; blit(ctx, B.spr.glow, vx, top, 1 + .1 * p);
    });
    B.spr.glow = sprite(220 * U, 140 * U, (c, sw, sh) => {
      const g = c.createRadialGradient(sw / 2, sh / 2, 0, sw / 2, sh / 2, sw / 2);
      g.addColorStop(0, 'rgba(255,190,80,.9)'); g.addColorStop(.35, 'rgba(255,120,50,.35)'); g.addColorStop(1, 'rgba(255,80,40,0)');
      c.fillStyle = g; c.scale(1, sh / sw); c.beginPath(); c.arc(sw / 2, sw / 2, sw / 2, 0, TAU); c.fill();
    });
    FX.smoke(B);
    B.S(c => {
      peaks(c, B, { seed: 9, n: 6, base: gy * .9, hmin: gy * .08, hmax: gy * .18, col: th.mid, dark: shade(th.mid, -.15) });
    }, gy * .6);
    B.S(c => {
      const yf = hills(c, B, th.near, gy * .97, gy * .05, 44, 3, 2);
      c.fillStyle = th.near;
      for (const [x, s] of [[w * .04, 70], [w * .1, 40], [w * .93, 60], [w * .99, 90]]) {
        c.beginPath(); c.moveTo(x - s * .3 * U, yf(x) + 5); c.lineTo(x - s * .05 * U, yf(x) - s * U); c.lineTo(x + s * .32 * U, yf(x) + 5); c.fill();
      }
      c.strokeStyle = '#ff7a2a'; c.lineWidth = 2 * U; const r = rng(4);
      for (let i = 0; i < 5; i++) { const x = r() * w, y = yf(x) + 10 * U; c.beginPath(); c.moveTo(x, y); c.lineTo(x + 8 * U, y + 8 * U); c.lineTo(x + 4 * U, y + 18 * U); c.stroke(); }
    }, gy * .6);
  },

  moon(B) {
    const { th, gy, w, U } = B;
    B.S(c => { // petite planète bleue
      const x = w * .14, y = gy * .2, r = 16 * U;
      c.fillStyle = '#4fb8ff'; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
      c.save(); c.beginPath(); c.arc(x, y, r, 0, TAU); c.clip();
      c.fillStyle = '#6fe08a'; c.beginPath(); c.ellipse(x - r * .3, y - r * .2, r * .45, r * .3, .4, 0, TAU); c.fill(); c.beginPath(); c.ellipse(x + r * .5, y + r * .4, r * .35, r * .25, -.3, 0, TAU); c.fill();
      c.fillStyle = 'rgba(20,10,60,.35)'; c.beginPath(); c.arc(x + r * .5, y + r * .3, r * 1.05, 0, TAU); c.fill(); c.restore();
    }, 0);
    B.S(c => peaks(c, B, { seed: 31, n: 7, base: gy * .78, hmin: gy * .06, hmax: gy * .16, col: th.far, dark: shade(th.far, -.12) }), gy * .5);
    const craters = (c, yf, col, n, seed, smin, smax) => {
      const r = rng(seed);
      for (let i = 0; i < n; i++) {
        const x = r() * w, s = (smin + r() * (smax - smin)) * U, y = yf(x) + s * .6 + r() * 30 * U;
        c.fillStyle = shade(col, -.15); c.beginPath(); c.ellipse(x, y, s, s * .35, 0, 0, TAU); c.fill();
        c.fillStyle = shade(col, .12); c.beginPath(); c.ellipse(x, y + s * .08, s * .8, s * .24, 0, 0, Math.PI); c.fill();
      }
    };
    B.S(c => { const yf = hills(c, B, th.mid, gy * .86, gy * .06, 8, 3, 1); rim(c, B, yf, shade(th.mid, .12), 2 * U); craters(c, yf, th.mid, 7, 3, 8, 18); }, gy * .6);
    B.S(c => {
      const yf = hills(c, B, th.near, gy * .97, gy * .05, 13, 3, 2); rim(c, B, yf, shade(th.near, .15), 2 * U); craters(c, yf, th.near, 5, 7, 12, 24);
      // fusée posée
      const x = w * .9, y = yf(w * .9) + 4 * U, s = 46 * U;
      c.fillStyle = '#eef0ff'; c.beginPath(); c.moveTo(x, y - s); c.quadraticCurveTo(x + s * .22, y - s * .7, x + s * .16, y - s * .15); c.lineTo(x - s * .16, y - s * .15); c.quadraticCurveTo(x - s * .22, y - s * .7, x, y - s); c.fill();
      c.fillStyle = '#ff5a4f'; c.beginPath(); c.moveTo(x - s * .16, y - s * .35); c.lineTo(x - s * .32, y); c.lineTo(x - s * .14, y - s * .1); c.fill(); c.beginPath(); c.moveTo(x + s * .16, y - s * .35); c.lineTo(x + s * .32, y); c.lineTo(x + s * .14, y - s * .1); c.fill();
      c.fillStyle = '#22b3f5'; c.beginPath(); c.arc(x, y - s * .6, s * .08, 0, TAU); c.fill();
    }, gy * .6);
  },

  beach(B) {
    const { th, gy, w, U } = B;
    const hy = gy * .62;
    B.S(c => {
      // île lointaine
      c.fillStyle = th.far; c.beginPath(); c.ellipse(w * .78, hy, 90 * U, 16 * U, 0, Math.PI, 0); c.fill();
      c.beginPath(); c.ellipse(w * .84, hy, 40 * U, 24 * U, 0, Math.PI, 0); c.fill();
      // mer
      const g = c.createLinearGradient(0, hy, 0, gy);
      g.addColorStop(0, shade(th.mid, .25)); g.addColorStop(1, th.mid);
      c.fillStyle = g; c.fillRect(0, hy, w, B.h - hy);
      c.fillStyle = shade(th.mid, .5); c.fillRect(0, hy, w, 2 * U);
    }, gy * .45);
    FX.waves(B, hy, gy);
    FX.boat(B, hy);
    B.S(c => {
      // dune de sable avant
      c.fillStyle = shade(th.ground, .25);
      const yf = x => gy * .97 - gy * .04 * (.5 + .5 * Math.sin(x / w * TAU * 1.5 + 1));
      ridge(c, w, B.h, yf);
      palm(c, w * .07, gy + 2, 150 * U, .45, '#c98a4a', '#4fbf5f', '#3f9a4a');
      palm(c, w * .95, gy + 2, 120 * U, -.4, '#c98a4a', '#4fbf5f', '#3f9a4a');
      // parasol
      const x = w * .82, y = yf(w * .82) + 4 * U, s = 44 * U;
      c.strokeStyle = '#ffffff'; c.lineWidth = 3 * U; c.beginPath(); c.moveTo(x, y); c.lineTo(x - s * .1, y - s); c.stroke();
      for (let i = 0; i < 4; i++) {
        c.fillStyle = i % 2 ? '#ffffff' : '#ff5d8f'; c.beginPath(); c.moveTo(x - s * .1, y - s * 1.05);
        const a0 = Math.PI + i * Math.PI / 4, a1 = a0 + Math.PI / 4;
        c.lineTo(x - s * .1 + Math.cos(a0) * s * .6, y - s + Math.sin(a0) * s * .2 + s * .15); c.lineTo(x - s * .1 + Math.cos(a1) * s * .6, y - s + Math.sin(a1) * s * .2 + s * .15); c.fill();
      }
    }, gy * .05);
  },

  icebergs(B) {
    const { th, gy, w, U } = B;
    const hy = gy * .66;
    B.S(c => {
      peaks(c, B, { seed: 17, n: 5, base: hy + 1, hmin: gy * .08, hmax: gy * .18, col: th.far, dark: '#c2e6f6' });
      c.fillStyle = th.mid; c.fillRect(0, hy, w, B.h - hy);
      const g = c.createLinearGradient(0, hy, 0, gy); g.addColorStop(0, shade(th.mid, .3)); g.addColorStop(1, alpha(th.mid, 0));
      c.fillStyle = g; c.fillRect(0, hy, w, gy - hy);
      const berg = (x, s) => {
        const y = hy + gy * .09;
        c.fillStyle = 'rgba(255,255,255,.35)'; c.beginPath(); c.moveTo(x - s * .7, y); c.lineTo(x + s * .7, y); c.lineTo(x + s * .3, y + s * .5); c.lineTo(x - s * .4, y + s * .4); c.fill();
        c.fillStyle = '#ffffff'; c.beginPath(); c.moveTo(x - s * .75, y); c.lineTo(x - s * .45, y - s * .5); c.lineTo(x - s * .1, y - s * .62); c.lineTo(x + s * .2, y - s * .95); c.lineTo(x + s * .5, y - s * .4); c.lineTo(x + s * .75, y); c.fill();
        c.fillStyle = '#cdeefc'; c.beginPath(); c.moveTo(x + s * .2, y - s * .95); c.lineTo(x + s * .5, y - s * .4); c.lineTo(x + s * .75, y); c.lineTo(x + s * .1, y); c.fill();
      };
      berg(w * .2, 70 * U); berg(w * .58, 46 * U); berg(w * .88, 90 * U);
    }, gy * .45);
    FX.waves(B, hy, gy);
    B.S(c => {
      // banquise avant + pingouins
      c.fillStyle = '#ffffff';
      const yf = x => gy * .95 - gy * .05 * (.5 + .5 * Math.sin(x / w * TAU * 2 + .5));
      ridge(c, w, B.h, yf);
      c.fillStyle = '#d6f1fc'; c.fillRect(0, gy - 2 * U, w, B.h);
      const peng = (x, s, f) => {
        const y = yf(x) + 3 * U;
        c.fillStyle = '#2c3550'; c.beginPath(); c.ellipse(x, y - s * .5, s * .3, s * .5, 0, 0, TAU); c.fill();
        c.fillStyle = '#ffffff'; c.beginPath(); c.ellipse(x + f * s * .06, y - s * .42, s * .2, s * .38, 0, 0, TAU); c.fill();
        c.fillStyle = '#ffa53a'; c.beginPath(); c.moveTo(x + f * s * .2, y - s * .78); c.lineTo(x + f * s * .42, y - s * .72); c.lineTo(x + f * s * .2, y - s * .68); c.fill();
        c.fillStyle = '#2c3550'; c.beginPath(); c.arc(x + f * s * .12, y - s * .8, s * .04, 0, TAU); c.fill();
      };
      peng(w * .1, 30 * U, 1); peng(w * .14, 24 * U, -1); peng(w * .92, 28 * U, -1);
    }, gy * .55);
  },

  forest(B) {
    const { th, gy, w, U } = B;
    B.S(c => {
      const yf = hills(c, B, th.far, gy * .66, gy * .1, 2, 2, 1);
      const r = rng(9); for (let x = -10; x < w + 10; x += 9 * U + r() * 10 * U) pine(c, x, yf(x) + 8 * U, (28 + r() * 26) * U, th.far, null);
    }, gy * .3);
    haze(B, gy * .5, gy * .75, .35);
    B.S(c => {
      const yf = hills(c, B, th.mid, gy * .8, gy * .08, 6, 2, 1);
      const r = rng(2); for (let x = -10; x < w + 10; x += 16 * U + r() * 26 * U) pine(c, x, yf(x) + 8 * U, (44 + r() * 40) * U, th.mid, shade(th.mid, -.08));
    }, gy * .35);
    B.S(c => {
      const yf = hills(c, B, th.near, gy * .96, gy * .05, 10, 2, 2);
      const r = rng(5);
      for (const [x, s] of [[w * .03, 150], [w * .12, 110], [w * .9, 140], [w * .985, 100]]) pine(c, x, yf(x) + 8 * U, s * U, th.near, shade(th.near, -.1), null, '#7a5232');
      for (let x = w * .2; x < w * .82; x += 70 * U + r() * 90 * U) {
        const y = yf(x) + 5 * U; bush(c, x, y, 11 * U, shade(th.near, .06), shade(th.near, -.08));
        if (r() < .5) { c.fillStyle = '#ff5a4f'; c.beginPath(); c.arc(x + 18 * U, y - 6 * U, 5 * U, Math.PI, 0); c.fill(); c.fillStyle = '#fff'; c.fillRect(x + 16.5 * U, y - 6 * U, 3 * U, 6 * U); }
      }
    }, gy * .45);
  },

  jungle(B) {
    const { th, gy, w, U } = B;
    B.S(c => {
      c.fillStyle = th.far; const r = rng(6);
      for (let x = -20; x < w + 30; x += 26 * U + r() * 26 * U) { const rr = (26 + r() * 22) * U; c.beginPath(); c.arc(x, gy * .62 - r() * gy * .1, rr, 0, TAU); c.fill(); }
      c.fillRect(0, gy * .62, w, B.h);
    }, gy * .3);
    haze(B, gy * .55, gy * .78, .3);
    B.S(c => {
      const r = rng(8), col = th.mid, dk = shade(th.mid, -.12);
      for (let x = 10 * U; x < w; x += 70 * U + r() * 80 * U) {
        const hgt = gy * (.35 + r() * .2), y = gy * .9;
        c.fillStyle = shade(col, -.25); c.fillRect(x - 5 * U, y - hgt, 10 * U, hgt);
        for (const [dx, dy, s] of [[-.5, -.05, .7], [.5, -.02, .75], [0, -.25, .9]]) { c.fillStyle = dk; c.beginPath(); c.arc(x + dx * 50 * U, y - hgt + dy * 60 * U + 6 * U, s * 34 * U, 0, TAU); c.fill(); }
        for (const [dx, dy, s] of [[-.5, -.1, .6], [.45, -.06, .62], [-.05, -.3, .78]]) { c.fillStyle = col; c.beginPath(); c.arc(x + dx * 50 * U, y - hgt + dy * 60 * U, s * 34 * U, 0, TAU); c.fill(); }
      }
      hills(c, B, col, gy * .9, gy * .06, 3, 2, 2);
    }, gy * .25);
    // lianes (coins hauts) + grandes feuilles
    B.S(c => {
      const leafy = (x0, y0, x1, y1, col) => {
        c.strokeStyle = col; c.lineWidth = 3 * U; c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo((x0 + x1) / 2, y1 + 20 * U, x1, y1); c.stroke();
        for (let k = .15; k < 1; k += .14) {
          const t = k, x = (1 - t) ** 2 * x0 + 2 * (1 - t) * t * (x0 + x1) / 2 + t * t * x1, y = (1 - t) ** 2 * y0 + 2 * (1 - t) * t * (y1 + 20 * U) + t * t * y1;
          c.fillStyle = col; c.beginPath(); c.ellipse(x + 5 * U, y, 7 * U, 3.5 * U, .6 + k * 3, 0, TAU); c.fill();
        }
      };
      leafy(0, gy * .02, w * .16, gy * .1, th.near); leafy(w * .06, 0, w * .22, gy * .03, shade(th.near, .1));
      leafy(w, gy * .03, w * .82, gy * .12, th.near); leafy(w * .95, 0, w * .76, gy * .02, shade(th.near, .1));
      const big = (x, y, s, a, col) => {
        c.save(); c.translate(x, y); c.rotate(a); c.fillStyle = col;
        c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(s * .5, -s * .35, s, 0); c.quadraticCurveTo(s * .5, s * .35, 0, 0); c.fill();
        c.strokeStyle = shade(col, -.15); c.lineWidth = s * .03; c.beginPath(); c.moveTo(0, 0); c.lineTo(s * .95, 0); c.stroke();
        c.restore();
      };
      const y = gy + 4;
      for (const [x, s, a, k] of [[w * .02, 120, -1.1, 0], [w * .04, 100, -.6, 1], [w * .0, 90, -1.6, 2], [w * .98, 120, -2.1, 0], [w * .96, 100, -2.6, 1], [w * 1, 80, -1.5, 2], [w * .5, 50, -2.3, 1], [w * .5, 50, -.9, 0]])
        big(x, y, s * U, a, [th.near, shade(th.near, .12), shade(th.near, -.08)][k]);
      c.fillStyle = th.near; c.fillRect(0, gy - 2, w, B.h);
    }, 0);
  },

  city(B) {
    const { th, gy, w, U } = B;
    const night = th.dark;
    B.S(c => buildings(c, B, { seed: 3, base: gy, hmin: gy * .3, hmax: gy * .62, wmin: 40 * U, wmax: 90 * U, col: th.far, win: shade(th.far, .1), sparse: .5, tower: false }), gy * .25);
    haze(B, gy * .5, gy, .25);
    B.S(c => buildings(c, B, { seed: 9, tint: th.tint, base: gy, hmin: gy * .2, hmax: gy * .45, wmin: 34 * U, wmax: 80 * U, gap: 30 * U, col: th.mid, win: shade(th.mid, .14), lit: night ? .5 : 0, litCol: '#ffe28a', tower: true }), gy * .45);
    B.S(c => {
      buildings(c, B, { seed: 14, tint: th.tint, base: gy, hmin: gy * .08, hmax: gy * .22, wmin: 40 * U, wmax: 90 * U, gap: 60 * U, col: th.near, win: shade(th.near, .16), tower: true });
      const r = rng(5);
      for (let x = r() * 40; x < w; x += 60 * U + r() * 90 * U) { const tc = th.treeCol || shade(th.near, -.05); lolliTree(c, x, gy + 2, (26 + r() * 12) * U, tc, shade(tc, -.12), shade(th.near, -.25)); }
    }, gy * .65);
  },

  meadow(B) {
    const { th, gy, w, U } = B;
    B.S(c => { hills(c, B, th.far, gy * .64, gy * .14, 15, 2, 1); }, gy * .4);
    B.S(c => {
      const yf = hills(c, B, th.mid, gy * .8, gy * .1, 25, 2, 1);
      rim(c, B, yf, shade(th.mid, .15), 3 * U);
      const r = rng(3);
      for (let x = r() * 50; x < w; x += 45 * U + r() * 100 * U) lolliTree(c, x, yf(x) + 5 * U, (34 + r() * 26) * U, shade(th.mid, -.05), shade(th.mid, -.15), shade(th.mid, -.3));
    }, gy * .4);
    B.S(c => {
      const yf = hills(c, B, th.near, gy * .95, gy * .07, 35, 2, 2);
      rim(c, B, yf, shade(th.near, .15), 3 * U);
      const r = rng(4);
      for (let i = 0; i < w / 40; i++) { // pissenlits
        const x = r() * w, y = yf(x) + 6 * U, s = (16 + r() * 18) * U;
        c.strokeStyle = shade(th.near, -.15); c.lineWidth = 1.5 * U; c.beginPath(); c.moveTo(x, y); c.lineTo(x + 2, y - s); c.stroke();
        c.fillStyle = 'rgba(255,255,255,.9)'; c.beginPath(); c.arc(x + 2, y - s, 5 * U, 0, TAU); c.fill();
      }
      for (const x of [w * .04, w * .96]) bush(c, x, yf(x) + 4 * U, 22 * U, shade(th.near, .05), shade(th.near, -.1));
    }, gy * .6);
  },

  autumn(B) {
    const { th, gy, w, U } = B;
    B.S(c => { hills(c, B, th.far, gy * .64, gy * .14, 5, 2, 1); }, gy * .4);
    B.S(c => {
      const yf = hills(c, B, th.mid, gy * .8, gy * .1, 9, 2, 1);
      const r = rng(6), cols = ['#e8703a', '#f0a43a', '#d4503a', '#c9883a'];
      for (let x = -10; x < w + 10; x += 24 * U + r() * 40 * U) { const col = cols[(r() * 4) | 0]; roundTree(c, x, yf(x) + 6 * U, (40 + r() * 30) * U, col, shade(col, -.12), '#7a4a32'); }
    }, gy * .3);
    B.S(c => {
      const yf = hills(c, B, th.near, gy * .96, gy * .06, 21, 2, 2);
      for (const [x, s, col] of [[w * .05, 150, '#e0582e'], [w * .93, 130, '#f0a43a'], [w * .99, 90, '#d4503a']]) roundTree(c, x, yf(x) + 8 * U, s * U, col, shade(col, -.12), '#6a3a22', shade(col, .15));
      const r = rng(2);
      for (let i = 0; i < w / 6; i++) { const x = r() * w, y = yf(x) + (5 + r() * 30) * U; c.fillStyle = th.leaf[i % th.leaf.length]; c.beginPath(); c.ellipse(x, y, 4 * U, 2 * U, r() * 3, 0, TAU); c.fill(); }
    }, gy * .45);
  },

  cherry(B) {
    const { th, gy, w, U } = B;
    B.S(c => { // grand mont enneigé
      const x = w * .55, top = gy * .22, base = gy * .72;
      c.fillStyle = th.far; c.beginPath(); c.moveTo(x - w * .45, base); c.quadraticCurveTo(x - w * .12, base - gy * .12, x - 40 * U, top); c.lineTo(x + 40 * U, top); c.quadraticCurveTo(x + w * .12, base - gy * .12, x + w * .45, base); c.fill();
      c.fillStyle = '#ffffff'; c.beginPath(); c.moveTo(x - 40 * U, top); c.lineTo(x + 40 * U, top); c.lineTo(x + 78 * U, top + 50 * U);
      for (let k = 0; k <= 6; k++) c.lineTo(x + 78 * U - k * 26 * U, top + (k % 2 ? 40 : 56) * U);
      c.lineTo(x - 80 * U, top + 48 * U); c.fill();
    }, gy * .2);
    haze(B, gy * .45, gy * .72, .55);
    B.S(c => {
      const yf = hills(c, B, th.mid, gy * .82, gy * .08, 13, 2, 1);
      const r = rng(7);
      for (let x = r() * 30; x < w; x += 40 * U + r() * 70 * U) {
        const y = yf(x) + 5 * U, s = (26 + r() * 14) * U;
        c.fillStyle = '#8a5a6a'; c.fillRect(x - s * .05, y - s * .5, s * .1, s * .5);
        c.fillStyle = '#ffc2dc'; c.beginPath(); c.arc(x, y - s * .7, s * .36, 0, TAU); c.fill();
        c.fillStyle = '#ffd8e8'; c.beginPath(); c.arc(x - s * .08, y - s * .78, s * .24, 0, TAU); c.fill();
      }
    }, gy * .4);
    B.S(c => {
      const yf = hills(c, B, th.near, gy * .97, gy * .06, 27, 2, 2);
      const tree = (x, s, f) => {
        const y = yf(x) + 8 * U; c.strokeStyle = '#7a4a5a'; c.lineCap = 'round';
        const br = (x0, y0, a, len, lw, d) => {
          const x1 = x0 + Math.cos(a) * len, y1 = y0 + Math.sin(a) * len;
          c.lineWidth = lw; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
          if (d > 0) { br(x1, y1, a - .45, len * .72, lw * .65, d - 1); br(x1, y1, a + .4, len * .7, lw * .65, d - 1); }
          else blos.push([x1, y1]);
        };
        const blos = [];
        br(x, y, -Math.PI / 2 + f * .15, s * .38, s * .09, 3);
        const r = rng(x | 0);
        for (const [bx, by] of blos) for (let k = 0; k < 3; k++) {
          c.fillStyle = ['#ff9fc8', '#ffb8d6', '#ffd3e6'][k];
          c.beginPath(); c.arc(bx + (r() - .5) * s * .12, by + (r() - .5) * s * .1 - k * s * .02, s * (.12 - k * .025), 0, TAU); c.fill();
        }
      };
      tree(w * .07, 170 * U, 1); tree(w * .93, 150 * U, -1);
      // lanterne de pierre
      const x = w * .8, y = yf(w * .8) + 4 * U, s = 26 * U;
      c.fillStyle = '#b8b0b8'; c.fillRect(x - s * .1, y - s * .6, s * .2, s * .6); c.fillRect(x - s * .3, y - s * .1, s * .6, s * .1);
      c.fillRect(x - s * .22, y - s * .85, s * .44, s * .25); c.fillStyle = '#ffe39a'; c.fillRect(x - s * .1, y - s * .8, s * .2, s * .15);
      c.fillStyle = '#9a929a'; c.beginPath(); c.moveTo(x - s * .4, y - s * .82); c.lineTo(x, y - s * 1.1); c.lineTo(x + s * .4, y - s * .82); c.fill();
    }, gy * .3);
  },

  synth(B) {
    const { th, gy, w, U } = B;
    const hy = gy * .62;
    B.S(c => {
      // montagnes néon
      const pts = peaks(c, B, { seed: 7, n: 6, base: hy + 1, hmin: gy * .08, hmax: gy * .24, col: th.far, dark: shade(th.far, -.15) });
      c.strokeStyle = '#ff4fd8'; c.lineWidth = 2 * U; c.lineJoin = 'round'; c.globalAlpha = .9;
      c.beginPath(); pts.forEach((p, i) => { const q = pts[i + 1]; c.lineTo(p.x, p.y); if (q) c.lineTo((p.x + q.x) / 2, Math.max(p.vy, q.vy)); }); c.stroke();
      c.globalAlpha = 1;
      // sol en grille
      const g = c.createLinearGradient(0, hy, 0, gy); g.addColorStop(0, '#3a0f5e'); g.addColorStop(1, '#14062a');
      c.fillStyle = g; c.fillRect(0, hy, w, B.h - hy);
      c.strokeStyle = 'rgba(63,240,255,.28)'; c.lineWidth = 1.2 * U; c.beginPath();
      for (let i = -24; i <= 24; i++) { c.moveTo(w / 2 + i * w * .015, hy); c.lineTo(w / 2 + i * w * .2, gy + (gy - hy)); } c.stroke();
      c.fillStyle = '#ff4fd8'; c.fillRect(0, hy - 1, w, 2 * U);
    }, gy * .3);
    B.A((ctx, t) => {
      ctx.strokeStyle = '#3ff0ff'; ctx.lineWidth = 1.5 * U;
      ctx.beginPath(); ctx.rect(0, hy, w, gy - hy); ctx.clip(); ctx.beginPath();
      for (let i = 0; i < 9; i++) { const z = ((i + t * .6) % 9) / 9, y = hy + (gy - hy) * z * z; ctx.moveTo(0, y); ctx.lineTo(w, y); }
      ctx.globalAlpha = .4; ctx.stroke();
    });
    B.S(c => { // palmiers néon
      for (const [x, s, l] of [[w * .05, 140, .35], [w * .12, 100, .2], [w * .95, 130, -.35]]) {
        palm(c, x, gy + 2, s * U, l, '#1a0838', '#1a0838', '#22094a');
      }
    }, gy * .3);
  },

  farm(B) {
    const { th, gy, w, U } = B;
    B.S(c => {
      const yf = hills(c, B, th.far, gy * .64, gy * .12, 8, 2, 1);
      // champs en bandes
      c.save(); c.beginPath(); c.moveTo(0, B.h); for (let x = 0; x <= w; x += 4) c.lineTo(x, yf(x)); c.lineTo(w, B.h); c.clip();
      const cols = ['#e8d77a', '#b6dc8a', '#d6c46a', '#a8d47e'];
      for (let i = 0; i < 9; i++) { c.fillStyle = cols[i % 4]; c.beginPath(); c.moveTo(i * w / 8 - w * .1, B.h); c.lineTo(i * w / 8 + w * .08, gy * .3); c.lineTo(i * w / 8 + w * .14, gy * .3); c.lineTo(i * w / 8 + w * .03, B.h); c.fill(); }
      c.restore();
    }, gy * .4);
    haze(B, gy * .5, gy * .75, .3);
    const mill = { x: w * .72, y: 0, r: 34 * U };
    B.S(c => {
      const yf = hills(c, B, th.mid, gy * .8, gy * .07, 19, 2, 1);
      // grange
      const x = w * .3, y = yf(w * .3) + 6 * U, s = 64 * U;
      c.fillStyle = '#d8483a'; c.beginPath(); c.moveTo(x - s * .5, y); c.lineTo(x - s * .5, y - s * .5); c.lineTo(x - s * .3, y - s * .78); c.lineTo(x + s * .3, y - s * .78); c.lineTo(x + s * .5, y - s * .5); c.lineTo(x + s * .5, y); c.fill();
      c.fillStyle = '#8a3a32'; c.beginPath(); c.moveTo(x - s * .56, y - s * .48); c.lineTo(x - s * .34, y - s * .82); c.lineTo(x + s * .34, y - s * .82); c.lineTo(x + s * .56, y - s * .48); c.lineTo(x + s * .5, y - s * .5); c.lineTo(x + s * .3, y - s * .76); c.lineTo(x - s * .3, y - s * .76); c.lineTo(x - s * .5, y - s * .5); c.fill();
      c.fillStyle = '#ffffff'; c.fillRect(x - s * .18, y - s * .4, s * .36, s * .4); c.fillStyle = '#b8382e'; c.fillRect(x - s * .14, y - s * .36, s * .28, s * .36);
      c.strokeStyle = '#ffffff'; c.lineWidth = 2 * U; c.beginPath(); c.moveTo(x - s * .14, y - s * .36); c.lineTo(x + s * .14, y); c.moveTo(x + s * .14, y - s * .36); c.lineTo(x - s * .14, y); c.stroke();
      c.fillStyle = '#ffffff'; c.fillRect(x - s * .08, y - s * .64, s * .16, s * .12);
      // silo
      c.fillStyle = '#c8ccd8'; c.fillRect(x + s * .55, y - s * .95, s * .28, s * .95); c.beginPath(); c.arc(x + s * .69, y - s * .95, s * .14, Math.PI, 0); c.fill();
      c.fillStyle = '#aab0c0'; c.fillRect(x + s * .55, y - s * .7, s * .28, s * .04); c.fillRect(x + s * .55, y - s * .4, s * .28, s * .04);
      // moulin
      const mx = mill.x, my = yf(mill.x) + 6 * U; mill.y = my - 70 * U;
      c.fillStyle = '#eee6d8'; c.beginPath(); c.moveTo(mx - 14 * U, my); c.lineTo(mx - 7 * U, mill.y); c.lineTo(mx + 7 * U, mill.y); c.lineTo(mx + 14 * U, my); c.fill();
      c.fillStyle = '#8a5a3a'; c.beginPath(); c.moveTo(mx - 10 * U, mill.y + 2); c.lineTo(mx, mill.y - 12 * U); c.lineTo(mx + 10 * U, mill.y + 2); c.fill();
      const r = rng(3); for (let xx = r() * 60; xx < w; xx += 80 * U + r() * 120 * U) if (Math.abs(xx - x) > s && Math.abs(xx - mx) > 30 * U) roundTree(c, xx, yf(xx) + 5 * U, (30 + r() * 16) * U, shade(th.mid, -.05), shade(th.mid, -.18), '#7a5a3a');
    }, gy * .3);
    B.A((ctx, t) => {
      const a0 = t * .9; ctx.fillStyle = '#fff8ee'; ctx.strokeStyle = '#8a5a3a'; ctx.lineWidth = 2 * U;
      for (let i = 0; i < 4; i++) {
        const a = a0 + i * Math.PI / 2;
        ctx.save(); ctx.translate(mill.x, mill.y); ctx.rotate(a);
        ctx.fillRect(2 * U, -5 * U, mill.r, 10 * U); ctx.strokeRect(2 * U, -5 * U, mill.r, 10 * U);
        ctx.restore();
      }
      ctx.fillStyle = '#8a5a3a'; ctx.beginPath(); ctx.arc(mill.x, mill.y, 4 * U, 0, TAU); ctx.fill();
    });
    B.S(c => {
      const yf = hills(c, B, th.near, gy * .96, gy * .05, 23, 2, 2);
      // clôture
      c.fillStyle = '#c99a6a';
      for (let x = 4; x < w; x += 26 * U) { const y = yf(x) + 6 * U; c.fillRect(x - 2.5 * U, y - 26 * U, 5 * U, 26 * U); }
      c.strokeStyle = '#c99a6a'; c.lineWidth = 4 * U;
      for (const dy of [20, 10]) { c.beginPath(); for (let x = 0; x <= w; x += 8) c.lineTo(x, yf(x) + 6 * U - dy * U); c.stroke(); }
      // bottes de foin
      for (const x of [w * .1, w * .17, w * .88]) {
        const y = yf(x) + 6 * U, s = 18 * U;
        c.fillStyle = '#f2c84a'; c.beginPath(); c.arc(x, y - s, s, 0, TAU); c.fill();
        c.strokeStyle = '#d6a832'; c.lineWidth = 2 * U; c.beginPath(); c.arc(x, y - s, s * .6, 0, TAU); c.stroke(); c.beginPath(); c.arc(x, y - s, s * .25, 0, TAU); c.stroke();
      }
    }, gy * .6);
  },

  cloudsea(B) {
    const { th, gy, w, U } = B;
    const bank = (c, base, s, col, seed) => {
      c.fillStyle = col; const r = rng(seed);
      for (let x = -30; x < w + 40; x += s * (.8 + r() * .6)) { c.beginPath(); c.arc(x, base - r() * s * .5, s * (.6 + r() * .5), 0, TAU); c.fill(); }
      c.fillRect(0, base, w, B.h);
    };
    B.S(c => {
      bank(c, gy * .62, 46 * U, th.far, 1);
      // île flottante
      const x = w * .2, y = gy * .36, s = 60 * U;
      c.fillStyle = '#c9a0d8'; c.beginPath(); c.moveTo(x - s, y); c.lineTo(x + s, y); c.lineTo(x + s * .2, y + s * .8); c.lineTo(x - s * .3, y + s * .5); c.fill();
      c.fillStyle = '#a8e08a'; c.beginPath(); rrect(c, x - s * 1.05, y - s * .12, s * 2.1, s * .2, s * .1); c.fill();
      roundTree(c, x - s * .4, y - s * .05, 50 * U, '#8fd47a', '#6fbe62', '#9a6a5a');
      c.fillStyle = '#f4ecff'; c.fillRect(x + s * .2, y - s * .5, s * .35, s * .42); c.fillStyle = '#ff8fb0'; c.beginPath(); c.moveTo(x + s * .15, y - s * .48); c.lineTo(x + s * .375, y - s * .75); c.lineTo(x + s * .6, y - s * .48); c.fill();
    }, gy * .1);
    B.S(c => bank(c, gy * .78, 40 * U, th.mid, 2), gy * .4);
    B.S(c => { bank(c, gy * .93, 36 * U, th.near, 3); c.fillStyle = 'rgba(200,190,240,.35)'; c.fillRect(0, gy * .97, w, B.h); }, gy * .6);
  },

  spooky(B) {
    const { th, gy, w, U } = B;
    B.S(c => {
      const yf = hills(c, B, th.far, gy * .72, gy * .12, 3, 2, 1);
      // château mignon
      const x = w * .32, y = yf(w * .32) + 6 * U, s = 80 * U;
      c.fillStyle = th.far;
      c.fillRect(x - s * .4, y - s * .55, s * .8, s * .55);
      for (const [dx, hh, ww] of [[-.42, .95, .2], [.42, .8, .2], [0, 1.15, .24]]) {
        c.fillRect(x + dx * s - ww * s / 2, y - hh * s, ww * s, hh * s);
        c.beginPath(); c.moveTo(x + dx * s - ww * s * .65, y - hh * s); c.lineTo(x + dx * s, y - hh * s - s * .32); c.lineTo(x + dx * s + ww * s * .65, y - hh * s); c.fill();
      }
      c.fillStyle = '#ffd86a';
      for (const [dx, dy] of [[-.42, -.7], [.42, -.6], [0, -.9], [-.15, -.35], [.15, -.35]]) { c.beginPath(); c.arc(x + dx * s, y + dy * s, s * .035, Math.PI, 0); c.fill(); c.fillRect(x + dx * s - s * .035, y + dy * s, s * .07, s * .06); }
    }, gy * .1);
    B.S(c => {
      const yf = hills(c, B, th.mid, gy * .84, gy * .08, 11, 2, 1);
      const tree = (x, s, f) => {
        const y = yf(x) + 6 * U; c.strokeStyle = th.near; c.lineCap = 'round';
        const br = (x0, y0, a, len, lw, d) => {
          const x1 = x0 + Math.cos(a) * len, y1 = y0 + Math.sin(a) * len;
          c.lineWidth = lw; c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo(x0 + Math.cos(a + .4) * len * .6, y0 + Math.sin(a + .4) * len * .6, x1, y1); c.stroke();
          if (d > 0) { br(x1, y1, a - .55 * f, len * .7, lw * .6, d - 1); br(x1, y1, a + .5 * f, len * .62, lw * .6, d - 1); }
        };
        br(x, y, -Math.PI / 2 - .1 * f, s * .4, s * .08, 3);
      };
      tree(w * .1, 120 * U, 1); tree(w * .6, 80 * U, -1); tree(w * .85, 110 * U, -1);
    }, gy * .3);
    B.S(c => {
      const yf = hills(c, B, th.near, gy * .96, gy * .05, 29, 2, 2);
      const pump = (x, s) => {
        const y = yf(x) + 6 * U;
        c.fillStyle = '#ff8a1f';
        for (const [dx, k] of [[-.32, .62], [.32, .62], [0, .75]]) { c.beginPath(); c.ellipse(x + dx * s, y - s * .5, s * .38 * (k + .3), s * .5, 0, 0, TAU); c.fill(); }
        c.fillStyle = '#e0701a'; c.beginPath(); c.ellipse(x + s * .32, y - s * .5, s * .2, s * .46, 0, 0, TAU); c.fill();
        c.fillStyle = '#4a8a3a'; c.fillRect(x - s * .05, y - s * 1.08, s * .1, s * .14);
        c.fillStyle = '#ffe36a';
        for (const d of [-1, 1]) { c.beginPath(); c.moveTo(x + d * s * .3, y - s * .66); c.lineTo(x + d * s * .14, y - s * .66); c.lineTo(x + d * s * .22, y - s * .8); c.fill(); }
        c.beginPath(); c.moveTo(x - s * .36, y - s * .42); c.quadraticCurveTo(x, y - s * .1, x + s * .36, y - s * .42); c.quadraticCurveTo(x, y - s * .26, x - s * .36, y - s * .42); c.fill();
      };
      pump(w * .06, 40 * U); pump(w * .13, 26 * U); pump(w * .9, 34 * U); pump(w * .55, 18 * U);
    }, gy * .6);
  },

  rainbow(B) {
    const { th, gy, w, U } = B;
    B.S(c => {
      const cx = w * .5, cy = gy * .95, R = Math.min(w * .42, gy * .82);
      const cols = ['#ff7b7b', '#ffb36b', '#ffe36b', '#8fe08a', '#6fc8ff', '#a98bff'];
      const bw = R * .07;
      c.globalAlpha = .75;
      cols.forEach((col, i) => { c.strokeStyle = col; c.lineWidth = bw + 1; c.beginPath(); c.arc(cx, cy, R - i * bw, Math.PI, 0); c.stroke(); });
      c.globalAlpha = 1;
      c.fillStyle = '#ffffff';
      cloudShape(c, cx - R + bw * 2.5, cy - R * .2, 34 * U, 3); cloudShape(c, cx + R - bw * 2.5, cy - R * .24, 30 * U, 5);
    }, gy * .1);
    B.S(c => { hills(c, B, th.far, gy * .72, gy * .1, 4, 2, 1); }, gy * .5);
    B.S(c => {
      const yf = hills(c, B, th.mid, gy * .84, gy * .08, 14, 2, 1);
      rim(c, B, yf, shade(th.mid, .2), 3 * U);
      const r = rng(5);
      for (let x = r() * 50; x < w; x += 70 * U + r() * 100 * U) lolliTree(c, x, yf(x) + 5 * U, (30 + r() * 16) * U, ['#ff9fc8', '#ffd36b', '#9fd8ff'][(r() * 3) | 0], shade(th.mid, -.1), '#a07a6a');
    }, gy * .5);
    B.S(c => {
      const yf = hills(c, B, th.near, gy * .96, gy * .06, 26, 2, 2);
      rim(c, B, yf, shade(th.near, .2), 3 * U);
      const r = rng(8), cols = ['#ff6fb5', '#ffd23f', '#6fc8ff', '#ffffff', '#a98bff'];
      for (let i = 0; i < w / 16; i++) {
        const x = r() * w, y = yf(x) + (8 + r() * 30) * U, col = cols[i % 5];
        c.fillStyle = col; for (let k = 0; k < 5; k++) { c.beginPath(); c.arc(x + Math.cos(k * 1.256) * 3 * U, y + Math.sin(k * 1.256) * 3 * U, 2.2 * U, 0, TAU); c.fill(); }
        c.fillStyle = '#ffe36b'; c.beginPath(); c.arc(x, y, 1.8 * U, 0, TAU); c.fill();
      }
    }, gy * .6);
  },

  stadium(B) {
    const { th, gy, w, U } = B;
    const pts = [];
    const stand = (c, top, bot, col, seed, rows) => {
      c.fillStyle = col; c.fillRect(0, top, w, bot - top);
      const r = rng(seed), cols = ['#ff6a5f', '#3fb8f5', '#ffffff', '#ffd23f', '#ff6a5f', '#3fb8f5'];
      const rh = (bot - top) / rows, s = rh * .32;
      for (let j = 0; j < rows; j++) {
        const y = top + rh * (j + .55);
        c.fillStyle = shade(col, -.12); c.fillRect(0, top + rh * (j + 1) - 2 * U, w, 2 * U);
        for (let x = s + r() * s; x < w; x += s * (2.4 + r() * 1.2)) {
          const left = x < w / 2, cc = r() < .7 ? (left ? cols[0] : cols[1]) : cols[2 + (r() * 2 | 0)];
          c.fillStyle = mix(cc, col, .58); c.beginPath(); c.arc(x, y, s * .9, 0, TAU); c.fill();
          c.fillRect(x - s, y, s * 2, s * 1.1);
          if (r() < .25) pts.push([x, y]);
        }
      }
    };
    B.S(c => {
      // toit + tribunes hautes
      c.fillStyle = shade(th.far, -.2); c.fillRect(0, gy * .2, w, gy * .05);
      for (let x = 0; x < w; x += 40 * U) c.fillRect(x, gy * .25, 3 * U, gy * .1);
      stand(c, gy * .33, gy * .62, th.far, 3, 5);
      // projecteurs
      for (const x of [w * .1, w * .9]) {
        c.fillStyle = '#2a3660'; c.fillRect(x - 3 * U, gy * .05, 6 * U, gy * .3);
        c.fillStyle = '#e8f0ff'; c.beginPath(); rrect(c, x - 26 * U, gy * .02, 52 * U, 22 * U, 4 * U); c.fill();
        c.fillStyle = '#ffffff'; for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) { c.beginPath(); c.arc(x - 18 * U + i * 12 * U, gy * .02 + 6 * U + j * 10 * U, 4 * U, 0, TAU); c.fill(); }
      }
    }, 0);
    B.S(c => {
      stand(c, gy * .64, gy * .86, th.mid, 7, 4);
      // panneaux pub
      const cols = ['#ff5a4f', '#ffd23f', '#22b3f5', '#ffffff', '#6fe0a8'];
      const pw = 110 * U; for (let i = 0, x = 0; x < w; i++, x += pw) {
        c.fillStyle = mix(cols[i % 5], th.near, .35); c.fillRect(x, gy * .88, pw, gy * .12 + 2);
        c.fillStyle = 'rgba(27,27,47,.25)'; for (let k = 0; k < 3; k++) c.fillRect(x + 14 * U + k * 30 * U, gy * .92, 20 * U, gy * .04);
      }
      c.fillStyle = shade(th.near, -.2); c.fillRect(0, gy * .86, w, gy * .02);
    }, gy * .6);
    // faisceaux
    B.S(c => {
      for (const [x, d] of [[w * .1, 1], [w * .9, -1]]) {
        const g = c.createLinearGradient(x, gy * .05, x + d * w * .3, gy); g.addColorStop(0, 'rgba(255,255,230,.28)'); g.addColorStop(1, 'rgba(255,255,230,0)');
        c.fillStyle = g; c.beginPath(); c.moveTo(x - 20 * U, gy * .04); c.lineTo(x + 20 * U, gy * .04); c.lineTo(x + d * w * .45, gy); c.lineTo(x + d * w * .15, gy); c.fill();
      }
    }, 0);
    B.A((ctx, t) => { // flashs d'appareils photo
      const f = Math.floor(t * 7);
      for (let i = 0; i < pts.length; i++) {
        const k = hash(i, f); if (k > .035) continue;
        const [x, y] = pts[i]; ctx.globalAlpha = 1 - (t * 7 - f); blit(ctx, B.spr.spark, x, y - 2 * U, .9);
      }
    });
  },

  reef(B) {
    const { th, gy, w, U } = B;
    B.S(c => {
      const yf = hills(c, B, th.far, gy * .72, gy * .14, 4, 3, 1);
      // arche rocheuse
      c.fillStyle = th.far; const x = w * .7, s = 80 * U;
      c.beginPath(); c.moveTo(x - s, yf(x) + 10); c.quadraticCurveTo(x - s * .9, yf(x) - s * 1.2, x, yf(x) - s * 1.1); c.quadraticCurveTo(x + s * .9, yf(x) - s * 1.2, x + s, yf(x) + 10);
      c.lineTo(x + s * .55, yf(x) + 10); c.quadraticCurveTo(x, yf(x) - s * .7, x - s * .5, yf(x) + 10); c.fill();
    }, gy * .25);
    FX.fish(B);
    // algues ondulantes
    const kelp = []; { const r = rng(4); for (let i = 0; i < 9; i++) kelp.push([r() * w, (60 + r() * 90) * U, r() * 6]); }
    B.A((ctx, t) => {
      ctx.strokeStyle = shade(th.mid, -.05); ctx.lineCap = 'round'; ctx.lineWidth = 7 * U; ctx.beginPath();
      for (const [x, hh, p] of kelp) {
        const y = gy * .92; ctx.moveTo(x, y);
        for (let k = 1; k <= 6; k++) ctx.lineTo(x + Math.sin(t * 1.3 + p + k * .7) * k * 2.4 * U, y - hh * k / 6);
      }
      ctx.stroke();
    });
    B.S(c => {
      const yf = hills(c, B, th.mid, gy * .86, gy * .06, 9, 2, 1);
      void yf;
    }, gy * .7);
    B.S(c => {
      const yf = hills(c, B, th.ground, gy * .97, gy * .04, 18, 2, 2);
      // coraux
      const branch = (x, s, col) => {
        const y = yf(x) + 6 * U; c.strokeStyle = col; c.lineCap = 'round';
        const br = (x0, y0, a, len, lw, d) => {
          const x1 = x0 + Math.cos(a) * len, y1 = y0 + Math.sin(a) * len;
          c.lineWidth = lw; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
          if (d) { br(x1, y1, a - .5, len * .75, lw * .8, d - 1); br(x1, y1, a + .45, len * .7, lw * .8, d - 1); }
        };
        br(x, y, -Math.PI / 2, s * .35, s * .12, 3);
      };
      const brain = (x, s, col) => {
        const y = yf(x) + 6 * U; c.fillStyle = col; c.beginPath(); c.ellipse(x, y, s, s * .7, 0, Math.PI, 0); c.fill();
        c.strokeStyle = shade(col, -.15); c.lineWidth = 2 * U; for (let k = 1; k < 4; k++) { c.beginPath(); c.ellipse(x, y, s * k / 4, s * .7 * k / 4, 0, Math.PI + .3, -.3); c.stroke(); }
      };
      const fan = (x, s, col) => {
        const y = yf(x) + 6 * U; c.fillStyle = col; c.beginPath(); c.moveTo(x, y);
        c.arc(x, y - s * .2, s * .8, Math.PI * 1.15, Math.PI * 1.85); c.fill();
        c.strokeStyle = shade(col, .25); c.lineWidth = 1.5 * U; for (let a = 1.2; a < 1.85; a += .12) { c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a * Math.PI) * s * .9, y - s * .2 + Math.sin(a * Math.PI) * s * .9); c.stroke(); }
      };
      branch(w * .05, 110 * U, '#ff7a8a'); fan(w * .14, 60 * U, '#b58cff'); brain(w * .22, 24 * U, '#ffb05a');
      branch(w * .93, 90 * U, '#ffb05a'); fan(w * .84, 70 * U, '#ff7a8a'); brain(w * .76, 20 * U, '#b58cff'); branch(w * .6, 46 * U, '#6fe0c0');
      // étoile de mer
      const sx = w * .4, sy = yf(w * .4) + 12 * U; c.fillStyle = '#ff8a5a'; c.beginPath();
      for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = (i % 2 ? 4 : 10) * U; c.lineTo(sx + Math.cos(a) * rr, sy + Math.sin(a) * rr); } c.fill();
    }, gy * .5);
  },

  aurora(B) {
    const { th, gy, w, U } = B;
    B.S(c => peaks(c, B, { seed: 13, n: 4, base: gy * .76, hmin: gy * .18, hmax: gy * .34, col: th.far, dark: shade(th.far, -.12), cap: '#9fc0e0', capDark: '#7fa2c8', capF: .32 }), gy * .3);
    B.S(c => {
      const yf = hills(c, B, '#3a5f8a', gy * .88, gy * .07, 15, 2, 1);
      rim(c, B, yf, '#5a82ad', 3 * U);
      // cabane
      const x = w * .7, y = yf(w * .7) + 4 * U, s = 30 * U;
      c.fillStyle = th.mid; c.fillRect(x - s * .5, y - s * .55, s, s * .55);
      c.fillStyle = '#dbe9f8'; c.beginPath(); c.moveTo(x - s * .72, y - s * .5); c.lineTo(x, y - s * 1.05); c.lineTo(x + s * .72, y - s * .5); c.fill();
      c.fillStyle = '#ffd86a'; c.fillRect(x - s * .25, y - s * .4, s * .2, s * .2); c.fillRect(x + s * .1, y - s * .4, s * .2, s * .2);
      const r = rng(3);
      for (let x2 = r() * 40; x2 < w; x2 += 24 * U + r() * 60 * U) if (Math.abs(x2 - x) > 40 * U) pine(c, x2, yf(x2) + 5 * U, (28 + r() * 20) * U, th.mid, null, '#9fc0e0');
    }, gy * .45);
    B.S(c => {
      const yf = hills(c, B, '#5a82ad', gy * .97, gy * .05, 25, 2, 2);
      for (const [x, s] of [[w * .04, 130], [w * .11, 90], [w * .93, 120], [w * .985, 80]]) pine(c, x, yf(x) + 8 * U, s * U, th.near, null, '#cfe0f2');
    }, gy * .5);
  },
};

// ======================================================================
// Effets animés
// ======================================================================
const FX = {
  orb(B) {
    const o = B.th.orb; if (!o) return;
    const { U, w, gy } = B, r = o.r * U, x = o.x * w, y = o.y * gy;
    const halo = sprite(r * 4.4, r * 4.4, (c, s) => {
      const k = s / 2;
      if (o.kind === 'synth') {
        const g = c.createRadialGradient(k, k, r * .8, k, k, k); g.addColorStop(0, alpha(o.glow, .55)); g.addColorStop(1, alpha(o.glow, 0));
        c.fillStyle = g; c.fillRect(0, 0, s, s); return;
      }
      for (const [f, a] of [[2.15, .12], [1.7, .2], [1.32, .32]]) { c.fillStyle = alpha(o.glow, a); c.beginPath(); c.arc(k, k, r * f, 0, TAU); c.fill(); }
    });
    const body = sprite(r * 3.2, r * 2.4, (c, sw, sh) => {
      const cx = sw / 2, cy = sh / 2;
      if (o.kind === 'synth') {
        const g = c.createLinearGradient(0, cy - r, 0, cy + r); g.addColorStop(0, o.c); g.addColorStop(1, '#ff4fa3');
        c.fillStyle = g; c.beginPath(); c.arc(cx, cy, r, 0, TAU); c.fill();
        c.globalCompositeOperation = 'destination-out';
        for (let i = 0; i < 6; i++) { const yy = cy + r * (.1 + i * .16), hh = r * (.03 + i * .022); c.fillRect(0, yy, sw, hh); }
        return;
      }
      if (o.kind === 'planet') {
        c.save(); c.translate(cx, cy); c.rotate(-.35);
        c.strokeStyle = alpha('#ffe9c8', .9); c.lineWidth = r * .16; c.beginPath(); c.ellipse(0, 0, r * 1.5, r * .38, 0, Math.PI, TAU); c.stroke();
        c.fillStyle = o.c; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill();
        c.save(); c.beginPath(); c.arc(0, 0, r, 0, TAU); c.clip();
        c.fillStyle = shade(o.c, .2); c.fillRect(-r, -r * .45, r * 2, r * .22); c.fillRect(-r, r * .1, r * 2, r * .16);
        c.fillStyle = 'rgba(40,20,80,.25)'; c.beginPath(); c.arc(r * .45, r * .35, r * 1.05, 0, TAU); c.fill(); c.restore();
        c.beginPath(); c.ellipse(0, 0, r * 1.5, r * .38, 0, 0, Math.PI); c.stroke();
        c.restore(); return;
      }
      c.fillStyle = o.c; c.beginPath(); c.arc(cx, cy, r, 0, TAU); c.fill();
      if (o.kind === 'moon') {
        c.fillStyle = shade(o.c, -.08);
        for (const [dx, dy, s] of [[-.3, -.2, .22], [.3, .25, .16], [.1, -.45, .1], [-.2, .4, .12]]) { c.beginPath(); c.arc(cx + dx * r, cy + dy * r, s * r, 0, TAU); c.fill(); }
      } else { c.fillStyle = 'rgba(255,255,255,.55)'; c.beginPath(); c.arc(cx - r * .3, cy - r * .3, r * .3, 0, TAU); c.fill(); }
    });
    let rays = null;
    if (o.rays) rays = (ctx, t) => {
      ctx.fillStyle = alpha('#ffffff', .16); ctx.beginPath();
      const R = Math.max(w, gy) * 1.2, n = 14;
      for (let i = 0; i < n; i++) { const a = t * .04 + i * TAU / n; ctx.moveTo(x, y); ctx.arc(x, y, R, a, a + TAU / n / 2); ctx.closePath(); }
      ctx.fill();
    };
    B.A((ctx, t) => {
      if (rays) rays(ctx, t);
      const p = 1 + .05 * Math.sin(t * 1.6);
      blit(ctx, halo, x, y, p); blit(ctx, body, x, y);
    });
  },

  stars(B) {
    const { w, gy, U } = B, r = rng(77), tw = [];
    B.S(c => {
      for (let i = 0; i < w * gy / 1400; i++) { const x = r() * w, y = r() * gy * .85, s = (.6 + r() * 1.4) * U; c.fillStyle = `rgba(255,255,255,${.3 + r() * .6})`; c.fillRect(x, y, s, s); }
    });
    for (let i = 0; i < 16; i++) tw.push([r() * w, r() * gy * .6, .5 + r() * .7, r() * 6, 1 + r() * 2]);
    B.A((ctx, t) => {
      for (const [x, y, s, p, f] of tw) { const k = .5 + .5 * Math.sin(t * f + p); ctx.globalAlpha = .3 + .7 * k; blit(ctx, B.spr.spark, x, y, s * (.6 + .4 * k)); }
    });
  },

  shooting(B) {
    const { w, gy, U } = B;
    B.A((ctx, t) => {
      const P = 6.5, i = Math.floor(t / P), ph = (t - i * P) / 1.1;
      if (ph > 1) return;
      const x0 = w * (.2 + hash(i, 1) * .6), y0 = gy * (.05 + hash(i, 2) * .2), L = 160 * U, d = hash(i, 3) < .5 ? 1 : -1;
      const hx = x0 + d * ph * L * 2, hy = y0 + ph * L * .8;
      const g = ctx.createLinearGradient(hx, hy, hx - d * L * .6, hy - L * .25);
      g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.globalAlpha = Math.sin(ph * Math.PI); ctx.strokeStyle = g; ctx.lineWidth = 2.4 * U; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx - d * L * .6, hy - L * .25); ctx.stroke();
    });
  },

  aurora(B) {
    const { w, gy, U } = B, bands = [];
    for (const [y, hh, c1, c2, sp, ph] of [[.12, .3, '#6dffb3', '#3fd0ff', .25, 0], [.2, .22, '#8affc8', '#b58cff', .18, 2], [.06, .18, '#5fffd8', '#ff8fd8', .3, 4]]) {
      const ctxG = document.createElement('canvas').getContext('2d');
      const g = ctxG.createLinearGradient(0, gy * y, 0, gy * (y + hh));
      g.addColorStop(0, alpha(c2, 0)); g.addColorStop(.35, alpha(c2, .35)); g.addColorStop(.75, alpha(c1, .55)); g.addColorStop(1, alpha(c1, 0));
      bands.push({ y: gy * y, hh: gy * hh, g, sp, ph });
    }
    B.A((ctx, t) => {
      for (const b of bands) {
        ctx.fillStyle = b.g; ctx.beginPath();
        const N = 28, f = x => Math.sin(x * .006 + t * b.sp + b.ph) * 26 * U + Math.sin(x * .017 - t * b.sp * 1.7) * 10 * U;
        for (let i = 0; i <= N; i++) { const x = i / N * w; ctx.lineTo(x, b.y + f(x)); }
        for (let i = N; i >= 0; i--) { const x = i / N * w; ctx.lineTo(x, b.y + b.hh + f(x) * .6); }
        ctx.fill();
      }
    });
  },

  clouds(B, streak = false) {
    const { w, gy, U, th } = B, r = rng(31), list = [];
    const col = th.cloud, dk = shade(col, -.07);
    const shapes = [0, 1, 2].map(k => sprite(170 * U, 80 * U, (c, sw, sh) => {
      if (streak) { c.fillStyle = col; c.beginPath(); rrect(c, 4, sh * .4, sw - 8, sh * .22, sh * .11); c.fill(); c.beginPath(); rrect(c, sw * .25, sh * .25, sw * .5, sh * .2, sh * .1); c.fill(); return; }
      c.fillStyle = dk; cloudShape(c, sw / 2, sh * .9, 44 * U, k * 7 + 3);
      c.fillStyle = col; c.save(); c.translate(0, -3 * U); cloudShape(c, sw / 2, sh * .9, 44 * U, k * 7 + 3); c.restore();
    }));
    const n = Math.max(4, Math.round(w / 170));
    for (let i = 0; i < n; i++) list.push({ x: r() * (w + 200), y: gy * (.06 + r() * .36), s: .55 + r() * .6, v: (5 + r() * 9) * U, k: i % 3 });
    list.sort((a, b) => a.s - b.s);
    B.A((ctx, t) => {
      const span = w + 200 * U;
      for (const c of list) { ctx.globalAlpha = .75 + c.s * .25; blit(ctx, shapes[c.k], ((c.x + t * c.v * c.s) % span) - 90 * U, c.y, c.s); }
    });
  },

  birds(B, color) {
    const { w, gy, U, th } = B, r = rng(5), fl = [];
    const col = color || (th.dark ? 'rgba(255,255,255,.6)' : alpha(shade(th.sky[0], -.55), .7));
    for (let g = 0; g < 2; g++) { const n = 2 + (r() * 3 | 0), x0 = r() * w, y0 = gy * (.1 + r() * .3), v = (18 + r() * 14) * U; for (let i = 0; i < n; i++) fl.push([x0 - i * 18 * U, y0 + (i % 2) * 10 * U + i * 4 * U, v, r() * 6, .8 + r() * .4]); }
    B.A((ctx, t) => {
      ctx.strokeStyle = col; ctx.lineWidth = 2 * U; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath();
      const span = w + 300 * U;
      for (const [x0, y0, v, p, s] of fl) {
        const x = ((x0 + t * v) % span + span) % span - 150 * U, y = y0 + Math.sin(t * .8 + p) * 6 * U, f = Math.sin(t * 9 + p) * 4 * U * s, k = 7 * U * s;
        ctx.moveTo(x - k, y - f); ctx.quadraticCurveTo(x - k * .4, y - f * .3 - 2 * U, x, y); ctx.quadraticCurveTo(x + k * .4, y - f * .3 - 2 * U, x + k, y - f);
      }
      ctx.stroke();
    });
  },
  gulls(B) { FX.birds(B, 'rgba(60,70,90,.65)'); },
  eagle(B) {
    const { w, gy, U } = B;
    B.A((ctx, t) => {
      const a = t * .12, x = w * .5 + Math.cos(a) * w * .35, y = gy * .22 + Math.sin(a * 2) * gy * .06, d = -Math.sin(a) >= 0 ? 1 : -1, k = 16 * U, f = Math.sin(t * 2) * 2 * U;
      ctx.fillStyle = 'rgba(50,40,60,.65)'; ctx.beginPath();
      ctx.moveTo(x - k, y - f); ctx.quadraticCurveTo(x - k * .4, y - 4 * U, x, y); ctx.quadraticCurveTo(x + k * .4, y - 4 * U, x + k, y - f); ctx.quadraticCurveTo(x, y + 3 * U, x - k, y - f);
      ctx.moveTo(x + d * 2 * U, y); ctx.lineTo(x + d * 6 * U, y + 1 * U); ctx.lineTo(x + d * 2 * U, y + 3 * U); ctx.fill();
    });
  },

  balloons(B) {
    const { w, gy, U } = B, r = rng(9), list = [];
    const cols = [['#ff6a5f', '#ffd23f'], ['#22b3f5', '#ffffff'], ['#b58cff', '#ffb3de']];
    const spr = cols.map(([a, b]) => sprite(60 * U, 84 * U, (c, sw) => {
      const cx = sw / 2, R = 24 * U;
      c.fillStyle = a; c.beginPath(); c.arc(cx, R + 2, R, Math.PI * .85, Math.PI * .15); c.lineTo(cx + R * .35, R * 2.15); c.lineTo(cx - R * .35, R * 2.15); c.closePath(); c.fill();
      c.save(); c.clip(); c.fillStyle = b; for (const dx of [-.55, .25]) c.fillRect(cx + dx * R, 0, R * .3, R * 3); c.restore();
      c.fillStyle = 'rgba(255,255,255,.35)'; c.beginPath(); c.ellipse(cx - R * .45, R * .7, R * .14, R * .3, .3, 0, TAU); c.fill();
      c.strokeStyle = '#7a5a4a'; c.lineWidth = 1.2 * U; c.beginPath(); c.moveTo(cx - R * .35, R * 2.15); c.lineTo(cx - R * .25, R * 2.6); c.moveTo(cx + R * .35, R * 2.15); c.lineTo(cx + R * .25, R * 2.6); c.stroke();
      c.fillStyle = '#a8724a'; c.beginPath(); rrect(c, cx - R * .3, R * 2.6, R * .6, R * .4, 2 * U); c.fill();
    }));
    for (let i = 0; i < 3; i++) list.push([r() * w, gy * (.15 + r() * .35), .6 + i * .25, r() * 6, (3 + r() * 4) * U]);
    B.A((ctx, t) => {
      const span = w + 120 * U;
      list.forEach(([x0, y0, s, p, v], i) => blit(ctx, spr[i], ((x0 + t * v) % span) - 60 * U, y0 + Math.sin(t * .5 + p) * 8 * U, s));
    });
  },

  waves(B, hy, gy) {
    const { w, U, th } = B;
    B.A((ctx, t) => {
      ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineCap = 'round'; ctx.beginPath();
      for (let j = 0; j < 6; j++) {
        const k = (j + .5) / 6, y = hy + (gy - hy) * k * k + 4 * U, len = (6 + k * 26) * U, sp = (30 + k * 80) * U, n = Math.ceil(w / sp) + 1;
        ctx.lineWidth = (1 + k * 2) * U;
        for (let i = 0; i < n; i++) {
          const x = ((i * sp + j * 37 * U + Math.sin(t * .8 + i + j) * 8 * U) % (w + sp)) - sp / 2, a = Math.sin(t * 1.5 + i * 1.7 + j);
          if (a < 0) continue;
          ctx.moveTo(x, y); ctx.lineTo(x + len * a, y);
        }
      }
      ctx.stroke(); void th;
    });
  },
  boat(B, hy) {
    const { w, U } = B;
    const spr = sprite(50 * U, 50 * U, (c, sw, sh) => {
      const cx = sw / 2, b = sh * .8;
      c.fillStyle = '#ffffff'; c.beginPath(); c.moveTo(cx, b - 34 * U); c.lineTo(cx + 16 * U, b - 6 * U); c.lineTo(cx, b - 6 * U); c.fill();
      c.fillStyle = '#ff5d8f'; c.beginPath(); c.moveTo(cx - 2 * U, b - 28 * U); c.lineTo(cx - 2 * U, b - 6 * U); c.lineTo(cx - 13 * U, b - 6 * U); c.fill();
      c.fillStyle = '#5a6a8a'; c.beginPath(); c.moveTo(cx - 18 * U, b - 4 * U); c.lineTo(cx + 20 * U, b - 4 * U); c.lineTo(cx + 13 * U, b + 3 * U); c.lineTo(cx - 13 * U, b + 3 * U); c.fill();
    });
    B.A((ctx, t) => { const span = w + 100 * U; blit(ctx, spr, ((w * .3 + t * 6 * U) % span) - 50 * U, hy + 6 * U + Math.sin(t * 1.4) * 1.5 * U, .8); });
  },

  fish(B) {
    const { w, gy, U, th } = B, r = rng(12), list = [];
    const spr = sprite(30 * U, 16 * U, (c, sw, sh) => {
      c.fillStyle = shade(th.far, -.18); c.beginPath(); c.ellipse(sw * .42, sh / 2, sw * .32, sh * .32, 0, 0, TAU); c.fill();
      c.beginPath(); c.moveTo(sw * .7, sh / 2); c.lineTo(sw * .95, sh * .15); c.lineTo(sw * .95, sh * .85); c.fill();
    });
    for (let s = 0; s < 2; s++) { const y0 = gy * (.3 + s * .22), x0 = r() * w, d = s ? 1 : -1; for (let i = 0; i < 6; i++) list.push([x0 + (r() - .5) * 90 * U, y0 + (r() - .5) * 40 * U, d, r() * 6, (16 + s * 6) * U]); }
    B.A((ctx, t) => {
      const span = w + 200 * U;
      for (const [x0, y0, d, p, v] of list) {
        const x = (((x0 + d * t * v) % span) + span) % span - 100 * U, y = y0 + Math.sin(t * 1.2 + p) * 6 * U;
        ctx.save(); ctx.translate(x, y); ctx.scale(-d, 1); blit(ctx, spr, 0, 0); ctx.restore();
      }
    });
  },

  smoke(B) {
    const { U } = B, [cx, cy] = B.crater;
    const puff = sprite(80 * U, 80 * U, (c, s) => { c.fillStyle = 'rgba(70,40,40,.9)'; for (const [dx, dy, k] of [[0, 0, .3], [-.14, .08, .22], [.15, .06, .24], [0, -.12, .22]]) { c.beginPath(); c.arc(s / 2 + dx * s, s / 2 + dy * s, k * s, 0, TAU); c.fill(); } });
    B.A((ctx, t) => {
      for (let i = 0; i < 7; i++) {
        const p = (t * .1 + i / 7) % 1;
        ctx.globalAlpha = .45 * Math.sin(p * Math.PI) * (1 - p * .5);
        blit(ctx, puff, cx + p * 70 * U + Math.sin(p * 6 + i) * 10 * U, cy - 8 * U - p * B.gy * .3, .25 + p * 1.1);
      }
    });
  },

  // ---- particules d'avant-plan ----
  snow(B, n = 70, a = .95) {
    const { w, h, U } = B, r = rng(3), P = [];
    for (let i = 0; i < n; i++) P.push([r() * w, r() * h, (14 + r() * 34) * U, r() * 6, (1.2 + r() * 2.4) * U]);
    B.A((ctx, t) => {
      ctx.fillStyle = `rgba(255,255,255,${a})`; ctx.beginPath();
      for (const [x0, y0, v, p, s] of P) {
        const y = (y0 + t * v) % (h + 10) - 5, x = ((x0 + Math.sin(t * .9 + p) * 14 * U + t * 6 * U) % (w + 10) + w + 10) % (w + 10) - 5;
        ctx.moveTo(x + s, y); ctx.arc(x, y, s, 0, TAU);
      }
      ctx.fill();
    });
  },
  snowlight(B) { FX.snow(B, 30, .8); },

  embers(B) {
    const { w, h, U } = B, r = rng(4), P = [];
    for (let i = 0; i < 44; i++) P.push([r() * w, r() * h, (16 + r() * 40) * U, r() * 6, (1.5 + r() * 2.5) * U, i % 3]);
    const cols = ['#ffb02e', '#ff6b3d', '#ffe07a'];
    B.A((ctx, t) => {
      for (let c = 0; c < 3; c++) {
        ctx.fillStyle = cols[c]; ctx.beginPath();
        for (const [x0, y0, v, p, s, k] of P) {
          if (k !== c) continue;
          const y = h - ((y0 + t * v) % (h + 10)), x = x0 + Math.sin(t * 1.6 + p) * 12 * U, f = .5 + .5 * Math.sin(t * 7 + p * 3);
          ctx.rect(x, y, s * (.6 + f * .6), s * (.6 + f * .6));
        }
        ctx.fill();
      }
    });
  },

  dust(B) {
    const { w, gy, U } = B, r = rng(8), P = [];
    for (let i = 0; i < 26; i++) P.push([r() * w, gy * (.45 + r() * .55), (10 + r() * 22) * U, r() * 6, (1 + r() * 1.6) * U]);
    B.A((ctx, t) => {
      ctx.fillStyle = 'rgba(255,245,215,.55)'; ctx.beginPath();
      for (const [x0, y0, v, p, s] of P) { const x = (x0 + t * v) % (w + 10) - 5, y = y0 + Math.sin(t * .7 + p) * 10 * U; ctx.moveTo(x + s, y); ctx.arc(x, y, s, 0, TAU); }
      ctx.fill();
    });
  },

  // feuilles / pétales qui tombent en virevoltant
  fall(B, sprites, n, speed) {
    const { w, h, U } = B, r = rng(19), P = [];
    for (let i = 0; i < n; i++) P.push([r() * w, r() * h, (speed + r() * speed) * U, r() * 6, .7 + r() * .6, i % sprites.length, (r() - .5) * 3]);
    B.A((ctx, t) => {
      for (const [x0, y0, v, p, s, k, rot] of P) {
        const y = (y0 + t * v) % (h + 30) - 15, x = ((x0 + t * 10 * U + Math.sin(t * 1.1 + p) * 26 * U) % (w + 30) + w + 30) % (w + 30) - 15;
        ctx.save(); ctx.translate(x, y); ctx.rotate(p + t * rot); ctx.scale(s * Math.cos(t * 2 + p), s);
        ctx.drawImage(sprites[k].cv, -sprites[k].w / 2, -sprites[k].h / 2, sprites[k].w, sprites[k].h); ctx.restore();
      }
    });
  },
  leaves(B) {
    const { U, th } = B, cols = th.leaf || ['#ff9a3c', '#ffd23f'];
    const spr = cols.map(col => sprite(16 * U, 10 * U, (c, sw, sh) => {
      c.fillStyle = col; c.beginPath(); c.moveTo(1, sh / 2); c.quadraticCurveTo(sw / 2, -sh * .2, sw - 1, sh / 2); c.quadraticCurveTo(sw / 2, sh * 1.2, 1, sh / 2); c.fill();
      c.strokeStyle = shade(col, -.2); c.lineWidth = 1 * U; c.beginPath(); c.moveTo(2, sh / 2); c.lineTo(sw - 3, sh / 2); c.stroke();
    }));
    FX.fall(B, spr, 18, 22);
  },
  petals(B) {
    const { U } = B;
    const spr = ['#ffb3d1', '#ffc8de', '#ff9fc4', '#ffe0ec'].map(col => sprite(12 * U, 10 * U, (c, sw, sh) => {
      c.fillStyle = col; c.beginPath(); c.moveTo(sw / 2, sh); c.quadraticCurveTo(-sw * .1, sh * .3, sw * .3, 1); c.lineTo(sw / 2, sh * .25); c.lineTo(sw * .7, 1); c.quadraticCurveTo(sw * 1.1, sh * .3, sw / 2, sh); c.fill();
    }));
    FX.fall(B, spr, 26, 18);
  },
  seeds(B) {
    const { w, gy, U } = B, r = rng(21), P = [];
    const spr = sprite(14 * U, 14 * U, (c, s) => {
      c.strokeStyle = 'rgba(255,255,255,.95)'; c.lineWidth = 1 * U; c.beginPath();
      for (let i = 0; i < 7; i++) { const a = -Math.PI / 2 + (i - 3) * .35; c.moveTo(s / 2, s * .7); c.lineTo(s / 2 + Math.cos(a) * s * .42, s * .7 + Math.sin(a) * s * .42); } c.stroke();
      c.fillStyle = '#c9b48a'; c.fillRect(s / 2 - .8 * U, s * .7, 1.6 * U, s * .25);
    });
    for (let i = 0; i < 14; i++) P.push([r() * w, r() * gy, (8 + r() * 10) * U, r() * 6]);
    B.A((ctx, t) => {
      const span = gy + 20 * U;
      for (const [x0, y0, v, p] of P) blit(ctx, spr, (x0 + t * v * 1.4 + Math.sin(t * .6 + p) * 20 * U) % (w + 20) - 10, span - ((y0 + t * v) % span) - 10 * U);
    });
  },
  bubbles(B) {
    const { w, h, U } = B, r = rng(6), P = [];
    for (let i = 0; i < 30; i++) P.push([r() * w, r() * h, (20 + r() * 40) * U, r() * 6, (2 + r() * 5) * U]);
    B.A((ctx, t) => {
      ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.lineWidth = 1.5 * U; ctx.beginPath();
      const hl = [];
      for (const [x0, y0, v, p, s] of P) { const y = h - ((y0 + t * v) % (h + 20)) + 10, x = x0 + Math.sin(t * 2 + p) * 6 * U; ctx.moveTo(x + s, y); ctx.arc(x, y, s, 0, TAU); hl.push(x - s * .35, y - s * .35, s * .3); }
      ctx.stroke(); ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.beginPath();
      for (let i = 0; i < hl.length; i += 3) { ctx.moveTo(hl[i] + hl[i + 2], hl[i + 1]); ctx.arc(hl[i], hl[i + 1], hl[i + 2], 0, TAU); }
      ctx.fill();
    });
  },
  rays(B) {
    const { w, gy, U } = B, r = rng(3), R = [];
    for (let i = 0; i < 5; i++) R.push([w * (.1 + i * .2 + r() * .08), (30 + r() * 40) * U, r() * 6]);
    B.A((ctx, t) => {
      for (const [x, ww, p] of R) {
        ctx.fillStyle = `rgba(255,255,255,${.05 + .05 * Math.sin(t * .6 + p)})`; ctx.beginPath();
        const sk = Math.sin(t * .3 + p) * 20 * U;
        ctx.moveTo(x - ww * .3, 0); ctx.lineTo(x + ww * .3, 0); ctx.lineTo(x + ww + sk + gy * .25, gy); ctx.lineTo(x - ww + sk + gy * .25, gy); ctx.fill();
      }
    });
  },
  beams(B) {
    const { w, gy, U } = B;
    B.A((ctx, t) => {
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = `rgba(255,255,220,${.07 + .05 * Math.sin(t * .5 + i * 1.7)})`;
        const x = w * (.15 + i * .22), ww = (24 + i * 9) * U;
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + ww, 0); ctx.lineTo(x + ww * 2.2 + gy * .5, gy); ctx.lineTo(x + ww * .6 + gy * .5, gy); ctx.fill();
      }
    });
  },
  fireflies(B) {
    const { w, gy, U } = B, r = rng(14), P = [];
    const spr = sprite(18 * U, 18 * U, (c, s) => { const g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); g.addColorStop(0, 'rgba(255,255,190,1)'); g.addColorStop(.25, 'rgba(230,255,120,.8)'); g.addColorStop(1, 'rgba(200,255,100,0)'); c.fillStyle = g; c.fillRect(0, 0, s, s); });
    for (let i = 0; i < 18; i++) P.push([r() * w, gy * (.5 + r() * .45), r() * 6, .6 + r() * 1.2]);
    B.A((ctx, t) => {
      for (const [x0, y0, p, f] of P) {
        ctx.globalAlpha = Math.max(0, Math.sin(t * f + p)) * .9 + .1;
        blit(ctx, spr, x0 + Math.sin(t * .5 * f + p) * 30 * U, y0 + Math.cos(t * .7 * f + p * 1.3) * 14 * U);
      }
    });
  },
  butterflies(B) {
    const { w, gy, U } = B, r = rng(7), P = [], cols = ['#ff7ab5', '#ffd23f', '#7be0ff', '#ff9a3c', '#b58cff'];
    for (let i = 0; i < 6; i++) P.push([r() * w, gy * (.45 + r() * .4), r() * 6, cols[i % 5], .3 + r() * .4]);
    B.A((ctx, t) => {
      for (const [x0, y0, p, col, sp] of P) {
        const x = x0 + Math.sin(t * sp + p) * 80 * U, y = y0 + Math.sin(t * sp * 2.3 + p) * 24 * U + Math.sin(t * 6 + p) * 3 * U, f = Math.abs(Math.sin(t * 14 + p)) * .85 + .15, s = 6 * U;
        ctx.fillStyle = col; ctx.beginPath();
        ctx.ellipse(x - s * f * .7, y - s * .3, s * f * .7, s * .8, -.4, 0, TAU); ctx.ellipse(x + s * f * .7, y - s * .3, s * f * .7, s * .8, .4, 0, TAU);
        ctx.ellipse(x - s * f * .5, y + s * .5, s * f * .45, s * .5, .3, 0, TAU); ctx.ellipse(x + s * f * .5, y + s * .5, s * f * .45, s * .5, -.3, 0, TAU); ctx.fill();
        ctx.fillStyle = '#3a2a4a'; ctx.fillRect(x - .8 * U, y - s * .8, 1.6 * U, s * 1.6);
      }
    });
  },
  sparkles(B) {
    const { w, gy } = B, r = rng(23), P = [];
    for (let i = 0; i < 16; i++) P.push([r() * w, r() * gy * .85, r() * 6, .6 + r() * 1.4, .6 + r() * .8]);
    B.A((ctx, t) => {
      for (const [x, y, p, f, s] of P) { const k = Math.sin(t * f + p); if (k <= 0) continue; ctx.globalAlpha = k; blit(ctx, B.spr.spark, x, y, s * (.5 + k * .7)); }
    });
  },
  bats(B) {
    const { w, gy, U } = B, r = rng(13), P = [];
    for (let i = 0; i < 5; i++) P.push([r() * w, gy * (.12 + r() * .35), r() * 6, (.15 + r() * .15), .7 + r() * .5]);
    B.A((ctx, t) => {
      ctx.fillStyle = '#1a1030'; ctx.beginPath();
      for (const [x0, y0, p, sp, s] of P) {
        const x = x0 + Math.sin(t * sp + p) * w * .25, y = y0 + Math.sin(t * sp * 2.7 + p) * 30 * U, k = 14 * U * s, f = Math.sin(t * 12 + p) * k * .6;
        ctx.moveTo(x, y + k * .15); ctx.quadraticCurveTo(x - k * .5, y - f - k * .2, x - k, y - f);
        ctx.lineTo(x - k * .7, y - f * .3 + k * .1); ctx.lineTo(x - k * .45, y + k * .05); ctx.lineTo(x - k * .2, y + k * .2);
        ctx.lineTo(x, y + k * .3); ctx.lineTo(x + k * .2, y + k * .2); ctx.lineTo(x + k * .45, y + k * .05); ctx.lineTo(x + k * .7, y - f * .3 + k * .1); ctx.lineTo(x + k, y - f);
        ctx.quadraticCurveTo(x + k * .5, y - f - k * .2, x, y + k * .15);
        ctx.moveTo(x + k * .22, y); ctx.arc(x, y, k * .22, 0, TAU);
      }
      ctx.fill();
    });
  },
  fog(B) {
    const { w, gy, U } = B;
    const spr = sprite(360 * U, 70 * U, (c, sw, sh) => {
      for (let i = 0; i < 6; i++) {
        const x = sw * (.15 + i * .14), rx = sw * .13, ry = sh * (.3 + (i % 3) * .07);
        c.save(); c.translate(x, sh * .55); c.scale(1, ry / rx);
        const g = c.createRadialGradient(0, 0, 0, 0, 0, rx); g.addColorStop(0, 'rgba(225,210,255,.16)'); g.addColorStop(1, 'rgba(225,210,255,0)');
        c.fillStyle = g; c.fillRect(-rx, -rx, rx * 2, rx * 2); c.restore();
      }
    });
    B.A((ctx, t) => {
      const span = w + 320 * U;
      for (let i = 0; i < 4; i++) blit(ctx, spr, ((i * span / 4 + t * (8 + i * 3) * U) % span) - 180 * U, gy * (.8 + (i % 2) * .1));
    });
  },
  streaks(B) { FX.clouds(B, true); },
  flashes() {}, // géré par la scène stade
};

const SKY_FX = ['stars', 'shooting', 'aurora', 'orb', 'clouds', 'streaks', 'balloons', 'birds', 'gulls', 'eagle'];
const SCENE_FX = ['smoke', 'fish', 'flashes', 'waves', 'boat', 'fall']; // placés par la scène elle-même

function buildScene(theme, w, h, gy) {
  const U = clamp(gy / 300, .55, 2.6);
  const L = [];
  const B = { th: theme, w, h, gy, U, L, spr: {},
    S(fn, top = 0) { L.push({ s: fn, top: Math.max(0, Math.floor(top)) }); },
    A(fn) { L.push({ a: fn }); },
  };
  B.spr.spark = sprite(16 * U, 16 * U, (c, s) => {
    c.fillStyle = '#ffffff'; c.beginPath(); const k = s / 2;
    c.moveTo(k, 0); c.quadraticCurveTo(k, k, s, k); c.quadraticCurveTo(k, k, k, s); c.quadraticCurveTo(k, k, 0, k); c.quadraticCurveTo(k, k, k, 0); c.fill();
  });
  // ciel
  B.S(c => {
    const g = c.createLinearGradient(0, 0, 0, gy);
    g.addColorStop(0, theme.sky[0]); g.addColorStop(1, theme.sky[1]);
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    if (theme.glow) {
      const o = theme.orb, gx = o ? o.x * w : w / 2, gyy = o ? Math.max(o.y * gy, gy * .55) : gy;
      const rg = c.createRadialGradient(gx, gyy, 0, gx, gyy, Math.max(w, gy) * .7);
      rg.addColorStop(0, alpha(theme.glow, .65)); rg.addColorStop(1, alpha(theme.glow, 0));
      c.fillStyle = rg; c.fillRect(0, 0, w, h);
    }
  });
  const fx = theme.fx || [];
  if (fx.includes('stars')) FX.stars(B);
  for (const k of ['aurora', 'shooting']) if (fx.includes(k)) FX[k](B);
  FX.orb(B);
  for (const k of ['clouds', 'streaks', 'balloons', 'birds', 'gulls', 'eagle']) if (fx.includes(k)) FX[k](B);
  (SCENES[theme.scene] || SCENES.hills)(B);
  for (const k of fx) if (!SKY_FX.includes(k) && !SCENE_FX.includes(k) && FX[k]) FX[k](B);
  return compile(L, w, h);
}

function compile(L, w, h) {
  const bd = bgDpr(), out = []; let grp = null;
  for (const l of L) {
    if (l.s) { if (!grp) { grp = { list: [], top: h }; out.push(grp); } grp.list.push(l); grp.top = Math.min(grp.top, l.top); }
    else { grp = null; out.push(l); }
  }
  for (const g of out) if (g.list) {
    const top = Math.min(g.top, h - 1), H = h - top, m = makeCanvas(w, H, bd);
    m.c.translate(0, -top);
    for (const l of g.list) { m.c.save(); l.s(m.c); m.c.restore(); }
    g.cv = m.cv; g.top = top; g.H = H; g.list = null;
  }
  return out;
}

const BG_CACHE = new Map(); // 2 thèmes max en mémoire (≈ 5 Mo par couche en DPR 2)
function cached(map, key, max, make) {
  let v = map.get(key);
  if (v) { map.delete(key); map.set(key, v); return v; }
  v = make(); map.set(key, v);
  while (map.size > max) map.delete(map.keys().next().value);
  return v;
}

// Fond : ciel + couches de parallaxe + décor animé du thème. (coordonnées écran)
// gy = ligne du sol (les couches s'y posent ; le jeu dessine son sol par-dessus avec drawGround).
export function drawBackground(ctx, theme, w, h, t, groundY = h) {
  w = Math.round(w); h = Math.round(h);
  const gy = Math.round(groundY);
  if (w < 2 || h < 2) return;
  const layers = cached(BG_CACHE, `${theme.id}|${w}|${h}|${gy}|${bgDpr()}`, 2, () => buildScene(theme, w, h, gy));
  for (const l of layers) {
    if (l.cv) ctx.drawImage(l.cv, 0, l.top, w, l.H);
    else { ctx.save(); l.a(ctx, t); ctx.restore(); }
  }
}

// ======================================================================
// Sols texturés
// ======================================================================
// Motif répétable du "corps" du sol, en pixels écran. Taille de tuile = 2 bandes de 1,3 m.
// fissure aléatoire (ligne brisée + une branche) -> fonction qui ajoute le tracé au chemin courant
function crack(r, s, k, W, H) {
  const P = [[r() * W, r() * H]]; let a = r() * TAU;
  for (let i = 0; i < 3; i++) { a += (r() - .5) * 1.6; const l = s * (.2 + r() * .25) * k, p = P[P.length - 1]; P.push([p[0] + Math.cos(a) * l, p[1] + Math.sin(a) * l]); }
  const b = P[1], ba = a + (r() < .5 ? 1.3 : -1.3), bl = s * .22 * k;
  return c => { c.moveTo(...P[0]); for (let i = 1; i < P.length; i++) c.lineTo(...P[i]); c.moveTo(...b); c.lineTo(b[0] + Math.cos(ba) * bl, b[1] + Math.sin(ba) * bl); };
}
const BIG_SOIL = ['sand', 'snow', 'cloud', 'ice', 'lava', 'rock', 'moon'];
function soilTile(theme, s) {
  const dpr = fgDpr(), soil = theme.soil || 'grass', big = BIG_SOIL.includes(soil);
  const q = v => Math.max(8, Math.round(v * dpr)) / dpr; // tailles entières en px physiques : pas de joint visible
  const W = q(s * 1.3 * (big ? 6 : 2)), H = q(big ? W * .75 : W * 1.5), sw = W / (big ? 6 : 2);
  const m = makeCanvas(W, H, dpr), c = m.c, r = rng(17);
  const g0 = theme.ground, st = theme.stripe || theme.groundEdge;
  c.fillStyle = g0; c.fillRect(0, 0, W, H);
  // éléments répétés aux bords pour un raccord parfait
  const wrap = fn => { for (const dx of [-W, 0, W]) for (const dy of [-H, 0, H]) { c.save(); c.translate(dx, dy); fn(); c.restore(); } };
  const pts = (n, f) => { const P = []; for (let i = 0; i < n; i++) P.push(f()); return P; };
  switch (soil) {
    case 'grass': case 'turf': {
      c.fillStyle = st; c.fillRect(sw, 0, sw, H);
      if (soil === 'grass') { const P = pts(10, () => [r() * W, r() * H, r() < .5]); wrap(() => { c.strokeStyle = alpha(shade(g0, -.15), .5); c.lineWidth = Math.max(1, s * .04); c.lineCap = 'round'; c.beginPath(); for (const [x, y] of P) { c.moveTo(x, y); c.lineTo(x - s * .05, y - s * .14); c.moveTo(x + s * .06, y); c.lineTo(x + s * .1, y - s * .12); } c.stroke(); }); }
      break;
    }
    case 'sand': {
      const P = pts(110, () => [r() * W, r() * H, (.03 + r() * .05) * s, r() < .5]);
      wrap(() => { for (const [x, y, rr, d] of P) { c.fillStyle = d ? shade(g0, -.08) : shade(g0, .3); c.beginPath(); c.arc(x, y, rr, 0, TAU); c.fill(); } });
      c.strokeStyle = alpha(shade(g0, .35), .6); c.lineWidth = Math.max(1, s * .05); c.lineCap = 'round';
      for (let k = 0; k < 3; k++) { const y = H * (k + .5) / 3; c.beginPath(); for (let x = 0; x <= W; x += 2) c.lineTo(x, y + Math.sin(x / W * TAU * 2 + k) * s * .08); c.stroke(); }
      break;
    }
    case 'snow': case 'cloud': {
      const P = pts(22, () => [r() * W, r() * H, (.15 + r() * .25) * s]);
      wrap(() => { for (const [x, y, rr] of P) { c.fillStyle = alpha(theme.groundEdge, .16); c.beginPath(); c.ellipse(x, y, rr * 2.4, rr * .7, 0, 0, Math.PI); c.fill(); } });
      const Q = pts(26, () => [r() * W, r() * H]);
      wrap(() => { c.fillStyle = soil === 'snow' ? '#bcd6f4' : '#ffffff'; for (const [x, y] of Q) { c.beginPath(); c.arc(x, y, s * .04, 0, TAU); c.fill(); } });
      break;
    }
    case 'ice': {
      c.strokeStyle = alpha('#ffffff', .55); c.lineWidth = s * .12; c.lineCap = 'butt';
      for (let k = -1; k < 4; k++) { c.beginPath(); c.moveTo(k * W / 3, H); c.lineTo(k * W / 3 + W / 3, 0); c.stroke(); }
      c.strokeStyle = alpha(theme.groundEdge, .5); c.lineWidth = Math.max(1, s * .035);
      const P = pts(6, () => crack(r, s, .6, W, H));
      wrap(() => { c.beginPath(); for (const p of P) p(c); c.stroke(); });
      break;
    }
    case 'lava': case 'rock': {
      const P = pts(26, () => [r() * W, r() * H, (.22 + r() * .32) * s]);
      wrap(() => { for (const [x, y, rr] of P) { c.fillStyle = shade(g0, -.14); c.beginPath(); c.ellipse(x, y + rr * .22, rr * 1.3, rr * .9, 0, 0, TAU); c.fill(); c.fillStyle = shade(g0, .07); c.beginPath(); c.ellipse(x - rr * .06, y, rr * 1.18, rr * .78, 0, 0, TAU); c.fill(); } });
      if (soil === 'lava') {
        const Q = pts(7, () => crack(r, s, 1, W, H));
        wrap(() => { c.lineCap = 'round'; c.lineJoin = 'round'; c.strokeStyle = 'rgba(255,90,30,.35)'; c.lineWidth = Math.max(3, s * .16); c.beginPath(); for (const p of Q) p(c); c.stroke(); c.strokeStyle = '#ff8a2e'; c.lineWidth = Math.max(1.5, s * .06); c.beginPath(); for (const p of Q) p(c); c.stroke(); });
      }
      break;
    }
    case 'moon': {
      const P = pts(20, () => [r() * W, r() * H, (.12 + r() * .34) * s]);
      wrap(() => { for (const [x, y, rr] of P) { c.fillStyle = shade(g0, -.12); c.beginPath(); c.ellipse(x, y, rr * 1.4, rr, 0, 0, TAU); c.fill(); c.fillStyle = shade(g0, .12); c.beginPath(); c.ellipse(x, y + rr * .2, rr * 1.2, rr * .7, 0, 0, Math.PI); c.fill(); } });
      break;
    }
    case 'candy': {
      c.fillStyle = st; c.save(); c.beginPath(); c.rect(0, 0, W, H); c.clip();
      for (let k = -4; k < 6; k++) { c.beginPath(); c.moveTo(k * W / 2, H); c.lineTo(k * W / 2 + W / 4, H); c.lineTo(k * W / 2 + W / 4 + H, 0); c.lineTo(k * W / 2 + H, 0); c.fill(); }
      c.restore();
      const cols = ['#ffffff', '#ffd23f', '#7be0ff', '#6fe0a8'], P = pts(14, () => [r() * W, r() * H, r() * 3, (r() * 4) | 0]);
      wrap(() => { for (const [x, y, a, k] of P) { c.save(); c.translate(x, y); c.rotate(a); c.fillStyle = cols[k]; c.beginPath(); rrect(c, -s * .08, -s * .03, s * .16, s * .06, s * .03); c.fill(); c.restore(); } });
      break;
    }
    case 'tiles': {
      c.strokeStyle = shade(g0, -.12); c.lineWidth = Math.max(1, s * .04);
      c.beginPath(); for (let y = 0; y <= H; y += W / 4) { c.moveTo(0, y); c.lineTo(W, y); }
      for (let y = 0, i = 0; y < H; y += W / 4, i++) for (let x = (i % 2) * W / 4; x <= W; x += W / 2) { c.moveTo(x, y); c.lineTo(x, y + W / 4); } c.stroke();
      break;
    }
    case 'leaves': {
      c.fillStyle = st; c.fillRect(sw, 0, sw, H);
      const cols = theme.leaf || ['#ff7a2e', '#ffb02e'], P = pts(14, () => [r() * W, r() * H, r() * 3, (r() * cols.length) | 0]);
      wrap(() => { for (const [x, y, a, k] of P) { c.fillStyle = cols[k]; c.beginPath(); c.ellipse(x, y, s * .14, s * .07, a, 0, TAU); c.fill(); } });
      break;
    }
    case 'neon': {
      c.strokeStyle = alpha(st, .5); c.lineWidth = Math.max(1, s * .05);
      c.beginPath(); c.moveTo(0, 1); c.lineTo(W, 1); c.moveTo(1, 0); c.lineTo(1, H); c.moveTo(W / 2, 0); c.lineTo(W / 2, H); c.moveTo(0, H / 2); c.lineTo(W, H / 2); c.stroke();
      break;
    }
    default: c.fillStyle = st; c.fillRect(sw, 0, sw, H);
  }
  return m;
}

const PAT_CACHE = new Map();
const tileFor = (theme, s) => cached(PAT_CACHE, `${theme.id}|${Math.round(s * 10)}|${fgDpr()}`, 8, () => soilTile(theme, s));

// Motif de sol utilisable comme fillStyle sur n'importe quel chemin, quelle que soit la transformation en cours
// (même dans le repère "monde"). Le motif est ancré à l'écran. s = px CSS par mètre (taille des bandes).
export function groundPattern(ctx, theme, s = 30) {
  const tile = tileFor(theme, s), p = ctx.createPattern(tile.cv, 'repeat');
  if (p.setTransform) { const m = ctx.getTransform(); p.setTransform(m.inverse()); }
  return p;
}

const GROUND_CACHE = new Map();
// Bande de sol texturée posée en (x0, y0), taille w x h (px écran). Le bord supérieur (liseré, touffes, glaçage…)
// dépasse un peu au-dessus de y0 (≤ 0,25·s). s = échelle (px par mètre) : largeur des bandes = 1,3·s.
export function drawGround(ctx, theme, x0, y0, w, h, s = 30) {
  w = Math.ceil(w); h = Math.ceil(h);
  if (w < 1 || h < 1) return;
  const pad = Math.ceil(s * .3);
  const img = cached(GROUND_CACHE, `${theme.id}|${w}|${h}|${Math.round(s * 10)}|${fgDpr()}`, 4, () => {
    const dpr = fgDpr(), m = makeCanvas(w, h + pad, dpr), c = m.c, tile = tileFor(theme, s);
    c.translate(0, pad);
    const p = c.createPattern(tile.cv, 'repeat'); p.setTransform?.(new DOMMatrix().scale(1 / dpr));
    c.fillStyle = p; c.fillRect(0, 0, w, h);
    paintEdge(c, theme, w, h, s);
    return m;
  });
  ctx.drawImage(img.cv, x0, y0 - pad, w, h + pad);
}

function paintEdge(c, th, w, h, s) {
  const e = Math.max(3, s * .12), soil = th.soil || 'grass', r = rng(9), edge = th.groundEdge;
  const band = (col, y, hh) => { c.fillStyle = col; c.fillRect(0, y, w, hh); };
  switch (soil) {
    case 'grass': case 'leaves': {
      band(shade(th.ground, .12), e, e * .8);
      band(edge, 0, e);
      c.fillStyle = edge; c.beginPath();
      for (let x = r() * s; x < w; x += s * (.35 + r() * .5)) { const hh = s * (.1 + r() * .12); c.moveTo(x - s * .05, 1); c.lineTo(x, -hh); c.lineTo(x + s * .05, 1); c.moveTo(x + s * .03, 1); c.lineTo(x + s * .12, -hh * .7); c.lineTo(x + s * .14, 1); }
      c.fill();
      if (soil === 'leaves') { const cols = th.leaf || ['#ff7a2e']; for (let x = r() * s; x < w; x += s * (.3 + r() * .4)) { c.fillStyle = cols[(r() * cols.length) | 0]; c.beginPath(); c.ellipse(x, e * .3, s * .14, s * .07, r() * 3, 0, TAU); c.fill(); } }
      break;
    }
    case 'turf':
      band(edge, 0, e); band('rgba(255,255,255,.85)', e * 1.8, Math.max(2, s * .07));
      break;
    case 'sand':
      band(shade(th.ground, .25), 0, e * 1.4); band(edge, 0, Math.max(2, e * .45));
      break;
    case 'snow': {
      // congère douce : bosses arrondies au-dessus, ombre bleutée ondulée en dessous
      const top = x => -s * .1 * (.5 + .5 * Math.sin(x / (s * 2.3) * TAU)) - s * .03 * Math.sin(x / (s * .9) * TAU + 1);
      const lip = (bot, col) => {
        c.fillStyle = col; c.beginPath(); c.moveTo(0, top(0));
        for (let x = 0; x <= w + 4; x += 4) c.lineTo(x, top(x));
        for (let x = w + 4; x >= 0; x -= 4) c.lineTo(x, bot + Math.sin(x / (s * 1.3) * TAU) * e * .35);
        c.fill();
      };
      lip(e * 1.7, alpha(edge, .7)); lip(e * 1.05, '#ffffff');
      break;
    }
    case 'cloud': {
      const R0 = s * .3, step = s * .52;
      c.fillStyle = alpha(edge, .7); c.beginPath(); for (let x = 0; x < w + step; x += step) { c.moveTo(x + R0, R0 * .6 + e * .7); c.arc(x, R0 * .6 + e * .7, R0, 0, TAU); } c.fill();
      c.fillStyle = '#ffffff'; c.beginPath(); for (let x = 0; x < w + step; x += step) { c.moveTo(x + R0, R0 * .6); c.arc(x, R0 * .6, R0, 0, TAU); } c.fill();
      band('#ffffff', R0 * .6, R0 * .6);
      break;
    }
    case 'ice':
      band('#ffffff', 0, e * 1.1); band(edge, e * 1.1, Math.max(2, e * .35));
      break;
    case 'candy': {
      band('#ffffff', -e * .3, e * 1.2);
      c.fillStyle = '#ffffff'; c.beginPath();
      for (let x = r() * s * .5; x < w; x += s * (.35 + r() * .45)) { const d = s * (.15 + r() * .35), rw = s * .08; c.moveTo(x - rw, e * .8); c.lineTo(x - rw, e * .8 + d); c.arc(x, e * .8 + d, rw, Math.PI, 0, true); c.lineTo(x + rw, e * .8); }
      c.fill();
      band(alpha(edge, .9), -e * .3, Math.max(2, e * .3));
      break;
    }
    case 'tiles': band(shade(th.ground, .3), 0, s * .45); band(edge, s * .45, Math.max(2, e * .5)); band(shade(th.ground, .5), 0, Math.max(2, e * .35)); break;
    case 'neon':
      c.save(); c.shadowColor = edge; c.shadowBlur = s * .4; band(edge, 0, Math.max(2, e * .5)); c.restore(); band('#ffffff', 0, Math.max(1, e * .15));
      break;
    case 'lava': case 'rock': case 'moon':
      band(edge, 0, e); band(shade(th.ground, .15), e, e * .7);
      if (soil === 'lava') { c.fillStyle = '#ff7a2a'; for (let x = r() * s; x < w; x += s * (1 + r())) c.fillRect(x, e * .3, s * .3, Math.max(1.5, e * .25)); }
      break;
    default: band(edge, 0, e);
  }
  void h;
}

// Liquide animé (eau, lave, sirop…) : remplit (x0, y0, w, h) avec une surface en vagues. s = échelle (px/m).
export function drawWater(ctx, theme, x0, y0, w, h, t, s = 30) {
  const c1 = theme.water || '#3fa8ff', c2 = theme.water2 || shade(c1, -.25), A = s * .14, L = s * 2.2, step = Math.max(4, s * .2);
  ctx.save();
  ctx.fillStyle = c2; ctx.fillRect(x0, y0 + A * 2, w, h - A * 2);
  const wave = (ph, dy, amp, col) => {
    ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(x0, y0 + h);
    for (let x = 0; x <= w + step; x += step) ctx.lineTo(x0 + x, y0 + dy + Math.sin(x / L * TAU + ph) * amp);
    ctx.lineTo(x0 + w, y0 + h); ctx.closePath(); ctx.fill();
  };
  wave(-t * 1.6, A * .4, A, c1);
  wave(t * 2.1 + 1, A * 2.2, A * .8, c2);
  ctx.strokeStyle = alpha('#ffffff', .55); ctx.lineWidth = Math.max(1.5, s * .06); ctx.lineCap = 'round'; ctx.beginPath();
  for (let x = 0; x <= w; x += step) { const y = y0 + A * .4 + Math.sin(x / L * TAU - t * 1.6) * A; if (Math.sin(x / L * TAU - t * 1.6) < -.6) { ctx.moveTo(x0 + x, y + 2); ctx.lineTo(x0 + x + step * .7, y + 2); } }
  ctx.stroke();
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
