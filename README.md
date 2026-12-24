# Boule à neige de Noël

Une boule à neige en WebGL 3D avec un petit village de Noël illuminé, pensée pour le téléphone et hébergée avec Three.js local (sans CDN). La scène, ses gestes et la neige continuent de fonctionner hors ligne après le premier chargement.

## Personnaliser

- La musique de Noël est incluse dans `musique/musique.mp3`. Le site la lance dès l'ouverture si le navigateur l'autorise. Si le navigateur bloque la lecture automatique, touche la boule pour lancer la musique.
- Modifie `messages.txt` pour changer les petits mots.

## Publier sur GitHub Pages

1. Crée un dépôt GitHub vide et envoie-y tous les fichiers de ce dossier, y compris `.github/workflows/pages.yml` et `.nojekyll`.
2. Dans **Settings > Pages**, choisis **GitHub Actions** comme source de publication.
3. Envoie un commit sur `main` (ou `master`). Le workflow publie le site; son URL apparaît dans **Actions** et **Settings > Pages**.

Les chemins sont relatifs, donc le site fonctionne aussi sous l'URL de projet `https://utilisateur.github.io/nom-du-depot/`. Le workflow publie les fichiers tels quels.

Depuis PowerShell, dans le dossier du projet, tu peux initialiser et envoyer le dépôt avec :

```powershell
git init -b main
git add .
git commit -m "Ajoute la boule a neige de Noel"
git remote add origin https://github.com/UTILISATEUR/NOM-DU-DEPOT.git
git push -u origin main
```

Remplace `UTILISATEUR` et `NOM-DU-DEPOT` par les valeurs de ton dépôt.

## Tester avant publication

Dans PowerShell, depuis le dossier du projet :

```powershell
py -m http.server 800
```

Ouvre `http://localhost:800/` dans Chrome. Glisse pour tourner la boule et pince pour zoomer.

Pour tester avec un téléphone Android branché en USB, démarre le serveur, puis lance `adb reverse tcp:800 tcp:800` dans un second PowerShell et ouvre `http://localhost:800/` dans Chrome mobile. Les capteurs sont activés automatiquement si le navigateur les autorise.

Le mouvement du téléphone exige HTTPS ou localhost. Sur GitHub Pages, le site est en HTTPS. Quand le navigateur transmet les capteurs, la boule suit l’inclinaison et les flocons réagissent aux mouvements. iOS peut exiger une autorisation explicite déclenchée par un toucher; sans bouton ni interaction, une page web ne peut pas demander cette permission. De même, si le navigateur bloque l’audio automatique, un toucher sur la boule le relance sans afficher de commande.

## Fichiers principaux

```text
index.html, styles.css, app.js
sw.js, manifest.webmanifest, messages.txt
vendor/       Three.js local et sa licence
musique/      musique.mp3
icons/        icônes de l'application
fonts/        police manuscrite et licence
.github/      déploiement GitHub Pages
```

Three.js est distribué sous licence MIT (`vendor/THREE-LICENSE.txt`) et Caveat sous SIL Open Font License (`fonts/OFL.txt`).
