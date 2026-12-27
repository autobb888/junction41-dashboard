import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatDate, formatDateTime, hasPassed, localPassed, parseDate, shortTime } from './date.js';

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

test('a date has its month in words, the day first and the clock to 24, whatever the language of the browser: "1/2/2027" can be two days', () => {
  const night = new Date(2027, 0, 2, 2, 30); // by this clock, whatever its zone
  assert.deepEqual([formatDateTime(night), formatDate(night), shortTime(night)], ['2 January 2027, 02:30', '2 January 2027', '2 Jan, 02:30']);
  assert.equal(formatDateTime(new Date(2027, 11, 31, 0, 5).toISOString()), '31 December 2027, 00:05');
  assert.equal(formatDateTime(new Date(2027, 11, 31, 23, 5).getTime()), '31 December 2027, 23:05');
  assert.deepEqual([formatDateTime('soon'), formatDate(null, '-'), shortTime('soon')], ['Unknown', '-', '']);
});

test('hasPassed: a time that has come, by this clock or another; one that cannot be read has not', () => {
  const now = Date.parse('2026-12-01T10:00:00Z');
  assert.equal(hasPassed('2026-12-01 10:00:00', now), true);
  assert.equal(hasPassed('2026-12-01T10:00:01Z', now), false);
  for (const v of [null, undefined, 'soon']) assert.equal(hasPassed(v, now), false);
  assert.equal(hasPassed('2000-01-01'), true);
  assert.equal(hasPassed('2999-01-01'), false);
});

test('localPassed: a day is over when the next one has begun here, a time when it has come here; no time is never over', () => {
  const now = new Date(2026, 11, 24, 23, 30); // by this clock, whatever its zone
  for (const [value, over] of [
    ['2026-12-23', true], ['2026-12-24', false], ['2026-12-25', false],
    ['2026-12-24T23:29', true], ['2026-12-24T23:30', true], ['2026-12-24T23:31', false], ['2026-12-25T00:10', false], ['', false],
  ]) assert.equal(localPassed(value, now), over, value);
});
