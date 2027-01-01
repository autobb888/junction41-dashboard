// What is bought is called what it is: rows and files are data, and a package is a skill.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isSkill, saidOf, toBuyer } from './goods.js';

test('an order or a dataset is a skill only where Junction41 says so', () => {
  assert.equal(isSkill({ kind: 'package' }), true);
  for (const of of [{ kind: 'rows' }, { kind: 'file' }, { kind: null }, {}, null, undefined]) assert.equal(isSkill(of), false);
});

test('a sentence about data is one about the skill, and nothing else in it changes', () => {
  const say = (text, kind = 'package') => saidOf({ kind }, text);
  assert.equal(say('Your data is ready. Look at the dataset again.'), 'Your skill is ready. Look at the skill again.');
  assert.equal(say('Data deleted'), 'Skill deleted');
  assert.equal(say('Your data is ready.', 'rows'), 'Your data is ready.');
  // Names, files, addresses and commands are no words about it.
  for (const text of ['data@ and tide.data@', 'data.py', 'scripts/data', 'data/rows.csv', 'data-open BUYER', 'SovData', 'databases', 'metadata']) assert.equal(say(text), text);
  for (const nothing of [null, undefined, '']) assert.equal(say(nothing), nothing);
});

test('of a sealed order Junction41 doesn\'t know which of the two it is, and then both are named, once', () => {
  const say = (text, kind = null) => saidOf({ kind }, text);
  assert.equal(say('Your data is ready. Look at the dataset again.'), 'Your data or skill is ready. Look at the dataset or skill again.');
  assert.equal(say('Data deleted'), 'Data or skill deleted');
  assert.equal(say('If the data or skill is bad'), 'If the data or skill is bad'); // Junction41 says it so by itself
  assert.equal(say('If the data or skill is bad', 'package'), 'If the skill is bad');
  assert.equal(say('If the data or skill is bad', 'rows'), 'If the data is bad');
  assert.equal(say('data@ and data.py'), 'data@ and data.py');
  assert.equal(saidOf({}, 'Your data is ready.'), 'Your data is ready.'); // an older Junction41 doesn't say it
});

test("Junction41's words for both sides say 'you' to the buyer, and nothing else in them changes", () => {
  const both = "If the buyer disputes the order and Junction41's check shows that the data isn't what was sold, the seller has 24 hours to send the right data, once. If it doesn't come, or is wrong again, the seller owes the buyer the whole price back, and can't sell until it is returned.";
  const you = "If you dispute the order and Junction41's check shows that the data isn't what was sold, the seller has 24 hours to send the right data, once. If it doesn't come, or is wrong again, the seller owes you the whole price back, and can't sell until it is returned.";
  assert.equal(toBuyer({ kind: 'rows' }, both), you);
  assert.equal(toBuyer({ kind: 'package' }, both), you.replaceAll('data', 'skill'));
  assert.equal(toBuyer({ kind: null }, both), you.replaceAll('data', 'data or skill'));
  for (const text of ["the buyer's words", 'Bad data is sent again.', undefined]) assert.equal(toBuyer({}, text), text);
});
