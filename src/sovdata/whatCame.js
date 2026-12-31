// What a purchase is once it was opened and held against the order: whether it is right, and its files. For the orders of before, which a key of the wallet opens
// (openSale.js), and for the sealed ones (src/hires/sale.js).
import { sha256 } from '@noble/hashes/sha2.js';
import { rowsSeen } from './rowsSeen.js';
import { filesOf, rawFile } from './saveAs.js';
import { MAX_PART_CONTENT, openPart, sealPart } from './shared/index.ts';
import { checkSkill } from './skillCheck.js';

/** What checkContent finds inside a package that is the one of the edition. It names no file; checkSkill does. */
const PACKAGE_FAULTS = ['PACKAGE_BREAKS_RULES', 'PACKAGE_DIFFERS'];

/** Can this browser seal a part as large as these `bytes` for this key, and open it? Where it can't, nothing is said against the seller. */
export function opensItsOwn(lib, { address, ivk }, bytes) {
  const content = new Uint8Array(Math.min(bytes, MAX_PART_CONTENT));
  try {
    return openPart(lib, ivk, sealPart(lib, address, content)).length === content.length;
  } catch {
    return false;
  }
}

/**
 * `check` is what checkContent of the SDK says of the `content`. Returns { ok, rows, bytes, failures, proof, blobs, missing, skill, seen }. `seen`: date and link of
 * the first rows (rowsSeen.js). `failures` are those of checkContent. `proof` false: these rows are right, but nobody can show that they were in the edition, because
 * it has no root. `blobs`: a file for each format, and `missing`: why one isn't there (saveAs.js). `skill`: only of a skill whose zip is the one of the edition, what
 * checkSkill says of it. A skill that isn't ok has no file.
 */
export function whatCame(content, { record, terms, check: { ok, rows, failures } }) {
  const isItsZip = record.kind === 'package' && failures.every(({ code }) => PACKAGE_FAULTS.includes(code));
  const skill = isItsZip ? checkSkill(content, record, sha256) : null;
  const seen = ok && record.kind === 'rows' ? rowsSeen(content, record) : [];
  const { files, missing } = ok ? filesOf(content, record) : { files: rawFile(content, record), missing: {} };
  return { ok, rows, bytes: content.length, failures, proof: terms.buy === 'whole' || record.edition.rowsRoot != null, blobs: record.kind === 'package' && !skill?.ok ? {} : files, missing, ...(skill && { skill }), ...(seen.length > 0 && { seen }) };
}
