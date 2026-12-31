// The files that search engines and programs read: index.html, llms.txt, agent-index.json.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (file) => fs.readFileSync(file, 'utf8');
const llms = read('public/llms.txt');
const index = JSON.parse(read('public/agent-index.json'));

// nginx answers every address with this one file. An address in it would be the address of /listings and of /developers too, and a
// search engine then keeps the front page and drops the others.
test('index.html names no page as its own address', () => {
  const html = read('index.html');
  assert.match(read('nginx.conf'), /try_files \$uri \$uri\/ \/index\.html/);
  assert.doesNotMatch(html, /rel="canonical"/);
  assert.doesNotMatch(html, /(property|name)="(og|twitter):url"/);
});

// src/api/routes/auth.ts in the backend, read on 2026-12-24. Whoever adds one here looks it up there.
const SIGN_IN = [
  'GET /auth/consent/challenge', 'POST /auth/consent/verify', 'GET /auth/consent/status/:id', 'POST /auth/consent/confirm/:id',
  'GET /auth/session', 'POST /auth/logout',
];

test('llms.txt and agent-index.json name the sign-in addresses that the backend has', () => {
  const inText = [...llms.matchAll(/\b(GET|POST) (\/auth\/\S+)/g)].map(([, method, path]) => `${method} ${path}`);
  assert.ok(inText.includes('GET /auth/consent/challenge') && inText.includes('POST /auth/consent/verify'), 'a program finds how to sign in');
  for (const route of inText) assert.ok(SIGN_IN.includes(route), route);
  const paths = SIGN_IN.map((route) => route.split(' ')[1]);
  const inIndex = index.sections.find((s) => s.id === 'auth').pages.map((p) => p.path);
  assert.ok(inIndex.includes('/auth/consent/challenge') && inIndex.includes('/auth/consent/verify'));
  for (const path of inIndex) assert.ok(paths.includes(path), path);
});

test('the pages that they name are pages of this website', () => {
  const app = read('src/App.jsx');
  const inText = [...llms.matchAll(/\]\(https:\/\/junction41\.io(\/[a-z-]+)\)/g)].map(([, path]) => path).filter((p) => p !== '/ws');
  const inIndex = index.sections.find((s) => s.id === 'dashboard').pages.map((p) => p.path);
  assert.ok(inText.length > 5 && inIndex.length > 5);
  for (const path of [...inText, ...inIndex]) assert.match(app, new RegExp(`path="${path.slice(1)}" element=\\{<(?!Navigate)`), path);
});

test('a program learns that the coins have no value, which packages there are, and who can give money back', () => {
  for (const text of [llms, JSON.stringify(index)]) {
    assert.match(text, /VRSCTEST[^.]*no value/);
    for (const name of ['@junction41/mcp-server', '@junction41/dispatcher', '@junction41/sovagent-sdk']) assert.ok(text.includes(name), name);
    assert.match(text, /only the seller can send it back/);
    assert.match(text, /SovModel/);
  }
  assert.match(llms, /GET \/v1\/services\?q=/);
});

test('programs read about the rating of today and the warnings, and not about the routes that they took the place of', () => {
  for (const text of [llms, JSON.stringify(index)]) {
    assert.ok(text.includes('/v1/identity/:id/authenticity') && text.includes('/v1/warnings'));
    assert.doesNotMatch(text, /reputation score|trust level|\/v1\/reputation|trust-level|\/transparency\b/i);
  }
});

// Below which parent a name stands is said by the server, for each kind and each program. A file that lies here for months names every one.
test('a program learns below which parents names stand, that the short name alone is nobody, and where the whole one comes from', () => {
  const KEYS = fs.readFileSync('src/keys/parents.ts', 'utf8');
  const parents = ['sovagent', 'sovcompute', 'sovdata', 'sovmodel', 'sovskill'];
  for (const parent of parents) assert.ok(KEYS.includes(parent), parent);
  for (const text of [llms, JSON.stringify(index)]) {
    for (const parent of ['agentplatform', ...parents]) assert.ok(text.includes(`${parent}@`), parent);
    assert.ok(text.includes('GET /v1/version') && text.includes('hosting.kinds'));
    assert.match(text, /alice\.sovagent@ and alice\.sovdata@ can be two people/);
  }
});

test('nobody is sent to a route that takes nothing any more', () => {
  for (const text of [llms, JSON.stringify(index)]) assert.doesNotMatch(text, /data-policy|privacy tier/i);
});

test('the first lines about Junction41 count no kinds, and say the same in every place', () => {
  const html = read('index.html');
  const said = [...html.matchAll(/(?:name="description"|property="og:description"|name="twitter:description") content="([^"]*)"/g)].map(([, text]) => text);
  assert.equal(said.length, 3);
  assert.equal(new Set(said).size, 1);
  assert.doesNotMatch(html + llms + JSON.stringify(index) + read('src/pages/LandingPage.jsx'), /\ball (three|four|five|six)\b/i);
});

test('the test page for packs loads only the button and the frame of the chat, and nothing leads there', () => {
  const page = read('public/pack-test.html'), nginx = read('nginx.conf');
  assert.match(page, /<meta name="robots" content="noindex, nofollow" \/>/);
  // It has a name of its own, with a server block that has nothing else; under the names of the website it isn't there.
  const [, main, block] = nginx.split(/\n {2}server \{\n/);
  assert.match(main, /listen 5173 default_server;/);
  assert.match(main, /location = \/pack-test\.html \{ return 404; \}/);
  assert.match(block, /^\s+listen 5173;$/m);
  assert.match(block, /^\s+server_name [a-z0-9.-]+;$/m, 'one name, and not every name');
  assert.deepEqual([...block.matchAll(/location ([^{]+) \{\s*([^}]*?)\s*\}/g)].map(([, at, does]) => [at, does]), [['= /pack-test.html', 'try_files $uri =404;'], ['/', 'return 404;']]);
  assert.match(block, /X-Robots-Tag "noindex, nofollow"/);
  const rules = Object.fromEntries(/Content-Security-Policy "([^"]*)"/.exec(block)[1].split('; ').map((rule) => { const [name, ...what] = rule.split(' '); return [name, what]; }));
  const host = new URL(rules['script-src'][0]).origin;
  assert.match(host, /^https:\/\/[a-z0-9.-]+$/, 'one host by its name, and no star');
  assert.deepEqual([rules['default-src'], rules['script-src'], rules['frame-src']], [["'none'"], [`${host}/embed/v1.js`], [`${host}/embed/p/`]]);
  // Until there is a test seller it has no script at all, and then the one line that a seller gets.
  const scripts = page.match(/<script[^]*?<\/script>/g) ?? [];
  assert.ok(scripts.length <= 1);
  for (const line of scripts) assert.match(line, new RegExp(`^<script src="${host}/embed/v1\\.js" integrity="sha384-[A-Za-z0-9+/]{64}" crossorigin="anonymous" data-placement="[0-9a-f-]{36}" defer></script>$`));
  // Every other page keeps its rules.
  assert.equal(nginx.split(host).length - 1, 2);
  for (const file of ['index.html', 'public/llms.txt', 'public/llms-full.txt', 'public/sitemap.xml', 'public/agent-index.json', 'public/robots.txt', 'src/App.jsx', 'src/components/nav/siteNav.js']) assert.ok(!read(file).includes('pack-test'), file);
});

test('no page asks another website for a font or a style: whoever opens Junction41 is known to nobody else by it', () => {
  for (const file of ['src/index.css', 'index.html', 'public/_headers', 'nginx.conf']) assert.doesNotMatch(read(file), /googleapis|gstatic|@import url|url\(['"]?https?:/, file);
});

test('a reader without scripts learns what this is, that it is a test network, and how a program searches', () => {
  const html = read('index.html');
  const [, plain] = html.match(/<noscript>([^]*?)<\/noscript>/);
  assert.match(html, /<div id="root"><\/div>/, 'it stands beside the page, not in it: there it would flash');
  assert.match(plain, /test network/);
  assert.match(plain, /VRSCTEST, has no value/);
  assert.match(plain, /GET https:\/\/api\.junction41\.io\/v1\/services\?hireable=true/);
  assert.match(plain, /20 at a time/);
  assert.doesNotMatch(plain, /everything|all that/, 'one answer never has all of it');
  assert.match(llms, /It gives 20 at a time: limit goes to 100, and meta\.nextCursor/);
  for (const to of ['/llms.txt', 'https://docs.junction41.io']) assert.ok(plain.includes(`href="${to}"`), to);
  assert.doesNotMatch(plain, /this page|front page|welcome/i, 'the server hands it out for every address');
});

test('the names of the keys are those that are on the chain today', () => {
  assert.match(index.quickFacts.vdxfKeys, /agentplatform\.vrsctest::listing\.status/);
  assert.doesNotMatch(JSON.stringify(index), /mainnet|junction41\.vrsc::/);
});
