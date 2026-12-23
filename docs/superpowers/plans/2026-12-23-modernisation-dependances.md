# Modernisation des dépendances de devolution.studio — Plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Supprimer les 179 alertes Dependabot de `Devolution-Studio/devolution.studio` en passant à Node 26, Express 5 et express-handlebars 10, nettoyer les dépendances mortes et déployer via Docker sur le serveur.

**Architecture:** Le site reste une application Express servant des vues Handlebars et des assets construits par Gulp. Le runtime passe sur Express 5 + express-handlebars 10 avec `markdown-it` à la place de Showdown, `node:test` pour les tests de fumée, et le déploiement se fait par synchronisation de `dist/` puis reconstruction du conteneur Docker existant `site-devolution`.

**Tech Stack:** Node 26, Express 5.3, express-handlebars 10.0.1, Handlebars 4.7.10, Nodemailer 11.1, Gulp 5, markdown-it 15, Docker Compose.

**Spec:** `docs/superpowers/specs/2026-12-23-modernisation-dependances-design.md`

## Global Constraints

- Node minimum : `>=26.14.0` (requis par `express-handlebars` 10.0.1), image Docker `node:26-alpine`.
- Versions runtime cibles : `express` `^5.3.0`, `express-handlebars` `^10.0.1`, `handlebars` résolu en `4.7.10`, `nodemailer` `^11.1.0`, `morgan` `^1.12.1`, `cookie-parser` `^1.4.7`, `dotenv` `^18.0.10`, `debug` `^4.4.3`, `hcaptcha` `^0.2.0`.
- Versions dev cibles : `gulp` `^5.0.1`, `gulp-clean-css` `^4.3.0`, `gulp-concat` `^2.6.1`, `gulp-rename` `^2.1.0`, `gulp-tap` `^2.0.0`, `gulp-terser` `^2.1.0`, `markdown-it` `^15.2.1`.
- `npm audit` final : 0 vulnérabilité.
- Aucun paquet pm2, `gulp-showdown`, `showdown`, `gulp-install`, `gulp-nodemon`, `nodemon`, `webpack` ou `gulp-concat-css` dans le dépôt final.
- Le `.env` de production sur le serveur (`/opt/server/www/devolution.studio/.env`) n'est jamais modifié ni écrasé.
- Le workflow GitHub ne déploie pas : CI uniquement, le déploiement est la procédure Docker documentée.
- Aucun changement visuel attendu sur le site.

## Review Focus

- Route inconnue quelconque : doit répondre `404` avec la page HTML 404, pas une erreur Express 5 liée au joker `*`.
- Rendu Handlebars de toutes les pages, y compris les partiels d'articles générés dans `dist/views/partials`, avec express-handlebars 10.
- Article markdown : titres, tableaux, images et liens doivent rester rendus correctement avec markdown-it (pas de HTML brut perdu).
- Corps de requête POST invalide (JSON malformé) : doit répondre `400` et ne pas faire planter le serveur.
- Déploiement : le conteneur doit tourner sous Node 26, le `.env` de prod rester intact et les routes HTTPS répondre comme avant.

---

### Task 1: Filet de sécurité — tests de fumée

**Files:**
- Create: `test/routes.test.js`
- Modify: `package.json` (script `test` uniquement)
- Create/commit: `docs/superpowers/specs/2026-12-23-modernisation-dependances-design.md`, `docs/superpowers/plans/2026-12-23-modernisation-dependances.md`

**Interfaces:**
- Consumes: le build Gulp existant produit `dist/server/app.js` exportant l'application Express.
- Produces: `npm test` exécute `npm run build && node --test`.

- [ ] **Step 1: Écrire les tests de fumée**

Créer `test/routes.test.js` :

```js
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

process.env.ENV = 'dev';

const app = require('../dist/server/app');

let server;
let baseUrl;

test.before(async () => {
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
    await new Promise((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
    );
});

test('les pages principales répondent 200', async () => {
    const routes = [
        '/',
        '/contact',
        '/cgv/',
        '/retractation/',
        '/mentions-legales/',
        '/tarifs/',
        '/services/',
        '/blog/',
    ];
    for (const route of routes) {
        const res = await fetch(baseUrl + route);
        assert.equal(res.status, 200, route);
    }
});

test('un article markdown est rendu avec titres et tableau', async () => {
    const res = await fetch(baseUrl + '/blog/fr/arkage-parser-convention/');
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.match(html, /Convention de nommage/);
    assert.match(html, /<h1/);
    assert.match(html, /<table>/);
});

test('une route inconnue renvoie la page 404', async () => {
    const res = await fetch(baseUrl + '/page-inconnue');
    assert.equal(res.status, 404);
    const html = await res.text();
    assert.match(html, /404/);
});

test('un JSON malformé renvoie 400', async () => {
    const res = await fetch(baseUrl + '/contact/send/', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{',
    });
    assert.equal(res.status, 400);
});
```

- [ ] **Step 2: Ajouter le script `test`**

Dans `package.json`, ajouter dans `scripts` :

```json
"test": "npm run build && node --test"
```

- [ ] **Step 3: Lancer les tests sur le code actuel (baseline)**

Run: `npm test`
Expected: build réussi puis 4 tests PASS.

- [ ] **Step 4: Commit**

```bash
git add test/routes.test.js package.json docs/superpowers/specs/2026-12-23-modernisation-dependances-design.md docs/superpowers/plans/2026-12-23-modernisation-dependances.md
git commit -m "test: ajoute un filet de fumée pour les routes et le rendu"
```

---

### Task 2: Runtime Node 26 / Express 5 / express-handlebars 10

**Files:**
- Modify: `package.json` (dépendances runtime uniquement)
- Modify: `package-lock.json` (régénéré par `npm install`)
- Modify: `src/app.js`
- Modify: `src/router.js`
- Modify: `src/utils.js`

**Interfaces:**
- Consumes: tests de Task 1.
- Produces: `src/app.js` exporte l'app Express 5 avec body parsing natif et gestion 404 via `app.use`; `src/utils.js` formate les dates sans `moment`.

- [ ] **Step 1: Réécrire les dépendances runtime dans `package.json`**

Ajouter `"engines": { "node": ">=26.14.0" }` et remplacer `dependencies` par exactement :

```json
"dependencies": {
    "cookie-parser": "^1.4.7",
    "debug": "^4.4.3",
    "dotenv": "^18.0.10",
    "express": "^5.3.0",
    "express-handlebars": "^10.0.1",
    "hcaptcha": "^0.2.0",
    "morgan": "^1.12.1",
    "nodemailer": "^11.1.0"
}
```

Supprimer les dépendances runtime inutilisées : `body-parser`, `browser-detect`, `geoip-lite`, `hbs`, `http-errors`, `jarallax`, `request-promise-native`, `showdown-table`.

- [ ] **Step 2: Adapter `src/app.js` à Express 5 et express-handlebars 10**

Avant `app.use('/', router);`, enregistrer le body parsing natif :

```js
app.use(express.json());
app.use(express.urlencoded({ extended: false }));
```

Retirer le `app.use('/', router);` de sa position actuelle pour le placer après ce body parsing. Retirer `app.use(express.json())` et `app.use(express.urlencoded(...))` de leur ancienne position (après le router).

Conserver `expressHandlebars.engine({ layoutsDir: ..., partialsDir: ... })` (API identique en v10), mais supprimer l'appel redondant `expressHandlebars.create({});`.

Remplacer :

```js
app.get('*', function (req, res) {
```

par un attrape-tout compatible Express 5 :

```js
app.use(function (req, res) {
```

en conservant le corps `res.status(req.status || 404); res.render('404', {...});`.

- [ ] **Step 3: Simplifier `src/router.js`**

Supprimer `const bodyParser = require('body-parser');` et les lignes :

```js
router.use(bodyParser.json());
router.use(express.urlencoded({ extended: true }));
```

Le body parsing est désormais dans `src/app.js`.

- [ ] **Step 4: Supprimer `moment` dans `src/utils.js`**

Supprimer `const moment = require('moment');`. Dans `log()`, remplacer `moment().format('DD/MM/YYYY - HH:mm:ss')` par un formatage natif :

```js
function formatDate(date) {
    const pad = (value) => String(value).padStart(2, '0');
    return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} - ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}
```

Puis `const formattedDate = formatDate(new Date());`.

- [ ] **Step 5: Installer, tester et auditer le runtime**

Run: `npm install`
Run: `npm test`
Expected: 4 tests PASS.
Run: `npm audit --omit=dev`
Expected: 0 vulnérabilité de production.

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json src/app.js src/router.js src/utils.js
git commit -m "feat: passe le runtime sur Node 26, Express 5 et express-handlebars 10"
```

---

### Task 3: Build Gulp moderne et zéro dépendance vulnérable

**Files:**
- Modify: `package.json` (devDependencies et scripts)
- Modify: `package-lock.json`
- Modify: `gulpfile.js`

**Interfaces:**
- Consumes: `npm test` de Task 1 et runtime de Task 2.
- Produces: `npm run build` génère `dist/server/*.js`, `dist/public/css/main.css`, `dist/public/js/main.js`, `dist/views/**/*.handlebars` (partiels d'articles inclus), sans `dist/.env` ni `dist/node_modules`.

- [ ] **Step 1: Réécrire les dépendances de développement**

Remplacer `devDependencies` par exactement :

```json
"devDependencies": {
    "gulp": "^5.0.1",
    "gulp-clean-css": "^4.3.0",
    "gulp-concat": "^2.6.1",
    "gulp-rename": "^2.1.0",
    "gulp-tap": "^2.0.0",
    "gulp-terser": "^2.1.0",
    "markdown-it": "^15.2.1"
}
```

Supprimer le script `"prod": "pm2 start ..."`.

- [ ] **Step 2: Réécrire `gulpfile.js`**

Remplacer les imports par :

```js
require('dotenv').config();

const fs = require('node:fs/promises');
const { spawn } = require('node:child_process');
const gulp = require('gulp');
const concat = require('gulp-concat');
const cleanCSS = require('gulp-clean-css');
const rename = require('gulp-rename');
const tap = require('gulp-tap');
const terser = require('gulp-terser');
const MarkdownIt = require('markdown-it');

const markdown = new MarkdownIt({ html: true, linkify: true });
```

Tâches à adapter :

```js
gulp.task('clean', () => fs.rm('./dist', { recursive: true, force: true }));

gulp.task('optimize:js', () =>
    gulp
        .src(['./public/js/main.js'])
        .pipe(concat('main.js'))
        .pipe(terser())
        .pipe(gulp.dest('./dist/public/js/'))
);

gulp.task('optimize:css', () =>
    gulp
        .src(['./public/css/vendors.css', './public/css/main.css'])
        .pipe(concat('main.css'))
        .pipe(cleanCSS())
        .pipe(gulp.dest('./dist/public/css/'))
);

gulp.task('render:md-articles', () =>
    gulp
        .src('./public/articles/*.md')
        .pipe(
            tap((file) => {
                file.contents = Buffer.from(
                    markdown.render(file.contents.toString())
                );
            })
        )
        .pipe(
            rename((path) => {
                path.extname = '.handlebars';
            })
        )
        .pipe(gulp.dest('./dist/views/partials'))
);
```

Conserver `copy:assets`, `copy:files`, `copy:server`, `copy:views` à l'identique. Dans `copy:config-files`, ne copier que `['./package*.json']` (ne plus copier `./.env` dans `dist`).

Supprimer la tâche `npm-install` et la retirer de `build` et `build-light`. Corriger `reload` pour qu'elle s'exécute réellement :

```js
gulp.task(
    'reload',
    gulp.series('copy:assets', 'optimize:js', 'optimize:css', 'render:md-articles')
);
```

Remplacer `watch` par un watch Gulp qui reconstruit et lance Node en mode watch natif :

```js
gulp.task('watch', function () {
    const child = spawn(
        process.execPath,
        ['--watch-path=./dist', '--watch', './dist/server/server.js'],
        { stdio: 'inherit' }
    );
    const watchers = [
        gulp.watch('./public/**/*', gulp.parallel('reload')),
        gulp.watch('./views/**/*', gulp.series('copy:views')),
        gulp.watch('./src/**/*.js', gulp.series('copy:server')),
    ];
    const stop = () => {
        child.kill();
        watchers.forEach((watcher) => watcher.close());
        process.exit(0);
    };
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
    return new Promise((resolve) => child.once('close', resolve));
});
```

- [ ] **Step 3: Installer, tester, builder et auditer**

Run: `npm install`
Run: `npm test`
Expected: build sans erreur, 4 tests PASS.
Run: `npm run build`
Expected: `dist/server/app.js`, `dist/public/css/main.css`, `dist/public/js/main.js` et `dist/views/partials/arkage-parser-convention-fr.handlebars` existent ; `dist/.env` absent.
Run: `npm audit`
Expected: 0 vulnérabilité.

- [ ] **Step 4: Commit**

```bash
git add package.json package-lock.json gulpfile.js
git commit -m "build: migre Gulp sur terser, markdown-it et supprime les dépendances vulnérables"
```

---

### Task 4: Infrastructure Docker et suppression de pm2

**Files:**
- Create: `Dockerfile`
- Create: `.dockerignore`
- Delete: `.github/workflows/main.yml`
- Create: `.github/workflows/ci.yml`
- Modify: `README.md`
- Delete: `copy.sh` (fichier local non suivi)

**Interfaces:**
- Consumes: `npm ci`, `npm test`, `npm audit`, `dist/` de Task 3.
- Produces: image Docker reproductible sur `node:26-alpine` et CI GitHub sans déploiement.

- [ ] **Step 1: Versionner le `Dockerfile` de production**

Créer `Dockerfile` :

```dockerfile
FROM node:26-alpine
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY . .

EXPOSE 80
CMD ["node", "server/server.js"]
```

Créer `.dockerignore` :

```
node_modules
.git
.DS_Store
```

- [ ] **Step 2: Remplacer le workflow de déploiement pm2 par une CI**

Supprimer `.github/workflows/main.yml`. Créer `.github/workflows/ci.yml` :

```yaml
name: CI

on:
    push:
        branches: ['master']
    pull_request:
        branches: ['master']
    workflow_dispatch:

jobs:
    check:
        runs-on: ubuntu-latest
        steps:
            - uses: actions/checkout@v4
            - uses: actions/setup-node@v4
              with:
                  node-version: 26.x
                  cache: npm
            - run: npm ci
            - run: npm test
            - run: npm audit --audit-level=moderate
```

- [ ] **Step 3: Mettre à jour le README**

Remplacer les prérequis Node par Node 26 et documenter les commandes `npm ci`, `npm run dev`, `npm test`, `npm run build`. Ajouter une section déploiement indiquant : synchroniser `dist/` vers `/opt/server/www/devolution.studio` sans écraser `.env`, copier `Dockerfile` et `.dockerignore`, puis lancer `docker compose build site-devolution` et `docker compose up -d site-devolution` dans `/opt/server/containers/sites`.

- [ ] **Step 4: Nettoyer les fichiers locaux obsolètes**

Supprimer `copy.sh`. S'assurer que le `Dockerfile` local non suivi est bien remplacé par celui de l'étape 1 (il sera ajouté à git).

- [ ] **Step 5: Vérifier**

Run: `npm test`
Run: `npm audit`
Run: `git grep -n -i -E 'pm2|gulp-showdown|gulp-install|gulp-nodemon|request-promise-native' -- ':!package-lock.json'`
Expected: tests PASS, audit 0, aucune correspondance obsolète.

- [ ] **Step 6: Commit**

```bash
git add Dockerfile .dockerignore .github/workflows/ci.yml README.md
git rm .github/workflows/main.yml
git commit -m "chore: aligne le déploiement sur Docker et retire pm2"
```

---

### Task 5: Push, déploiement et vérification production

**Files:**
- Aucun fichier local modifié.
- Serveur : `/opt/server/www/devolution.studio/` et conteneur `site-devolution`.

**Interfaces:**
- Consumes: commit de Task 4 poussé sur `origin/master`.
- Produces: site `https://devolution.studio` servi par un conteneur Node 26 avec les dépendances à jour.

- [ ] **Step 1: Pousser le dépôt**

Run: `git status --short` (doit être propre)
Run: `git push origin master`

- [ ] **Step 2: Sauvegarder l'existant sur le serveur**

```bash
ssh devolution 'cp -a /opt/server/www/devolution.studio /opt/server/www/devolution.studio.bak-20261223'
ssh devolution 'sudo docker tag $(sudo docker inspect -f "{{.Image}}" site-devolution) site-devolution:backup-20261223'
```

- [ ] **Step 3: Synchroniser le build et reconstruire le conteneur**

```bash
rsync -az --delete --exclude '.env' --exclude 'Dockerfile' --exclude '.dockerignore' dist/ devolution:/opt/server/www/devolution.studio/
scp Dockerfile .dockerignore devolution:/opt/server/www/devolution.studio/
ssh devolution 'cd /opt/server/containers/sites && sudo docker compose build site-devolution && sudo docker compose up -d site-devolution'
```

- [ ] **Step 4: Vérifier le conteneur et les routes HTTPS**

```bash
ssh devolution 'sudo docker exec site-devolution node -v'
```

Expected: `v26.x`.

```bash
for path in / /contact /cgv/ /retractation/ /mentions-legales/ /tarifs/ /services/ /blog/ /blog/fr/arkage-parser-convention/ /blog/en/arkage-parser-convention/ /css/main.css /page-inconnue; do
  curl -sS -o /dev/null -w "%{http_code} $path\n" "https://devolution.studio$path"
done
```

Expected: `200` pour toutes les routes sauf `/page-inconnue` en `404`. Vérifier aussi que l'article contient bien un `<table>` et un `<h1>`, et que les logs du conteneur (`sudo docker logs --tail 20 site-devolution`) ne montrent pas d'erreur.

- [ ] **Step 5: Vérifier le `.env` de production et les alertes Dependabot**

Comparer le `.env` actuel avec la sauvegarde (doit être identique). Puis :

```bash
gh api 'repos/Devolution-Studio/devolution.studio/dependabot/alerts?state=open&per_page=100' --paginate --jq 'length'
```

Expected: `0` (ou noter le délai de rescan GitHub si des alertes restent ouvertes quelques minutes).
