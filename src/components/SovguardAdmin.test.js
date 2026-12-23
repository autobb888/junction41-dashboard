// What the operator sees of Junction41's SovGuard for sealed hires: there or away, its outages, its signing key, its settings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadForRender } from '../test-utils/renderStatic.js';

const WARNING = "SovGuard's signing key ends on 2026-12-30 10:00 UTC, in 7 days. Then nobody takes its answers any more.";
const GUARD = {
  isSet: true, settingsProblem: null, address: 'https://guard.example/sealed', passPublicKey: 'PUBLIC', refuseAfterMinutes: 10, lookedAt: '2026-12-23T10:00:00.000Z', lastResult: 'ok',
  awaySince: null, outages: [], signingKeyEndsAt: '2027-03-01T10:00:00.000Z', signingKeyDaysLeft: 68, warning: null,
};
const render = await loadForRender('components/SovguardAdmin.jsx');
const said = (sovguard) => render({ sovguard }).replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/\s+/g, ' ');
const isRed = (html, part) => new RegExp(`status-error\\)[^<]*>[^<]*${part}`).test(html);

test('there, and not away in 30 days', () => {
  const text = said(GUARD);
  assert.match(text, /It is there\..*guard\.example.*Last looked at.*ok.*Signing key.*in 68 days.*10 min.*Not away in the last 30 days/);
  assert.doesNotMatch(text, /undefined|null|NaN|Invalid/);
});

test('away: since when, and each outage with how long, why and how many hires moved', () => {
  const outages = [
    { from: '2026-12-23T09:00:00.000Z', to: null, seconds: 3600, length: '1 h', reason: 'GUARD_TIMEOUT', hiresMoved: 0, isMoved: false },
    { from: '2026-12-20T09:00:00.000Z', to: '2026-12-20T09:01:35.000Z', seconds: 95, length: '1 min 35 s', reason: 'GUARD_KEYS', hiresMoved: 4, isMoved: true },
  ];
  const html = render({ sovguard: { ...GUARD, awaySince: outages[0].from, outages } });
  assert.ok(isRed(html, 'It has been away since'));
  assert.match(said({ ...GUARD, awaySince: outages[0].from, outages }), /Still away 1 h GUARD_TIMEOUT Not yet.*1 min 35 s GUARD_KEYS 4/);
});

test('the end of its signing key: the warning of the server, in red on the last days', () => {
  const at = (signingKeyDaysLeft) => render({ sovguard: { ...GUARD, warning: WARNING.replace('7 days', `${signingKeyDaysLeft} days`), signingKeyDaysLeft } });
  for (const days of [30, 14]) { assert.match(at(days), /signing key ends on/); assert.ok(!isRed(at(days), 'SovGuard')); }
  assert.ok(isRed(at(3), 'SovGuard'));
  assert.match(said({ ...GUARD, signingKeyDaysLeft: -1, warning: 'ended' }), /which has passed/);
  assert.match(said({ ...GUARD, signingKeyEndsAt: null, signingKeyDaysLeft: null }), /Its end is not known yet/);
});

test('what is wrong in the settings, none at all, and a server that could not read it', () => {
  assert.match(said({ ...GUARD, settingsProblem: "SOVGUARD_PASS_KEY isn't set" }), /The settings aren't right: SOVGUARD_PASS_KEY isn't set/);
  const none = said({ ...GUARD, isSet: false, settingsProblem: 'SOVGUARD_SEALED_KEYS is wrong', address: null });
  assert.match(none, /Not set up.*SOVGUARD_SEALED_KEYS is wrong/);
  assert.doesNotMatch(none, /Signing key|null/);
  assert.match(said(null), /couldn't read how it is/);
  assert.equal(render({ sovguard: undefined }), '');
});

test('the admin page has it', () => {
  assert.match(fs.readFileSync(new URL('../pages/AdminDashboard.jsx', import.meta.url), 'utf8'), /<SovguardAdmin sovguard=\{data\.sovguard\} \/>/);
});
