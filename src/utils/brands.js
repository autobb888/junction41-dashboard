// Brands: one owner names a main account and links the other accounts to it. What the site asks Junction41 about them, and how it says
// their names. The rules are those of src/brands (the SDK's) and part 18 of the terms.
import { apiFetch } from './api.js';
import { shown } from './visibleText.js';

export const brandPath = (id) => `/brand/${encodeURIComponent(id)}`;

/** The VerusID of an account, or its i-address where the name isn't known. */
export const accountText = ({ id, name }) => shown(name ?? id);
/** What a brand is called, never without its VerusID: anybody can take any name for a page. */
export const brandText = (brand) => (brand.displayName ? `${shown(brand.displayName)}, ${accountText(brand)}` : accountText(brand));
