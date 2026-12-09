// Crash It : maps de base + map vierge (éditeur) + normalisation des maps perso.
// Format : { id, name, theme, gravity?, water?, objects: [ ... ] }
//   { type:'car1'|'car2', x, y, a? }               voitures (centre du châssis ; posée à plat : y = sol + 0,58)
//   { type:'terrain', points:[[x,y],…], closed, smooth }  arène pleine (polygone fermé lissé, coordonnées monde)
//   { type:'cave', points:[…] }                      grotte : cavité creusée dans la roche (l'extérieur est plein)
//   { type:'platform'|'ramp'|'box', x, y, w, h, a } | { type:'seesaw'|'spinner', x, y, w, a, v? } | { type:'bumper', x, y, w }
// Repère : mètres, eau à y = map.water (0 par défaut), cadre standard x ∈ [-13, 13], y ∈ [-1,3, 12,5].
import { CAR, FRAME, SEESAW_T, outline, crossings, inside, bbox, hill } from './defs.js';

const r2 = v => Math.round(v * 100) / 100;
const T = (points, extra) => ({ type: 'terrain', points: points.map(([x, y]) => [r2(x), r2(y)]), closed: true, smooth: true, ...extra });
const C = (points) => ({ type: 'cave', points: points.map(([x, y]) => [r2(x), r2(y)]), closed: true, smooth: true });
// profil symétrique : liste de [x, y] pour x ≥ 0 (du centre vers le bord) -> points de gauche à droite
const symTop = half => [...half.slice().reverse().map(([x, y]) => [-x, y]), ...half.filter(([x]) => x > 0)];
// île : dessus (gauche -> droite), bouts arrondis, ventre arrondi jusqu'à `bot`
function island(top, bot = 1.2, end = 1) {
  const L = top[0], R = top[top.length - 1], mid = (L[0] + R[0]) / 2, span = R[0] - L[0];
  return T([
    ...top,
    [R[0] + end * .75, R[1] - end * 1.1], [R[0] - end * .2, (R[1] + bot) / 2 - .3],
    [mid + span * .3, bot + .25], [mid, bot], [mid - span * .3, bot + .25],
    [L[0] + end * .2, (L[1] + bot) / 2 - .3], [L[0] - end * .75, L[1] - end * 1.1],
  ]);
}
// symétrie gauche/droite d'un obstacle (la rampe miroir = rampe tournée de -90° avec w/h échangés)
function mirror(o) {
  if (o.points) return { ...o, points: o.points.map(([x, y]) => [-x, y]).reverse() };
  if (o.type === 'ramp') return { ...o, x: -o.x, w: o.h, h: o.w, a: r2(-Math.PI / 2 - (o.a || 0)) };
  const m = { ...o, x: -o.x };
  if ('a' in o) m.a = -o.a;
  if ('v' in o) m.v = -o.v;
  return m;
}
const sym = (...os) => os.flatMap(o => [o, mirror(o)]);

// Hauteur de la surface la plus haute sous (x, fromY) : terrains, grottes, plateformes, bascules, rampes, caisses
export function surfaceY(objects, x, fromY = 30) {
  let best = -Infinity;
  const take = y => { if (y <= fromY + 1e-6 && y > best) best = y; };
  for (const o of objects) {
    if (o.type === 'terrain' || o.type === 'cave') {
      const P = outline(o); if (P.length < 3) continue;
      for (const y of crossings(P, x)) {
        // surface "vers le haut" : juste au-dessus c'est vide, juste en dessous c'est plein
        const solidBelow = o.type === 'terrain' ? inside(P, x, y - .05) : !inside(P, x, y - .05);
        if (solidBelow) take(y);
      }
    } else if (o.type === 'platform' || o.type === 'box' || o.type === 'seesaw') {
      const a = o.a || 0, hw = o.w / 2, hh = o.type === 'seesaw' ? SEESAW_T / 2 : o.h / 2;
      const dx = x - o.x, lx = dx / Math.cos(a);
      if (Math.abs(lx) <= hw) take(o.y + dx * Math.tan(a) + hh / Math.cos(a));
    } else if (o.type === 'ramp' && !o.a) {
      const u = (x - (o.x - o.w / 2)) / o.w;
      if (u >= 0 && u <= 1) take(o.y - o.h / 2 + u * o.h);
    }
  }
  return best;
}
// Voiture posée sur la surface sous (x, fromY), inclinée comme la pente
function car(type, x, objects, fromY = 30) {
  const y = surfaceY(objects, x, fromY), yl = surfaceY(objects, x - CAR.wheelX, fromY), yr = surfaceY(objects, x + CAR.wheelX, fromY);
  const ok = isFinite(yl) && isFinite(yr) && Math.abs(yr - yl) < 1.2;
  const a = ok ? Math.atan2(yr - yl, CAR.wheelX * 2) : 0;
  const base = ok ? Math.max(y, (yl + yr) / 2) : y;
  return { type, x: r2(x), y: r2((isFinite(base) ? base : 5) + CAR.rest / Math.cos(a) + .04), a: r2(a) };
}
function map(id, name, theme, objects, { cars: [xr, xb = -xr] = [-8.5], from = 30, gravity = 1, water = 0 } = {}) {
  return { id: 'c-' + id, name, theme, gravity, water, objects: [car('car1', xr, objects, from), car('car2', xb, objects, from), ...objects] };
}

export const BASE_MAPS = [
  // Pilule bosselée au-dessus de l'eau (les voitures partent des deux bouts)
  map('pilule', 'La pilule', 'rose', [
    island(symTop([[0, 5.6], [1.7, 4.9], [3.4, 5.6], [5.1, 4.9], [6.9, 5.8], [8.6, 6.4], [10.6, 6.5]]), 1.3, 1.2),
  ], { cars: [-9.4] }),

  // Grotte en forme de nuage
  map('nuage', 'Le nuage', 'random', [
    C([[-11.2, 6.5], [-10.6, 9.2], [-8, 10.8], [-5.6, 9.9], [-3, 11.3], [0, 11.8], [3, 11.3], [5.6, 9.9], [8, 10.8], [10.6, 9.2], [11.2, 6.5],
      [10.4, 3.9], [8.4, 2.7], [6.3, 3.6], [3.8, 2.4], [0, 2], [-3.8, 2.4], [-6.3, 3.6], [-8.4, 2.7], [-10.4, 3.9]]),
  ], { cars: [-8.2], from: 8 }),

  // Grotte « gélule » avec une plateforme au milieu : on se pousse dessus
  map('capsule', 'La gélule', 'random', [
    C([[-11.4, 6.6], [-10.8, 9.5], [-8.4, 11.2], [-4, 11.6], [4, 11.6], [8.4, 11.2], [10.8, 9.5], [11.4, 6.6], [10.8, 3.7], [8.4, 2], [4, 1.6], [-4, 1.6], [-8.4, 2], [-10.8, 3.7]]),
    { type: 'platform', x: 0, y: 5.2, w: 9.5, h: .9, a: 0 },
  ], { cars: [-3.4], from: 8 }),

  // Cuvette au fond ondulé + deux bascules
  map('bascules', 'Les bascules', 'random', [
    C([[-12.4, 14.5], [-11.9, 9.5], [-10.8, 5.6], [-9, 3.5], [-6.6, 3.1], [-4.5, 3.8], [-2.2, 2.8], [0, 2.5], [2.2, 2.8], [4.5, 3.8], [6.6, 3.1], [9, 3.5], [10.8, 5.6], [11.9, 9.5], [12.4, 14.5], [0, 16]]),
    ...sym({ type: 'seesaw', x: -4.9, y: 6, w: 7.6, a: 0 }),
  ], { cars: [-6.4], from: 9 }),

  // Grande île en collines
  map('collines', 'Les collines', 'random', [
    island(symTop([[0, 7], [1.8, 6.2], [3.4, 5.1], [5, 5.9], [6.4, 6.6], [7.8, 5.6], [9.3, 5.1], [11, 5.8]]), 1.2, 1),
  ], { cars: [-9.2] }),

  // Deux îles séparées par l'eau, deux tremplins pour sauter
  map('iles', 'Les deux îles', 'random', [
    ...sym(island([[-11.2, 5.4], [-9, 5.6], [-6.5, 5.3], [-4.4, 5.4], [-2.6, 5.2]], 1.5, .9)),
    ...sym({ type: 'ramp', x: -3.85, y: 5.86, w: 2, h: .9, a: 0 }),
  ], { cars: [-8.6] }),

  // Pont-bascule entre deux falaises
  map('pont', 'Le pont-bascule', 'random', [
    ...sym(T([[-12.2, 6.6], [-9, 6.8], [-6.6, 6.6], [-5.4, 6.2], [-5.6, 3.8], [-7, 1.4], [-10, 1], [-12.4, 2.4], [-12.8, 5]])),
    { type: 'seesaw', x: 0, y: 6.3, w: 9.4, a: 0, tilt: .22 },
  ], { cars: [-8.8] }),

  // Île plate avec deux tremplins face à face
  map('tremplins', 'Les tremplins', 'random', [
    island(symTop([[0, 4.4], [4, 4.5], [8, 4.7], [11, 5.1]]), 1.1, 1),
    ...sym({ type: 'ramp', x: -3.4, y: 5.05, w: 3, h: 1.2, a: 0 }),
  ], { cars: [-9] }),

  // Petit îlot rond : on se bat au bord de l'eau
  map('ilot', 'L\'îlot', 'random', [
    island(symTop([[0, 6.4], [2, 6.2], [4, 5.6], [5.8, 4.6]]), 1.6, 1.1),
  ], { cars: [-3.4] }),

  // Le grand U (demi-lune) : départ en haut des bords
  map('u', 'Le grand U', 'random', [
    T([...symTop([[0, 2.6], [2.6, 3], [5, 4.3], [7, 6.4], [8.4, 8.6], [9.4, 9.9], [10.6, 10.2], [12.1, 9.7]]),
      [12.5, 6], [11.8, 2.4], [9, .9], [4, .6], [-4, .6], [-9, .9], [-11.8, 2.4], [-12.5, 6]]),
  ], { cars: [-10.7] }),

  // Arène à étages : départ en hauteur
  map('etages', 'Les étages', 'random', [
    island(symTop([[0, 3.3], [3, 3.6], [6, 3.4], [8.5, 3.6], [11, 4.2]]), 1, .9),
    ...sym({ type: 'platform', x: -8, y: 7.2, w: 5, h: .7, a: 0 }),
    { type: 'platform', x: 0, y: 9.3, w: 4.4, h: .6, a: 0 },
  ], { cars: [-8.6], from: 9 }),

  // Pyramide de caisses au milieu
  map('caisses', 'Les caisses', 'random', [
    island(symTop([[0, 4], [4, 4.1], [8, 4.4], [11, 4.9]]), 1.1, 1),
    ...[-1.15, 0, 1.15].map(x => ({ type: 'box', x, y: 4.58, w: 1.1, h: 1.1, a: 0 })),
    ...[-.58, .58].map(x => ({ type: 'box', x, y: 5.7, w: 1.1, h: 1.1, a: 0 })),
    { type: 'box', x: 0, y: 6.82, w: 1.1, h: 1.1, a: 0 },
  ], { cars: [-8.8] }),

  // Flipper : bumpers qui renvoient tout
  map('flipper', 'Le flipper', 'random', [
    island(symTop([[0, 4.1], [3, 4.2], [6, 4.5], [9, 5], [11, 5.6]]), 1.1, 1),
    { type: 'bumper', x: 0, y: 5.1, w: 1.8 },
    ...sym({ type: 'bumper', x: -5, y: 8, w: 1.3 }),
  ], { cars: [-8.6] }),

  // Sur la Lune : gravité faible, cratères
  map('lune', 'Sur la Lune', 'espace', [
    island(symTop([[0, 5.2], [1.4, 4.4], [2.8, 4.5], [4, 5.4], [5.6, 5.6], [7, 4.8], [8.6, 4.9], [10, 5.6], [11, 6]]), 1.3, 1),
  ], { cars: [-8.2], gravity: .45 }),

  // Hélice au centre
  map('helice', 'L\'hélice', 'random', [
    island(symTop([[0, 3.8], [3, 4], [6, 4.5], [9, 5.2], [11, 6]]), 1.1, 1),
    { type: 'spinner', x: 0, y: 6.4, w: 5, a: 0, v: 1.3 },
  ], { cars: [-8.4] }),

  // Petite cuvette : combat rapproché
  map('cuvette', 'La cuvette', 'random', [
    C([[-9.4, 7], [-8.8, 9.8], [-6, 11.2], [0, 11.6], [6, 11.2], [8.8, 9.8], [9.4, 7], [8.6, 4.4], [6, 3], [0, 2.7], [-6, 3], [-8.6, 4.4]]),
  ], { cars: [-4.6], from: 8 }),

  // Dos d'âne géant au milieu
  map('dosdane', 'Le dos d\'âne', 'random', [
    island(symTop([[0, 8.2], [1.6, 7.7], [3.2, 6.2], [4.8, 4.8], [6.8, 4.3], [9, 4.4], [11, 5]]), 1.1, 1),
  ], { cars: [-8.4] }),

  // Toboggan : départ en haut, on se rentre dedans en bas
  map('toboggan', 'Le toboggan', 'random', [
    island(symTop([[0, 3.2], [2.5, 3.6], [5, 5], [7.4, 7.2], [9.4, 8.6], [10.8, 8.9], [11.8, 8.7]]), 1, .9),
  ], { cars: [-10.4] }),
];

// Map vierge pour l'éditeur
// Arènes agrandies (×1,45) : voitures plus petites par rapport à l'arène, comme l'original.
const ARENA_SCALE = 1.45;
for (const m of BASE_MAPS) {
  if (isFinite(m.water)) m.water *= ARENA_SCALE;
  for (const o of m.objects) {
    if (Array.isArray(o.points)) o.points = o.points.map(([x, y]) => [+(x * ARENA_SCALE).toFixed(2), +(y * ARENA_SCALE).toFixed(2)]);
    for (const k of ['x', 'y', 'w', 'h']) if (typeof o[k] === 'number') o[k] = +(o[k] * ARENA_SCALE).toFixed(2);
  }
  for (const o of m.objects) if (o.type === 'car1' || o.type === 'car2') {
    const c = car(o.type, o.x, m.objects.filter(q => q.type !== 'car1' && q.type !== 'car2'), o.y + 1);
    if (isFinite(c.y)) { o.y = c.y; o.a = c.a; }
  }
}

export function newMap() {
  const objects = [island(symTop([[0, 4.6], [3.5, 4.7], [7, 5], [10, 5.5]]), 1.2, 1)];
  return { name: '', theme: 'random', gravity: 1, water: 0, objects: [car('car1', -7.5, objects), car('car2', 7.5, objects), ...objects] };
}

// Une map perso peut être incomplète ou abîmée : on la rend jouable (éléments obligatoires, valeurs sûres).
export function prepareMap(m) {
  const src = (m && (m.objects ? m : m.data)) || newMap();
  const out = JSON.parse(JSON.stringify(src));
  out.id = m?.id ?? out.id; out.name = m?.name ?? out.name ?? ''; out.theme = m?.theme ?? out.theme ?? 'random';
  out.gravity = +out.gravity > 0 ? Math.min(2.5, Math.max(.25, +out.gravity)) : 1;
  out.water = isFinite(+out.water) ? Math.min(8, Math.max(-2, +out.water)) : 0;
  const fin = v => typeof v === 'number' && isFinite(v);
  const ok = o => o && typeof o.type === 'string' && (Array.isArray(o.points) || (fin(+o.x) && fin(+o.y)));
  out.objects = (out.objects || []).filter(ok).map(o => {
    const q = { ...o };
    if (Array.isArray(q.points)) {
      q.points = q.points.filter(p => Array.isArray(p) && fin(+p[0]) && fin(+p[1])).map(([x, y]) => [clampX(+x), clampY(+y)]);
      if (q.points.length) { const b = bbox(q.points); q.x = r2((b.x0 + b.x1) / 2); q.y = r2((b.y0 + b.y1) / 2); }
    } else { q.x = clampX(+q.x); q.y = clampY(+q.y); }
    if (q.w != null) q.w = Math.min(30, Math.max(.3, +q.w || 1));
    if (q.h != null) q.h = Math.min(20, Math.max(.3, +q.h || 1));
    if (q.a != null) q.a = fin(+q.a) ? +q.a : 0;
    return q;
  }).filter(o => !Array.isArray(o.points) || o.points.length >= 3);
  // éléments obligatoires
  const def = newMap().objects;
  if (!out.objects.some(o => ['terrain', 'cave', 'platform'].includes(o.type))) out.objects.push(...def.filter(o => o.type === 'terrain'));
  for (const t of ['car1', 'car2']) if (!out.objects.some(o => o.type === t)) out.objects.push({ ...def.find(o => o.type === t) });
  for (const o of out.objects) {
    if (['platform', 'ramp', 'box'].includes(o.type)) { o.w = o.w || 3; o.h = o.h || (o.type === 'box' ? 1 : .6); }
    if (['seesaw', 'spinner', 'bumper'].includes(o.type)) o.w = o.w || (o.type === 'bumper' ? 1.3 : 5);
  }
  // une voiture posée DANS un terrain plein serait coincée : on la remonte au-dessus
  const solids = out.objects.filter(o => o.type === 'terrain').map(outline).filter(P => P.length >= 3);
  for (const o of out.objects) {
    if (o.type !== 'car1' && o.type !== 'car2') continue;
    for (let k = 0; k < 80 && solids.some(P => inside(P, o.x, o.y - .45) || inside(P, o.x, o.y + .3)); k++) o.y = r2(o.y + .25);
  }
  return out;
}
const clampX = x => Math.min(40, Math.max(-40, x));
const clampY = y => Math.min(30, Math.max(-6, y));

// Problèmes d'une map (éditeur) -> [{ text, index }]
export function validateMap(m) {
  const out = [], objs = m.objects || [];
  const water = +m.water || 0;
  const solids = objs.filter(o => o.type === 'terrain' && Array.isArray(o.points) && o.points.length >= 3).map(o => outline(o));
  if (!objs.some(o => ['terrain', 'cave', 'platform'].includes(o.type))) out.push({ text: 'Ajoute un terrain : les voitures n\'ont rien sous les roues' });
  const cars = ['car1', 'car2'].map(t => objs.find(o => o.type === t));
  cars.forEach((c, i) => {
    if (!c) return;
    const name = i ? 'La voiture bleue' : 'La voiture rouge', index = objs.indexOf(c);
    if (solids.some(P => inside(P, c.x, c.y) || inside(P, c.x, c.y + .7))) out.push({ text: `${name} est enfoncée dans le terrain`, index });
    else if (c.y < water + .3) out.push({ text: `${name} est sous l'eau`, index });
    else if (!(surfaceY(objs, c.x, c.y + .5) > water)) out.push({ text: `${name} n'a rien sous les roues : elle tombe à l'eau`, index });
  });
  if (cars[0] && cars[1] && Math.abs(cars[0].x - cars[1].x) < 2.3 && Math.abs(cars[0].y - cars[1].y) < 1.5) out.push({ text: 'Les deux voitures se touchent au départ', index: objs.indexOf(cars[1]) });
  return out;
}

// Cadre à afficher pour une map : cadre standard agrandi si la map déborde (les grottes, qui entourent tout, ne comptent pas)
export function frameOf(m) {
  const F = { ...FRAME };
  const water = +m.water || 0;
  F.y0 = Math.min(F.y0, water - 1.3);
  for (const o of m.objects || []) {
    if (o.type === 'cave') continue;
    let b;
    if (o.points) { const P = outline(o); if (P.length < 3) continue; b = bbox(P); }
    else if (o.type === 'car1' || o.type === 'car2') b = { x0: o.x - 1.2, x1: o.x + 1.2, y0: o.y - .6, y1: o.y + 1.3 };
    else { const r = Math.max(o.w || 1, o.h || 1) / 2 + .2; b = { x0: o.x - r, x1: o.x + r, y0: o.y - r, y1: o.y + r }; }
    F.x0 = Math.min(F.x0, b.x0 - .4); F.x1 = Math.max(F.x1, b.x1 + .4); F.y1 = Math.max(F.y1, b.y1 + .6);
  }
  // cadre centré (symétrique) : les deux joueurs voient l'arène pareil
  const hx = Math.max(-F.x0, F.x1); F.x0 = -hx; F.x1 = hx;
  return F;
}
export { hill };
