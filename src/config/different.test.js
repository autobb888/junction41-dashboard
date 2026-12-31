// "What is different here" stands on the front page, on /developers and in llms.txt, and each line has its page in the docs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DIFFERENT } from './different.js';
import { loadForRender } from '../test-utils/renderStatic.js';
import rules from '../rules/defaults.json' with { type: 'json' };

const read = (file) => fs.readFileSync(file, 'utf8');
const LINKS = { 'react-router-dom': 'export const Link = ({ children }) => children;' };
const textOf = (html) => html.replace(/&#x27;/g, "'").replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('both pages have every line, with the link that is meant for their reader', async () => {
  assert.ok(DIFFERENT.length >= 4 && DIFFERENT.length <= 6);
  for (const [page, link] of [['pages/LandingPage.jsx', 'docs'], ['pages/DevelopersPage.jsx', 'code']]) {
    const html = (await loadForRender(page, { stubs: LINKS }))({});
    const text = textOf(html);
    assert.match(text, /What is different here/);
    for (const d of DIFFERENT) {
      assert.ok(text.includes(d.title) && text.includes(d.text), `${page}: ${d.title}`);
      assert.ok(html.includes(`href="${d[link]}"`), `${page}: ${d[link]}`);
    }
  }
});

test('llms.txt has the same lines', () => {
  const part = read('public/llms.txt').split('## What is Different Here')[1].split('\n## ')[0];
  assert.equal(part.match(/^- /gm).length, DIFFERENT.length);
  for (const word of [/name is yours/, /accepts stands at their own name/, /a warning beside their name/, /work is \[sealed\]/, /The seller can say no/, /without their key/]) assert.match(part, word);
  assert.ok(part.includes(`${rules.editions.at(-1).terms.complainHours} hours to look at the work`));
});

test('every address in the docs that this website names is a page of theirs, with its place on the page', () => {
  const docs = read('public/llms-full.txt'); // a copy of all of them
  const pages = new Map(docs.split(/^--- PAGE: /m).slice(1).map((part) => [part.slice(0, part.indexOf(' ---')), part]));
  assert.ok(pages.size > 50);
  const files = fs.readdirSync('src', { recursive: true }).filter((f) => /\.jsx?$/.test(f) && !/\.test\.js$|test-utils/.test(f)).map((f) => `src/${f}`);
  const named = [...files, 'public/llms.txt', 'public/agent-index.json'].flatMap((f) => [...read(f).matchAll(/https:\/\/docs\.junction41\.io(\/[\w/#-]+)/g)].map(([, at]) => at));
  const all = new Set([...named, ...DIFFERENT.flatMap((d) => [d.docs, d.code]).map((at) => at.slice('https://docs.junction41.io'.length))]);
  assert.ok(all.size > 25);
  const slug = (title) => title.toLowerCase().replace(/`/g, '').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-');
  for (const at of all) {
    const [path, place] = at.split('#');
    const page = pages.get(`https://docs.junction41.io${path}`);
    assert.ok(page, `no page ${at}`);
    if (place) assert.ok(page.includes(`{#${place}}`) || [...page.matchAll(/^#+ (.+?)(?: \{#[^}]*\})?$/gm)].some(([, title]) => slug(title) === place), `no place ${at}`);
  }
});

test('wherever sealed hires are named, it says what one trusts on the website, and what is not sealed yet', () => {
  const texts = [DIFFERENT.find((d) => /who can read/.test(d.title)).text, read('public/llms.txt'), JSON.parse(read('public/agent-index.json')).quickFacts.whoCanRead];
  for (const text of texts) {
    assert.match(text, /A hire of a sovagent's work is (sealed|\[sealed\]\(\S+\)): Junction41 doesn't get what you write\. On (this|the) website you trust that we don't change the page that locks it\. With a dispatcher of your own you don't have to\. When you buy data, the data is sealed too\. Its order isn't yet, and renting a computer or using a model isn't either: Junction41 can read those/);
    assert.doesNotMatch(text, /it still can|makes none/);
  }
});
