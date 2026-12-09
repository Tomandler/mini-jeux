// Ballgames : éléments partagés par le jeu et l'éditeur (vue, types d'objets, dessin).
import { COLORS, OUTLINE } from '../../core/themes.js';
import { drawBackground, outlined, rrect, rng } from '../../core/render.js';

export const WORLD_W = 26;          // largeur visible du terrain (mètres)
export const GROUND = 0.8;          // le sol est à 80 % de la hauteur d'écran
export const LW = 0.1;              // épaisseur des contours (mètres)

export function makeView(w, h) {
  const s = w / WORLD_W, gy = h * GROUND;
  return {
    s, top: gy / s,
    toScreen: (x, y) => [w / 2 + x * s, gy - y * s],
    toWorld: (sx, sy) => [(sx - w / 2) / s, (gy - sy) / s],
  };
}

// ---------- Ballons ----------
export const BALLS = {
  soccer: { label: 'Foot', r: .42, density: 1, rest: .55, damp: .05 },
  basket: { label: 'Basket', r: .46, density: 1, rest: .75, damp: .05 },
  beach:  { label: 'Plage', r: .62, density: .18, rest: .7, damp: .45 },
  rugby:  { label: 'Rugby', r: .5, density: .9, rest: .45, damp: .05, ellipse: [.56, .36] },
  tennis: { label: 'Tennis', r: .26, density: 1.4, rest: .85, damp: .02 },
  giant:  { label: 'Géant', r: 1.05, density: .2, rest: .5, damp: .15 },
};
// ---------- Styles de buts ----------
export const GOALS = { cage: 'Cage', hoop: 'Panier', posts: 'Poteaux US', beach: 'Triangle' };
export const OUTFIT = { cage: 'hair', hoop: 'band', posts: 'helmet', beach: 'cap' };
export const DEFAULT_BALL = { cage: 'soccer', hoop: 'basket', posts: 'rugby', beach: 'beach' };

// Géométrie d'un but. side = -1 (gauche, défendu par ROUGE) ou +1 (droite, défendu par BLEU).
// Renvoie { solids: [[x1,y1,x2,y2]], sensor: {x0,x1,y0,y1, down?}, rim? }
export function goalGeom(o, style, side) {
  const back = o.x + side * o.w / 2, mouth = o.x - side * o.w / 2;
  const bot = o.y - o.h / 2, top = o.y + o.h / 2;
  const xmin = Math.min(back, mouth), xmax = Math.max(back, mouth);
  const inset = (a, b) => [Math.min(a, b), Math.max(a, b)];
  switch (style) {
    case 'hoop': {
      const rimY = top - o.h * .35, rimEnd = back - side * Math.max(.9, o.w * .7);
      const [sx0, sx1] = inset(back - side * .1, rimEnd + side * .15);
      return {
        solids: [[back, rimY - .6, back, top], [back + side * .25, bot, back + side * .25, top - .2]],
        rim: [rimEnd, rimY], rimLine: [back, rimY, rimEnd, rimY],
        sensor: { x0: sx0, x1: sx1, y0: rimY - .7, y1: rimY - .05, down: true },
      };
    }
    case 'posts': {
      const barY = bot + o.h * .3;
      return {
        solids: [[xmin, barY, xmax, barY], [back, barY, back, top], [mouth, barY, mouth, top]],
        stem: [o.x, bot, o.x, barY],
        sensor: { x0: xmin + .08, x1: xmax - .08, y0: barY + .05, y1: top },
      };
    }
    case 'beach': {
      const low = bot + o.h * .45;
      return {
        solids: [[back, bot, back, top], [back, top, mouth, low]],
        sensor: { x0: xmin + .1, x1: xmax - .35, y0: bot, y1: low - .05 },
      };
    }
    default: // cage
      return {
        solids: [[back, bot, back, top], [back, top, mouth, top]],
        sensor: { x0: xmin + .05, x1: xmax - .45, y0: bot, y1: top - .1 },
      };
  }
}

// ---------- Types d'objets (éditeur + jeu) ----------
const ic = s => `<svg viewBox="0 0 40 40">${s}</svg>`;
const st = 'stroke="#1b1b2f" stroke-width="3.5" stroke-linejoin="round"';
const box = o => ({ hw: o.w / 2, hh: o.h / 2 });
export const TYPES = {
  goalL: { label: 'But rouge', resize: 'wh', rotate: false, deletable: false, bounds: box },
  goalR: { label: 'But bleu', resize: 'wh', rotate: false, deletable: false, bounds: box },
  ball:  { label: 'Ballon', resize: 'none', rotate: false, deletable: false, bounds: () => ({ hw: .5, hh: .5 }) },
  r1: { label: 'Rouge 1', resize: 'none', rotate: false, deletable: false, bounds: () => ({ hw: .4, hh: 1.1 }) },
  r2: { label: 'Rouge 2', resize: 'none', rotate: false, deletable: false, bounds: () => ({ hw: .4, hh: 1.1 }) },
  b1: { label: 'Bleu 1', resize: 'none', rotate: false, deletable: false, bounds: () => ({ hw: .4, hh: 1.1 }) },
  b2: { label: 'Bleu 2', resize: 'none', rotate: false, deletable: false, bounds: () => ({ hw: .4, hh: 1.1 }) },
  box: { label: 'Bloc', palette: true, resize: 'wh', rotate: true, deletable: true, bounds: box,
    make: (x, y) => ({ x, y, w: 3, h: .5, a: 0 }), icon: ic(`<rect x="4" y="14" width="32" height="12" rx="4" fill="#8a8fb8" ${st}/>`) },
  ramp: { label: 'Rampe', palette: true, resize: 'wh', rotate: true, deletable: true, bounds: box,
    make: (x, y) => ({ x, y, w: 3, h: 1.5, a: 0 }), icon: ic(`<path d="M4 32 H36 V10Z" fill="#ffb02e" ${st}/>`) },
  bumper: { label: 'Bumper', palette: true, resize: 'r', rotate: false, deletable: true, bounds: o => ({ hw: o.w / 2, hh: o.w / 2 }),
    make: (x, y) => ({ x, y, w: 1.2 }), icon: ic(`<circle cx="20" cy="20" r="13" fill="#ff5d8f" ${st}/><circle cx="20" cy="20" r="5" fill="#fff"/>`) },
  tramp: { label: 'Trampoline', palette: true, resize: 'w', rotate: true, deletable: true, bounds: o => ({ hw: o.w / 2, hh: .25 }),
    make: (x, y) => ({ x, y, w: 2.4, a: 0 }), icon: ic(`<rect x="4" y="14" width="32" height="8" rx="4" fill="#6dffb3" ${st}/><path d="M9 22 L6 34 M31 22 L34 34" ${st}/>`) },
  seesaw: { label: 'Bascule', palette: true, resize: 'w', rotate: true, deletable: true, bounds: o => ({ hw: o.w / 2, hh: .2 }),
    make: (x, y) => ({ x, y, w: 5, a: 0 }), icon: ic(`<rect x="3" y="14" width="34" height="7" rx="3" fill="#b5651d" ${st} transform="rotate(-12 20 18)"/><path d="M14 34 L20 22 L26 34Z" fill="#555" ${st}/>`) },
  spinner: { label: 'Hélice', palette: true, resize: 'w', rotate: true, deletable: true, bounds: o => ({ hw: o.w / 2, hh: .2 }),
    make: (x, y) => ({ x, y, w: 3.5, a: 0 }), icon: ic(`<rect x="3" y="17" width="34" height="6" rx="3" fill="#7be0ff" ${st}/><rect x="17" y="3" width="6" height="34" rx="3" fill="#7be0ff" ${st}/><circle cx="20" cy="20" r="4" fill="#1b1b2f"/>`) },
};

// ---------- Dessin ----------
// Fond + sol (coordonnées écran)
export function drawField(ctx, theme, v, w, h, t) {
  const [, gy] = v.toScreen(0, 0);
  drawBackground(ctx, theme, w, h, t, gy);
  ctx.fillStyle = theme.ground; ctx.fillRect(0, gy, w, h - gy);
  ctx.fillStyle = theme.groundEdge; ctx.globalAlpha = .25;
  const sw = v.s * 1.3;
  for (let i = 0, x = 0; x < w; i++, x += sw) if (i % 2) ctx.fillRect(x, gy, sw, h - gy);
  ctx.globalAlpha = 1;
  ctx.fillStyle = theme.groundEdge; ctx.fillRect(0, gy, w, Math.max(3, v.s * .12));
}

// Passe la transformation "monde" : 1 unité = 1 mètre, y vers le haut.
export function worldTransform(ctx, v) {
  const [ox, oy] = v.toScreen(0, 0);
  ctx.translate(ox, oy); ctx.scale(v.s, -v.s);
}

const seg = (ctx, x1, y1, x2, y2, col, wdt = .16) => {
  ctx.lineCap = 'round';
  ctx.strokeStyle = OUTLINE; ctx.lineWidth = wdt + LW * 1.4; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  ctx.strokeStyle = col; ctx.lineWidth = wdt; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
};

export function drawGoal(ctx, o, style, side, theme) {
  const g = goalGeom(o, style, side), col = side < 0 ? COLORS.red : COLORS.blue;
  ctx.save();
  // filet
  const net = (x0, x1, y0, y1) => {
    ctx.save(); ctx.globalAlpha = .7; ctx.strokeStyle = '#fff'; ctx.lineWidth = .07;
    for (let x = x0; x <= x1 + 1e-6; x += .28) { ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y1); ctx.stroke(); }
    for (let y = y0; y <= y1 + 1e-6; y += .28) { ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke(); }
    ctx.restore();
  };
  const sn = g.sensor;
  if (style === 'cage') net(sn.x0, sn.x1 + .4, sn.y0, sn.y1 + .1);
  if (style === 'beach') {
    ctx.save(); ctx.beginPath(); const [bx1, by1, bx2, by2] = g.solids[0], [, , mx, my] = g.solids[1];
    ctx.moveTo(bx1, by1); ctx.lineTo(bx2, by2); ctx.lineTo(mx, my); ctx.lineTo(mx, by1); ctx.closePath(); ctx.clip();
    net(Math.min(bx1, mx), Math.max(bx1, mx), by1, by2); ctx.restore();
  }
  if (style === 'hoop') {
    const [rx, ry] = g.rim, [bx] = g.rimLine;
    ctx.save(); ctx.strokeStyle = '#fff'; ctx.lineWidth = .07; ctx.globalAlpha = .9;
    for (let i = 0; i <= 4; i++) { const x = bx + (rx - bx) * i / 4; ctx.beginPath(); ctx.moveTo(x, ry); ctx.lineTo(bx + (rx - bx) * (.15 + i * .175), ry - .75); ctx.stroke(); }
    for (let k = 1; k <= 3; k++) { ctx.beginPath(); ctx.moveTo(bx + (rx - bx) * .05 * k, ry - k * .25); ctx.lineTo(rx - (rx - bx) * .05 * k, ry - k * .25); ctx.stroke(); }
    ctx.restore();
    // panneau
    const [px1, py1, , py2] = g.solids[0];
    outlined(ctx, '#fff', LW, c => rrect(c, px1 - .12, py1, .24, py2 - py1, .05));
    seg(ctx, ...g.solids[1], col, .14);
    seg(ctx, bx, ry, rx, ry, COLORS.redDark === col ? col : col, .12);
    seg(ctx, ...g.rimLine, col, .12);
  } else {
    if (g.stem) seg(ctx, ...g.stem, col);
    for (const s of g.solids) seg(ctx, ...s, col);
  }
  ctx.restore();
}

export function drawObject(ctx, o, theme, pose) {
  const x = pose ? pose.x : o.x, y = pose ? pose.y : o.y, a = pose ? pose.a : (o.a || 0);
  ctx.save(); ctx.translate(x, y); ctx.rotate(a);
  switch (o.type) {
    case 'box': outlined(ctx, theme.groundEdge, LW, c => rrect(c, -o.w / 2, -o.h / 2, o.w, o.h, .15)); break;
    case 'ramp': outlined(ctx, theme.accent, LW, c => { c.moveTo(-o.w / 2, -o.h / 2); c.lineTo(o.w / 2, -o.h / 2); c.lineTo(o.w / 2, o.h / 2); c.closePath(); }); break;
    case 'bumper':
      outlined(ctx, '#ff5d8f', LW, c => c.arc(0, 0, o.w / 2, 0, 7));
      outlined(ctx, '#fff', 0, c => c.arc(0, 0, o.w / 5, 0, 7)); break;
    case 'tramp':
      seg(ctx, -o.w / 2 + .2, 0, -o.w / 2, -.6, '#555', .1); seg(ctx, o.w / 2 - .2, 0, o.w / 2, -.6, '#555', .1);
      outlined(ctx, '#6dffb3', LW, c => rrect(c, -o.w / 2, -.12, o.w, .3, .12)); break;
    case 'seesaw':
      outlined(ctx, '#b5651d', LW, c => rrect(c, -o.w / 2, -.2, o.w, .4, .2));
      outlined(ctx, '#3d4350', 0, c => c.arc(0, 0, .13, 0, 7)); break;
    case 'spinner':
      outlined(ctx, '#7be0ff', LW, c => rrect(c, -o.w / 2, -.17, o.w, .34, .17));
      outlined(ctx, OUTLINE, 0, c => c.arc(0, 0, .14, 0, 7)); break;
  }
  ctx.restore();
  if (o.type === 'seesaw' && pose) { // pied fixe
    outlined(ctx, '#3d4350', LW, c => { c.moveTo(o.x, o.y); c.lineTo(o.x - .45, o.y - .9); c.lineTo(o.x + .45, o.y - .9); c.closePath(); });
  }
}

export function drawBall(ctx, kind, x, y, a) {
  const b = BALLS[kind] || BALLS.soccer;
  ctx.save(); ctx.translate(x, y); ctx.rotate(a);
  if (b.ellipse) {
    const [rx, ry] = b.ellipse;
    outlined(ctx, '#a0522d', LW, c => c.ellipse(0, 0, rx, ry, 0, 0, 7));
    ctx.strokeStyle = '#fff'; ctx.lineWidth = .06;
    ctx.beginPath(); ctx.moveTo(-.2, 0); ctx.lineTo(.2, 0); for (let i = -2; i <= 2; i++) { ctx.moveTo(i * .08, -.07); ctx.lineTo(i * .08, .07); } ctx.stroke();
  } else {
    const r = b.r;
    const fill = { soccer: '#fff', basket: '#f47b20', beach: '#fff', tennis: '#d9f03c', giant: '#ff8fcf' }[kind] || '#fff';
    outlined(ctx, fill, LW, c => c.arc(0, 0, r, 0, 7));
    ctx.save(); ctx.beginPath(); ctx.arc(0, 0, r - LW / 2, 0, 7); ctx.clip();
    ctx.strokeStyle = OUTLINE; ctx.lineWidth = LW * .8; ctx.fillStyle = OUTLINE;
    if (kind === 'soccer' || kind === 'giant') {
      const p = r * .42; ctx.beginPath();
      for (let i = 0; i < 5; i++) { const t = i * 1.2566 - 1.5708; ctx.lineTo(Math.cos(t) * p, Math.sin(t) * p); } ctx.closePath(); ctx.fill();
      for (let i = 0; i < 5; i++) { const t = i * 1.2566 - 1.5708; ctx.beginPath(); ctx.moveTo(Math.cos(t) * p, Math.sin(t) * p); ctx.lineTo(Math.cos(t) * r, Math.sin(t) * r); ctx.stroke(); }
    } else if (kind === 'basket') {
      ctx.beginPath(); ctx.moveTo(-r, 0); ctx.lineTo(r, 0); ctx.moveTo(0, -r); ctx.lineTo(0, r);
      ctx.moveTo(-r * .55, -r); ctx.quadraticCurveTo(0, 0, -r * .55, r); ctx.moveTo(r * .55, -r); ctx.quadraticCurveTo(0, 0, r * .55, r); ctx.stroke();
    } else if (kind === 'beach') {
      const cols = ['#ff5a4f', '#ffd23f', '#22b3f5'];
      for (let i = 0; i < 6; i += 2) { ctx.fillStyle = cols[i / 2]; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, r, i * 1.047, (i + 1) * 1.047); ctx.fill(); }
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, 0, r * .18, 0, 7); ctx.fill();
    } else if (kind === 'tennis') {
      ctx.strokeStyle = '#fff'; ctx.beginPath(); ctx.arc(-r * 1.1, 0, r * .8, -1, 1); ctx.stroke(); ctx.beginPath(); ctx.arc(r * 1.1, 0, r * .8, 2.14, 4.14); ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();
}

// Bonhomme : torse+tête (corps), jambe, bras. pose = { x,y,a } pour chaque partie.
export function drawPlayer(ctx, team, outfit, torso, leg, arm, face) {
  const col = team === 'red' ? COLORS.red : COLORS.blue, dark = team === 'red' ? COLORS.redDark : COLORS.blueDark;
  const part = (p, f) => { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); f(); ctx.restore(); };
  // jambe
  part(leg, () => {
    outlined(ctx, COLORS.skin, LW, c => rrect(c, -.2, -.42, .4, .84, .18));
    ctx.fillStyle = '#fff'; ctx.fillRect(-.15, -.3, .3, .2);
    outlined(ctx, OUTLINE, 0, c => rrect(c, -.24 + face * .06, -.56, .48, .2, .09));
    outlined(ctx, col, LW, c => rrect(c, -.24, .1, .48, .38, .12));
  });
  // torse + tête
  part(torso, () => {
    outlined(ctx, col, LW, c => rrect(c, -.3, -.5, .6, 1, .2));
    ctx.fillStyle = dark; ctx.fillRect(-.24, -.44, .48, .14);
    // tête
    outlined(ctx, COLORS.skin, LW, c => c.arc(0, .82, .38, 0, 7));
    ctx.fillStyle = OUTLINE; ctx.beginPath(); ctx.arc(face * .17, .86, .05, 0, 7); ctx.fill();
    switch (outfit) {
      case 'hair': outlined(ctx, OUTLINE, 0, c => { c.arc(0, .86, .4, .15, Math.PI - .15, false); c.closePath(); }); break;
      case 'band': ctx.fillStyle = '#fff'; ctx.fillRect(-.38, .9, .76, .14); ctx.strokeStyle = OUTLINE; ctx.lineWidth = .05; ctx.strokeRect(-.38, .9, .76, .14); break;
      case 'cap': outlined(ctx, col, LW * .8, c => { c.arc(0, .9, .39, 0, Math.PI); c.closePath(); }); outlined(ctx, col, LW * .8, c => rrect(c, face > 0 ? 0 : -.65, .86, .65, .1, .05)); break;
      case 'helmet':
        outlined(ctx, '#fff', LW, c => c.arc(0, .84, .42, 0, 7));
        ctx.strokeStyle = OUTLINE; ctx.lineWidth = .06; ctx.beginPath(); ctx.moveTo(face * .15, .72); ctx.lineTo(face * .45, .72); ctx.moveTo(face * .3, .6); ctx.lineTo(face * .3, .84); ctx.stroke();
        ctx.fillStyle = col; ctx.fillRect(-.05, 1.0, .1, .26); break;
    }
  });
  // bras
  part(arm, () => outlined(ctx, COLORS.skin, LW, c => rrect(c, -.1, -.4, .2, .8, .1)));
}

// Dessin complet d'une map (statique) pour l'éditeur
export function drawMapPreview(ctx, map, theme, v, w, h, t) {
  drawField(ctx, theme, v, w, h, t);
  ctx.save(); worldTransform(ctx, v);
  const style = map.goal || 'cage';
  for (const o of map.objects) {
    if (o.type === 'goalL') drawGoal(ctx, o, style, -1, theme);
    else if (o.type === 'goalR') drawGoal(ctx, o, style, 1, theme);
    else if (o.type === 'ball') drawBall(ctx, map.ball || DEFAULT_BALL[style], o.x, o.y, 0);
    else if (/^[rb][12]$/.test(o.type)) {
      const team = o.type[0] === 'r' ? 'red' : 'blue', f = team === 'red' ? 1 : -1;
      drawPlayer(ctx, team, OUTFIT[style], { x: o.x, y: o.y + .25, a: 0 }, { x: o.x, y: o.y - .65, a: 0 }, { x: o.x + f * .05, y: o.y + .25, a: 0 }, f);
    } else drawObject(ctx, o, theme, o.type === 'seesaw' ? { x: o.x, y: o.y, a: o.a || 0 } : null);
  }
  ctx.restore();
}
