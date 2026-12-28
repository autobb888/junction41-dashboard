// Every button that copies: big enough for a finger, and with a name for whoever doesn't see it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadForMount } from '../test-utils/mountHooks.js';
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

test('it says so when nothing was copied, and says Copied only when something was', async (t) => {
  const real = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  t.after(() => { if (real) Object.defineProperty(globalThis, 'navigator', real); delete globalThis.document; });
  const press = async (navigator, doc) => {
    Object.defineProperty(globalThis, 'navigator', { value: navigator, configurable: true });
    globalThis.document = doc;
    const m = (await loadForMount('components/CopyIcon.jsx'))({ text: 'iMaria', name: 'Copy the i-address' });
    m.click(m.find((n) => n.type === 'button'));
    for (let i = 0; i < 6; i++) await new Promise((r) => { setTimeout(r, 0); });
    const button = m.find((n) => n.type === 'button');
    const said = [m.textOf(button).trim(), button.props['aria-label']];
    m.unmount();
    return said;
  };
  const refuses = { clipboard: { writeText: async () => { throw new Error('NotAllowed'); } } };
  const field = { style: {}, select() {} };
  const page = (isDone) => ({ createElement: () => field, body: { appendChild() {}, removeChild() {} }, execCommand: () => isDone });
  const written = [];
  assert.deepEqual(await press({ clipboard: { writeText: async (x) => { written.push(x); } } }, page(false)), ['', 'Copied']);
  assert.deepEqual(written, ['iMaria']);
  assert.deepEqual(await press(refuses, page(true)), ['', 'Copied'], 'the older way worked');
  for (const doc of [page(false), {}]) assert.deepEqual(await press(refuses, doc), ['Copy it by hand', 'Copy it by hand']);
  assert.deepEqual(await press({}, page(false)), ['Copy it by hand', 'Copy it by hand'], 'a browser without a clipboard');
});

test('whatever copies does it the same way, so none of them is silent', () => {
  for (const file of fs.readdirSync('src', { recursive: true }).filter((f) => /\.jsx?$/.test(f) && !f.endsWith('.test.js') && f !== 'hooks/useCopy.js')) {
    assert.doesNotMatch(fs.readFileSync(`src/${file}`, 'utf8'), /navigator\.clipboard|execCommand/, file);
  }
});

test('an address that is cut on a sovagent\'s page is whole for somebody who marks it by hand', () => {
  assert.doesNotMatch(fs.readFileSync('src/pages/AgentDetailPage.jsx', 'utf8'), /\.slice\(0, \d+\)\}\.\.\./);
});
