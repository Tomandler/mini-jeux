// Ballgames : maps de base + map vierge (éditeur) + normalisation des maps perso.
// Format : { id, name, theme, goal, ball, gravity, objects: [{ type, x, y, w?, h?, a? }] }
// Repère : mètres, sol à y = 0, murs à x = ±13. Les joueurs (r1, r2, b1, b2) : y = 1.21 = posés au sol.
import { HALF, FEET, GOALS, BALLS, DEFAULT_BALL } from './defs.js';

const P = FEET;
const r2 = v => Math.round(v * 100) / 100;
// paire de buts collés aux murs (petit jour de 0,25 m : aucun ballon ne passe derrière)
const goals = (w, h, y = h / 2, inset = .25) => [
  { type: 'goalL', x: r2(-(HALF - inset - w / 2)), y, w, h },
  { type: 'goalR', x: r2(HALF - inset - w / 2), y, w, h },
];
// joueurs symétriques : xs = [arrière, avant]
const teams = (back = 6.2, front = 2.6, yb = P, yf = P) => [
  { type: 'r1', x: -back, y: yb }, { type: 'r2', x: -front, y: yf },
  { type: 'b1', x: back, y: yb }, { type: 'b2', x: front, y: yf },
];
const ball = (x = 0, y = 6) => ({ type: 'ball', x, y });
// symétrie gauche/droite d'un obstacle (la rampe miroir = rampe tournée de -90° avec w/h échangés)
const mirror = o => {
  const a = o.a || 0;
  if (o.type === 'ramp') return { ...o, x: -o.x, w: o.h, h: o.w, a: r2(-Math.PI / 2 - a) };
  const m = { ...o, x: -o.x };
  if ('a' in o) m.a = -a;
  if ('v' in o) m.v = -o.v;
  return m;
};
const sym = (...os) => os.flatMap(o => [o, mirror(o)]);
const map = (id, name, theme, goal, ballKind, gravity, objects) => ({ id: 'b-' + id, name, theme, goal, ball: ballKind, gravity, objects });

export const BASE_MAPS = [
  map('stade', 'Stade', 'stade', 'cage', 'soccer', 1, [...goals(2.6, 4), ball(), ...teams()]),

  map('salle', 'Basket en salle', 'random', 'hoop', 'basket', 1, [...goals(3.2, 5.6, 2.8, .5), ball(0, 6.5), ...teams(6.4, 2.6)]),

  map('plage', 'Beach volley', 'plage', 'beach', 'beach', 1, [...goals(3.4, 4.6), ball(0, 6.5), ...teams()]),

  map('us', 'Foot US', 'random', 'posts', 'rugby', 1, [...goals(3.2, 4.6), ball(0, 6.5), ...teams(6, 2)]),

  map('lune', 'Sur la Lune', 'espace', 'cage', 'soccer', .5, [...goals(2.6, 4), ball(0, 7),
    ...sym({ type: 'box', x: -5.5, y: 5.2, w: 2.6, h: .4, a: 0 }), ...teams()]),

  map('bascules', 'Bascules', 'random', 'cage', 'soccer', 1, [...goals(2.6, 4), ball(0, 7),
    ...sym({ type: 'seesaw', x: -5, y: .9, w: 4.6, a: 0 }), ...teams(8.3, 2)]),

  map('trampos', 'Trampolines', 'random', 'cage', 'soccer', 1, [...goals(2.6, 4.2), ball(0, 6.5),
    ...sym({ type: 'tramp', x: -4.6, y: .6, w: 2.2, a: 0 }), ...teams(7.4, 2.2)]),

  map('flipper', 'Flipper', 'neon', 'cage', 'soccer', 1, [...goals(2.6, 4), ball(0, 7.4),
    ...sym({ type: 'bumper', x: -1.9, y: 4.8, w: 1.1 }, { type: 'bumper', x: -5.4, y: 6.4, w: 1.2 }, { type: 'bumper', x: -8.4, y: 5.4, w: .9 }), ...teams()]),

  map('geant', 'Ballon géant', 'random', 'cage', 'giant', 1, [...goals(3.2, 5), ball(0, 6.5), ...teams(6.4, 3)]),

  map('helices', 'Hélices', 'random', 'cage', 'soccer', 1, [...goals(2.6, 4), ball(0, 7.5),
    ...sym({ type: 'spinner', x: -4.6, y: 5, w: 3.2, a: 0, v: -2.2 }), ...teams()]),

  map('plateformes', 'Plateformes', 'random', 'cage', 'soccer', 1, [...goals(2.6, 4), ball(0, 7.5),
    ...sym({ type: 'box', x: -6.4, y: 3.7, w: 2.6, h: .4, a: 0 }, { type: 'box', x: -2.6, y: 5.8, w: 2.4, h: .4, a: .13 }), ...teams()]),

  map('colline', 'La colline', 'random', 'cage', 'soccer', 1, [...goals(2.6, 4), ball(0, 7),
    ...sym({ type: 'ramp', x: -1.3, y: .45, w: 2.6, h: .9, a: 0 }), ...teams(6.6, 3.2)]),

  map('minibuts', 'Mini-buts', 'random', 'cage', 'soccer', 1, [...goals(1.8, 2.6), ball(), ...teams(5.8, 2.4)]),

  map('geants', 'Buts géants', 'random', 'cage', 'soccer', 1, [...goals(3.6, 6.6), ball(0, 7.5), ...teams(6, 2.6)]),

  map('tennis', 'Tennis rapide', 'random', 'cage', 'tennis', 1, [...goals(2.4, 3.6), ball(0, 6.5),
    { type: 'box', x: 0, y: .7, w: .24, h: 1.4, a: 0 }, ...teams(6.2, 2.6)]),

  map('dunk', 'Dunk', 'random', 'hoop', 'basket', 1, [...goals(3, 6, 3, .5), ball(0, 6.5),
    ...sym({ type: 'tramp', x: -7.4, y: .6, w: 2, a: 0 }), ...teams(5.2, 2.2)]),

  map('volcan', 'Volcan', 'lave', 'cage', 'soccer', 1.5, [...goals(2.6, 3.8), ball(0, 7.5),
    ...sym({ type: 'ramp', x: -1.1, y: .4, w: 2.2, h: .8, a: 0 }, { type: 'bumper', x: -5, y: 5.6, w: 1.1 }), ...teams(6.6, 3.4)]),

  map('moulin', 'Les moulins', 'ferme', 'cage', 'soccer', 1, [...goals(2.6, 4.2), ball(0, 7),
    ...sym({ type: 'spinner', x: -8.6, y: 5.9, w: 4.2, a: .6, v: -1.3 }), ...teams(6.6, 3)]),

  map('plagefolle', 'Plage folle', 'plage', 'beach', 'beach', .75, [...goals(3.4, 4.6), ball(0, 7),
    { type: 'seesaw', x: 0, y: .9, w: 4.4, a: 0 }, ...sym({ type: 'bumper', x: -5.5, y: 6, w: 1 }), ...teams(6.8, 3.4)]),

  map('apesanteur', 'Apesanteur', 'espace', 'hoop', 'basket', .6, [...goals(3.4, 6.2, 3.1, .5), ball(0, 7),
    ...sym({ type: 'bumper', x: -4.8, y: 5.4, w: 1 }), ...teams()]),
];

// Map vierge (éditeur)
export function newMap() {
  return { name: '', theme: 'random', goal: 'cage', ball: 'soccer', gravity: 1, objects: [...goals(2.6, 4), ball(), ...teams()] };
}

// Une map perso peut être incomplète : on la rend jouable (éléments obligatoires, valeurs par défaut).
export function prepareMap(m) {
  const src = m && (m.objects ? m : m.data) || newMap();
  const out = JSON.parse(JSON.stringify(src));
  out.id = m?.id ?? out.id; out.name = m?.name ?? out.name ?? ''; out.theme = m?.theme ?? out.theme ?? 'random';
  if (!GOALS[out.goal]) out.goal = 'cage';
  if (!BALLS[out.ball]) out.ball = DEFAULT_BALL[out.goal];
  out.gravity = +out.gravity > 0 ? Math.min(3, Math.max(.2, +out.gravity)) : 1;
  const ok = o => o && typeof o.type === 'string' && isFinite(o.x) && isFinite(o.y);
  out.objects = (out.objects || []).filter(ok).map(o => ({ ...o, x: clampX(+o.x), y: Math.min(16, Math.max(-.5, +o.y)) }));
  const def = newMap().objects;
  for (const t of ['goalL', 'goalR', 'ball', 'r1', 'r2', 'b1', 'b2']) {
    if (!out.objects.some(o => o.type === t)) out.objects.push({ ...def.find(o => o.type === t) });
  }
  for (const o of out.objects) {
    if (o.w != null) o.w = Math.max(.3, +o.w || 1);
    if (o.h != null) o.h = Math.max(.3, +o.h || 1);
    if ((o.type === 'goalL' || o.type === 'goalR') && (!o.w || !o.h)) { o.w = o.w || 2.6; o.h = o.h || 4; }
  }
  return out;
}
const clampX = x => Math.min(HALF - .2, Math.max(-HALF + .2, x));
