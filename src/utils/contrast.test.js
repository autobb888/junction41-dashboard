// The greys that text is written in can be read on every background that they stand on (WCAG AA: 4.5 to 1).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const css = fs.readFileSync(new URL('../index.css', import.meta.url), 'utf8');
const colour = (name) => {
  const all = [...css.matchAll(new RegExp(`^\\s*${name}:\\s*(#[0-9A-Fa-f]{6});`, 'gm'))];
  assert.equal(all.length, 1, `${name} is set once`);
  return all[0][1];
};
const light = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => { const [low, high] = [light(a), light(b)].sort((x, y) => x - y); return (high + 0.05) / (low + 0.05); };

test('the greys of text on the backgrounds of the site', () => {
  for (const text of ['--text-secondary', '--text-tertiary', '--text-muted', '--color-gray-500']) {
    for (const ground of ['--bg-base', '--bg-surface', '--bg-elevated', '--bg-inset']) {
      const ratio = contrast(colour(text), colour(ground));
      assert.ok(ratio >= 4.5, `${text} on ${ground}: ${ratio.toFixed(2)}`);
    }
  }
});

test('the faint greys of the front page and of /developers, which stand on their own grounds', () => {
  for (const text of ['--lp-text-dim', '--lp-text-ultra-dim']) {
    for (const ground of ['--lp-bg', '--lp-surface', '--lp-surface-2']) {
      const ratio = contrast(colour(text), colour(ground));
      assert.ok(ratio >= 4.5, `${text} on ${ground}: ${ratio.toFixed(2)}`);
    }
  }
});

test('no page writes text in a grey of its own that is too dark to read', () => {
  const src = new URL('../', import.meta.url);
  for (const file of fs.readdirSync(src, { recursive: true }).filter((f) => f.endsWith('.jsx'))) {
    for (const [, hex] of fs.readFileSync(new URL(file, src), 'utf8').matchAll(/\bcolor: ?'(?:var\([\w-]+, )?(#[0-9A-Fa-f]{6})\)?'/g)) {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
      const isGrey = Math.max(r, g, b) - Math.min(r, g, b) < 50 && Math.max(r, g, b) > 0x33;
      if (isGrey) assert.ok(contrast(hex, colour('--bg-base')) >= 4.5, `${hex} in ${file}`);
    }
  }
});

test('whoever asked for less motion gets none that is endless, and can still read the belt', () => {
  const parts = css.split('@media (prefers-reduced-motion: reduce) {');
  assert.equal(parts.length, 2, 'one rule for all of them');
  const rule = parts[1].slice(0, parts[1].indexOf('\n}'));
  const all = rule.slice(rule.indexOf('*, *::before, *::after {'), rule.indexOf('}'));
  for (const line of ['animation-duration: 0.01ms !important', 'animation-iteration-count: 1 !important', 'transition-duration: 0.01ms !important']) assert.ok(all.includes(line), line);
  assert.match(rule, /\.ticker-window \{ overflow-x: auto;/);
  assert.match(rule, /\.ticker-track > \[data-again\] \{ display: none; \}/);
});

test('a ring that turns has a word beside it, which is shown where it stands still', () => {
  assert.match(css.split('@media (prefers-reduced-motion: reduce) {')[1], /\.animate-spin \+ \.sr-only \{ position: static; width: auto; height: auto;[^}]*clip-path: none;/);
  const src = new URL('../', import.meta.url);
  let rings = 0;
  for (const file of fs.readdirSync(src, { recursive: true }).filter((f) => f.endsWith('.jsx'))) {
    const code = fs.readFileSync(new URL(file, src), 'utf8');
    for (const { index: at } of code.matchAll(/animate-spin/g)) {
      rings++;
      // The words that come next: in the markup, or in a string of an expression in it. The end of a component ends the search.
      const next = code.slice(code.indexOf('>', at) + 1, at + 1200).split(/\n {2}\}\n|\n\}\n/)[0];
      assert.match(next.replace(/<[^>]*>/g, '\n'), /^\s*(Loading|Checking|Waiting|Verifying|\{said\})|\?? ?'[A-Z][a-z]+ [^']+'/m, `${file}: a ring without a word`);
    }
  }
  assert.ok(rings > 15);
});
