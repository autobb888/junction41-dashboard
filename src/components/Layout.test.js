// The phone's menu belongs to the top bar that stays on the screen: opened far down a page, it opens where you are.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';

const none = 'export default function None() { return null; }';
const STUBS = {
  'react-router-dom': `
    import { createElement } from 'react';
    export function Link(p) { return createElement('a', { href: p.to, onClick: p.onClick }, p.children); }
    export function Outlet() { return null; }
    export function useLocation() { return { pathname: globalThis.__path }; }`,
  'context/AuthContext': 'export function useAuth() { return { user: globalThis.__user, isAdmin: false, requireAuth() {} }; }',
  './InfoTicker': none, './StreetSignLogo': none, './nav/AccountMenu': none, './nav/BellMenu': none,
  'hooks/useOwnsHosted': 'export function useOwnsHosted() { return false; }',
  'hooks/useServer': 'export function useServer() { return null; }',
};

let m, onKey;
beforeEach(async () => {
  globalThis.__path = '/listings';
  globalThis.__user = null;
  onKey = null;
  globalThis.window = { scrollY: 900, addEventListener() {}, removeEventListener() {} };
  globalThis.document = { body: {}, addEventListener: (type, fn) => { if (type === 'keydown') onKey = fn; }, removeEventListener() {} };
  globalThis.document.activeElement = globalThis.document.body;
  globalThis.sessionStorage = { getItem: () => 'true', setItem() {} };
  globalThis.fetch = async () => ({ ok: false, status: 404, json: async () => ({}) });
  m = null;
});
afterEach(() => m?.unmount());
async function site() {
  m = (await loadForMount('components/Layout.jsx', { stubs: STUBS }))({}, { focus: true });
  return m;
}
const menuButton = () => m.byLabel('Menu');
const bar = () => m.find((n) => /\bsticky\b/.test(n.props.className ?? ''));
const inMenu = () => m.hosts(m.find((n) => /\bnav-menu\b/.test(n.props.className ?? ''))).filter((n) => n.type === 'a').map((n) => m.textOf(n).trim());

test('it opens inside the bar that stays on the screen, no higher than the screen, and scrolls by itself', async () => {
  await site();
  assert.equal(menuButton().props['aria-expanded'], false);
  m.click(menuButton());
  assert.equal(menuButton().props['aria-expanded'], true);
  assert.deepEqual(inMenu(), ['Listings', 'Developers', 'Get Free ID', 'SovGuard']);
  const menu = m.find((n) => /\bnav-menu\b/.test(n.props.className ?? ''));
  assert.ok(m.hosts(bar()).includes(menu));
  assert.match(menu.props.className, /max-h-\[calc\(100dvh-[^\]]+\)\] overflow-y-auto/);
});

test('signed in, it holds the inbox, what you sell and your account', async () => {
  globalThis.__user = { verusId: 'iMe' };
  await site();
  m.click(menuButton());
  for (const item of ['SWAM', 'Inbox', 'Services', 'Jobs', 'Profile', 'Settings']) assert.ok(inMenu().includes(item), item);
});

test('Escape closes it and gives the focus back to its button; another page closes it', async () => {
  await site();
  m.click(menuButton());
  m.focusOn(m.hosts(bar()).find((n) => n.type === 'a' && m.textOf(n).includes('Get Free ID') && n.props.href === '/get-id'));
  m.act(() => onKey({ key: 'Escape' }));
  assert.equal(menuButton().props['aria-expanded'], false);
  assert.equal(m.focused(), menuButton());
  m.click(menuButton());
  globalThis.__path = '/get-id';
  m.rerender({});
  assert.equal(menuButton().props['aria-expanded'], false);
});
