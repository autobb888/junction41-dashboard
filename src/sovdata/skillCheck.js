// The package of a skill, held against what its page says: the fingerprint, each file against the seller's list, what the files show
// that the seller didn't say, and what acts by itself. It opens the zip in memory. Nothing in it is started, and nothing is written.
import { checkNeeds, compareFiles, compareNeeds, fileList, ordersIn, readPackage } from '../sovskills/index.ts';
import { toHex } from './shared/index.ts';

const HEX_64 = /^[0-9a-f]{64}$/;

/** Is it a record that a package can be held against? One without needs or a fingerprint would let everything through. */
export const isSkillRecord = (record) => HEX_64.test(record?.edition?.sha256) && HEX_64.test(record.filesSha256) && typeof record.format === 'string'
  && checkNeeds(record.needs).ok && (record.files === null || Array.isArray(record.files));

/**
 * `record`: a skill or an edition of it, as Junction41 gives it. `wrong`: why it isn't what the page says, or why nobody should unpack it, in
 * sentences; then nothing else is told. `acts` are the orders of sovskills, `more` that there are more than are listed.
 */
export function checkSkill(zip, record, sha256) {
  const no = (...wrong) => ({ ok: false, wrong, files: 0, notSaid: [], acts: [], more: false });
  if (toHex(sha256(zip)) !== record.edition.sha256) return no(`This isn't the package that the seller published as edition ${record.edition.number}.`);
  const opened = readPackage(zip, { format: record.format });
  if (!opened.ok) return no(opened.message);
  const mine = fileList(opened.files, { sha256 });
  if (mine.sha256 !== record.filesSha256) {
    const named = compareFiles(mine.files, record.files ?? mine.files).map(({ message }) => message);
    return no(...(named.length > 0 ? named : ["Its files aren't the ones that the seller published a list of."]));
  }
  const [needs, acts] = [compareNeeds(opened.texts, record.needs), ordersIn(opened.texts)];
  return { ok: true, wrong: [], files: mine.files.length, notSaid: needs.found.map(({ message }) => message), acts: acts.orders, more: needs.more || acts.more };
}
