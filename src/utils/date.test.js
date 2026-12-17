import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hasPassed, parseDate } from './date.js';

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

test('hasPassed: a time that has come, by this clock or another; one that cannot be read has not', () => {
  const now = Date.parse('2026-12-01T10:00:00Z');
  assert.equal(hasPassed('2026-12-01 10:00:00', now), true);
  assert.equal(hasPassed('2026-12-01T10:00:01Z', now), false);
  for (const v of [null, undefined, 'soon']) assert.equal(hasPassed(v, now), false);
  assert.equal(hasPassed('2000-01-01'), true);
  assert.equal(hasPassed('2999-01-01'), false);
});
