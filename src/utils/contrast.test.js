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
