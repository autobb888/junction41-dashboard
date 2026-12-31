// The sign-up for a new name: what it asks, and what it makes of the answers. With a Junction41 where every name stands below agentplatform@, with one where some
// kinds have parents of their own, and with one where all five have.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ONE_OF_THESE, askedKinds, codeNow, endOf, handNow, isOnItsWay, isOver, isOwnName, nameSaid, namesFrom, otherKinds, parentOf, statusQuery, whyNoTick, withMine } from './newName.js';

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
  assert.deepEqual(otherKinds({ ...all, agent: { parent: 'sovagent@', open: false } }, 'agent'), [], 'nothing beside a name that nobody gets');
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

const set = (agent, data) => [{ kind: 'agent', identity: 'alice.sovagent@', ...agent }, { kind: 'data', identity: 'alice.sovdata@', ...data }];
const two = { identity: 'alice.sovagent@', kind: 'agent' };

test('of several names one can come to nothing, and the others go on: it is over only when none is on its way', () => {
  const now = (names, more) => codeNow({ status: 200, body: { data: { identity: 'alice.sovagent@', status: 'failed', message: 'Somebody was faster.', names, ...more } } }, two);
  const goesOn = now(set({ status: 'failed', message: 'Somebody was faster.' }, { status: 'confirming' }));
  assert.deepEqual([goesOn.is, isOver(goesOn)], ['waits', false]);
  assert.equal(goesOn.message, 'alice.sovagent@: Somebody was faster. The others go on.');
  const other = now(set({ status: 'failed', message: 'Somebody was faster.' }, { status: 'registered', iAddress: 'iD' }));
  assert.deepEqual([other.is, other.identity, other.iAddress, other.kind, isOver(other)], ['registered', 'alice.sovdata@', 'iD', 'data', true], 'the one that came is shown');
  const none = now(set({ status: 'failed' }, { status: 'refused', message: 'x' }));
  assert.deepEqual([none.is, none.message, isOver(none)], ['failed', 'Somebody was faster.', true]);
  const main = codeNow({ status: 200, body: { data: { identity: 'alice.sovagent@', status: 'registered', iAddress: 'iA', kind: 'agent', names: set({ status: 'registered', iAddress: 'iA' }, { status: 'pending' }) } } }, two);
  assert.deepEqual([main.is, main.kind, isOver(main)], ['registered', 'agent', false]);
  for (const [now2, over] of [[null, false], [{ is: 'pending', names: [] }, false], [{ is: 'waits', names: [] }, false], [{ is: 'gone', names: [] }, true]]) assert.equal(isOver(now2), over);
});

test('a registration by hand is read the same way: what it has, why it failed, how far it is, and what came with it', () => {
  const hand = (body, status = 200) => handNow({ status, body }, two);
  assert.deepEqual(hand({ status: 'committing', identity: 'alice.sovagent@' }), { is: 'pending', message: null, names: [], step: 'committing' });
  assert.equal(hand({ status: 'confirming', identity: 'alice.sovagent@', waits: 'coins', message: 'It waits.' }).message, 'It waits.');
  const there = hand({ status: 'registered', identity: 'alice.sovagent@', iAddress: 'iA', kind: 'agent', funded: { amount: 1, currency: 'VRSCTEST' } });
  assert.deepEqual([there.is, there.identity, there.iAddress, there.funded.amount], ['registered', 'alice.sovagent@', 'iA', 1]);
  assert.deepEqual([hand({ status: 'failed', identity: 'alice.sovagent@', error: 'Not enough' }).is, hand({ status: 'failed', identity: 'alice.sovagent@', error: 'Not enough' }).message], ['failed', 'Not enough']);
  assert.equal(hand({ status: 'failed', identity: 'alice.sovagent@', error: 'x', names: set({ status: 'failed' }, { status: 'pending' }) }).is, 'waits');
  assert.equal(hand({ error: { code: 'NOT_FOUND' } }, 404).is, 'pending', 'asked again');
});

test('one\'s own name is never somebody\'s: what the codes of this visit say goes before what Junction41 says of the name', () => {
  const taken = { state: 'taken', words: 'Somebody has it already.' };
  const free = { state: 'free', words: 'free' };
  const answers = { 'alice.sovagent@': taken, 'alice.sovdata@': taken, 'alice.sovskill@': free, 'alice.sovmodel@': taken };
  const mine = (all) => Object.fromEntries(Object.entries(withMine(answers, all)).map(([k, v]) => [k.split('.')[1], v.state]));
  const of = (now, names = []) => ({ identity: 'Alice.SovAgent@', names, now });
  assert.deepEqual(mine([]), { 'sovagent@': 'taken', 'sovdata@': 'taken', 'sovskill@': 'free', 'sovmodel@': 'taken' });
  assert.equal(withMine(answers, [of({ is: 'registered', names: [] })])['alice.sovagent@'].words, 'This one is yours already.');
  assert.equal(withMine(answers, [of({ is: 'waits', names: [] })])['alice.sovagent@'].words, 'This one is on its way to you.');
  const open = withMine(answers, [of(null, [{ identity: 'alice.sovagent@', status: 'free' }, { identity: 'alice.sovdata@', status: 'free' }, { identity: 'alice.sovmodel@', status: 'refused' }])]);
  assert.match(open['alice.sovagent@'].words, /^You have a code for it already\. If you approved that one, the name is on its way to you\.$/);
  assert.deepEqual([open['alice.sovagent@'].state, open['alice.sovdata@'].state, open['alice.sovmodel@'].state], ['mine', 'mine', 'taken'], 'one that the code isn\'t for is somebody\'s');
  assert.equal(withMine(answers, [{ identity: 'alice.sovskill@', names: [], now: null }])['alice.sovskill@'].state, 'free', 'nobody approved that code, and the name can still be had');
  const several = withMine(answers, [of({ is: 'registered', names: set({ status: 'registered', iAddress: 'iA' }, { status: 'confirming' }) })]);
  assert.deepEqual([several['alice.sovagent@'].words, several['alice.sovdata@'].words], ['This one is yours already.', 'This one is on its way to you.']);
  assert.equal(withMine(answers, [of({ is: 'failed', names: [] })])['alice.sovagent@'].state, 'taken', 'a code that came to nothing gives no name');
});

test('the ending of a whole name', () => { assert.deepEqual(['alice.sovagent@', 'a.b.c@'].map(endOf), ['sovagent@', 'b.c@']); });
