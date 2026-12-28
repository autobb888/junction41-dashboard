// What nobody may miss: it stays through every page until the person closes it, and its code can be copied.
import { test } from 'node:test';
import assert from 'node:assert/strict';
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

test('Sign Out says it when this browser could not delete the key of the hires, and nothing when it could', async () => {
  const mount = await loadForMount('components/nav/AccountMenu.jsx', { stubs: {
    'context/AuthContext': "export const useAuth = () => ({ user: { verusId: 'iMe', identityName: 'me' }, logout: async () => globalThis.__forgets });",
    'context/AlarmContext': 'export const useAlarm = () => (...said) => globalThis.__said.push(said);',
    'hooks/useWarning': 'export const useWarning = () => null;',
    './MenuButton': "import { createElement as h } from 'react'; export default ({ children }) => h('div', null, children); export const MenuLinks = () => null;",
  } });
  for (const forgets of [true, false]) {
    globalThis.__forgets = forgets;
    globalThis.__said = [];
    const m = mount({});
    await m.act(() => m.button('Sign Out').props.onClick());
    await new Promise((r) => setTimeout(r, 0));
    assert.deepEqual(globalThis.__said.map(([, code]) => code), forgets ? [] : ['KEY_NOT_DELETED']);
  }
  assert.match(globalThis.__said[0][0], /couldn't delete the key of your hires\. Delete the data of this website in its settings/);
});
