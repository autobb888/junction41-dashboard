// Test-only: what Junction41 has of data and skills, for hireServer.js: the catalog, the way to the seller's door, and the sealed parts of an order. The seller
// is one of dataSeller.js.
import { bytesToHex } from '@noble/hashes/utils.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { codeOf } from './payCodes.js';

const list = (parts) => parts.map((part, i) => ({ no: i + 1, bytes: part.length, sha256: bytesToHex(sha256(part)) }));

/** The answer to `route`, or null. `mine(id)`: the hire, for one of the two. `changed`: { [part no]: bytes } in place of what was stored. `code(url)`: another payment code than the right one. */
export async function saleRoutes(server, { route, body, refusal, mine, viewOf }) {
  const [, table, sellerId, id, edition] = route.match(/^GET \/v1\/(datasets|skills)\/(\w+)\/([\w-]+)(?:\?edition=(\d+))?$/) ?? [];
  const sellerOf = (who) => Object.values(server.listings).find((s) => s.id === who && s.page);
  const all = /^GET \/v1\/datasets\?seller=(\w+)&limit=\d+(?:&cursor=(\d+))?$/.exec(route);
  if (all) { // one on a page, so that whoever reads it has to read on
    const [items, at] = [sellerOf(all[1])?.list() ?? [], Number(all[2] ?? 0)];
    return { body: { data: items.slice(at, at + 1), nextCursor: at + 1 < items.length ? String(at + 1) : null, sellerCatalogState: 'verified' } };
  }
  if (table) {
    const seller = sellerOf(sellerId);
    const page = edition ? seller?.editions[id]?.[edition] : seller?.page(id);
    const is = page && (page.kind === 'package') === (table === 'skills');
    return is ? { body: { data: structuredClone(page) } } : refusal(404, edition ? 'EDITION_NOT_FOUND' : table === 'skills' ? 'SKILL_NOT_FOUND' : 'DATASET_NOT_FOUND');
  }
  const asked = /^POST \/v1\/datasets\/(\w+)\/question$/.exec(route)?.[1];
  if (asked) {
    const seller = sellerOf(asked);
    if (!seller) return refusal(404, 'DATASET_NOT_FOUND');
    if (Object.keys(body).sort().join() !== 'packet,v,wrap') return refusal(400, 'SEALED_QUESTION_FORM');
    const own = await seller.door?.(body);
    if (own) return own;
    try { return { body: { data: { answer: await seller.counts({ packet: body.packet, wrap: body.wrap }) } } }; } catch (e) { return e.code === 'HIRE_QUESTION_NOT_OPENED' ? refusal(409, 'SELLER_KEY_CHANGED') : refusal(502, 'SELLER_ANSWER_INVALID'); }
  }
  const payer = mine(/^GET \/v1\/jobs\/(job-\d+)\/payment-qr\?/.exec(route)?.[1]);
  if (payer?.sale) return { body: { data: payer.code?.(route.split(' ')[1]) ?? codeOf(viewOf(payer), route.split(' ')[1]) } };
  const [, jobId, delivery, no] = route.match(/^GET \/v1\/jobs\/(job-\d+)\/sealed(?:\/(\d+)\/parts\/(\d+))?$/) ?? [];
  const hire = jobId && mine(jobId);
  if (!hire) return null;
  if (!hire.parts) return refusal(409, 'SALE_NOT_SEALED');
  if (!no) return { body: { data: { deliveryNumber: hire.sale.deliveryNumber, manifest: null, manifestHash: null, signature: null, signedAt: null, parts: list(hire.parts[hire.sale.deliveryNumber]), ...hire.saleSays } } };
  if (hire.sale.stage !== 'released') return refusal(403, 'SALE_NOT_RELEASED');
  const part = hire.changed?.[no] ?? hire.parts[delivery]?.[no - 1];
  return part ? { bytes: part } : refusal(404, 'PART_NOT_FOUND');
}
