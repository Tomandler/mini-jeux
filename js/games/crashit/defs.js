// Crash It : données pures partagées (physique, rendu, éditeur). Aucun accès DOM ici.
//
// Repère : mètres, y vers le haut. L'eau (mortelle) est en y = map.water (0 par défaut), les arènes au-dessus.
// Cadre standard d'une map : x de -13 à 13, y de -1,3 (sous l'eau) à 12,5.

export const FRAME = { x0: -13, x1: 13, y0: -1.3, y1: 12.5 };

// ---------- Voiture (repère local du châssis, voiture tournée vers +x) ----------
// Le centre (x, y) d'une voiture dans une map = centre du châssis. Posée sur un sol plat : y = sol + CAR.rest.
export const CAR = {
  wheelR: .3,                 // rayon des roues (diamètre ≈ 30 % de la longueur)
  wheelX: .68, wheelY: -.2,   // ancrage des roues (arrière = -wheelX)
  hull: [[-1, -.2], [.92, -.2], [1.06, -.04], [.95, .14], [.35, .22], [-.72, .25], [-1.04, .1]],
  torso: { x: -.22, y: .38, hw: .15, hh: .17 },
  head: { x: -.22, y: .72, r: .27 },
  rest: .58,
};

// ---------- Terrains (polygones fermés lissés) ----------
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const isPts = P => Array.isArray(P) && P.every(p => Array.isArray(p) && isFinite(p[0]) && isFinite(p[1]));

// Contour d'un terrain / d'une grotte : spline de Catmull-Rom centripète fermée passant par les sommets
// (o.smooth !== false), sinon le polygone brut. -> [[x, y], ...] sans doublons.
// step = longueur visée des segments (fin pour le dessin, plus grossier pour la physique)
export function outline(o, step = .3) {
  const P = isPts(o.points) ? o.points : [];
  if (P.length < 3) return P.map(p => [+p[0], +p[1]]);
  const raw = o.smooth === false ? P.map(p => [+p[0], +p[1]]) : smoothClosed(P, step);
  const out = [];
  for (const p of raw) {
    const q = out[out.length - 1];
    if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > .06) out.push(p);
  }
  while (out.length > 3 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) <= .06) out.pop();
  return out;
}

function smoothClosed(P, step) {
  const n = P.length, out = [];
  const knot = (a, b) => Math.max(1e-3, Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])));
  for (let i = 0; i < n; i++) {
    const p0 = P[(i - 1 + n) % n], p1 = P[i], p2 = P[(i + 1) % n], p3 = P[(i + 2) % n];
    const t0 = 0, t1 = t0 + knot(p0, p1), t2 = t1 + knot(p1, p2), t3 = t2 + knot(p2, p3);
    const k = clamp(Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step), 1, 32);
    for (let j = 0; j < k; j++) {
      const t = t1 + (t2 - t1) * j / k, r = [0, 0];
      for (let c = 0; c < 2; c++) { // pyramide de Barry-Goldman
        const A1 = ((t1 - t) * p0[c] + (t - t0) * p1[c]) / (t1 - t0);
        const A2 = ((t2 - t) * p1[c] + (t - t1) * p2[c]) / (t2 - t1);
        const A3 = ((t3 - t) * p2[c] + (t - t2) * p3[c]) / (t3 - t2);
        const B1 = ((t2 - t) * A1 + (t - t0) * A2) / (t2 - t0);
        const B2 = ((t3 - t) * A2 + (t - t1) * A3) / (t3 - t1);
        r[c] = ((t2 - t) * B1 + (t - t1) * B2) / (t2 - t1);
      }
      out.push(r);
    }
  }
  return out;
}

export function signedArea(P) {
  let a = 0;
  for (let i = 0, n = P.length; i < n; i++) { const p = P[i], q = P[(i + 1) % n]; a += p[0] * q[1] - q[0] * p[1]; }
  return a / 2;
}
export function inside(P, x, y) {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [xi, yi] = P[i], [xj, yj] = P[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
}
// Surfaces (hauteurs y) où la verticale x croise le contour, du haut vers le bas
export function crossings(P, x) {
  const ys = [];
  for (let i = 0, n = P.length; i < n; i++) {
    const [x1, y1] = P[i], [x2, y2] = P[(i + 1) % n];
    if ((x1 <= x && x2 > x) || (x2 <= x && x1 > x)) ys.push(y1 + (y2 - y1) * (x - x1) / (x2 - x1));
  }
  return ys.sort((a, b) => b - a);
}
export function bbox(P) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [x, y] of P) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return { x0, x1, y0, y1 };
}

// Petite colline fermée de 6 points autour de (x, y) (palette de l'éditeur)
export function hill(x, y, w = 5, h = 1.6) {
  const r = v => Math.round(v * 4) / 4;
  return [[-w / 2, -h / 2], [-w / 2 + .4, h * .15], [-w / 6, h / 2], [w / 6, h / 2], [w / 2 - .4, h * .15], [w / 2, -h / 2]]
    .map(([dx, dy]) => [r(x + dx), r(y + dy)]);
}
// Grotte (cavité) de 8 points autour de (x, y)
export function hollow(x, y, w = 8, h = 4.5) {
  const r = v => Math.round(v * 4) / 4;
  return [[-w / 2, 0], [-w / 2 + 1, -h / 2], [0, -h / 2 - .3], [w / 2 - 1, -h / 2], [w / 2, 0], [w / 2 - 1, h / 2], [0, h / 2 + .3], [-w / 2 + 1, h / 2]]
    .map(([dx, dy]) => [r(x + dx), r(y + dy)]);
}

// Plateforme : rectangle à coins chanfreinés (les roues passent les arêtes sans accrocher)
export function platformPoly(o) {
  const hw = o.w / 2, hh = o.h / 2, c = Math.min(.18, hh * .45, hw * .3);
  return [[-hw, -hh + c], [-hw + c, -hh], [hw - c, -hh], [hw, -hh + c], [hw, hh - c], [hw - c, hh], [-hw + c, hh], [-hw, hh - c]];
}
// Rampe : triangle rectangle qui monte vers la droite (repère local)
export function rampPoly(o) {
  return [[-o.w / 2, -o.h / 2], [o.w / 2, -o.h / 2], [o.w / 2, o.h / 2]];
}
export const SEESAW_T = .34;      // épaisseur de la planche
export const SEESAW_TILT = .42;   // débattement max (rad)

// ---------- Réglages de map (éditeur) ----------
export const GRAVITIES = [{ v: .45, label: 'Lune' }, { v: .7, label: 'Légère' }, { v: 1, label: 'Normale' }, { v: 1.35, label: 'Lourde' }];
export const WATERS = [{ v: 0, label: 'Basse' }, { v: 1.5, label: 'Moyenne' }, { v: 3, label: 'Haute' }];

// ---------- Types d'objets (éditeur + jeu) ----------
const ic = s => `<svg viewBox="0 0 40 40">${s}</svg>`;
const st = 'stroke="#1b1b2f" stroke-width="3.5" stroke-linejoin="round"';
const box = o => ({ hw: o.w / 2, hh: o.h / 2 });
const car = () => ({ hw: 1.15, hh: .8 });
// miroir d'une voiture : position symétrique, inclinaison inversée (le sens vient du type : rouge -> droite, bleu -> gauche)
const carMirror = (o, ax) => ({ ...o, x: 2 * ax - o.x, a: -(o.a || 0) });
// bornes d'un objet à sommets : demi-tailles de la boîte englobante autour de (o.x, o.y)
const ptsBounds = o => {
  const P = isPts(o.points) && o.points.length ? o.points : [[o.x || 0, o.y || 0]];
  let hw = .3, hh = .3;
  const cx = isFinite(o.x) ? o.x : 0, cy = isFinite(o.y) ? o.y : 0;
  for (const [x, y] of P) { hw = Math.max(hw, Math.abs(x - cx)); hh = Math.max(hh, Math.abs(y - cy)); }
  return { hw, hh };
};
export const TYPES = {
  car1: { label: 'Voiture rouge', resize: 'none', rotate: true, deletable: false, bounds: car, mirror: carMirror },
  car2: { label: 'Voiture bleue', resize: 'none', rotate: true, deletable: false, bounds: car, mirror: carMirror },
  // terrain = « arène » pleine (polygone fermé lissé). points en coordonnées monde absolues.
  terrain: { label: 'Terrain', palette: true, resize: 'points', closed: true, smooth: true, minPoints: 3, rotate: false, deletable: true,
    bounds: ptsBounds, make: (x, y) => ({ x, y, points: hill(x, y), closed: true, smooth: true }),
    icon: ic(`<path d="M4 30 C4 18 10 12 16 16 C20 10 28 10 32 16 C37 18 37 30 33 32 H7 C5 32 4 31 4 30Z" fill="#3d4350" ${st}/><path d="M9 17 C12 14 14 14 16 16" stroke="#7bdc6a" stroke-width="3" fill="none" stroke-linecap="round"/>`) },
  // grotte = cavité creusée dans la roche (tout l'extérieur du polygone est plein)
  cave: { label: 'Grotte', palette: true, resize: 'points', closed: true, smooth: true, minPoints: 3, rotate: false, deletable: true,
    bounds: ptsBounds, make: (x, y) => ({ x, y, points: hollow(x, y), closed: true, smooth: true }),
    icon: ic(`<rect x="2" y="4" width="36" height="32" rx="7" fill="#3d4350" ${st}/><path d="M8 22 C8 12 16 10 20 13 C25 9 33 12 32 22 C32 29 26 30 20 29 C13 30 8 28 8 22Z" fill="#ffc9c0" ${st}/>`) },
  platform: { label: 'Plateforme', palette: true, resize: 'wh', rotate: true, deletable: true, bounds: box, limits: { w: [.6, 26], h: [.3, 6] },
    make: (x, y) => ({ x, y, w: 4, h: .6, a: 0 }), icon: ic(`<rect x="3" y="15" width="34" height="10" rx="4" fill="#5d6478" ${st}/>`) },
  seesaw: { label: 'Bascule', palette: true, resize: 'w', rotate: true, deletable: true, bounds: o => ({ hw: o.w / 2, hh: .3 }), limits: { w: [2, 14] },
    props: [{ key: 'tilt', label: 'Penche', default: SEESAW_TILT, options: [{ v: .2, label: 'Un peu' }, { v: SEESAW_TILT, label: 'Normal' }, { v: .7, label: 'Beaucoup' }] }],
    make: (x, y) => ({ x, y, w: 6, a: 0 }), icon: ic(`<rect x="3" y="15" width="34" height="8" rx="4" fill="#b0643a" ${st} transform="rotate(-12 20 19)"/><circle cx="20" cy="19" r="4" fill="#1b1b2f"/>`) },
  ramp: { label: 'Rampe', palette: true, resize: 'wh', rotate: true, deletable: true, bounds: box, limits: { w: [.8, 10], h: [.4, 6] },
    // miroir d'un triangle rectangle : rotation de -90° avec largeur / hauteur échangées
    mirror: (o, ax) => ({ ...o, x: 2 * ax - o.x, w: o.h, h: o.w, a: Math.round((-Math.PI / 2 - (o.a || 0)) * 1e4) / 1e4 }),
    make: (x, y) => ({ x, y, w: 3, h: 1.2, a: 0 }), icon: ic(`<path d="M4 32 H36 V12Z" fill="#ffb02e" ${st}/>`) },
  box: { label: 'Caisse', palette: true, resize: 'wh', rotate: true, deletable: true, bounds: box, limits: { w: [.5, 3], h: [.5, 3] },
    make: (x, y) => ({ x, y, w: 1.1, h: 1.1, a: 0 }), icon: ic(`<rect x="8" y="8" width="24" height="24" rx="4" fill="#e09a4f" ${st}/><path d="M12 12 L28 28" stroke="#a8602a" stroke-width="3.5" stroke-linecap="round"/>`) },
  bumper: { label: 'Bumper', palette: true, resize: 'r', rotate: false, deletable: true, bounds: o => ({ hw: o.w / 2, hh: o.w / 2 }), limits: { w: [.6, 4] },
    make: (x, y) => ({ x, y, w: 1.3 }), icon: ic(`<circle cx="20" cy="20" r="13" fill="#ff5d8f" ${st}/><circle cx="20" cy="20" r="5" fill="#fff"/>`) },
  spinner: { label: 'Hélice', palette: true, resize: 'w', rotate: true, deletable: true, bounds: o => ({ hw: o.w / 2, hh: .22 }), limits: { w: [1.5, 10] },
    // v = vitesse de rotation (rad/s) : > 0 sens inverse des aiguilles d'une montre
    props: [{ key: 'v', label: 'Rotation', default: 1.4, options: [{ v: 2.4, label: '⟲ vite' }, { v: 1.4, label: '⟲' }, { v: -1.4, label: '⟳' }, { v: -2.4, label: '⟳ vite' }] }],
    mirror: (o, ax) => ({ ...o, x: 2 * ax - o.x, a: -(o.a || 0), v: -(isFinite(o.v) ? o.v : 1.4) }),
    make: (x, y) => ({ x, y, w: 4, a: 0, v: 1.4 }), icon: ic(`<rect x="3" y="17" width="34" height="6" rx="3" fill="#7be0ff" ${st}/><circle cx="20" cy="20" r="4" fill="#1b1b2f"/><path d="M8 9 a14 14 0 0 1 10 -4 M32 31 a14 14 0 0 1 -10 4" fill="none" ${st}/>`) },
};
