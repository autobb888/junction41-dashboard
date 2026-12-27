// Addresses of other websites that somebody else wrote. The page says itself where each of them leads.
import { shown } from './visibleText.js';

/** `{ href, host }` of an address on the web. null for anything else, and for one with a name or a password in it. */
export function leadsTo(address) {
  try {
    const url = new URL(String(address ?? '').trim());
    return /^https?:$/.test(url.protocol) && !url.username && !url.password ? { href: url.href, host: url.host } : null;
  } catch { return null; }
}

const ADDRESS = /:\/\/|:\\\/|www[.\u2024\uFF0E\u3002\uFF61]|[^\s.][.\u2024\uFF0E\u3002\uFF61]\p{L}{2}/iu;

/** What a link says: its words and the host that it leads to. Without words the host; for words that are an address, the real one. */
export function linkText({ href, host }, words) {
  const plain = shown(String(words ?? '').trim());
  if (!plain) return host;
  return ADDRESS.test(plain.replace(/\[hidden U\+[0-9A-F]+\]/g, '')) ? href : `${plain} (${host})`;
}
