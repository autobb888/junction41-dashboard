import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leftText, parseDate } from './date.js';

const iso = (v) => parseDate(v)?.toISOString() ?? null;

test('parseDate: a time with no zone is UTC; one with a zone is left alone', () => {
  assert.equal(iso('2026-12-01 10:00:00'), '2026-12-01T10:00:00.000Z');
  assert.equal(iso('2026-12-01T10:00:00Z'), '2026-12-01T10:00:00.000Z');
  assert.equal(iso('2026-12-01T12:00:00+02:00'), '2026-12-01T10:00:00.000Z');
});

test("parseDate: Postgres's two-digit zone", () => {
  assert.equal(iso('2026-12-01 10:00:00.5+00'), '2026-12-01T10:00:00.500Z');
  assert.equal(iso('2026-12-01 12:00:00+02'), '2026-12-01T10:00:00.000Z');
});

test('parseDate: a bare date is not read as having a zone', () => {
  assert.equal(iso('2026-12-01'), '2026-12-01T00:00:00.000Z');
});

test('parseDate: nothing readable is null', () => {
  for (const v of [null, undefined, '', 'soon']) assert.equal(parseDate(v), null);
});

test('leftText: the time that is left, in whole minutes, and in hours when there are many', () => {
  const now = Date.parse('2026-12-01T10:00:00Z');
  const left = (minutes) => leftText(new Date(now + minutes * 60_000).toISOString(), now);
  assert.equal(left(40), '40 minutes');
  assert.equal(left(39.9), '39 minutes');
  assert.equal(left(1.5), '1 minute');
  assert.equal(left(0.5), 'less than a minute');
  assert.equal(left(119), '119 minutes');
  assert.equal(left(120), '2 hours');
  assert.equal(left(23.9 * 60), '23 hours');
  for (const over of [0, -1]) assert.equal(left(over), null);
  assert.equal(leftText(null, now), null);
  assert.equal(leftText('soon', now), null);
});
