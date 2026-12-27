// A message shows text and links plainly: what belongs to the page is drawn by the page, never by a message.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadForRender } from '../../test-utils/renderStatic.js';

globalThis.window = { location: { origin: 'https://junction41.io' } };
const render = await loadForRender('components/chat/MessageText.jsx', { stubs: { './ListingCard': 'export default () => null;' } });
const draw = (content) => render({ content });
const link = (href, words) => `<a href="${href}" target="_blank" rel="noopener noreferrer nofollow" dir="auto">${words}</a>`;

test('words, lists, bold and code are drawn as they are meant', () => {
  assert.equal(draw('Two **ways**:\n\n- one\n- `two`'), '<p>Two <strong>ways</strong>:</p>\n<ul>\n<li>one</li>\n<li><code>two</code></li>\n</ul>');
  assert.equal(draw('```js\na();\n```'), '<pre><code class="language-js">a();\n</code></pre>');
  assert.equal(draw('> said'), '<blockquote>\n<p>said</p>\n</blockquote>');
});

test('a link says in words where it leads', () => {
  assert.equal(draw('[the notes](https://notes.example/a?b=1)'), `<p>${link('https://notes.example/a?b=1', 'the notes (notes.example)')}</p>`);
  assert.equal(draw('<https://notes.example/a>'), `<p>${link('https://notes.example/a', 'https://notes.example/a')}</p>`);
  assert.equal(draw('[**the** `notes`](https://notes.example/ "a title")'), `<p>${link('https://notes.example/', 'the notes (notes.example)')}</p>`);
});

test('the words of a link are no other address', () => {
  for (const words of ['https://junction41.io/jobs', 'junction41.io', 'Junction41.io: jobs', 'www.junction41', 'junction41\u3002io', 'junction41\u200B.io', 'http:\\/\\/junction41']) {
    assert.equal(draw(`[${words}](https://notes.example/a)`), `<p>${link('https://notes.example/a', 'https://notes.example/a')}</p>`, words);
  }
  assert.match(draw('[the\u202Enotes](https://notes.example/a)'), />the\[hidden U\+202E\]notes \(notes\.example\)</);
});

test('what leads nowhere on the web, or not where it says, is words and no link', () => {
  for (const to of ['/jobs/1', '#here', 'mailto:a@notes.example', 'verus://1/x', 'i5jtwbp6zymeay9llnraglgjqgdrffsau4://x', 'javascript:alert(1)', 'data:text/html,hi', 'https://junction41.io@notes.example/', 'https://a:b@notes.example/', 'https://']) {
    const html = draw(`[the notes](${to})`);
    assert.doesNotMatch(html, /<a|href/, to);
    assert.match(html, /the notes/, to);
  }
});

test('a message draws no picture and no heading', () => {
  assert.equal(draw('![a map](https://notes.example/map.png)'), `<p>${link('https://notes.example/map.png', 'a map (notes.example)')}</p>`);
  assert.equal(draw('![](https://notes.example/map.png)'), `<p>${link('https://notes.example/map.png', 'notes.example')}</p>`);
  assert.equal(draw('[![a map](https://notes.example/map.png)](https://other.example/)'), `<p>${link('https://other.example/', 'a map (other.example)')}</p>`);
  assert.equal(draw('![a map][m]\n\n[m]: data:image/png;base64,QQ'), '<p>a map</p>');
  assert.equal(draw('# One\n\n## Two\n\nThree\n=====\n\n---\n\nend').replace(/\n/g, ''), '<p>One</p><p>Two</p><p>Three</p><p>end</p>');
  assert.doesNotMatch(draw('<h1>x</h1> <img src="https://notes.example/a.png"> <b style="color:red">y</b>'), /<(h1|img|b)\b/);
});

// The same small code (version 1), as its rows would be typed: two rows in one line, or one row in each.
const HALVES = ['█▀▀▀▀▀█ ▄▀ ▄ █▀▀▀▀▀█', '█ ███ █ ▀█▄▀ █ ███ █', '█ ▀▀▀ █ █ ▄█ █ ▀▀▀ █', '▀▀▀▀▀▀▀ █ ▀ █ ▀▀▀▀▀▀▀', '█▄ ▀▄▀▀▄▀█ ▄▀ ▄█▀ ▄█', '▄▀█ ▄ ▀ █▀▄█ ▀▄ █ ▄▀', '▀ ▀▀ ▀▀ █▄ ▀█▀▄ ▄█ ▄', '█▀▀▀▀▀█ ▄ █▀▄ ▀█ ▄▀█', '█ ███ █ █▀▄ ▄█ ▀▄ █ ', '█ ▀▀▀ █ ▀▄█ ▀ ▄█▀ ▄▀', '▀▀▀▀▀▀▀ ▀ ▀▀ ▀ ▀ ▀▀ '];
const NOTE = 'A drawing in characters stood here. Messages show only words.';

test('a picture that is drawn in characters is none either', () => {
  for (const rows of [HALVES, HALVES.map((row) => row.replace(/ /g, '⬜').replace(/[^⬜]/g, '⬛')), HALVES.map((row) => `| ${row} |`)]) {
    const html = draw(`Look:\n\n\`\`\`\n${rows.join('\n')}\n\`\`\`\n\nend`);
    assert.doesNotMatch(html, /[▀▄█⬛⬜]/);
    assert.ok(html.includes(NOTE) && html.includes('<p>Look:</p>') && html.includes('<p>end</p>'), html);
  }
});

test('a chart in characters stays', () => {
  const bars = ['Jan ████████████░░░░ 12', 'Feb █████████░░░░░░░ 9', 'Mar ████ 4', 'Apr ██████ 6', 'May ███████ 7', 'Jun ██ 2', 'Jul ▁▂▃▄▅▆▇█▇▆▅▄▃▂▁', 'Aug ▁▂▃▄▅▆▇█▇▆▅▄▃▂▁'].join('\n');
  assert.ok(draw(`${'Many words before it. '.repeat(40)}\n\n\`\`\`\n${bars}\n\`\`\``).includes(bars));
});
