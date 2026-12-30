// What the sign-in window calls the thing that waits for a scan: the button that somebody pressed, by the name it had then.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pressedBefore, watchPresses } from './lastPress.js';

const does = {};
watchPresses({ addEventListener: (what, fn, how) => { assert.deepEqual(how, { capture: true, passive: true }); does[what] = fn; } });
const button = ({ text, label = null, labels }) => ({ innerText: text, labels, getAttribute: (what) => (what === 'aria-label' ? label : null) });
const press = (at, isTrusted = true) => does.click({ isTrusted, target: { closest: (which) => { assert.match(which, /^button, /); return at; } } });

test('a button has the name that is read out, or its text, in one line', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
  const named = (at) => { press(at); return pressedBefore(Date.now()); };
  assert.equal(named(button({ text: 'Reject\n  Delivery ' })), 'Reject Delivery');
  assert.equal(named(button({ text: '✕', label: 'Delete the listing Translation' })), 'Delete the listing Translation');
  assert.equal(named(button({ text: '', labels: [{ innerText: 'Show my shop' }] })), 'Show my shop', 'a box to tick');
  assert.equal(named(button({ text: 'x'.repeat(61) })), `${'x'.repeat(59)}…`);
  for (const nameless of [button({ text: '✕' }), button({ text: '' }), button({ text: undefined }), null]) assert.equal(named(nameless), null);
});

test('only what was pressed just before a call names it, and only a person presses', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
  press(button({ text: 'Delete' }));
  const at = Date.now();
  assert.deepEqual([pressedBefore(at + 5_000), pressedBefore(at + 5_001), pressedBefore(at - 1)], ['Delete', null, null]);
  press(button({ text: 'Save' }), false);
  assert.equal(pressedBefore(at), 'Delete');
  does.keydown({ isTrusted: true }); // a command that was typed: no button stands for it
  assert.equal(pressedBefore(at), null);
});

test('something was pressed after the call had gone: that isn\'t its name', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
  press(button({ text: 'Publish' }));
  const sentAt = Date.now();
  t.mock.timers.tick(200);
  press(button({ text: 'Back' }));
  assert.equal(pressedBefore(sentAt), null);
});
