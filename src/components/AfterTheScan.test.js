// What the sign-in window says before the scan of what it does. With the window around it: context/away.waits.test.js.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeTimers, loadForMount } from '../test-utils/mountHooks.js';

const PAGE = `
  import { createElement } from 'react';
  import AfterTheScan from './components/AfterTheScan';
  import { scanAgain, setScan } from './utils/away';
  import { watchPresses } from './utils/lastPress';
  globalThis.__press = scanAgain;
  globalThis.__watch = watchPresses;
  setScan(() => new Promise(() => {}));
  export default function Page(props) { return createElement(AfterTheScan, props); }`;
let clock, m;
afterEach(() => { m.unmount(); clock.restore(); });

test('what has no name is said without one, also when it was long ago; and who lets go of it finds the focus in the window', async () => {
  clock = installFakeTimers(Date.parse('2026-12-30T12:00:00Z'));
  let focused = 0;
  m = (await loadForMount(null, { source: PAGE }))({ isAnswered: false, onLetGo: () => { focused += 1; } });
  assert.equal(m.text(), '');
  const answers = [globalThis.__press({ isRead: false, sentAt: Date.now() })];
  assert.equal(m.text(), "After the scan, what you pressed is done. Don't do it");
  clock.advance(3 * 60_000);
  const LATE = "What was pressed here was a while ago, so the scan doesn't do it. Press it again if you still want it.";
  assert.equal(m.text(), LATE);
  answers.push(globalThis.__press({ isRead: false, sentAt: Date.now() }));
  assert.equal(m.text(), `${LATE} After the scan, what you pressed is done. Don't do it`);
  m.click(m.button("Don't do it"));
  assert.deepEqual((await Promise.all(answers)).map(({ code }) => code), ['NOT_WANTED', 'NOT_WANTED']);
  assert.deepEqual([m.text(), focused], ['', 1]);
});

test('two things that were pressed long ago: both are named', async () => {
  clock = installFakeTimers(Date.parse('2026-12-30T12:00:00Z'));
  m = (await loadForMount(null, { source: PAGE }))({ isAnswered: false, onLetGo() {} });
  let click;
  globalThis.__watch({ addEventListener(what, fn) { if (what === 'click') click = fn; } });
  for (const name of ['Accept', 'Tip']) {
    const button = { getAttribute: () => null, innerText: name };
    click({ isTrusted: true, target: { closest: () => button } });
    globalThis.__press({ isRead: false, sentAt: Date.now() });
  }
  clock.advance(3 * 60_000);
  assert.equal(m.text(), "“Accept” and “Tip” were pressed a while ago, so the scan doesn't do it. Press it again if you still want it.");
});
