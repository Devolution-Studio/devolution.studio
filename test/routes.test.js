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

test('un article inconnu renvoie la page 404', async () => {
    const res = await fetch(baseUrl + '/blog/fr/article-inexistant/');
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
