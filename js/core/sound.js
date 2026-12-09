// SON (Web Audio, sons synthétisés, aucun fichier) — CONTRAT STABLE, implémentation par l'agent Son.
//   sfx(name, { vol=1, pitch=1, pan=0 })   joue un bruitage. Noms : voir SFX_NAMES.
//   music(name|null)                      lance/arrête une boucle musicale ('menu' | 'game' | null)
//   setMuted(bool) / isMuted()             coupe tout (mémorisé)
//   unlockAudio()                          à appeler sur un geste utilisateur (iOS) — fait automatiquement au 1er toucher
export const SFX_NAMES = ['tap', 'swoosh', 'count', 'go', 'kick', 'jump', 'land', 'bounce', 'post', 'bumper', 'tramp', 'goal', 'crowd', 'whistle',
  'win', 'lose', 'engine', 'crash', 'boing', 'splash', 'horn', 'point', 'place', 'delete', 'save', 'error'];
export function sfx(name, opts) {}
export function music(name) {}
export function setMuted(m) {}
export function isMuted() { return false; }
export function unlockAudio() {}
