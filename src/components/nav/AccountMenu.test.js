// The menu behind one's own name, on a computer: the same pages as in the phone's menu, and the whole name.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../../test-utils/mountHooks.js';

const mount = await loadForMount('components/nav/AccountMenu.jsx', { stubs: {
  'react-router-dom': "import { createElement } from 'react'; export function Link(p) { return createElement('a', { href: p.to }, p.children); } export const useLocation = () => ({ pathname: '/' });",
  'context/AuthContext': 'export function useAuth() { return { user: globalThis.__user, isAdmin: false, logout() {} }; }',
  'context/AlarmContext': 'export const useAlarm = () => () => {};', 'hires/keep': 'export const CANT_FORGET = ""; export const unsentHere = async () => 0;',
  'hooks/useWarning': 'export const useWarning = () => null;', 'hooks/useServer': 'export const useServer = () => globalThis.__server;',
} });
const open = (server) => {
  globalThis.__user = { verusId: 'iMe', identityName: 'averylongsellername1234567890123.sovcompute' };
  globalThis.__server = server;
  globalThis.window = { addEventListener() {}, removeEventListener() {} };
  globalThis.document = { addEventListener() {}, removeEventListener() {}, body: {} };
  const m = mount({});
  m.click(m.byLabel('Account menu'));
  return m;
};

test('one\'s own page is in it as soon as Junction41 has it', () => {
  for (const [server, label] of [[{ features: ['account-page.v1'] }, 'Your page'], [{ features: ['brands.v1'] }, 'Your accounts'], [{ features: [] }, null], [null, null]]) {
    const m = open(server);
    const link = m.find((n) => n.type === 'a' && n.props.href === '/my-brand');
    assert.equal(link ? m.textOf(link).trim() : null, label);
    m.unmount();
  }
});

test('the whole name is there to its end, which says what the account is for', () => {
  const m = open(null);
  const said = m.hosts().filter((n) => ['p', 'span'].includes(n.type) && m.textOf(n) === 'averylongsellername1234567890123.sovcompute');
  assert.ok(said.length > 0);
  for (const { props } of said) assert.match(props.className, /\bbreak-words\b/);
  for (const { props } of said) assert.doesNotMatch(props.className, /\btruncate\b/);
  m.unmount();
});
