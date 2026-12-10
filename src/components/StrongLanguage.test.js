// Follow-up Task 3 (owner, 12-10: "we should hide reviews with cuss words, user can expand if they want"). A review or
// statement the server marks contentWarning: 'profanity' is collapsed behind a real, keyboard-reachable "Show anyway"
// button (aria-expanded), per item; the stars, date and author stay visible, and the text is never altered.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadForMount } from '../test-utils/mountHooks.js';
import { loadForRender } from '../test-utils/renderStatic.js';

const golden = JSON.parse(fs.readFileSync('src/test-fixtures/authenticityViewGolden.json'));
const read = (p) => fs.readFileSync(p, 'utf8');
const buttons = (m) => m.hosts().filter((n) => n.type === 'button');

test('a flagged review is collapsed behind a real button; the button opens and closes it', async () => {
  const mount = await loadForMount('components/StrongLanguage.jsx');
  const m = mount({ warning: 'profanity', kind: 'review', children: 'Took my VRSC and delivered shit.' });
  assert.match(m.text(), /This review contains strong language/);
  assert.doesNotMatch(m.text(), /delivered shit/);
  const b = m.button('Show anyway');
  assert.equal(b.props.type, 'button', 'a real button: Enter and Space work, and it is in the tab order');
  assert.equal(b.props['aria-expanded'], false);
  assert.ok(b.props['aria-controls'], 'names the region it opens');
  m.click(b);
  assert.match(m.text(), /Took my VRSC and delivered shit\./, 'the text, unchanged');
  const open = m.button('Hide');
  assert.equal(open.props['aria-expanded'], true);
  const region = m.hosts().find((n) => n.props.id === open.props['aria-controls']);
  assert.ok(region, 'aria-controls points at the shown text');
  m.click(open);
  assert.doesNotMatch(m.text(), /delivered shit/);
  m.unmount();
});

test('a statement says "This statement"; no warning shows the text with no control', async () => {
  const mount = await loadForMount('components/StrongLanguage.jsx');
  const s = mount({ warning: 'profanity', kind: 'statement', children: 'x' });
  assert.match(s.text(), /This statement contains strong language/);
  s.unmount();
  for (const warning of [null, undefined]) {
    const c = mount({ warning, kind: 'review', children: 'Fast and careful.' });
    assert.equal(c.text(), 'Fast and careful.');
    assert.equal(buttons(c).length, 0);
    c.unmount();
  }
});

test('golden: the flagged statement is collapsed in the card, the others are shown, and each opens on its own', async () => {
  const view = structuredClone(golden.public.data);
  const sts = view.flags[0].statements;
  const flagged = sts.find((s) => s.contentWarning === 'profanity');
  assert.ok(flagged, 'the backend golden carries a flagged statement');
  // a second flagged item on the same card, to show expanding one leaves the other collapsed
  const second = sts.find((s) => s.format === 'v1' && s.contentWarning === null);
  second.contentWarning = 'profanity';

  const render = await loadForRender('components/AuthenticityCardView.jsx');
  const html = render({ status: { state: 'ok', view: golden.public.data }, role: 'seller' });
  assert.doesNotMatch(html, /The old flag was bullshit/);
  assert.match(html, /This statement contains strong language/);
  assert.match(html, /These were test hires before launch\./, 'a clean statement is shown');

  const mount = await loadForMount('components/AuthenticityCardView.jsx');
  const m = mount({ status: { state: 'ok', view }, role: 'seller' });
  const shows = buttons(m).filter((b) => m.textOf(b) === 'Show anyway');
  assert.equal(shows.length, 2);
  m.click(shows[0]);
  assert.match(m.text(), /The old flag was bullshit; these were test hires\./, 'the first opened, unchanged');
  assert.equal(buttons(m).filter((b) => m.textOf(b) === 'Show anyway').length, 1, 'the other stays collapsed');
  assert.ok(!m.text().includes(second.text), 'the other text is still hidden');
  m.unmount();
});

test('a flagged legacy contest is collapsed on its own', async () => {
  const view = structuredClone(golden.public.data);
  const legacy = view.flags[0].statements.find((s) => s.format === 'legacy-contest-v1');
  const c = legacy.legacyContests.find((x) => x.text);
  c.contentWarning = 'profanity';
  const render = await loadForRender('components/AuthenticityCardView.jsx');
  const html = render({ status: { state: 'ok', view }, role: 'seller' });
  assert.ok(!html.includes(c.text), 'the flagged contest text is collapsed');
  assert.match(html, /this earlier contest was signed without a statement/, 'the system note still shows');
});

test('wiring: every place that shows review text collapses it, and the stars stay outside', () => {
  const agent = read('src/pages/AgentDetailPage.jsx');
  assert.match(agent, /<StrongLanguage warning=\{review\.contentWarning\} kind="review">\s*<p[^>]*>\s*\{review\.message\}/);
  assert.ok(agent.indexOf("'★'.repeat(review.rating") < agent.indexOf('<StrongLanguage warning={review.contentWarning}'), 'stars render before, outside the collapse');
  const job = read('src/pages/JobDetailPage.jsx');
  assert.match(job, /<StrongLanguage warning=\{existingReview\.contentWarning\} kind="review">\s*<p[^>]*>\{existingReview\.message\}/);
  const inbox = read('src/pages/InboxPage.jsx');
  // fix round 1 M-1: keyed by the item, so opening one review never leaves the next one open
  assert.match(inbox, /<StrongLanguage key=\{selectedItem\.id\} warning=\{selectedItem\.contentWarning\} kind="review">/);
  assert.match(inbox, /item\.contentWarning \? 'This review contains strong language — open it to read' : `"\$\{item\.message\}"`/, 'the list preview never prints flagged text');
  const parts = read('src/components/AuthenticityParts.jsx');
  assert.match(parts, /<StrongLanguage warning=\{s\.contentWarning\} kind="statement">/);
  assert.match(parts, /<StrongLanguage warning=\{c\.contentWarning\} kind="statement">/);
  // no client-side filtering: the dashboard never decides on its own
  for (const f of ['src/pages/AgentDetailPage.jsx', 'src/pages/JobDetailPage.jsx', 'src/pages/InboxPage.jsx', 'src/components/AuthenticityParts.jsx', 'src/components/StrongLanguage.jsx']) {
    assert.doesNotMatch(read(f), /profan(e|ity)\s*(list|words)|badWords|BAD_WORDS/i, f);
  }
});
