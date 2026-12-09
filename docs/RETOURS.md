# Retours de Tom et analyse des vidéos de l'original (9 déc. 2026)

Vidéos (enregistrements d'écran de l'app d'origine) : ~/.claude/uploads/e1b93cba-…/
- d15d7102-…mp4 (Crash It, 15 s), 4f52ef3f-…mov (Crash It, 27 s), beb85d17-…mov (foot).
Extraction d'images : `ffmpeg -i VIDEO -vf "fps=1.5,scale=-2:480,tile=4x3" -frames:v 1 out.jpg`

## Crash It — ce que fait l'original (différences avec notre version)
1. L'arène est une GROTTE : la zone rose (ciel/ville) est l'intérieur vide, la roche sombre est autour.
   Les voitures roulent à l'INTÉRIEUR, sur le fond et sur les parois. La plupart de nos maps sont
   au contraire des îles (on roule dessus) → convertir la majorité des maps en type `cave`.
2. Les voitures sont PETITES par rapport à l'arène (environ 1/12 de la largeur) → plus d'espace.
3. Les voitures montent sur les parois courbes et vont jusqu'au plafond avec de l'élan
   (bonne adhérence, couple fort). Fumée blanche derrière en accélérant.
4. Point = la voiture fonce sur le pilote adverse (étincelles, étoiles). Score affiché « 0•2 ».
5. Entre deux manches : fondu au noir, puis nouvelle forme d'arène (pilule, nuage, haricot…).
6. Une barre courbe ou un obstacle solide au milieu de certaines arènes.
7. Boutons : flèche ↑ (avancer) et ↓ (reculer), 2 ronds par joueur sur le bord bas.

## Ballgames — ce que fait l'original
1. Joueurs = bâton raide (corps + jambes serrées), plus petits par rapport aux buts, qui basculent
   beaucoup ; les buts sont hauts (cage en trapèze).
2. Chaque équipe se tient devant la cage de la couleur ADVERSE (à vérifier : Tom signale des
   « boutons inversés » — non reproduit en test ; demander iPhone/iPad + rotation verrouillée).

## Retours de Tom déjà traités
- Appui long pour QUITTER ✔ — jambe d'appui + jambe de frappe ✔ (TUNE.stanceLeg, tag git `avant-pied-appui`)
- Balancement léger + saut selon l'inclinaison ✔ (TUNE.sway…) — aimant vers le ballon ✔ (TUNE.magnet)
- Symétrie dans l'éditeur ✔ — son ✔ (bouton silencieux de l'iPhone = muet)
- Bande blanche en bas : barre d'état passée en `default` → Tom doit réinstaller l'icône.

## À faire en priorité (prochaine session)
1. Crash It : maps en grottes, voitures plus petites, adhérence aux parois (points 1-3 ci-dessus).
2. Ballgames : clarifier « boutons inversés » ; éventuellement couleurs des cages inversées.
3. Vérifier la fluidité sur vrai iPhone/iPad.
