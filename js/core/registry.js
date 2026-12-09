// REGISTRE DES JEUX. Pour ajouter un jeu : créer js/games/<id>/index.js puis ajouter une entrée ici.
// Un jeu exporte par défaut : { start(host) -> { destroy() }, editor?(host) -> { destroy() } }
// host : voir runGame() dans main.js
import { ART } from './art.js';
export const GAMES = [
  { id: 'ballgames', name: 'BALLGAMES\nPHYSICS', color: '#5fc93f', edge: '#2f8a22', art: ART.ballgames,
    load: () => import('../games/ballgames/index.js'), hasEditor: true },
  { id: 'crashit', name: 'CRASH IT', color: '#3d4350', edge: '#23272f', art: ART.crashit,
    load: () => import('../games/crashit/index.js'), hasEditor: true },
];
