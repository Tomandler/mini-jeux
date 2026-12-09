# Mini Duels : guide de style visuel

Style : **plat, coloré, gros contours foncés, rigolo**. Tout est dessiné en code (canvas / SVG), rien d'externe.
L'esprit vient de « 2 Player Games », mais tous les visuels sont **originaux**.

## 1. Palette

| Rôle | Couleur | Constante |
|---|---|---|
| Contour (encre) | `#1b1b2f` | `OUTLINE`, `COLORS.ink` |
| Joueur rouge | `#ff5a4f` / foncé `#d23a32` | `COLORS.red`, `COLORS.redDark` |
| Joueur bleu | `#22b3f5` / foncé `#0f86c2` | `COLORS.blue`, `COLORS.blueDark` |
| Peau | `#ffe2bf` | `COLORS.skin` |
| Jaune « impact / étoile » | `#ffd23f` | (`theme.accent` sur beaucoup de thèmes) |
| Pneus / bitume | `#2c313b`, `#3d4350` | |

Règles :
- **Rouge = joueur 1 (gauche), bleu = joueur 2 (droite).** Ne jamais utiliser ces deux couleurs pour du décor neutre.
- Une seule nuance foncée par couleur (le « dark ») pour les ombres plates : bande de col, face à l'ombre, dessous.
- Le décor du fond **n'a pas de contour** et reste pastel (proche du ciel) ; seuls les objets de jeu (joueurs, voitures,
  ballons, buts, plateformes) ont le contour `#1b1b2f`. C'est ce qui garde la lisibilité.
- Pour assombrir / éclaircir une couleur : `shade(c, -0.15)` / `shade(c, 0.2)` (dans `render.js`), mélange : `mix(a, b, k)`.

## 2. Contours et proportions

- Épaisseur de contour **≈ 1/10 de la taille de l'objet** ; en jeu Ballgames : `LW = 0.1 m` (≈ 3 px à l'écran).
  En px écran : 3 à 4 px pour un personnage, 2,5 px pour un petit détail, jamais moins de 2 px.
- Toujours `lineJoin = lineCap = 'round'`. Coins arrondis partout (`rrect`, rayon ≈ 30 % du petit côté).
- Utiliser `outlined(ctx, fill, lw, path)` : remplissage puis contour.
- Membres « à gros contour » : tracer le trait en `#1b1b2f` épaisseur `w + 2·lw`, puis le même trait en couleur épaisseur `w`
  (c'est ce que fait `limb()` dans `art.js`). Les parties dessinées ensuite passent proprement par-dessus.

## 3. Bonhommes

Proportions (hauteur totale ≈ 2,2 m dans Ballgames) :
- **Tête** ronde, diamètre ≈ 35 % de la hauteur, peau `#ffe2bf` ; cheveux = calotte `#1b1b2f` sur ~1/3 du crâne ;
  un seul œil = petit disque `#1b1b2f` placé du côté où il regarde. Pas de bouche sauf émotion (rond = surprise).
- **Torse** = rectangle arrondi couleur d'équipe, bande foncée au col.
- **Jambes** : short couleur d'équipe en haut, peau, chaussette blanche, chaussure noire légèrement plus large.
- **Bras** fins couleur peau (≈ 60 % de la largeur d'une jambe).
- Accessoires par sport : bandeau blanc (basket), casque blanc (rugby/US), casquette couleur d'équipe (plage).
- Les poses exagérées font le fun : membres raides, angles francs, pas de coudes réalistes.

## 4. Voitures (Crash It)

- Carrosserie basse et bombée couleur d'équipe, contour 4–5 px, **liseré jaune** `#ffd23f` sur le flanc.
- Pilote = casque rond couleur d'équipe avec un reflet blanc (pas de visage).
- Roues **grandes** (diamètre ≈ 30 % de la longueur) : pneu `#2c313b` contouré + moyeu couleur d'équipe.
- Phare `#fff6b0` à l'avant. Fumée = petits nuages ronds gris-rose clair avec contour.
- Arènes : formes très arrondies, gris anthracite `#3d4350` à contour, rayures verticales arrondies `#33383f` en relief.
  Pour suivre l'ambiance du thème, remplir avec `groundPattern(ctx, theme, s)` ou utiliser `theme.platform` / `theme.platformEdge`.

## 5. Décors (thèmes)

Un thème + une map sont tirés au hasard à chaque manche (`randomTheme()`). Il y a 27 thèmes (`THEMES` dans `themes.js`).

Champs utiles pour les jeux :
- `sky[0..1]`, `ground`, `groundEdge`, `accent` (champs historiques, toujours présents).
- `platform`, `platformEdge` : couleur conseillée pour blocs / plateformes / arènes posés dans le décor.
- `water`, `water2` : liquide du thème (eau, lave, sirop néon…) pour un fond « on tombe dedans ».
- `dark` : fond sombre → préférer un HUD clair et des ombres moins opaques.
- `soil` : type de sol (`grass`, `turf`, `sand`, `snow`, `ice`, `lava`, `moon`, `candy`, `tiles`, `leaves`, `neon`, `cloud`).

### API de rendu (`js/core/render.js`)

```js
import { drawBackground, drawGround, groundPattern, drawWater } from '../../core/render.js';

// 1) le fond : ciel + 3 couches de parallaxe + animations (nuages, étoiles, neige…). gy = ligne du sol en px écran.
drawBackground(ctx, theme, w, h, t, gy);
// 2) le sol en bande sous gy (s = px par mètre ; bandes de 1,3 m comme l'original). Le liseré dépasse de ≤ 0,3·s au-dessus de gy.
drawGround(ctx, theme, 0, gy, w, h - gy, s);
// ou : un liquide animé sous une arène flottante
drawWater(ctx, theme, 0, h - 40, w, 40, t, s);
// 3) remplir une forme quelconque (arène, plateforme) avec la texture du sol, même dans le repère monde :
ctx.fillStyle = groundPattern(ctx, theme, s); ctx.fill(); // puis contour OUTLINE
```

- Tout est en **coordonnées écran (px CSS)**, à appeler avant `worldTransform`. `groundPattern` fonctionne aussi sous une
  transformation (le motif reste ancré à l'écran).
- Le fond est pré-rendu en cache (par thème + taille) : appeler `drawBackground` à chaque frame ne coûte que quelques
  `drawImage` + les particules. Ne pas redessiner un ciel par-dessus.
- Les éléments de décor descendent jusqu'à `gy` ; le centre de l'écran (où se joue l'action) reste dégagé, les grands
  éléments (arbres, palmiers) sont sur les bords.

## 6. Cartes du menu (`js/core/art.js`)

- SVG `viewBox="0 0 200 200"`, plein cadre, `preserveAspectRatio="xMidYMid slice"`.
- Le titre est posé en bas à gauche sur ~35 % de la hauteur : **sujet dans les 65 % du haut**.
- Dans la fiche du jeu (format 2:1), seule la bande `y = 50..150` est visible : y centrer l'action.
- Fond = couleur de la carte + rayons de soleil / décor pastel ; personnages et objets à contour 4–6.
- Effets de dynamisme : étoile d'impact jaune `#ffd23f`, traits de vitesse blancs, petits nuages de fumée.
- Couleurs de carte conseillées : Ballgames `#5fc93f / #2f8a22`, Crash It `#3d4350 / #23272f`,
  Stampede `#e8a24a / #a8642a`, Wrestle `#2f7fe0 / #1a4f9a`.
