# Mini Duels

Mini-jeux à 2 joueurs sur un seul téléphone (PWA, fonctionne hors-ligne).

- Lancer en local : `python3 -m http.server 8765`
- Après toute modif : `node tools/build-sw.js` (met à jour la liste hors-ligne)
- Ajouter un jeu : créer `js/games/<id>/index.js` et l'ajouter dans `js/core/registry.js`
