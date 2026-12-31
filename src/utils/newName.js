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

/** The kinds that the same name can be taken for as well. None where they all stand below one parent: there a name sells one kind. */
export function otherKinds(kinds, kind) {
  if (!SELLER_KINDS.includes(kind)) return [];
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
const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();

/**
 * What came of a code. `registered`, `failed`, `gone` (nobody knows this code) or still open: `pending`, or `waits` when Junction41 has nothing left to pay with, which is
 * no failure. An answer for another whole name, or none at all, says nothing: ask again.
 */
export function codeNow({ status, body }, { identity }) {
  const data = body?.data;
  const now = (is, message = null) => ({ is, message, names: data?.names ?? [], ...(is === 'registered' && { identity: data.identity, iAddress: data.iAddress }) });
  if (status === 404 && body?.error?.code === 'CHALLENGE_UNKNOWN') return now('gone', body.error.message);
  if (!data || !same(data.identity, identity)) return { is: 'pending', message: null, names: [] };
  if (data.status === 'registered' && data.iAddress) return now('registered');
  if (data.status === 'failed') return now('failed', data.message ?? 'The registration failed. Make a new code and scan it.');
  return data.waits ? now('waits', data.message ?? WAITS) : now('pending');
}

/** One of several names (`names`), for people. */
export const isOnItsWay = ({ status }) => !['registered', 'failed', 'refused', 'free'].includes(status);
export function nameSaid(n) {
  if (n.status === 'registered') return 'Yours';
  if (n.waits) return n.message ?? WAITS;
  return isOnItsWay(n) ? 'On its way' : n.message ?? 'It couldn\'t be registered.';
}
