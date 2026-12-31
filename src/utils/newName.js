// A new name in the sign-up (GetIdPage): below which parent it stands, whether it is free, and what became of it. Each kind of seller can have a parent of its
// own, and then the same first part below two parents is two names, which may belong to two people. So the parent always comes from the server
// (GET /v1/version, hosting.kinds), and a state is asked for by the number of the code.
import { NAME_REASON } from './provisionError.js';

export const SELLER_KINDS = ['agent', 'compute', 'data', 'model', 'skill'];

/** Where the next name of a kind would stand, as the server says it. Null: it didn't say, or nobody gets one there now. */
export const parentOf = (kinds, kind) => (kinds?.[kind]?.open === true ? kinds[kind].parent ?? null : null);
/** Has this kind of seller a parent of its own here? Buyers never do. */
export const isOwnName = (kinds, kind) => parentOf(kinds, kind) !== null && parentOf(kinds, kind) !== kinds.general?.parent;
export const wholeName = (name, parent) => `${name}.${parent}`;
/** What a whole name ends in, behind its first dot. */
export const endOf = (identity) => identity.slice(identity.indexOf('.') + 1);

/** The kinds that the same name can be taken for as well. None where they all stand below one parent: there a name sells one kind. */
export function otherKinds(kinds, kind) {
  if (!SELLER_KINDS.includes(kind) || !parentOf(kinds, kind)) return [];
  const others = SELLER_KINDS.filter((other) => other !== kind && parentOf(kinds, other));
  return others.some((other) => parentOf(kinds, other) !== parentOf(kinds, kind)) ? others : [];
}

/** The kinds to ask about: the chosen one first, then one for each other parent, since the answer is for a whole name. */
export const askedKinds = (kinds, kind) => [kind, ...otherKinds(kinds, kind)]
  .filter((one, i, all) => all.findIndex((other) => parentOf(kinds, other) === parentOf(kinds, one)) === i);

export const ONE_OF_THESE = 'This is the same whole name as one that you have chosen already. One name sells one kind.';
/** Why this other kind can't be ticked beside those that are, or null. */
export const whyNoTick = (kinds, kind, ticked, other) => ([kind, ...ticked].some((one) => one !== other && parentOf(kinds, one) === parentOf(kinds, other)) ? ONE_OF_THESE : null);

/** What GET /v1/onboard/provision/available said, as whole name → { state, words }. A server from before asks nothing of several names, and answers for the one: `main`. */
export function namesFrom(data, main) {
  const read = ({ available, reason, message }) => (available ? { state: 'free', words: 'free' }
    : { state: reason === 'taken' ? 'taken' : 'invalid', words: reason === 'taken' ? 'Somebody has it already.' : message ?? NAME_REASON[reason] ?? 'Nobody can take this name now.' });
  const names = data.names?.filter((n) => n.identity) ?? [{ ...data, identity: main }];
  return Object.fromEntries(names.map((n) => [n.identity, read(n)]));
}

/** The question for GET /v1/onboard/provision/status. The number of the code counts. A server from before gives none, and has all names below one parent. */
export const statusQuery = ({ challengeId, name, kind }) => new URLSearchParams({ ...(challengeId && { challenge: challengeId }), name, kind }).toString();

const WAITS = 'Junction41 pays for new names, and what it pays with is used up at the moment. Your registration waits and goes on by itself. Nothing is lost.';
export const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();

/** One of several names (`names`), for people. */
export const isOnItsWay = ({ status }) => !['registered', 'failed', 'refused', 'free'].includes(status);
export function nameSaid(n) {
  if (n.status === 'registered') return 'Yours';
  if (n.waits) return n.message ?? WAITS;
  return isOnItsWay(n) ? 'On its way' : n.message ?? 'It couldn\'t be registered.';
}

/** What an answer about one name, and those that were asked for with it, comes to. `why`: the reason if the first one failed. */
function nowOf(data, { identity }, why) {
  const names = data?.names ?? [];
  const now = (is, message = null, more = {}) => ({ is, message, names, ...more });
  if (!data || !same(data.identity, identity)) return { is: 'pending', message: null, names: [] };
  const there = ({ identity: name, iAddress, kind }) => now('registered', null, { identity: name, iAddress, ...(kind && { kind }), ...(data.funded && { funded: data.funded }) });
  if (data.status === 'registered' && data.iAddress) return there(data);
  if (data.status === 'failed') {
    // The first came to nothing. The others are names of their own, and go on.
    if (names.some(isOnItsWay)) return now('waits', `${data.identity}: ${why} The others go on.`);
    const other = names.find((n) => n.status === 'registered' && n.iAddress);
    return other ? there(other) : now('failed', why);
  }
  return data.waits ? now('waits', data.message ?? WAITS) : now('pending');
}

/**
 * What came of a code. `registered` (a name that is there, and which one), `failed`, `gone` (nobody knows this code) or still open: `pending`, or `waits` with a message, for
 * instance when Junction41 has nothing left to pay with, which is no failure. An answer for another whole name, or none at all, says nothing: ask again.
 */
export function codeNow({ status, body }, code) {
  if (status === 404 && body?.error?.code === 'CHALLENGE_UNKNOWN') return { is: 'gone', message: body.error.message, names: [] };
  return nowOf(body?.data, code, body?.data?.message ?? 'The registration failed. Make a new code and scan it.');
}

/** The same for a registration that was signed by hand: GET /v1/onboard/status/:id. `step`: the server's word for how far it is. */
export function handNow({ status, body }, registration) {
  const now = nowOf(status === 200 ? body : null, registration, body?.error || 'The registration failed.');
  return now.is === 'pending' && status === 200 ? { ...now, step: body.status } : now;
}

/** Nothing more is to come: `now` as codeNow and handNow give it, or null when nobody has asked yet. */
export const isOver = (now) => now?.is === 'failed' || now?.is === 'gone' || (now?.is === 'registered' && !now.names.some(isOnItsWay));

/** The names of a code or a registration (useNewNames), each with how it stands. Empty while nothing is known of it. */
export function namesOf({ identity, kind, now }) {
  if (!now || now.is === 'gone') return [];
  if (now.names.length) return now.names;
  if (now.is === 'pending') return [];
  return [{ kind, identity, status: now.is === 'waits' ? 'pending' : now.is, ...(now.message && { message: now.message, waits: now.is === 'waits' }) }];
}

/** The answers about names (namesFrom), put right by what the codes of this visit (`all`) say: one's own name isn't somebody's. */
export function withMine(answers, all) {
  const mine = (words) => ({ state: 'mine', words });
  return Object.fromEntries(Object.entries(answers).map(([identity, answer]) => {
    const known = all.flatMap(namesOf).filter((n) => n.identity && same(n.identity, identity));
    if (known.some((n) => n.status === 'registered')) return [identity, mine('This one is yours already.')];
    if (known.some(isOnItsWay)) return [identity, mine('This one is on its way to you.')];
    const isAsked = all.some((one) => !isOver(one.now) && [one, ...one.names].some((n) => n.identity && n.status !== 'refused' && same(n.identity, identity)));
    return [identity, isAsked && answer.state !== 'free' ? mine('You have a code for it already. If you approved that one, the name is on its way to you.') : answer];
  }));
}
