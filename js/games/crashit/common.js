// Crash It : éléments partagés par le jeu et l'éditeur (vue, dessin de l'arène, des obstacles et des voitures, boutons).
import * as RD from '../../core/render.js';
import { OUTLINE } from '../../core/themes.js';
import { CAR, FRAME, SEESAW_T, outline, signedArea, platformPoly, rampPoly } from './defs.js';
import { frameOf } from './maps.js';
export { FRAME, TYPES, GRAVITIES, WATERS } from './defs.js';

export const COLORS = { red: '#ff5a4f', redDark: '#d23a32', blue: '#22b3f5', blueDark: '#0f86c2', skin: '#ffe2bf', yellow: '#ffd23f' };
export const LW = .1;            // contour des objets (m)
const LWC = .12;                 // contour des voitures (m) ≈ 3–4 px
const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const team = t => t === 'red' ? { col: COLORS.red, dark: COLORS.redDark } : { col: COLORS.blue, dark: COLORS.blueDark };

// ---------- Marges sûres (encoche, Dynamic Island, barre d'accueil) en px, repère paysage ----------
const SAFE = { l: 0, r: 0, b: 0 };
export function setSafe(l, r, b = 0) { SAFE.l = l || 0; SAFE.r = r || 0; SAFE.b = b || 0; }

// ---------- Vue : tout le cadre de la map tient à l'écran, eau en bas, place pour la pastille de score en haut ----------
export function makeView(w, h, frame = FRAME, safe = true) {
  const l = safe ? SAFE.l : 0, r = safe ? SAFE.r : 0, top = clamp(h * .085, 24, 56);
  const aw = Math.max(50, w - l - r), ah = Math.max(50, h - top);
  const fw = frame.x1 - frame.x0, fh = frame.y1 - frame.y0;
  const s = Math.min(aw / fw, ah / fh);
  const cx = l + aw / 2 - (frame.x0 + frame.x1) / 2 * s;
  const by = h + frame.y0 * s; // écran y du niveau y = 0
  return {
    s, cx, by, w, h, frame,
    left: -cx / s, right: (w - cx) / s, top: by / s, bottom: (by - h) / s,
    toScreen: (x, y) => [cx + x * s, by - y * s],
    toWorld: (sx, sy) => [(sx - cx) / s, (by - sy) / s],
  };
}
export const viewForMap = (w, h, map) => makeView(w, h, frameOf(map));
// Passe en repère « monde » : 1 unité = 1 m, y vers le haut
export function worldTransform(ctx, v) { ctx.translate(v.cx, v.by); ctx.scale(v.s, -v.s); }

// ---------- Petits outils ----------
export function rrect(ctx, x, y, w, h, r) {
  if (w < 0) { x += w; w = -w; } if (h < 0) { y += h; h = -h; }
  r = Math.min(r, w / 2, h / 2);
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
export function outlined(ctx, fill, lw, path) {
  ctx.beginPath(); path(ctx);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (lw) { ctx.lineWidth = lw; ctx.strokeStyle = OUTLINE; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke(); }
}
const poly = (ctx, P) => { ctx.moveTo(P[0][0], P[0][1]); for (let i = 1; i < P.length; i++) ctx.lineTo(P[i][0], P[i][1]); ctx.closePath(); };
function hash(i, k) { let x = (i * 374761393 + k * 668265263) | 0; x = (x ^ (x >>> 13)) * 1274126177 | 0; return ((x ^ (x >>> 16)) >>> 0) / 4294967296; }
function star(ctx, x, y, r, n = 5, k = .45) {
  ctx.beginPath();
  for (let i = 0; i < n * 2; i++) { const a = -Math.PI / 2 + i * Math.PI / n, rr = i % 2 ? r * k : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  ctx.closePath();
}

// Couleurs de l'arène pour un thème (masse rocheuse + couche de surface)
export function arenaColors(theme) {
  const base = theme.platform || '#3d4350';
  return { base, edge: theme.platformEdge && theme.platformEdge !== OUTLINE ? theme.platformEdge : RD.shade(base, -.2), coat: theme.ground, coatEdge: theme.groundEdge };
}

// ---------- Arène statique (terrains, grottes, plateformes, rampes) — repère MONDE ----------
// v = vue (pour couvrir l'écran autour des grottes). À mettre en cache : rien ne bouge.
export function drawArena(ctx, map, theme, v) {
  const C = arenaColors(theme), s = v.s;
  const caves = [], lands = [];
  for (const o of map.objects) {
    if (o.type !== 'terrain' && o.type !== 'cave') continue;
    const P = outline(o); if (P.length < 3) continue;
    (o.type === 'cave' ? caves : lands).push({ o, P });
  }
  const R = { x0: v.left - 2, x1: v.right + 2, y0: v.bottom - 2, y1: v.top + 2 };
  const pattern = () => RD.groundPattern ? RD.groundPattern(ctx, theme, s) : C.coat;
  // roche des grottes : tout l'écran sauf les cavités
  if (caves.length) {
    const region = c => { c.rect(R.x0, R.y0, R.x1 - R.x0, R.y1 - R.y0); for (const { P } of caves) poly(c, P); };
    solid(region, 'evenodd', caves.map(q => ({ P: q.P, flip: true })), R);
  }
  for (const { P } of lands) {
    const bb = bounds(P);
    solid(c => poly(c, P), 'nonzero', [{ P, flip: false }], bb);
  }
  // plateformes (blocs) et rampes
  for (const o of map.objects) {
    if (o.type !== 'platform' && o.type !== 'ramp') continue;
    ctx.save(); ctx.translate(o.x, o.y); ctx.rotate(o.a || 0);
    if (o.type === 'platform') {
      const P = platformPoly(o);
      ctx.save(); ctx.beginPath(); poly(ctx, P); ctx.fillStyle = C.base; ctx.fill(); ctx.clip();
      capsules(ctx, { x0: -o.w / 2, x1: o.w / 2, y0: -o.h / 2, y1: o.h / 2 }, 11 + Math.round(o.x * 7));
      const up = Math.cos(o.a || 0) > .3, k = Math.min(.3, o.h * .38);
      if (up) {
        ctx.fillStyle = C.coatEdge; ctx.fillRect(-o.w / 2 - .1, o.h / 2 - k - .09, o.w + .2, k + .2);
        ctx.fillStyle = pattern(); ctx.fillRect(-o.w / 2 - .1, o.h / 2 - k, o.w + .2, k + .2);
      }
      ctx.restore();
      outlined(ctx, null, LW, c => poly(c, P));
    } else {
      const P = rampPoly(o);
      outlined(ctx, theme.accent || '#ffb02e', LW, c => poly(c, P));
      ctx.save(); ctx.beginPath(); poly(ctx, P); ctx.clip();
      ctx.strokeStyle = 'rgba(27,27,47,.18)'; ctx.lineWidth = .14; ctx.beginPath();
      for (let k = -o.w - o.h; k < o.w; k += .5) { ctx.moveTo(k, -o.h / 2); ctx.lineTo(k + o.h, o.h / 2); }
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = .1; ctx.beginPath(); ctx.moveTo(-o.w / 2 + .15, -o.h / 2 + .1); ctx.lineTo(o.w / 2 - .05, o.h / 2 - .14); ctx.stroke();
      ctx.restore();
      outlined(ctx, null, LW, c => poly(c, P));
    }
    ctx.restore();
  }

  // masse pleine : remplissage, « galets » en relief, couche de surface sur les faces tournées vers le ciel, contour
  function solid(path, rule, rims, bb) {
    ctx.save();
    ctx.beginPath(); path(ctx); ctx.fillStyle = C.base; ctx.fill(rule);
    ctx.clip(rule);
    capsules(ctx, bb, 3);
    // ombre douce sous la surface
    for (const { P, flip } of rims) {
      const runs = upRuns(P, flip);
      if (!runs.length) continue;
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.beginPath(); for (const r of runs) { ctx.moveTo(r[0][0], r[0][1]); for (const p of r) ctx.lineTo(p[0], p[1]); }
      ctx.strokeStyle = 'rgba(27,27,47,.16)'; ctx.lineWidth = 1.25; ctx.stroke();
      ctx.strokeStyle = C.coatEdge; ctx.lineWidth = .9; ctx.stroke();
      ctx.strokeStyle = pattern(); ctx.lineWidth = .7; ctx.stroke();
    }
    ctx.restore();
    ctx.beginPath(); path(ctx);
    ctx.lineWidth = LW * 1.15; ctx.strokeStyle = OUTLINE; ctx.lineJoin = 'round'; ctx.stroke();
  }
  // rayures verticales arrondies (relief) placées pseudo-aléatoirement
  function capsules(c, bb, seed) {
    c.fillStyle = 'rgba(27,27,47,.16)';
    const gx = 1.7, gy = 2.3;
    c.beginPath();
    for (let i = Math.floor(bb.x0 / gx) - 1, n = 0; i * gx < bb.x1 + 1; i++) {
      for (let j = Math.floor(bb.y0 / gy) - 1; j * gy < bb.y1 + 1; j++, n++) {
        const a = hash(i + seed * 31, j), b = hash(j + seed * 17, i + 7);
        if (a < .25) continue;
        const x = i * gx + b * gx * .7, y = j * gy + (i % 2) * gy * .5 + a * .6, hh = .7 + hash(i, j + seed) * 1.3;
        rrect(c, x, y, .4, hh, .2);
      }
    }
    c.fill();
  }
}
function bounds(P) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [x, y] of P) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return { x0, x1, y0, y1 };
}
// Morceaux du contour dont la normale sortante (côté vide) pointe vers le haut
function upRuns(P, flip) {
  const n = P.length, A = signedArea(P), sgn = (A > 0 ? 1 : -1) * (flip ? -1 : 1);
  const up = [];
  for (let i = 0; i < n; i++) {
    const [x1, y1] = P[i], [x2, y2] = P[(i + 1) % n], dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1;
    up.push((-dx * sgn) / L > .42); // normale sortante = (dy, -dx)·sgn ; on regarde sa composante y
  }
  const runs = [];
  let start = up.findIndex(u => !u);
  if (start < 0) return [[...P, P[0]]];
  for (let k = 1, cur = null; k <= n; k++) {
    const i = (start + k) % n;
    if (up[i]) { if (!cur) { cur = [P[i]]; runs.push(cur); } cur.push(P[(i + 1) % n]); }
    else cur = null;
  }
  return runs;
}

// ---------- Obstacles mobiles (bascules, caisses, bumpers, hélices) — repère MONDE ----------
// pose = { x, y, a } du corps physique (sinon position de la map) ; fx = { pulse, w }
export function drawObject(ctx, o, theme, pose, fx) {
  const x = pose ? pose.x : o.x, y = pose ? pose.y : o.y, a = pose ? pose.a : (o.a || 0);
  const pulse = fx ? fx.pulse || 0 : 0;
  ctx.save(); ctx.translate(x, y); ctx.rotate(a);
  switch (o.type) {
    case 'seesaw': {
      const hw = o.w / 2, t = SEESAW_T;
      outlined(ctx, '#b0643a', LW, c => rrect(c, -hw, -t / 2, o.w, t, t / 2));
      ctx.fillStyle = 'rgba(255,255,255,.28)'; ctx.beginPath(); rrect(ctx, -hw + .2, t / 2 - .11, o.w - .4, .06, .03); ctx.fill();
      ctx.strokeStyle = 'rgba(27,27,47,.28)'; ctx.lineWidth = .05; ctx.beginPath();
      for (let k = -hw + 1; k < hw - .5; k += 1.1) { ctx.moveTo(k, -t / 2 + .07); ctx.lineTo(k, t / 2 - .07); }
      ctx.stroke();
      ctx.rotate(-a);
      outlined(ctx, '#3d4350', LW * .8, c => c.arc(0, 0, .2, 0, TAU));
      outlined(ctx, '#8a90a2', 0, c => c.arc(-.04, .04, .07, 0, TAU));
      break;
    }
    case 'box': {
      const hw = o.w / 2, hh = o.h / 2, r = Math.min(.12, hw * .3);
      outlined(ctx, '#e09a4f', LW, c => rrect(c, -hw, -hh, o.w, o.h, r));
      const k = Math.min(.17, hw * .3);
      ctx.strokeStyle = '#a8602a'; ctx.lineWidth = .07; ctx.lineJoin = 'round';
      ctx.beginPath(); rrect(ctx, -hw + k, -hh + k, o.w - 2 * k, o.h - 2 * k, .05); ctx.stroke();
      ctx.lineWidth = .11; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(-hw + k * 1.4, -hh + k * 1.4); ctx.lineTo(hw - k * 1.4, hh - k * 1.4); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.beginPath(); rrect(ctx, -hw + .1, hh - .13, o.w - .2, .06, .03); ctx.fill();
      break;
    }
    case 'bumper': {
      const r = o.w / 2, sc = 1 + pulse * .22;
      if (pulse > 0) { ctx.strokeStyle = `rgba(255,255,255,${pulse * .8})`; ctx.lineWidth = .08; ctx.beginPath(); ctx.arc(0, 0, r * (1.15 + (1 - pulse) * .7), 0, TAU); ctx.stroke(); }
      ctx.scale(sc, sc);
      outlined(ctx, '#ff5d8f', LW, c => c.arc(0, 0, r, 0, TAU));
      outlined(ctx, pulse > .3 ? '#ffe066' : '#ffc2dc', 0, c => c.arc(0, 0, r * .62, 0, TAU));
      outlined(ctx, '#fff', 0, c => c.arc(0, 0, r * .3, 0, TAU));
      ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.beginPath(); ctx.arc(-r * .35, r * .38, r * .12, 0, TAU); ctx.fill();
      break;
    }
    case 'spinner': {
      if (pose && fx && fx.w) {
        ctx.save(); ctx.globalAlpha = .18;
        for (let k = 1; k <= 2; k++) { ctx.save(); ctx.rotate(-fx.w * .04 * k); ctx.fillStyle = '#7be0ff'; ctx.beginPath(); rrect(ctx, -o.w / 2, -.2, o.w, .4, .2); ctx.fill(); ctx.restore(); }
        ctx.restore();
      }
      outlined(ctx, '#7be0ff', LW, c => rrect(c, -o.w / 2, -.2, o.w, .4, .2));
      ctx.fillStyle = 'rgba(27,27,47,.25)';
      for (let k = -o.w / 2 + .35; k < o.w / 2 - .2; k += .7) ctx.fillRect(k, -.2, .25, .4);
      outlined(ctx, '#ffd23f', LW * .7, c => c.arc(0, 0, .24, 0, TAU));
      break;
    }
  }
  ctx.restore();
}

// ---------- Voiture ----------
// p = { x, y, a, face, wheels:[{x,y,a}×2] } ; ex = { mood, blink, hx, hy (ressort de la tête), sq (écrasement), speed, t, scarf }
// mood : null | 'go' (accélère) | 'scared' | 'happy' | 'ko' | 'wet'
export function drawCar(ctx, teamId, p, ex = {}) {
  const { col, dark } = team(teamId), f = p.face, t = ex.t || 0;
  ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.scale(f, 1);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  // écharpe qui flotte derrière le pilote
  const sp = clamp((ex.speed || 0) / 8, 0, 1);
  {
    const x0 = CAR.head.x - .12, y0 = CAR.head.y - .22, L = .32 + sp * .5;
    const pts = [];
    for (let k = 0; k <= 4; k++) { const u = k / 4; pts.push([x0 - u * L, y0 + .02 - u * (.18 - sp * .12) + Math.sin(t * (10 + sp * 12) - u * 5) * .06 * u * (.4 + sp)]); }
    const stroke = (c, w) => { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); pts.forEach(([a, b], i) => i ? ctx.lineTo(a, b) : ctx.moveTo(a, b)); ctx.stroke(); };
    stroke(OUTLINE, .14 + LWC * .8); stroke('#fff', .14);
    ctx.fillStyle = col; const e = pts[pts.length - 1]; ctx.beginPath(); ctx.arc(e[0], e[1], .055, 0, TAU); ctx.fill();
  }
  // pilote : buste + bras + volant
  const T = CAR.torso;
  outlined(ctx, dark, LWC * .8, c => rrect(c, T.x - T.hw - .02, T.y - T.hh - .1, T.hw * 2 + .04, T.hh * 2 + .12, .12));
  outlined(ctx, '#3d4350', LWC * .6, c => c.ellipse(.06, .38, .05, .13, -.3, 0, TAU));
  ctx.strokeStyle = OUTLINE; ctx.lineWidth = .1 + LWC * .9; ctx.beginPath(); ctx.moveTo(T.x + .02, T.y + .08); ctx.lineTo(.04, .4); ctx.stroke();
  ctx.strokeStyle = COLORS.skin; ctx.lineWidth = .1; ctx.stroke();
  // tête (ressort + écrasement « boing »)
  drawHead(ctx, col, dark, CAR.head.x + (ex.hx || 0), CAR.head.y + (ex.hy || 0), ex);
  // carrosserie
  const body = c => {
    c.moveTo(-1, -.2); c.lineTo(.88, -.2);
    c.quadraticCurveTo(1.09, -.2, 1.09, -.04); c.quadraticCurveTo(1.09, .12, .93, .15);
    c.quadraticCurveTo(.62, .21, .3, .22); c.lineTo(.08, .22);
    c.quadraticCurveTo(-.2, .1, -.5, .23); c.lineTo(-.72, .26);
    c.quadraticCurveTo(-1.04, .29, -1.07, .08); c.quadraticCurveTo(-1.09, -.2, -1, -.2); c.closePath();
  };
  // pot d'échappement
  outlined(ctx, '#8a90a2', LWC * .7, c => rrect(c, -1.2, -.17, .24, .1, .05));
  ctx.beginPath(); body(ctx); ctx.fillStyle = col; ctx.fill();
  ctx.save(); ctx.clip();
  ctx.fillStyle = dark; ctx.fillRect(-1.2, -.3, 2.4, .17);                       // bas de caisse
  ctx.fillStyle = COLORS.yellow; ctx.fillRect(-1.2, .0, 2.4, .075);              // liseré jaune
  ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.beginPath(); ctx.ellipse(.6, .17, .3, .035, -.08, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.ellipse(-.82, .2, .14, .03, .1, 0, TAU); ctx.fill();
  ctx.restore();
  ctx.beginPath(); body(ctx); ctx.lineWidth = LWC; ctx.strokeStyle = OUTLINE; ctx.stroke();
  // pare-brise
  outlined(ctx, 'rgba(201,242,255,.9)', LWC * .6, c => { c.moveTo(.08, .21); c.lineTo(.2, .47); c.lineTo(.27, .47); c.lineTo(.2, .21); c.closePath(); });
  // phare + feu arrière
  outlined(ctx, '#fff6b0', LWC * .5, c => c.ellipse(1.01, .04, .055, .075, 0, 0, TAU));
  outlined(ctx, '#ff9a3c', LWC * .4, c => rrect(c, -1.07, .06, .07, .1, .03));
  ctx.restore();
  // roues (dans le repère du monde : la suspension se voit)
  for (const w of p.wheels) drawWheel(ctx, w, col, dark);
}
function drawWheel(ctx, w, col, dark) {
  const R = CAR.wheelR;
  ctx.save(); ctx.translate(w.x, w.y); ctx.rotate(w.a);
  outlined(ctx, '#2c313b', LWC, c => c.arc(0, 0, R, 0, TAU));
  ctx.strokeStyle = '#4a5162'; ctx.lineWidth = .05; ctx.beginPath();
  for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; ctx.moveTo(Math.cos(a) * R * .72, Math.sin(a) * R * .72); ctx.lineTo(Math.cos(a) * R * .9, Math.sin(a) * R * .9); }
  ctx.stroke();
  outlined(ctx, col, LWC * .55, c => c.arc(0, 0, R * .5, 0, TAU));
  ctx.fillStyle = dark; for (let k = 0; k < 3; k++) { const a = k / 3 * TAU; ctx.beginPath(); ctx.arc(Math.cos(a) * R * .28, Math.sin(a) * R * .28, .035, 0, TAU); ctx.fill(); }
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, 0, .04, 0, TAU); ctx.fill();
  ctx.restore();
}
function drawHead(ctx, col, dark, hx, hy, ex) {
  const r = CAR.head.r + .02, mood = ex.mood || null, sq = ex.sq || 0;
  ctx.save(); ctx.translate(hx, hy);
  if (sq) ctx.scale(1 + sq * .35, 1 - sq * .35);
  // casque
  outlined(ctx, col, LWC, c => c.arc(0, 0, r, 0, TAU));
  // visage (fenêtre du casque côté avant)
  ctx.save(); ctx.beginPath(); ctx.arc(0, 0, r - LWC * .45, 0, TAU); ctx.clip();
  ctx.fillStyle = COLORS.skin; ctx.beginPath(); ctx.ellipse(.12, -.03, .21, .19, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = OUTLINE; ctx.lineWidth = .045; ctx.stroke();
  ctx.fillStyle = mood === 'happy' || mood === 'scared' ? '#ffb3b3' : 'rgba(0,0,0,0)';
  if (mood === 'happy') { ctx.globalAlpha = .7; ctx.beginPath(); ctx.arc(.25, -.1, .045, 0, TAU); ctx.fill(); ctx.globalAlpha = 1; }
  ctx.restore();
  // bande + reflet du casque
  ctx.strokeStyle = '#fff'; ctx.lineWidth = .06; ctx.beginPath(); ctx.arc(0, 0, r * .72, Math.PI * .55, Math.PI * .95); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.beginPath(); ctx.ellipse(-.1, .16, .06, .035, .5, 0, TAU); ctx.fill();
  ctx.fillStyle = dark; ctx.beginPath(); ctx.arc(-r * .55, -r * .45, .05, 0, TAU); ctx.fill();
  // expressions
  const e1 = .06, e2 = .18, ey = .0;
  ctx.strokeStyle = OUTLINE; ctx.fillStyle = OUTLINE; ctx.lineCap = 'round';
  if (mood === 'happy') {
    ctx.lineWidth = .04;
    for (const x of [e1, e2]) { ctx.beginPath(); ctx.arc(x, ey - .03, .04, Math.PI * .15, Math.PI * .85); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(.06, -.09); ctx.quadraticCurveTo(.15, -.2, .25, -.09); ctx.closePath(); ctx.fill();
  } else if (mood === 'ko') {
    ctx.lineWidth = .035;
    for (const x of [e1, e2]) { ctx.beginPath(); ctx.moveTo(x - .035, ey - .035); ctx.lineTo(x + .035, ey + .035); ctx.moveTo(x - .035, ey + .035); ctx.lineTo(x + .035, ey - .035); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(.05, -.12); ctx.quadraticCurveTo(.1, -.08, .14, -.12); ctx.quadraticCurveTo(.19, -.16, .24, -.12); ctx.stroke();
  } else if (mood === 'scared' || mood === 'wet') {
    for (const [x, rr] of [[e1, .05], [e2, .045]]) {
      outlined(ctx, '#fff', .025, c => c.ellipse(x, ey + .01, rr, rr * 1.25, 0, 0, TAU));
      ctx.fillStyle = OUTLINE; ctx.beginPath(); ctx.arc(x + .01, ey + .01, .018, 0, TAU); ctx.fill();
    }
    outlined(ctx, OUTLINE, 0, c => c.ellipse(.15, -.12, .035, .045, 0, 0, TAU));
    if (mood === 'scared') { ctx.fillStyle = '#7be0ff'; ctx.beginPath(); ctx.ellipse(-.06, .12, .03, .045, 0, 0, TAU); ctx.fill(); }
  } else {
    if (ex.blink) { ctx.lineWidth = .035; for (const x of [e1, e2]) { ctx.beginPath(); ctx.moveTo(x - .03, ey); ctx.lineTo(x + .03, ey); ctx.stroke(); } }
    else for (const x of [e1, e2]) { ctx.beginPath(); ctx.ellipse(x, ey, .028, .042, 0, 0, TAU); ctx.fill(); }
    if (mood === 'go') { // sourcils froncés + dents serrées
      ctx.lineWidth = .03; ctx.beginPath(); ctx.moveTo(e1 - .04, ey + .08); ctx.lineTo(e1 + .03, ey + .055); ctx.moveTo(e2 - .03, ey + .055); ctx.lineTo(e2 + .04, ey + .08); ctx.stroke();
      outlined(ctx, '#fff', .025, c => rrect(c, .07, -.14, .14, .055, .025));
    } else { ctx.lineWidth = .03; ctx.beginPath(); ctx.arc(.15, -.07, .05, Math.PI * .25, Math.PI * .75); ctx.stroke(); }
  }
  ctx.restore();
}
// Étoiles qui tournent autour de la tête (repère monde)
export function drawDizzy(ctx, x, y, t, k = 1) {
  for (let i = 0; i < 3; i++) {
    const a = t * 5 + i * TAU / 3, sx = x + Math.cos(a) * .45, sy = y + .38 + Math.sin(a) * .13;
    ctx.globalAlpha = k * (Math.sin(a) < 0 ? .7 : 1);
    star(ctx, sx, sy, .12); ctx.fillStyle = COLORS.yellow; ctx.fill(); ctx.lineWidth = .035; ctx.strokeStyle = OUTLINE; ctx.lineJoin = 'round'; ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

// ---------- Boutons (repère ÉCRAN, px) ----------
// Rouge en bas à gauche, bleu en bas à droite ; pour chacun : extérieur = reculer, intérieur = avancer.
export function buttonLayout(w, h) {
  const R = clamp(Math.min(h * .1, w * .058), 26, 62);
  const m = Math.max(8, Math.min(w, h) * .025);
  const cy = h - R - m - R * .1 - SAFE.b * .6;
  const gap = R * 2.35;
  const xl = SAFE.l + m + R, xr = w - SAFE.r - m - R;
  return {
    R,
    red: { back: { x: xl, y: cy, dir: -1 }, fwd: { x: xl + gap, y: cy, dir: 1 } },
    blue: { back: { x: xr, y: cy, dir: 1 }, fwd: { x: xr - gap, y: cy, dir: -1 } },
  };
}
// state = { red: {fwd, back}, blue: {...} } (appuyés) ; k = { red: {fwd: 0..1, back}, ... } animation d'enfoncement
export function drawButtons(ctx, w, h, k, { pulse = 0, labels = 0, font = 'system-ui' } = {}) {
  const L = buttonLayout(w, h), R = L.R, depth = Math.max(4, R * .14);
  for (const id of ['red', 'blue']) {
    const { col, dark } = team(id);
    for (const which of ['back', 'fwd']) {
      const b = L[id][which], p = k[id][which] || 0;
      const y = b.y + p * depth * .8;
      ctx.save();
      // socle
      ctx.fillStyle = OUTLINE; ctx.beginPath(); ctx.arc(b.x, b.y + depth, R + 2, 0, TAU); ctx.fill();
      ctx.fillStyle = dark; ctx.beginPath(); ctx.arc(b.x, b.y + depth, R - 2, 0, TAU); ctx.fill();
      // face
      if (p > .05) { ctx.fillStyle = `rgba(255,255,255,${.35 * p})`; ctx.beginPath(); ctx.arc(b.x, y, R + 6 + p * 4, 0, TAU); ctx.fill(); }
      ctx.fillStyle = OUTLINE; ctx.beginPath(); ctx.arc(b.x, y, R + 2, 0, TAU); ctx.fill();
      ctx.fillStyle = p > .5 ? RD.shade(col, .12) : col; ctx.beginPath(); ctx.arc(b.x, y, R - 2.5, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.4)'; ctx.lineWidth = Math.max(2, R * .09); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(b.x, y, R * .72, Math.PI * 1.1, Math.PI * 1.45); ctx.stroke();
      // chevron
      const c = R * .3, d = b.dir;
      ctx.strokeStyle = OUTLINE; ctx.lineWidth = R * .22; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(b.x - d * c * .55, y - c); ctx.lineTo(b.x + d * c * .6, y); ctx.lineTo(b.x - d * c * .55, y + c); ctx.stroke();
      if (pulse > 0 && !k[id].used) {
        const q = (pulse * 1.4 + (which === 'fwd' ? .5 : 0)) % 1;
        ctx.strokeStyle = `rgba(255,255,255,${.7 * (1 - q)})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(b.x, y, R + 4 + q * R * .5, 0, TAU); ctx.stroke();
      }
      if (labels > 0 && !k[id].used) {
        const txt = which === 'fwd' ? 'AVANCE' : 'RECULE', fs = Math.max(10, R * .3);
        ctx.globalAlpha = labels; ctx.font = `900 ${fs}px ${font}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.lineWidth = fs * .32; ctx.strokeStyle = OUTLINE; ctx.strokeText(txt, b.x, b.y - R - fs * .9);
        ctx.fillStyle = '#fff'; ctx.fillText(txt, b.x, b.y - R - fs * .9);
      }
      ctx.restore();
    }
  }
}

// ---------- Aperçu statique d'une map (éditeur) ----------
export function drawMapPreview(ctx, map, theme, v, w, h, t) {
  RD.drawBackground(ctx, theme, w, h, t, h);
  ctx.save(); worldTransform(ctx, v);
  drawArena(ctx, map, theme, v);
  for (const o of map.objects) if (['seesaw', 'box', 'bumper', 'spinner'].includes(o.type)) drawObject(ctx, o, theme, null);
  for (const o of map.objects) {
    if (o.type !== 'car1' && o.type !== 'car2') continue;
    const f = o.type === 'car1' ? 1 : -1, a = o.a || 0, ca = Math.cos(a), sa = Math.sin(a);
    const wheels = [-1, 1].map(sd => { const lx = sd * f * CAR.wheelX, ly = CAR.wheelY; return { x: o.x + lx * ca - ly * sa, y: o.y + lx * sa + ly * ca, a: 0 }; });
    drawCar(ctx, o.type === 'car1' ? 'red' : 'blue', { x: o.x, y: o.y, a, face: f, wheels }, { t });
  }
  ctx.restore();
  const wy = v.toScreen(0, +map.water || 0)[1];
  RD.drawWater(ctx, theme, 0, wy, w, h - wy + 2, t, v.s);
}
