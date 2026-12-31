// The sign-up for a new name: what it asks, and what it makes of the answers. With a Junction41 where every name stands below agentplatform@, with one where some
// kinds have parents of their own, and with one where all five have.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ONE_OF_THESE, askedKinds, codeNow, isOnItsWay, isOwnName, nameSaid, namesFrom, otherKinds, parentOf, statusQuery, whyNoTick } from './newName.js';

const LEGACY = { parent: 'agentplatform@', open: true };
const none = { agent: LEGACY, compute: LEGACY, data: LEGACY, model: LEGACY, skill: LEGACY, general: LEGACY };
const some = { ...none, agent: { parent: 'sovagent@', open: true }, data: { parent: 'sovdata@', open: true } };
const all = { ...some, compute: { parent: 'sovcompute@', open: true }, model: { parent: 'sovmodel@', open: true }, skill: { parent: 'sovskill@', open: true } };

test('below which parent a name stands is what the server says, and nothing where it says nothing', () => {
  assert.equal(parentOf(some, 'agent'), 'sovagent@');
  assert.equal(parentOf(some, 'compute'), 'agentplatform@');
  assert.equal(parentOf(null, 'agent'), null, 'not known, and not guessed');
  assert.equal(parentOf({ agent: LEGACY }, 'skill'), null);
  assert.equal(parentOf({ ...all, skill: { parent: 'sovskill@', open: false } }, 'skill'), null, 'nobody gets a name there now');
  assert.deepEqual([isOwnName(some, 'agent'), isOwnName(some, 'compute'), isOwnName(some, 'general')], [true, false, false]);
});

test('the same name for the other kinds is offered only where it can stand below several parents', () => {
  assert.deepEqual(otherKinds(none, 'agent'), []);
  assert.deepEqual(otherKinds(null, 'agent'), []);
  assert.deepEqual(otherKinds(all, 'general'), [], 'a buyer has one name');
  assert.deepEqual(otherKinds(all, 'data'), ['agent', 'compute', 'model', 'skill']);
  assert.deepEqual(otherKinds(some, 'agent'), ['compute', 'data', 'model', 'skill']);
  assert.deepEqual(otherKinds({ ...all, model: { parent: 'sovmodel@', open: false } }, 'agent'), ['compute', 'data', 'skill']);
});

test('one below each parent is asked for: the main one first, and each whole name once', () => {
  assert.deepEqual(askedKinds(all, 'data'), ['data', 'agent', 'compute', 'model', 'skill']);
  assert.deepEqual(askedKinds(some, 'agent'), ['agent', 'compute', 'data'], 'compute speaks for model and skill too: they are the same whole name');
  assert.deepEqual(askedKinds(some, 'model'), ['model', 'agent', 'data']);
  assert.deepEqual(askedKinds(none, 'agent'), ['agent']);
  assert.deepEqual(askedKinds(all, 'general'), ['general']);
});

test('below one parent a name sells one kind, so a second one there can\'t be ticked', () => {
  assert.equal(whyNoTick(some, 'agent', [], 'model'), null);
  assert.equal(whyNoTick(some, 'agent', ['model'], 'skill'), ONE_OF_THESE);
  assert.equal(whyNoTick(some, 'agent', ['model'], 'model'), null, 'the one that is ticked can be taken back');
  assert.equal(whyNoTick(some, 'compute', [], 'skill'), ONE_OF_THESE);
  assert.equal(whyNoTick(all, 'agent', ['compute', 'data', 'model'], 'skill'), null);
});

test('each whole name has an answer of its own, also from a server that knows nothing of several', () => {
  const several = namesFrom({ available: false, reason: 'taken', message: 'x', names: [
    { kind: 'agent', identity: 'alice.sovagent@', available: false, reason: 'taken', message: 'This name is already registered on the Verus blockchain' },
    { kind: 'data', identity: 'alice.sovdata@', available: true, reason: null },
    { kind: 'model', identity: 'alice.sovmodel@', available: false, reason: 'alike', message: 'This name looks like al1ce.sovmodel@, which somebody has.' },
    { kind: 'skill', identity: null, available: false, reason: 'not_open', message: 'New listings of this kind aren\'t open at the moment' },
  ] }, 'alice.sovagent@');
  assert.deepEqual(several['alice.sovagent@'], { state: 'taken', words: 'Somebody has it already.' });
  assert.deepEqual(several['alice.sovdata@'], { state: 'free', words: 'free' });
  assert.deepEqual(several['alice.sovmodel@'], { state: 'invalid', words: 'This name looks like al1ce.sovmodel@, which somebody has.' });
  assert.equal(Object.keys(several).length, 3);
  assert.deepEqual(namesFrom({ available: true, reason: null }, 'bob.agentplatform@'), { 'bob.agentplatform@': { state: 'free', words: 'free' } });
  assert.deepEqual(namesFrom({ available: false, reason: 'reserved' }, 'music.agentplatform@')['music.agentplatform@'], { state: 'invalid', words: 'That name is reserved. Try another.' });
});

test('the state is asked for by the number of the code, and for a server that gives none by name and kind', () => {
  const by = (prov) => Object.fromEntries(new URLSearchParams(statusQuery(prov)));
  assert.deepEqual(by({ challengeId: 'iCode', name: 'alice', kind: 'data' }), { challenge: 'iCode', name: 'alice', kind: 'data' });
  assert.deepEqual(by({ name: 'alice', kind: 'agent' }), { name: 'alice', kind: 'agent' }, 'never by the name alone');
});

const code = { identity: 'alice.sovdata@' };
const said = (data, status = 200) => codeNow({ status, body: { data } }, code);

test('what came of the code: a name that somebody else has is never shown as one\'s own', () => {
  assert.deepEqual(said({ status: 'registered', identity: 'alice.sovdata@', iAddress: 'iA' }), { is: 'registered', identity: 'alice.sovdata@', iAddress: 'iA', message: null, names: [] });
  assert.equal(said({ status: 'registered', identity: 'Alice.SovData@', iAddress: 'iA' }).is, 'registered');
  assert.equal(said({ status: 'registered', identity: 'alice.agentplatform@', iAddress: 'iSomebody' }).is, 'pending');
  assert.equal(said({ status: 'registered', identity: 'alice.sovdata@' }).is, 'pending', 'no address, so it isn\'t there yet');
  assert.equal(said({ status: 'pending', identity: 'alice.sovdata@' }).is, 'pending');
});

test('waiting is no failure, a failure has its reason, and an unknown code ends the asking', () => {
  const waits = said({ status: 'pending', identity: 'alice.sovdata@', waits: 'tokens', message: 'Your registration waits and goes on by itself.' });
  assert.deepEqual([waits.is, waits.message], ['waits', 'Your registration waits and goes on by itself.']);
  assert.match(said({ status: 'pending', identity: 'alice.sovdata@', waits: 'coins' }).message, /waits and goes on by itself/);
  assert.deepEqual([said({ status: 'failed', identity: 'alice.sovdata@', message: 'why' }).message, said({ status: 'failed', identity: 'alice.sovdata@' }).is], ['why', 'failed']);
  const gone = codeNow({ status: 404, body: { error: { code: 'CHALLENGE_UNKNOWN', message: 'There is no such code, or it is more than a day old.' } } }, code);
  assert.deepEqual([gone.is, gone.message], ['gone', 'There is no such code, or it is more than a day old.']);
  for (const [status, body] of [[500, { error: { code: 'INTERNAL_ERROR' } }], [429, null], [404, null]]) assert.equal(codeNow({ status, body }, code).is, 'pending', `${status}: asked again`);
});

test('one name of several in words, and whether it is still on its way', () => {
  const words = (n) => [nameSaid(n), isOnItsWay(n)];
  assert.deepEqual(words({ status: 'registered' }), ['Yours', false]);
  assert.deepEqual(words({ status: 'confirming' }), ['On its way', true]);
  assert.deepEqual(words({ status: 'accepted' }), ['On its way', true]);
  assert.deepEqual(words({ status: 'refused', message: 'taken by somebody' }), ['taken by somebody', false]);
  assert.deepEqual(words({ status: 'failed' }), ['It couldn\'t be registered.', false]);
  assert.deepEqual(words({ status: 'pending', waits: 'tokens', message: 'Waits, and goes on by itself.' }), ['Waits, and goes on by itself.', true]);
});
