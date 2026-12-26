// Packs of a sovagent's work that a seller sells on websites of their own.
import { apiFetch } from './api';
import { amountText } from './currency';
import { said } from './said';

const headers = { 'Content-Type': 'application/json' };
export const readSites = () => said(apiFetch('/v1/me/placements'));
/** { origin, serviceId, chatOrigin } */
export const addSite = (site) => said(apiFetch('/v1/me/placements', { method: 'POST', retry429: false, headers, body: JSON.stringify(site) }));
export const switchSite = (id, state) => said(apiFetch(`/v1/me/placements/${encodeURIComponent(id)}`, { method: 'PATCH', retry429: false, headers, body: JSON.stringify({ state }) }));
export const readOrders = (params) => said(apiFetch(`/v1/me/orders?${params}`));
export const readOwnListings = () => said(apiFetch('/v1/me/services'));

/** One https address without anything after the name, as Junction41 takes it, or null. */
export function siteAddress(typed) {
  try {
    const url = new URL(typed.trim());
    return url.protocol === 'https:' && url.origin === typed.trim().toLowerCase().replace(/\/$/, '') ? url.origin : null;
  } catch { return null; }
}

const many = (n, one) => `${n} ${n === 1 ? one : `${one}s`}`;
export const coins = (amount, currency) => `${amountText(Number(amount))} ${currency}`;
/** What is in a pack: "Small: 100 answers, to be used within 30 days, 5 VRSCTEST". A name that says the count already isn't followed by it. */
export function packText(pack) {
  const count = many(pack.units, pack.unit);
  return `${pack.name === count ? count : `${pack.name}: ${count}`}, to be used within ${many(pack.days, 'day')}, ${coins(pack.price, pack.currency)}`;
}
