// Every button that copies: big enough for a finger, and with a name for whoever doesn't see it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadForRender } from '../test-utils/renderStatic.js';

const render = await loadForRender('components/CopyButton.jsx');
const icon = await loadForRender('components/CopyIcon.jsx');

test('it is 24 px at least in every look', () => {
  for (const variant of ['dark', 'icon', 'pill', undefined]) assert.match(render({ text: 'x', variant, name: 'Copy it' }), /class="[^"]*(min-h-6 min-w-6|w-6 h-6|px-3 py-1\.5)/, String(variant));
});

test('one that is only a picture says what it copies', () => {
  const html = icon({ text: 'x', name: 'Copy the i-address' });
  assert.match(html, /aria-label="Copy the i-address"/);
  assert.match(html, /<svg[^>]*aria-hidden="true"/);
  for (const file of fs.readdirSync('src', { recursive: true }).filter((f) => f.endsWith('.jsx'))) {
    for (const [use] of fs.readFileSync(`src/${file}`, 'utf8').matchAll(/<CopyIcon\b[^>]*>/g)) assert.match(use, / name=/, file);
  }
});

test('no page has a copy button of its own', () => {
  for (const file of fs.readdirSync('src', { recursive: true }).filter((f) => f.endsWith('.jsx') && f !== 'components/CopyButton.jsx')) {
    assert.doesNotMatch(fs.readFileSync(`src/${file}`, 'utf8'), /function CopyButton/, file);
  }
});
