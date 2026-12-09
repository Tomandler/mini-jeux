import { GAMES } from './core/registry.js';
import { score } from './core/store.js';
import { randomTheme } from './core/themes.js';
import { createButtons } from './core/input.js';

const app = document.getElementById('app');
const $ = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; };

// ---------- MENU ----------
function showMenu() {
  const s = score.get();
  app.innerHTML = '';
  const menu = $(`<div class="menu">
    <header>
      <div class="title">MINI<br>DUELS</div>
      <div class="score">
        <div class="sc red"><b>${s.red}</b><small>ROUGE</small></div>
        <div class="sc blue"><b>${s.blue}</b><small>BLEU</small></div>
      </div>
    </header>
    <div class="grid"></div>
    <footer><button class="reset">Remettre les scores à 0</button></footer>
  </div>`);
  const grid = menu.querySelector('.grid');
  for (const g of GAMES) {
    const c = $(`<button class="card" style="--c:${g.color}">
      <div class="art">${g.icon}</div>
      <div class="name">${g.name.replace('\n', '<br>')}</div></button>`);
    c.onclick = () => openSheet(g);
    grid.append(c);
  }
  menu.querySelector('.reset').onclick = () => { if (confirm('Remettre les scores à zéro ?')) { score.reset(); showMenu(); } };
  app.append(menu);
}

function openSheet(g) {
  const sh = $(`<div class="sheet"><div class="panel" style="--c:${g.color}">
    <h2>${g.name.replace('\n', ' ')}</h2>
    <button class="big play">▶ JOUER</button>
    ${g.hasEditor ? '<button class="big edit">✎ ÉDITEUR DE MAPS</button>' : ''}
    <button class="close">Retour</button></div></div>`);
  sh.onclick = e => { if (e.target === sh) sh.remove(); };
  sh.querySelector('.close').onclick = () => sh.remove();
  sh.querySelector('.play').onclick = () => { sh.remove(); runGame(g, 'start'); };
  const ed = sh.querySelector('.edit');
  if (ed) ed.onclick = () => { sh.remove(); runGame(g, 'editor'); };
  app.append(sh);
}

// ---------- ÉCRAN DE JEU ----------
let current = null;
async function runGame(g, mode) {
  const screen = $(`<div class="gamescreen"><div class="rotate">↻ Tourne le téléphone en mode paysage</div>
    <button class="exit">✕</button><div class="gameroot"></div></div>`);
  app.append(screen);
  const root = screen.querySelector('.gameroot');
  const buttons = mode === 'start' ? createButtons(screen) : null;
  const mod = (await g.load()).default;
  const host = {
    root, buttons, theme: randomTheme(), exit,
    onWin(player) {
      score.add(player);
      banner(player, () => exit());
    },
  };
  current = { screen, inst: mod[mode](host), buttons };
  screen.querySelector('.exit').onclick = exit;
}
function banner(player, done) {
  const b = $(`<div class="win ${player}"><div>${player === 'red' ? 'ROUGE' : 'BLEU'}<br>GAGNE !</div></div>`);
  current.screen.append(b);
  setTimeout(done, 1800);
}
function exit() {
  if (!current) return;
  current.inst?.destroy?.(); current.buttons?.destroy(); current.screen.remove(); current = null;
  showMenu();
}

showMenu();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
