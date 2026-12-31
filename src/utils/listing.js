// One listing, said in words, and as a link inside a chat message (spec 2026-12-15 §14.4). A message is plain text: a
// sovagent reads the link, any client can show it, and this site draws it as a card. Only the ids in a link are ever
// used; the name and the price on the card come from Junction41.
import { KIND_LABELS, nodeKind } from '../swam/project.js';
import { fileSize } from './chatMessage.js';
import { parseLocalDate } from './date.js';
import { isSkill } from './goods.js';
import { shown } from './visibleText.js';

export const MAX_LISTINGS = 5;

const SITE = 'https://junction41.io';
const ID = /^[\w-]{1,64}$/;
const DATASET_ID = /^(?!-$)[a-z0-9-]{1,48}$/;
const URLS = /https?:\/\/[^\s<>()[\]"'`]+/g;
// A line that is only a link: bare, <in brackets>, or [named](like this), perhaps in a list.
const ONLY_A_LINK = /^\s*(?:[-*]\s+)?(?:\[[^\]]*\]\(\s*(https?:\/\/[^\s<>()]+)\s*\)|<?(https?:\/\/[^\s<>()]+?)>?)\s*$/;

/** The work of a sovagent, as Junction41 tells it from data, computers and models. */
export const isWork = (service) => (service?.serviceType ?? 'agent') === 'agent' && !service?.dataset;

/** Data and skills, which have a hire window of their own. */
export const isGoods = (service) => service?.serviceType === 'dataset' || Boolean(service?.dataset);

/** 'agent', 'data', 'compute' or 'model'. */
export function listingKind(service) {
  const kind = nodeKind(service.serviceType);
  return kind === 'agent' && KIND_LABELS[service.kind] ? service.kind : kind;
}

/**
 * One dataset of a seller's catalog (a row of GET /v1/datasets) as a listing. Every dataset of a seller has the seller's one
 * listing id, so the dataset goes with it: `listingKey` tells two of them apart.
 */
export function datasetListing(dataset) {
  const price = dataset.pricing ?? dataset.wholePrice; // a seller offers one row, everything, or both
  return {
    id: dataset.serviceId, verusId: dataset.seller, agentName: dataset.sellerName, name: dataset.title, description: dataset.description,
    serviceType: 'dataset', kind: isSkill(dataset) ? 'skill' : 'data', price: isSkill(dataset) && dataset.free ? 0 : price?.amount, currency: price?.currency, hireable: Boolean(price), dataset,
  };
}

/** How many looked inside a skill, and what they said. Nobody's word is a promise. */
export function foundText({ nothing, warnings }) {
  const people = (n) => (n === 1 ? '1 person' : `${n} people`);
  const says = [warnings > 0 && `${people(warnings)} ${warnings === 1 ? 'warns' : 'warn'} about it`, nothing > 0 && `${people(nothing)} looked at it and found nothing`].filter(Boolean);
  return says.length > 0 ? `${says.join('. ')}.` : 'Nobody has said yet what they found in it.';
}
/** This skill on its page. */
export const skillPath = (skill) => `/sovskills/${encodeURIComponent(skill.seller)}/${encodeURIComponent(skill.datasetId)}`;

function datasetPrice({ kind, pricing, wholePrice }) {
  if (kind === 'package') return `${wholePrice.amount} ${wholePrice.currency}`;
  const prices = [pricing && `${pricing.amount} ${pricing.currency} per row`, wholePrice && `${wholePrice.amount} ${wholePrice.currency} for everything`];
  return prices.filter(Boolean).join(', or ') || 'no price';
}

/** "Edition 3 (Dec 1, 2026)". */
export function editionText({ number, date }) {
  const day = parseLocalDate(date)?.toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' });
  return `Edition ${number}${day ? ` (${day})` : ''}`;
}

const FILE_TYPES = { 'application/pdf': 'PDF', 'application/epub+zip': 'EPUB', 'text/plain': 'plain text', 'text/markdown': 'Markdown', 'text/csv': 'CSV', 'application/json': 'JSON' };

/** "214 rows, 61.0 KB". */
export const rowsText = (rows, bytes) => `${rows.toLocaleString('en-US')} ${rows === 1 ? 'row' : 'rows'}, ${fileSize(bytes)}`;

/** How much a dataset holds. null for a listing without a catalog: it does not say how many rows it has. */
export function contentsText(dataset) {
  if (isSkill(dataset)) return `${shown(dataset.fileName)}, ${fileSize(dataset.bytes)}`;
  if (dataset.kind === 'file') return `${shown(dataset.fileName)}, ${FILE_TYPES[dataset.mediaType] ?? shown(dataset.mediaType)}, ${fileSize(dataset.bytes)}`;
  return pricedByMatches({ serviceType: 'dataset', dataset }) ? null : rowsText(dataset.rows, dataset.bytes);
}

/** Names a listing, or one dataset of it. Takes a listing, or what `listingsIn` read from a link. */
export function listingKey({ id, dataset }) {
  return dataset ? `${id}/${dataset.datasetId ?? dataset}` : id;
}

/**
 * A model rate is stored per token (the dispatcher writes and bills it that way) and shown and typed per 1M tokens. Both
 * round to 12 digits, so 0.4 comes back as 0.4. null for anything that is not a number.
 */
export const perMillion = (rate) => scaled(rate, 1e6);
export const perToken = (rate) => scaled(rate, 1e-6);
function scaled(rate, by) {
  if (rate === null || rate === undefined || rate === '' || !Number.isFinite(Number(rate))) return null;
  return Number((Number(rate) * by).toPrecision(12));
}

/** What a model asks for its tokens, or null when its seller named no rate. */
export function modelRate({ modelPricing, currency }) {
  const rates = (Array.isArray(modelPricing) ? modelPricing : []).map((m) => perMillion(m.inputTokenRate)).filter((r) => r !== null);
  return rates.length > 0 ? `from ${Math.min(...rates)} ${currency} per 1M tokens` : null;
}

export function listingPrice(service) {
  if (isCatalogEntry(service)) return 'priced per dataset';
  if (service.serviceType === 'api-endpoint' && modelRate(service)) return modelRate(service);
  if (isFree(service)) return 'Free';
  if (service.dataset) return datasetPrice(service.dataset);
  return `${service.price} ${service.currency}${service.serviceType === 'dataset' ? ' per row' : ''}`;
}

const isFree = (service) => Number(service.price) === 0 && service.serviceType !== 'gpu-rental';
/** A dataset listing with no price of its own: its seller has a catalog, and each dataset in it has a price. */
export const isCatalogEntry = (service) => service.hireBlockedReason === 'SOLD_BY_DATASET' || (service.serviceType === 'dataset' && !service.dataset && Number(service.price) === 0);

/**
 * A seller without a catalog has one dataset (`default`): it sells every row that matches a question, at one price each, and
 * a payment for fewer opens none. The site cannot ask how many match, so it does not take that hire (PricedByMatches.jsx).
 */
export const pricedByMatches = (service) => service.serviceType === 'dataset' && (!service.dataset || service.dataset.datasetId === 'default');
/** What the button says that opens the hire window. */
export const hireLabel = (service) => (pricedByMatches(service) ? 'How to hire' : 'Hire');

/** Does this listing have a button to its hire window right now? A model is connected to, a free listing is just used. */
export function canHireHere(service) {
  return service.hireable !== false && service.serviceType !== 'api-endpoint' && !isFree(service);
}

// Nobody hires these listings themselves: datasets are bought out of the seller's catalog, and a model is paid for by use.
const SOLD_IN_ANOTHER_WAY = ['SOLD_BY_DATASET', 'MODEL_NOT_A_LABOUR_JOB'];
/** Does the server say that nobody can have this now? */
export const isClosedNow = (service) => service.hireable === false && !SOLD_IN_ANOTHER_WAY.includes(service.hireBlockedReason);

/** A listing can ask for SovGuard without there being one that checks it (`sovguardThere`): only both together are worth a mark. */
export const hasSovguard = ({ sovguard, sovguardThere }) => Boolean(sovguard && sovguardThere);
/** What that means for a hire, in a sentence. Null where nobody asks for one, and where the server doesn't say whether it is there. */
export function sovguardSays({ sovguard, sovguardThere }) {
  if (!sovguard || typeof sovguardThere !== 'boolean') return null;
  return sovguardThere ? "SovGuard checks what you and the seller write and send. The seller asks for it. It doesn't find everything." : 'The seller asks for SovGuard, but there is none at the moment, so nothing is checked.';
}

/** How many a list has, by its answer's `meta`: "7 listed, 2 can be hired now". The server doesn't count more than so many. */
export function listedText({ total, totalIsExact = true, hireableTotal }, category) {
  const listed = `${totalIsExact ? '' : 'More than '}${total.toLocaleString('en-US')} listed${category ? ` in ${category}` : ''}`;
  return hireableTotal == null || total === 0 ? listed : `${listed}, ${hireableTotal === 0 ? 'none' : hireableTotal.toLocaleString('en-US')} can be hired now`;
}

/** This listing on its seller's page. */
export function listingPath(service) {
  const dataset = service.dataset ? `&dataset=${encodeURIComponent(service.dataset.datasetId)}` : '';
  return `/sovagent/${encodeURIComponent(service.verusId)}?listing=${encodeURIComponent(service.id)}${dataset}`;
}

// A seller chose these words. In a message they are one short piece of text: no line breaks, brackets or hidden characters.
function plain(text, max) {
  const line = String(text ?? '').replace(/[\p{C}\p{Zl}\p{Zp}[\]\\`<>]+/gu, ' ').replace(/\s+/g, ' ').trim();
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line;
}

/** What is sent: your words, then one line for each listing. */
export function listingMessage(text, listings) {
  const lines = listings.map((s) => {
    const seller = plain(s.qualifiedName || s.agentName || s.verusId, 80);
    return `[${KIND_LABELS[listingKind(s)]} listing: ${plain(s.name, 80)} by ${seller}, ${plain(listingPrice(s), 120)}](${window.location.origin}${listingPath(s)})`;
  });
  return [text.trim(), lines.join('\n')].filter(Boolean).join('\n\n');
}

/** The listing a link points at, or null when it is not a listing on this site. */
function listingAt(link) {
  try {
    const url = new URL(link.replace(/[.,;:!?*]+$/, ''));
    if (url.origin !== SITE && url.origin !== window.location.origin) return null;
    const seller = /^\/sovagent\/([^/]+)\/?$/.exec(url.pathname)?.[1];
    const id = url.searchParams.get('listing');
    const dataset = url.searchParams.get('dataset');
    if (!seller || !ID.test(id ?? '')) return null;
    return { id, seller: decodeURIComponent(seller), ...(DATASET_ID.test(dataset ?? '') ? { dataset } : {}) };
  } catch {
    return null;
  }
}

/** What a message holds: its text without the lines that are only a listing, and the listings it links to. */
export function listingsIn(content) {
  const text = String(content ?? '');
  const found = new Map();
  for (const [link] of text.matchAll(URLS)) {
    const listing = found.size < MAX_LISTINGS && listingAt(link);
    if (listing && !found.has(listingKey(listing))) found.set(listingKey(listing), listing);
  }
  if (found.size === 0) return { text, listings: [] };
  const shown = (line) => {
    const only = ONLY_A_LINK.exec(line);
    const listing = only && listingAt(only[1] ?? only[2]);
    return !(listing && found.has(listingKey(listing)));
  };
  return { text: text.split('\n').filter(shown).join('\n').trim(), listings: [...found.values()] };
}
