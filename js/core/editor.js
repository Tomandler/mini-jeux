// ÉDITEUR DE MAPS GÉNÉRIQUE, partagé par tous les jeux.
// Le jeu fournit un « spec » qui décrit ses éléments ; l'éditeur gère tout le reste : palette (toucher OU glisser
// un outil sur le terrain), sélection, déplacement, redimensionnement, rotation, sommets, aimantation (grille +
// repères d'alignement + miroir), zoom à 2 doigts, annuler / rétablir, propriétés, thème, réglages, nom,
// enregistrement, « Mes maps » (vignettes), validation, test, brouillon auto-sauvegardé.
//
// createEditor(host, spec) -> { destroy() }
//
// spec = {
//   gameId,                         // clé de stockage (userMaps.list(gameId) = maps perso, tirées au hasard en jeu)
//   newMap() -> map,                // map vierge
//   baseMaps: [map],                // maps de base (on peut partir d'une copie)
//   types: { [type]: TYPE },        // voir plus bas
//   settings?: [{ key, label, options: [{ v, label, icon? }] }],   // réglages globaux de la map (ballon, gravité…)
//   view(w, h) -> { s, toScreen(x,y)->[sx,sy], toWorld(sx,sy)->[x,y] },   // vue monde <-> écran pour un canvas w×h
//   draw(ctx, map, theme, view, w, h, t),                                 // dessine la map entière (fond compris)
//   validate?(map) -> [ 'message' | { text, index?, obj? } ],   // problèmes (index = rang dans map.objects)
//   grid?: number,                  // pas de la grille aimantée (unités monde). Défaut : ≈ 26 px à l'écran
//   fine?: number,                  // pas d'arrondi sans aimant (défaut grid / 5)
//   limits?: { w:[min,max], h:[min,max] },   // tailles min / max par défaut (unités monde)
//   unit?: 'm',                     // unité affichée dans les bulles de taille
//   axisX?: number,                 // axe de symétrie (repère « miroir ») ; défaut : milieu de la vue
//   symmetryDefault?: bool,         // mode Symétrie actif par défaut (bouton « Symétrie » ; mémorisé par jeu)
//   mirrorPairs?: { typeA: 'typeB' } // paires fixes en miroir (ex. { goalL: 'goalR', r1: 'b1' }) ; les autres types
// }                                 // non supprimables (ex. ballon) restent sur l'axe en mode Symétrie
//
// SYMÉTRIE : en mode Symétrie, modifier / ajouter / supprimer un objet fait pareil à son jumeau miroir (créé au besoin,
// lié par o.pair = id commun). Objet posé sur l'axe = son propre miroir (reste centré, rotation par quarts de tour ;
// sommets appariés pour un objet à sommets). « Symétriser » recopie le côté gauche sur le droit (annulable).
// Miroir par défaut : x -> 2·axe − x, a -> −a, points [[x,y]] -> [[2·axe−x, y]] en ordre inverse ;
// un type peut fournir mirror(o, axe) -> o' (ex. rampe : rotation −90° et w/h échangés).
//
// TYPE = {
//   label, icon? (SVG 40×40), palette? (dans la palette), deletable?, rotate?, make(x, y) -> objet (sans .type),
//   resize: 'none' | 'w' | 'h' | 'wh' | 'r' | 'points',
//   bounds(o) -> { hw, hh }        // demi-tailles dans le repère local de l'objet (inutile pour 'points')
//   limits?: { w:[min,max], h:[min,max] },
//   mirror?(o, axisX) -> o',       // miroir gauche/droite sur mesure (voir SYMÉTRIE)
//   props?: [ PROP ],              // panneau de propriétés de l'objet sélectionné
// }
// PROP = { key, label, default?,                      // valeur lue : o[key] ?? default
//          options: [{ v, label, icon? }]            // boutons segmentés…
//          | min, max, step, format?(v),             // …ou un compteur − / +
//          get?(o) -> v, set?(o, v) }                // accès personnalisé (ex. sens + vitesse d'une même valeur)
//
// OBJETS À SOMMETS (resize: 'points') — contrat :
//   o = { type, points: [[x, y], …], x, y }   points en coordonnées MONDE absolues (pas relatives à x/y).
//   x / y : centre de la boîte englobante, tenu à jour par l'éditeur (informatif ; le jeu peut l'ignorer).
//   Options du TYPE : closed: true (polygone fermé) | false (ligne) ; smooth: true (le jeu trace une courbe lissée
//   passant par les sommets ; l'éditeur la montre via spec.draw) ; minPoints (défaut 2), maxPoints (défaut 64) ;
//   rotate: true -> poignée de rotation autour du centre ; thickness?(o) -> épaisseur monde (aide le toucher d'une ligne).
//   Éditeur : une poignée par sommet (déplaçable), poignées « + » au milieu des segments (glisser = nouveau sommet),
//   toucher un segment de l'objet sélectionné = ajoute un sommet, boutons « + point » / « − point » (sommet choisi),
//   double-toucher un sommet = le supprimer (jamais sous minPoints). Déplacer l'objet déplace tous les sommets.
//   Toucher : intérieur du polygone (fermé) ou proximité de la ligne.
//   Exemple : { type: 'terrain', x: 0, y: 1, points: [[-4,0],[-3,1.6],[3,1.6],[4,0]] }
//   tracePoints(ctx, pts, {closed, smooth}) / samplePoints(...) ci-dessous : tracé lissé partageable par le jeu.
//
// map = { id?, name, theme ('random' | id de thème), objects: [{ type, x, y, w?, h?, a?, … }], …settings }
// Brouillon : store 'draft.<gameId>' (+ 'draftBase.<gameId>' = dernier état enregistré, pour « non enregistré »).
import { THEMES, themeById } from './themes.js';
import { store, userMaps } from './store.js';
import { createCanvas, loop } from './render.js';
import { burst, bump, reduced } from './anim.js';

const J = JSON.stringify;
const clone = o => JSON.parse(J(o));
const INK = '#1b1b2f', PINK = '#ff2d87', YEL = '#ffd23f', CYAN = '#7be0ff', BAD = '#ff3b30';
const HIT = 24;          // rayon tactile des poignées (zone de 48 px)
const ROT_D = 38;        // distance poignée de rotation / objet (px)
const PAD = 7;           // marge du cadre de sélection (px)
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const r4 = v => Math.round(v * 1e4) / 1e4;
const fmt = v => String(Math.round(v * 100) / 100).replace('.', ',');
const normA = a => { a %= Math.PI * 2; if (a > Math.PI) a -= Math.PI * 2; if (a <= -Math.PI) a += Math.PI * 2; return a; };
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const isUserId = id => typeof id === 'string' && id.startsWith('u');
const newId = () => 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// ---------- Icônes ----------
const sv = (d, x = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" ${x}>${d}</svg>`;
const IC = {
  x: sv('<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>', 'stroke-width="3.4"'),
  undo: sv('<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'),
  redo: sv('<path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>'),
  grid: sv('<rect x="3.5" y="3.5" width="17" height="17" rx="3.5"/><path d="M3.5 9.2h17M3.5 14.8h17M9.2 3.5v17M14.8 3.5v17"/>', 'stroke-width="2.2"'),
  trash: sv('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>'),
  dup: sv('<rect x="8.5" y="8.5" width="12" height="12" rx="3"/><path d="M15.5 8.5V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.5a2 2 0 0 0 2 2h2.5"/>'),
  folder: sv('<path d="M3 7.5a2 2 0 0 1 2-2h4l2 2.2h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'),
  save: sv('<path d="M5 3.5h10.5l4 4V18.5a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2v-13a2 2 0 0 1 .5-2z"/><path d="M8 3.5v4.5h7V3.5M7.5 20.5v-6h9v6"/>'),
  play: '<svg viewBox="0 0 24 24"><path d="M7 4.5v15a1.2 1.2 0 0 0 1.8 1l12-7.5a1.2 1.2 0 0 0 0-2l-12-7.5A1.2 1.2 0 0 0 7 4.5z" fill="currentColor"/></svg>',
  sliders: sv('<path d="M4 7h8.5M17.5 7H20M4 17h2.5M11.5 17H20"/><circle cx="15" cy="7" r="2.5"/><circle cx="9" cy="17" r="2.5"/>'),
  plus: sv('<path d="M12 5v14M5 12h14"/>', 'stroke-width="3.2"'),
  minus: sv('<path d="M5 12h14"/>', 'stroke-width="3.2"'),
  check: sv('<path d="M5 12.5l4.5 4.5L19 7.5"/>', 'stroke-width="3.4"'),
  eraser: sv('<path d="M8.5 20.5H20"/><path d="M4.6 15.4l9.2-9.2a2 2 0 0 1 2.8 0l2.2 2.2a2 2 0 0 1 0 2.8L11.5 18.5h-4z"/><path d="M9 11l5 5"/>'),
  fit: sv('<path d="M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4"/>'),
  pencil: sv('<path d="M4 20l1-4.6L15.6 4.8a2 2 0 0 1 2.8 0l.8.8a2 2 0 0 1 0 2.8L8.6 19z"/><path d="M13.5 7l3.5 3.5"/>'),
  lock: sv('<rect x="5" y="11" width="14" height="9.5" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'),
  rot: sv('<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 3.5v5h-5"/>'),
  warn: sv('<path d="M12 3.5l9.5 17h-19z"/><path d="M12 10v4.5M12 17.6v.01"/>'),
  palette: sv('<path d="M12 3a9 9 0 1 0 0 18c1.3 0 1.9-1 1.4-2.1l-.3-.7c-.5-1.1.3-2.2 1.5-2.2H17a4 4 0 0 0 4-4c0-5-4-9-9-9z"/><circle cx="7.6" cy="11" r=".9" fill="currentColor"/><circle cx="10.2" cy="7" r=".9" fill="currentColor"/><circle cx="15" cy="7.6" r=".9" fill="currentColor"/>'),
  sym: sv('<path d="M12 2.5v19" stroke-dasharray="2.6 3.2" stroke-width="2.2"/><path d="M9 6.5L3 17.5h6z"/><path d="M15 6.5l6 11h-6z"/>'),
  mirror: sv('<path d="M12 2.5v19" stroke-dasharray="2.6 3.2" stroke-width="2.2"/><path d="M8.6 7L3 17h5.6z" fill="currentColor"/><path d="M15 12h6M18.4 9l3 3-3 3"/>'),
  ptAdd: sv('<path d="M3 18l7-9 5 5 6-8"/><circle cx="10" cy="9" r="2.2" fill="currentColor"/><path d="M17.5 14.5v6M14.5 17.5h6"/>', 'stroke-width="2.4"'),
  ptDel: sv('<path d="M3 18l7-9 5 5 6-8"/><circle cx="10" cy="9" r="2.2" fill="currentColor"/><path d="M14.5 17.5h6"/>', 'stroke-width="2.4"'),
  hand: '<svg viewBox="0 0 24 24"><path d="M9 11V5.5a1.5 1.5 0 0 1 3 0V10l.2-1.3a1.5 1.5 0 0 1 3 .3v1.4a1.5 1.5 0 0 1 3 .2v1.2a1.5 1.5 0 0 1 3 .3V15a7 7 0 0 1-7 7h-1a6 6 0 0 1-4.7-2.3L5 15.6a1.6 1.6 0 0 1 2.4-2.1L9 15z" fill="#fff" stroke="#1b1b2f" stroke-width="1.6" stroke-linejoin="round"/></svg>',
  dice: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="5" fill="#fff" stroke="#1b1b2f" stroke-width="2.2"/><g fill="#1b1b2f"><circle cx="8" cy="8" r="1.7"/><circle cx="16" cy="16" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="16" cy="8" r="1.7"/><circle cx="8" cy="16" r="1.7"/></g></svg>',
  empty: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><rect x="3.5" y="3.5" width="17" height="17" rx="4" stroke-dasharray="3.5 3.2"/><path d="M12 8.5v7M8.5 12h7"/></svg>',
};

// ---------- Géométrie des objets à sommets (exportée : utile au jeu) ----------
// Trace un chemin passant par les sommets ; smooth = Catmull-Rom (courbe qui passe par chaque sommet).
export function tracePoints(ctx, pts, { closed = false, smooth = false } = {}) {
  const n = pts.length; if (!n) return;
  ctx.moveTo(pts[0][0], pts[0][1]);
  if (!smooth || n < 3) { for (let i = 1; i < n; i++) ctx.lineTo(pts[i][0], pts[i][1]); if (closed) ctx.closePath(); return; }
  const P = i => closed ? pts[(i + n) % n] : pts[clamp(i, 0, n - 1)];
  for (let i = 0, m = closed ? n : n - 1; i < m; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    ctx.bezierCurveTo(p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6, p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6, p2[0], p2[1]);
  }
  if (closed) ctx.closePath();
}
// Polyligne approchant le même tracé (k points par segment) -> [[x, y], …]
export function samplePoints(pts, { closed = false, smooth = false } = {}, k = 8) {
  const n = pts.length;
  if (!smooth || n < 3) return pts.map(p => [p[0], p[1]]);
  const P = i => closed ? pts[(i + n) % n] : pts[clamp(i, 0, n - 1)], out = [];
  for (let i = 0, m = closed ? n : n - 1; i < m; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    for (let j = 0; j < k; j++) {
      const t = j / k, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map(c => .5 * (2 * p1[c] + (-p0[c] + p2[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t3)));
    }
  }
  if (!closed) out.push([pts[n - 1][0], pts[n - 1][1]]);
  return out;
}
const segDist = (x, y, a, b) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy;
  const t = L ? clamp(((x - a[0]) * dx + (y - a[1]) * dy) / L, 0, 1) : 0;
  return { d: Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy), t };
};
const inPoly = (P, x, y) => {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [xi, yi] = P[i], [xj, yj] = P[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
};
const bboxOf = P => {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [x, y] of P) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return { x0, x1, y0, y1 };
};

export function createEditor(host, spec) {
  const { stage } = host;
  const T = spec.types || {};
  const gid = spec.gameId;
  const DK = 'draft.' + gid, BK = 'draftBase.' + gid;
  const tdef = o => T[o?.type] || { label: o?.type || '?', resize: 'none' };
  const isPts = o => tdef(o).resize === 'points';

  // ---------- Normalisation ----------
  function fixPts(o) {
    if (!Array.isArray(o.points)) o.points = [];
    o.points = o.points.filter(p => Array.isArray(p) && isFinite(p[0]) && isFinite(p[1])).map(p => [+p[0], +p[1]]);
    if (o.points.length) { const b = bboxOf(o.points); o.x = r4((b.x0 + b.x1) / 2); o.y = r4((b.y0 + b.y1) / 2); }
  }
  function normalize(m) {
    m = m && typeof m === 'object' ? m : spec.newMap();
    if (!Array.isArray(m.objects)) m.objects = [];
    m.objects = m.objects.filter(o => o && typeof o.type === 'string');
    for (const o of m.objects) if (isPts(o)) fixPts(o);
    if (m.theme == null) m.theme = 'random';
    if (m.name == null) m.name = '';
    return m;
  }

  // ---------- État ----------
  let map = normalize(clone(host.opts?.map || store.get(DK, null) || spec.newMap()));
  let baseJSON = store.get(BK, null);
  if (typeof baseJSON !== 'string') baseJSON = J(normalize(spec.newMap()));
  const snapOf = () => J({ ...map, name: '' });
  let hist = [snapOf()], hi = 0;
  let sel = null, selPt = -1;
  let snapOn = store.get('ed.snap', true) !== false;
  let symOn = !!store.get('ed.sym.' + gid, !!spec.symmetryDefault);
  const PT = {};      // paires fixes (ex. but rouge <-> but bleu)
  for (const [a, b] of Object.entries(spec.mirrorPairs || {})) { PT[a] = b; PT[b] = a; }
  let sweep = 0;
  let issues = [], bad = new Set();
  const cam = { z: 1, x: 0, y: 0 };
  let camAnim = null;
  let G = null, pinch = null, CG = null;       // geste en cours sur le terrain / pincement / ajout par glisser
  const ptrs = new Map();
  let guides = { x: [], y: [], m: [] }, bubble = null;
  const rings = [];
  let modal = 0, dead = false, blockClick = 0, lastTap = null, abIn = performance.now();
  const timers = new Set(), cleanups = [];
  const later = (ms, fn) => { const id = setTimeout(() => { timers.delete(id); if (!dead) fn(); }, ms); timers.add(id); return id; };
  const persist = () => { store.set(DK, map); store.set(BK, baseJSON); };
  const dirty = () => J(map) !== baseJSON;

  // ---------- DOM ----------
  const { cv, ctx, fit, remove } = createCanvas(stage);
  const ui = el('div', 'ui editor');
  stage.hud.append(ui);
  const probe = el('div', 'ed-probe'); ui.append(probe);

  // barre du haut
  const top = el('div', 'ed-top');
  const bQuit = btn(IC.x, 'ed-quit', () => doQuit(), 'Quitter l\'éditeur');
  const nameBox = el('label', 'ed-namebox', IC.pencil);
  const nameIn = el('input', 'ed-name'); nameIn.placeholder = 'Nom de ta map'; nameIn.maxLength = 24; nameIn.value = map.name || '';
  nameIn.enterKeyHint = 'done'; nameIn.autocomplete = 'off'; nameIn.spellcheck = false;
  nameIn.oninput = () => { map.name = nameIn.value; persist(); refresh(); };
  nameIn.onkeydown = e => { if (e.key === 'Enter') nameIn.blur(); e.stopPropagation(); };
  nameBox.append(nameIn);
  const bTheme = btn('<span class="ed-tthumb"><canvas></canvas></span><span class="ed-lbl"></span>', 'ed-chip theme', () => openThemes(), 'Thème');
  const themeCv = bTheme.querySelector('canvas');
  const bRules = (spec.settings || []).length ? btn(`${IC.sliders}<span class="ed-lbl">Règles</span>`, 'ed-chip rules', () => openRules(), 'Règles de la map') : null;
  const bMaps = btn(`${IC.folder}<span class="ed-lbl">Mes maps</span><b class="ed-badge"></b>`, 'ed-btn maps', () => openMaps(), 'Mes maps');
  const bSave = btn(`<span class="ed-ico">${IC.save}</span><span class="ed-lbl">Enregistrer</span><i class="ed-dot"></i>`, 'ed-btn save', () => doSave(), 'Enregistrer');
  const bTest = btn(`${IC.play}<span class="ed-lbl">TESTER</span>`, 'ed-btn test', () => doTest(), 'Tester la map');
  top.append(bQuit, nameBox, bTheme, ...(bRules ? [bRules] : []), el('i', 'ed-sp'), bMaps, bSave, bTest);
  ui.append(top);

  // palette (gauche)
  const pal = el('div', 'ed-pal');
  pal.append(el('div', 'ed-pal-h', 'AJOUTER'));
  for (const [type, t] of Object.entries(T)) {
    if (!t.palette || !t.make) continue;
    const b = btn(`${t.icon || ''}<span>${esc(t.label)}</span>`, 'ed-tool', () => addAtCenter(type, b), t.label);
    b.dataset.type = type;
    pal.append(b);
  }
  ui.append(pal);
  pal.addEventListener('scroll', () => pal.classList.toggle('more', pal.scrollHeight > pal.clientHeight + pal.scrollTop + 4));
  scroller(pal, { onSide: (s, p) => { const tool = s.target.closest?.('.ed-tool'); if (tool) startCreate(tool.dataset.type, tool, s.id, s.pt, p); } });

  // colonne de droite
  const side = el('div', 'ed-side');
  const bUndo = btn(`${IC.undo}<span>Annuler</span>`, 'ed-sbtn', () => undo(), 'Annuler');
  const bRedo = btn(`${IC.redo}<span>Rétablir</span>`, 'ed-sbtn', () => redo(), 'Rétablir');
  const bGrid = btn(`${IC.grid}<span>Aimant</span>`, 'ed-sbtn grid', () => {
    snapOn = !snapOn; store.set('ed.snap', snapOn); refresh(); bump(bGrid, 1.15);
    say(snapOn ? 'Aimant activé : grille + alignements' : 'Aimant coupé : placement libre');
  }, 'Grille aimantée');
  const bFit = btn(`${IC.fit}<span>Recentrer</span>`, 'ed-sbtn fitb', () => zoomTo(1, 0, 0), 'Recentrer la vue');
  const bClear = btn(`${IC.eraser}<span>Tout effacer</span>`, 'ed-sbtn clear', () => clearAll(), 'Tout effacer');
  const bSym = btn(`${IC.sym}<span>Symétrie</span>`, 'ed-sbtn sym', () => {
    symOn = !symOn; store.set('ed.sym.' + gid, symOn); refresh(); bump(bSym, 1.15);
    if (symOn) sweep = performance.now();
    say(symOn ? 'Symétrie : chaque élément a son jumeau en miroir' : 'Symétrie coupée : chaque côté est libre');
  }, 'Symétrie gauche / droite');
  const bMirror = btn(`${IC.mirror}<span>Symétriser</span>`, 'ed-sbtn mirror', () => mirrorAll(), 'Recopier la gauche sur la droite');
  side.append(bUndo, bRedo, bGrid, bSym, bMirror, bFit, bClear);
  ui.append(side);
  scroller(side);

  // carte contextuelle (objet sélectionné)
  const card = el('div', 'ed-card');
  const cardIn = el('div', 'ed-card-in');
  card.append(cardIn); ui.append(card);
  let cardKey = '', cardPos = '', cardHide = false;

  const ghost = el('div', 'ed-ghost'); ui.append(ghost);
  const toast = el('div', 'ed-toast'); ui.append(toast);
  function say(msg, kind = '') {
    toast.className = 'ed-toast ' + kind; toast.innerHTML = msg;
    void toast.offsetWidth; toast.classList.add('on');
    clearTimeout(say.t); say.t = later(1900, () => toast.classList.remove('on'));
  }

  // bulle d'aide au premier lancement
  let hint = null;
  if (!store.get('ed.hinted', false) && pal.querySelector('.ed-tool')) {
    hint = el('div', 'ed-hint', `<i>${IC.hand}</i><span>Touche ou <b>glisse</b> un élément<br>sur le terrain</span>`);
    ui.append(hint);
    later(9000, hideHint);
  }
  function hideHint() { if (!hint) return; store.set('ed.hinted', true); const h = hint; hint = null; h.classList.add('out'); later(400, () => h.remove()); }

  // ---------- Mise en page : le terrain garde le ratio de l'écran de jeu (ce qu'on voit = ce qu'on joue) ----------
  let L = null, needLayout = true;
  function layout() {
    const { w, h } = stage.size();
    ui.classList.toggle('ed-s', w < 940); ui.classList.toggle('ed-xs', w < 720); ui.classList.toggle('ed-l', w >= 1000 && h >= 600);
    const y0 = top.offsetTop + top.offsetHeight + 2, y1 = probe.offsetTop;
    const x0 = pal.offsetLeft + pal.offsetWidth + 10, x1 = side.offsetLeft - 10;
    const ar = w / Math.max(1, h);
    let AW = Math.max(60, x1 - x0), AH = AW / ar;
    if (AH > y1 - y0) { AH = Math.max(40, y1 - y0); AW = AH * ar; }
    AW = Math.floor(AW); AH = Math.floor(AH);
    const ox = Math.round(x0 + (x1 - x0 - AW) / 2), oy = Math.round(y0 + (y1 - y0 - AH) / 2);
    const v = spec.view(AW, AH);
    const s = v.s || Math.hypot(...[0, 1].map(i => v.toScreen(1, 0)[i] - v.toScreen(0, 0)[i]));
    const yUp = v.toScreen(0, 1)[1] < v.toScreen(0, 0)[1];
    const [wx0, wy0] = v.toWorld(0, 0), [wx1, wy1] = v.toWorld(AW, AH);
    const wb = { x0: Math.min(wx0, wx1), x1: Math.max(wx0, wx1), y0: Math.min(wy0, wy1), y1: Math.max(wy0, wy1) };
    const grid = spec.grid || niceStep(26 / s);
    L = { w, h, ox, oy, AW, AH, v, s, yUp, wb, grid, fine: spec.fine || grid / 5, axisX: spec.axisX ?? v.toWorld(AW / 2, 0)[0],
      x0: pal.offsetLeft + pal.offsetWidth + 6, x1: side.offsetLeft - 6, y0, y1 };
    ui.style.setProperty('--abx', ox + 'px'); ui.style.setProperty('--aby', oy + 'px');
    ui.style.setProperty('--abw', AW + 'px'); ui.style.setProperty('--abh', AH + 'px'); ui.style.setProperty('--ar', (w / Math.max(1, h)).toFixed(4));
    clampCam();
    for (const sc of [pal, side]) sc.classList.toggle('more', sc.scrollHeight > sc.clientHeight + sc.scrollTop + 4);
    needLayout = false;
  }
  const ppm = () => L.s * cam.z;
  const w2s = (x, y) => { const [a, b] = L.v.toScreen(x, y); return [L.ox + cam.x + a * cam.z, L.oy + cam.y + b * cam.z]; };
  const s2w = (sx, sy) => L.v.toWorld((sx - L.ox - cam.x) / cam.z, (sy - L.oy - cam.y) / cam.z);
  const inBoard = p => p.x >= L.ox && p.x <= L.ox + L.AW && p.y >= L.oy && p.y <= L.oy + L.AH;
  const upS = () => L.yUp ? 1 : -1;               // +1 : y monde vers le haut de l'écran
  function clampCam() {
    if (!L) return;
    cam.z = clamp(cam.z, 1, 4);
    cam.x = clamp(cam.x, L.AW - L.AW * cam.z, 0); cam.y = clamp(cam.y, L.AH - L.AH * cam.z, 0);
  }
  function zoomTo(z, x, y) {
    camAnim = { t0: performance.now(), from: { ...cam }, to: { z, x, y } };
    if (reduced()) { Object.assign(cam, { z, x, y }); camAnim = null; clampCam(); }
  }

  // ---------- Objets : repères, bornes, poignées ----------
  const bounds = o => { try { return tdef(o).bounds?.(o) || { hw: .5, hh: .5 }; } catch { return { hw: .5, hh: .5 }; } };
  const local = (o, x, y) => { const a = -(o.a || 0), dx = x - o.x, dy = y - o.y; return [dx * Math.cos(a) - dy * Math.sin(a), dx * Math.sin(a) + dy * Math.cos(a)]; };
  const world = (o, lx, ly) => { const a = o.a || 0; return [o.x + lx * Math.cos(a) - ly * Math.sin(a), o.y + lx * Math.sin(a) + ly * Math.cos(a)]; };
  const ptsPath = o => { const t = tdef(o); return t.smooth ? samplePoints(o.points, { closed: !!t.closed, smooth: true }, 6) : o.points; };
  function moveTo(o, x, y) {
    if (isPts(o)) { const dx = x - o.x, dy = y - o.y; o.points = o.points.map(([px, py]) => [r4(px + dx), r4(py + dy)]); }
    o.x = r4(x); o.y = r4(y);
  }
  function hitObj(o, x, y, tol) {
    if (isPts(o)) {
      const t = tdef(o), P = ptsPath(o), n = P.length; if (!n) return false;
      const th = (t.thickness ? +t.thickness(o) || 0 : 0) / 2;
      if (t.closed && n >= 3 && inPoly(P, x, y)) return true;
      if (n === 1) return Math.hypot(x - P[0][0], y - P[0][1]) <= tol + th;
      for (let i = 0, m = t.closed ? n : n - 1; i < m; i++) if (segDist(x, y, P[i], P[(i + 1) % n]).d <= tol + th) return true;
      return false;
    }
    const b = bounds(o), [lx, ly] = local(o, x, y);
    return Math.abs(lx) <= Math.max(b.hw + tol * .35, tol) && Math.abs(ly) <= Math.max(b.hh + tol * .35, tol);
  }
  const objectsAt = (x, y, tol) => { const r = []; for (let i = map.objects.length - 1; i >= 0; i--) if (hitObj(map.objects[i], x, y, tol)) r.push(map.objects[i]); return r; };
  // coins du cadre de sélection (écran)
  function frameOf(o) {
    if (isPts(o)) {
      const S = o.points.map(p => w2s(p[0], p[1])); if (!S.length) return [];
      const b = bboxOf(S);
      return [[b.x0 - PAD, b.y0 - PAD], [b.x1 + PAD, b.y0 - PAD], [b.x1 + PAD, b.y1 + PAD], [b.x0 - PAD, b.y1 + PAD]];
    }
    const b = bounds(o), pw = PAD / ppm(), u = upS();
    return [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([sx, sy]) => w2s(...world(o, sx * (b.hw + pw), u * sy * (b.hh + pw))));
  }
  // poignées de l'objet sélectionné (écran) : { k: 'rot'|'res'|'pt'|'mid', i?, x, y }
  function handlesOf(o) {
    const t = tdef(o), H = [];
    if (isPts(o)) {
      const P = o.points, n = P.length, S = P.map(p => w2s(p[0], p[1]));
      S.forEach(([x, y], i) => H.push({ k: 'pt', i, x, y }));
      if (n < (t.maxPoints || 64)) for (let i = 0, m = t.closed ? n : n - 1; i < m; i++) {
        const a = S[i], b = S[(i + 1) % n];
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 58) H.push({ k: 'mid', i, x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 });
      }
      if (t.rotate && n > 1) { const b = bboxOf(S); H.push({ k: 'rot', x: (b.x0 + b.x1) / 2, y: b.y0 - PAD - ROT_D, bx: (b.x0 + b.x1) / 2, by: b.y0 - PAD }); }
      return H;
    }
    const b = bounds(o), pw = PAD / ppm(), u = upS();
    if (t.rotate) {
      const [bx, by] = w2s(...world(o, 0, u * (b.hh + pw))), [cx, cy] = w2s(o.x, o.y);
      let dx = bx - cx, dy = by - cy, d = Math.hypot(dx, dy);
      if (d < 1) { dx = 0; dy = -1; d = 1; }
      H.push({ k: 'rot', x: bx + dx / d * ROT_D, y: by + dy / d * ROT_D, bx, by });
    }
    const R = t.resize;
    let L0 = null;
    if (R === 'wh') L0 = [b.hw + pw, -u * (b.hh + pw)];
    else if (R === 'w') L0 = [b.hw + pw, 0];
    else if (R === 'h') L0 = [0, -u * (b.hh + pw)];
    else if (R === 'r') L0 = [(b.hw + pw) * Math.SQRT1_2, -u * (b.hh + pw) * Math.SQRT1_2];
    if (L0) { const [x, y] = w2s(...world(o, ...L0)); H.push({ k: 'res', x, y, l: L0 }); }
    return H;
  }
  function selBox(o) {
    const pts = [...frameOf(o), ...handlesOf(o).map(h => [h.x, h.y])];
    if (!pts.length) return null;
    const b = bboxOf(pts); b.cx = (b.x0 + b.x1) / 2; return b;
  }

  // ---------- Aimantation ----------
  function snapV(v, g) { return r4(Math.round(v / g) * g); }
  const gstep = () => snapOn ? L.grid : L.fine;
  function snapPos(o, x, y) {
    const tol = 9 / ppm(), gx = [], gy = [], gm = [];
    let bx = null, by = null, dx = tol, dy = tol;
    const tryX = (v, kind) => { const d = Math.abs(v - x); if (d < dx) { dx = d; bx = { v, kind }; } };
    const tryY = v => { const d = Math.abs(v - y); if (d < dy) { dy = d; by = v; } };
    const tw = symOn ? twinOf(o) : null;
    if (symOn && !PT[o.type] && (!tdef(o).deletable || Math.abs(x - L.axisX) < symTol())) { bx = { v: L.axisX, kind: 'axis' }; dx = 0; }
    if (snapOn || symOn) {
      tryX(L.axisX, 'axis');
      if (snapOn) for (const q of map.objects) {
        if (q === o || q === tw) continue;
        tryX(q.x, 'al'); tryY(q.y);
        if (!symOn) tryX(2 * L.axisX - q.x, 'mir');
      }
    }
    let nx = bx ? bx.v : snapV(x, gstep()), ny = by != null ? by : snapV(y, gstep());
    if (bx && !(symOn && bx.kind === 'axis')) (bx.kind === 'mir' ? gm : gx).push(bx.v);
    if (by != null) gy.push(by);
    guides = { x: gx, y: gy, m: gm };
    return [clamp(nx, L.wb.x0, L.wb.x1), clamp(ny, L.wb.y0, L.wb.y1)];
  }
  function snapPoint(o, i, x, y) {
    const tol = 9 / ppm(), gx = [], gy = [];
    let nx = snapV(x, gstep()), ny = snapV(y, gstep());
    if (snapOn) {
      let dx = tol, dy = tol;
      o.points.forEach((p, j) => {
        if (j === i) return;
        if (Math.abs(p[0] - x) < dx) { dx = Math.abs(p[0] - x); nx = p[0]; gx[0] = p[0]; }
        if (Math.abs(p[1] - y) < dy) { dy = Math.abs(p[1] - y); ny = p[1]; gy[0] = p[1]; }
      });
    }
    guides = { x: gx, y: gy, m: [] };
    return [clamp(nx, L.wb.x0, L.wb.x1), clamp(ny, L.wb.y0, L.wb.y1)];
  }
  const limitsOf = (o, k) => (tdef(o).limits || spec.limits || {})[k] || [L.fine * 2, 1e6];

  // ---------- Symétrie gauche / droite ----------
  // Miroir générique : x -> 2·axe - x, a -> -a, points inversés (ordre conservé dans le sens du tracé).
  // types[t].mirror(o, axe) -> o' pour les cas spéciaux ; spec.mirrorPairs = paires de types fixes (but rouge <-> bleu).
  const AX = () => L ? L.axisX : (spec.axisX ?? 0);
  const symTol = () => L ? Math.max(L.grid * .6, 10 / ppm()) : .3;
  const pairId = () => 'p' + Math.random().toString(36).slice(2, 8);
  function mirrorOf(o) {
    const t = tdef(o), ax = AX();
    let m;
    if (t.mirror) m = t.mirror(clone(o), ax);
    else {
      m = clone(o); m.x = r4(2 * ax - o.x);
      if ('a' in o) m.a = r4(normA(-(o.a || 0)));
      if (Array.isArray(o.points)) m.points = o.points.map(([x, y]) => [r4(2 * ax - x), y]).reverse();
    }
    if (Array.isArray(m.points)) fixPts(m);
    if (PT[o.type]) m.type = PT[o.type];
    return m;
  }
  function twinOf(o, link) {
    if (!o) return null;
    if (PT[o.type]) return map.objects.find(q => q.type === PT[o.type]) || null;
    if (!tdef(o).deletable) return null;
    if (o.pair) { const q = map.objects.find(q => q !== o && q.pair === o.pair); if (q) return q; }
    if (!link) return null;
    // jumeau visuel pas encore lié (maps de base symétriques) : on le lie
    const ax = AX(), tol = Math.max(L ? L.grid : .5, .35);
    const q = map.objects.find(q => q !== o && q.type === o.type && !q.pair && Math.abs(q.x - (2 * ax - o.x)) < tol && Math.abs(q.y - o.y) < tol);
    if (q) { o.pair = q.pair = pairId(); }
    return q || null;
  }
  const selfSym = o => !PT[o.type] && (!tdef(o).deletable || Math.abs(o.x - AX()) < symTol());
  function replaceWith(q, m) { for (const k of Object.keys(q)) delete q[k]; Object.assign(q, m); }
  function symSync(o, final) {
    if (!symOn || !o || !map.objects.includes(o)) return;
    if (PT[o.type]) { const q = twinOf(o); if (q) replaceWith(q, mirrorOf(o)); return; }
    if (!tdef(o).deletable) { if (Math.abs(o.x - AX()) > 1e-6) moveTo(o, AX(), o.y); return; }   // ex. ballon : reste sur l'axe
    const q = twinOf(o, true);
    if (Math.abs(o.x - AX()) < symTol()) {          // sur l'axe : l'objet est son propre miroir
      if (final) { if (q) map.objects.splice(map.objects.indexOf(q), 1); delete o.pair; moveTo(o, AX(), o.y); }
      else if (q) replaceWith(q, mirrorOf(o));
      return;
    }
    if (q) { const id = o.pair; replaceWith(q, mirrorOf(o)); q.pair = id; }
    else { o.pair = o.pair || pairId(); const m = mirrorOf(o); m.pair = o.pair; map.objects.push(m); }
  }
  // « Symétriser » : le côté droit devient le miroir du côté gauche
  function mirrorAll() {
    if (modal) return;
    const ax = AX(), tol = symTol(), done = new Set();
    for (const [a, b] of Object.entries(spec.mirrorPairs || {})) {
      const A = map.objects.find(q => q.type === a), B = map.objects.find(q => q.type === b);
      if (!A || !B) continue;
      const [src, dst] = A.x <= B.x ? [A, B] : [B, A];
      replaceWith(dst, mirrorOf(src)); done.add(src).add(dst);
    }
    const left = [], keep = [];
    for (const o of map.objects) {
      if (done.has(o)) { keep.push(o); continue; }
      const t = tdef(o);
      if (!t.deletable) { moveTo(o, ax, o.y); keep.push(o); continue; }
      if (o.x > ax + tol) continue;                   // côté droit : remplacé
      if (o.x >= ax - tol) { moveTo(o, ax, o.y); delete o.pair; keep.push(o); continue; }
      keep.push(o); left.push(o);
    }
    for (const o of left) { o.pair = pairId(); const m = mirrorOf(o); m.pair = o.pair; keep.push(m); }
    map.objects = keep;
    if (sel && !map.objects.includes(sel)) sel = null;
    cardKey = ''; sweep = performance.now();
    if (commit()) say('Côté droit = miroir du côté gauche (Annuler possible)', 'ok');
    else say('C\'est déjà symétrique !');
    bump(bMirror, 1.15);
  }

  // ---------- Historique ----------
  function commit() {
    if (symOn && sel && map.objects.includes(sel)) symSync(sel, true);
    const s = snapOf();
    if (s === hist[hi]) { persist(); return false; }
    hist.splice(hi + 1); hist.push(s);
    if (hist.length > 150) hist.shift();
    hi = hist.length - 1;
    persist(); revalidate(); refresh();
    return true;
  }
  function restore(s) {
    const idx = map.objects.indexOf(sel), name = map.name;
    map = normalize(JSON.parse(s)); map.name = name;
    sel = idx >= 0 ? map.objects[idx] || null : null; selPt = -1;
    persist(); revalidate(); refresh(); cardKey = '';
  }
  function undo() { if (hi > 0) { hi--; restore(hist[hi]); bump(bUndo, 1.12); } }
  function redo() { if (hi < hist.length - 1) { hi++; restore(hist[hi]); bump(bRedo, 1.12); } }

  // ---------- Validation ----------
  function revalidate() {
    issues = [];
    map.objects.forEach((o, i) => {
      if (isPts(o) && o.points.length < (tdef(o).minPoints || 2)) issues.push({ text: `« ${tdef(o).label} » a trop peu de points`, index: i });
    });
    if (spec.validate) {
      try {
        for (const it of spec.validate(map) || []) {
          if (typeof it === 'string') issues.push({ text: it });
          else if (it) issues.push({ text: it.text || it.msg || String(it), index: it.index ?? (it.obj ? map.objects.indexOf(it.obj) : undefined) });
        }
      } catch (e) { console.error(e); }
    }
    bad = new Set(issues.map(i => i.index).filter(i => i >= 0));
  }
  async function checkIssues(goLabel) {
    revalidate();
    if (!issues.length) return true;
    const list = issues.slice(0, 5).map(i => `<li>${esc(i.text)}</li>`).join('') + (issues.length > 5 ? `<li>… et ${issues.length - 5} autre(s)</li>` : '');
    const r = await dialog({ icon: IC.warn, title: 'Petit souci', html: `<ul class="ed-issues">${list}</ul>`,
      buttons: [{ label: 'Corriger', value: 'fix', cls: 'ghost' }, { label: goLabel, value: 'go', cls: 'orange' }] });
    if (r.value === 'go') return true;
    const first = issues.find(i => i.index >= 0);
    if (first) select(map.objects[first.index]);
    return false;
  }

  // ---------- Sélection / actions ----------
  function select(o, pt = -1) {
    if (o !== sel) { selPt = -1; cardKey = ''; }
    sel = o || null; if (pt >= 0) selPt = pt;
    if (sel) hideHint();
  }
  function makeObj(type, x, y) {
    const t = T[type];
    const o = { ...t.make(x, y), type };
    if (o.x == null) o.x = x; if (o.y == null) o.y = y;
    if (isPts(o)) fixPts(o);
    return o;
  }
  function addAtCenter(type, from) {
    if (!L || modal) return;
    const [cx, cy] = s2w(L.ox + L.AW / 2, L.oy + L.AH * .45);
    let [x, y] = [snapV(cx, L.grid), snapV(cy, L.grid)];
    const g = Math.max(L.grid, 1 / L.s * 30);
    for (let k = 0; k < 8 && map.objects.some(q => q.type === type && Math.abs(q.x - x) < g * .5 && Math.abs(q.y - y) < g * .5); k++) { x += g; y -= g * upS(); }
    const o = makeObj(type, x, y);
    map.objects.push(o); select(o); commit();
    spawnFx(o); if (from) bump(from, 1.12);
  }
  function spawnFx(o) {
    const [sx, sy] = w2s(o.x, o.y);
    rings.push({ x: sx, y: sy, t0: performance.now() });
    burst(stage, sx, sy, { shape: 'star', count: 10, speed: 260, size: 11, life: .55, gravity: 300, outline: true, colors: [YEL, '#fff', CYAN] });
  }
  function poofFx(o) {
    const [sx, sy] = w2s(o.x, o.y);
    burst(stage, sx, sy, { shape: 'circle', count: 14, speed: 220, size: 13, life: .5, gravity: -60, drag: 3, outline: true, colors: ['#fff', '#e6ecf5', '#cfd8e6'] });
  }
  function delSel() {
    if (!sel || !tdef(sel).deletable) return;
    const tw = symOn ? twinOf(sel, true) : null;
    if (tw) { poofFx(tw); map.objects.splice(map.objects.indexOf(tw), 1); }
    poofFx(sel);
    map.objects.splice(map.objects.indexOf(sel), 1); sel = null; commit();
  }
  function dupSel() {
    if (!sel || !tdef(sel).deletable) return;
    const o = clone(sel), d = Math.max(L.grid, 26 / L.s);
    delete o.pair;
    moveTo(o, sel.x + d, sel.y - d * upS());
    map.objects.push(o); select(o); commit(); spawnFx(o);
  }
  async function clearAll() {
    const n = map.objects.filter(o => tdef(o).deletable).length;
    if (!n) { say('Rien à effacer : le terrain est déjà vide'); return; }
    const r = await dialog({ icon: IC.eraser, title: 'Tout effacer ?', text: `${n} élément${n > 1 ? 's' : ''} ser${n > 1 ? 'ont' : 'a'} retiré${n > 1 ? 's' : ''}. Les éléments obligatoires restent. (Annuler reste possible.)`,
      buttons: [{ label: 'Garder', value: 0, cls: 'ghost' }, { label: 'Tout effacer', value: 1, cls: 'red' }] });
    if (!r.value) return;
    map.objects.filter(o => tdef(o).deletable).forEach(poofFx);
    map.objects = map.objects.filter(o => !tdef(o).deletable); sel = null; commit();
    say('Terrain nettoyé');
  }
  function insertPt(o, i, x, y) {   // insère après le sommet i
    o.points.splice(i + 1, 0, [r4(x), r4(y)]); fixPts(o); selPt = i + 1; cardKey = '';
  }
  function addPtBtn() {
    const o = sel; if (!o || !isPts(o)) return;
    const t = tdef(o), P = o.points, n = P.length;
    if (n >= (t.maxPoints || 64)) { say('Nombre maximum de points atteint'); return; }
    let i = selPt;
    if (i < 0 || (!t.closed && i >= n - 1)) { // pas de sommet choisi : le plus long segment
      let best = -1, bl = -1;
      for (let k = 0, m = t.closed ? n : n - 1; k < m; k++) { const a = P[k], b = P[(k + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l > bl) { bl = l; best = k; } }
      i = i >= 0 && !t.closed ? n - 2 : best;
    }
    if (n === 1) { insertPt(o, 0, P[0][0] + L.grid * 2, P[0][1]); commit(); return; }
    const a = P[i], b = P[(i + 1) % n];
    insertPt(o, i, snapV((a[0] + b[0]) / 2, L.fine), snapV((a[1] + b[1]) / 2, L.fine)); commit();
    const [sx, sy] = w2s(...o.points[i + 1]); rings.push({ x: sx, y: sy, t0: performance.now(), r: 30 });
  }
  function delPt(o, i) {
    const t = tdef(o);
    if (!o || !isPts(o)) return;
    if (o.points.length <= (t.minPoints || 2)) { say(`Il faut au moins ${t.minPoints || 2} points`); return; }
    if (i < 0 || i >= o.points.length) i = o.points.length - 1;
    const [sx, sy] = w2s(...o.points[i]);
    burst(stage, sx, sy, { shape: 'circle', count: 8, speed: 160, size: 9, life: .4, gravity: 0, outline: true, colors: ['#fff', PINK] });
    o.points.splice(i, 1); fixPts(o); selPt = -1; cardKey = ''; commit();
  }

  // ---------- Carte contextuelle ----------
  function propVal(o, p) {
    try { if (p.get) return p.get(o); } catch {}
    return o[p.key] ?? p.default ?? (p.options ? p.options[0].v : p.min ?? 0);
  }
  function setProp(o, p, v) { if (p.set) p.set(o, v); else o[p.key] = v; commit(); cardKey = ''; }
  function buildCard() {
    const o = sel, t = tdef(o);
    const key = o ? [map.objects.indexOf(o), o.type, selPt, J(t.props ? t.props.map(p => propVal(o, p)) : 0), t.rotate ? Math.round((o.a || 0) * 100) : 0, isPts(o) ? o.points.length : 0].join('|') : '';
    if (key === cardKey) return;
    cardKey = key;
    cardIn.innerHTML = '';
    if (!o) return;
    const head = el('div', 'ed-ch', `<i class="ed-cico">${t.icon || ''}</i><b>${esc(t.label)}</b>`);
    if (!t.deletable) head.append(el('em', 'ed-fixed', `${IC.lock}fixe`));
    cardIn.append(head);
    const row = el('div', 'ed-crow');
    for (const p of t.props || []) {
      const g = el('div', 'ed-prop', `<small>${esc(p.label)}</small>`);
      const val = propVal(o, p);
      if (p.options) {
        const chips = el('div', 'ed-chips');
        const num = typeof val === 'number';
        let act = p.options.findIndex(op => op.v === val || String(op.v) === String(val));
        if (act < 0 && num) { let bd = Infinity; p.options.forEach((op, i) => { const d = Math.abs(+op.v - val); if (d < bd) { bd = d; act = i; } }); }
        p.options.forEach((op, i) => {
          const c = btn(`${op.icon ? `<i>${op.icon}</i>` : ''}<span>${esc(op.label)}</span>`, 'ed-c' + (i === act ? ' on' : ''), () => { setProp(o, p, op.v); }, op.label);
          chips.append(c);
        });
        g.append(chips);
      } else {
        const step = p.step || 1, st = el('div', 'ed-step');
        const out = el('b', '', esc(p.format ? p.format(val) : fmt(val)));
        const set = d => setProp(o, p, r4(clamp(+val + d * step, p.min ?? -1e9, p.max ?? 1e9)));
        st.append(btn(IC.minus, 'ed-c', () => set(-1), 'moins'), out, btn(IC.plus, 'ed-c', () => set(1), 'plus'));
        g.append(st);
      }
      row.append(g);
    }
    if (t.rotate && !isPts(o)) {
      const deg = Math.round((o.a || 0) * 180 / Math.PI) * (L.yUp ? -1 : 1);
      const g = el('div', 'ed-prop', '<small>Angle</small>');
      g.append(btn(`${IC.rot}<span>${deg}°</span>`, 'ed-c ang' + (deg ? '' : ' zero'), () => { if (o.a) { o.a = 0; commit(); cardKey = ''; } }, 'Remettre à plat'));
      row.append(g);
    }
    if (isPts(o)) {
      const n = o.points.length, mn = tdef(o).minPoints || 2;
      const g = el('div', 'ed-prop', `<small>${n} points</small>`);
      const c = el('div', 'ed-chips');
      c.append(btn(`<i>${IC.ptAdd}</i><span>Point</span>`, 'ed-c', () => addPtBtn(), 'Ajouter un point'));
      const del = btn(`<i>${IC.ptDel}</i><span>Point</span>`, 'ed-c' + (n <= mn ? ' off' : ''), () => delPt(o, selPt), 'Retirer un point');
      c.append(del); g.append(c); row.append(g);
    }
    if (t.deletable) {
      const g = el('div', 'ed-prop acts', '<small>&nbsp;</small>');
      const c = el('div', 'ed-chips');
      c.append(btn(`<i>${IC.dup}</i><span>Copier</span>`, 'ed-c dup', () => dupSel(), 'Dupliquer'),
        btn(`<i>${IC.trash}</i><span>Suppr.</span>`, 'ed-c del', () => delSel(), 'Supprimer'));
      g.append(c); row.append(g);
    }
    if (row.children.length) cardIn.append(row);
    else head.classList.add('solo');
    if (!reduced()) cardIn.animate([{ transform: 'scale(.85)', opacity: .4 }, { transform: 'scale(1)', opacity: 1 }], { duration: 260, easing: 'cubic-bezier(.34,1.56,.64,1)' });
  }
  function placeCard() {
    const show = sel && !cardHide && !modal && !CG && !(G && G.moved && G.kind !== 'pan') && !pinch;
    card.classList.toggle('on', !!show);
    if (!show) return;
    buildCard();
    const bb = selBox(sel); if (!bb) return;
    const cw = card.offsetWidth, ch = card.offsetHeight, G_ = 14, cy = (bb.y0 + bb.y1) / 2;
    const cxX = clamp(bb.cx - cw / 2, L.x0, Math.max(L.x0, L.x1 - cw)), cyY = clamp(cy - ch / 2, L.y0, Math.max(L.y0, L.y1 - ch));
    let x, y, mode;
    if (bb.y0 - ch - G_ >= L.y0) { x = cxX; y = bb.y0 - ch - G_; mode = 'up'; }
    else if (bb.y1 + G_ + ch <= L.y1) { x = cxX; y = bb.y1 + G_; mode = 'down'; }
    else if (bb.x1 + G_ + cw <= L.x1) { x = bb.x1 + G_; y = cyY; mode = 'right'; }
    else if (bb.x0 - G_ - cw >= L.x0) { x = bb.x0 - G_ - cw; y = cyY; mode = 'left'; }
    else { x = cxX; y = cy < (L.y0 + L.y1) / 2 ? L.y1 - ch : L.y0; mode = 'none'; }
    x = Math.round(x); y = Math.round(y);
    const ax = Math.round(clamp(bb.cx - x, 22, cw - 22)), ay = Math.round(clamp(cy - y, 22, ch - 22));
    const key = `${x}|${y}|${mode}|${ax}|${ay}`;
    if (key === cardPos) return;
    cardPos = key;
    card.style.transform = `translate(${x}px,${y}px)`;
    card.dataset.m = mode;
    card.style.setProperty('--cx', ax + 'px'); card.style.setProperty('--cy', ay + 'px');
  }

  // ---------- Gestes sur le terrain ----------
  function onDown(e) {
    if (e.target !== cv || modal) return;
    e.preventDefault();
    if (document.activeElement === nameIn) nameIn.blur();
    camAnim = null;
    const p = stage.toLocal(e.clientX, e.clientY);
    ptrs.set(e.pointerId, p);
    if (ptrs.size === 2) { finishGesture(); startPinch(); return; }
    if (ptrs.size > 2 || pinch) return;
    G = pick(p, e);
  }
  function pick(p, e) {
    const base = { id: e.pointerId, start: p, moved: false, touch: e.pointerType !== 'mouse' };
    if (!L) return null;
    const [x, y] = s2w(p.x, p.y);
    if (sel) {
      let best = null, bd = Infinity;
      for (const h of handlesOf(sel)) {
        const d = Math.hypot(h.x - p.x, h.y - p.y), r = h.k === 'mid' ? HIT * .8 : HIT;
        const score = d - (h.k === 'pt' ? 4 : 0);
        if (d < r && score < bd) { bd = score; best = h; }
      }
      if (best) {
        const o = sel;
        if (best.k === 'pt') {
          const q = o.points[best.i]; let mj = null;
          if (symOn && tdef(o).deletable && selfSym(o)) {
            const ax = AX(), tol = symTol();
            if (Math.abs(q[0] - ax) < tol) mj = best.i;
            else { let bd2 = tol; o.points.forEach((r, j) => { const d = Math.hypot(r[0] - (2 * ax - q[0]), r[1] - q[1]); if (j !== best.i && d < bd2) { bd2 = d; mj = j; } }); }
          }
          return { ...base, kind: 'pt', o, i: best.i, mj, grab: [q[0] - x, q[1] - y], h: best };
        }
        if (best.k === 'mid') return { ...base, kind: 'mid', o, i: best.i, h: best };
        if (best.k === 'rot') {
          const c = isPts(o) ? (() => { const b = bboxOf(o.points); return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2]; })() : [o.x, o.y];
          const [cx, cy] = w2s(...c);
          return { ...base, kind: 'rot', o, c, cs: [cx, cy], ang0: Math.atan2(p.y - cy, p.x - cx), a0: o.a || 0, pts0: isPts(o) ? clone(o.points) : null, h: best };
        }
        if (best.k === 'res') { const [lx, ly] = local(o, x, y); return { ...base, kind: 'res', o, grab: [best.l[0] - lx, best.l[1] - ly], pw: PAD / ppm(), h: best }; }
      }
    }
    const hits = objectsAt(x, y, 14 / ppm());
    if (hits.length) {
      const was = hits.includes(sel), o = was ? sel : hits[0];
      select(o);
      return { ...base, kind: 'move', o, was, hits, grab: [o.x - x, o.y - y] };
    }
    return { ...base, kind: 'empty', cam0: { ...cam } };
  }
  function onMove(e) {
    if (CG && e.pointerId === CG.id) { moveCreate(stage.toLocal(e.clientX, e.clientY)); return; }
    if (!ptrs.has(e.pointerId)) return;
    const p = stage.toLocal(e.clientX, e.clientY);
    ptrs.set(e.pointerId, p);
    if (pinch) { updatePinch(); return; }
    if (!G || G.id !== e.pointerId) return;
    if (!G.moved) {
      if (Math.hypot(p.x - G.start.x, p.y - G.start.y) < (G.touch ? 7 : 3)) return;
      G.moved = true;
      if (G.kind === 'mid') { // glisser un « + » : nouveau sommet
        const o = G.o, a = o.points[G.i], b = o.points[(G.i + 1) % o.points.length];
        insertPt(o, G.i, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
        const [x, y] = s2w(p.x, p.y), q = o.points[G.i + 1];
        Object.assign(G, { kind: 'pt', i: G.i + 1, grab: [q[0] - x, q[1] - y] });
      }
    }
    dragTo(p);
  }
  function dragTo(p) {
    dragTo0(p);
    if (symOn && G.kind !== 'empty' && G.kind !== 'pt') symSync(G.o, false);
    else if (symOn && G.kind === 'pt') {
      const o = G.o;
      if (G.mj != null) { const q = o.points[G.i]; if (G.mj === G.i) q[0] = AX(); else o.points[G.mj] = [r4(2 * AX() - q[0]), q[1]]; fixPts(o); }
      else symSync(o, false);
    }
  }
  function dragTo0(p) {
    const o = G.o, [x, y] = s2w(p.x, p.y);
    switch (G.kind) {
      case 'move': {
        const [nx, ny] = snapPos(o, x + G.grab[0], y + G.grab[1]);
        moveTo(o, nx, ny);
        break;
      }
      case 'pt': {
        const [nx, ny] = snapPoint(o, G.i, x + G.grab[0], y + G.grab[1]);
        o.points[G.i] = [nx, ny]; fixPts(o); selPt = G.i;
        break;
      }
      case 'rot': {
        const d0 = Math.atan2(p.y - G.cs[1], p.x - G.cs[0]) - G.ang0;
        const step = symOn && selfSym(o) && tdef(o).deletable ? Math.PI / 2 : Math.PI / (snapOn ? 12 : 24);
        let d = (L.yUp ? -d0 : d0);
        if (G.pts0) {
          d = Math.round(d / step) * step;
          const c = Math.cos(d), s = Math.sin(d), [cx, cy] = G.c;
          o.points = G.pts0.map(([px, py]) => [r4(cx + (px - cx) * c - (py - cy) * s), r4(cy + (px - cx) * s + (py - cy) * c)]);
          fixPts(o); bubble = { x: G.h.x, y: G.h.y, text: `${Math.round(d * 180 / Math.PI) * (L.yUp ? -1 : 1)}°` };
        } else {
          const a = normA(Math.round((G.a0 + d) / step) * step);
          o.a = r4(a);
          bubble = { x: p.x, y: p.y, text: `${Math.round(a * 180 / Math.PI) * (L.yUp ? -1 : 1)}°` };
        }
        break;
      }
      case 'res': {
        const t = tdef(o), [lx, ly] = local(o, x, y), hx = lx + G.grab[0], hy = ly + G.grab[1];
        const g = snapOn ? L.grid : L.fine, lw = limitsOf(o, 'w'), lh = limitsOf(o, 'h');
        const sz = v => Math.max(g, snapV(v, g));
        if (t.resize === 'r') o.w = clamp(sz(2 * (Math.hypot(hx, hy) - G.pw * Math.SQRT2)), lw[0], lw[1]);
        else {
          if (t.resize !== 'h') o.w = clamp(sz(2 * (Math.abs(hx) - G.pw)), lw[0], lw[1]);
          if (t.resize === 'wh' || t.resize === 'h') o.h = clamp(sz(2 * (Math.abs(hy) - G.pw)), lh[0], lh[1]);
        }
        const u = spec.unit || '';
        bubble = { x: p.x, y: p.y, text: t.resize === 'r' ? `⌀ ${fmt(o.w)}${u}` : t.resize === 'wh' ? `${fmt(o.w)} × ${fmt(o.h)}${u}` : `${fmt(t.resize === 'h' ? o.h : o.w)}${u}` };
        break;
      }
      case 'empty':
        if (cam.z > 1.001) { cam.x = G.cam0.x + p.x - G.start.x; cam.y = G.cam0.y + p.y - G.start.y; clampCam(); }
        break;
    }
  }
  function onUp(e) {
    if (CG && e.pointerId === CG.id) { endCreate(stage.toLocal(e.clientX, e.clientY), e.type === 'pointercancel'); return; }
    if (!ptrs.has(e.pointerId)) return;
    const p = ptrs.get(e.pointerId);
    ptrs.delete(e.pointerId);
    if (pinch) { if (ptrs.size < 2) pinch = null; G = null; return; }
    if (!G || G.id !== e.pointerId) return;
    const g = G; G = null; guides = { x: [], y: [], m: [] }; bubble = null;
    if (g.moved) { if (g.kind !== 'empty') commit(); return; }
    if (e.type === 'pointercancel') return;
    tap(g, p);
  }
  function tap(g, p) {
    const now = performance.now(), dbl = lastTap && now - lastTap.t < 450 && lastTap.k === g.kind && lastTap.i === g.i && Math.hypot(p.x - lastTap.x, p.y - lastTap.y) < 30;
    lastTap = { t: now, k: g.kind, i: g.i, x: p.x, y: p.y };
    switch (g.kind) {
      case 'pt':
        if (dbl) { delPt(g.o, g.i); lastTap = null; } else { selPt = g.i; cardKey = ''; }
        break;
      case 'mid': {
        const o = g.o, a = o.points[g.i], b = o.points[(g.i + 1) % o.points.length];
        insertPt(o, g.i, snapV((a[0] + b[0]) / 2, L.fine), snapV((a[1] + b[1]) / 2, L.fine)); commit();
        rings.push({ x: g.h.x, y: g.h.y, t0: now, r: 30 });
        break;
      }
      case 'move': {
        const o = g.o;
        if (g.was && isPts(o)) { // toucher le trait de l'objet sélectionné : nouveau sommet
          const [x, y] = s2w(p.x, p.y), t = tdef(o), P = o.points, n = P.length, tol = 16 / ppm();
          let best = -1, bd = tol, bt = 0;
          for (let i = 0, m = t.closed ? n : n - 1; i < m; i++) { const r = segDist(x, y, P[i], P[(i + 1) % n]); if (r.d < bd) { bd = r.d; best = i; bt = r.t; } }
          if (best >= 0 && bt > .08 && bt < .92 && n < (t.maxPoints || 64)) {
            insertPt(o, best, snapV(x, L.fine), snapV(y, L.fine)); commit();
            rings.push({ x: p.x, y: p.y, t0: now, r: 30 });
            break;
          }
        }
        if (g.was && g.hits.length > 1) select(g.hits[(g.hits.indexOf(o) + 1) % g.hits.length]); // objets superposés : on passe au suivant
        break;
      }
      case 'empty':
        if (sel) select(null);
        else if (dbl && cam.z > 1.001) zoomTo(1, 0, 0);
        break;
    }
  }
  function finishGesture() {
    if (G && G.moved && G.kind !== 'empty') commit();
    G = null; guides = { x: [], y: [], m: [] }; bubble = null;
  }
  function startPinch() {
    const [a, b] = [...ptrs.values()];
    pinch = { d0: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), z0: cam.z, m0: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, c0: { ...cam } };
  }
  function updatePinch() {
    const [a, b] = [...ptrs.values()]; if (!b) return;
    const d = Math.hypot(a.x - b.x, a.y - b.y), m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const z = clamp(pinch.z0 * d / pinch.d0, 1, 4);
    const qx = (pinch.m0.x - L.ox - pinch.c0.x) / pinch.z0, qy = (pinch.m0.y - L.oy - pinch.c0.y) / pinch.z0;
    cam.z = z; cam.x = m.x - L.ox - qx * z; cam.y = m.y - L.oy - qy * z; clampCam();
  }
  function onWheel(e) {
    if (e.target !== cv || modal || !L) return;
    e.preventDefault(); camAnim = null;
    const p = stage.toLocal(e.clientX, e.clientY);
    const z = clamp(cam.z * Math.exp(-e.deltaY * .0016), 1, 4);
    const qx = (p.x - L.ox - cam.x) / cam.z, qy = (p.y - L.oy - cam.y) / cam.z;
    cam.z = z; cam.x = p.x - L.ox - qx * z; cam.y = p.y - L.oy - qy * z; clampCam();
  }

  // ---------- Ajout par glisser depuis la palette ----------
  function startCreate(type, tool, id, p0, p) {
    if (!T[type] || modal) return;
    hideHint();
    blockClick = performance.now() + 600;
    ghost.innerHTML = T[type].icon || '';
    ghost.className = 'ed-ghost on';
    CG = { type, id, tool, tmp: null, lift: 0 };
    moveCreate(p);
  }
  function moveCreate(p) {
    ghost.style.transform = `translate(${p.x}px,${p.y}px)`;
    const inside = inBoard(p);
    ghost.classList.toggle('in', inside);
    if (inside) {
      const [x, y] = s2w(p.x, p.y - CG.lift);
      if (!CG.tmp) { const o = makeObj(CG.type, x, y); map.objects.push(o); CG.tmp = o; select(o); }
      const [nx, ny] = snapPos(CG.tmp, x, y);
      moveTo(CG.tmp, nx, ny);
      if (symOn) symSync(CG.tmp, false);
    } else if (CG.tmp) {
      const tw = symOn ? twinOf(CG.tmp) : null; if (tw) map.objects.splice(map.objects.indexOf(tw), 1);
      map.objects.splice(map.objects.indexOf(CG.tmp), 1); CG.tmp = null; select(null); guides = { x: [], y: [], m: [] };
    }
  }
  function endCreate(p, cancel) {
    const c = CG; CG = null; guides = { x: [], y: [], m: [] };
    blockClick = performance.now() + 400;
    if (c.tmp && !cancel) {
      ghost.className = 'ed-ghost';
      commit(); spawnFx(c.tmp); bump(c.tool, 1.1);
      return;
    }
    if (c.tmp) { map.objects.splice(map.objects.indexOf(c.tmp), 1); select(null); }
    const r = rectL(c.tool);
    ghost.classList.remove('in');
    if (!reduced()) ghost.animate([{ transform: `translate(${p.x}px,${p.y}px)` }, { transform: `translate(${r.x + r.w / 2}px,${r.y + r.h / 2}px) scale(.4)`, opacity: 0 }],
      { duration: 280, easing: 'cubic-bezier(.5,0,.6,1)' }).onfinish = () => { ghost.className = 'ed-ghost'; };
    else ghost.className = 'ed-ghost';
  }
  // rectangle d'un élément DOM dans le repère paysage
  function rectL(e) {
    const r = e.getBoundingClientRect(), a = stage.toLocal(r.left, r.top), b = stage.toLocal(r.right, r.bottom);
    return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
  }

  // Défilement au doigt (fonctionne aussi dans la scène tournée) + détection d'un glisser latéral
  function scroller(sc, { onSide = null, axis = 'y' } = {}) {
    sc.classList.add('ed-scroll');
    let s = null, raf = 0;
    sc.addEventListener('pointerdown', e => {
      if (e.button > 0) return;
      cancelAnimationFrame(raf);
      const p = stage.toLocal(e.clientX, e.clientY);
      s = { id: e.pointerId, pt: p, x: p.x, y: p.y, top: sc.scrollTop, left: sc.scrollLeft, mode: null, v: 0, lp: axis === 'y' ? p.y : p.x, lt: performance.now(), target: e.target, mouse: e.pointerType === 'mouse' };
    });
    const mv = e => {
      if (!s || e.pointerId !== s.id) return;
      const p = stage.toLocal(e.clientX, e.clientY), dx = p.x - s.x, dy = p.y - s.y;
      if (!s.mode) {
        if (onSide && dx > 10 && Math.abs(dx) > Math.abs(dy) * 1.1) { const st = s; s = null; onSide(st, p); return; }
        if (s.mouse) return;
        if (Math.abs(axis === 'y' ? dy : dx) > 8) { s.mode = 'scroll'; s.y = p.y; s.x = p.x; } else return;
      }
      const now = performance.now(), cur = axis === 'y' ? p.y : p.x;
      s.v = s.v * .4 + .6 * (cur - s.lp) / Math.max(1, now - s.lt); s.lp = cur; s.lt = now;
      if (axis === 'y') sc.scrollTop = s.top - (p.y - s.y); else sc.scrollLeft = s.left - (p.x - s.x);
      blockClick = performance.now() + 350;
    };
    const up = e => {
      if (!s || e.pointerId !== s.id) return;
      if (s.mode === 'scroll') {
        let v = s.v * 16;
        const step = () => { if (Math.abs(v) < .4 || dead) return; if (axis === 'y') sc.scrollTop -= v; else sc.scrollLeft -= v; v *= .94; raf = requestAnimationFrame(step); };
        if (!reduced()) raf = requestAnimationFrame(step);
      }
      s = null;
    };
    sc.addEventListener('click', e => { if (performance.now() < blockClick) { e.stopPropagation(); e.preventDefault(); } }, true);
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
    cleanups.push(() => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); cancelAnimationFrame(raf); });
  }

  // ---------- Feuilles / tiroirs / dialogues ----------
  function sheet({ title, cls = '', icon = '', onClose } = {}) {
    modal++; hideHint();
    const ov = el('div', 'ed-sheet ' + cls);
    const panel = el('div', 'ed-panel');
    const head = el('div', 'ed-ph', `${icon ? `<i class="ed-phi">${icon}</i>` : ''}<h3>${esc(title)}</h3>`);
    const body = el('div', 'ed-body');
    panel.append(head, body); ov.append(panel); ui.append(ov);
    let closed = false;
    const close = async () => {
      if (closed) return; closed = true;
      ov.classList.add('out');
      await new Promise(r => later(reduced() ? 10 : 230, r));
      ov.remove(); modal--; onClose?.(); cardKey = '';
    };
    head.append(btn(IC.check, 'ed-x', close, 'Fermer'));
    ov.addEventListener('click', e => { if (e.target === ov) close(); });
    scroller(body);
    return { ov, body, close, head };
  }
  function dialog({ icon = '', title, text = '', html = '', input = null, placeholder = '', buttons }) {
    return new Promise(res => {
      modal++;
      const ov = el('div', 'ed-sheet dlg');
      const box = el('div', 'ed-dlg');
      box.innerHTML = `${icon ? `<i class="ed-dico">${icon}</i>` : ''}<h3>${esc(title)}</h3>${text ? `<p>${esc(text)}</p>` : ''}${html}`;
      let inp = null;
      if (input != null) {
        inp = el('input', 'ed-dinput'); inp.value = input; inp.placeholder = placeholder; inp.maxLength = 24; inp.enterKeyHint = 'done'; inp.autocomplete = 'off';
        inp.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') done(buttons[buttons.length - 1].value); };
        box.append(inp);
      }
      const row = el('div', 'ed-dbtns');
      buttons.forEach(b => row.append(btn(esc(b.label), 'ed-dbtn ' + (b.cls || ''), () => done(b.value))));
      box.append(row); ov.append(box); ui.append(ov);
      ov.addEventListener('click', e => { if (e.target === ov) done(buttons[0].value); });
      if (inp) later(60, () => { try { inp.focus(); inp.select(); } catch {} });
      let ok = false;
      function done(value) {
        if (ok) return; ok = true;
        const text = inp ? inp.value : '';
        inp?.blur();
        ov.classList.add('out');
        later(reduced() ? 10 : 200, () => { ov.remove(); modal--; cardKey = ''; });
        res({ value, text });
      }
      dlgClose = () => done(buttons[0].value);
    });
  }
  let dlgClose = null;

  // ---------- Vignettes (aperçu dessiné d'une map) ----------
  const thumbQ = [];
  function thumb(canvas, m, theme, cssW) {
    const { w, h } = stage.size(), ar = w / Math.max(1, h), cssH = Math.round(cssW / ar);
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(cssW * dpr); canvas.height = Math.round(cssH * dpr);
    canvas.style.aspectRatio = `${cssW} / ${cssH}`;
    thumbQ.push({ canvas, m, theme, cssW, cssH });
  }
  function drawThumbs() {
    const t0 = performance.now();
    while (thumbQ.length && performance.now() - t0 < 14) {
      const q = thumbQ.shift();
      if (!q.canvas.isConnected) continue;
      const VH = 230, VW = Math.round(VH * q.cssW / q.cssH), c = q.canvas.getContext('2d');
      c.setTransform(q.canvas.width / VW, 0, 0, q.canvas.height / VH, 0, 0);
      try { spec.draw(c, normalize(clone(q.m)), q.theme, spec.view(VW, VH), VW, VH, 0); } catch (e) { console.error(e); }
      q.canvas.classList.add('ok');
    }
  }
  const themeOf = m => m.theme && m.theme !== 'random' ? themeById(m.theme) : themeById('prairie');
  function miniTheme(canvas, th, W = 44, H = 30) {
    const dpr = Math.min(devicePixelRatio || 1, 2), c = canvas.getContext('2d');
    canvas.width = W * dpr; canvas.height = H * dpr; c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const g = c.createLinearGradient(0, 0, 0, H * .7); g.addColorStop(0, th.sky[0]); g.addColorStop(1, th.sky[1]);
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    if (th.orb) { c.fillStyle = th.orb.c; c.beginPath(); c.arc(W * th.orb.x, H * .7 * th.orb.y, 4.5, 0, 7); c.fill(); }
    c.fillStyle = th.far; c.beginPath(); c.ellipse(W * .25, H * .72, W * .35, H * .2, 0, 0, 7); c.fill();
    c.fillStyle = th.mid; c.beginPath(); c.ellipse(W * .8, H * .74, W * .35, H * .17, 0, 0, 7); c.fill();
    c.fillStyle = th.ground; c.fillRect(0, H * .72, W, H); c.fillStyle = th.groundEdge; c.fillRect(0, H * .72, W, 2.5);
  }

  // ---------- Thème ----------
  function updateThemeChip() {
    const rnd = !map.theme || map.theme === 'random';
    bTheme.classList.toggle('rnd', rnd);
    bTheme.querySelector('.ed-lbl').textContent = rnd ? 'Au hasard' : themeById(map.theme).name;
    if (rnd) { bTheme.querySelector('.ed-tthumb').innerHTML = IC.dice; }
    else {
      if (!bTheme.querySelector('canvas')) bTheme.querySelector('.ed-tthumb').innerHTML = '<canvas></canvas>';
      miniTheme(bTheme.querySelector('canvas'), themeById(map.theme));
    }
  }
  function openThemes() {
    if (modal) return;
    const { body, close } = sheet({ title: 'Choisis le décor', cls: 'drawer', icon: IC.palette });
    const grid = el('div', 'ed-tgrid');
    const tiles = [];
    const pick = (id, tile) => {
      map.theme = id; commit(); updateThemeChip();
      tiles.forEach(t => t.classList.toggle('on', t === tile)); bump(tile, 1.08);
    };
    const rt = btn(`<span class="ed-tv rnd">${IC.dice}<em>?</em></span><span class="ed-tn">Au hasard</span>`, 'ed-tile' + (map.theme === 'random' || !map.theme ? ' on' : ''), () => pick('random', rt));
    rt.style.setProperty('--i', 0);
    tiles.push(rt); grid.append(rt);
    THEMES.forEach((th, i) => {
      const t = btn(`<span class="ed-tv"><canvas></canvas></span><span class="ed-tn">${esc(th.name)}</span>`, 'ed-tile' + (map.theme === th.id ? ' on' : ''), () => pick(th.id, t));
      t.style.setProperty('--i', i + 1);
      tiles.push(t); grid.append(t);
      thumb(t.querySelector('canvas'), map, th, 150);
    });
    body.append(el('p', 'ed-note', 'En jeu, « Au hasard » tire un nouveau décor à chaque manche.'), grid);
    later(80, () => tiles.find(t => t.classList.contains('on'))?.scrollIntoView?.({ block: 'nearest' }));
    return close;
  }

  // ---------- Règles (spec.settings) ----------
  function openRules() {
    if (modal) return;
    const { body } = sheet({ title: 'Règles de la map', cls: 'drawer', icon: IC.sliders });
    for (const s of spec.settings || []) {
      const g = el('div', 'ed-seg', `<h4>${esc(s.label)}</h4>`);
      const row = el('div', 'ed-segrow');
      const cur = () => map[s.key] ?? s.options[0].v;
      const bs = s.options.map(o => {
        const b = btn(`${o.icon ? `<i>${o.icon}</i>` : ''}<span>${esc(o.label)}</span>`, 'ed-sopt' + (String(cur()) === String(o.v) ? ' on' : ''), () => {
          map[s.key] = o.v; commit();
          bs.forEach(x => x.classList.toggle('on', x === b)); bump(b, 1.1);
        });
        row.append(b); return b;
      });
      g.append(row); body.append(g);
    }
  }

  // ---------- Mes maps ----------
  function openMaps() {
    if (modal) return;
    const { body, close } = sheet({ title: 'Mes maps', cls: 'full', icon: IC.folder });
    const render = () => {
      body.innerHTML = '';
      const mine = userMaps.list(gid) || [];
      const sec1 = el('div', 'ed-msec', `<h4>Enregistrées <b>${mine.length}</b></h4>`);
      sec1.append(el('p', 'ed-note', 'Tes maps enregistrées sont tirées au hasard avec les maps du jeu.'));
      const g1 = el('div', 'ed-mgrid');
      if (!mine.length) g1.append(el('div', 'ed-mempty', `${IC.save}<span>Pas encore de map perso.<br>Crée ton terrain puis touche <b>Enregistrer</b> !</span>`));
      mine.slice().reverse().forEach((m, i) => {
        const cur = m.id && m.id === map.id;
        const c = el('div', 'ed-mcard' + (cur ? ' cur' : ''));
        c.style.setProperty('--i', i);
        const open = btn(`<canvas></canvas>${cur ? '<em>en cours</em>' : ''}`, 'ed-mthumb', () => openMap(m, false, close), 'Ouvrir ' + (m.name || ''));
        c.append(open, el('b', 'ed-mname', esc(m.name || 'Sans nom')));
        const acts = el('div', 'ed-mact');
        acts.append(
          btn(IC.pencil, 'ed-mb', () => renameMap(m, render), 'Renommer'),
          btn(IC.dup, 'ed-mb', () => { const d = clone(m); d.id = newId(); d.name = ((m.name || 'Map') + ' (copie)').slice(0, 24); userMaps.save(gid, d); say('Copie créée'); render(); refresh(); }, 'Dupliquer'),
          btn(IC.trash, 'ed-mb red', () => deleteMap(m, c, render), 'Supprimer'),
        );
        c.append(acts); g1.append(c);
        thumb(open.querySelector('canvas'), m, themeOf(m), 170);
      });
      sec1.append(g1); body.append(sec1);
      const sec2 = el('div', 'ed-msec', '<h4>Nouvelle map</h4>');
      sec2.append(el('p', 'ed-note', 'Pars d\'un terrain vide ou d\'une copie d\'une map du jeu.'));
      const g2 = el('div', 'ed-mgrid');
      const blank = el('div', 'ed-mcard new');
      const bb = btn(`<span class="ed-mnew">${IC.empty}<b>Vide</b></span>`, 'ed-mthumb', () => openMap(spec.newMap(), 'blank', close), 'Nouvelle map vide');
      blank.append(bb, el('b', 'ed-mname', 'Terrain vide')); g2.append(blank);
      (spec.baseMaps || []).forEach((m, i) => {
        const c = el('div', 'ed-mcard base'); c.style.setProperty('--i', i + 1);
        const b = btn('<canvas></canvas>', 'ed-mthumb', () => openMap(m, true, close), 'Copier ' + m.name);
        c.append(b, el('b', 'ed-mname', esc(m.name))); g2.append(c);
        thumb(b.querySelector('canvas'), m, themeOf(m), 170);
      });
      sec2.append(g2); body.append(sec2);
    };
    render();
  }
  async function openMap(m, mode, close) {
    if (dirty() && !pristine()) {
      const r = await dialog({ icon: IC.save, title: 'Changer de map ?', text: 'Ta map actuelle a des changements pas encore enregistrés.',
        buttons: [{ label: 'Annuler', value: 0, cls: 'ghost' }, { label: 'Ne pas garder', value: 1, cls: 'red' }, { label: 'Enregistrer', value: 2, cls: 'blue' }] });
      if (!r.value) return;
      if (r.value === 2 && !(await doSave())) return;
    }
    const nm = normalize(clone(m));
    if (mode === true) { delete nm.id; nm.name = ((m.name || 'Map') + ' (copie)').slice(0, 24); }
    if (mode === 'blank') { delete nm.id; nm.name = ''; }
    load(nm);
    close?.();
    say(mode === 'blank' ? 'Nouveau terrain' : mode ? `Copie de « ${esc(m.name)} »` : `« ${esc(m.name || 'Sans nom')} » ouverte`);
  }
  const pristine = () => J(map) === J(normalize(spec.newMap()));
  function load(m) {
    map = m; baseJSON = J(map); sel = null; selPt = -1;
    hist = [snapOf()]; hi = 0;
    nameIn.value = map.name || '';
    Object.assign(cam, { z: 1, x: 0, y: 0 }); camAnim = null;
    abIn = performance.now();
    persist(); revalidate(); updateThemeChip(); refresh(); cardKey = '';
  }
  async function renameMap(m, rerender) {
    const r = await dialog({ icon: IC.pencil, title: 'Renommer', input: m.name || '', placeholder: 'Nom de la map',
      buttons: [{ label: 'Annuler', value: 0, cls: 'ghost' }, { label: 'OK', value: 1, cls: 'blue' }] });
    const name = r.text.trim().slice(0, 24);
    if (!r.value || !name) return;
    const wasClean = !dirty();
    userMaps.save(gid, { ...m, name });
    if (m.id === map.id) { map.name = name; nameIn.value = name; if (wasClean) baseJSON = J(map); persist(); refresh(); }
    rerender();
  }
  async function deleteMap(m, card, rerender) {
    const r = await dialog({ icon: IC.trash, title: 'Supprimer ?', text: `« ${m.name || 'Sans nom'} » sera supprimée pour de bon.`,
      buttons: [{ label: 'Garder', value: 0, cls: 'ghost' }, { label: 'Supprimer', value: 1, cls: 'red' }] });
    if (!r.value) return;
    userMaps.remove(gid, m.id);
    if (m.id === map.id) { delete map.id; persist(); }
    card.classList.add('gone');
    later(reduced() ? 10 : 320, () => { rerender(); refresh(); });
  }

  // ---------- Enregistrer / Tester / Quitter ----------
  let saving = false;
  async function doSave() {
    if (saving || modal) return false;
    saving = true;
    try {
      if (!(map.name || '').trim()) {
        const r = await dialog({ icon: IC.pencil, title: 'Comment s\'appelle ta map ?', input: '', placeholder: 'Ma super map',
          buttons: [{ label: 'Annuler', value: 0, cls: 'ghost' }, { label: 'Enregistrer', value: 1, cls: 'blue' }] });
        const name = r.text.trim().slice(0, 24);
        if (!r.value) return false;
        if (!name) { say('Il faut un nom pour enregistrer', 'warn'); bump(nameBox, 1.08); return false; }
        map.name = name; nameIn.value = name;
      }
      map.name = map.name.trim();
      if (!(await checkIssues('Enregistrer quand même'))) return false;
      if (!isUserId(map.id)) map.id = newId();
      userMaps.save(gid, clone(map));
      baseJSON = J(map); persist(); refresh();
      savedFx();
      return true;
    } finally { saving = false; }
  }
  function savedFx() {
    bSave.classList.add('done');
    bSave.querySelector('.ed-ico').innerHTML = IC.check; bSave.querySelector('.ed-lbl').textContent = 'Enregistrée !';
    bump(bSave, 1.15); bump(bMaps.querySelector('.ed-badge'), 1.6);
    const r = rectL(bSave);
    burst(stage, r.x + r.w / 2, r.y + r.h / 2, { shape: 'star', count: 16, speed: 340, size: 12, life: .8, gravity: 600, outline: true, colors: [YEL, '#fff', '#22b3f5', '#6dffb3'] });
    say(`« ${esc(map.name)} » est dans tes maps ✓`, 'ok');
    clearTimeout(savedFx.t);
    savedFx.t = later(1600, () => { bSave.classList.remove('done'); bSave.querySelector('.ed-ico').innerHTML = IC.save; bSave.querySelector('.ed-lbl').textContent = 'Enregistrer'; });
  }
  let leaving = false;
  async function doTest() {
    if (modal || leaving) return;
    if (!(await checkIssues('Tester quand même'))) return;
    leaving = true; persist();
    bump(bTest, 1.12);
    host.test(clone(map));
  }
  async function doQuit() {
    if (leaving) return;
    if (modal) { dlgClose?.(); return; }
    if (dirty() && !pristine()) {
      const r = await dialog({ icon: IC.save, title: 'Enregistrer ta map ?', text: 'Tu as des changements pas encore enregistrés. Ils restent dans le brouillon si tu quittes.',
        buttons: [{ label: 'Annuler', value: 0, cls: 'ghost' }, { label: 'Quitter', value: 1, cls: 'red' }, { label: 'Enregistrer', value: 2, cls: 'blue' }] });
      if (!r.value) return;
      if (r.value === 2) { if (!(await doSave())) return; await new Promise(res => later(reduced() ? 50 : 700, res)); }
    }
    leaving = true; persist();
    host.exit();
  }

  // ---------- État des boutons ----------
  function refresh() {
    bUndo.classList.toggle('off', hi <= 0);
    bRedo.classList.toggle('off', hi >= hist.length - 1);
    bGrid.classList.toggle('on', snapOn);
    bSym.classList.toggle('on', symOn); bMirror.classList.toggle('show', symOn);
    bClear.classList.toggle('off', !map.objects.some(o => tdef(o).deletable));
    bSave.classList.toggle('dirty', dirty() && !pristine());
    const n = (userMaps.list(gid) || []).length;
    const badge = bMaps.querySelector('.ed-badge'); badge.textContent = n || ''; badge.classList.toggle('on', n > 0);
    bTest.classList.toggle('warn', issues.length > 0);
  }

  // ---------- Clavier (ordinateur / iPad avec clavier) ----------
  function onKey(e) {
    if (e.target === nameIn || e.target.tagName === 'INPUT') return;
    const k = e.key, mod = e.ctrlKey || e.metaKey;
    if (mod && (k === 'z' || k === 'Z')) { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
    else if (mod && (k === 'y' || k === 'Y')) { e.preventDefault(); redo(); }
    else if (mod && (k === 'd' || k === 'D')) { e.preventDefault(); dupSel(); }
    else if (modal) { if (k === 'Escape') { dlgClose?.(); ui.querySelector('.ed-sheet:not(.dlg):last-of-type')?.click(); } }
    else if (k === 'Delete' || k === 'Backspace') { if (sel && isPts(sel) && selPt >= 0) delPt(sel, selPt); else delSel(); }
    else if (k === 'Escape') select(null);
    else if (sel && k.startsWith('Arrow')) {
      e.preventDefault();
      const g = gstep() * (e.shiftKey ? 5 : 1), u = upS();
      const [dx, dy] = { ArrowLeft: [-g, 0], ArrowRight: [g, 0], ArrowUp: [0, g * u], ArrowDown: [0, -g * u] }[k];
      moveTo(sel, sel.x + dx, sel.y + dy); commit();
    }
  }

  // ---------- Rendu ----------
  let dotPat = null;
  function backdrop(w, h) {
    ctx.fillStyle = '#262b36'; ctx.fillRect(0, 0, w, h);
    if (!dotPat) {
      const c = document.createElement('canvas'); c.width = c.height = 22;
      const g = c.getContext('2d'); g.fillStyle = 'rgba(255,255,255,.07)'; g.beginPath(); g.arc(11, 11, 1.6, 0, 7); g.fill();
      dotPat = ctx.createPattern(c, 'repeat');
    }
    ctx.fillStyle = dotPat; ctx.fillRect(0, 0, w, h);
  }
  function rrPath(x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function drawGrid() {
    const g = L.grid, sp = g * ppm();
    if (sp < 7) return;
    const [ax, ay] = s2w(L.ox, L.oy), [bx, by] = s2w(L.ox + L.AW, L.oy + L.AH);
    const x0 = Math.min(ax, bx), x1 = Math.max(ax, bx), y0 = Math.min(ay, by), y1 = Math.max(ay, by);
    ctx.save(); ctx.lineWidth = 1;
    for (const major of [false, true]) {
      ctx.strokeStyle = major ? 'rgba(255,255,255,.34)' : 'rgba(255,255,255,.16)';
      ctx.beginPath();
      for (let i = Math.ceil(x0 / g); i * g <= x1; i++) { if ((Math.abs(i) % 4 === 0) !== major) continue; const [sx] = w2s(i * g, 0); ctx.moveTo(Math.round(sx) + .5, L.oy); ctx.lineTo(Math.round(sx) + .5, L.oy + L.AH); }
      for (let i = Math.ceil(y0 / g); i * g <= y1; i++) { if ((Math.abs(i) % 4 === 0) !== major) continue; const [, sy] = w2s(0, i * g); ctx.moveTo(L.ox, Math.round(sy) + .5); ctx.lineTo(L.ox + L.AW, Math.round(sy) + .5); }
      ctx.stroke();
    }
    ctx.restore();
  }
  function drawAxis(t) {
    const [sx] = w2s(AX(), 0);
    ctx.save();
    const k = sweep ? clamp((performance.now() - sweep) / 520, 0, 1) : 1;
    if (k < 1) { // balayage : le miroir se propage de l'axe vers les bords
      const e = 1 - Math.pow(1 - k, 2), d = Math.max(sx - L.ox, L.ox + L.AW - sx) * e;
      ctx.globalAlpha = .5 * (1 - k); ctx.fillStyle = CYAN;
      ctx.fillRect(sx - d, L.oy, d * 2, L.AH);
      ctx.globalAlpha = 1;
    } else sweep = 0;
    ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(27,27,47,.22)'; ctx.beginPath(); ctx.moveTo(sx, L.oy); ctx.lineTo(sx, L.oy + L.AH); ctx.stroke();
    ctx.lineWidth = 2.5; ctx.strokeStyle = CYAN; ctx.setLineDash([10, 8]); ctx.lineDashOffset = -t * 16;
    ctx.beginPath(); ctx.moveTo(sx, L.oy); ctx.lineTo(sx, L.oy + L.AH); ctx.stroke(); ctx.setLineDash([]);
    // pastille « miroir » en haut de l'axe
    const y = L.oy + 16;
    ctx.fillStyle = INK; rrPath(sx - 22, y - 11, 44, 22, 11); ctx.fill();
    ctx.fillStyle = CYAN;
    ctx.beginPath(); ctx.moveTo(sx - 4, y - 6); ctx.lineTo(sx - 15, y + 6); ctx.lineTo(sx - 4, y + 6); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(sx + 4, y - 6); ctx.lineTo(sx + 15, y + 6); ctx.lineTo(sx + 4, y + 6); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  function drawGuides() {
    ctx.save(); ctx.lineWidth = 2; ctx.setLineDash([7, 5]);
    for (const [arr, col] of [[guides.x, PINK], [guides.m, CYAN]]) for (const gx of arr) {
      const [sx] = w2s(gx, 0); ctx.strokeStyle = col; ctx.beginPath(); ctx.moveTo(sx, L.oy); ctx.lineTo(sx, L.oy + L.AH); ctx.stroke();
      if (col === CYAN) { const [mx] = w2s(L.axisX, 0); ctx.globalAlpha = .55; ctx.beginPath(); ctx.moveTo(mx, L.oy); ctx.lineTo(mx, L.oy + L.AH); ctx.stroke(); ctx.globalAlpha = 1; }
    }
    for (const gy of guides.y) { const [, sy] = w2s(0, gy); ctx.strokeStyle = PINK; ctx.beginPath(); ctx.moveTo(L.ox, sy); ctx.lineTo(L.ox + L.AW, sy); ctx.stroke(); }
    ctx.restore();
  }
  function strokeShape(o, w1, c1, w2, c2, dash, off) {
    ctx.beginPath();
    if (isPts(o)) {
      const t = tdef(o), S = o.points.map(p => w2s(p[0], p[1]));
      if (!S.length) return;
      tracePoints(ctx, S, { closed: !!t.closed, smooth: !!t.smooth });
    } else {
      const F = frameOf(o); F.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath();
    }
    ctx.setLineDash([]); ctx.lineWidth = w1; ctx.strokeStyle = c1; ctx.stroke();
    ctx.setLineDash(dash); ctx.lineDashOffset = off; ctx.lineWidth = w2; ctx.strokeStyle = c2; ctx.stroke();
    ctx.setLineDash([]);
  }
  function drawHandle(h, t, active) {
    const k = active ? 1.22 : 1;
    ctx.save(); ctx.translate(h.x, h.y); ctx.scale(k, k);
    ctx.lineWidth = 3; ctx.strokeStyle = INK;
    if (h.k === 'rot') {
      ctx.fillStyle = 'rgba(27,27,47,.25)'; ctx.beginPath(); ctx.arc(0, 2.5, 15, 0, 7); ctx.fill();
      ctx.fillStyle = YEL; ctx.beginPath(); ctx.arc(0, 0, 15, 0, 7); ctx.fill(); ctx.stroke();
      ctx.lineWidth = 2.6; ctx.lineCap = 'round'; ctx.beginPath(); ctx.arc(0, 0, 7, -2.6, 1.4); ctx.stroke();
      const ax = Math.cos(1.4) * 7, ay = Math.sin(1.4) * 7;
      ctx.beginPath(); ctx.moveTo(ax - 4.5, ay + 1); ctx.lineTo(ax, ay); ctx.lineTo(ax + .5, ay - 4.5); ctx.stroke();
    } else if (h.k === 'res') {
      ctx.fillStyle = 'rgba(27,27,47,.25)'; ctx.beginPath(); ctx.arc(0, 2.5, 14, 0, 7); ctx.fill();
      ctx.fillStyle = CYAN; ctx.beginPath(); ctx.arc(0, 0, 14, 0, 7); ctx.fill(); ctx.stroke();
      const [cx, cy] = w2s(sel.x, sel.y), a = Math.atan2(h.y - cy, h.x - cx);
      ctx.rotate(a); ctx.lineWidth = 2.6; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(-7, 0); ctx.lineTo(7, 0);
      ctx.moveTo(3.5, -3.5); ctx.lineTo(7, 0); ctx.lineTo(3.5, 3.5); ctx.moveTo(-3.5, -3.5); ctx.lineTo(-7, 0); ctx.lineTo(-3.5, 3.5); ctx.stroke();
    } else if (h.k === 'pt') {
      const on = h.i === selPt;
      ctx.fillStyle = 'rgba(27,27,47,.25)'; ctx.beginPath(); ctx.arc(0, 2, on ? 12 : 10, 0, 7); ctx.fill();
      ctx.fillStyle = on ? PINK : '#fff'; ctx.beginPath(); ctx.arc(0, 0, on ? 12 : 10, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = on ? '#fff' : PINK; ctx.beginPath(); ctx.arc(0, 0, on ? 4 : 3.6, 0, 7); ctx.fill();
    } else if (h.k === 'mid') {
      ctx.globalAlpha = .92; ctx.lineWidth = 2.2;
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, 0, 8.5, 0, 7); ctx.fill(); ctx.stroke();
      ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(-4, 0); ctx.lineTo(4, 0); ctx.moveTo(0, -4); ctx.lineTo(0, 4); ctx.stroke();
    }
    ctx.restore();
  }
  function drawBubble(b) {
    ctx.save();
    ctx.font = `900 15px ${getComputedStyle(ui).fontFamily}`;
    const tw = ctx.measureText(b.text).width, w = tw + 20, h = 28;
    let x = clamp(b.x - w / 2, 4, L.w - w - 4), y = b.y - 62; if (y < 4) y = b.y + 34;
    ctx.fillStyle = 'rgba(0,0,0,.25)'; rrPath(x, y + 3, w, h, 14); ctx.fill();
    ctx.fillStyle = INK; rrPath(x, y, w, h, 14); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(b.text, x + w / 2, y + h / 2 + 1);
    ctx.restore();
  }
  function render(t) {
    const { w, h } = fit();
    if (needLayout || !L || L.w !== w || L.h !== h) layout();
    if (camAnim) {
      const k = clamp((performance.now() - camAnim.t0) / 320, 0, 1), e = 1 - Math.pow(1 - k, 3);
      for (const q of ['z', 'x', 'y']) cam[q] = camAnim.from[q] + (camAnim.to[q] - camAnim.from[q]) * e;
      if (k >= 1) camAnim = null;
    }
    backdrop(w, h);
    const { ox, oy, AW, AH } = L, R = 16;
    // ombre + terrain (même ratio que l'écran de jeu)
    const ai = reduced() ? 1 : clamp((performance.now() - abIn) / 380, 0, 1), ae = 1 - Math.pow(1 - ai, 3);
    ctx.save();
    if (ai < 1) { const s = .94 + .06 * ae; ctx.globalAlpha = .3 + .7 * ae; ctx.translate(ox + AW / 2, oy + AH / 2); ctx.scale(s, s); ctx.translate(-ox - AW / 2, -oy - AH / 2); }
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 22; ctx.shadowOffsetY = 6; ctx.fillStyle = '#000'; rrPath(ox, oy, AW, AH, R); ctx.fill(); ctx.restore();
    ctx.save(); rrPath(ox, oy, AW, AH, R); ctx.clip();
    ctx.save(); ctx.translate(ox + cam.x, oy + cam.y); ctx.scale(cam.z, cam.z);
    try { spec.draw(ctx, map, themeOf(map), L.v, AW, AH, t); } catch (e) { if (!render.err) { render.err = 1; console.error(e); } }
    ctx.restore();
    if (snapOn) drawGrid();
    // objets en défaut (hors terrain…)
    if (bad.size) {
      const pulse = .55 + .45 * Math.sin(t * 6);
      ctx.globalAlpha = pulse;
      bad.forEach(i => { const o = map.objects[i]; if (o && o !== sel) strokeShape(o, 7, 'rgba(255,59,48,.35)', 3, BAD, [], 0); });
      ctx.globalAlpha = 1;
    }
    if (symOn) drawAxis(t);
    drawGuides();
    ctx.restore();
    ctx.lineWidth = 2.5; ctx.strokeStyle = 'rgba(255,255,255,.9)'; rrPath(ox + 1.25, oy + 1.25, AW - 2.5, AH - 2.5, R - 1); ctx.stroke();
    ctx.restore();
    // sélection + poignées
    if (sel && map.objects.includes(sel) && !modal) {
      ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      const moving = G && G.moved;
      const tw = symOn ? twinOf(sel) : null;
      if (tw) { ctx.globalAlpha = .9; strokeShape(tw, 5, 'rgba(255,255,255,.55)', 2.5, CYAN, [5, 6], t * 20); ctx.globalAlpha = 1; }
      if (isPts(sel)) { ctx.globalAlpha = .85; strokeShape(sel, 3.5, 'rgba(255,255,255,.8)', 2, bad.has(map.objects.indexOf(sel)) ? BAD : PINK, [7, 6], -t * 28); ctx.globalAlpha = 1; }
      else strokeShape(sel, 6, 'rgba(255,255,255,.9)', 3, bad.has(map.objects.indexOf(sel)) ? BAD : PINK, [9, 7], -t * 28);
      if (!CG) {
        const H = handlesOf(sel), act = G && G.h;
        for (const hd of H) if (hd.k === 'rot') {
          ctx.lineWidth = 2.5; ctx.strokeStyle = PINK; ctx.setLineDash([]); ctx.beginPath(); ctx.moveTo(hd.bx, hd.by); ctx.lineTo(hd.x, hd.y); ctx.stroke();
        }
        for (const k of ['mid', 'pt', 'res', 'rot']) for (const hd of H) if (hd.k === k && !(moving && G.kind === 'move' && k === 'mid')) drawHandle(hd, t, act && act.k === hd.k && act.i === hd.i);
      }
      ctx.restore();
    }
    // anneaux d'apparition
    const now = performance.now();
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i], k = (now - r.t0) / 450;
      if (k >= 1) { rings.splice(i, 1); continue; }
      ctx.save(); ctx.globalAlpha = 1 - k; ctx.lineWidth = 4 * (1 - k) + 1; ctx.strokeStyle = '#fff';
      ctx.beginPath(); ctx.arc(r.x, r.y, (r.r || 16) + k * (r.r ? r.r : 56), 0, 7); ctx.stroke(); ctx.restore();
    }
    if (bubble) drawBubble(bubble);
    drawThumbs();
    placeCard();
    bFit.classList.toggle('show', cam.z > 1.01);
  }

  // ---------- Démarrage ----------
  stage.el.addEventListener('pointerdown', onDown);
  stage.el.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
  window.addEventListener('keydown', onKey);
  revalidate(); updateThemeChip(); refresh(); persist();
  const lp = loop(() => {}, t => { if (!dead) render(t); });
  // accès de test (Playwright) : #eddebug dans l'URL
  if (location.hash.includes('eddebug')) window.__ed = { handles: () => sel ? handlesOf(sel) : null, get map() { return map; }, get sel() { return sel; },
    select: i => { select(map.objects[i]); }, w2s: (x, y) => w2s(x, y), get cam() { return cam; }, get hist() { return hist.length + ':' + hi; } };
  if (document.fonts?.ready) document.fonts.ready.then(() => { needLayout = true; });

  return {
    destroy() {
      if (dead) return;
      dead = true;
      lp.stop(); remove(); ui.remove();
      for (const id of timers) clearTimeout(id); timers.clear();
      stage.el.removeEventListener('pointerdown', onDown);
      stage.el.removeEventListener('wheel', onWheel);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('keydown', onKey);
      cleanups.forEach(f => f());
      thumbQ.length = 0;
    },
  };
}

function btn(html, cls, fn, label) {
  const b = el('button', cls, html);
  if (label) b.setAttribute('aria-label', label);
  b.onclick = e => { e.stopPropagation(); fn(e); };
  return b;
}
function niceStep(v) {
  const p = Math.pow(10, Math.floor(Math.log10(v))), m = v / p;
  return (m < 1.5 ? 1 : m < 3.5 ? 2.5 : m < 7.5 ? 5 : 10) * p;
}
