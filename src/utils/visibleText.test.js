// What cannot be seen in a filter is refused where it is typed and named where it is shown (stage 2A task 9, fix round 1).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { escaped, hiddenIn, shown, spaced, withoutHidden } from './visibleText.js';

const ZWSP = '​', RLO = '‮', ZWNJ = '‌', ZWJ = '‍', NBSP = ' ';

test('typed text: hidden characters are found, named once, and can be taken out', () => {
  assert.deepEqual(hiddenIn(`re${ZWSP}d${ZWSP}${RLO}`), ['U+200B', 'U+202E']);
  for (const c of ['­', '﻿', '⁠', '؜', '⁦', '\u{e0041}', '\u0000', ' ', 'ㅤ', '͏', '\ud800']) assert.equal(hiddenIn(`a${c}b`).length, 1, escape(c));
  assert.equal(withoutHidden(`re${ZWSP}d${NBSP}${RLO}shoes`), 'red shoes');
  assert.deepEqual(hiddenIn('red\ngreen'), [], 'a list has a value a line');
  assert.equal(withoutHidden(`red${ZWSP}\ngreen`), 'red\ngreen');
});

test('what some scripts and emoji are written with is not refused', () => {
  for (const text of [`می${ZWNJ}خواهم`, `क्${ZWJ}ष`, `👨${ZWJ}👩${ZWJ}👧`, '❤️', 'O’Brien', 'café', '日本']) {
    assert.deepEqual(hiddenIn(text), [], text);
    assert.equal(withoutHidden(text), text);
    assert.equal(shown(text), text, 'and it is shown as it is');
  }
});

test('spaces become one ordinary space each', () => {
  assert.equal(spaced(`pink${NBSP}lady  x\u3000\ty`), 'pink lady x y');
  assert.equal(spaced('a \n b'), 'a \n b');
});

test('shown text names what cannot be seen', () => {
  assert.equal(shown(`re${ZWSP}d`), 're[hidden U+200B]d');
  assert.equal(shown(`a${RLO}b`), 'a[hidden U+202E]b');
  assert.equal(shown(`red${ZWJ}`), 'red[hidden U+200D]', 'a joiner that joins nothing');
  assert.equal(shown('red\uFE0F'), 'red[hidden U+FE0F]');
  assert.equal(shown(`pink${NBSP}lady`), 'pink[space U+00A0]lady');
  assert.equal(shown('pink  lady'), 'pink[2 spaces]lady');
  assert.equal(shown('lock '), 'lock[space]');
  assert.equal(shown(' lock'), '[space]lock');
  assert.equal(shown(' '), '[space]');
  assert.equal(shown('north pier'), 'north pier');
  assert.equal(shown('a\tb'), 'a[hidden U+0009]b');
});

test('a quote mark in a value cannot pass for the one that ends it', () => {
  assert.equal(escaped('red’ and price at least ‘10'), 'red\\’ and price at least \\‘10');
  for (const mark of `"'\`´‘’‚“”„‹›«»′″＂＇\\`) assert.equal(escaped(mark), `\\${mark}`, mark);
  assert.equal(escaped('north pier'), 'north pier');
});

test('the blank braille cell is a hidden character: it draws nothing and is no space', () => {
  assert.deepEqual(hiddenIn('re\u2800d'), ['U+2800']);
  assert.equal(withoutHidden('re\u2800d'), 'red');
  assert.equal(shown('re\u2800d'), 're[hidden U+2800]d');
  assert.deepEqual(hiddenIn('\u2801'), [], 'the others are writing');
});
