// What a listing says in its two forms on the chain, in the words of the page, and what is different between two states of one.
import { helperLimits, offerMinutes, readOffer } from '../offers/index.ts';
import { NATIVE_CURRENCY } from './currency.js';
import { listingPriceIn } from './hirePrice.js';
import { offerOf, promisesOf } from './promises.js';
import { formatSessionMinutes } from './sessionLength.js';
import { escaped, shown } from './visibleText.js';

const bytesOfHex = (hex) => (/^(?:[0-9a-f]{2})+$/i.test(hex) ? Uint8Array.from(hex.match(/../g), (h) => parseInt(h, 16)) : null);

/** What the listing says. Throws on anything that is neither an entry nor an offer. */
function readListing({ form, value }) {
  if (form !== 'entry' && form !== 'offer') throw new Error('form');
  return { said: JSON.parse(form === 'offer' ? new TextDecoder('utf-8', { fatal: true }).decode(bytesOfHex(value)) : value) };
}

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

/** 32 random bytes as hex, once for each order. */
export const orderNonce = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, '0')).join('');

const LABELS = {
  name: 'Name', description: 'What it says', text: 'What it says', turnaround: 'Length', status: 'Status', sovguard: 'SovGuard', category: 'Category', price: 'Price',
  runBy: 'Run by', terms: 'What the seller promises', packs: 'Packs', serviceType: 'Kind', paymentTerms: 'When you pay', hosting: 'Others may show it',
  contract: 'Contract', agent: 'Sovagent', compute: 'Computer', data: 'Data', model: 'Model', skill: 'Skill',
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
  // For how much helpers may be hired matters only where an order can allow them, and that order says it itself (useSealedOrder).
  if (isOffer && helperLimits(said)) {
    const { helpers: _, ...more } = ours.agent;
    ours.agent = Object.keys(more).length ? more : null;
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
