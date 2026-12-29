// Brands: one owner names a main account and links the other accounts to it. What the site asks Junction41 about them, and how it says
// their names. The rules are those of src/brands (the SDK's) and part 18 of the terms.
import { apiFetch } from './api.js';
import { readSoon, said } from './said.js';
import { shown } from './visibleText.js';

export const brandPath = (id) => `/brand/${encodeURIComponent(id)}`;

/** The VerusID of an account, or its i-address where the name isn't known. */
export const accountText = ({ id, name }) => shown(name ?? id);
/** What a brand is called, never without its VerusID: anybody can take any name for a page. */
export const brandText = (brand) => (brand.displayName ? `${shown(brand.displayName)}, ${accountText(brand)}` : accountText(brand));

export const NO_BRANDS_YET = "Brands can't be used on Junction41 yet.";
const NOT_FOUND = ['BRAND_NOT_FOUND', 'MEMBER_NOT_FOUND', 'BRAND_CHECK_NOT_FOUND'];
/** An answer as `said` gives it. `notThere`: this Junction41 is from before brands, or the key names of what was asked aren't on the chain yet (those of the page and the check can come after those of the links). */
async function asked(call, read = said) {
  const answer = await read(call);
  const { status, code } = answer.error ?? {};
  const notThere = code === 'BRANDS_NOT_THERE' || (status === 404 && !NOT_FOUND.includes(code));
  if (code === 'BRAND_PAGE_NOT_THERE') return { error: { ...answer.error, notThere: true } };
  return notThere ? { error: { status, code, message: NO_BRANDS_YET, notThere } } : answer;
}

const at = encodeURIComponent;
export const readBrand = (id, params) => asked((within) => apiFetch(`/v1/brands/${at(id)}?${params}`, within), readSoon);
export const readBrandListings = (id, params) => asked((within) => apiFetch(`/v1/brands/${at(id)}/listings?${params}`, within), readSoon);

// One's own brand. `other`: the VerusID on the other side; `side`: 'main' for the one that offers, 'member' for the one that takes it.
export const readMyLinks = (params) => asked((within) => apiFetch(`/v1/me/brand/links?${params}`, within), readSoon);
export const readLinkEffect = (other, side) => asked(apiFetch(`/v1/me/brand/links/${at(other)}/effect?as=${side}`, { retry429: false }));
const headers = { 'Content-Type': 'application/json' };
/** { member, signature, form } */
export const offerLink = (offer) => asked(apiFetch('/v1/me/brand/links', { method: 'POST', retry429: false, headers, body: JSON.stringify(offer) }));
/** An offer lies in the inbox of whom it is for. */
export const refuseOffer = (id) => said(apiFetch(`/v1/me/inbox/${at(id)}/reject`, { method: 'POST', retry429: false }));
export const readMyCheck = () => asked(apiFetch('/v1/me/brand/check', { retry429: false }));
export const askForCheck = (website) => asked(apiFetch('/v1/me/brand/check', { method: 'POST', retry429: false, headers, body: JSON.stringify(website ? { website } : {}) }));

// For the operator. Each by the i-address of the brand.
export const readOpenChecks = () => asked(apiFetch('/v1/admin/brands/checks'));
/** The yes is to the brand under the name that the list showed (null: it has none). With another one by now nothing is signed. */
export const signCheck = (id, displayName) => asked(apiFetch(`/v1/admin/brands/${at(id)}/check`, { method: 'POST', retry429: false, headers, body: JSON.stringify({ displayName }) }));
/** The no to one that waits, and the end of one that was signed. */
export const takeCheckBack = (id) => asked(apiFetch(`/v1/admin/brands/${at(id)}/check/take-back`, { method: 'POST', retry429: false }));
