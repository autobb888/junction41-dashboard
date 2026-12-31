// Finding website-10: a time that somebody picks is one of their own clock: the deadline of a hire, and the end of the
// applications for a bounty, which the server reads in its own zone unless it comes with one.
import { afterEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadForMount } from '../test-utils/mountHooks.js';
import { localDay } from '../utils/date.js';

const ZONE = process.env.TZ;
afterEach(() => { mock.timers.reset(); if (ZONE === undefined) delete process.env.TZ; else process.env.TZ = ZONE; });
const flush = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r)); };
const USER = "const user = { identityName: 'me', verusId: 'iMe' }; export function useAuth() { return { user }; }";
const TOAST = 'export function useToast() { return () => {}; }';

test('the first day to choose for a hire\'s deadline is today, as it is there', () => {
  assert.match(fs.readFileSync('src/components/hires/SealedHire.jsx', 'utf8'), /type="date" min=\{localDay\(\)\}/);
  for (const [zone, now, today] of [
    ['Australia/Sydney', '2026-12-24T22:00:00Z', '2026-12-25'], // 09:00 on the 25th
    ['America/New_York', '2026-12-25T01:00:00Z', '2026-12-24'], // 20:00 on the 24th
    ['America/New_York', '2026-12-25T04:30:00Z', '2026-12-24'], // 23:30 on the 24th
  ]) {
    process.env.TZ = zone;
    mock.timers.enable({ apis: ['Date'], now: new Date(now) });
    const day = localDay();
    mock.timers.reset();
    assert.equal(day, today, `${zone} ${now}`);
  }
});

test('the end of the applications for a bounty goes out with its zone, from the desktop and for the phone', async () => {
  process.env.TZ = 'America/New_York';
  const sent = [];
  globalThis.window = { location: { origin: 'http://x' } };
  globalThis.document = { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible', body: { style: {} } };
  globalThis.fetch = async (url, init) => {
    if (init?.body) sent.push(JSON.parse(init.body));
    return new Response(JSON.stringify({ data: [] }));
  };
  const mount = await loadForMount('components/PostBountyModal.jsx', {
    stubs: { 'context/AuthContext': USER, './Toast': TOAST, './SignCopyButtons': 'export default function S() { return null; }', './ActionPhoneSign': "export default function A(p) { globalThis.__phone = p; return 'PHONE'; }" },
  });
  const m = mount({ isOpen: true, onClose() {}, onSuccess() {} });
  await flush();
  const field = (id) => m.find((n) => n.props?.id === id);
  m.change(field('bounty-title'), 'Logo');
  m.change(field('bounty-description'), 'A logo');
  m.change(field('bounty-amount'), '5');
  m.change(field('bounty-app-deadline'), '2026-12-24T18:00');
  m.click(m.button('Verus Mobile'));
  assert.equal(globalThis.__phone.payload.bounty.applicationDeadline, '2026-12-24T23:00:00.000Z');
  m.change(field('bounty-signature'), 'AWsig');
  m.act(() => m.find((n) => n.type === 'form').props.onSubmit({ preventDefault() {} }));
  await flush();
  assert.equal(sent.at(-1).applicationDeadline, '2026-12-24T23:00:00.000Z');
  m.change(field('bounty-app-deadline'), '');
  assert.equal(globalThis.__phone.payload.bounty.applicationDeadline, undefined);
  m.unmount();
});
