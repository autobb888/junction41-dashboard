// What Junction41's catalog says of a dataset or a skill, for an order and for what came of one. All of it is read without the cookie, so that no account stands
// beside it.
import { isRecord } from '../sovdata/record.js';
import { failure, fetchBody, PRESS_LIMIT_MS } from '../utils/fetchWithin.js';

const inPath = encodeURIComponent;
const read = (path) => fetchBody(path, { ms: PRESS_LIMIT_MS, credentials: 'omit' });
const orNull = (e) => { if (e.status === 404) return null; throw e; };
const PAGE = 100;
/** As many as a catalog has at most. */
const MOST = 1000;

/**
 * A dataset out of the seller's whole list, which is read to its end: asked for by itself, just before the order, Junction41 would know which one is bought.
 * That somebody reads the list of this seller says no more than the order does.
 */
async function datasetOf(seller, datasetId) {
  let [found, cursor, count] = [null, null, 0];
  do {
    const { data, nextCursor } = await read(`/v1/datasets?seller=${inPath(seller)}&limit=${PAGE}${cursor ? `&cursor=${inPath(cursor)}` : ''}`);
    found ??= data.find((one) => one.datasetId === datasetId) ?? null;
    [cursor, count] = [data.length > 0 ? nextCursor : null, count + data.length];
  } while (cursor && count < MOST);
  return found;
}

/** What is for sale now under this name. A skill has more that a buyer needs than its list says, so its own page is read. */
export async function itemNow(seller, { datasetId, isSkill }) {
  const item = isSkill ? (await read(`/v1/skills/${inPath(seller)}/${inPath(datasetId)}`).catch(orNull))?.data : await datasetOf(seller, datasetId);
  if (!item) throw failure('DATASET_NOT_AVAILABLE');
  if (item.datasetId !== datasetId || (item.kind === 'package') !== isSkill) throw failure('SALE_FACTS_WRONG', { field: 'datasetId' });
  return item;
}

/** What has to stay with a hire so that nobody asks for the edition again: what a delivery is held against, and what its files are called. */
const KEPT = ['datasetId', 'kind', 'fields', 'rows', 'bytes', 'edition', 'fileName', 'mediaType', 'format', 'filesSha256', 'files', 'needs'];
export function recordOf(item) {
  const record = Object.fromEntries(KEPT.filter((name) => item[name] !== undefined).map((name) => [name, item[name]]));
  if (!isRecord(record)) throw failure('SALE_FACTS_WRONG', { field: 'the files' });
  return record;
}

/** The record of an edition, for a browser that didn't make the order: whether it is a dataset or a skill isn't said in the order. Null: Junction41 has no such one. */
export async function editionOf(seller, { dataset, edition }) {
  const its = `${inPath(seller)}/${inPath(dataset)}?edition=${edition}`;
  const found = await read(`/v1/datasets/${its}`).catch(orNull) ?? await read(`/v1/skills/${its}`).catch(orNull);
  return found && recordOf(found.data);
}
