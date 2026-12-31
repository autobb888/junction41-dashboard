import { apiFetch } from '../utils/api';
import { listingSummary } from '../utils/authenticity';
import { readSoon } from '../utils/said';
import { usePages } from './usePages';

const PAGE_SIZE = 48;
// The server's order knows nothing of this: so it is done page by page, and what you have read stays where it was. Only for the
// newest: an order that somebody chose, as by price, stays whole.
const isFirst = (row) => (row.hireable ? 2 : 0) + (row.agentOnline ? 1 : 0);

/**
 * The listings that `filters` (GET /v1/services' own parameters) let through, page by page as usePages gives them. Of the
 * newest, what can be hired now comes first in each page. A row carries its seller's `authenticity` summary: nothing is asked per seller.
 */
export function useServices(filters) {
  const question = new URLSearchParams({ status: 'active', limit: PAGE_SIZE, ...filters }).toString();
  const list = usePages(async (cursor) => {
    const page = await readSoon((within) => apiFetch(`/v1/services?${question}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`, within));
    if (page.error) return page;
    const rows = page.data.map((row) => ({ ...row, authenticity: listingSummary(row) }));
    if (filters.sort === 'created_at') rows.sort((a, b) => isFirst(b) - isFirst(a));
    return { ...page, data: rows, nextCursor: page.meta?.nextCursor };
  }, question);
  return { ...list, meta: list.first?.meta ?? {} };
}
