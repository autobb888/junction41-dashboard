// What a seller below one of the five parents (alice.sovagent@) says on their VerusID beside what they sell, and the form for it. It is read and checked by the
// SDK's own functions (src/account), as Junction41 does it: what is refused there is refused here first. The offers aren't in it: the seller's program writes those.
import { AccountError, isProgramMissing, readSellerContent, sellerContent } from '../account/index.ts';
import { kindOfParent, keyAddress } from '../keys/index.ts';
import { apiFetch } from './api.js';
import { NETWORK } from './currency.js';
import { readSoon } from './said.js';

const KEYS = ['listing.kind', 'listing.since', 'listing.displayname', 'listing.description', 'listing.status', 'listing.payaddress', 'listing.endpoints', 'listing.profile.website', 'listing.profile.tags', 'listing.sealkeys', 'listing.offer'];

/** What the one that is signed in sells, by their name alone. Null: their name stands below none of the five. */
export const ownKind = (user) => (user?.identityName ? kindOfParent(user.identityName, NETWORK) : null);
/** The same, read from the VerusID where the session doesn't have the whole name (Junction41 couldn't ask the chain when they signed in). Null too when it can't be read. */
export async function kindOfMe(user) {
  if (user?.identityName?.includes('.')) return ownKind(user);
  const { data } = await readSoon((within) => apiFetch('/v1/me/identity', within));
  return data?.parent ? kindOfParent(data.parent, NETWORK) : null;
}

/** Junction41 asks a seller's program at no other port (https has 443 by itself). The form of the address takes any. */
const PORTS_ASKED = ['', '80'];
/** The first of a seller's two addresses with another port: `program`, `catalog`, or undefined. The SDK has read them, so every one can be opened. */
const portFault = (ends) => ['program', 'catalog'].find((end) => ends?.[end] && !PORTS_ASKED.includes(new URL(ends[end]).port));

/**
 * GET /v1/me/identity → what stands there now: `kind`, `before` (each field of the form, '' where nothing stands that can be read), `closed` (the keys because of
 * which nobody can hire), `wrong` ({ key, field }), and `isBare` for a name that was only registered. Null: this name stands below none of the five.
 */
export function sellerNow(identity) {
  const kind = kindOfParent(identity?.parent, NETWORK);
  if (!kind) return null;
  // `contentmultimap` has the whole history. What stands there now is in the words beside it, each with the name of its key.
  const said = identity.decoded?.contentmultimap ? new Set(Object.keys(identity.decoded.contentmultimap).map((label) => label.split(' ')[0].split('::')[1])) : null;
  const now = Object.fromEntries(KEYS.filter((key) => !said || said.has(key)).map((key) => [keyAddress(key, NETWORK), identity.contentmultimap?.[keyAddress(key, NETWORK)]]).filter(([, values]) => values?.length));
  const { says, wrong, closed } = readSellerContent(identity.parent, now, NETWORK);
  const fault = portFault(says.endpoints);
  if (fault) wrong.push({ key: 'listing.endpoints', field: `${fault}.port` });
  if (fault === 'program' && isProgramMissing(kind, null)) closed.push('listing.endpoints'); // work and a computer are hired without the program's address
  const isWrong = (key) => wrong.some((w) => w.key === key);
  return {
    kind, wrong, closed, parent: identity.parent,
    isBare: Object.keys(now).every((address) => address === keyAddress('listing.kind', NETWORK)),
    before: {
      displayname: says.name ?? '', description: says.description ?? '', status: isWrong('listing.status') ? '' : says.status, 'profile.website': says.website ?? '',
      'profile.tags': says.tags.join(', '), program: says.endpoints?.program ?? '', catalog: says.endpoints?.catalog ?? '',
    },
  };
}

const PROGRAM_KINDS = ['data', 'model', 'skill'];
const CATALOG_KINDS = ['data', 'skill'];
/** The fields that this seller has. Work and a computer are hired without an address, so it stands there only for whoever has written one. */
export const fieldsOf = ({ kind, before }) => ({
  program: PROGRAM_KINDS.includes(kind) || Boolean(before.program), needsProgram: PROGRAM_KINDS.includes(kind), catalog: CATALOG_KINDS.includes(kind) || Boolean(before.catalog),
});

const WEB = 'Write a web address with https:// in front, of up to 300 characters.';
/** What has to stand in a field, by its key. */
const HAS_TO_BE = {
  displayname: 'Write a name of 1 to 64 characters, on one line.', description: 'It can have at most 1,000 characters.', status: 'Choose one of the three.', 'profile.website': WEB,
  'profile.tags': 'Write up to 20 words with a comma between them, each of up to 32 characters.', program: WEB, catalog: WEB,
};
const FIELD = { 'listing.displayname': 'displayname', 'listing.description': 'description', 'listing.status': 'status', 'listing.profile.website': 'profile.website', 'listing.profile.tags': 'profile.tags' };
const listOf = (text) => text.split(',').map((word) => word.trim()).filter(Boolean);

/** Whether a field was emptied. That isn't written: what stands on the VerusID stays. */
export const isEmptied = (form, before, field) => Boolean(before[field]) && !form[field].trim();

/**
 * The body for POST /v1/me/identity/update-request: what somebody changed, and nothing else. `{ error, field }` where the chain's readers wouldn't take it, and
 * `{ isSame: true }` where nothing would change.
 */
export function sellerUpdate(form, { before, parent, kind }) {
  const typed = Object.fromEntries(Object.entries(form).map(([field, text]) => [field, field === 'profile.tags' ? listOf(text) : text.trim()]));
  const isNew = ([field, value]) => value.length > 0 && JSON.stringify(value) !== JSON.stringify(field === 'profile.tags' ? listOf(before[field]) : before[field]);
  const profile = Object.fromEntries(Object.entries(typed).filter(isNew));
  const whole = (field) => (typed[field].length ? typed[field] : field === 'profile.tags' ? listOf(before[field]) : before[field]) || undefined;
  if (!whole('status')) return { field: 'status', error: HAS_TO_BE.status };
  if (PROGRAM_KINDS.includes(kind) && !whole('program')) return { field: 'program', error: 'Without this address nobody can buy from you: your program hands over what you sell.' };
  try {
    sellerContent({
      parent, name: whole('displayname') ?? '', description: whole('description'), status: whole('status'), program: whole('program'), catalog: whole('catalog'), website: whole('profile.website'), tags: whole('profile.tags'),
    }, NETWORK);
  } catch (err) {
    if (!(err instanceof AccountError)) throw err;
    const field = err.key === 'listing.endpoints' ? (err.field === 'catalog' ? 'catalog' : 'program') : FIELD[err.key] ?? 'displayname';
    return { field, error: HAS_TO_BE[field] };
  }
  const fault = portFault(profile);
  if (fault) return { field: fault, error: 'Take the number after the colon out of the address (or write 443): Junction41 reaches a program only there.' };
  return Object.keys(profile).length ? { body: { kind: 'profile', profile } } : { isSame: true };
}

const CALLED = {
  'listing.displayname': 'Your name', 'listing.description': 'Your description', 'listing.status': 'Whether you can be hired', 'listing.payaddress': 'The address that buyers pay to', 'listing.since': 'From when your offers count',
  'listing.endpoints': 'Where your program answers', 'listing.profile.website': 'Your website', 'listing.profile.tags': 'Your tags', 'listing.kind': 'What you sell', 'listing.sealkeys': 'Whether your program takes sealed hires',
};
const NOT_RIGHT = {
  'listing.displayname': 'it has to be 1 to 64 characters, on one line', 'listing.description': 'it can have at most 1,000 characters', 'listing.status': 'it has to be one of active, invite and inactive',
  'listing.payaddress': 'it has to be a VerusID\'s address (starts with i) or a wallet address (starts with R)', 'listing.since': 'it has to be the number of a block', 'listing.endpoints': 'it has to be a web address with https:// in front',
  'listing.profile.website': 'it has to be a web address with https:// in front', 'listing.profile.tags': 'it has to be a list of up to 20 short words', 'listing.kind': 'it says something else than the ending of your name, and the ending counts',
  'listing.sealkeys': 'nobody knows this word',
};
const BY_FORM = [...Object.keys(FIELD), 'listing.endpoints'];
/** One key that isn't right, in words: { key, text, byForm }. `byForm`: the form mends it; anything else only the seller's program can write. */
function said(key, wrong) {
  const isThere = wrong.find((w) => w.key === key);
  const [ofCatalog, hasNumber] = [key === 'listing.endpoints' && isThere?.field.startsWith('catalog'), isThere?.field.endsWith('.port')];
  const called = hasNumber ? `The address of your ${ofCatalog ? 'catalog' : 'program'}` : ofCatalog ? 'Where your catalog is' : CALLED[key] ?? key;
  const why = !isThere ? "isn't there" : hasNumber ? "has a number after a colon that Junction41 doesn't use: take it out, or write 443"
    : `isn't right: ${isThere.field === 'checksum' ? 'a letter in it is mistyped' : NOT_RIGHT[key]}`;
  return { key, text: `${called} ${why}.`, byForm: BY_FORM.includes(key) };
}
/**
 * What isn't right on the VerusID of a seller. `stops`: because of these nobody can hire them. `unread`: these are only left out. `listing.endpoints` can be either:
 * data, a model and a skill are handed over by the seller's program, work and a computer are not.
 */
export function notRight({ kind, closed, wrong }) {
  const alone = (it) => (it.key === 'listing.endpoints' && !isProgramMissing(kind, null) ? { ...it, text: `${it.text} This alone stops nobody from hiring you.` } : it);
  return { stops: closed.map((key) => said(key, wrong)), unread: wrong.filter((w) => !closed.includes(w.key)).map((w) => alone(said(w.key, wrong))) };
}
