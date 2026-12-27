// When the rows of a dataset were seen, and where they come from: two columns mean the same in every dataset that has them (rules, 4.7). The sale
// worker reads the first few of what was bought, to be shown beside the files.
import { linesOf } from './saveAs.js';
import { isStandardField, parseRow, standardFieldProblem } from './shared/index.ts';

const MOST = 20;

/** [{ no, at, url }] of the first rows that say one of the two; `at` in seconds. What isn't as the rules have it is left out. */
export function rowsSeen(content, { fields }, now = Date.now() / 1000) {
  const names = fields.filter(isStandardField).map(({ name }) => name);
  if (names.length === 0) return [];
  const found = [];
  let no = 0;
  for (const line of linesOf(content)) {
    no += 1;
    if (no > MOST) break;
    const row = parseRow(line);
    const said = (name) => (row && names.includes(name) && Object.hasOwn(row, name) && standardFieldProblem(name, row[name], now) === null ? row[name] ?? null : null);
    const [at, url] = [said('observed_at'), said('source_url')];
    if (at !== null || url !== null) found.push({ no, at, url });
  }
  return found;
}
