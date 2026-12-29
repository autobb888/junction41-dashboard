// What nobody may miss: it stays through every page until the person closes it, and its code can be copied.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CANT_FORGET } from '../hires/keep.js';
import { installFakeTimers, loadForMount } from '../test-utils/mountHooks.js';

const PAGE = `
  import { createElement } from 'react';
  import AlarmProvider from './components/Alarms';
  import { useAlarm } from './context/AlarmContext';
  function Page({ name }) { globalThis.__alarm = useAlarm(); return 'page ' + name; }
  export default ({ name }) => createElement(AlarmProvider, null, createElement(Page, { name, key: name }));`;

test('an alarm stays until it is closed, once each, with its code to copy', async () => {
  const mount = await loadForMount(null, { source: PAGE, stubs: { './CopyButton': "import { createElement } from 'react'; export default ({ text, label }) => createElement('button', { 'data-copies': text }, label);" } });
  const clock = installFakeTimers(0);
  try {
    const m = mount({ name: 'one' });
    assert.deepEqual(m.hosts().filter((n) => n.props.role === 'alert'), []);
    m.act(() => { globalThis.__alarm("Don't pay.", 'HIRE_VIEW_DIFFERS amount'); globalThis.__alarm("Don't pay.", 'HIRE_VIEW_DIFFERS amount'); globalThis.__alarm('Another request.', 'KEY_REQUEST_WRONG'); });
    clock.advance(24 * 60 * 60_000);
    m.rerender({ name: 'two' });
    const alerts = () => m.hosts().filter((n) => n.props.role === 'alert').map((n) => m.textOf(n));
    assert.equal(alerts().length, 2);
    assert.match(m.text(), /page two.*Don't pay\. ?Code: ?HIRE_VIEW_DIFFERS amount/);
    assert.match(m.hosts().find((n) => n.props['data-copies']).props['data-copies'], /^Don't pay\.\nCode: HIRE_VIEW_DIFFERS amount\n\d{4}-/);
    m.click(m.button('Close'));
    assert.deepEqual(alerts().map((t) => t.includes('Another request')), [true]);
  } finally { clock.restore(); }
});

const MENU = {
  'context/AuthContext': "export const useAuth = () => ({ user: { verusId: 'iMe', identityName: 'me' }, logout: async () => { globalThis.__left += 1; return { hasForgotten: globalThis.__forgets, isOut: globalThis.__out }; } });",
  'context/AlarmContext': 'export const useAlarm = () => (...said) => globalThis.__said.push(said);',
  'hooks/useWarning': 'export const useWarning = () => null;',
  'hires/keep': `export const unsentHere = async () => globalThis.__unsent; export const CANT_FORGET = ${JSON.stringify(CANT_FORGET)};`,
  './MenuButton': "import { createElement as h } from 'react'; export default ({ children }) => h('div', null, children); export const MenuLinks = () => null;",
};
async function signsOut({ forgets = true, isOut = true, unsent = 0, saysYes = true } = {}) {
  Object.assign(globalThis, { __forgets: forgets, __out: isOut, __said: [], __unsent: unsent, __left: 0, window: { confirm: (text) => { globalThis.__asked = text; return saysYes; } } });
  globalThis.__asked = null;
  const m = (await loadForMount('components/nav/AccountMenu.jsx', { stubs: MENU }))({});
  await m.act(() => m.button('Sign Out').props.onClick());
  await new Promise((r) => { setTimeout(r, 0); });
  delete globalThis.window;
  return { said: globalThis.__said, asked: globalThis.__asked, left: globalThis.__left };
}

test('Sign Out asks first while a message waits here to be sent, and a no keeps the person signed in', async () => {
  assert.deepEqual(await signsOut(), { said: [], asked: null, left: 1 });
  assert.deepEqual(await signsOut({ unsent: 1, saysYes: false }), { said: [], asked: "1 message of yours isn't sent yet. If you sign out now, it is gone. Sign out?", left: 0 });
  assert.deepEqual(await signsOut({ unsent: 3 }), { said: [], asked: "3 messages of yours aren't sent yet. If you sign out now, they are gone. Sign out?", left: 1 });
});

test('Sign Out says it when this browser could not delete the key of the hires, and nothing when it could', async () => {
  assert.deepEqual((await signsOut()).said, []);
  const { said: [[text, code]] } = await signsOut({ forgets: false });
  assert.equal(code, 'KEY_NOT_DELETED');
  assert.match(text, /couldn't delete the key of your hires\. Delete the data of this website in its settings/);
});

test('Sign Out says it when Junction41 did not answer, for then the person may still be signed in', async () => {
  const { said: [[text, code], ...more] } = await signsOut({ isOut: false });
  assert.deepEqual([code, more], ['NOT_SIGNED_OUT', []]);
  assert.equal(text, "Junction41 didn't answer, so you may still be signed in here. Sign out again. The key of your hires is already deleted from this browser.");
  const { said } = await signsOut({ isOut: false, forgets: false });
  assert.deepEqual(said.map((one) => one[1]), ['NOT_SIGNED_OUT', 'KEY_NOT_DELETED']);
  assert.match(said[0][0], /Sign out again\.$/, 'it never says that the key is gone when it is not');
  assert.match(said[1][0], /^This browser couldn't delete the key of your hires\./, 'nor that they are signed out');
});
