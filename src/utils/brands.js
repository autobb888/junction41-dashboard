// Brands: one owner names a main account and links the other accounts to it. What the site asks Junction41 about them, and how it says
// their names. The rules are those of src/brands (the SDK's) and part 18 of the terms.
import { apiFetch } from './api.js';
import { said } from './said.js';
import { shown } from './visibleText.js';

export const brandPath = (id) => `/brand/${encodeURIComponent(id)}`;

/** The VerusID of an account, or its i-address where the name isn't known. */
export const accountText = ({ id, name }) => shown(name ?? id);
/** What a brand is called, never without its VerusID: anybody can take any name for a page. */
export const brandText = (brand) => (brand.displayName ? `${shown(brand.displayName)}, ${accountText(brand)}` : accountText(brand));

export const NO_BRANDS_YET = 'There are no brands on Junction41 yet.';
const NOT_FOUND = ['BRAND_NOT_FOUND', 'MEMBER_NOT_FOUND', 'BRAND_CHECK_NOT_FOUND'];
/** An answer as `said` gives it. `notThere`: this Junction41 is from before brands, or their key names aren't on the chain yet. */
async function asked(call) {
  const answer = await said(call);
  const { status, code } = answer.error ?? {};
  const notThere = code === 'BRANDS_NOT_THERE' || (status === 404 && !NOT_FOUND.includes(code));
  return notThere ? { error: { status, code, message: NO_BRANDS_YET, notThere } } : answer;
}

const at = encodeURIComponent;
export const readBrand = (id, params) => asked(apiFetch(`/v1/brands/${at(id)}?${params}`, { retry429: false }));
export const readBrandListings = (id, params) => asked(apiFetch(`/v1/brands/${at(id)}/listings?${params}`, { retry429: false }));
