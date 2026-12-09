import { GAMES } from './core/registry.js';
import { score } from './core/store.js';
import { randomTheme } from './core/themes.js';
import { createStage } from './core/stage.js';

const app = document.getElementById('app');
const $ = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; };
const PERSON = c => `<svg viewBox="0 0 100 120"><circle cx="50" cy="30" r="26" fill="${c}"/><path d="M6 120 V92 a44 40 0 0 1 88 0 V120z" fill="${c}"/></svg>`;

// ---------- MENU ----------
function showMenu() {
  const s = score.get();
  app.innerHTML = '';
  const menu = $(`<div class="menu">
    <div class="topbar">
      <button class="iconbtn gear" aria-label="Réglages"><svg viewBox="0 0 24 24"><path fill="#fff" d="M19.4 13a7.6 7.6 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.4 7.4 0 0 0-1.7-1L15 3h-4l-.4 2.9a7.4 7.4 0 0 0-1.7 1l-2.5-1-2 3.5L6.6 11a7.6 7.6 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1a7.4 7.4 0 0 0 1.7 1L11 21h4l.4-2.9a7.4 7.4 0 0 0 1.7-1l2.5 1 2-3.5zM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z"/></svg></button>
      <div class="logo">MINI DUELS</div>
    </div>
    <div class="grid"></div>
    <div class="bottombar">
      <div class="player red">${PERSON('#ff5a4f')}<b>${s.red}</b></div>
      <button class="random">🎲<span>JEU AU<br>HASARD</span></button>
      <div class="player blue">${PERSON('#22b3f5')}<b>${s.blue}</b></div>
    </div>
  </div>`);
  const grid = menu.querySelector('.grid');
  for (const g of GAMES) {
    const c = $(`<button class="card" style="--c:${g.color};--e:${g.edge}">
      <div class="art">${g.art}</div><div class="name">${g.name.replace('\n', '<br>')}</div></button>`);
    c.onclick = () => openSheet(g);
    grid.append(c);
  }
  menu.querySelector('.random').onclick = () => runGame(GAMES[(Math.random() * GAMES.length) | 0], 'start');
  menu.querySelector('.gear').onclick = openSettings;
  app.append(menu);
}

function sheet(inner, color = '#fff') {
  const sh = $(`<div class="sheet"><div class="panel" style="--c:${color}">${inner}<button class="close">Retour</button></div></div>`);
  const close = () => sh.remove();
  sh.onclick = e => { if (e.target === sh) close(); };
  sh.querySelector('.close').onclick = close;
  app.append(sh);
  return { el: sh, close };
}
function openSheet(g) {
  const { el, close } = sheet(`<div class="sheetart" style="--e:${g.edge}">${g.art}</div>
    <h2>${g.name.replace('\n', ' ')}</h2>
    <button class="big play">JOUER</button>
    ${g.hasEditor ? '<button class="big edit">ÉDITEUR DE MAPS</button>' : ''}`);
  el.querySelector('.play').onclick = () => { close(); runGame(g, 'start'); };
  el.querySelector('.edit')?.addEventListener('click', () => { close(); runGame(g, 'editor'); });
}
function openSettings() {
  const { el, close } = sheet(`<h2>RÉGLAGES</h2><button class="big reset">Remettre les scores à 0</button>`);
  el.querySelector('.reset').onclick = () => { score.reset(); close(); showMenu(); };
}

// ---------- ÉCRAN DE JEU ----------
// host donné au jeu :
//   stage   : conteneur paysage (tourné automatiquement si le téléphone est en portrait)
//   theme   : thème tiré au hasard   | onWin(player) : fin de partie, +1 au score cumulé
//   setScore(red, blue) : affiche le score de la manche | exit() : retour menu
let current = null;
async function runGame(g, mode, opts = {}) {
  const stage = createStage(app);
  const pillScore = $(`<div class="pill score"><span class="r">0</span>•<span class="b">0</span></div>`);
  const pillExit = $(`<button class="pill exit">QUITTER</button>`);
  stage.hud.append(pillScore, pillExit);
  if (mode !== 'start') pillScore.remove();
  const mod = (await g.load()).default;
  const host = {
    stage, theme: randomTheme(), exit, gameId: g.id, opts,
    // éditeur -> tester la map en cours, puis revenir dans l'éditeur avec cette map
    test(map) { leave(); runGame(g, 'start', { map, back: () => runGame(g, 'editor', { map }) }); },
    setScore(r, b) { pillScore.querySelector('.r').textContent = r; pillScore.querySelector('.b').textContent = b; },
    onWin(player) {
      if (!opts.map) score.add(player); // une partie de test ne compte pas au score cumulé
      stage.hud.append($(`<div class="win ${player}"><div>${player === 'red' ? 'ROUGE' : 'BLEU'}<br>GAGNE !</div></div>`));
      setTimeout(exit, 2200);
    },
  };
  current = { stage, inst: mod[mode](host), back: opts.back };
  pillExit.onclick = exit;
}
function leave() {
  if (!current) return null;
  current.inst?.destroy?.(); current.stage.destroy();
  const back = current.back; current = null;
  return back;
}
function exit() {
  const back = leave();
  if (back) back(); else showMenu();
}

showMenu();
if ('serviceWorker' in navigator) {
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').then(r => r.update()).catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !current) location.reload(); });
}
