import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fakeStorage } from '../test-utils/fakeStorage.js';
import { dropOldDraft } from './oldDraft.js';

afterEach(() => { delete globalThis.sessionStorage; });

test('a readable draft from before goes, one for a computer stays, and the site does it when it starts', () => {
  const kept = (draft) => { globalThis.sessionStorage = fakeStorage(); if (draft) sessionStorage.setItem('hire-draft', draft); dropOldDraft(); return sessionStorage.getItem('hire-draft'); };
  assert.equal(kept('{"serviceId":"s1","description":"secret"}'), null);
  assert.equal(kept('not json'), null);
  assert.equal(kept(null), null);
  const rental = '{"serviceId":"s2","serviceType":"gpu-rental","description":"x"}';
  assert.equal(kept(rental), rental);
  assert.match(fs.readFileSync(new URL('../main.jsx', import.meta.url), 'utf8'), /^dropOldDraft\(\);$/m);
});
