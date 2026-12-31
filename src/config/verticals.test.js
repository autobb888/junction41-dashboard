import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = fs.readFileSync('src/config/verticals.js', 'utf8');
const CAT2 = /per token|metered access|draw down per token/i;

function assertCat1Copy(label, text) {
  assert.doesNotMatch(text, CAT2);
  assert.ok(
    /Rent a whole GPU/.test(text) || /Pay per job/.test(text),
    `${label} must include Cat-1 copy`,
  );
}

test('SovCompute is a live Cat-1 vertical, not per-token', () => {
  assert.match(src, /key: 'compute'[\s\S]*status: 'live'/);
  assert.doesNotMatch(src, /Pay per token/);
});

test('Listings switcher: compute, data, and model are live', () => {
  const compute = src.slice(src.indexOf("key: 'compute'"), src.indexOf("key: 'data'"));
  assert.match(compute, /status: 'live'/);
  assert.doesNotMatch(compute, /status: 'soon'/);
  const data = src.slice(src.indexOf("key: 'data'"), src.indexOf("key: 'model'"));
  assert.match(data, /status: 'live'/);
  assert.doesNotMatch(data, /status: 'soon'/);
  const model = src.slice(src.indexOf("key: 'model'"), src.indexOf("key: 'skills'"));
  assert.match(model, /status: 'live'/);
  assert.doesNotMatch(model, /status: 'soon'/);
});

// Contracts ship switched off (owner, 2026-12-22): what is always said has no pass in it, and the sentence about passes is
// one of its own, shown only while Junction41 sells them (KindContract).
test('SovData says how a dataset is hired, and says apart from it what a pass is', () => {
  const data = src.slice(src.indexOf("key: 'data'"), src.indexOf("key: 'model'"));
  const [, contract] = data.match(/contract: '([^']*)'/);
  assert.match(contract, /per matching row/);
  assert.doesNotMatch(contract, /\bpass\b|contract|metered/i);
  const [, passes] = data.match(/passes: '([^']*)'/);
  assert.match(passes, /pass on one dataset: one set price for a number of days[^.]*daily cap/i);
  for (const text of [contract, passes]) {
    assert.doesNotMatch(text, /metered|prepaid|deposit|per answered query/i);
    assert.doesNotMatch(text, /not offered|sealed|encrypted|private|end-to-end/i);
  }
  assert.match(data, /status: 'live'/);
});

test('SovModel tab is api-endpoint (includes old Cat-2); compute stays gpu-rental', () => {
  const compute = src.slice(src.indexOf("key: 'compute'"), src.indexOf("key: 'data'"));
  assert.match(compute, /serviceType: 'gpu-rental'/);
  const model = src.slice(src.indexOf("key: 'model'"), src.indexOf("key: 'skills'"));
  assert.match(model, /serviceType: 'api-endpoint'/);
  assert.doesNotMatch(model, /listingKind: 'model'/);
});

test('App.jsx serves /sovcompute /sovdata /sovmodel', () => {
  const app = fs.readFileSync('src/App.jsx', 'utf8');
  assert.match(app, /path="sovcompute"/);
  assert.match(app, /path="sovdata"/);
  assert.match(app, /path="sovmodel"/);
});

test('LandingPage SovCompute copy is Cat-1, not per-token', () => {
  assertCat1Copy('LandingPage.jsx', fs.readFileSync('src/pages/LandingPage.jsx', 'utf8'));
});

test('public/llms.txt SovCompute copy is Cat-1, not per-token', () => {
  assertCat1Copy('public/llms.txt', fs.readFileSync('public/llms.txt', 'utf8'));
});

test('SovData says both ways to pay: by the row, or one price for all of it', () => {
  const contract = src.slice(src.indexOf("key: 'data'"), src.indexOf("key: 'model'")).match(/contract: '([^']*)'/)[1];
  assert.match(contract, /^Pay per matching row, or one price for all of it\.$/);
});

test('SovSkills is announced, and has no address before it is live. A name for it can be taken already', () => {
  const skills = src.slice(src.indexOf("key: 'skills'"), src.indexOf('export const isLive'));
  assert.match(skills, /status: 'soon'/);
  assert.match(skills, /idKind: 'skill'/);
  assert.doesNotMatch(skills, /\bsafe\b|\bverified\b/, 'nothing is promised of what is in one');
  const routes = fs.readFileSync('src/App.jsx', 'utf8').split('\n').filter((line) => /path="sovskills/.test(line));
  assert.equal(routes.length, 2);
  for (const line of routes) assert.match(line, /isLive\('skills'\) && </);
});

// Rules, 4.7: both columns that say where a row comes from are optional. And 4.2: the data lies sealed at Junction41 once it is ordered.
test('SovData is about asking for data, and promises no origin for every dataset; where the data lies stands in llms.txt', () => {
  const data = src.slice(src.indexOf("key: 'data'"), src.indexOf("key: 'model'"));
  assert.match(data, /blurb: 'Ask for exactly the data you need, instead of searching through websites\./);
  assert.doesNotMatch(data, /where it comes from|provenance/i);
  assert.match(fs.readFileSync('public/llms.txt', 'utf8'), /stays on the seller's computer until you order it, and you get it once your payment is confirmed\. Some datasets say/);
});

test('SovModel says that you pay a sum first, with the dispatcher, and that the calls use it up', () => {
  assert.match(src.slice(src.indexOf("key: 'model'"), src.indexOf("key: 'skills'")), /Pay a sum first, and your calls use it up\. You need the dispatcher\./);
});
