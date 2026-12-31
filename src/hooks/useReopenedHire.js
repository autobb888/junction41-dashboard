// A phone's browser may drop the tab while the wallet is in front. The page that is loaded again then opens the hire window.
import { useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { datasetListing } from '../utils/listing';
import { recall } from '../utils/saleKey';
import { readDataset } from './useDatasets';

/** Where in this tab's history the page is: the same one after a reload, another one at the next visit. */
export const here = () => `${window.location.pathname} ${window.history.state?.key}`;

/**
 * `open` gets the dataset, as a listing, whose hire window was open here before the page was loaded again (DatasetHire keeps
 * that), once the page is `ready` for it. The window itself goes on where it was. Reading it takes a moment: a window that was
 * opened meanwhile has to stay.
 */
export function useReopenedHire(open, ready = true) {
  const buyer = useAuth().user?.verusId;
  useEffect(() => {
    const hire = ready && buyer && recall(`${buyer}/hire`);
    if (!hire || hire.at !== here()) return undefined;
    let left = false;
    readDataset(hire.seller, hire.datasetId, hire.isSkill).then(({ dataset }) => { if (dataset && !left) open(datasetListing(dataset)); });
    return () => { left = true; };
  }, [buyer, ready]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** The same for a sovagent's work and a computer, whose window SealedHire keeps: `open` gets the id of the listing. */
export function useReopenedWork(open, ready) {
  const buyer = useAuth().user?.verusId;
  useEffect(() => {
    const work = ready && buyer && recall(`${buyer}/work`);
    if (work && work.at === here()) open(work.serviceId);
  }, [buyer, ready]); // eslint-disable-line react-hooks/exhaustive-deps
}
