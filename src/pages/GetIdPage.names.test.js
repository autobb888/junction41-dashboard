// The sign-up with whole names, mounted against a stand-in that answers as the server's routes do (its src/api/routes/onboard-provision.ts and onboard.ts):
// today's, one where no kind has a parent of its own, and those where some or all have.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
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

/** `moved`: the kinds with a parent of their own. `features`: what else it can do. `isToday`: the server from before, which knows no number of a code and no `kinds`. `taken`: whole name → reason and sentence. */
function server({ moved = [], isToday = false, taken = {}, closed = [], features = [], status = () => ({ status: 'pending' }) } = {}) {
  const parent = (kind) => (moved.includes(kind) ? `sov${kind}@` : OLD);
  const asked = [];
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
    const { free, refused } = parts(kinds);
    return [...free.map((kind) => { const { available, message, identity } = seen(name, kind); return available ? { kind, identity, status: 'free' } : { kind, identity, status: 'refused', code: 'X', message }; }), ...refused];
  };
  globalThis.fetch = async (url, init = {}) => {
    const { pathname, searchParams } = new URL(String(url), 'http://x');
    const q = Object.fromEntries(searchParams);
    const body = init.body ? JSON.parse(init.body) : null;
    asked.push({ path: pathname, q, body });
    const kinds = isToday ? undefined : body?.kinds ?? q.kinds?.split(',');
    if (pathname === '/v1/version') {
      return answer(200, { features, hosting: { kinds: Object.fromEntries([...SELLERS, 'general'].map((kind) => [kind, { parent: parent(kind), open: !closed.includes(kind) }])) } });
    }
    if (pathname.endsWith('/provision/available')) {
      const all = (kinds ?? [q.kind]).map((kind) => seen(q.name, kind));
      const { available, reason, message, kind } = all[0];
      return answer(200, { data: { name: q.name, available, reason, kind, ...(message && !isToday && { message }), ...(kinds && { names: all }) } });
    }
    if (pathname.endsWith('/provision/genreq')) {
      const main = kinds?.[0] ?? q.kind;
      return answer(200, { data: {
        identity: `${q.name}.${parent(main)}`, deeplink: 'verus://x', qrDataUrl: 'data:image/png;base64,QQ', kind: main,
        ...(!isToday && { challengeId: 'iCode', expiresAt: new Date(Date.now() + 600_000).toISOString() }), ...(kinds && { names: namesFor(q.name, kinds) }),
      } });
    }
    if (pathname.endsWith('/provision/status')) {
      if (!isToday && !q.challenge && !q.kind && moved.length) return answer(400, { error: { code: 'MISSING_KIND', message: 'x' } });
      const said = status(q);
      return said.error ? answer(404, said) : answer(200, { data: { identity: `${q.name}.${parent(q.kind)}`, kind: q.kind, ...said } });
    }
    if (pathname === '/v1/onboard') {
      const [main] = kinds ?? [body.kind];
      const names = kinds && { names: namesFor(body.name, kinds) };
      return body.signature
        ? answer(202, { status: 'accepted', onboardId: 'reg-1', kind: main, identity: `${body.name}.${parent(main)}`, ...names })
        : answer(200, { status: 'challenge', challenge: 'sign me', token: 't', kind: main, identity: `${body.name}.${parent(main)}`, parent: parent(main), ...names });
    }
    if (pathname.startsWith('/v1/onboard/status/')) return answer(200, status(q));
    return answer(404, {});
  };
  return { asked, of: (part) => asked.filter(({ path }) => path.endsWith(part)) };
}

let mounted;
const realTimeout = globalThis.setTimeout;
beforeEach(() => {
  mounted = [];
  globalThis.window = { location: { origin: 'http://x', href: 'http://x/' }, scrollTo() {} };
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
  assert.match(m.text(), /The end of this one, \. ?sovdata@ ?, says that it sells SovData ?\. That can't be changed later\./);
  assert.doesNotMatch(m.text(), /agentplatform@/);
  globalThis.setTimeout = realTimeout; // the page doesn't ask yet
  await go(m);
  assert.match(m.text(), /Junction41 registers alice\.sovdata@ for you, free\. It is for SovData/);
  assert.match(m.text(), /Your phone shows this whole name before you approve\. If it shows another one, don't approve\./);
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
  assert.match(m.text(), /With the same approval the same key also gets these\. Your phone doesn't show them: alice\.sovskill@/);
  assert.match(m.text(), /Not these: alice\.sovdata@ : Somebody was faster\./);
  globalThis.setTimeout = real;
  m.click(m.button('← Change name'));
  await settle();
  await go(m);
  await settle();
  assert.match(m.text(), /All your names alice\.sovagent@ : Yours alice\.sovskill@ : Yours alice\.sovdata@ : Somebody was faster\./);
  const asked = j41.of('/provision/status').length;
  assert.equal(asked, 4, 'asked until the last one was there, and then no more');
  assert.match(m.text(), /Nobody sees that they belong together, and each has its own stars/);
  assert.ok(m.find((n) => n.type === 'a' && n.props.href === '/my-brand'));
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
    const j41 = server({ moved: ['agent'], status: () => said });
    const m = await nameStep('SovAgents');
    await go(m);
    assert.match(m.text(), words);
    assert.doesNotMatch(m.text(), /Waiting for approval/);
    assert.equal(j41.of('/provision/status').length, 1);
    m.click(m.button('Make a new code'));
    await settle();
    assert.equal(j41.of('/genreq').length, 2);
  }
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
  assert.match(m.text(), /With the same signature the same address also gets: alice\.sovdata@/);
  m.change(m.find((n) => n.type === 'input' && n.props.placeholder === 'Paste your signature here...'), 'sig');
  m.click(m.button('Submit →'));
  for (let i = 0; i < 12; i++) await settle();
  const [first, second] = j41.asked.filter(({ path }) => path === '/v1/onboard').map(({ body }) => body);
  assert.deepEqual([first.kind, first.kinds, second.kind, second.kinds, second.challenge], ['agent', ['agent', 'data'], 'agent', ['agent', 'data'], 'sign me']);
  assert.ok(turn >= 40, `asked ${turn} times`);
  assert.match(m.text(), /Your Identity is Ready!/);
  assert.match(m.text(), /All your names alice\.sovagent@ : Yours alice\.sovdata@ : Yours/);
});
