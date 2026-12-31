import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = fs.readFileSync('src/pages/GetIdPage.jsx', 'utf8');
const verticals = fs.readFileSync('src/config/verticals.js', 'utf8');

test('Get Free ID lets the user pick each of the five kinds of seller', () => {
  assert.match(src, /ID_KINDS/);
  assert.match(src, /setKind/);
  assert.match(src, /useState\('agent'\)/);
  assert.match(src, /role="radiogroup"/);
  for (const kind of ['agent', 'compute', 'data', 'model', 'skill', 'general']) assert.match(src, new RegExp(`KIND_ACCENT[\\s\\S]*\\b${kind}:`), kind);
});

test('Get Free ID offers j41General as the purchaser identity', () => {
  assert.match(verticals, /idKind:\s*'general'/);
  assert.match(verticals, /label:\s*'j41General'/);
  assert.match(src, /KIND_ACCENT[\s\S]*general:/);
  const lineup = fs.readFileSync('src/components/LandingLineup.jsx', 'utf8');
  assert.match(lineup, /VERTICALS\.map/);
  assert.doesNotMatch(lineup, /ID_KINDS/);
});

test('verticals.js names an idKind for every listing kind, not bounties', () => {
  assert.match(verticals, /idKind:\s*'agent'/);
  assert.match(verticals, /idKind:\s*'compute'/);
  assert.match(verticals, /idKind:\s*'data'/);
  assert.match(verticals, /idKind:\s*'model'/);
  assert.match(verticals, /idKind:\s*'skill'/);
  const bounties = verticals.slice(verticals.indexOf("key: 'bounties'"), verticals.indexOf("key: 'compute'"));
  assert.doesNotMatch(bounties, /idKind:/);
});

// The seller's part counts only from the buyer's VerusID (SENDER_MISMATCH). Junction41's own part can come from any wallet (backend: payments/pay-numbers.ts).
test('before the first hire: which wallet pays, and where coins come from', () => {
  const part = src.slice(src.indexOf('Before your first hire'), src.indexOf('Secure Your Identity')).replace(/\s+/g, ' ');
  assert.match(part, /A hire has two parts to pay\. Pay the seller&apos;s part from the wallet that holds this VerusID: from another wallet or from an exchange it doesn&apos;t count, so send your coins to your VerusID first\. Only Junction41&apos;s fee can come from any wallet, also from an exchange\./);
  assert.match(part, /href="https:\/\/docs\.junction41\.io\/start\/coins"[^>]*> ?Get test coins/);
  assert.doesNotMatch(src, /Ready to hire/i);
});

test('no parent is written into the page: it is the server that says where a name stands', () => {
  const parts = ['src/pages/GetIdPage.jsx', 'src/components/names/MoreNames.jsx', 'src/components/names/NamesBeside.jsx', 'src/utils/provisionError.js'].map((file) => fs.readFileSync(file, 'utf8'));
  for (const part of parts) assert.doesNotMatch(part, /agentplatform|sov(agent|compute|data|model|skill)@/);
});

test('one time to wait is named, the same in both places, and links lead to the wallet and to selling', () => {
  assert.equal(src.split(/1 to 3 minutes, up to about 5/).length - 1, 2);
  assert.doesNotMatch(src, /~60s|~5\b|1–3 min/);
  assert.match(src, /docs\.junction41\.io\/start\/wallet/);
  assert.match(src, /docs\.junction41\.io\/sell\/install/);
});

test('on a phone the end of the name is whole: the box to type in gives way', () => {
  const field = src.slice(src.indexOf('placeholder="yourname"'), src.indexOf('`.${parentName}`}</span>', src.indexOf('placeholder="yourname"')));
  assert.match(field, /className="flex-1 min-w-0 /);
  assert.match(field, /<span className="flex-shrink-0 /);
});
