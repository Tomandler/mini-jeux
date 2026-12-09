// Ballgames : données pures partagées (physique, rendu, éditeur). Aucun accès DOM ici.

export const HALF = 13;             // murs à x = ±13 m (terrain de 26 m)
export const WORLD_W = HALF * 2;
export const CEIL = 18;             // plafond (au-dessus de l'écran : indicateur si le ballon sort)
export const FEET = 1.21;           // un joueur posé au sol a son "centre" (o.y) à 1,21 m

// ---------- Ballons ----------
// r : rayon (m) | density | rest : rebond | damp : freinage dans l'air | ellipse : rugby
export const BALLS = {
  soccer: { label: 'Foot', r: .42, density: 1, rest: .6, damp: .05, fill: '#fff' },
  basket: { label: 'Basket', r: .46, density: 1, rest: .78, damp: .05, fill: '#f47b20' },
  beach:  { label: 'Plage', r: .62, density: .2, rest: .72, damp: .4, fill: '#fff' },
  rugby:  { label: 'Rugby', r: .5, density: .9, rest: .55, damp: .05, ellipse: [.54, .38], fill: '#a0522d' },
  tennis: { label: 'Tennis', r: .27, density: 1.6, rest: .86, damp: .02, fill: '#d9f03c' },
  giant:  { label: 'Géant', r: 1.05, density: .14, rest: .55, damp: .12, fill: '#ff8fcf' },
};

// ---------- Styles de buts ----------
export const GOALS = { cage: 'Cage', hoop: 'Panier', posts: 'Poteaux US', beach: 'Triangle' };
export const OUTFIT = { cage: 'hair', hoop: 'band', posts: 'helmet', beach: 'cap' };
export const DEFAULT_BALL = { cage: 'soccer', hoop: 'basket', posts: 'rugby', beach: 'beach' };
export const GRAVITIES = [{ v: .5, label: 'Lune' }, { v: .75, label: 'Légère' }, { v: 1, label: 'Normale' }, { v: 1.5, label: 'Lourde' }];

// Géométrie d'un but. side = -1 (gauche, défendu par ROUGE) ou +1 (droite, défendu par BLEU).
// o = { x, y, w, h } (centre + taille). Le fond du but est côté mur, l'ouverture côté terrain.
// Renvoie { solids: [[x1,y1,x2,y2]] (barres solides), deco: [[...]] (barres dessinées seulement),
//           sensor: { x0, x1, y0, y1, down? }, net?: polygone du filet, rim?, rimLine? }
// down = le ballon doit traverser le haut du capteur en descendant (panier).
export function goalGeom(o, style, side) {
  const back = o.x + side * o.w / 2, mouth = o.x - side * o.w / 2;
  const bot = o.y - o.h / 2, top = o.y + o.h / 2;
  const xmin = Math.min(back, mouth), xmax = Math.max(back, mouth);
  const span = (a, b) => [Math.min(a, b), Math.max(a, b)];
  switch (style) {
    case 'hoop': {
      const rimY = bot + o.h * .55, rimEnd = back - side * Math.max(1.1, o.w * .72);
      const [sx0, sx1] = span(back - side * .12, rimEnd + side * .12);
      const pole = back + side * .3;
      return {
        solids: [[back, rimY - .7, back, top], [pole, bot, pole, top - .3]],
        deco: [[pole, top - .3, back, top - .3]],
        // petite rampe sous le panier : le ballon ne reste pas coincé dans le coin, il revient en jeu
        base: [[pole, bot], [back - side * 1.9, bot], [pole, bot + Math.min(1.2, o.h * .2)]],
        rim: [rimEnd, rimY], rimLine: [back, rimY, rimEnd, rimY],
        net: [[back, rimY], [rimEnd, rimY], [rimEnd + side * .2, rimY - .8], [back - side * .2, rimY - .8]],
        sensor: { x0: sx0, x1: sx1, y0: rimY - .8, y1: rimY - .02, down: true },
      };
    }
    case 'posts': {
      const barY = bot + o.h * .3;
      return {
        solids: [[xmin, barY, xmax, barY], [back, barY, back, top], [mouth, barY, mouth, top]],
        deco: [],
        // socle plein sous la barre (face avant inclinée) : le ballon ne se glisse pas dessous
        base: [[back, bot], [mouth - side * .5, bot], [mouth, barY], [back, barY]],
        sensor: { x0: xmin + .1, x1: xmax - .1, y0: barY + .05, y1: top },
      };
    }
    case 'beach': {
      const low = bot + o.h * .45;
      const [sx0, sx1] = span(back - side * .1, mouth + side * .35);
      return {
        solids: [[back, bot, back, top], [back, top, mouth, low]],
        deco: [[mouth, bot, mouth, low]],
        net: [[back, bot], [back, top], [mouth, low], [mouth, bot]],
        sensor: { x0: sx0, x1: sx1, y0: bot, y1: low - .1 },
      };
    }
    default: { // cage : poteau du fond + toit légèrement penché vers le terrain (le ballon ne reste pas dessus)
      const roof = top - Math.min(.35, o.h * .1);
      const [sx0, sx1] = span(back - side * .05, mouth + side * .45);
      return {
        solids: [[back, bot, back, top], [back, top, mouth, roof]],
        deco: [[mouth, bot, mouth, roof]],
        net: [[back, bot], [back, top], [mouth, roof], [mouth, bot]],
        sensor: { x0: sx0, x1: sx1, y0: bot, y1: roof - .15 },
      };
    }
  }
}

// Bascule : pied en triangle large qui remplit l'espace sous la planche (le ballon ne s'y coince pas)
export const SEESAW_TILT = .35;
export function seesawStand(o) {
  const top = .22, H = .9, b = Math.min(o.w / 2 - .15, (H - top) / Math.tan(SEESAW_TILT));
  return [[0, -top], [-b, -H], [b, -H]]; // repère local (pivot = 0,0), non tourné
}

// ---------- Types d'objets (éditeur + jeu) ----------
const ic = s => `<svg viewBox="0 0 40 40">${s}</svg>`;
const st = 'stroke="#1b1b2f" stroke-width="3.5" stroke-linejoin="round"';
const box = o => ({ hw: o.w / 2, hh: o.h / 2 });
const player = () => ({ hw: .45, hh: 1.3 });
export const TYPES = {
  goalL: { label: 'But rouge', resize: 'wh', rotate: false, deletable: false, bounds: box },
  goalR: { label: 'But bleu', resize: 'wh', rotate: false, deletable: false, bounds: box },
  ball:  { label: 'Ballon', resize: 'none', rotate: false, deletable: false, bounds: () => ({ hw: .5, hh: .5 }) },
  r1: { label: 'Rouge 1', resize: 'none', rotate: false, deletable: false, bounds: player },
  r2: { label: 'Rouge 2', resize: 'none', rotate: false, deletable: false, bounds: player },
  b1: { label: 'Bleu 1', resize: 'none', rotate: false, deletable: false, bounds: player },
  b2: { label: 'Bleu 2', resize: 'none', rotate: false, deletable: false, bounds: player },
  box: { label: 'Bloc', palette: true, resize: 'wh', rotate: true, deletable: true, bounds: box,
    make: (x, y) => ({ x, y, w: 3, h: .5, a: 0 }), icon: ic(`<rect x="4" y="14" width="32" height="12" rx="4" fill="#8a8fb8" ${st}/>`) },
  ramp: { label: 'Rampe', palette: true, resize: 'wh', rotate: true, deletable: true, bounds: box,
    make: (x, y) => ({ x, y, w: 3, h: 1.5, a: 0 }), icon: ic(`<path d="M4 32 H36 V10Z" fill="#ffb02e" ${st}/>`) },
  bumper: { label: 'Bumper', palette: true, resize: 'r', rotate: false, deletable: true, bounds: o => ({ hw: o.w / 2, hh: o.w / 2 }),
    make: (x, y) => ({ x, y, w: 1.2 }), icon: ic(`<circle cx="20" cy="20" r="13" fill="#ff5d8f" ${st}/><circle cx="20" cy="20" r="5" fill="#fff"/>`) },
  tramp: { label: 'Trampoline', palette: true, resize: 'w', rotate: true, deletable: true, bounds: o => ({ hw: o.w / 2, hh: .3 }),
    make: (x, y) => ({ x, y, w: 2.4, a: 0 }), icon: ic(`<rect x="4" y="14" width="32" height="8" rx="4" fill="#6dffb3" ${st}/><path d="M9 22 L6 34 M31 22 L34 34" ${st}/>`) },
  seesaw: { label: 'Bascule', palette: true, resize: 'w', rotate: true, deletable: true, bounds: o => ({ hw: o.w / 2, hh: .25 }),
    make: (x, y) => ({ x, y, w: 5, a: 0 }), icon: ic(`<rect x="3" y="14" width="34" height="7" rx="3" fill="#c97a3a" ${st} transform="rotate(-12 20 18)"/><path d="M14 34 L20 22 L26 34Z" fill="#555" ${st}/>`) },
  spinner: { label: 'Hélice', palette: true, resize: 'w', rotate: true, deletable: true, bounds: o => ({ hw: o.w / 2, hh: .2 }),
    make: (x, y) => ({ x, y, w: 3.5, a: 0 }), icon: ic(`<rect x="3" y="17" width="34" height="6" rx="3" fill="#7be0ff" ${st}/><circle cx="20" cy="20" r="4" fill="#1b1b2f"/><path d="M8 9 a14 14 0 0 1 10 -4 M32 31 a14 14 0 0 1 -10 4" fill="none" ${st}/>`) },
};
