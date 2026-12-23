# Devolution Studio website

Devolution Studio's presentation website.

## System requirements

- Node 26 (minimum 26.14)
- npm 11

## Installing

Clone this repository, install the dependencies and set up the environment variables:

```shell
git clone git@github.com:Devolution-Studio/devolution.studio.git
cd devolution.studio
npm ci
cp .env.example .env
```

Do not forget to edit `.env` to set your own settings.

## Usage

### Development

Build the project and watch sources for changes:

```shell
npm run dev
```

Then access `http://localhost:{PORT}`.

> This project is set up for Visual Studio Code, check the `.vscode/launch.json` file for more information.

### Tests and checks

```shell
npm test
npm audit
```

### Production build

```shell
npm run build
```

The production files are generated in `dist/`.

## Deployment

The production site runs in the `site-devolution` Docker container on the `devolution` server. The container is rebuilt from `/opt/server/www/devolution.studio`, whose `.env` file holds the production configuration and must never be overwritten.

From the local repository, after a successful build:

```shell
rsync -az --delete --exclude '.env' --exclude 'Dockerfile' --exclude '.dockerignore' dist/ devolution:/opt/server/www/devolution.studio/
scp Dockerfile .dockerignore devolution:/opt/server/www/devolution.studio/
ssh devolution 'cd /opt/server/containers/sites && sudo docker compose build site-devolution && sudo docker compose up -d site-devolution'
```

The GitHub Actions workflow only runs the CI checks; it does not deploy.

## Official server

-   https://devolution.studio

## Licenses

Devolution Studio, all rights reserved.
Template from https://preview.themeforest.net/item/stukram-ajax-agency-portfolio-template/full_screen_preview/27663380
