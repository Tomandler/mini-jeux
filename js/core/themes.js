// Thèmes visuels partagés par tous les jeux. Un jeu lit ces couleurs pour se dessiner.
// sky: dégradé haut->bas | ground/groundEdge: terrain | line: contours | deco: ambiance décor
export const OUTLINE = '#1b1b2f';

export const THEMES = [
  { id: 'prairie',  name: 'Prairie',   sky: ['#7fd6ff', '#d8f5ff'], ground: '#5fcf5a', groundEdge: '#2e9e3a', accent: '#ffd23f', deco: 'clouds' },
  { id: 'desert',   name: 'Désert',    sky: ['#ffb36b', '#ffe9b8'], ground: '#f2c46b', groundEdge: '#c98a2b', accent: '#ff6b4a', deco: 'sun' },
  { id: 'neige',    name: 'Neige',     sky: ['#a9c9ff', '#f0f6ff'], ground: '#ffffff', groundEdge: '#a8c4e8', accent: '#3aa0ff', deco: 'snow' },
  { id: 'nuit',     name: 'Nuit',      sky: ['#1d1b4d', '#4b3b8f'], ground: '#3a8f6a', groundEdge: '#1f5a43', accent: '#ffe066', deco: 'stars' },
  { id: 'bonbon',   name: 'Bonbon',    sky: ['#ffc2e6', '#fff0fa'], ground: '#ff8fcf', groundEdge: '#d6489f', accent: '#7be0ff', deco: 'clouds' },
  { id: 'lave',     name: 'Volcan',    sky: ['#5a1a1a', '#c2412d'], ground: '#4a3b3b', groundEdge: '#241a1a', accent: '#ffb02e', deco: 'embers' },
  { id: 'espace',   name: 'Espace',    sky: ['#0b0b2e', '#2a1b5e'], ground: '#8a8fb8', groundEdge: '#4b4f7a', accent: '#6dffb3', deco: 'stars' },
  { id: 'plage',    name: 'Plage',     sky: ['#6fdcff', '#fff4c9'], ground: '#ffe08a', groundEdge: '#e0b24a', accent: '#ff5d8f', deco: 'sun' },
  { id: 'foret',    name: 'Forêt',     sky: ['#9fe3b0', '#e6ffd9'], ground: '#3f9a4a', groundEdge: '#1f6a2c', accent: '#ff9a3c', deco: 'trees' },
  { id: 'ville',    name: 'Ville',     sky: ['#8ea6c8', '#d9e3f2'], ground: '#7b8294', groundEdge: '#454a5a', accent: '#ffcc33', deco: 'city' },
  { id: 'jungle',   name: 'Jungle',    sky: ['#6fe29a', '#d2ffb0'], ground: '#2f8f3a', groundEdge: '#155a22', accent: '#ff5f9a', deco: 'trees' },
  { id: 'glace',    name: 'Banquise',  sky: ['#bff0ff', '#f3fdff'], ground: '#9fe3ff', groundEdge: '#4fb4e0', accent: '#ff7a59', deco: 'snow' },
  { id: 'crepus',   name: 'Crépuscule',sky: ['#ff7a8a', '#ffd6a0'], ground: '#8a5fb8', groundEdge: '#4b2e7a', accent: '#ffe066', deco: 'sun' },
  { id: 'menthe',   name: 'Menthe',    sky: ['#b8ffe6', '#f0fff9'], ground: '#4fd6a8', groundEdge: '#1f9a74', accent: '#ff6b8a', deco: 'clouds' },
];

export const themeById = id => THEMES.find(t => t.id === id) || THEMES[0];
export const randomTheme = () => THEMES[(Math.random() * THEMES.length) | 0];

export const COLORS = { red: '#ff4d4d', redDark: '#c21f3a', blue: '#2f7bff', blueDark: '#1b4fc2', ink: OUTLINE, paper: '#fff8e1' };
