// The new order of a hire (`J41-HIRE|v:1`), as this website makes one for a command: what the listing is now is asked, held
// against itself and against the page, and the line is built here from the SDK's own code. Junction41 builds nothing of it.
import { sha256 } from '@noble/hashes/sha2.js';
import { buildHireV1, hireFee, hireRef, readHireV1, wordsHash } from '../hireTexts/signing/hire-v1.ts';
import { hireAmount } from '../hireTexts/sealed-hire/format/fields.ts';
import { helperLimits, offerMinutes, readOffer } from '../offers/index.ts';
import { NATIVE_CURRENCY } from './currency.js';
import { helpersWords } from './helpers.js';
import { listingPriceIn } from './hirePrice.js';
import { CANT_READ, canRead, offerOf, promisesOf } from './promises.js';
import { refusalText } from './sealedHire.js';
import { formatSessionMinutes } from './sessionLength.js';
import { escaped, linesShown, shown } from './visibleText.js';

const API_BASE = import.meta.env?.VITE_API_URL || '';

export const CANT_SAY = "Junction41 can't say what this listing is now, so there is nothing to sign yet. Try again in a minute.";
const NOT_HERE = "This listing can't be hired here yet. It stands on the chain in a new form, and the seller's program doesn't read an order for it.";
export const WORDS_MAX = 2000;
/** After one of these refusals the text to sign is made anew: the listing or the time isn't what the signed one says. */
export const SIGN_ANEW = ['SOVGUARD_NOT_SAID', 'SOVGUARD_REQUIRED', 'INVALID_TIMESTAMP', 'HIRE_WORDS_CHANGED'];

const hashOf = (bytes) => Array.from(sha256(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
const bytesOfHex = (hex) => (/^(?:[0-9a-f]{2})+$/i.test(hex) ? Uint8Array.from(hex.match(/../g), (h) => parseInt(h, 16)) : null);

/** What the listing says and the bytes that its hash is made of. Throws on anything that is neither an entry nor an offer. */
function readListing({ form, value }) {
  if (form !== 'entry' && form !== 'offer') throw new Error('form');
  const bytes = form === 'offer' ? bytesOfHex(value) : new TextEncoder().encode(value);
  const said = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  return { said, bytes, name: form === 'offer' ? said.id : said.name };
}

/** Nothing is signed for a hash that isn't that of the text beside it, or for a text of another listing or seller. */
function fits(facts, seller) {
  if (facts?.seller !== seller) return false;
  // The owner of a sovagent that somebody runs for them is paid, and nobody else: the host has the key of the sovagent's own address.
  if (facts.runBy && !(facts.payTo && facts.payTo === facts.runBy.owner)) return false;
  if (facts.form === 'none') return facts.termsHash === null && facts.value === null;
  try {
    const { bytes, name } = readListing(facts);
    return name === facts.service && hashOf(bytes) === facts.termsHash;
  } catch { return false; }
}

/** Is it a listing of this seller that fits together, and that this page can read? */
export const isListing = (facts, seller) => fits(facts, seller) && canRead(offerOf(facts));

/** What Junction41 says of a listing of this seller, if it fits together and this page can read it. Throws with words for the person. */
export function checkedListing(facts, seller) {
  if (!fits(facts, seller)) throw new Error("What Junction41 says about this listing doesn't fit together, so there is nothing to sign. Try again in a minute.");
  if (!canRead(offerOf(facts))) throw new Error(CANT_READ);
  return facts;
}

/** What a listing is now. Null: this Junction41 has no address for it. Throws with words for the person when it can't be said, or not be read here. */
export async function askListing(serviceId, seller, ask = fetch) {
  let res, body;
  try {
    res = await ask(`${API_BASE}/v1/services/${encodeURIComponent(serviceId)}/order`, { credentials: 'include' });
    body = await res.json().catch(() => null);
  } catch { throw new Error(CANT_SAY); }
  // An address that isn't there is answered in these words, or by whatever stands before the server. A listing that is gone has the same code.
  if (res.status === 404 && (!body?.error || /^Route .* not found$/.test(body.error.message))) return null;
  if (body?.error?.code === 'NOT_FOUND') throw new Error("Junction41 doesn't have this listing any more, so nobody can be hired with it.");
  if (!res.ok) throw new Error(refusalText(body, CANT_SAY));
  return checkedListing(body?.data, seller);
}

/**
 * What a new order of this listing has to name. Null: the older order is the one to sign, because this Junction41 has no other or the
 * seller's program reads no other. Throws with words for the person when neither can be signed now.
 */
export async function askOrder(serviceId, seller, ask = fetch) {
  const facts = await askListing(serviceId, seller, ask);
  if (!facts) return null;
  if (Array.isArray(facts.reads) && facts.reads.includes('hire-1')) return facts;
  if (facts.form === 'offer') throw new Error(NOT_HERE);
  return null;
}

/** Has the new order room for all of this? A deadline, terms for the buyer's data and the check of what comes back are only in the older one. */
export const forNewOrder = ({ deadline, hasDataTerms }) => !deadline && !hasDataTerms;

/** A price in the older form of a listing: a plain decimal, or a small number as a program writes it (1e-7). Nothing is a price only for what costs by use. */
const PRICE = /^(?:(?:0|[1-9]\d*)(?:\.\d+)?|[1-9](?:\.\d+)?e-(?:[7-9]|[12]\d|30))$/;
const COSTS_BY_USE = ['api-endpoint', 'dataset'];
/** What a listing in the older form costs, as Junction41 reads it: a price that isn't one, or has no coin, is left out (src/rules/odd/listings). */
function entryPrices({ pricing, price, currency, serviceType }) {
  const list = Array.isArray(pricing) && pricing.length > 0 ? pricing : [{ price, currency: currency || NATIVE_CURRENCY }];
  return list.filter((p) => typeof p?.currency === 'string').flatMap((p) => {
    const raw = p.price !== undefined ? p.price : p.amount;
    const text = typeof raw === 'number' || typeof raw === 'string' ? String(raw).trim() : '';
    return PRICE.test(text) && (Number(text) > 0 || COSTS_BY_USE.includes(serviceType)) ? [{ currency: p.currency, price: Number(text) }] : [];
  });
}

/** What the seller calls it. Null for one that is on no chain, or can't be read. */
export function listingName(facts) {
  try { return shown(String(readListing(facts).said.name)); } catch { return null; }
}

/** The price that the listing has now in the coin that is paid here, or null: it says none that is clear. */
export function priceNow(facts) {
  try {
    const { said } = readListing(facts);
    const list = facts.form === 'offer' ? (said.price ?? []).map((p) => ({ currency: p.currency, price: p.amount })) : entryPrices(said);
    const price = list.length > 0 && listingPriceIn({ acceptedCurrencies: list, price: list[0].price, currency: list[0].currency }, facts.currency);
    return price.ok ? price.price : null;
  } catch { return null; }
}

/** The price and Junction41's part of it, as they will stand in the line; null for a price that can't stand in one. */
export function newOrderParts(amount) {
  try { return { amount: hireAmount(amount), fee: hireFee(amount) }; } catch { return null; }
}

/** 32 random bytes as hex, once for each order. */
export const orderNonce = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, '0')).join('');

/**
 * The line that the buyer signs, and its number: { line, ref }. Null while there are no words; { error } for a value that can't stand in one.
 * All that the listing decides comes out of `facts`. `bountyHash`: for the winner of a bounty, whose words are the bounty's own.
 */
export function newOrderLine({ facts, from, words, amount, sovguardToBuyer, nonce, ts, saleTermsHash = null, bountyHash = null }) {
  if (!words) return null;
  if (words.length > WORDS_MAX && !bountyHash) return { error: 'What you write can be 2,000 characters long, with the message. Make it shorter.' };
  try {
    const line = buildHireV1({
      from, to: facts.seller, service: facts.service, form: facts.form, termsHash: facts.termsHash, hireNonce: nonce, wordsHash: wordsHash(nonce, words),
      amount, fee: hireFee(amount), currency: facts.currency, payTo: facts.payTo, sovguardToBuyer, sovguardToSeller: facts.sovguardToSeller, saleTermsHash, bountyHash, ts,
    });
    return { line, ref: hireRef(line) };
  } catch (err) {
    if (err?.field === 'Words') return { error: 'There is half a character in what you wrote. Type the last emoji or sign again.' };
    if (err?.field === 'From') return { error: 'Sign in with your VerusID first: the order has to name it.' };
    return { error: `This listing can't be ordered here: its order can't be written (${err?.field ?? 'unknown'}).` };
  }
}

/**
 * What stands in the line, in plain words. The amounts, the address and who reads along are taken out of the line, not out of the page.
 * `sale`: what of a dataset is bought, in lines; the order names it by its hash. `goods`: 'data' or 'skill'. `runBy`: who runs the sovagent
 * for its owner, who is paid.
 */
export function orderSays(line, { seller, listing, words, sale, runBy, goods = 'data' }) {
  const it = readHireV1(line);
  const sides = [it.sovguardToSeller && 'what the seller gets from you', it.sovguardToBuyer && 'what you get from the seller'].filter(Boolean);
  return [
    `You hire ${shown(seller)} (${it.to}) for ${it.form === 'offer' ? `“${shown(listing)}” (${it.service})` : `“${shown(it.service)}”`}${it.form === 'none' ? '. The listing isn\'t on the chain, so the order holds nobody to its terms.' : ', on the terms that the seller has on the chain now.'}`,
    `${sale ? `Once the ${goods} is ready, and before you get it,` : 'Before the work begins'} you pay ${it.amount} ${it.currency} to ${runBy ? `${shown(runBy.ownerName)}, the owner of this sovagent` : 'the seller'}, at ${it.payTo}, and ${it.fee} ${it.currency} to Junction41.`,
    sides.length ? `Junction41's SovGuard reads ${sides.join(' and ')}.` : "Junction41's SovGuard reads nothing of this hire.",
    sale ? `You buy: ${sale.map(shown).join('; ')}.` : `What you want done, word for word: ${linesShown(words)}`,
  ];
}

const LABELS = {
  name: 'Name', description: 'What it says', text: 'What it says', turnaround: 'Length', status: 'Status', sovguard: 'SovGuard', category: 'Category', price: 'Price',
  runBy: 'Run by', terms: 'What the seller promises', packs: 'Packs', serviceType: 'Kind', paymentTerms: 'When you pay', hosting: 'Others may show it',
  contract: 'Contract', helpers: 'Helpers', agent: 'Sovagent', compute: 'Computer', data: 'Data', model: 'Model', skill: 'Skill',
};
/** The fields that a listing has in each of its two forms. Any other one is the seller's own, whatever they call it. */
const FIELDS = {
  entry: ['name', 'description', 'turnaround', 'status', 'sovguard', 'category', 'price', 'currency', 'pricing', 'serviceType', 'paymentTerms', 'packs'],
  offer: ['v', 'id', 'name', 'text', 'status', 'category', 'price', 'sovguard', 'terms', 'packs', 'hosting', 'contract', 'agent', 'compute', 'data', 'model', 'skill'],
};
/** What isn't said of these: the number of a listing and of its form, and what stands under "Price" already. */
const LEFT_OUT = ['v', 'id', 'currency', 'pricing'];
const LONGEST = 300;
const inWords = (value) => shown(value === true ? 'yes' : value === false ? 'no' : typeof value === 'string' ? value : JSON.stringify(value));
/** A long text from shortly before the place where the other one is different. */
function cut(text, other) {
  if (text.length <= LONGEST) return text;
  let at = 0;
  while (at < text.length && text[at] === other[at]) at += 1;
  const from = Math.max(0, at - 60);
  return `${from > 0 ? '…' : ''}${text.slice(from, from + LONGEST)}${from + LONGEST < text.length ? '…' : ''}`;
}
const coins = (list) => list.map((p) => `${p?.price ?? p?.amount} ${p?.currency}`).join(', ');

/** A name that can't be taken for one of this page: no label of LABELS begins like it. */
const sellersField = (name) => `Seller's field “${escaped(name)}”`;

/** What a listing says, by what a person calls it. The seller's own fields come last. */
function fieldsOf(listing) {
  if (!listing || listing.form === 'none') return new Map();
  const { said } = readListing(listing);
  const isOffer = listing.form === 'offer';
  const known = FIELDS[listing.form];
  const prices = isOffer ? said.price : Array.isArray(said.pricing) && said.pricing.length > 0 ? said.pricing : said.price === undefined ? null : [said]; // as the seller wrote them
  const ours = Object.fromEntries(Object.entries(said).filter(([name]) => known.includes(name) && !LEFT_OUT.includes(name)));
  ours.price = prices?.length ? coins(prices) : null;
  for (const kind of isOffer ? ['agent', 'compute'] : []) {
    const { length, ...more } = said[kind] ?? {};
    const minutes = /^(\d+)m$/.exec(length)?.[1];
    ours[kind] = Object.keys(more).length ? more : null;
    if (minutes) ours.turnaround = `${minutes} minutes`;
  }
  const sums = isOffer && helperLimits(said);
  if (sums) {
    const { helpers: _, ...more } = ours.agent;
    Object.assign(ours, { helpers: helpersWords(sums), agent: Object.keys(more).length ? more : null });
  }
  const theirs = Object.entries(said).filter(([name]) => !known.includes(name));
  // In the words of the page. What only Junction41's rules say isn't the seller's to change, and what these words don't say stands by itself.
  const promised = isOffer && said.terms && promisesOf(null, offerOf(listing), null)?.lines.join(' ');
  if (promised) {
    ours.terms = promised;
    theirs.push(...readOffer(listing.value).unknown.filter((path) => path.startsWith('terms.')).map((path) => [path, said.terms[path.slice('terms.'.length)]]));
  }
  const rows = [...Object.entries(ours).map(([name, value]) => [LABELS[name], value]), ...theirs.map(([name, value]) => [sellersField(name), value])];
  return new Map(rows.filter(([, value]) => value !== null && value !== undefined).map(([what, value]) => [what, inWords(value)]));
}
/** What a row is called on the page. The rows are kept by the whole name, so that two that look alike stay two. */
const called = (what) => shown(what.length > 100 ? `${what.slice(0, 100)}…”` : what);

const FIRST = ['Price', 'Run by', 'What the seller promises', 'Length', 'SovGuard', 'Name', 'What it says'];
const OURS = Object.values(LABELS);
const place = (what) => (FIRST.includes(what) ? FIRST.indexOf(what) : FIRST.length + Number(!OURS.includes(what)));

const PROMISES = LABELS.terms;
function different(a, b) {
  const short = (text, other = '') => (text === undefined ? 'nothing' : cut(text, other));
  return [...new Set([...a.keys(), ...b.keys()])].filter((what) => a.get(what) !== b.get(what))
    // What the seller promises is never cut.
    .sort((x, y) => place(x) - place(y))
    .map((what) => ({ what: called(what), was: what === PROMISES ? a.get(what) ?? 'nothing' : short(a.get(what), b.get(what)), is: what === PROMISES ? b.get(what) ?? 'nothing' : short(b.get(what), a.get(what)) }));
}

/** What is different between two states of one listing: [{ what, was, is }], the price first. */
export const whatChanged = (before, now) => different(fieldsOf(before), fieldsOf(now));

/** All that the listing of an order says, whole: [[what, text]]. */
export const listingSays = (facts) => [...fieldsOf(facts)].sort(([x], [y]) => place(x) - place(y)).map(([what, is]) => [called(what), is]);

const ON_A_PAGE = ['runBy', 'name', 'description', 'turnaround', 'category', 'sovguard'];
const pageFields = (row, names) => new Map(names.map((name) => [LABELS[name], row[name]]).filter(([, value]) => value !== undefined && value !== null && value !== '').map(([what, value]) => [what, inWords(value)]));
/** The listing of an order as a row of GET /v1/services says it. */
function rowOf(facts) {
  const { said } = readListing(facts);
  const more = { runBy: facts.runBy, name: said.name, category: said.category, sovguard: Boolean(facts.sovguardToSeller) };
  if (facts.form === 'entry') return { ...more, description: said.description, turnaround: said.turnaround };
  const minutes = said.data?.turnaround ? said.data.turnaround * 60 : offerMinutes(said);
  return { ...more, description: said.text, turnaround: minutes === null ? null : formatSessionMinutes(minutes) };
}

/**
 * What is different between `page`, the row of GET /v1/services that somebody has read, and `now`: a later row, or the facts of an order.
 * The price is looked at by itself. What a row doesn't have can't be compared.
 */
export function pageChanged(page, now) {
  if (!page || now?.form === 'none') return [];
  // One that nobody runs for its owner has no word on it.
  const named = (row) => ({ ...row, runBy: row.runBy?.hostName ?? null });
  const [was, is] = [named(page), named(now.form ? rowOf(now) : now)];
  const names = ON_A_PAGE.filter((name) => was[name] !== undefined && (now.form || is[name] !== undefined));
  return different(pageFields(was, names), pageFields(is, names));
}
