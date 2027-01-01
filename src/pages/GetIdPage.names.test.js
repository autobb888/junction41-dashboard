// The sign-up with whole names, mounted against a stand-in that answers as the server's routes do (its src/api/routes/onboard-provision.ts and onboard.ts):
// today's, one where no kind has a parent of its own, and those where some or all have.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { fakeStorage } from '../test-utils/fakeStorage.js';
import { loadForMount } from '../test-utils/mountHooks.js';

const none = 'export default function Stub() { return null; }';
const STUBS = {
  'react-router-dom': "import { createElement } from 'react'; export function Link(p) { return createElement('a', { href: p.to }, p.children); }",
  'context/AuthContext': 'export function useAuth() { return { setShowAuthModal() {} }; }',
  '/CopyButton': none,
  '/SignCopyButtons': none,
};
const mount = await loadForMount('pages/GetIdPage.jsx', { stubs: STUBS });

const SELLERS = ['agent', 'compute', 'data', 'model', 'skill'];
const OLD = 'agentplatform@';
const SAME_PARENT = `Names for this kind still stand below ${OLD}, and there this name sells`;

/** `moved`: the kinds with a parent of their own (more of them move with `move`). `says`: other parents that GET /v1/version tells of, for ever. `features`: what else it can do. `isToday`: the server from before, which knows no number of a code and no `kinds`. `taken`: whole name → reason and sentence. */
function server({ moved = [], says = null, isToday = false, taken = {}, closed = [], features = [], status = () => ({ status: 'pending' }) } = {}) {
  const parent = (kind) => (moved.includes(kind) ? `sov${kind}@` : OLD);
  const asked = [];
  const codes = {}; // number → what it was asked for
  let numbers = 0;
  const answer = (code, body) => ({ ok: code < 400, status: code, json: async () => body, headers: { get: () => null } });
  const seen = (name, kind) => { const identity = `${name}.${parent(kind)}`; const no = taken[identity]; return { kind, identity, available: !no, reason: no?.reason ?? null, ...(no && { message: no.message }) }; };
  const parts = (kinds) => {
    const [free, refused] = [[], []];
    for (const kind of kinds) {
      if (free.some((k) => parent(k) === parent(kind))) refused.push({ kind, identity: null, status: 'refused', code: 'ONE_NAME_ONE_KIND', message: `${SAME_PARENT} ${free.find((k) => parent(k) === parent(kind))} already: one name sells one kind.` });
      else free.push(kind);
    }
    return { free, refused };
  };
  const namesFor = (name, kinds) => {
    const { free, refused } = parts(kinds.filter((kind) => !closed.includes(kind)));
    refused.push(...kinds.filter((kind) => closed.includes(kind)).map((kind) => ({ kind, identity: null, status: 'refused', code: 'KIND_NOT_OPEN', message: 'Nobody gets a name for this kind now.' })));
    return [...free.map((kind) => { const { available, message, identity } = seen(name, kind); return available ? { kind, identity, status: 'free' } : { kind, identity, status: 'refused', code: 'X', message }; }), ...refused];
  };
  globalThis.fetch = async (url, init = {}) => {
    const { pathname, searchParams } = new URL(String(url), 'http://x');
    const q = Object.fromEntries(searchParams);
    const body = init.body ? JSON.parse(init.body) : null;
    asked.push({ path: pathname, q, body });
    const kinds = isToday ? undefined : body?.kinds ?? q.kinds?.split(',');
    if (pathname === '/v1/version') {
      return answer(200, { features, hosting: { kinds: Object.fromEntries([...SELLERS, 'general'].map((kind) => [kind, { parent: says?.[kind] ?? parent(kind), open: !closed.includes(kind) }])) } });
    }
    if (pathname.endsWith('/provision/available')) {
      const all = (kinds ?? [q.kind]).map((kind) => seen(q.name, kind));
      const { available, reason, message, kind } = all[0];
      return answer(200, { data: { name: q.name, available, reason, kind, ...(message && !isToday && { message }), ...(kinds && { names: all }) } });
    }
    if (pathname.endsWith('/provision/genreq')) {
      const main = (kinds ?? [q.kind]).find((kind) => !closed.includes(kind));
      if (!main) return answer(503, { error: { code: 'KIND_NOT_OPEN', message: 'Nobody gets a name for this kind now.' } });
      const challengeId = `iCode${numbers++ || ''}`;
      codes[challengeId] = { identity: `${q.name}.${parent(main)}`, kind: main };
      return answer(200, { data: {
        identity: `${q.name}.${parent(main)}`, deeplink: 'verus://x', qrDataUrl: `data:image/png;base64,${challengeId}`, kind: main,
        ...(!isToday && { challengeId, expiresAt: new Date(Date.now() + 600_000).toISOString() }), ...(kinds && { names: namesFor(q.name, kinds) }),
      } });
    }
    if (pathname.endsWith('/provision/status')) {
      if (!isToday && !q.challenge && !q.kind && moved.length) return answer(400, { error: { code: 'MISSING_KIND', message: 'x' } });
      const said = status(q);
      return said.error ? answer(404, said) : answer(200, { data: { ...(codes[q.challenge] ?? { identity: `${q.name}.${parent(q.kind)}`, kind: q.kind }), ...said } });
    }
    if (pathname === '/v1/onboard') {
      const main = (kinds ?? [body.kind]).find((kind) => !closed.includes(kind));
      const names = kinds && { names: namesFor(body.name, kinds) };
      return body.signature
        ? answer(202, { status: 'accepted', onboardId: 'reg-1', kind: main, identity: `${body.name}.${parent(main)}`, ...names })
        : answer(200, { status: 'challenge', challenge: 'sign me', token: 't', kind: main, identity: `${body.name}.${parent(main)}`, parent: parent(main), ...names });
    }
    if (pathname.startsWith('/v1/onboard/status/')) return answer(200, { identity: `alice.${parent('agent')}`, kind: 'agent', ...status({ hand: pathname.split('/').at(-1) }) });
    return answer(404, {});
  };
  return { asked, move: (...kinds) => { moved = [...moved, ...kinds]; }, close: (...kinds) => { closed = [...closed, ...kinds]; }, of: (part) => asked.filter(({ path }) => path.endsWith(part)) };
}

let mounted;
const realTimeout = globalThis.setTimeout;
beforeEach(() => {
  mounted = [];
  globalThis.window = { location: { origin: 'http://x', href: 'http://x/' }, scrollTo() {} };
  globalThis.sessionStorage = fakeStorage();
  globalThis.document = { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible' };
  // The page asks every 5 seconds, and waits 0.4 seconds before it asks about a name.
  globalThis.setTimeout = (fn, ms, ...rest) => realTimeout(fn, ms >= 400 ? 1 : ms, ...rest);
});
afterEach(() => { globalThis.setTimeout = realTimeout; for (const m of mounted) if (m.mounted) m.unmount(); });
const settle = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => { realTimeout(r, 3); }); };

async function nameStep(kind, name = 'alice') {
  const m = mount({});
  mounted.push(m);
  await settle();
  m.click(m.button('My test wallet is ready →'));
  if (kind) m.click(m.button(kind));
  if (name) m.change(m.find((n) => n.type === 'input' && n.props.placeholder === 'yourname'), name);
  await settle();
  return m;
}
const go = async (m) => { m.act(() => m.find((n) => n.type === 'form').props.onSubmit({ preventDefault() {} })); await settle(); };
const ticks = (m) => m.hosts().filter((n) => n.props.type === 'checkbox');
const lines = (m) => m.hosts().filter((n) => n.type === 'label' && n.props.className?.includes('items-start')).map((n) => m.textOf(n).replace(/\s+/g, ' ').trim());
const cont = (m) => m.button('Continue →').props.disabled;

test('with today\'s Junction41: every kind is there, skills too, the names stand below its one parent, and the state is asked for by name and kind', async () => {
  const j41 = server({ isToday: true, status: () => ({ status: 'registered', iAddress: 'iAlice' }) });
  const m = await nameStep('SovSkills');
  assert.match(m.text(), /Your identity will be alice\.agentplatform@/);
  assert.match(m.text(), /alice\.agentplatform@ is available/);
  assert.equal(ticks(m).length, 0, 'one parent: nothing to take beside it');
  assert.deepEqual(j41.of('/available').at(-1).q, { name: 'alice', kind: 'skill' });
  await go(m);
  assert.deepEqual(j41.of('/genreq')[0].q, { name: 'alice', kind: 'skill', format: 'json' });
  assert.deepEqual(j41.of('/provision/status')[0].q, { name: 'alice', kind: 'skill' });
  assert.match(m.text(), /Your Identity is Ready!/);
  assert.match(m.text(), /Identity alice\.agentplatform@ Kind SovSkills/);
});

test('with a new Junction41 where no kind has moved yet: the same, and by the number of the code', async () => {
  const j41 = server({ status: () => ({ status: 'registered', iAddress: 'iAlice' }) });
  const m = await nameStep('SovData');
  assert.equal(ticks(m).length, 0);
  assert.doesNotMatch(m.text(), /can't be changed later/);
  await go(m);
  assert.deepEqual(j41.of('/provision/status')[0].q, { challenge: 'iCode', name: 'alice', kind: 'data' });
  assert.match(m.text(), /Identity alice\.agentplatform@ Kind SovData/);
});

test('where the kind has a parent of its own the whole name says so before the code, beside it and after it', async () => {
  server({ moved: SELLERS, status: () => ({ status: 'registered', iAddress: 'iAlice' }) });
  const m = await nameStep('SovData');
  assert.match(m.text(), /Your identity will be alice\.sovdata@/);
  assert.match(m.text(), /The ending of this one, \. ?sovdata@ ?, says that it is there to sell data ?\. That can't be changed later\./);
  assert.doesNotMatch(m.text(), /agentplatform@/);
  globalThis.setTimeout = realTimeout; // the page doesn't ask yet
  await go(m);
  assert.match(m.text(), /Junction41 registers alice\.sovdata@ for you, free\. It is for SovData/);
  // Verus Mobile offers the VerusIDs it has beside the new one, and doesn't fill the name in.
  assert.match(m.text(), /tap Request VerusID ?\. Don't choose a VerusID you already have/);
  assert.match(m.text(), /leaves the name empty\. Type alice there, exactly like this/);
  assert.match(m.text(), /Look at the name on your phone before you approve\./);
  assert.doesNotMatch(m.text(), /Your phone shows|don't approve/, 'nothing is claimed about what stands on the phone');
});

test('a buyer\'s name stands where it always stood, and has no others beside it', async () => {
  const j41 = server({ moved: SELLERS });
  const m = await nameStep('j41General');
  assert.match(m.text(), /Your identity will be alice\.agentplatform@/);
  assert.match(m.text(), /For somebody who only hires\. To sell, choose what you sell\./);
  assert.equal(ticks(m).length, 0);
  await go(m);
  assert.deepEqual(j41.of('/genreq')[0].q, { name: 'alice', kind: 'general', format: 'json' });
});

test('the name on all five: a tick for each, and each whole name has its own answer', async () => {
  const j41 = server({ moved: SELLERS, taken: {
    'alice.sovdata@': { reason: 'taken', message: 'This name is already registered on the Verus blockchain' },
    'alice.sovmodel@': { reason: 'alike', message: 'This name looks like al-ice.sovmodel@, which somebody has. Choose one that differs by more than a hyphen, or a digit in place of a letter.' },
  } });
  const m = await nameStep('SovAgents');
  assert.deepEqual(j41.of('/available').at(-1).q, { name: 'alice', kind: 'agent', kinds: 'agent,compute,data,model,skill' });
  const [compute, data, model, skill] = lines(m);
  assert.equal(compute, 'SovCompute alice.sovcompute@ free');
  assert.equal(data, 'SovData alice.sovdata@ Somebody has it already.');
  assert.match(model, /^SovModel alice\.sovmodel@ This name looks like al-ice\.sovmodel@, which somebody has\./);
  assert.equal(skill, 'SovSkills alice.sovskill@ free');
  assert.deepEqual(ticks(m).map((t) => t.props.disabled), [false, true, true, false]);
  assert.ok(ticks(m).every((t) => t.props.checked === false), 'nobody gets more than they ask for');

  for (const at of [0, 3]) m.act(() => ticks(m)[at].props.onChange({}));
  await go(m);
  assert.deepEqual(j41.of('/genreq')[0].q, { name: 'alice', kind: 'agent', kinds: 'agent,compute,skill', format: 'json' });
});

test('beside the code stands what the phone doesn\'t show, and what the approval isn\'t for; after it how far each is', async () => {
  let turn = 0;
  const names = (other) => [{ kind: 'agent', identity: 'alice.sovagent@', status: 'registered', iAddress: 'iA' }, other, { kind: 'data', identity: 'alice.sovdata@', status: 'refused', code: 'NAME_TAKEN', message: 'Somebody was faster.' }];
  const j41 = server({ moved: SELLERS, features: ['brands.v1'], status: () => {
    turn++;
    if (turn === 1) return { status: 'pending' };
    return { status: 'registered', iAddress: 'iA', names: names({ kind: 'skill', identity: 'alice.sovskill@', status: turn < 4 ? 'confirming' : 'registered', ...(turn >= 4 && { iAddress: 'iS' }) }) };
  } });
  const m = await nameStep('SovAgents');
  for (const at of [1, 3]) m.act(() => ticks(m)[at].props.onChange({}));
  // Taken by somebody else between the tick and the code.
  const before = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const res = await before(url, init);
    if (!String(url).includes('/genreq')) return res;
    const body = await res.json();
    body.data.names = body.data.names.map((n) => (n.kind === 'data' ? { ...n, status: 'refused', message: 'Somebody was faster.' } : n));
    return { ...res, json: async () => body };
  };
  const real = globalThis.setTimeout;
  globalThis.setTimeout = realTimeout;
  await go(m);
  assert.match(m.text(), /The same approval also registers these for you\. Your phone doesn't show them: alice\.sovskill@/);
  assert.match(m.text(), /Not these: alice\.sovdata@ : Somebody was faster\./);
  globalThis.setTimeout = real;
  const m2 = await again();
  await settle();
  assert.match(m2.text(), /All your names alice\.sovagent@ : Yours alice\.sovskill@ : Yours alice\.sovdata@ : Somebody was faster\./);
  const asked = j41.of('/provision/status').length;
  assert.equal(asked, 4, 'asked until the last one was there, and then no more');
  assert.match(m2.text(), /Nobody sees that they belong together, and each has its own stars/);
  assert.ok(m2.find((n) => n.type === 'a' && n.props.href === '/my-brand'));
});

test('where only some kinds have moved, one of those that share a parent can be ticked, and the page says why not the next', async () => {
  const j41 = server({ moved: ['agent', 'data'] });
  const m = await nameStep('SovAgents');
  assert.deepEqual(j41.of('/available').at(-1).q.kinds, 'agent,compute,data', 'each whole name once');
  assert.deepEqual(lines(m).map((l) => l.split(' ')[1]), ['alice.agentplatform@', 'alice.sovdata@', 'alice.agentplatform@', 'alice.agentplatform@']);
  m.act(() => ticks(m)[2].props.onChange({}));
  assert.deepEqual(ticks(m).map((t) => t.props.disabled), [true, false, false, true]);
  assert.match(lines(m)[3], /One name sells one kind\.$/);
  await go(m);
  assert.equal(j41.of('/genreq')[0].q.kinds, 'agent,model');
});

test('a tick for a name that is taken meanwhile isn\'t sent, and one for the kind that is now the main one isn\'t sent twice', async () => {
  const j41 = server({ moved: SELLERS, taken: { 'bob.sovdata@': { reason: 'taken' } } });
  const m = await nameStep('SovAgents');
  for (const at of [0, 1]) m.act(() => ticks(m)[at].props.onChange({})); // compute, data
  m.change(m.find((n) => n.type === 'input' && n.props.placeholder === 'yourname'), 'bob');
  m.click(m.button('SovCompute'));
  await settle();
  await go(m);
  assert.deepEqual(j41.of('/genreq')[0].q, { name: 'bob', kind: 'compute', format: 'json' });
});

test('a name that is taken, or looks like one that is, says so with the whole name, and nobody can go on', async () => {
  server({ moved: ['agent'], taken: { 'alice.sovagent@': { reason: 'alike', message: 'This name looks like al1ce.sovagent@, which somebody has.' } } });
  const m = await nameStep('SovAgents');
  assert.match(m.text(), /✗ alice\.sovagent@ : This name looks like al1ce\.sovagent@, which somebody has\./);
  assert.equal(cont(m), true);
});

test('a kind that is closed can\'t be chosen', async () => {
  server({ moved: SELLERS, closed: ['model'] });
  const m = await nameStep(null, '');
  assert.equal(m.button('SovModel').props.disabled, true);
  assert.match(m.textOf(m.button('SovModel')), /not open/);
  assert.equal(m.button('SovSkills').props.disabled, false);
});

test('without an answer about the parents the page names none and lets nobody go on, until it is asked again', async () => {
  const j41 = server({ moved: ['agent'] });
  const works = globalThis.fetch;
  globalThis.fetch = async (url) => { if (String(url).includes('/v1/version')) throw new Error('away'); return works(url); };
  const m = await nameStep(null, 'alice');
  assert.match(m.text(), /this page can't say what your whole name would be/);
  assert.doesNotMatch(m.text(), /alice\.|agentplatform@/);
  assert.equal(cont(m), true);
  await go(m);
  assert.equal(j41.of('/genreq').length, 0);
  globalThis.fetch = works;
  m.click(m.button('Try again'));
  await settle();
  assert.match(m.text(), /alice\.sovagent@ is available/);
  assert.equal(cont(m), false);
});

test('Junction41 has nothing left to pay with: the page says that it waits and goes on, and keeps asking', async () => {
  let turn = 0;
  server({ moved: ['agent'], status: () => (++turn < 3 ? { status: 'pending', waits: 'tokens', message: 'Your registration waits and goes on by itself.' } : { status: 'registered', iAddress: 'iA' }) });
  const m = await nameStep('SovAgents');
  const seen = [];
  const draw = m.render.bind(m);
  m.render = () => { draw(); if (m.tree) seen.push(m.text()); };
  await go(m);
  await settle();
  assert.ok(seen.some((text) => /Your registration waits and goes on by itself\./.test(text)));
  assert.match(m.text(), /Your Identity is Ready!/);
});

test('a code that came to nothing says why, stops asking, and a new one can be made', async () => {
  for (const [said, words] of [
    [{ status: 'failed', message: 'This name is already registered on the Verus blockchain' }, /already registered on the Verus blockchain/],
    [{ error: { code: 'CHALLENGE_UNKNOWN', message: 'There is no such code, or it is more than a day old.' } }, /There is no such code, or it is more than a day old\./],
  ]) {
    globalThis.sessionStorage = fakeStorage();
    const j41 = server({ moved: ['agent'], status: () => said });
    const m = await nameStep('SovAgents');
    await go(m);
    assert.match(m.text(), words);
    assert.doesNotMatch(m.text(), /Waiting for approval|the name comes all the same/, 'nothing comes of it');
    assert.equal(j41.of('/provision/status').length, 1);
    m.click(m.button('Make a new code'));
    await settle();
    assert.equal(j41.of('/genreq').length, 2);
  }
  globalThis.sessionStorage = fakeStorage();
  server({ moved: ['agent'] });
  const m = await nameStep('SovAgents');
  await go(m);
  assert.match(m.text(), /the name comes all the same/);
});

test('an answer about another whole name is never shown as one\'s own', async () => {
  server({ moved: ['agent'], status: () => ({ status: 'registered', identity: 'alice.agentplatform@', iAddress: 'iSomebody' }) });
  const m = await nameStep('SovAgents');
  await go(m);
  assert.doesNotMatch(m.text(), /iSomebody|Your Identity is Ready/);
  assert.match(m.text(), /Waiting for approval/);
});

test('by hand: the whole name stands before the signature, a set is asked for and signed as one, and it waits without an end', async () => {
  let turn = 0;
  const j41 = server({ moved: SELLERS, status: () => {
    turn++;
    if (turn < 40) return { status: 'confirming', ...(turn > 20 && { waits: 'coins', message: 'It waits and goes on by itself.' }) };
    return { status: 'registered', identity: 'alice.sovagent@', iAddress: 'iA', names: [{ kind: 'agent', identity: 'alice.sovagent@', status: 'registered' }, { kind: 'data', identity: 'alice.sovdata@', status: 'registered' }] };
  } });
  const m = await nameStep('SovAgents');
  m.act(() => ticks(m)[1].props.onChange({}));
  await go(m);
  m.click(m.button('Can\'t scan? Use CLI / Desktop →'));
  assert.match(m.text(), /link it to your new alice\.sovagent@ identity/);
  m.change(m.find((n) => n.type === 'input' && n.props.placeholder === 'RYourAddressHere...'), `R${'a'.repeat(33)}`);
  await go(m);
  assert.match(m.text(), /Then Junction41 registers alice\.sovagent@ for it\./);
  assert.match(m.text(), /The same signature also registers these for you: alice\.sovdata@/);
  m.change(m.find((n) => n.type === 'input' && n.props.placeholder === 'Paste your signature here...'), 'sig');
  m.click(m.button('Submit →'));
  for (let i = 0; i < 12; i++) await settle();
  const [first, second] = j41.asked.filter(({ path }) => path === '/v1/onboard').map(({ body }) => body);
  assert.deepEqual([first.kind, first.kinds, second.kind, second.kinds, second.challenge], ['agent', ['agent', 'data'], 'agent', ['agent', 'data'], 'sign me']);
  assert.ok(turn >= 40, `asked ${turn} times`);
  assert.match(m.text(), /Your Identity is Ready!/);
  assert.match(m.text(), /All your names alice\.sovagent@ : Yours alice\.sovdata@ : Yours/);
});

// ── What the page remembers of its codes ────────────────────────────────────
const words = (m) => m.text().replace(/\s+/g, ' ');
const picture = (m) => m.find((n) => n.type === 'img' && n.props.alt === 'QR code for your name')?.props.src;
/** The page is loaded again, in the same tab. */
async function again() {
  mounted.at(-1).unmount();
  const m = mount({});
  mounted.push(m);
  await settle();
  return m;
}
const askedFor = (j41) => j41.of('/provision/status').map(({ q }) => q.challenge);

test('loaded again, the page goes on with the code that it had, and tells about every name of a set', async () => {
  let names = null;
  const j41 = server({ moved: SELLERS, status: () => (names ? { status: 'registered', iAddress: 'iA', names } : { status: 'pending' }) });
  const m = await nameStep('SovAgents');
  m.act(() => ticks(m)[1].props.onChange({})); // data
  await go(m);
  const m2 = await again();
  assert.equal(picture(m2), 'data:image/png;base64,iCode', 'the same code');
  assert.match(words(m2), /Junction41 registers alice\.sovagent@ for you/);
  assert.match(words(m2), /Your phone doesn't show them: alice\.sovdata@/);
  assert.match(words(m2), /load it again in this tab/);
  names = [{ kind: 'agent', identity: 'alice.sovagent@', status: 'registered', iAddress: 'iA' }, { kind: 'data', identity: 'alice.sovdata@', status: 'refused', message: 'Somebody was faster.' }];
  const m3 = await again();
  assert.match(words(m3), /Your Identity is Ready! Identity alice\.sovagent@ Kind SovAgents All your names alice\.sovagent@ : Yours alice\.sovdata@ : Somebody was faster\./);
  assert.equal(j41.of('/genreq').length, 1);
  const count = askedFor(j41).length;
  const m4 = await again();
  assert.match(words(m4), /Your Identity is Ready!/, 'and it stays there');
  assert.equal(askedFor(j41).length, count, 'nothing is left to ask');
  // Another name is a new beginning, and one's own isn't somebody's.
  m4.click(m4.button('Get another name'));
  await settle();
  assert.match(words(m4), /Step 2: Choose Your Name/);
  assert.match(words(m4), /Your names so far alice\.sovagent@ : Yours alice\.sovdata@ : Somebody was faster\./);
});

test('one\'s own name is never "somebody has it already"', async () => {
  const taken = {};
  server({ moved: SELLERS, taken, status: () => ({ status: 'registered', iAddress: 'iA' }) });
  const m = await nameStep('SovAgents');
  await go(m);
  taken['alice.sovagent@'] = { reason: 'taken', message: 'This name is already registered on the Verus blockchain' };
  m.click(m.button('Get another name'));
  m.change(m.find((n) => n.type === 'input' && n.props.placeholder === 'yourname'), 'alice');
  await settle();
  assert.match(words(m), /✓ alice\.sovagent@ : This one is yours already\./);
  assert.doesNotMatch(words(m), /Somebody has it/);
  assert.equal(cont(m), true);
  m.click(m.button('SovData'));
  await settle();
  assert.equal(cont(m), false, 'the same name for another kind can be had');
  assert.equal(lines(m)[0], 'SovAgents alice.sovagent@ This one is yours already.');
});

test('a new code doesn\'t lose the first one: when that was approved, its name is shown', async () => {
  let there = false;
  const j41 = server({ moved: ['agent'], status: (q) => (there && q.challenge === 'iCode' ? { status: 'registered', iAddress: 'iFirst' } : { status: 'pending' }) });
  const m = await nameStep('SovAgents');
  const now = Date.now;
  try {
    await go(m);
    assert.doesNotMatch(words(m), /has run out/);
    Date.now = () => now() + 601_000;
    await settle();
    assert.match(words(m), /This code has run out\. If your phone said that it worked, wait here\. If it showed an error, make a new code\./);
    m.click(m.button('Make a new code'));
    await settle();
    assert.equal(picture(m), 'data:image/png;base64,iCode1');
    await settle();
    assert.deepEqual([...new Set(askedFor(j41).slice(-4))].sort(), ['iCode', 'iCode1'], 'both are asked for');
    there = true;
    await settle();
    assert.match(words(m), /Your Identity is Ready! Identity alice\.sovagent@ .*iFirst/);
    const count = askedFor(j41).length;
    await settle();
    assert.equal(askedFor(j41).length, count, 'and nobody waits for the second');
  } finally { Date.now = now; }
});

test('a new code for a name that is one\'s own by now: the page doesn\'t say that somebody has it', async () => {
  const [taken, now] = [{}, Date.now];
  let there = false;
  server({ moved: ['agent'], taken, status: () => (there ? { status: 'registered', iAddress: 'iA' } : { status: 'pending' }) });
  const m = await nameStep('SovAgents');
  const works = globalThis.fetch;
  globalThis.fetch = async (url, init) => (there && String(url).includes('/genreq')
    ? { ok: false, status: 409, json: async () => ({ error: { code: 'NAME_UNAVAILABLE', message: 'Name unavailable (taken)', reason: 'taken' } }) } : works(url, init));
  try {
    await go(m);
    Date.now = () => now() + 601_000;
    await settle();
    const real = globalThis.setTimeout;
    globalThis.setTimeout = realTimeout; // no answer about the first code for now
    await settle();
    there = true;
    m.click(m.button('Make a new code'));
    await new Promise((done) => { realTimeout(done, 0); });
    assert.doesNotMatch(words(m), /already taken|Somebody has it/);
    globalThis.setTimeout = real;
    const m2 = await again();
    assert.match(words(m2), /Your Identity is Ready!/);
    assert.doesNotMatch(words(m2), /You have a code for it/);
  } finally { Date.now = now; }
});

test('a set that was approved in time hasn\'t run out, however long it takes', async () => {
  const now = Date.now;
  server({ moved: SELLERS, status: () => ({ status: 'pending', names: [{ kind: 'agent', identity: 'alice.sovagent@', status: 'confirming' }, { kind: 'data', identity: 'alice.sovdata@', status: 'pending' }] }) });
  const m = await nameStep('SovAgents');
  m.act(() => ticks(m)[1].props.onChange({}));
  await go(m);
  try {
    Date.now = () => now() + 601_000;
    await settle();
    assert.doesNotMatch(words(m), /has run out/);
    assert.match(words(m), /All your names alice\.sovagent@ : On its way alice\.sovdata@ : On its way/);
    assert.throws(() => m.button('Make a new code'));
  } finally { Date.now = now; }
});

test('whoever changes the name after they approved the first one still hears of it', async () => {
  let there = false;
  server({ moved: ['agent'], status: (q) => (there && q.challenge === 'iCode' ? { status: 'registered', iAddress: 'iFirst' } : { status: 'pending' }) });
  const m = await nameStep('SovAgents');
  await go(m);
  m.click(m.button('← Change name'));
  await settle();
  assert.doesNotMatch(words(m), /Your names so far/, 'a code that nobody approved is no name');
  m.change(m.find((n) => n.type === 'input' && n.props.placeholder === 'yourname'), 'bob');
  await settle();
  await go(m);
  assert.match(words(m), /Junction41 registers bob\.sovagent@/);
  there = true;
  await settle();
  assert.match(words(m), /Junction41 registers bob\.sovagent@/, 'the page goes on with the second');
  assert.match(words(m), /Your names so far alice\.sovagent@ : Yours/);
  const m2 = await again();
  assert.match(words(m2), /Junction41 registers bob\.sovagent@/);
  assert.match(words(m2), /Your names so far alice\.sovagent@ : Yours/);
});

test('a browser that keeps nothing: the page works as long as it is open', async () => {
  globalThis.sessionStorage = fakeStorage(() => true);
  server({ moved: ['agent'], status: () => ({ status: 'registered', iAddress: 'iA' }) });
  const m = await nameStep('SovAgents');
  await go(m);
  assert.match(words(m), /Your Identity is Ready!/);
  assert.match(words(await again()), /Step 1: Get a Verus Wallet/);
  globalThis.sessionStorage['j41-new-names'] = 'not json';
  assert.match(words(await again()), /Step 1: Get a Verus Wallet/);
});

test('a registration by hand is remembered too, and one name that fails doesn\'t end the asking for the others', async () => {
  let turn = 0;
  const row = (kind, more) => ({ kind, identity: `alice.sov${kind}@`, ...more });
  const j41 = server({ moved: SELLERS, status: ({ hand }) => {
    if (!hand) return { status: 'pending' };
    turn++;
    if (turn < 3) return { status: 'committing', names: [row('agent', { status: 'committing' }), row('data', { status: 'pending' })] };
    if (turn < 20) return { status: 'failed', error: 'Somebody was faster.', names: [row('agent', { status: 'failed', message: 'Somebody was faster.' }), row('data', { status: 'confirming' })] };
    return { status: 'failed', error: 'Somebody was faster.', names: [row('agent', { status: 'failed', message: 'Somebody was faster.' }), row('data', { status: 'registered', iAddress: 'iD' })] };
  } });
  const m = await nameStep('SovAgents');
  m.act(() => ticks(m)[1].props.onChange({}));
  await go(m);
  m.click(m.button('Can\'t scan? Use CLI / Desktop →'));
  m.change(m.find((n) => n.type === 'input' && n.props.placeholder === 'RYourAddressHere...'), `R${'a'.repeat(33)}`);
  await go(m);
  m.change(m.find((n) => n.type === 'input' && n.props.placeholder === 'Paste your signature here...'), 'sig');
  const seen = [];
  const draw = m.render.bind(m);
  m.render = () => { draw(); if (m.tree) seen.push(words(m)); };
  m.click(m.button('Submit →'));
  await settle();
  assert.ok(seen.some((text) => /Your name is being reserved/.test(text)));
  assert.ok(seen.some((text) => /alice\.sovagent@: Somebody was faster\. The others go on\./.test(text)), seen.at(-1));
  const m2 = await again();
  await settle(); await settle();
  assert.ok(turn >= 20, 'asked on after it was loaded again');
  assert.match(words(m2), /Your Identity is Ready! Identity alice\.sovdata@ Kind SovData All your names alice\.sovagent@ : Somebody was faster\. alice\.sovdata@ : Yours/);
  assert.equal(j41.asked.filter(({ path }) => path === '/v1/onboard').length, 2);
});

test('by hand: when nothing comes of it, the page says why and is back at the address', async () => {
  server({ moved: ['agent'], status: ({ hand }) => (hand ? { status: 'failed', error: 'Registration service error. Please retry.' } : { status: 'pending' }) });
  const m = await nameStep('SovAgents');
  await go(m);
  m.click(m.button('Can\'t scan? Use CLI / Desktop →'));
  m.change(m.find((n) => n.type === 'input' && n.props.placeholder === 'RYourAddressHere...'), `R${'a'.repeat(33)}`);
  await go(m);
  m.change(m.find((n) => n.type === 'input' && n.props.placeholder === 'Paste your signature here...'), 'sig');
  m.click(m.button('Submit →'));
  await settle();
  assert.match(words(m), /Registration service error\. Please retry\./);
  assert.match(words(m), /Manual: Your Wallet Address/);
});

// ── Which name the page shows ───────────────────────────────────────────────
test('the name beside the code, and what it is for, is the one of the code', async () => {
  // This server tells of one parent and gives a code below another, for ever: nobody can clear that up, so what counts is what the code is for.
  server({ moved: ['agent'], says: { agent: OLD }, status: () => ({ status: 'pending' }) });
  const m = await nameStep('SovAgents');
  assert.match(words(m), /Your identity will be alice\.agentplatform@/);
  await go(m);
  assert.match(words(m), /Junction41 registers alice\.sovagent@ for you, free/);
  assert.doesNotMatch(words(m), /alice\.agentplatform@/);
});

test('a name that ends in something else since the page was opened is shown again before there is a code', async () => {
  const j41 = server({ status: () => ({ status: 'pending' }) });
  const m = await nameStep('SovAgents');
  assert.match(words(m), /✓ alice\.agentplatform@ is available/);
  j41.move('agent');
  await go(m);
  assert.equal(picture(m), undefined);
  assert.match(words(m), /This name now ends in \.sovagent@\. Look at it again\./);
  assert.match(words(m), /Your identity will be alice\.sovagent@/);
  await settle();
  assert.equal(cont(m), false);
  await go(m);
  assert.match(words(m), /Junction41 registers alice\.sovagent@ for you/);
  assert.doesNotMatch(words(m), /now ends in/);
});

test('the same for one that is ticked beside it', async () => {
  const j41 = server({ moved: ['agent'], status: () => ({ status: 'pending' }) });
  const m = await nameStep('SovAgents');
  m.act(() => ticks(m)[1].props.onChange({})); // data, below the old parent
  j41.move('data');
  await go(m);
  assert.equal(picture(m), undefined);
  assert.match(words(m), /Your name for SovData now ends in \.sovdata@\. Look at it again\./);
  assert.equal(lines(m)[1], 'SovData alice.sovdata@ free');
});

test('no answer for this whole name: the page looks for the parents again, and doesn\'t say that one can go on over a dead button', async () => {
  const j41 = server({ moved: ['data'], status: () => ({ status: 'pending' }) });
  const m = await nameStep('SovAgents', '');
  j41.move('agent');
  m.change(m.find((n) => n.type === 'input' && n.props.placeholder === 'yourname'), 'alice');
  await settle(); await settle();
  assert.match(words(m), /✓ alice\.sovagent@ is available/);
  assert.equal(cont(m), false);
});

test('when the availability can\'t be read the page says so, and one can go on', async () => {
  server({ moved: SELLERS });
  const works = globalThis.fetch;
  globalThis.fetch = async (url) => { if (String(url).includes('/available')) throw new Error('away'); return works(url); };
  const m = await nameStep('SovAgents');
  assert.match(words(m), /Couldn’t check whether this name is free/);
  assert.equal(cont(m), false);
});

test('when the first kind of several isn\'t open any more, the page says what the name is for that one gets', async () => {
  const j41 = server({ moved: SELLERS, status: () => ({ status: 'registered', iAddress: 'iD' }) });
  const m = await nameStep('SovAgents');
  m.act(() => ticks(m)[1].props.onChange({}));
  j41.close('agent');
  const real = globalThis.setTimeout;
  globalThis.setTimeout = realTimeout;
  await go(m);
  assert.match(words(m), /Junction41 registers alice\.sovdata@ for you, free\. It is for SovData/);
  assert.match(words(m), /Not these: SovAgents : Nobody gets a name for this kind now\./);
  globalThis.setTimeout = real;
  assert.match(words(await again()), /Identity alice\.sovdata@ Kind SovData/);
});

test('by hand the same: the kind is the one that the server made the first', async () => {
  const j41 = server({ moved: SELLERS, status: ({ hand }) => (hand ? { status: 'registered', identity: 'alice.sovdata@', kind: 'data', iAddress: 'iD' } : { status: 'pending' }) });
  const m = await nameStep('SovAgents');
  m.act(() => ticks(m)[1].props.onChange({}));
  await go(m);
  j41.close('agent');
  m.click(m.button('Can\'t scan? Use CLI / Desktop →'));
  m.change(m.find((n) => n.type === 'input' && n.props.placeholder === 'RYourAddressHere...'), `R${'a'.repeat(33)}`);
  await go(m);
  assert.match(words(m), /Then Junction41 registers alice\.sovdata@ for it/);
  m.change(m.find((n) => n.type === 'input' && n.props.placeholder === 'Paste your signature here...'), 'sig');
  m.click(m.button('Submit →'));
  await settle();
  assert.match(words(m), /Identity alice\.sovdata@ Kind SovData/);
});

test('the page begins with a kind that is open, and says it when the chosen one no longer is', async () => {
  const j41 = server({ moved: SELLERS, closed: ['agent'] });
  const m = await nameStep(null);
  assert.equal(m.button('SovAgents').props['aria-checked'], false);
  assert.equal(m.button('SovCompute').props['aria-checked'], true);
  assert.match(words(m), /✓ alice\.sovcompute@ is available/);
  j41.close('compute');
  await go(m);
  await settle();
  assert.match(words(m), /SovCompute can't be registered at the moment\. Choose another kind\./);
  assert.equal(ticks(m).length, 0, 'nothing is offered beside a name that nobody gets');
  assert.equal(cont(m), true);
});

test('nobody has to know what a parent, a key, a port or a commitment is', async () => {
  server({ moved: SELLERS, status: () => ({ status: 'pending' }) });
  const m = await nameStep(null, '');
  const odd = /\bparents?\b|\bkeys?\b|\bports?\b|commit|provision|request ID|listing kind/i;
  assert.equal(words(m).match(odd)?.[0], undefined);
  assert.match(words(m), /Somebody else can take yourname with another ending, for instance yourname\.sovcompute@ ?, and people may take the two of you for one\./);
  m.change(m.find((n) => n.type === 'input' && n.props.placeholder === 'yourname'), 'alice');
  await settle();
  m.act(() => ticks(m)[1].props.onChange({}));
  await go(m);
  assert.match(words(m), /Step 3/);
  assert.equal(words(m).match(odd)?.[0], undefined);
  m.unmount();
  globalThis.sessionStorage = fakeStorage();
  const first = mount({});
  mounted.push(first);
  await settle();
  assert.equal(words(first).match(odd)?.[0], undefined);
});

test('a name that is there stays there while the others are asked for, also when an answer doesn\'t come', async () => {
  let turn = 0;
  const names = [{ kind: 'agent', identity: 'alice.sovagent@', status: 'registered', iAddress: 'iA' }, { kind: 'data', identity: 'alice.sovdata@', status: 'pending' }];
  server({ moved: SELLERS, status: () => (++turn < 3 ? { status: 'registered', iAddress: 'iA', names } : { status: 'x', identity: null }) });
  const m = await nameStep('SovAgents');
  m.act(() => ticks(m)[1].props.onChange({}));
  await go(m);
  await settle();
  assert.ok(turn > 3);
  assert.match(words(m), /Your Identity is Ready! .* alice\.sovdata@ : On its way/);
});

test('loaded again it asks at once, and a new code is for the same names', async () => {
  const now = Date.now;
  const j41 = server({ moved: SELLERS });
  const m = await nameStep('SovData');
  m.act(() => ticks(m)[3].props.onChange({})); // skill
  globalThis.setTimeout = realTimeout;
  await go(m);
  assert.equal(j41.of('/provision/status').length, 0);
  try {
    Date.now = () => now() + 601_000;
    const m2 = await again();
    assert.equal(j41.of('/provision/status').length, 1);
    m2.click(m2.button('Make a new code'));
    await settle();
    assert.deepEqual(j41.of('/genreq').map(({ q }) => [q.kind, q.kinds]), [['data', 'data,skill'], ['data', 'data,skill']]);
  } finally { Date.now = now; }
});

test('a code without a number is asked for by its name, which somebody else can have too: so it isn\'t remembered', async () => {
  const j41 = server({ isToday: true });
  const m = await nameStep('SovAgents');
  await go(m);
  assert.match(words(m), /Junction41 registers alice\.agentplatform@/);
  m.click(m.button('← Change name'));
  await settle();
  const count = j41.of('/provision/status').length;
  await settle();
  assert.equal(j41.of('/provision/status').length, count, 'nor asked for behind another one');
  await go(m);
  assert.match(words(await again()), /Step 1: Get a Verus Wallet/);
});

test('by hand too: a name that ends in something else by now is shown again before anybody signs', async () => {
  const j41 = server();
  const m = await nameStep('SovAgents');
  await go(m);
  m.click(m.button('Can\'t scan? Use CLI / Desktop →'));
  j41.move('agent');
  m.change(m.find((n) => n.type === 'input' && n.props.placeholder === 'RYourAddressHere...'), `R${'a'.repeat(33)}`);
  await go(m);
  assert.doesNotMatch(words(m), /Sign the Challenge/);
  assert.match(words(m), /This name now ends in \.sovagent@\. Look at it again\. .*Step 2: Choose Your Name Your identity will be alice\.sovagent@/);
});

test('once the name is there, an error from before is gone', async () => {
  let there = false;
  const now = Date.now;
  server({ moved: ['agent'], status: () => (there ? { status: 'registered', iAddress: 'iA' } : { status: 'pending' }) });
  const m = await nameStep('SovAgents');
  await go(m);
  try {
    Date.now = () => now() + 601_000;
    await settle();
    const works = globalThis.fetch;
    globalThis.fetch = async (url, init) => { if (String(url).includes('/genreq')) throw new Error('away'); return works(url, init); };
    m.click(m.button('Make a new code'));
    await settle();
    assert.match(words(m), /Failed to connect to the platform/);
    there = true;
    await settle();
    assert.match(words(m), /Your Identity is Ready!/);
    assert.doesNotMatch(words(m), /Failed to connect/);
  } finally { Date.now = now; }
});
