// Hire duration (J41 2026-12-06 plan, Task 3): the dashboard's copy of the backend's
// sessionMinutesFromTurnaround (src/utils/session-length.ts). The golden vectors below are the
// plan's list, copied verbatim; the backend and the dispatcher pin the same list, so the three agree.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  sessionMinutesFromTurnaround, sessionLengthError, hireSessionMinutes, formatSessionMinutes,
  SESSION_LENGTH_REQUIRED_MESSAGE, SESSION_MIN_MINUTES, SESSION_MAX_MINUTES, SESSION_ENDED_MESSAGE,
  pickerTurnaround, pickerHint, pickerFromTurnaround, PICKER_HINTS,
  sessionLineText, formatLocalTime,
  sessionLineShowing, legacyTurnaround, unsetLengthNote, UNSET_LENGTH_NOTE, listingTurnaroundText, showSessionDuration,
} from './sessionLength.js';

// Golden vectors (`turnaround` → session minutes), verbatim from the plan.
const GOLDEN = [
  ['1 hour', 60], ['4 hours', 240], ['90 minutes', 90], ['30 minutes', 60], ['1h', 60], ['24h', 1440],
  ['45m', 60], ['2 days', 2880], ['2d', 2880], ['1 day', 1440], [' 3 HOURS ', 180], ['8 days', 10080],
  ['0 hours', null], ['fast', null], ['', null], [null, null], ['1.5 hours', null], ['1-2 days', null],
];

for (const [input, want] of GOLDEN) {
  test(`golden: ${JSON.stringify(input)} → ${want}`, () => {
    assert.equal(sessionMinutesFromTurnaround(input), want);
  });
}

test('clamped to [60, 10080]', () => {
  assert.equal(SESSION_MIN_MINUTES, 60);
  assert.equal(SESSION_MAX_MINUTES, 10080);
  assert.equal(sessionMinutesFromTurnaround('1m'), 60);
  assert.equal(sessionMinutesFromTurnaround('59 minutes'), 60);
  assert.equal(sessionMinutesFromTurnaround('61 minutes'), 61);
  assert.equal(sessionMinutesFromTurnaround('7 days'), 10080);
  assert.equal(sessionMinutesFromTurnaround('10081m'), 10080);
});

test('the backend grammar: one optional space, ASCII digits, case-insensitive, nothing else', () => {
  assert.equal(sessionMinutesFromTurnaround('2  hours'), null, 'two spaces');
  assert.equal(sessionMinutesFromTurnaround('2 Hrs'), null);
  assert.equal(sessionMinutesFromTurnaround('2 weeks'), null);
  assert.equal(sessionMinutesFromTurnaround('-2 hours'), null);
  assert.equal(sessionMinutesFromTurnaround('+2 hours'), null);
  assert.equal(sessionMinutesFromTurnaround('2 hours later'), null);
  assert.equal(sessionMinutesFromTurnaround('٢ hours'), null, 'non-ASCII digits');
  assert.equal(sessionMinutesFromTurnaround('instant'), null);
  assert.equal(sessionMinutesFromTurnaround('2H'), 120);
  assert.equal(sessionMinutesFromTurnaround('2 MINUTE'), 60);
  assert.equal(sessionMinutesFromTurnaround('3 day'), 4320);
  assert.equal(sessionMinutesFromTurnaround('\t2h\n'), 120, 'JS trim()');
  assert.equal(sessionMinutesFromTurnaround(120), null, 'a non-string is not a turnaround');
  assert.equal(sessionMinutesFromTurnaround(undefined), null);
  assert.equal(sessionMinutesFromTurnaround(['2h']), null, 'an array is not a turnaround, even one that stringifies to one');
  assert.equal(sessionMinutesFromTurnaround({ toString: () => '2h' }), null);
  assert.equal(sessionMinutesFromTurnaround('00 hours'), null, 'N >= 1');
  assert.equal(sessionMinutesFromTurnaround('01h'), 60);
});

test('sessionLengthError: agent and dataset listings need a readable length, with the backend message', () => {
  assert.equal(SESSION_LENGTH_REQUIRED_MESSAGE, 'Set how long a hire lasts, for example "1 hour" or "24h".');
  assert.equal(sessionLengthError({ turnaround: '1h' }), null);
  assert.deepEqual(sessionLengthError({ serviceType: 'agent', turnaround: 'fast' }), { code: 'SESSION_LENGTH_REQUIRED', message: SESSION_LENGTH_REQUIRED_MESSAGE });
  assert.ok(sessionLengthError({ turnaround: 'instant' }), 'no type is an agent listing');
  assert.ok(sessionLengthError({ serviceType: 'dataset', turnaround: '' }));
  assert.ok(sessionLengthError({ service_type: 'dataset', turnaround: null }));
  assert.equal(sessionLengthError({ serviceType: 'gpu-rental', turnaround: 'fast' }), null, 'a rental keeps its own period rule');
  assert.equal(sessionLengthError({ serviceType: 'api-endpoint', turnaround: '' }), null);
  // The type resolves with `??`, as the backend's: an empty type is a type, exempt there.
  assert.equal(sessionLengthError({ service_type: '', turnaround: 'fast' }), null);
  assert.notEqual(sessionLengthError({ service_type: null, serviceType: 'agent', turnaround: 'fast' }), null);
});

test('hireSessionMinutes: the listing length, 60 when unreadable, null for a rental or metered access', () => {
  assert.equal(hireSessionMinutes({ serviceType: 'agent', turnaround: '4 hours' }), 240);
  assert.equal(hireSessionMinutes({ turnaround: 'fast' }), 60);
  assert.equal(hireSessionMinutes({ serviceType: 'dataset' }), 60);
  assert.equal(hireSessionMinutes(null), 60, 'no listing: an agent hire');
  assert.equal(hireSessionMinutes({ serviceType: 'gpu-rental', turnaround: '1 hour' }), null);
  assert.equal(hireSessionMinutes({ serviceType: 'api-endpoint', turnaround: '1 hour' }), null);
});

test('formatSessionMinutes: whole hours as N hour(s), anything else as N minutes', () => {
  assert.equal(formatSessionMinutes(60), '1 hour');
  assert.equal(formatSessionMinutes(240), '4 hours');
  assert.equal(formatSessionMinutes(90), '90 minutes');
  assert.equal(formatSessionMinutes(2880), '48 hours');
  assert.equal(formatSessionMinutes(10080), '168 hours');
  assert.equal(formatSessionMinutes(61), '61 minutes');
});

test('picker writes canonical N minutes / N hours / N days, singular for 1', () => {
  assert.equal(pickerTurnaround('1', 'hours'), '1 hour');
  assert.equal(pickerTurnaround('4', 'hours'), '4 hours');
  assert.equal(pickerTurnaround('90', 'minutes'), '90 minutes');
  assert.equal(pickerTurnaround('1', 'days'), '1 day');
  assert.equal(pickerTurnaround('7', 'days'), '7 days');
  assert.equal(pickerTurnaround(24, 'hours'), '24 hours');
  // Every value the picker writes reads back as the minutes it shows.
  for (const [n, u, min] of [['1', 'hours', 60], ['90', 'minutes', 90], ['2', 'days', 2880], ['168', 'hours', 10080]]) {
    assert.equal(sessionMinutesFromTurnaround(pickerTurnaround(n, u)), min);
  }
});

test('picker refuses below 1 hour and above 7 days, with an inline hint (stricter than the clamp)', () => {
  assert.equal(PICKER_HINTS.tooShort, 'A hire lasts at least 1 hour.');
  assert.equal(PICKER_HINTS.tooLong, 'A hire lasts at most 7 days.');
  assert.equal(pickerTurnaround('59', 'minutes'), null);
  assert.equal(pickerHint('59', 'minutes'), PICKER_HINTS.tooShort);
  assert.equal(pickerTurnaround('60', 'minutes'), '60 minutes');
  assert.equal(pickerHint('60', 'minutes'), null);
  assert.equal(pickerTurnaround('7', 'days'), '7 days');
  assert.equal(pickerHint('7', 'days'), null);
  assert.equal(pickerTurnaround('8', 'days'), null);
  assert.equal(pickerHint('8', 'days'), PICKER_HINTS.tooLong);
  assert.equal(pickerTurnaround('169', 'hours'), null);
  assert.equal(pickerHint('169', 'hours'), PICKER_HINTS.tooLong);
  assert.equal(pickerTurnaround('10080', 'minutes'), '10080 minutes');
  assert.equal(pickerTurnaround('10081', 'minutes'), null);
});

test('picker: an empty, zero, fractional or unknown-unit entry writes nothing and shows no bound hint', () => {
  for (const [n, u] of [['', 'hours'], ['0', 'hours'], ['1.5', 'hours'], ['-1', 'hours'], ['abc', 'hours'], ['2', 'weeks'], [null, 'hours']]) {
    assert.equal(pickerTurnaround(n, u), null, JSON.stringify([n, u]));
  }
  assert.equal(pickerHint('', 'hours'), null, 'empty: no hint (save is refused with the backend message)');
  assert.equal(pickerHint('0', 'hours'), PICKER_HINTS.tooShort, 'a zero length is below 1 hour');
  assert.equal(PICKER_HINTS.whole, 'Enter a whole number.');
  assert.equal(pickerHint('1.5', 'hours'), PICKER_HINTS.whole);
  assert.equal(pickerHint('abc', 'hours'), PICKER_HINTS.whole);
});

test('editing reads the current turnaround through the parser; unreadable loads empty', () => {
  assert.deepEqual(pickerFromTurnaround('1h'), { amount: '1', unit: 'hours' });
  assert.deepEqual(pickerFromTurnaround('24h'), { amount: '24', unit: 'hours' });
  assert.deepEqual(pickerFromTurnaround('4 hours'), { amount: '4', unit: 'hours' });
  assert.deepEqual(pickerFromTurnaround('90 minutes'), { amount: '90', unit: 'minutes' });
  assert.deepEqual(pickerFromTurnaround('2d'), { amount: '2', unit: 'days' });
  assert.deepEqual(pickerFromTurnaround(' 3 HOURS '), { amount: '3', unit: 'hours' });
  // The clamped length the hire really gets, in the seller's unit when it divides evenly.
  assert.deepEqual(pickerFromTurnaround('30 minutes'), { amount: '60', unit: 'minutes' });
  assert.deepEqual(pickerFromTurnaround('8 days'), { amount: '7', unit: 'days' });
  assert.deepEqual(pickerFromTurnaround('200h'), { amount: '168', unit: 'hours' });
  for (const v of ['fast', '', null, undefined, '1.5 hours', '1-2 days']) {
    assert.deepEqual(pickerFromTurnaround(v), { amount: '', unit: 'hours' }, JSON.stringify(v));
  }
  // What loads saves back unchanged in length.
  for (const v of ['1h', '24h', '90 minutes', '2d', '8 days']) {
    const p = pickerFromTurnaround(v);
    assert.equal(sessionMinutesFromTurnaround(pickerTurnaround(p.amount, p.unit)), sessionMinutesFromTurnaround(v), v);
  }
});

// ── The job page's session line ────────────────────────────────────────────────────────────────
const END = '2026-12-08T12:00:00.000Z';
const GRACE = '2026-12-08T12:10:00.000Z';
const t = (iso) => new Date(iso).getTime();
const open = (session) => ({ status: 'in_progress', session });

test('session line: "Session ends at" while open, "wrapping up" after endsAt', () => {
  const s = { minutes: 240, startedAt: '2026-12-08T08:00:00.000Z', endsAt: END, graceEndsAt: GRACE };
  assert.equal(sessionLineText(open(s), t(END) - 1), `Session ends at ${formatLocalTime(END)}`);
  assert.equal(sessionLineText(open(s), t(END)), `The seller is wrapping up. Closes at ${formatLocalTime(GRACE)}`);
  // Fix round 1 (M2): from graceEndsAt on, no past time. The close is due.
  assert.equal(sessionLineText(open(s), t(GRACE) - 1), `The seller is wrapping up. Closes at ${formatLocalTime(GRACE)}`);
  // Final fix wave (lane C M10): past graceEndsAt, "Closing shortly." for both parties.
  assert.equal(sessionLineText(open(s), t(GRACE)), 'Closing shortly.');
  assert.equal(sessionLineText(open(s), t(GRACE) + 60_000), 'Closing shortly.');
});

// Final fix wave (lane C M10): the seller is the one wrapping up, so in the grace the seller is
// told to deliver. Before the end and past the grace both parties read the same line.
test('session line, seller: "Deliver now. Closes at" in the grace; the same as the buyer otherwise', () => {
  const s = { minutes: 240, startedAt: '2026-12-08T08:00:00.000Z', endsAt: END, graceEndsAt: GRACE };
  const seller = { seller: true };
  assert.equal(sessionLineText(open(s), t(END) - 1, seller), `Session ends at ${formatLocalTime(END)}`);
  assert.equal(sessionLineText(open(s), t(END), seller), `Deliver now. Closes at ${formatLocalTime(GRACE)}`);
  assert.equal(sessionLineText(open(s), t(GRACE) - 1, seller), `Deliver now. Closes at ${formatLocalTime(GRACE)}`);
  assert.equal(sessionLineText(open(s), t(GRACE), seller), 'Closing shortly.');
  // the buyer's grace line is unchanged
  assert.equal(sessionLineText(open(s), t(END), { seller: false }), `The seller is wrapping up. Closes at ${formatLocalTime(GRACE)}`);
  assert.equal(sessionLineText(open({ minutes: 240, startedAt: null, endsAt: null, graceEndsAt: null }), t(END), seller), 'Session length: 4 hours');
});

test('session line: the length with no time until the backend stamps endsAt', () => {
  assert.equal(sessionLineText(open({ minutes: 240, startedAt: null, endsAt: null, graceEndsAt: null }), t(END)), 'Session length: 4 hours');
  assert.equal(sessionLineText(open({ minutes: 90, startedAt: null, endsAt: null, graceEndsAt: null }), t(END)), 'Session length: 90 minutes');
});

test('session line: nothing without a session, or once the job is not in_progress', () => {
  const s = { minutes: 60, startedAt: null, endsAt: END, graceEndsAt: GRACE };
  assert.equal(sessionLineText(open(null), t(END)), null);
  assert.equal(sessionLineText({ status: 'in_progress' }, t(END)), null);
  for (const status of ['requested', 'accepted', 'paused', 'delivered', 'completed', 'disputed', 'rework']) {
    assert.equal(sessionLineText({ status, session: s }, t(END) - 1), null, status);
  }
  assert.equal(sessionLineText(null, t(END)), null);
});

test('session line: a missing graceEndsAt is endsAt + 10 minutes', () => {
  assert.equal(sessionLineText(open({ minutes: 60, startedAt: null, endsAt: END, graceEndsAt: null }), t(END) + 1),
    `The seller is wrapping up. Closes at ${formatLocalTime(GRACE)}`);
});

test('the clock-closed delivery message is the backend constant', () => {
  assert.equal(SESSION_ENDED_MESSAGE, 'Session ended at its listed length.');
});

// Final fix wave (lane C I1): the job page and the chat bar say the session ended only while the
// job is delivered; once confirmed or disputed, the usual status texts take over.
test('clockClosed: a delivered job the clock closed; nothing else', async () => {
  const { clockClosed } = await import('./sessionLength.js');
  const s = { minutes: 60, startedAt: 't', endsAt: END, graceEndsAt: GRACE };
  assert.equal(clockClosed({ status: 'delivered', session: { ...s, closedByClock: true } }), true);
  assert.equal(clockClosed({ status: 'delivered', session: { ...s, closedByClock: false } }), false);
  assert.equal(clockClosed({ status: 'delivered', session: s }), false, 'an older backend');
  for (const status of ['completed', 'disputed', 'in_progress', 'rework']) {
    assert.equal(clockClosed({ status, session: { ...s, closedByClock: true } }), false, status);
  }
  assert.equal(clockClosed({ status: 'delivered', session: null }), false);
  assert.equal(clockClosed(null), false);
});

test('sessionLengthLabel: the listing line HireModal and AgentDetailPage show', async () => {
  const { sessionLengthLabel } = await import('./sessionLength.js');
  assert.equal(sessionLengthLabel({ turnaround: '4 hours' }), 'Session length: 4 hours');
  assert.equal(sessionLengthLabel({ serviceType: 'agent', turnaround: 'fast' }), 'Session length: 1 hour');
  assert.equal(sessionLengthLabel({ serviceType: 'dataset', turnaround: '90m' }), 'Session length: 90 minutes');
  assert.equal(sessionLengthLabel({ serviceType: 'gpu-rental', turnaround: '1 hour' }), null);
  assert.equal(sessionLengthLabel({ serviceType: 'api-endpoint' }), null);
});

// ── Fix round 1 ────────────────────────────────────────────────────────────────────────────────
test('session line shows for in_progress, and for accepted once the clock started (a free hire)', () => {
  const started = { minutes: 60, startedAt: '2026-12-08T11:00:00.000Z', endsAt: END, graceEndsAt: GRACE };
  const unstarted = { minutes: 60, startedAt: null, endsAt: null, graceEndsAt: null };
  assert.equal(sessionLineShowing({ status: 'in_progress', session: unstarted }), true);
  assert.equal(sessionLineShowing({ status: 'accepted', session: started }), true);
  assert.equal(sessionLineShowing({ status: 'accepted', session: unstarted }), false, 'a paid hire waiting for its payment');
  assert.equal(sessionLineShowing({ status: 'in_progress', session: null }), false);
  for (const status of ['requested', 'paused', 'delivered', 'completed', 'disputed', 'rework']) {
    assert.equal(sessionLineShowing({ status, session: started }), false, status);
  }
  assert.equal(sessionLineShowing(null), false);
  // The text follows the same rule.
  assert.equal(sessionLineText({ status: 'accepted', session: started }, t(END) - 1), `Session ends at ${formatLocalTime(END)}`);
  assert.equal(sessionLineText({ status: 'accepted', session: started }, t(GRACE)), 'Closing shortly.');
  assert.equal(sessionLineText({ status: 'accepted', session: unstarted }, t(END)), null);
});

test('a stored turnaround the parser cannot read is named in the picker hint', () => {
  assert.equal(legacyTurnaround('fast'), 'fast');
  assert.equal(legacyTurnaround('1-2 days'), '1-2 days');
  for (const v of ['1h', '24h', '', '   ', null, undefined, 42]) assert.equal(legacyTurnaround(v), '', JSON.stringify(v));
  assert.equal(pickerHint('', 'hours', 'fast'), '"fast" can\'t be read as a length. Set one to save.');
  assert.equal(pickerHint('  ', 'hours', 'fast'), '"fast" can\'t be read as a length. Set one to save.');
  assert.equal(pickerHint('4', 'hours', 'fast'), null, 'a length typed in replaces it');
  assert.equal(pickerHint('30', 'minutes', 'fast'), PICKER_HINTS.tooShort);
  assert.equal(pickerHint('', 'hours', ''), null);
  assert.equal(pickerHint('', 'hours'), null);
});

test('a listing card says a legacy agent or dataset listing hires for 1 hour until a length is set', () => {
  assert.equal(UNSET_LENGTH_NOTE, 'Hires last 1 hour until you set a length.');
  assert.equal(unsetLengthNote({ serviceType: 'agent', turnaround: 'fast' }), UNSET_LENGTH_NOTE);
  assert.equal(unsetLengthNote({ serviceType: 'dataset', turnaround: null }), UNSET_LENGTH_NOTE);
  assert.equal(unsetLengthNote({ turnaround: '' }), UNSET_LENGTH_NOTE);
  assert.equal(unsetLengthNote({ serviceType: 'agent', turnaround: '4 hours' }), null);
  assert.equal(unsetLengthNote({ serviceType: 'api-endpoint', turnaround: null }), null);
  assert.equal(unsetLengthNote({ serviceType: 'gpu-rental', turnaround: 'fast' }), null);
});

test('the raw turnaround shows only for a listing without a session line (rental, API)', () => {
  assert.equal(listingTurnaroundText({ serviceType: 'agent', turnaround: '4 hours' }), null);
  assert.equal(listingTurnaroundText({ turnaround: 'fast' }), null);
  assert.equal(listingTurnaroundText({ serviceType: 'dataset', turnaround: '1 day' }), null);
  assert.equal(listingTurnaroundText({ serviceType: 'gpu-rental', turnaround: '2 hours' }), '2 hours');
  assert.equal(listingTurnaroundText({ serviceType: 'api-endpoint', turnaround: 'real-time' }), 'real-time');
  assert.equal(listingTurnaroundText({ serviceType: 'api-endpoint', turnaround: null }), null);
});

test('the on-chain Session Limits duration row hides where the session clock governs', () => {
  assert.equal(showSessionDuration({ serviceType: 'agent', turnaround: '4 hours', sessionParams: { duration: 3600 } }), false);
  assert.equal(showSessionDuration({ turnaround: null, sessionParams: { duration: 3600 } }), false);
  assert.equal(showSessionDuration({ serviceType: 'gpu-rental', turnaround: '2 hours', sessionParams: { duration: 3600 } }), true);
  assert.equal(showSessionDuration({ serviceType: 'api-endpoint', sessionParams: { duration: 0 } }), true);
  assert.equal(showSessionDuration({ serviceType: 'api-endpoint', sessionParams: {} }), false);
  assert.equal(showSessionDuration({ serviceType: 'api-endpoint' }), false);
});
