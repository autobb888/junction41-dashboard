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
