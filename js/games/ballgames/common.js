// Ballgames : éléments partagés par le jeu et l'éditeur (vue, types d'objets, dessin).
import * as TH from '../../core/themes.js';
import * as RD from '../../core/render.js';
import { HALF, WORLD_W, BALLS, GOALS, OUTFIT, DEFAULT_BALL, TYPES, goalGeom, FEET, seesawStand } from './defs.js';
export { HALF, WORLD_W, CEIL, FEET, BALLS, GOALS, OUTFIT, DEFAULT_BALL, GRAVITIES, TYPES, goalGeom } from './defs.js';

export const OUTLINE = TH.OUTLINE || '#1b1b2f';
export const COLORS = { red: '#ff5a4f', redDark: '#d23a32', blue: '#22b3f5', blueDark: '#0f86c2', skin: '#ffe2bf', ...(TH.COLORS || {}) };
export const GROUND = 0.8;          // le sol est à 80 % de la hauteur d'écran
export const VIEW_TOP = 9.3;        // hauteur de ciel minimale visible (m)
export const LW = 0.1;              // épaisseur des contours (mètres)

// Marges "sûres" (encoche, Dynamic Island, coins arrondis) en px, dans le repère paysage du jeu
const SAFE = { l: 0, r: 0 };
export function setSafe(l, r) { SAFE.l = l || 0; SAFE.r = r || 0; }

// Vue : tout le terrain (26 m, buts compris) tient en largeur ET en hauteur, quel que soit le ratio.
export function makeView(w, h) {
  const l = SAFE.l, r = SAFE.r, aw = Math.max(50, w - l - r);
  const gy = h * GROUND;
  let s = aw / WORLD_W;
  if (gy / s < VIEW_TOP) s = gy / VIEW_TOP;
  const cx = l + aw / 2;
  return {
    s, top: gy / s, cx, gy, w, h,
    left: -cx / s, right: (w - cx) / s,
    toScreen: (x, y) => [cx + x * s, gy - y * s],
    toWorld: (sx, sy) => [(sx - cx) / s, (gy - sy) / s],
  };
}

// ---------- Petits outils de dessin ----------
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
const seg = (ctx, x1, y1, x2, y2, col, wdt = .16) => {
  ctx.lineCap = 'round';
  ctx.strokeStyle = OUTLINE; ctx.lineWidth = wdt + LW * 1.4; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  ctx.strokeStyle = col; ctx.lineWidth = wdt; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
};
const teamCol = side => side < 0 ? COLORS.blue : COLORS.red;
const teamDark = side => side < 0 ? COLORS.blueDark : COLORS.redDark;

// ---------- Fond + sol (coordonnées écran) ----------
export function drawField(ctx, theme, v, w, h, t) {
  const gy = v.gy;
  if (RD.drawBackground) RD.drawBackground(ctx, theme, w, h, t, gy);
  else { const g = ctx.createLinearGradient(0, 0, 0, gy); g.addColorStop(0, theme.sky[0]); g.addColorStop(1, theme.sky[1]); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); }
  if (RD.drawGround) RD.drawGround(ctx, theme, 0, gy, w, h - gy, v.s);
  else {
    ctx.fillStyle = theme.ground; ctx.fillRect(0, gy, w, h - gy);
    ctx.fillStyle = theme.groundEdge; ctx.fillRect(0, gy, w, Math.max(3, v.s * .14));
  }
  // au-delà des murs (écrans très larges/hauts) : zone hors-jeu assombrie
  const [lx] = v.toScreen(-HALF, 0), [rx] = v.toScreen(HALF, 0);
  ctx.fillStyle = 'rgba(27,27,47,.18)';
  if (lx > 1) ctx.fillRect(0, 0, lx, h);
  if (rx < w - 1) ctx.fillRect(rx, 0, w - rx, h);
}

// Passe la transformation "monde" : 1 unité = 1 mètre, y vers le haut.
export function worldTransform(ctx, v) {
  ctx.translate(v.cx, v.gy); ctx.scale(v.s, -v.s);
}

// ---------- Buts ----------
// fx (optionnel) = { ripple: 0..1, t, bx, by } : le filet ondule quand le ballon rentre
export function drawGoal(ctx, o, style, side, theme, fx) {
  const g = goalGeom(o, style, side), col = teamCol(side), dark = teamDark(side);
  const rip = fx ? fx.ripple || 0 : 0, t = fx ? fx.t || 0 : 0;
  const wob = (x, y) => rip ? [x + Math.sin(y * 7 + t * 30) * .09 * rip * side, y + Math.sin(x * 9 + t * 24) * .05 * rip] : [x, y];
  ctx.save();
  if (g.net && style !== 'hoop') {
    const poly = g.net;
    ctx.save();
    ctx.beginPath(); poly.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath();
    ctx.fillStyle = 'rgba(255,255,255,.22)'; ctx.fill();
    ctx.lineWidth = .04; ctx.strokeStyle = 'rgba(27,27,47,.25)'; ctx.stroke(); ctx.clip();
    const xs = poly.map(p => p[0]), ys = poly.map(p => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const st = style === 'hoop' ? .22 : .3;
    const netPath = () => {
      for (let x = x0; x <= x1 + 1e-6; x += st) for (let y = y0; y < y1; y += .25) { const [a, b] = wob(x, y), [c, d] = wob(x, Math.min(y1, y + .25)); ctx.moveTo(a, b); ctx.lineTo(c, d); }
      for (let y = y0; y <= y1 + 1e-6; y += st) for (let x = x0; x < x1; x += .25) { const [a, b] = wob(x, y), [c, d] = wob(Math.min(x1, x + .25), y); ctx.moveTo(a, b); ctx.lineTo(c, d); }
    };
    ctx.beginPath(); netPath();
    ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(27,27,47,.22)'; ctx.lineWidth = .11; ctx.stroke(); // ombre des mailles (fonds clairs)
    ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = .06; ctx.stroke();
    ctx.restore();
  }
  if (g.base) { // socle / rampe
    outlined(ctx, style === 'posts' ? dark : (theme.platform || '#8a8fb8'), LW, c => { g.base.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath(); });
    ctx.save(); ctx.beginPath(); g.base.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); ctx.clip();
    ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.lineWidth = .12; ctx.beginPath();
    const bx0 = Math.min(...g.base.map(p => p[0])), bx1 = Math.max(...g.base.map(p => p[0])), by = Math.min(...g.base.map(p => p[1]));
    for (let x = bx0 - 2; x < bx1; x += .5) { ctx.moveTo(x, by); ctx.lineTo(x + 2, by + 2); }
    ctx.stroke(); ctx.restore();
  }
  if (style === 'hoop') {
    const [rx, ry] = g.rim, [bx] = g.rimLine;
    // poteau + bras
    seg(ctx, ...g.solids[1], '#5c6b7e', .2);
    seg(ctx, ...g.deco[0], '#5c6b7e', .16);
    // panneau
    const [px, py1, , py2] = g.solids[0];
    outlined(ctx, '#fff', LW, c => rrect(c, px - .14, py1, .28, py2 - py1, .06));
    ctx.fillStyle = col; ctx.fillRect(px - .06, ry + .12, .12, .7);
    // filet (lignes qui pendent)
    ctx.save(); ctx.lineCap = 'round'; ctx.beginPath();
    const n = 5;
    for (let i = 0; i <= n; i++) {
      const xa = bx + (rx - bx) * i / n, xb = bx + (rx - bx) * (.12 + i / n * .76) + (rip ? Math.sin(t * 28 + i) * .1 * rip : 0);
      ctx.moveTo(xa, ry); ctx.lineTo(xb, ry - .8 - rip * .15);
    }
    for (let k = 1; k <= 3; k++) {
      const f = k / 3.4, dy = -k * .26 - rip * .05 * k;
      ctx.moveTo(bx + (rx - bx) * .12 * f, ry + dy); ctx.lineTo(rx - (rx - bx) * .12 * f, ry + dy);
    }
    ctx.strokeStyle = 'rgba(27,27,47,.3)'; ctx.lineWidth = .12; ctx.stroke();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = .07; ctx.stroke(); ctx.restore();
    seg(ctx, bx, ry, rx, ry, col, .13);
    outlined(ctx, col, LW * .8, c => c.arc(rx, ry, .1, 0, 7));
  } else {
    for (const s of g.deco) seg(ctx, ...s, col, .1);
    for (const s of g.solids) seg(ctx, ...s, col, .17);
    if (style === 'cage' || style === 'beach') { // petite base au sol
      const bot = o.y - o.h / 2;
      seg(ctx, g.solids[0][0], bot, g.deco[0][0], bot, dark, .08);
    }
  }
  ctx.restore();
}

// ---------- Obstacles ----------
// pose = { x, y, a } (corps physique) | fx = { pulse 0..1, t }
export function drawObject(ctx, o, theme, pose, fx) {
  const x = pose ? pose.x : o.x, y = pose ? pose.y : o.y, a = pose ? pose.a : (o.a || 0);
  const pulse = fx ? fx.pulse || 0 : 0, t = fx ? fx.t || 0 : 0;
  if (o.type === 'seesaw') { // pied fixe
    const st = seesawStand(o);
    outlined(ctx, '#5c6b7e', LW, c => { st.forEach(([px, py], i) => i ? c.lineTo(o.x + px, o.y + py) : c.moveTo(o.x + px, o.y + py)); c.closePath(); });
    ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.beginPath(); ctx.moveTo(o.x, o.y + st[0][1] - .05); ctx.lineTo(o.x + st[1][0] * .5, o.y - .9); ctx.lineTo(o.x, o.y - .9); ctx.closePath(); ctx.fill();
  }
  ctx.save(); ctx.translate(x, y); ctx.rotate(a);
  switch (o.type) {
    case 'box': {
      const pf = theme.platform || theme.groundEdge, pe = theme.platformEdge && theme.platformEdge !== OUTLINE ? theme.platformEdge : 'rgba(27,27,47,.3)';
      outlined(ctx, pf, LW, c => rrect(c, -o.w / 2, -o.h / 2, o.w, o.h, Math.min(.14, o.h * .3)));
      if (o.h > .25) { ctx.fillStyle = pe; ctx.beginPath(); rrect(ctx, -o.w / 2 + .06, -o.h / 2 + .06, o.w - .12, Math.min(.16, o.h * .3), .05); ctx.fill(); }
      ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.beginPath(); rrect(ctx, -o.w / 2 + .1, o.h / 2 - .16, o.w - .2, .07, .035); ctx.fill();
      break;
    }
    case 'ramp': {
      outlined(ctx, theme.accent, LW, c => { c.moveTo(-o.w / 2, -o.h / 2); c.lineTo(o.w / 2, -o.h / 2); c.lineTo(o.w / 2, o.h / 2); c.closePath(); });
      ctx.save(); ctx.beginPath(); ctx.moveTo(-o.w / 2, -o.h / 2); ctx.lineTo(o.w / 2, -o.h / 2); ctx.lineTo(o.w / 2, o.h / 2); ctx.closePath(); ctx.clip();
      ctx.strokeStyle = 'rgba(27,27,47,.18)'; ctx.lineWidth = .12; ctx.beginPath();
      for (let k = -o.w; k < o.w; k += .45) { ctx.moveTo(k, -o.h / 2); ctx.lineTo(k + o.h, o.h / 2); }
      ctx.stroke(); ctx.restore();
      break;
    }
    case 'bumper': {
      const r = o.w / 2, sc = 1 + pulse * .22;
      if (pulse > 0) { ctx.strokeStyle = `rgba(255,255,255,${pulse * .8})`; ctx.lineWidth = .08; ctx.beginPath(); ctx.arc(0, 0, r * (1.15 + (1 - pulse) * .7), 0, 7); ctx.stroke(); }
      ctx.scale(sc, sc);
      outlined(ctx, '#ff5d8f', LW, c => c.arc(0, 0, r, 0, 7));
      outlined(ctx, pulse > .3 ? '#ffe066' : '#ffc2dc', 0, c => c.arc(0, 0, r * .62, 0, 7));
      outlined(ctx, '#fff', 0, c => c.arc(0, 0, r * .3, 0, 7));
      ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.beginPath(); ctx.arc(-r * .35, r * .38, r * .12, 0, 7); ctx.fill();
      break;
    }
    case 'tramp': {
      const dip = pulse * .3 * Math.sin(pulse * Math.PI * 2.5), hw = o.w / 2;
      seg(ctx, -hw + .3, -.05, -hw + .1, -.58, '#5c6b7e', .09); seg(ctx, hw - .3, -.05, hw - .1, -.58, '#5c6b7e', .09);
      outlined(ctx, '#5c6b7e', LW * .8, c => rrect(c, -hw + .05, -.12, o.w - .1, .1, .05));
      const mat = c => { c.moveTo(-hw, -.04); c.quadraticCurveTo(0, -.04 - dip * 2, hw, -.04); c.lineTo(hw, .19); c.quadraticCurveTo(0, .19 - dip * 2, -hw, .19); c.closePath(); };
      outlined(ctx, '#3ee08f', LW, mat);
      ctx.save(); ctx.beginPath(); mat(ctx); ctx.clip();
      ctx.fillStyle = '#b6ffd8'; ctx.fillRect(-hw, .1 - dip * 2, o.w, .06);
      ctx.fillStyle = 'rgba(27,27,47,.15)'; for (let x = -hw + .2; x < hw; x += .5) ctx.fillRect(x, -1, .16, 2);
      ctx.restore();
      break;
    }
    case 'seesaw': {
      outlined(ctx, '#c97a3a', LW, c => rrect(c, -o.w / 2, -.2, o.w, .4, .16));
      ctx.strokeStyle = 'rgba(27,27,47,.25)'; ctx.lineWidth = .05; ctx.beginPath();
      for (let k = -o.w / 2 + .8; k < o.w / 2 - .4; k += .9) { ctx.moveTo(k, -.12); ctx.lineTo(k, .12); }
      ctx.stroke();
      outlined(ctx, '#3d4350', LW * .6, c => c.arc(0, 0, .1, 0, 7));
      break;
    }
    case 'spinner': {
      if (pose && fx && fx.w) { // traînée de rotation
        ctx.save(); ctx.globalAlpha = .18;
        for (let k = 1; k <= 2; k++) { ctx.save(); ctx.rotate(-fx.w * .03 * k); ctx.fillStyle = '#7be0ff'; ctx.beginPath(); rrect(ctx, -o.w / 2, -.17, o.w, .34, .17); ctx.fill(); ctx.restore(); }
        ctx.restore();
      }
      outlined(ctx, '#7be0ff', LW, c => rrect(c, -o.w / 2, -.17, o.w, .34, .17));
      ctx.fillStyle = 'rgba(27,27,47,.25)';
      for (let k = -o.w / 2 + .35; k < o.w / 2 - .2; k += .7) ctx.fillRect(k, -.17, .25, .34);
      outlined(ctx, '#ffd23f', LW * .7, c => c.arc(0, 0, .2, 0, 7));
      break;
    }
  }
  ctx.restore();
}

// ---------- Ballon ----------
// sq = { k: 0..1, a: direction de l'écrasement } (impact)
export function drawBall(ctx, kind, x, y, a, sq) {
  const b = BALLS[kind] || BALLS.soccer;
  ctx.save(); ctx.translate(x, y);
  if (sq && sq.k > 0) { ctx.rotate(sq.a); ctx.scale(1 - .22 * sq.k, 1 + .14 * sq.k); ctx.rotate(-sq.a); }
  ctx.rotate(a);
  if (b.ellipse) {
    const [rx, ry] = b.ellipse;
    outlined(ctx, b.fill, LW, c => c.ellipse(0, 0, rx, ry, 0, 0, 7));
    ctx.fillStyle = 'rgba(255,255,255,.9)';
    ctx.beginPath(); rrect(ctx, -rx * .82, -.04, .12, .08, .03); ctx.fill(); ctx.beginPath(); rrect(ctx, rx * .82 - .12, -.04, .12, .08, .03); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = .06;
    ctx.beginPath(); ctx.moveTo(-.22, 0); ctx.lineTo(.22, 0); for (let i = -2; i <= 2; i++) { ctx.moveTo(i * .09, -.08); ctx.lineTo(i * .09, .08); } ctx.stroke();
  } else {
    const r = b.r;
    outlined(ctx, b.fill, LW, c => c.arc(0, 0, r, 0, 7));
    ctx.save(); ctx.beginPath(); ctx.arc(0, 0, r - LW / 2, 0, 7); ctx.clip();
    ctx.strokeStyle = OUTLINE; ctx.lineWidth = LW * .8; ctx.fillStyle = OUTLINE;
    if (kind === 'soccer' || kind === 'giant') {
      if (kind === 'giant') { ctx.fillStyle = '#ff5d9e'; ctx.strokeStyle = OUTLINE; }
      const p = r * .42; ctx.beginPath();
      for (let i = 0; i < 5; i++) { const t = i * 1.2566 - 1.5708; ctx.lineTo(Math.cos(t) * p, Math.sin(t) * p); } ctx.closePath(); ctx.fill();
      for (let i = 0; i < 5; i++) {
        const t = i * 1.2566 - 1.5708; ctx.beginPath(); ctx.moveTo(Math.cos(t) * p, Math.sin(t) * p); ctx.lineTo(Math.cos(t) * r, Math.sin(t) * r); ctx.stroke();
        ctx.beginPath(); ctx.arc(Math.cos(t + .63) * r * 1.02, Math.sin(t + .63) * r * 1.02, r * .3, 0, 7); ctx.fill();
      }
    } else if (kind === 'basket') {
      ctx.beginPath(); ctx.moveTo(-r, 0); ctx.lineTo(r, 0); ctx.moveTo(0, -r); ctx.lineTo(0, r);
      ctx.moveTo(-r * .55, -r); ctx.quadraticCurveTo(0, 0, -r * .55, r); ctx.moveTo(r * .55, -r); ctx.quadraticCurveTo(0, 0, r * .55, r); ctx.stroke();
    } else if (kind === 'beach') {
      const cols = ['#ff5a4f', '#ffd23f', '#22b3f5'];
      for (let i = 0; i < 6; i += 2) { ctx.fillStyle = cols[i / 2]; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, r, i * 1.047, (i + 1) * 1.047); ctx.fill(); }
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, 0, r * .18, 0, 7); ctx.fill();
    } else if (kind === 'tennis') {
      ctx.strokeStyle = '#fff'; ctx.lineWidth = .07; ctx.beginPath(); ctx.arc(-r * 1.1, 0, r * .8, -1, 1); ctx.stroke(); ctx.beginPath(); ctx.arc(r * 1.1, 0, r * .8, 2.14, 4.14); ctx.stroke();
    }
    ctx.restore();
    // reflet (toujours en haut à gauche)
    ctx.rotate(-a);
    ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.ellipse(-r * .38, r * .42, r * .2, r * .11, .7, 0, 7); ctx.fill();
  }
  ctx.restore();
}

// ---------- Bonhomme ----------
// torso, leg : { x, y, a } (centres des corps physiques) | face : 1 (regarde à droite) ou -1
// ex = { look: [dx, dy] (vers le ballon), mood: 'happy'|'sad'|'wow'|'dizzy'|null, blink, armF, armB (angles monde, 0 = vers le bas), num }
export function drawPlayer(ctx, team, outfit, torso, leg, face, ex = {}) {
  const col = team === 'red' ? COLORS.red : COLORS.blue, dark = team === 'red' ? COLORS.redDark : COLORS.blueDark;
  const part = (p, f) => { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); f(); ctx.restore(); };
  const mood = ex.mood || null;
  const arm = (ang, front) => part(torso, () => {
    ctx.translate(0, .3); ctx.rotate(ang - torso.a);
    outlined(ctx, COLORS.skin, LW, c => rrect(c, -.095, -.72, .19, .8, .095));
    outlined(ctx, front ? col : dark, LW, c => rrect(c, -.12, -.2, .24, .3, .1));
  });
  const aF = ex.armF ?? (torso.a + face * .25), up = Math.abs(Math.atan2(Math.sin(aF - torso.a), Math.cos(aF - torso.a))) > 1.7;
  arm(ex.armB ?? (torso.a - face * .25), false);
  if (up) arm(aF, true); // bras levé : derrière la tête (on voit le visage)
  // jambes : ex.stance = { x, y, a } (jambe d'appui, dessinée derrière) + leg = jambe de frappe ; sans ex.stance : ancienne jambe unique
  if (ex.stance) {
    const twoLegs = (p, shade) => part(p, () => {
      ctx.scale(1, 1.3); // jambes ×1,3 (cf. physics.js)
      outlined(ctx, COLORS.skin, LW, c => rrect(c, -.14, -.42, .28, .62, .12));
      ctx.fillStyle = '#fff'; ctx.fillRect(-.12, -.38, .24, .14);
      ctx.fillStyle = dark; ctx.fillRect(-.12, -.27, .24, .05);
      outlined(ctx, OUTLINE, 0, c => rrect(c, -.2 + face * .06, -.57, .44, .21, .1));
      outlined(ctx, dark, LW, c => rrect(c, -.19, .02, .38, .46, .11));
      if (shade) { ctx.fillStyle = 'rgba(20,20,50,.2)'; ctx.beginPath(); rrect(ctx, -.19, -.57, .44, 1.07, .1); ctx.fill(); }
    });
    twoLegs(ex.stance, true); twoLegs(leg, false);
  } else part(leg, () => {
    outlined(ctx, COLORS.skin, LW, c => rrect(c, -.17, -.42, .34, .62, .14));
    ctx.fillStyle = '#fff'; ctx.fillRect(-.15, -.38, .3, .14);
    ctx.fillStyle = dark; ctx.fillRect(-.15, -.27, .3, .05);
    outlined(ctx, OUTLINE, 0, c => rrect(c, -.24 + face * .07, -.57, .5, .21, .1));
    outlined(ctx, dark, LW, c => rrect(c, -.23, .02, .46, .46, .12));
  });
  // torse + tête
  part(torso, () => {
    outlined(ctx, col, LW, c => rrect(c, -.31, -.52, .62, 1.06, .22));
    ctx.fillStyle = dark; ctx.fillRect(-.25, -.46, .5, .12);
    if (ex.num) { // numéro au dos
      ctx.save(); ctx.translate(-face * .02, .02); ctx.scale(.02, -.02);
      ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.font = '900 24px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(ex.num, 0, 0); ctx.restore();
    }
    const hy = .84, hr = .38;
    outlined(ctx, COLORS.skin, LW, c => c.arc(0, hy, hr, 0, 7));
    // coiffure / casque
    switch (outfit) {
      case 'hair':
        outlined(ctx, ex.num === '2' ? '#5a3a22' : OUTLINE, 0, c => {
          c.arc(0, hy, hr + .02, face > 0 ? Math.PI * .1 : -Math.PI * .1 + Math.PI * 0, face > 0 ? Math.PI * 1.05 : Math.PI * .9, false);
          c.quadraticCurveTo(-face * .1, hy + .16, face * .3, hy + .2); c.closePath();
        });
        break;
      case 'band':
        ctx.save(); ctx.beginPath(); ctx.arc(0, hy, hr, 0, 7); ctx.clip();
        ctx.fillStyle = '#fff'; ctx.fillRect(-.4, hy + .12, .8, .14); ctx.fillStyle = col; ctx.fillRect(-.4, hy + .17, .8, .04);
        ctx.restore();
        outlined(ctx, ex.num === '2' ? '#5a3a22' : '#1f1a17', 0, c => { c.arc(0, hy, hr + .015, Math.PI * .22, Math.PI * .78); c.closePath(); });
        break;
      case 'cap':
        outlined(ctx, col, LW * .8, c => { c.arc(0, hy + .06, hr * .98, 0, Math.PI); c.closePath(); });
        outlined(ctx, dark, LW * .8, c => rrect(c, face > 0 ? .05 : -.6, hy + .04, .55, .1, .05));
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-face * .02, hy + .28, .06, 0, 7); ctx.fill();
        break;
      case 'helmet':
        outlined(ctx, col, LW, c => { c.arc(0, hy + .02, hr + .06, -Math.PI * .08 * face + (face > 0 ? 0 : Math.PI), face > 0 ? Math.PI * 1.15 : -Math.PI * .15, face < 0); c.closePath(); });
        ctx.fillStyle = '#fff'; ctx.fillRect(-.05, hy + .1, .1, .34);
        break;
    }
    // visage
    const ex1 = face * .07, ex2 = face * .25, ey = hy + .06;
    let lx = 0, ly = 0;
    if (ex.look) { const [dx, dy] = ex.look, ca = Math.cos(-torso.a), sa = Math.sin(-torso.a), qx = dx * ca - dy * sa, qy = dx * sa + dy * ca, d = Math.hypot(qx, qy) || 1; lx = qx / d * .035; ly = qy / d * .035; }
    ctx.lineCap = 'round'; ctx.strokeStyle = OUTLINE; ctx.fillStyle = OUTLINE;
    if (mood === 'happy') {
      ctx.lineWidth = .055;
      for (const ex_ of [ex1, ex2]) { ctx.beginPath(); ctx.arc(ex_, ey - .03, .06, Math.PI * .15, Math.PI * .85); ctx.stroke(); }
      ctx.fillStyle = '#ff8fa3'; ctx.globalAlpha = .6; ctx.beginPath(); ctx.arc(face * .3, hy - .1, .07, 0, 7); ctx.fill(); ctx.globalAlpha = 1;
      ctx.fillStyle = OUTLINE; ctx.beginPath(); ctx.moveTo(face * .02, hy - .1); ctx.lineTo(face * .32, hy - .1); ctx.arc(face * .17, hy - .1, .15, 0, Math.PI, true); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ff6b7a'; ctx.beginPath(); ctx.arc(face * .17, hy - .21, .06, 0, Math.PI); ctx.fill();
    } else if (mood === 'dizzy') {
      ctx.lineWidth = .045;
      for (const ex_ of [ex1, ex2]) { ctx.beginPath(); ctx.moveTo(ex_ - .05, ey - .05); ctx.lineTo(ex_ + .05, ey + .05); ctx.moveTo(ex_ - .05, ey + .05); ctx.lineTo(ex_ + .05, ey - .05); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(face * .04, hy - .15); ctx.quadraticCurveTo(face * .1, hy - .1, face * .17, hy - .15); ctx.quadraticCurveTo(face * .23, hy - .2, face * .3, hy - .15); ctx.stroke();
    } else {
      const big = mood === 'wow' ? 1.25 : 1;
      if (ex.blink && mood !== 'wow') {
        ctx.lineWidth = .045; for (const ex_ of [ex1, ex2]) { ctx.beginPath(); ctx.moveTo(ex_ - .055, ey); ctx.lineTo(ex_ + .055, ey); ctx.stroke(); }
      } else {
        for (const [ex_, r] of [[ex1, .085], [ex2, .075]]) {
          outlined(ctx, '#fff', .035, c => c.ellipse(ex_, ey, r * big * .9, r * big * 1.1, 0, 0, 7));
          ctx.fillStyle = OUTLINE; ctx.beginPath(); ctx.arc(ex_ + lx, ey + ly, mood === 'wow' ? .03 : .042, 0, 7); ctx.fill();
        }
      }
      if (mood === 'sad') {
        ctx.lineWidth = .04; ctx.beginPath();
        ctx.moveTo(ex1 - face * .07, ey + .13); ctx.lineTo(ex1 + face * .05, ey + .17); ctx.moveTo(ex2 + face * .07, ey + .13); ctx.lineTo(ex2 - face * .05, ey + .17); ctx.stroke();
        ctx.lineWidth = .05; ctx.beginPath(); ctx.arc(face * .17, hy - .25, .09, Math.PI * .2, Math.PI * .8); ctx.stroke();
        ctx.fillStyle = '#7be0ff'; ctx.beginPath(); ctx.ellipse(ex2, ey - .17, .035, .055, 0, 0, 7); ctx.fill();
      } else if (mood === 'wow') {
        outlined(ctx, OUTLINE, 0, c => c.ellipse(face * .17, hy - .17, .06, .08, 0, 0, 7));
      }
    }
    if (outfit === 'helmet') { // grille du casque
      ctx.strokeStyle = '#9aa3b5'; ctx.lineWidth = .05; ctx.beginPath();
      ctx.moveTo(face * .2, hy - .22); ctx.lineTo(face * .44, hy - .22); ctx.moveTo(face * .2, hy - .1); ctx.lineTo(face * .45, hy - .08); ctx.moveTo(face * .36, hy - .26); ctx.lineTo(face * .38, hy - .02); ctx.stroke();
    }
  });
  if (!up) arm(aF, true);
}

// Ombre portée (ellipse sur la surface sous l'objet)
export function drawShadow(ctx, x, gy, hgt, r) {
  const k = Math.max(0, 1 - hgt / 9);
  if (k <= 0) return;
  ctx.fillStyle = `rgba(27,27,47,${.22 * k})`;
  ctx.beginPath(); ctx.ellipse(x, gy + .02, r * (.6 + .4 * k), .12 * (.6 + .4 * k), 0, 0, 7); ctx.fill();
}

// Dessin complet d'une map (statique) pour l'éditeur
export function drawMapPreview(ctx, map, theme, v, w, h, t) {
  drawField(ctx, theme, v, w, h, t);
  ctx.save(); worldTransform(ctx, v);
  const style = map.goal || 'cage';
  for (const o of map.objects) {
    if (o.type === 'goalL') drawGoal(ctx, o, style, -1, theme);
    else if (o.type === 'goalR') drawGoal(ctx, o, style, 1, theme);
  }
  for (const o of map.objects) {
    if (o.type === 'ball') drawBall(ctx, BALLS[map.ball] ? map.ball : DEFAULT_BALL[style], o.x, o.y, 0);
    else if (/^[rb][12]$/.test(o.type)) {
      const team = o.type[0] === 'r' ? 'red' : 'blue', f = team === 'red' ? 1 : -1;
      drawPlayer(ctx, team, OUTFIT[style], { x: o.x, y: o.y + .25, a: 0 }, { x: o.x + f * .09, y: o.y - .65, a: 0 }, f, { num: o.type[1], stance: { x: o.x - f * .09, y: o.y - .65, a: 0 } });
    } else if (TYPES[o.type] && !o.type.startsWith('goal')) drawObject(ctx, o, theme, null);
  }
  ctx.restore();
}
export { FEET as PLAYER_FEET };
