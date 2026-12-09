// Thèmes visuels partagés par tous les jeux. Un jeu lit ces couleurs pour se dessiner.
// Un thème + une map sont tirés au hasard à chaque manche.
//
// CHAMPS DE BASE (toujours présents, utilisés par tous les jeux)
//   id, name           identifiant stable (les maps y font référence) / nom affiché
//   sky: [haut, bas]   dégradé du ciel (bas = horizon)
//   ground, groundEdge couleur du sol / bord du sol (plus foncé)
//   accent             couleur vive du thème (rampes, bonus…)
//   deco               ancienne clé d'ambiance : clouds | sun | snow | stars | embers | trees | city
//
// CHAMPS AJOUTÉS (toujours présents grâce à withDefaults, valeurs sûres par défaut)
//   scene              décor de fond dessiné par render.drawBackground (voir SCENES dans render.js)
//   far, mid, near     couleurs des 3 couches de parallaxe (loin -> près)
//   glow               lueur d'horizon (ou null)
//   orb                astre : { kind: sun|moon|planet|synth, x, y (0..1 de l'écran / du sol), r, c, glow, rays? } ou null
//   fx                 particules animées (voir FX dans render.js)
//   cloud              couleur des nuages
//   soil               texture du sol pour render.drawGround : grass | turf | sand | snow | ice | rock | lava | moon |
//                      candy | tiles | leaves | neon | cloud | coral
//   stripe             couleur des bandes / motifs du sol
//   water, water2      liquide sous les arènes (eau, lave, sirop…) : clair / foncé  -> render.drawWater
//   dark               true si le fond est sombre (HUD clair, ombres plus légères)
//   ink                couleur des contours (= OUTLINE)
//   tint, treeCol, leaf     variations de couleurs propres à certaines scènes (ville, automne…)
//   platform, platformEdge  couleur conseillée pour plateformes / arènes / blocs posés dans le décor
export const OUTLINE = '#1b1b2f';

const RAW = [
  // ---------- Thèmes d'origine (ids conservés) ----------
  { id: 'prairie', name: 'Prairie', sky: ['#7fd6ff', '#d8f5ff'], ground: '#5fcf5a', groundEdge: '#2e9e3a', accent: '#ffd23f', deco: 'clouds',
    scene: 'hills', far: '#b5e8d6', mid: '#93dc93', near: '#72cd6c', orb: { kind: 'sun', x: .84, y: .2, r: 30, c: '#fff6b8', glow: '#fff3a0', rays: true },
    fx: ['clouds', 'birds'], soil: 'grass', stripe: '#52bf4d', platform: '#8a6b4a', platformEdge: '#5e452d' },
  { id: 'desert', name: 'Désert', sky: ['#ffb36b', '#ffe9b8'], ground: '#f2c46b', groundEdge: '#c98a2b', accent: '#ff6b4a', deco: 'sun',
    scene: 'desert', far: '#f7c992', mid: '#f0b56c', near: '#e6a052', glow: '#fff2c4', orb: { kind: 'sun', x: .72, y: .36, r: 46, c: '#fff4cf', glow: '#ffe0a0' },
    fx: ['dust', 'birds'], soil: 'sand', stripe: '#e8b55a', platform: '#c7763a', platformEdge: '#8e4c1f' },
  { id: 'neige', name: 'Neige', sky: ['#a9c9ff', '#f0f6ff'], ground: '#ffffff', groundEdge: '#a8c4e8', accent: '#3aa0ff', deco: 'snow',
    scene: 'snowpeaks', far: '#cfdff7', mid: '#a9c2e8', near: '#5f8fb0', fx: ['clouds', 'snow'], cloud: '#ffffff', soil: 'snow', stripe: '#e6effb',
    platform: '#7fa3d6', platformEdge: '#4b6fa0' },
  { id: 'nuit', name: 'Nuit', sky: ['#1d1b4d', '#4b3b8f'], ground: '#3a8f6a', groundEdge: '#1f5a43', accent: '#ffe066', deco: 'stars',
    scene: 'village', far: '#3b3478', mid: '#2c2f66', near: '#1f2a4f', orb: { kind: 'moon', x: .8, y: .2, r: 24, c: '#fff4c2', glow: '#c8b8ff' },
    fx: ['stars', 'shooting', 'fireflies'], soil: 'grass', stripe: '#348462', dark: true, platform: '#5a5f99', platformEdge: '#2e3166' },
  { id: 'bonbon', name: 'Bonbon', sky: ['#ffc2e6', '#fff0fa'], ground: '#ff8fcf', groundEdge: '#d6489f', accent: '#7be0ff', deco: 'clouds',
    scene: 'candy', far: '#ffd9f0', mid: '#ffb6de', near: '#ff9fd2', cloud: '#ffffff', fx: ['clouds', 'sparkles'], soil: 'candy', stripe: '#ff9ed6',
    platform: '#7be0ff', platformEdge: '#3aa6d0' },
  { id: 'lave', name: 'Volcan', sky: ['#5a1a1a', '#c2412d'], ground: '#4a3b3b', groundEdge: '#241a1a', accent: '#ffb02e', deco: 'embers',
    scene: 'volcano', far: '#7d2b25', mid: '#5a1f1d', near: '#3d1717', glow: '#ff9a3d', fx: ['smoke', 'embers'], soil: 'lava', stripe: '#3d3030',
    water: '#ff7a2a', water2: '#d8401c', dark: true, platform: '#5c4a4a', platformEdge: '#2e2222' },
  { id: 'espace', name: 'Espace', sky: ['#0b0b2e', '#2a1b5e'], ground: '#8a8fb8', groundEdge: '#4b4f7a', accent: '#6dffb3', deco: 'stars',
    scene: 'moon', far: '#3b2f78', mid: '#4f4a8c', near: '#65689e', orb: { kind: 'planet', x: .78, y: .26, r: 34, c: '#ff9f7a', glow: '#ffd0a8' },
    fx: ['stars', 'shooting'], soil: 'moon', stripe: '#7d82ab', water: '#3a2a7a', water2: '#1d1450', dark: true, platform: '#6d72a3', platformEdge: '#3b3f6a' },
  { id: 'plage', name: 'Plage', sky: ['#6fdcff', '#fff4c9'], ground: '#ffe08a', groundEdge: '#e0b24a', accent: '#ff5d8f', deco: 'sun',
    scene: 'beach', far: '#8fd0e8', mid: '#2fb8e8', near: '#3f9a5a', orb: { kind: 'sun', x: .2, y: .22, r: 32, c: '#fffbe0', glow: '#fff3a8', rays: true },
    fx: ['clouds', 'gulls'], soil: 'sand', stripe: '#f6d077', water: '#35c3f0', water2: '#1d8fd0', platform: '#c9874a', platformEdge: '#8e5a2a' },
  { id: 'foret', name: 'Forêt', sky: ['#9fe3b0', '#e6ffd9'], ground: '#3f9a4a', groundEdge: '#1f6a2c', accent: '#ff9a3c', deco: 'trees',
    scene: 'forest', far: '#b9e6bf', mid: '#86cc8c', near: '#5aad62', fx: ['beams', 'leaves'], leaf: ['#7fcf6a', '#a6dc5a', '#5fb95a'], soil: 'grass', stripe: '#378d42',
    platform: '#9a6a3a', platformEdge: '#62401f' },
  { id: 'ville', name: 'Ville', sky: ['#8ea6c8', '#d9e3f2'], ground: '#7b8294', groundEdge: '#454a5a', accent: '#ffcc33', deco: 'city',
    scene: 'city', far: '#bccae0', mid: '#9fb0cc', near: '#8293b6', tint: ['#ffc9a0', '#a8d8ff', '#ffb0c8', '#b8ecd0', '#fff0a0'], treeCol: '#7fc49a', fx: ['clouds', 'birds'], soil: 'tiles', stripe: '#6f7688', platform: '#5d6478', platformEdge: '#363a48' },
  { id: 'jungle', name: 'Jungle', sky: ['#6fe29a', '#d2ffb0'], ground: '#2f8f3a', groundEdge: '#155a22', accent: '#ff5f9a', deco: 'trees',
    scene: 'jungle', far: '#9ce6a4', mid: '#5cc26a', near: '#2f9a45', fx: ['butterflies', 'fireflies'], soil: 'grass', stripe: '#2a8034',
    water: '#3fbfa0', water2: '#1f8a72', platform: '#8a5a2a', platformEdge: '#5a3612' },
  { id: 'glace', name: 'Banquise', sky: ['#bff0ff', '#f3fdff'], ground: '#9fe3ff', groundEdge: '#4fb4e0', accent: '#ff7a59', deco: 'snow',
    scene: 'icebergs', far: '#d8f4ff', mid: '#5fc4ea', near: '#ffffff', orb: { kind: 'sun', x: .8, y: .2, r: 26, c: '#ffffff', glow: '#e8fbff' },
    fx: ['clouds', 'snowlight'], soil: 'ice', stripe: '#b8ecff', water: '#4fc0ea', water2: '#2a8ec4', platform: '#d8f4ff', platformEdge: '#7fc8e8' },
  { id: 'crepus', name: 'Crépuscule', sky: ['#ff7a8a', '#ffd6a0'], ground: '#8a5fb8', groundEdge: '#4b2e7a', accent: '#ffe066', deco: 'sun',
    scene: 'dusk', far: '#e08aa4', mid: '#b26fae', near: '#8a5aa8', glow: '#fff0b0', orb: { kind: 'sun', x: .5, y: .7, r: 52, c: '#fff1b8', glow: '#ffc98a' },
    fx: ['streaks', 'birds'], cloud: '#ffd0c4', soil: 'grass', stripe: '#7d53aa', platform: '#5a3a8a', platformEdge: '#33205a' },
  { id: 'menthe', name: 'Menthe', sky: ['#b8ffe6', '#f0fff9'], ground: '#4fd6a8', groundEdge: '#1f9a74', accent: '#ff6b8a', deco: 'clouds',
    scene: 'meadow', far: '#c9f5e4', mid: '#97e9c8', near: '#6edcb2', fx: ['clouds', 'seeds'], soil: 'grass', stripe: '#45c99c',
    platform: '#ff9fb5', platformEdge: '#d0607e' },

  // ---------- Nouveaux thèmes ----------
  { id: 'rose', name: 'Ville rose', sky: ['#ffb8b0', '#ffe2d6'], ground: '#5b5f72', groundEdge: '#33364a', accent: '#ffd84a', deco: 'city',
    scene: 'city', far: '#f0b4b8', mid: '#d79aac', near: '#b98399', tint: ['#ffd0b0', '#e0a8d8', '#ffc0c0'], glow: '#fff0d8', orb: { kind: 'sun', x: .3, y: .34, r: 40, c: '#fff3dc', glow: '#ffd6c4' },
    fx: ['birds'], night: false, soil: 'tiles', stripe: '#50546a', water: '#3a8cff', water2: '#1f5fcf', platform: '#3d4350', platformEdge: '#23272f' },
  { id: 'automne', name: 'Automne', sky: ['#ffc98a', '#fff1d8'], ground: '#d98a3a', groundEdge: '#9e5420', accent: '#ff5f3a', deco: 'trees',
    scene: 'autumn', far: '#f4cfa0', mid: '#eba465', near: '#d97a45', fx: ['clouds', 'leaves'], leaf: ['#ff7a2e', '#ffb02e', '#e0482e', '#c9682a'],
    cloud: '#fff8ec', soil: 'leaves', stripe: '#cc7c30', platform: '#8a4a22', platformEdge: '#5a2c10' },
  { id: 'cerisier', name: 'Cerisiers', sky: ['#ffd3e6', '#fff6fa'], ground: '#93d67a', groundEdge: '#579f45', accent: '#ff6fa8', deco: 'trees',
    scene: 'cherry', far: '#ead2ee', mid: '#c9e3b0', near: '#a8d690', fx: ['petals'], cloud: '#ffffff', soil: 'grass', stripe: '#86c96e',
    platform: '#b4794e', platformEdge: '#7a4a28' },
  { id: 'neon', name: 'Néon', sky: ['#14072e', '#5a1a7a'], ground: '#2a1450', groundEdge: '#ff4fd8', accent: '#3ff0ff', deco: 'stars',
    scene: 'synth', far: '#3a1670', mid: '#26104e', near: '#1a0a38', glow: '#ff4fa3', orb: { kind: 'synth', x: .5, y: .5, r: 70, c: '#ffe14a', glow: '#ff4fa3' },
    fx: ['stars'], soil: 'neon', stripe: '#3ff0ff', water: '#ff4fd8', water2: '#8a1fae', dark: true, platform: '#2a1450', platformEdge: '#ff4fd8' },
  { id: 'ferme', name: 'Ferme', sky: ['#8fd8ff', '#e8fbff'], ground: '#7cc84f', groundEdge: '#4a9a2e', accent: '#ff4f4f', deco: 'clouds',
    scene: 'farm', far: '#c8e8b0', mid: '#a3d877', near: '#8bcc5c', orb: { kind: 'sun', x: .14, y: .2, r: 28, c: '#fff6b8', glow: '#fff3a0', rays: true },
    fx: ['clouds', 'birds'], soil: 'grass', stripe: '#70bb45', platform: '#c0602e', platformEdge: '#7e3714' },
  { id: 'nuages', name: 'Nuages', sky: ['#7ab8ff', '#ffe3f0'], ground: '#ffffff', groundEdge: '#c3cff0', accent: '#ffb23f', deco: 'clouds',
    scene: 'cloudsea', far: '#e2d8ff', mid: '#efe6fd', near: '#f6f1ff', orb: { kind: 'sun', x: .76, y: .24, r: 34, c: '#fff8dc', glow: '#ffe7b0', rays: true },
    fx: ['balloons', 'birds'], cloud: '#ffffff', soil: 'cloud', stripe: '#eef2ff', water: '#ffffff', water2: '#d8e0f8',
    platform: '#ffcf6a', platformEdge: '#d6962a' },
  { id: 'montagne', name: 'Montagne', sky: ['#5fb6ff', '#dff3ff'], ground: '#7bc35a', groundEdge: '#3f8a3a', accent: '#ffd23f', deco: 'clouds',
    scene: 'alps', far: '#a9c6e6', mid: '#7f9fc8', near: '#3f7f5f', fx: ['clouds', 'eagle'], soil: 'grass', stripe: '#6cb54d',
    water: '#3fa8e8', water2: '#1f78c0', platform: '#8a8fa0', platformEdge: '#55596a' },
  { id: 'citrouille', name: 'Citrouilles', sky: ['#2b1b4f', '#8a4fb0'], ground: '#4a3a6a', groundEdge: '#2a1f42', accent: '#ff8a1f', deco: 'stars',
    scene: 'spooky', far: '#55357e', mid: '#3d2862', near: '#2c1d4a', glow: '#ffb070', orb: { kind: 'moon', x: .72, y: .28, r: 40, c: '#fff0b8', glow: '#ffd88a' },
    fx: ['stars', 'bats', 'fog'], soil: 'grass', stripe: '#433460', water: '#7bff6a', water2: '#3fae3a', dark: true, platform: '#5a4a7a', platformEdge: '#2a1f42' },
  { id: 'arcenciel', name: 'Arc-en-ciel', sky: ['#8fe0ff', '#fff2fb'], ground: '#7fe07a', groundEdge: '#3fb04f', accent: '#ff6fb5', deco: 'clouds',
    scene: 'rainbow', far: '#d0efe6', mid: '#a8e8a8', near: '#8fe08a', cloud: '#ffffff', fx: ['clouds', 'sparkles'], soil: 'grass', stripe: '#70d46c',
    platform: '#b58cff', platformEdge: '#7a52d0' },
  { id: 'stade', name: 'Stade', sky: ['#0f1b3d', '#2c4a7a'], ground: '#3fae4a', groundEdge: '#1f7a2e', accent: '#ffe14a', deco: 'stars',
    scene: 'stadium', far: '#1c2a52', mid: '#26365f', near: '#33406a', fx: ['stars', 'flashes'], soil: 'turf', stripe: '#38a043', dark: true,
    platform: '#e8e8f0', platformEdge: '#9a9ab0' },
  { id: 'ocean', name: 'Sous l\'océan', sky: ['#5fd8ee', '#1d82c4'], ground: '#f2d896', groundEdge: '#c9a55a', accent: '#ff7a8a', deco: 'clouds',
    scene: 'reef', far: '#2f95cc', mid: '#2a7fb8', near: '#226ea6', fx: ['rays', 'fish', 'bubbles'], soil: 'sand', stripe: '#e8cb85',
    water: '#1d6fb8', water2: '#124f8f', platform: '#ff9a8a', platformEdge: '#c85a5a' },
  { id: 'savane', name: 'Savane', sky: ['#ff9f4a', '#ffe3a0'], ground: '#e0b050', groundEdge: '#a87a2a', accent: '#ff5a3a', deco: 'sun',
    scene: 'savanna', far: '#f5b070', mid: '#d98848', near: '#8a4a2e', glow: '#fff2b0', orb: { kind: 'sun', x: .62, y: .55, r: 62, c: '#fff0c0', glow: '#ffcf7a' },
    fx: ['birds', 'dust'], soil: 'sand', stripe: '#d4a345', platform: '#a8602e', platformEdge: '#6e3814' },
  { id: 'aurore', name: 'Aurore', sky: ['#0a1a36', '#1f4a6e'], ground: '#eaf4ff', groundEdge: '#94b8dc', accent: '#6dffb3', deco: 'snow',
    scene: 'aurora', far: '#1f3f66', mid: '#183456', near: '#10263f', fx: ['stars', 'aurora', 'snowlight'], soil: 'snow', stripe: '#dbe9f8', dark: true,
    water: '#2a6aa8', water2: '#16457a', platform: '#5f86b0', platformEdge: '#2f4f74' },
];

// Valeurs par défaut sûres pour un thème partiel (ex. thème ajouté par un jeu)
export function withDefaults(t) {
  const d = {
    scene: { clouds: 'hills', sun: 'hills', snow: 'snowpeaks', stars: 'village', embers: 'volcano', trees: 'forest', city: 'city' }[t.deco] || 'hills',
    far: t.sky?.[1] || '#d8f5ff', mid: t.groundEdge, near: t.ground, glow: null, orb: null,
    fx: { clouds: ['clouds'], sun: [], snow: ['snow'], stars: ['stars'], embers: ['embers'], trees: [], city: ['clouds'] }[t.deco] || [],
    cloud: '#ffffff', soil: 'grass', stripe: t.groundEdge, water: '#3fa8ff', water2: '#1f6fd0', dark: false, ink: OUTLINE,
    platform: t.groundEdge, platformEdge: OUTLINE, leaf: null,
  };
  return Object.assign(d, t);
}

export const THEMES = RAW.map(withDefaults);

export const themeById = id => THEMES.find(t => t.id === id) || THEMES[0];
export const randomTheme = () => THEMES[(Math.random() * THEMES.length) | 0];

export const COLORS = { red: '#ff5a4f', redDark: '#d23a32', blue: '#22b3f5', blueDark: '#0f86c2', ink: OUTLINE, skin: '#ffe2bf' };
