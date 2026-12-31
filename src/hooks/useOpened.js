import { useEffect } from 'react';
import { formatsFor } from '../sovdata/saveAs.js';
import { isRight, NO_PROOF, wrongTexts } from '../utils/saleFound';
import { setFoundHere } from './useFoundHere';
import { setSavedHere } from './useSavedHere';

/** The files to save of what was opened: { id, label, name, url }. */
export const linksTo = (record, blobs) => formatsFor(record).filter(({ id }) => blobs[id]).map((format) => ({ ...format, url: URL.createObjectURL(blobs[format.id]) }));

/** Tells the window of a dispute what this page found. */
export const tellFound = (job, result) => setFoundHere(job.id, { ok: isRight(result), complete: Boolean(result.proof), says: isRight(result) ? [NO_PROOF] : wrongTexts(result, job.sale) });

/**
 * What goes with data of an order that is open on this page, and ends with it. `place`: whose order it is. `files`: its links. `isUnsaved`: something would be
 * lost if this went, which `onUnsaved` hears.
 */
export function useOpened(job, { place, files, isUnsaved, onUnsaved }) {
  // Whoever leaves this order, or signs out, takes the data along.
  useEffect(() => () => {
    setSavedHere(job.id, false);
    setFoundHere(job.id, null);
  }, [place, job.id]);
  useEffect(() => () => setFoundHere(job.id, null), [job.id, job.sale.deliveryNumber]); // what was found is about the data that was there
  useEffect(() => () => files?.forEach(({ url }) => URL.revokeObjectURL(url)), [files]);
  useEffect(() => {
    if (!isUnsaved || !onUnsaved) return undefined;
    onUnsaved(true);
    return () => onUnsaved(false);
  }, [isUnsaved, onUnsaved]);
}
