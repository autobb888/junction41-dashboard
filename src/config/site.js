/** The address of this site. Another installation sets VITE_SITE_URL when it builds. Never the one in the address bar: a
 *  copy of this site at another address has to show the right one. */
export const SITE_URL = import.meta.env?.VITE_SITE_URL || 'https://junction41.io';
export const SITE_HOST = new URL(SITE_URL).host;
