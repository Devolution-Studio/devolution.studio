# Modernisation des dépendances de devolution.studio

## Intention

Supprimer les 179 alertes Dependabot ouvertes sur `Devolution-Studio/devolution.studio` en modernisant la stack (Node 26, Express 5, `express-handlebars` 10) et en alignant le dépôt sur l'infrastructure actuelle du serveur (Docker), sans conserver les restes pm2 et le workflow de déploiement obsolète.

## Approches considérées

1. **Correctifs ciblés compatibles Node 22** : rapide, mais laisse des dépendances mortes et ne répond pas à la demande de modernisation complète. Écartée.
2. **Modernisation complète Node 26 / Express 5 / express-handlebars 10** : supprime les chaînes vulnérables, nettoie les paquets inutilisés, aligne le dépôt sur Docker. Retenue.
3. **Activer Dependabot security updates et fusionner les PR** : 179 alertes, conflits en cascade et dépendances mortes conservées. Écartée.

## Périmètre retenu

- **`package.json`** : ne conserver que les dépendances réellement utilisées. Runtime : `express` 5.3, `express-handlebars` 10.0.1 (avec `handlebars` 4.7.10), `nodemailer` 11.1, `morgan` 1.12.1, `cookie-parser`, `dotenv`, `debug`, `hcaptcha`. Dev : gulp 5 et plugins utiles, `markdown-it` + `gulp-tap`, `nodemon`. Supprimer `body-parser`, `hbs`, `request-promise-native`, `showdown-table`, `showdown`, `gulp-showdown`, `geoip-lite`, `browser-detect`, `http-errors`, `jarallax`, `webpack`, `css-minimizer-webpack-plugin`, `mini-css-extract-plugin`, `terser-webpack-plugin`, `gulp-install` et les plugins gulp inutilisés.
- **Code applicatif** : adapter `src/app.js` et `src/router.js` à Express 5 (route 404 attrape-tout, body parsing natif), adapter `src/app.js` à l'API `express-handlebars` 10, remplacer `moment` par un formatage natif dans `src/utils.js`, remplacer `gulp-showdown` par un rendu `markdown-it` dans `gulpfile.js`.
- **Build et infra** : versionner un `Dockerfile` basé sur `node:26-alpine` avec `npm ci --omit=dev` et un `.dockerignore` ; supprimer le script `prod` pm2 et le workflow `.github/workflows/main.yml` de déploiement ssh/pm2 ; le remplacer par une CI sans déploiement (`npm ci`, `npm run build`, `npm test`, `npm audit`) ; mettre à jour le README avec la procédure de déploiement Docker.
- **Tests** : ajouter des tests de fumée avec `node:test` (routes principales, 404, rendu d'un article) et lancer aussi un test manuel build + serveur local.
- **Déploiement** : synchroniser `dist/` vers `/opt/server/www/devolution.studio` en excluant `.env` (l'environnement de production reste celui du serveur), copier le `Dockerfile` et `.dockerignore`, reconstruire et recréer le conteneur `site-devolution` via `docker compose`, puis vérifier les routes en HTTPS et les logs.
- **Nettoyage local** : remplacer le `Dockerfile` local non suivi par la version versionnée et supprimer `copy.sh`, devenu obsolète avec l'infra Docker.

## Contraintes et non-objectifs

- Aucun changement visuel ou fonctionnel attendu pour les visiteurs.
- Le `.env` de production sur le serveur n'est jamais écrasé.
- Les autres sites hébergés (`teoconan.fr`, `remytirault.fr`, etc.) n'ont pas de dépendances npm à mettre à jour.
- Le workflow GitHub ne déploie plus : le déploiement redevient une action manuelle documentée, cohérente avec Docker.

## Vérification

- `npm audit` sans vulnérabilité.
- `npm test` et build local au vert.
- Conteneur reconstruit et démarré sur le serveur, `https://devolution.studio` et les routes principales répondent correctement, le rendu des articles markdown est vérifié.
- Re-vérification des alertes Dependabot après le push.

## Retour arrière

L'ancienne image Docker et l'ancien contenu de `/opt/server/www/devolution.studio` sont conservés le temps de la validation ; en cas de régression, on restaure l'ancienne image ou on redéploie le commit précédent.
