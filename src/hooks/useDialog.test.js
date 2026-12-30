// Tab stays in a window, wherever in it the focus is; Escape closes it.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';

const mount = await loadForMount(null, { source: `
  import { useDialog } from './hooks/useDialog.js';
  export default function Window({ onClose, shown }) {
    const ref = useDialog(onClose, shown);
    return shown === 'folded' ? (
      <div ref={ref} tabIndex={-1} aria-label="window">
        <button aria-label="first">1</button>
        <details><summary aria-label="more">More</summary><button aria-label="inside">2</button></details>
      </div>
    ) : shown !== false && (
      <div ref={ref} tabIndex={-1} aria-label="window">
        <p tabIndex={-1} aria-label="above">Above</p>
        <button aria-label="first">1</button>
        <a href="#x" aria-label="second">2</a>
        <p tabIndex={-1} aria-label="below">Below</p>
        <button aria-label="off" disabled>3</button>
        <fieldset disabled><input aria-label="off too" /></fieldset>
      </div>
    );
  }` });

let keys;
let closed;
beforeEach(() => {
  keys = []; closed = 0;
  globalThis.document = { body: { style: {} }, addEventListener: (type, fn) => { if (type === 'keydown') keys.push(fn); }, removeEventListener: (type, fn) => { keys = keys.filter((k) => k !== fn); } };
});
/** Presses a key with the focus on `label`: where the focus is then, or null when the browser does what it always does. */
function press(m, label, key) {
  let stopped = false;
  m.focusOn(m.byLabel(label));
  keys.at(-1)({ key: 'Tab', preventDefault() { stopped = true; }, ...key });
  return stopped ? m.focused().props['aria-label'] : null;
}

test('Tab goes round at both ends, also from something it does not stop at, and past what is off', () => {
  const m = mount({ onClose() {} }, { focus: true });
  const forward = Object.fromEntries(['window', 'above', 'first', 'second', 'below'].map((at) => [at, press(m, at)]));
  assert.deepEqual(forward, { window: null, above: null, first: null, second: 'first', below: 'first' });
  const back = Object.fromEntries(['window', 'above', 'first', 'second', 'below'].map((at) => [at, press(m, at, { shiftKey: true })]));
  assert.deepEqual(back, { window: 'second', above: 'second', first: 'second', second: null, below: null });
  m.unmount();
});

test('a fold-out is a stop, and what is folded away in it is none', () => {
  const m = mount({ onClose() {}, shown: 'folded' }, { focus: true });
  assert.deepEqual(['first', 'more'].map((at) => press(m, at)), [null, 'first']);
  assert.equal(press(m, 'first', { shiftKey: true }), 'more');
  m.unmount();
});

test('a key pressed in another window over this one is none of its business, but Escape closes it', () => {
  const m = mount({ onClose() { closed += 1; } }, { focus: true });
  const other = { compareDocumentPosition: () => Node.DOCUMENT_POSITION_PRECEDING };
  globalThis.document.activeElement = other;
  keys.at(-1)({ key: 'Tab', preventDefault() { assert.fail('the focus is taken from the other window'); } });
  assert.equal(globalThis.document.activeElement, other);
  keys.at(-1)({ key: 'Escape' });
  assert.equal(closed, 1);
  m.unmount();
});

test('one that is hidden takes no focus and no key, and lets the page scroll', () => {
  const m = mount({ onClose() { closed += 1; }, shown: false }, { focus: true });
  const is = () => [keys.length, m.focused()?.props['aria-label'], globalThis.document.body.style.overflow || 'scrolls'];
  assert.deepEqual(is(), [0, undefined, 'scrolls']);
  m.rerender({ shown: true });
  assert.deepEqual(is(), [1, 'window', 'hidden']);
  m.rerender({ shown: false });
  assert.deepEqual(is(), [0, undefined, 'scrolls']);
});

test('a window over another one, like the sign-in for somebody who was away: Escape closes only that one, and the one below keeps what is typed in it', () => {
  const press_ = (key) => { for (const hears of [...keys]) hears({ key, preventDefault() {} }); };
  const gone = [];
  const below = mount({ onClose() { gone.push('below'); } }, { focus: true });
  const above = mount({ onClose() { gone.push('above'); } }, { focus: true });
  press_('Escape');
  assert.deepEqual(gone, ['above']);
  above.unmount();
  assert.equal(globalThis.document.body.style.overflow, 'hidden', 'the page behind still doesn\'t scroll');
  press_('Escape');
  assert.deepEqual(gone, ['above', 'below']);
  below.unmount();
  assert.equal(globalThis.document.body.style.overflow, '');
});
