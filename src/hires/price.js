// What data or a skill costs, before anybody orders. The whole of a dataset and a skill have their price in the catalog. For some rows the seller's program is asked
// how many fit, sealed: Junction41 sees that somebody asks this seller, and not what.
import { failure, fetchWithin, jsonBody, PRESS_LIMIT_MS } from '../utils/fetchWithin.js';
import { itemNow, recordOf } from './saleItem.js';
import { askSale, readSale } from './sdk/browser-hire/index.ts';

const COUNTING = ['SELLER_COUNTING', 'SELLER_BUSY'];
/** So long the same packet is sent again. The seller's program counts only once for it. */
const SAME_PACKET_MS = 10 * 60_000;
const MOST = 20;
const isTrouble = ({ code, status }) => code === 'UNREACHABLE' || status === 429 || status >= 500;

/** What the page shows of a price, and what has to be the same when somebody orders. */
const SHOWN = ['lines', 'rows', 'bytes', 'amount', 'fee', 'currency'];
export const shownSale = (sale) => ({ ...Object.fromEntries(SHOWN.map((name) => [name, sale[name]])), price: sale.terms.price, edition: sale.terms.edition });
export const isSamePrice = (seen, sale) => ['rows', 'bytes', 'amount', 'fee', 'currency', 'price', 'edition'].every((name) => seen?.[name] === sale[name]);

/**
 * `read(which)` reads the seller as they are now, { from, says }; `library()` as in order.js. `which`: { serviceId, seller, item: { datasetId, isSkill, edition }, question }, where `edition` is
 * the one that the page shows. `question`: { buy: 'whole' }, or one about the rows.
 */
export function createPrices({ read, library, now }) {
  /** By what is asked: the sealed question, and the seller's sealed answer once it is there. */
  const asked = new Map();
  const keyOf = ({ serviceId, seller, item: { datasetId, edition }, question }) => JSON.stringify([serviceId, seller, datasetId, edition?.number, edition?.sha256, question]);
  function keep(key, one) {
    asked.delete(key);
    asked.set(key, one);
    if (asked.size > MOST) asked.delete(asked.keys().next().value);
    return one;
  }

  /** The seller and what they sell, both as they are now. `isMoved`: it is another edition than the page shows. */
  async function readNow({ serviceId, seller, item: shown }) {
    const { from, says } = await read({ serviceId, seller });
    const item = await itemNow(seller, shown);
    if (item.serviceId !== serviceId) throw failure('SALE_OTHER_LISTING');
    const isMoved = item.edition && (item.edition.number !== shown.edition?.number || item.edition.sha256 !== shown.edition.sha256);
    return { from, says, item, isMoved: Boolean(isMoved) };
  }
  function saleOf({ from, item }, question, { answer, keep: secret } = {}) {
    const sale = readSale({ from, item, question, answer, keep: secret });
    return { ...sale, record: recordOf({ ...item, ...sale.record }) };
  }
  const changed = ({ item }) => ({ is: 'changed', now: item });
  const priced = (is, sale) => ({ is: 'priced', ...is.says, sale: shownSale(sale) });

  /** Sends the sealed question once. While the seller counts, whoever waits asks again, and the same packet goes. */
  async function count(key, which, one, isAnew = false) {
    let answer;
    try {
      ({ answer } = await fetchWithin(`/v1/datasets/${encodeURIComponent(which.seller)}/question`, { method: 'POST', ...jsonBody({ v: 2, ...one.send }), ms: PRESS_LIMIT_MS }));
    } catch (e) {
      if (COUNTING.includes(e.code)) return { is: 'counting', code: e.code };
      if (!isTrouble(e)) asked.delete(key);
      if (e.code !== 'SELLER_KEY_CHANGED' || isAnew) throw e;
      return ask(key, which, true);
    }
    try {
      const sale = saleOf(one, which.question, { ...one, answer });
      keep(key, { ...one, answer });
      return priced(one, sale);
    } catch (e) {
      asked.delete(key);
      throw e;
    }
  }
  async function ask(key, which, isAnew) {
    const is = await readNow(which);
    if (is.isMoved) return changed(is);
    await library();
    return count(key, which, keep(key, { ...is, at: now(), ...await askSale({ from: is.from, item: is.item, question: which.question }) }), isAnew);
  }

  /**
   *   { is: 'priced', sale, … }   `sale`: { lines, rows, bytes, amount, fee, currency, price, edition }
   *   { is: 'counting', code }    the seller's program counts, or answers somebody else: ask the same again in a moment
   *   { is: 'changed', now }      there is another edition than the page shows: `now` is what the catalog says
   */
  async function look(which) {
    const key = keyOf(which);
    const one = asked.get(key);
    if (which.question.buy === 'rows') {
      if (!one || (!one.answer && one.at < now() - SAME_PACKET_MS)) return ask(key, which);
      if (!one.answer) return count(key, which, one);
    }
    const is = await readNow(which);
    return is.isMoved ? changed(is) : priced(is, saleOf(is, which.question, one));
  }

  /** The same just before the order, with the seller, what they sell and the answer that is there. The seller isn't asked again. */
  async function toOrder(which) {
    const is = await readNow(which);
    if (is.isMoved) return is;
    const sale = saleOf(is, which.question, asked.get(keyOf(which)));
    return { ...is, sale, says: { ...is.says, sale: shownSale(sale), now: is.item } };
  }

  return { look, toOrder };
}
