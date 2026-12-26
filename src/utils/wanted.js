// "Data wanted" on SovBounties: cards that say which data somebody would buy. What a card may hold, and how well a dataset
// fits it, is the shared rules' (src/sovdata/shared/wanted.ts). Here is how the site asks Junction41, and what people read.
import { checkWantedCard, WANTED, WANTED_COUNTRIES } from '../sovdata/shared/index.ts';
import { apiFetch } from './api.js';
import { parseLocalDate } from './date.js';
import { shown, spaced } from './visibleText.js';

const FAILED = 'Junction41 didn’t answer. Try again in a moment.';

/** An answer as { data, nextCursor? }, or { error: { status, code, message } }. Never throws. */
async function said(asked) {
  try {
    const res = await asked;
    const body = await res.json().catch(() => null);
    if (res.ok && body?.data) return body;
    return { error: { status: res.status, code: body?.error?.code, message: body?.error?.message || FAILED } };
  } catch {
    return { error: { message: FAILED } };
  }
}

// Who has done all that a day allows is told to come back tomorrow: never wait for that here (retry429).
const headers = { 'Content-Type': 'application/json' };
const at = encodeURIComponent;
export const readCards = (params) => said(apiFetch(`/v1/wanted?${params}`, { retry429: false }));
export const readMyCards = (params) => said(apiFetch(`/v1/me/wanted?${params}`, { retry429: false }));
export const readOneCard = (id) => said(apiFetch(`/v1/wanted/${at(id)}`, { retry429: false }));
export const postCard = (card) => said(apiFetch('/v1/wanted', { method: 'POST', retry429: false, headers, body: JSON.stringify(card) }));
export const joinCard = (id) => said(apiFetch(`/v1/wanted/${at(id)}/me-too`, { method: 'POST', retry429: false }));
export const leaveCard = (id) => said(apiFetch(`/v1/wanted/${at(id)}/me-too`, { method: 'DELETE', retry429: false }));
export const answerCard = (id, datasetId) => said(apiFetch(`/v1/wanted/${at(id)}/answers`, { method: 'POST', retry429: false, headers, body: JSON.stringify({ datasetId }) }));
export const takeBack = (id, datasetId) => said(apiFetch(`/v1/wanted/${at(id)}/answers/${at(datasetId)}`, { method: 'DELETE', retry429: false }));
export const reportCard = (id, report) => said(apiFetch(`/v1/wanted/${at(id)}/report`, { method: 'POST', retry429: false, headers, body: JSON.stringify(report) }));
/** A listing or a skill: { kind, id, reason }. */
export const reportThing = (report) => said(apiFetch('/v1/reports', { method: 'POST', retry429: false, headers, body: JSON.stringify(report) }));
// For the operator.
export const hideCard = (id) => said(apiFetch(`/v1/admin/wanted/${at(id)}/hide`, { method: 'POST' }));
export const showCard = (id) => said(apiFetch(`/v1/admin/wanted/${at(id)}/hide`, { method: 'DELETE' }));
/** { kind, id, reason }; without a reason (null) it is shown again. */
export const hideThing = (what) => said(apiFetch('/v1/admin/hidden', { method: 'POST', headers, body: JSON.stringify(what) }));

/** [reason, words] for a report. The reasons are the rules' (WANTED_REPORTS). */
export const REASONS = [
  ['unlawful', 'It is against the law'], ['private_person', 'It is about a private person'], ['advertising', 'It is advertising'], ['dishonest', 'It isn’t honest'],
];

const count = (n) => n.toLocaleString('en-US');
const dayText = (date) => parseLocalDate(date)?.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }) ?? date;
export const openUntil = (card) => dayText(card.endsOn);

const names = new Intl.DisplayNames(['en'], { type: 'region' });
export const countryName = (code) => (code === 'world' ? 'Anywhere' : names.of(code));
/** [code, name] of every country, by name. */
export const COUNTRIES = WANTED_COUNTRIES.map((code) => [code, countryName(code)]).sort((a, b) => a[1].localeCompare(b[1], 'en'));

export const COLUMN_TYPES = [['string', 'Text'], ['number', 'Number'], ['boolean', 'Yes or no']];

/** The form before anything is typed. A column's `id` only tells the lines of the form apart. */
export const emptyCard = () => ({
  topic: '', country: 'world', place: '', placeFrom5: true, columns: [{ id: 1, name: '', type: 'string' }], freshDays: '', maxPrice: '', rows: '',
});

const clean = (text) => spaced(text).trim();
const number = (text) => (/^\d{1,9}$/.test(clean(text)) ? Number(clean(text)) : clean(text));
/** 00.0100 and .01 are 0.01. What is no such number stays as it is, to be refused. */
function decimal(text) {
  const [, whole, part] = clean(text).match(/^(?=.*\d)0*(\d*)(?:\.(\d*?)0*)?$/) ?? [null];
  return whole === undefined ? clean(text) : `${whole || '0'}${part ? `.${part}` : ''}`;
}

// The shared rules name these fields as a program knows them.
const IN_WORDS = {
  maxPrice: 'Write a price like 0.01, with a point: 0.0001 or more, and at most four digits after the point.',
  freshDays: `Write a whole number of days from 1 to ${count(WANTED.freshDays)}, or leave it empty.`,
  rows: `Write a whole number from 1 to ${count(WANTED.rows)}, without a comma.`,
};

/** What is typed as the card that is sent: { card }, or { field, message } for the first thing that is wrong. */
export function readCard(form) {
  const columns = form.columns.map(({ name, type }) => ({ name: clean(name), type })).filter((c) => c.name !== '');
  if (clean(form.topic) !== '' && columns.length === 0) return { field: 'columns', message: 'Name at least one column.' };
  const place = clean(form.place);
  const verdict = checkWantedCard({
    topic: clean(form.topic), country: form.country, place, placeFrom5: place !== '' && form.placeFrom5, columns,
    freshDays: clean(form.freshDays) === '' ? null : number(form.freshDays), maxPrice: decimal(form.maxPrice), rows: number(form.rows),
  });
  return verdict.ok ? { card: verdict.card } : { field: verdict.field, message: IN_WORDS[verdict.field] ?? verdict.message };
}

function whereText({ country, place, placeHidden }) {
  if (placeHidden) return `${countryName(country)}. The place shows once ${WANTED.placeFrom} of those who ask have bought here before.`;
  if (!place) return countryName(country);
  return country === 'world' ? shown(place) : `${countryName(country)}, ${shown(place)}`;
}

function askedText({ asked, askedBought }) {
  if (asked === 1) return `by 1 person${askedBought ? ' who has bought here before' : ''}`;
  return `by ${count(asked)} people${askedBought ? `, ${count(askedBought)} of them ${askedBought === 1 ? 'has' : 'have'} bought here before` : ''}`;
}

const daysText = (days) => `at most ${count(days)} ${days === 1 ? 'day' : 'days'}`;

/** What a card says, as [name, words]. The topic and the columns are drawn apart from it. */
export const cardFacts = (card) => [
  ['Where', whereText(card)],
  ['Pays', `up to ${card.maxPrice} ${card.currency} for a row`],
  ['Rows', count(card.rows)],
  ['Age', card.freshDays === null ? 'any' : daysText(card.freshDays)],
  ['Asked', askedText(card)],
];

const listed = (texts) => (texts.length > 1 ? `${texts.slice(0, -1).join(', ')} or ${texts.at(-1)}` : texts[0]);

function columnsLine({ columns, missing }, all) {
  if (missing.length > 0) return `Has ${columns} of ${all} columns, not ${listed(missing.map(shown))}`;
  return { 1: 'Has the column', 2: 'Has both columns' }[all] ?? `Has all ${all} columns`;
}

const PRICE = { fits: 'The price fits', higher: 'Costs more than asked', 'other currency': 'Priced in another currency', unknown: 'The price isn’t known' };

function ageLine({ age, date }, card) {
  if (card.freshDays === null) return date && `From ${dayText(date)}`;
  return { fits: `New enough: ${dayText(date)}`, older: `Older than asked: ${dayText(date)}`, unknown: 'Doesn’t say how old it is' }[age];
}

/** How well a dataset fits a card, line by line: { ok, text }. */
export const fitLines = (fit, card) => [
  { ok: fit.missing.length === 0, text: columnsLine(fit, card.columns.length) },
  { ok: fit.price === 'fits', text: PRICE[fit.price] },
  { ok: fit.age === 'fits', text: ageLine(fit, card) },
  { ok: fit.rows === 'fits', text: fit.rows === 'fits' ? 'Enough rows' : 'Fewer rows than asked' },
].filter((line) => line.text);
