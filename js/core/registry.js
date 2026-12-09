// REGISTRE DES JEUX. Pour ajouter un jeu : créer js/games/<id>/index.js puis ajouter une ligne ici.
// Un jeu exporte par défaut : { start(host) -> { destroy() }, editor?(host) -> { destroy() } }
// host = { root, theme, buttons, onWin(player), exit() } (voir main.js)
export const GAMES = [
  {
    id: 'ballgames', name: 'BALLGAMES\nPHYSICS', color: '#6dd24a',
    icon: `<svg viewBox="0 0 100 70"><rect x="0" y="52" width="100" height="18" fill="#3aa83a" stroke="#1b1b2f" stroke-width="4"/>
      <circle cx="26" cy="38" r="13" fill="#ff4d4d" stroke="#1b1b2f" stroke-width="4"/><circle cx="74" cy="38" r="13" fill="#2f7bff" stroke="#1b1b2f" stroke-width="4"/>
      <circle cx="50" cy="22" r="9" fill="#fff" stroke="#1b1b2f" stroke-width="4"/></svg>`,
    load: () => import('../games/ballgames/index.js'),
    hasEditor: true,
  },
  {
    id: 'crashit', name: 'CRASH IT', color: '#ff9f2e',
    icon: `<svg viewBox="0 0 100 70"><path d="M0 60 Q25 40 50 55 T100 50 V70 H0Z" fill="#c98a2b" stroke="#1b1b2f" stroke-width="4"/>
      <rect x="6" y="34" width="34" height="14" rx="6" fill="#ff4d4d" stroke="#1b1b2f" stroke-width="4"/><circle cx="14" cy="52" r="6" fill="#fff" stroke="#1b1b2f" stroke-width="4"/><circle cx="32" cy="52" r="6" fill="#fff" stroke="#1b1b2f" stroke-width="4"/>
      <rect x="60" y="30" width="34" height="14" rx="6" fill="#2f7bff" stroke="#1b1b2f" stroke-width="4"/><circle cx="68" cy="48" r="6" fill="#fff" stroke="#1b1b2f" stroke-width="4"/><circle cx="86" cy="48" r="6" fill="#fff" stroke="#1b1b2f" stroke-width="4"/></svg>`,
    load: () => import('../games/crashit/index.js'),
    hasEditor: true,
  },
  {
    id: 'testbuttons', name: 'TEST\nBOUTONS', color: '#b57bff',
    icon: `<svg viewBox="0 0 100 70"><rect x="8" y="14" width="38" height="42" rx="12" fill="#ff4d4d" stroke="#1b1b2f" stroke-width="4"/><rect x="54" y="14" width="38" height="42" rx="12" fill="#2f7bff" stroke="#1b1b2f" stroke-width="4"/></svg>`,
    load: () => import('../games/testbuttons/index.js'),
    hasEditor: false,
  },
];
