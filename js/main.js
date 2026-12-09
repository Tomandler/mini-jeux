import { GAMES } from './core/registry.js';
import { score, store } from './core/store.js';
import { randomTheme } from './core/themes.js';
import { createStage } from './core/stage.js';
import { bump, confetti, flash, reduced } from './core/anim.js';
import { sfx, music, isMuted, setMuted } from './core/sound.js';

const app = document.getElementById('app');
const $ = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const INK = '#1b1b2f';
const COL = { red: '#ff5a4f', blue: '#22b3f5' };

// ---------- Pictos (SVG originaux) ----------
// Bonhomme : look = direction du regard (-1 gauche, +1 droite) ; stroke = contour (écran de victoire)
const PERSON = (c, { look = 0, stroke = '' } = {}) => {
  const ex = look * 2, px = look * 2.6;
  const shape = f => `<path d="M6 120 V92 a44 40 0 0 1 88 0 V120z" fill="${f}"/><circle cx="50" cy="30" r="26" fill="${f}"/>`;
  // contour : silhouette épaissie dessinée dessous -> un seul contour propre autour de la tête + du corps
  const outline = stroke ? `<g stroke="${stroke}" stroke-width="11" stroke-linejoin="round">${shape(stroke)}</g>` : '';
  return `<svg class="person" viewBox="0 0 100 120">${outline}${shape(c)}
    <g class="eyes"><ellipse cx="${40 + ex}" cy="28" rx="6" ry="7.5" fill="#fff"/><ellipse cx="${60 + ex}" cy="28" rx="6" ry="7.5" fill="#fff"/>
    <g class="pupils" fill="${INK}"><circle cx="${40 + ex + px}" cy="29.5" r="3.4"/><circle cx="${60 + ex + px}" cy="29.5" r="3.4"/></g></g></svg>`;
};
const CROWN = `<svg class="crown" viewBox="0 0 100 64"><path d="M10 58 L5 14 L30 34 L50 5 L70 34 L95 14 L90 58Z" fill="#ffd23f" stroke="${INK}" stroke-width="6" stroke-linejoin="round"/>
  <path d="M14 48 H86" stroke="#f2a02c" stroke-width="6" stroke-linecap="round"/><circle cx="50" cy="40" r="6" fill="#ff5a4f" stroke="${INK}" stroke-width="4"/></svg>`;
const PODIUM = `<svg class="podium" viewBox="0 0 124 46"><rect x="3" y="3" width="118" height="40" rx="9" fill="#fff" stroke="${INK}" stroke-width="5"/>
  <rect x="9" y="9" width="106" height="5" rx="2.5" fill="#dbe5f0"/><path d="M62 15l3.2 6.6 7.3.9-5.4 5 1.4 7.2L62 31.2l-6.5 3.5 1.4-7.2-5.4-5 7.3-.9z" fill="#ffd23f" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/></svg>`;
const DICE = `<svg class="dice" viewBox="0 0 48 48"><rect x="4" y="4" width="40" height="40" rx="11" fill="#fff" stroke="${INK}" stroke-width="4"/>
  <rect x="8" y="35" width="32" height="5" rx="2.5" fill="#dbe5f0"/><g fill="${INK}"><circle cx="15" cy="15" r="4"/><circle cx="33" cy="15" r="4"/>
  <circle cx="15" cy="31" r="4"/><circle cx="33" cy="31" r="4"/></g><circle cx="24" cy="23" r="4.6" fill="#ff5a4f"/></svg>`;
const ICON = {
  gear: `<svg viewBox="0 0 24 24"><path fill="#fff" d="M19.4 13a7.6 7.6 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.4 7.4 0 0 0-1.7-1L15 3h-4l-.4 2.9a7.4 7.4 0 0 0-1.7 1l-2.5-1-2 3.5L6.6 11a7.6 7.6 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1a7.4 7.4 0 0 0 1.7 1L11 21h4l.4-2.9a7.4 7.4 0 0 0 1.7-1l2.5 1 2-3.5zM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z"/></svg>`,
  play: `<svg viewBox="0 0 24 24"><path d="M7 4.5v15a1.2 1.2 0 0 0 1.8 1l12-7.5a1.2 1.2 0 0 0 0-2l-12-7.5A1.2 1.2 0 0 0 7 4.5z" fill="#fff"/></svg>`,
  edit: `<svg viewBox="0 0 24 24"><path d="M4 20l1-5L15.5 4.5a2.1 2.1 0 0 1 3 0l1 1a2.1 2.1 0 0 1 0 3L9 19z" fill="#fff"/><path d="M4 20l1-5 4 4z" fill="#ffe2bf"/><path d="M13.5 6.5l4 4" stroke="#c27712" stroke-width="2"/></svg>`,
  again: `<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 3.5v5h-5"/></svg>`,
  home: `<svg viewBox="0 0 24 24"><path d="M3.5 11.2 12 4l8.5 7.2V20a1 1 0 0 1-1 1H15v-6H9v6H4.5a1 1 0 0 1-1-1z" fill="currentColor"/></svg>`,
  back: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>`,
  x: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>`,
  sound: `<svg viewBox="0 0 24 24"><path d="M3 9.5v5h3.8L12 19V5L6.8 9.5z" fill="#fff"/><path d="M15.2 8.6a5 5 0 0 1 0 6.8M17.8 5.9a9 9 0 0 1 0 12.2" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></svg>`,
  mute: `<svg viewBox="0 0 24 24"><path d="M3 9.5v5h3.8L12 19V5L6.8 9.5z" fill="#fff"/><path d="M15.5 9.5l6 5M21.5 9.5l-6 5" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/></svg>`,
  star: c => `<svg viewBox="0 0 24 24"><path d="M12 2l2.9 6.3 6.9.8-5.1 4.7 1.4 6.8L12 17.2 5.9 20.6l1.4-6.8L2.2 9.1l6.9-.8z" fill="${c}" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/></svg>`,
};
const oneLine = s => s.replace('\n', ' ');
// « tap » sur tout bouton des écrans d'interface (menu, feuilles, victoire) ; le son se déverrouille au 1er toucher (sound.js)
document.addEventListener('pointerdown', e => {
  const b = e.target.closest?.('.menu button, .sheet button, .win button');
  if (b && !b.disabled) sfx('tap');
}, true);

// ---------- Transitions (volet circulaire) ----------
let busy = false;
const CLIP = !!window.CSS?.supports?.('clip-path', 'circle(1px at 1px 1px)');
// Couvre l'écran (volet qui part de `from`), exécute fn() pendant que c'est caché, puis dévoile.
async function transition(fn, { color = '#3d4350', from = null, splash = '', minHold = 0 } = {}) {
  if (busy) return;
  busy = true;
  sfx('swoosh');
  const cov = $(`<div class="wipe" style="--w:${color}">${splash}</div>`);
  app.append(cov);
  const A = app.getBoundingClientRect();
  let x = A.width / 2, y = A.height / 2;
  if (from instanceof Element && from.isConnected) { const r = from.getBoundingClientRect(); x = r.left + r.width / 2 - A.left; y = r.top + r.height / 2 - A.top; }
  const R = Math.hypot(Math.max(x, A.width - x), Math.max(y, A.height - y)) + 4;
  const rm = reduced() || !CLIP;
  try {
    if (rm) await cov.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120 }).finished;
    else await cov.animate([{ clipPath: `circle(0px at ${x}px ${y}px)` }, { clipPath: `circle(${R}px at ${x}px ${y}px)` }],
      { duration: 420, easing: 'cubic-bezier(.55,0,.35,1)' }).finished;
    const t0 = performance.now();
    await fn(async () => { const w = minHold - (performance.now() - t0); if (w > 0 && !rm) await sleep(w); });
  } catch (e) { console.error(e); }
  sfx('swoosh', { pitch: 0.8, vol: 0.6 });
  try {
    const cx = A.width / 2, cy = A.height / 2, R2 = Math.hypot(cx, cy) + 4;
    if (rm) await cov.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, fill: 'forwards' }).finished;
    else {
      cov.querySelector('.splash')?.animate([{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(.3)', opacity: 0 }], { duration: 300, easing: 'ease-in', fill: 'forwards' });
      await cov.animate([{ clipPath: `circle(${R2}px at ${cx}px ${cy}px)` }, { clipPath: `circle(0px at ${cx}px ${cy}px)` }],
        { duration: 380, easing: 'cubic-bezier(.6,0,.4,1)', fill: 'forwards' }).finished;
    }
  } finally { cov.remove(); busy = false; }
}

// ---------- MENU ----------
let menuEl = null;
function showMenu() {
  const s = score.get();
  const seen = store.get('seenScore', s);
  menuEl?.remove();
  const menu = $(`<div class="menu">
    <div class="topbar">
      <button class="iconbtn btn3d gear" aria-label="Réglages">${ICON.gear}</button>
      <div class="logo btn3d" style="--b:#4a3f5c;--d:#2f2740;pointer-events:none"><span class="vs"><i></i><i></i></span><span>MINI <span class="t2">DUELS</span></span></div>
    </div>
    <div class="grid"></div>
    <div class="bottombar">
      <div class="player red"><div class="bob">${PERSON(COL.red, { look: 1 })}<b></b></div></div>
      <button class="random btn3d" aria-label="Jeu au hasard">${DICE}<span class="txt"><span>JEU AU </span><span>HASARD</span></span></button>
      <div class="player blue"><div class="bob">${PERSON(COL.blue, { look: -1 })}<b></b></div></div>
    </div>
  </div>`);
  const grid = menu.querySelector('.grid');
  GAMES.forEach((g, i) => {
    const c = $(`<button class="card" style="--c:${g.color};--e:${g.edge};--i:${i}" aria-label="${oneLine(g.name)}">
      <div class="art">${g.art}</div><div class="name">${g.name.replace('\n', '<br>')}</div></button>`);
    c.onclick = () => { if (!busy && !menu.dataset.rolling) openGameSheet(g, c); };
    grid.append(c);
  });
  const rnd = menu.querySelector('.random');
  rnd.onclick = () => randomGame(menu, rnd);
  menu.querySelector('.gear').onclick = e => openSettings(e.currentTarget);
  app.prepend(menu);
  menuEl = menu;
  music('menu');
  playScores(menu, seen, s);
  store.set('seenScore', s);
}

// Scores du menu : s'ils ont augmenté depuis la dernière visite -> ils comptent, sautent et pétillent.
function playScores(menu, seen, s) {
  for (const p of ['red', 'blue']) {
    const pl = menu.querySelector(`.player.${p}`), b = pl.querySelector('b');
    const from = Math.max(0, seen?.[p] ?? 0), to = s[p];
    if (to > from && !reduced()) {
      b.textContent = from;
      setTimeout(async () => {
        if (!pl.isConnected) return;
        pl.classList.remove('cheer'); void pl.offsetWidth; pl.classList.add('cheer');
        const n = Math.min(to - from, 5);
        for (let k = 1; k <= n; k++) {
          await sleep(k === 1 ? 260 : 140);
          b.textContent = Math.round(from + (to - from) * k / n); bump(b, 1.6); sfx('point', { pitch: 1 + k * 0.08, vol: 0.7 });
        }
        sparkle(pl, p === 'red' ? ['#ff5a4f', '#ffd23f', '#fff'] : ['#22b3f5', '#ffd23f', '#fff']);
        setTimeout(() => pl.classList.remove('cheer'), 900);
      }, 700 + (p === 'blue' ? 120 : 0));
    } else b.textContent = to;
  }
}
// petites étoiles qui jaillissent d'un élément (DOM, pour le menu)
function sparkle(el, colors, n = 12) {
  const host = el.closest('.bottombar') || el.parentElement;
  const r = el.getBoundingClientRect(), h = host.getBoundingClientRect();
  const cx = r.left + r.width / 2 - h.left, cy = r.top + r.height * .35 - h.top;
  for (let i = 0; i < n; i++) {
    const s = $(`<i class="spark">${ICON.star(colors[i % colors.length])}</i>`);
    s.style.left = cx + 'px'; s.style.top = cy + 'px';
    host.append(s);
    const a = -Math.PI / 2 + (Math.random() - .5) * 2.6, d = 50 + Math.random() * 70, sz = .9 + Math.random() * .9;
    s.animate([
      { transform: `translate(0,0) scale(.2) rotate(0)`, opacity: 1 },
      { transform: `translate(${Math.cos(a) * d}px,${Math.sin(a) * d}px) scale(${sz * 1.6}) rotate(${Math.random() * 300 - 150}deg)`, opacity: 1, offset: .55 },
      { transform: `translate(${Math.cos(a) * d * 1.25}px,${Math.sin(a) * d * 1.25 + 30}px) scale(.2) rotate(${Math.random() * 400 - 200}deg)`, opacity: 0 },
    ], { duration: 900 + Math.random() * 300, easing: 'cubic-bezier(.2,.8,.4,1)' }).onfinish = () => s.remove();
  }
}

// « Jeu au hasard » : roulette sur les cartes puis lancement.
async function randomGame(menu, btn) {
  if (busy || menu.dataset.rolling) return;
  menu.dataset.rolling = '1';
  const cards = [...menu.querySelectorAll('.card')];
  const n = cards.length, target = (Math.random() * n) | 0;
  try {
    if (n > 1 && !reduced()) {
      btn.classList.add('rolling');
      const steps = n * Math.max(1, Math.ceil(9 / n)) + target + 1;
      const f = Math.pow(5, 1 / steps);
      let d = 40;
      for (let k = 0; k < steps; k++) {
        cards.forEach(c => c.classList.remove('pick'));
        cards[k % n].classList.add('pick');
        sfx('tap', { pitch: 0.8 + k / steps * 0.9, vol: 0.5 });
        await sleep(d); d *= f;
      }
      btn.classList.remove('rolling');
    }
    const c = cards[target];
    cards.forEach(x => x.classList.remove('pick'));
    c.classList.add('pick', 'chosen');
    sfx('bumper');
    c.scrollIntoView?.({ block: 'nearest', behavior: reduced() ? 'auto' : 'smooth' });
    await sleep(reduced() ? 60 : 420);
    launch(GAMES[target], 'start', c);
  } finally { delete menu.dataset.rolling; btn.classList.remove('rolling'); }
}

// ---------- Feuilles ----------
function sheet(inner, { from = null, cls = '' } = {}) {
  const sh = $(`<div class="sheet" role="dialog"><div class="panel ${cls}">${inner}</div></div>`);
  app.append(sh);
  const panel = sh.querySelector('.panel');
  if (!reduced()) {
    let t0 = 'translateY(50px) scale(.8)';
    if (from instanceof Element) {
      const r = from.getBoundingClientRect(), p = panel.getBoundingClientRect();
      const s = Math.max(.25, Math.min(r.width / p.width, r.height / p.height));
      t0 = `translate(${r.left + r.width / 2 - (p.left + p.width / 2)}px,${r.top + r.height / 2 - (p.top + p.height / 2)}px) scale(${s})`;
    }
    panel.animate([{ transform: t0, opacity: .3, borderRadius: '40px' }, { transform: 'none', opacity: 1, offset: .5 }, { transform: 'none', opacity: 1 }],
      { duration: 460, easing: 'cubic-bezier(.2,1.2,.35,1)' });
  }
  let closing = false;
  const close = async () => {
    if (closing) return; closing = true;
    sh.classList.add('out'); sh.style.pointerEvents = 'none';
    if (!reduced()) await panel.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(40px) scale(.88)', opacity: 0 }],
      { duration: 190, easing: 'cubic-bezier(.5,0,.75,0)', fill: 'forwards' }).finished.catch(() => {});
    sh.remove();
  };
  sh.addEventListener('click', e => { if (e.target === sh) close(); });
  sh.querySelectorAll('.close').forEach(b => b.addEventListener('click', close));
  return { el: sh, close };
}
function openGameSheet(g, card) {
  const { el, close } = sheet(`<div class="sheetart" style="--e:${g.edge};--c:${g.color}">${g.art}<h2>${g.name.replace('\n', '<br>')}</h2></div>
    <div class="sheetbtns">
      <button class="big btn3d play">${ICON.play}<span>JOUER</span></button>
      ${g.hasEditor ? `<button class="big btn3d edit">${ICON.edit}<span>ÉDITEUR DE MAPS</span></button>` : ''}
      <button class="close">Retour</button>
    </div>`, { from: card, cls: 'game' });
  const play = el.querySelector('.play'), edit = el.querySelector('.edit');
  play.onclick = () => { close(); launch(g, 'start', play); };
  edit?.addEventListener('click', () => { close(); launch(g, 'editor', edit); });
}
function openSettings(btn) {
  const s = score.get();
  const { el, close } = sheet(`<h2>RÉGLAGES</h2>
    <div class="scorecard"><div class="sp">${PERSON(COL.red, { look: 1 })}<b>${s.red}</b></div><i></i><div class="sp">${PERSON(COL.blue, { look: -1 })}<b>${s.blue}</b></div></div>
    <div class="sheetbtns">
      <button class="big btn3d sound"></button>
      <button class="big btn3d reset">REMETTRE À 0</button>
      <button class="close">Fermer</button>
    </div>`, { from: btn });
  const snd = el.querySelector('.sound');
  const paintSound = () => {
    const off = isMuted();
    snd.classList.toggle('off', off);
    snd.innerHTML = (off ? ICON.mute : ICON.sound) + `<span>SON : ${off ? 'COUPÉ' : 'ACTIVÉ'}</span>`;
  };
  paintSound();
  snd.onclick = () => {
    setMuted(!isMuted()); paintSound(); bump(snd, 1.06);
    if (!isMuted()) setTimeout(() => sfx('bumper'), 160); // le temps que l'audio se réveille
  };
  const reset = el.querySelector('.reset');
  reset.onclick = () => {
    if (!reset.dataset.sure) { reset.dataset.sure = 1; reset.classList.add('danger'); reset.textContent = 'SÛR ? TOUCHE ENCORE'; bump(reset, 1.06); return; }
    score.reset(); store.set('seenScore', score.get());
    el.querySelectorAll('.sp b').forEach(b => { b.textContent = 0; bump(b, 1.5); });
    menuEl?.querySelectorAll('.player b').forEach(b => { b.textContent = 0; bump(b, 1.5); });
    reset.textContent = 'C\'EST FAIT !'; reset.classList.remove('danger'); reset.style.setProperty('--b', 'var(--green)'); reset.style.setProperty('--d', 'var(--green-d)');
    setTimeout(close, reduced() ? 150 : 650);
  };
}

// ---------- ÉCRAN DE JEU ----------
// host donné au jeu (API stable) :
//   stage   : conteneur paysage (tourné automatiquement si le téléphone est en portrait)
//   theme   : thème tiré au hasard   | onWin(player) : fin de partie, +1 au score cumulé, écran de victoire
//   setScore(red, blue) : affiche le score de la manche | exit() : retour menu (ou retour éditeur après un test)
//   gameId, opts ({ map?, back? }), test(map) : éditeur -> tester la map
let current = null;

function splashFor(g) {
  return `<div class="splash" style="--e:${g.edge}"><div class="sc">${g.art}</div><div class="sn">${g.name.replace('\n', '<br>')}</div><div class="dots"><i></i><i></i><i></i></div></div>`;
}
function launch(g, mode, from) {
  transition(async hold => {
    const mod = (await g.load()).default; // chargé pendant que le volet couvre l'écran
    await hold();
    leave(); menuEl?.remove(); menuEl = null;
    await safeMount(g, mode, {}, mod);
  }, { color: g.color, from, splash: splashFor(g), minHold: 650 });
}
// Monte un jeu ; si le jeu plante au démarrage, on revient proprement au menu au lieu d'un écran noir.
async function safeMount(g, mode, opts, mod) {
  try { await mountGame(g, mode, opts, mod); }
  catch (e) { console.error(e); leave(); document.querySelectorAll('.gamescreen').forEach(n => n.remove()); if (!menuEl) showMenu(); }
}

async function mountGame(g, mode, opts = {}, mod = null) {
  mod ??= (await g.load()).default;
  const stage = createStage(app);
  const pillScore = $(`<div class="pill score"><b class="r">0</b><i></i><b class="b">0</b></div>`);
  const pillExit = $(`<button class="pill exit ui">${ICON.x}<span>QUITTER</span></button>`);
  stage.hud.append(pillScore, pillExit);
  if (mode !== 'start') pillScore.remove();
  const dR = pillScore.querySelector('.r'), dB = pillScore.querySelector('.b');
  const setDigit = (d, v) => { if (d.textContent !== String(v)) { d.textContent = v; bump(d, 1.7); } };
  let won = false;
  const me = { stage, inst: null, back: opts.back };
  const host = {
    stage, theme: randomTheme(), gameId: g.id, opts,
    exit: () => exit(),
    // éditeur -> tester la map en cours, puis revenir dans l'éditeur avec cette map
    test(map) {
      transition(() => { leave(); return safeMount(g, 'start', { map, back: () => safeMount(g, 'editor', { map }) }); }, { color: '#47b549' });
    },
    setScore(r, b) { setDigit(dR, r); setDigit(dB, b); },
    onWin(player) {
      if (won || current !== me) return;
      won = true;
      const total = (opts.map || (player !== 'red' && player !== 'blue')) ? null : score.add(player); // une partie de test ne compte pas
      showWin(stage, player, total, {
        backLabel: opts.back ? 'ÉDITEUR' : 'MENU',
        replay: btn => transition(() => { leave(); return safeMount(g, 'start', opts); }, { color: COL[player] || '#3d4350', from: btn }),
        home: btn => exit(btn),
      });
    },
  };
  current = me;
  music(mode === 'start' ? 'game' : 'menu');
  me.inst = mod[mode](host);
  // Appui LONG (0,7 s) pour quitter : évite de sortir par erreur en pleine partie.
  holdToQuit(pillExit, () => exit(pillExit));
  if (stage.hud.querySelector('.ed-quit')) pillExit.remove(); // l'éditeur a déjà son bouton ✕
}

function showWin(stage, player, total, { backLabel, replay, home }) {
  const isP = player === 'red' || player === 'blue';
  const words = isP ? [player === 'red' ? 'ROUGE' : 'BLEU', 'GAGNE !'] : ['ÉGALITÉ', '!'];
  const letters = (w, base) => [...w].map((ch, i) => ch === ' ' ? ' ' : `<span class="ch" style="--k:${base + i}">${ch}</span>`).join('');
  const prev = total ? { ...total, [player]: total[player] - 1 } : null;
  const ov = $(`<div class="win ui ${isP ? player : 'draw'}">
    <div class="win-rays"></div>
    <div class="win-card">
      <div class="win-hero"><div class="hb">${isP ? CROWN : ''}${PERSON(isP ? COL[player] : '#b9b0cc', { stroke: INK, look: 0 })}</div>${PODIUM}</div>
      <div class="win-main">
        <div class="win-title"><span class="ln">${letters(words[0], 0)}</span><span class="ln">${letters(words[1], words[0].length)}</span></div>
        ${prev ? `<div class="win-score"><small>TOTAL</small><b class="r">${prev.red}</b><i></i><b class="b">${prev.blue}</b></div>`
               : `<div class="win-tag">${isP ? 'Partie test : pas comptée' : 'Personne ne marque'}</div>`}
        <div class="win-btns">
          <button class="wbtn btn3d again">${ICON.again}<span>REJOUER</span></button>
          <button class="wbtn btn3d home">${backLabel === 'MENU' ? ICON.home : ICON.back}<span>${backLabel}</span></button>
        </div>
      </div>
    </div>
  </div>`);
  stage.hud.append(ov);
  music(null);
  sfx(isP ? 'win' : 'whistle');
  flash(stage, '#fff');
  if (isP) confetti(stage, player === 'red' ? ['#ff5a4f', '#ffd23f', '#ffffff', '#ff9a8f'] : ['#22b3f5', '#ffd23f', '#ffffff', '#8fe0ff']);
  if (prev) setTimeout(() => {
    const d = ov.querySelector(player === 'red' ? '.win-score .r' : '.win-score .b');
    if (d) { d.textContent = total[player]; bump(d, 1.8); }
  }, reduced() ? 0 : 1100);
  // boutons actifs après un court délai : évite les appuis involontaires des joueurs qui tapotaient encore
  setTimeout(() => ov.classList.add('ready'), reduced() ? 300 : 1000);
  ov.querySelector('.again').onclick = e => replay(e.currentTarget);
  ov.querySelector('.home').onclick = e => home(e.currentTarget);
}

function leave() {
  if (!current) return null;
  const c = current; current = null;
  try { c.inst?.destroy?.(); } catch (e) { console.error(e); }
  c.stage.destroy();
  return c.back;
}
function holdToQuit(b, done, ms = 700) {
  let t = null, raf = 0, t0 = 0;
  const fill = document.createElement('i'); fill.className = 'holdfill'; b.prepend(fill);
  const label = b.querySelector('span'); const txt = label ? label.textContent : '';
  const stop = () => { clearTimeout(t); cancelAnimationFrame(raf); t = null; fill.style.transform = 'scaleX(0)'; if (label) label.textContent = txt; };
  const tick = () => { fill.style.transform = `scaleX(${Math.min(1, (performance.now() - t0) / ms)})`; raf = requestAnimationFrame(tick); };
  b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); if (t) return; t0 = performance.now(); if (label) label.textContent = 'MAINTIENS…'; tick(); t = setTimeout(() => { stop(); done(); }, ms); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => b.addEventListener(ev, stop));
  b.addEventListener('click', e => e.preventDefault());
  b.addEventListener('contextmenu', e => e.preventDefault());
}
function exit(from) {
  transition(() => {
    const back = leave();
    if (back) return back();
    showMenu();
  }, { color: '#3d4350', from });
}

showMenu();
if ('serviceWorker' in navigator) {
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').then(r => r.update()).catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !current) location.reload(); });
}
