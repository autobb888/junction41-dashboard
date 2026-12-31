import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadModule } from '../test-utils/loadModule.js';

const { factsOf, languageName, sellersSovguard } = await loadModule('utils/offerFacts.js');
const NOTHING = { pause: null, redoHours: null, tokens: null, speaks: [], buyerSovguard: null, machine: null, limits: null, sovguard: null, extensionPercent: null };
const work = (says) => ({ serviceType: 'agent', says: says && { ...NOTHING, ...says } });

test('languages in words, and one that no browser knows as it was written', () => {
  assert.equal(languageName('de'), 'German');
  assert.equal(languageName('pt-BR'), 'Brazilian Portuguese');
  assert.equal(languageName('qqx'), 'qqx');
  assert.equal(languageName('not a language'), 'not a language');
  assert.deepEqual(factsOf(work({ speaks: ['en', 'pt-BR'] })), ['Speaks English and Brazilian Portuguese.']);
});

test('the computer, as far as the seller says it, and that it is their word', () => {
  const compute = (machine) => factsOf({ serviceType: 'gpu-rental', says: { ...NOTHING, machine } });
  assert.deepEqual(compute({ gpu: 'RTX 4090', count: 2, vramGb: 24, cpu: 'EPYC 7443', cores: 16, ramGb: 64, diskGb: 500, region: 'DE' }),
    ['The computer, as the seller says it: 2 × RTX 4090 with 24 GB each, EPYC 7443, 16 cores, 64 GB of memory, 500 GB of disk, in Germany.']);
  assert.deepEqual(compute({ gpu: 'RTX 4090', vramGb: 24 }), ['The computer, as the seller says it: RTX 4090 with 24 GB.']);
  assert.deepEqual(compute({ cores: 1 }), ['The computer, as the seller says it: 1 core.']);
  assert.deepEqual(compute(null), []);
  assert.deepEqual(compute({}), []);
});

test('a model says its limits, or that none are promised, also in the older form of a listing', () => {
  const NONE = "The listing says nothing about limits: how many calls it takes isn't promised.";
  const model = (more) => factsOf({ serviceType: 'api-endpoint', ...more });
  assert.deepEqual(model({ says: { ...NOTHING, limits: { requestsPerMinute: 60, atOnce: 2 } } }), ['Limits: 60 calls a minute, 2 calls at once.']);
  assert.deepEqual(model({ says: NOTHING, rateLimits: { requestsPerMinute: 60 } }), [NONE]); // an offer counts, and nothing beside it
  assert.deepEqual(model({ says: null, rateLimits: { requestsPerMinute: 60, tokensPerMinute: 1000 } }), ['Limits: 60 calls a minute, 1,000 tokens a minute.']);
  assert.deepEqual(model({ rateLimits: null }), [NONE]);
  assert.deepEqual(model({ rateLimits: { requestsPerMinute: 0, tokensPerMinute: 'many' } }), [NONE]);
});

test('nothing is said of what a listing leaves out, and no limits of what has none', () => {
  assert.deepEqual(factsOf(work({})), []);
  assert.deepEqual(factsOf(work(null)), []);
  assert.deepEqual(factsOf({ serviceType: 'agent' }), []);
});

test("a SovGuard of the seller's own is their word, not a check of Junction41's", () => {
  assert.match(sellersSovguard(work({ sovguard: 'own' })), /^The seller says .* Junction41 can't see whether it does\.$/);
  for (const sovguard of [null, 'none', 'junction41']) assert.equal(sellersSovguard(work({ sovguard })), null);
  assert.equal(sellersSovguard({}), null);
});
