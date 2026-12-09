# Son (js/core/sound.js)

Tout est synthétisé en Web Audio (aucun fichier audio, hors-ligne). Import : `import { sfx, music } from '../../core/sound.js';`

## API (stable)

| Appel | Effet |
|---|---|
| `sfx(name, { vol=1, pitch=1, pan=0 })` | joue un bruitage. `vol` 0..2, `pitch` = multiplicateur de fréquence (0.25..4), `pan` -1 (gauche)..1 (droite). Jamais d'exception, no-op si le son est coupé / indisponible. |
| `music('menu' \| 'game' \| null)` | boucle chiptune (fondu enchaîné ~1 s). `null` = silence. Déjà géré par main.js (menu / jeu / éditeur) : un jeu n'a normalement pas à l'appeler. |
| `setMuted(b)` / `isMuted()` | coupe tout, mémorisé (`localStorage 'duels.muted'`). Interrupteur dans Réglages. |
| `unlockAudio()` | automatique au 1er toucher (iOS). |

Protections intégrées : max 24 voix simultanées (36 pour goal/win/lose/go/whistle/count), anti-spam par nom (30-70 ms, selon le son ; crowd 400 ms, goal 600 ms, win 800 ms). On peut donc appeler `sfx` à chaque événement physique sans filtrer. Pause automatique quand la page est cachée.

## Noms et usage

| Nom | Son | Notes |
|---|---|---|
| tap | clic d'interface | auto sur les boutons du menu / feuilles / victoire (main.js) |
| swoosh | transition | auto (volet circulaire) |
| count / go | décompte 3-2-1 / GO | auto dans `countdown()` (anim.js) |
| kick | coup de pied mat | `vol` selon la vitesse du coup |
| jump | saut (glissando montant) | |
| land | petit choc sourd | `vol` selon la vitesse d'impact |
| bounce | rebond de ballon | `pitch` selon la taille : ~0.7 gros, 1 moyen, ~1.6 petit ; `vol` selon l'impact |
| post | poteau / barre métallique | |
| bumper | pling de bumper | aussi utilisable en « bonus » |
| tramp | boing de trampoline | |
| goal | fanfare courte (~0,9 s) | |
| crowd | clameur de foule (~1,6 s) | juste après `goal` |
| whistle | sifflet | |
| win / lose | jingle de victoire / « wah wah waaah » | `win` est déjà joué par l'écran de victoire |
| engine | vrombissement court (~0,17 s), doux | l'appeler ~8-12 fois/s max avec `pitch` = 0.7 (ralenti) .. 2 (à fond) ; anti-spam 70 ms |
| crash | choc métallique + bruit | |
| boing | tête qui rebondit | |
| splash | éclaboussure | |
| horn | klaxon « pouet » | |
| point | pièce / +1 | |
| place / delete / save / error | éditeur | voir ci-dessous |

## Éditeur de maps (js/core/editor.js, non modifié par l'agent Son)

- poser / déposer un objet (fin du glisser-déposer, duplication) : `sfx('place')`
- supprimer un objet, vider la map : `sfx('delete')`
- enregistrer la map (bouton Enregistrer, quand il passe à « ✓ ») : `sfx('save')`
- action refusée (limite d'objets atteinte, map invalide, nom vide, collision de placement) : `sfx('error')`
- les boutons `.ed-btn`/feuilles ne passent pas par le « tap » automatique de main.js (il ne cible que `.menu`, `.sheet`, `.win`) : ajouter `sfx('tap')` sur les boutons de barre si voulu.

## Ballgames : où appeler quoi

Tout se branche dans `js/games/ballgames/index.js`, dans la boucle `handleEvents()` (switch sur `e.type`, événements émis par physics.js), plus `intro()` / `onGoal()`.
`pan` conseillé : `(e.x / HALF)` clampé à -1..1 (x physique du ballon/joueur ; HALF est dans defs.js), ou 0 si on ne veut pas de stéréo. `vol` conseillé ci-dessous.

| Événement (index.js) | Son | Réglage conseillé |
|---|---|---|
| `case 'kick'` (e.s = vitesse de frappe) | `sfx('kick', { vol: clamp(e.s / 18, .5, 1.1), pan })` | |
| `case 'jump'` | `sfx('jump', { vol: .55, pan, pitch: 0.9 + Math.random()*.2 })` | |
| `case 'land'` (e.s = vitesse d'impact) | `sfx('land', { vol: clamp(e.s / 16, .3, 1), pan })` | |
| `case 'hit'` avec `e.other === 'ground'` ou `'wall'` (e.s = intensité, > 3,5) | `sfx('bounce', { vol: clamp(e.s / 14, .25, 1), pitch, pan })` | `pitch` ≈ `0.7`..`1.6` selon la taille du ballon (`sim.ballKind` / `BALLS` dans defs.js ; ex. `0.9 / ballRadius`) |
| `case 'hit'` avec `e.other === 'goal'` (poteaux, barres, cage) | `sfx('post', { vol: clamp(e.s / 12, .35, 1), pan })` | |
| `case 'hit'` avec `e.other === 'player'` | `sfx('bounce', { vol: clamp(e.s / 20, .2, .6), pitch: 1.3, pan })` | optionnel (le coup de pied est déjà couvert par `kick`) |
| `case 'bump'` (bumper) | `sfx('bumper', { pan, pitch: 0.9 + Math.random()*.3 })` | |
| `case 'tramp'` (trampoline) | `sfx('tramp', { pan, vol: .9 })` | |
| `case 'respawn'` / `'relaunch'` | `sfx('swoosh', { vol: .5 })` | optionnel |
| `intro()` : coup de sifflet de début | `sfx('whistle')` juste avant `go()` (dans le `then(go)` du countdown pour la 1re manche, et au `popText('GO !')` des manches suivantes). Le `countdown()` joue déjà count/go. | `vol: .8` |
| `onGoal(g)` : but | `sfx('goal', { pan: g.side })` puis `sfx('crowd', { vol: .8 })` (la foule peut démarrer en même temps, elle monte en 0,35 s) | `sfx('whistle', { vol: .6 })` à +300 ms (`later(300, …)`) pour le but |
| `finish()` (fin de partie) | rien : l'écran de victoire (main.js) joue `win` et coupe la musique | |
| `celebrate` (joueurs qui sautent de joie) | rien (pas d'événement physique émis) | optionnel : `sfx('boing', { vol: .5 })` à chaque `sim.celebrate(...)` |

Notes :
- `e.other` dans `'hit'` vaut le `userData.kind` du fixture touché : `'ground'`, `'wall'`, `'goal'`, `'bumper'`, `'tramp'`, `'player'`… (voir physics.js, `post-solve`).
- Le contact bumper/tramp émet déjà `'bump'` / `'tramp'` : ne pas ajouter de `bounce` pour ces `e.other` (double son).
- Éviter d'appeler `sfx` dans `update()` à chaque frame : uniquement sur événements (sauf `engine`, cadencé).

## Autres jeux (exemples)

- voiture / moteur : `sfx('engine', { pitch: .7 + vitesse01 * 1.3 })` toutes les 90-120 ms ; collision : `sfx('crash', { vol })` ; klaxon : `sfx('horn')`.
- eau : `sfx('splash')` ; rebond de tête : `sfx('boing')` ; point marqué : `sfx('point')`.

## iOS

- L'audio se déverrouille au premier toucher (pointerdown / touchend / click) ; rien ne sort avant.
- L'interrupteur « silencieux » physique de l'iPhone coupe le Web Audio (comportement normal de Safari/PWA). Pour jouer quand même, passer `IGNORE_SILENT_SWITCH = true` en tête de sound.js (utilise `navigator.audioSession`, iOS 16.4+).
- La page cachée (changement d'app, écran verrouillé) suspend l'audio, reprise automatique au retour.
