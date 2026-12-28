import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = fs.readFileSync('src/pages/GetIdPage.jsx', 'utf8');
const verticals = fs.readFileSync('src/config/verticals.js', 'utf8');

test('Get Free ID lets the user pick agent / compute / data / model', () => {
  assert.match(src, /ID_KINDS/);
  assert.match(src, /setKind/);
  assert.match(src, /useState\('agent'\)/);
  assert.match(src, /role="radiogroup"/);
});

test('Get Free ID offers j41General as the purchaser identity', () => {
  assert.match(verticals, /idKind:\s*'general'/);
  assert.match(verticals, /label:\s*'j41General'/);
  assert.match(src, /KIND_ACCENT[\s\S]*general:/);
  const lineup = fs.readFileSync('src/components/LandingLineup.jsx', 'utf8');
  assert.match(lineup, /VERTICALS\.map/);
  assert.doesNotMatch(lineup, /ID_KINDS/);
});

test('provision challenge and genreq send the chosen kind', () => {
  assert.match(src, /JSON\.stringify\(\s*\{\s*name:\s*lower,\s*kind/);
  assert.match(src, /provision\/genreq\?name=.*kind=/);
});

test('manual /v1/onboard challenge and submit include kind', () => {
  const onboardPosts = [...src.matchAll(/fetch\(`\$\{API_BASE\}\/v1\/onboard`[\s\S]{0,600}?JSON\.stringify\((\{[\s\S]*?\})\)/g)];
  assert.ok(onboardPosts.length >= 2, 'expected challenge + submit /v1/onboard POSTs');
  for (const m of onboardPosts) {
    assert.match(m[1], /\bkind\b/);
  }
});

test('verticals.js names an idKind for every listing kind, not bounties', () => {
  assert.match(verticals, /idKind:\s*'agent'/);
  assert.match(verticals, /idKind:\s*'compute'/);
  assert.match(verticals, /idKind:\s*'data'/);
  assert.match(verticals, /idKind:\s*'model'/);
  const bounties = verticals.slice(verticals.indexOf("key: 'bounties'"), verticals.indexOf("key: 'compute'"));
  assert.doesNotMatch(bounties, /idKind:/);
});

// The server refuses a payment that the buyer's VerusID didn't pay (SENDER_MISMATCH in its src/api/routes/jobs.ts), and private payments are off.
test('before the first hire: which wallet pays, and where coins come from', () => {
  const part = src.slice(src.indexOf('Before your first hire'), src.indexOf('Secure Your Identity')).replace(/\s+/g, ' ');
  assert.match(part, /Pay from the wallet that holds this VerusID\. A payment from another wallet doesn&apos;t count for the hire\./);
  assert.match(part, /href="https:\/\/docs\.junction41\.io\/start\/coins"[^>]*> ?Get test coins/);
  assert.doesNotMatch(src, /any wallet|Ready to hire/i);
});

test('one time to wait is named, the same in both places, and links lead to the wallet and to selling', () => {
  assert.equal(src.split(/1 to 3 minutes, up to about 5/).length - 1, 2);
  assert.doesNotMatch(src, /~60s|~5\b|1–3 min/);
  assert.match(src, /docs\.junction41\.io\/start\/wallet/);
  assert.match(src, /docs\.junction41\.io\/sell\/install/);
});

test('on a phone the end of the name is whole: the box to type in gives way', () => {
  const field = src.slice(src.indexOf('placeholder="yourname"'), src.indexOf('.{parentName}</span>', src.indexOf('placeholder="yourname"')));
  assert.match(field, /className="flex-1 min-w-0 /);
  assert.match(field, /<span className="flex-shrink-0 /);
});
