import { useEffect, useRef, useState } from 'react';
import { askListing, isListing, whatChanged } from '../utils/newOrder';

const GONE = "Junction41 doesn't have this listing any more, so nobody can be awarded with it. Choose somebody else.";
const keyOf = ({ id, service_id: serviceId }) => `${id} ${serviceId}`;
const isSame = (a, b) => a.form === b.form && a.service === b.service && a.termsHash === b.termsHash;

function rowsOf(seen, now) {
  try { return whatChanged(seen, now); } catch { return []; } // that it changed is still true
}
const heldAgainst = (seen, facts) => (seen && !isSame(seen, facts) ? { is: 'changed', facts, rows: rowsOf(seen, facts) } : { is: 'read', facts });

/** `seen`: what the poster has read of it already. */
async function read({ service_id: serviceId, applicant_verus_id: seller }, seen) {
  try {
    const facts = await askListing(serviceId, seller);
    if (!facts) return seen ? { is: 'failed', error: GONE, seen } : { is: 'old' };
    return heldAgainst(seen, facts);
  } catch (err) { return { is: 'failed', error: err.message, seen }; }
}

/**
 * The listings that the poster of a bounty hires with it: those of the applications that are `chosen`. What stands on the page is what is
 * awarded. of(application) is { is, facts, rows, error }:
 *   asking   it is being read
 *   read     `facts` are what the page shows
 *   changed  `facts` are what it is now and `rows` what is different; goOn() is the poster's yes to it
 *   failed   `error` says why nobody can be awarded with it now
 *   old      this Junction41 can't say what a listing is, and takes an award without it
 *   none     they applied without a listing; Junction41 refuses that itself
 * `isReady`: there is something to sign. `listings`: for the award; undefined where Junction41 can't say.
 */
export function useWinners(chosen) {
  const [known, setKnown] = useState({});
  const asked = useRef(new Set());
  const all = chosen.map(keyOf).join('\n');
  const put = (application, next) => setKnown((now) => ({ ...now, [keyOf(application)]: next }));

  useEffect(() => {
    for (const application of chosen) {
      const key = keyOf(application);
      if (!application.service_id || asked.current.has(key)) continue;
      asked.current.add(key);
      read(application).then((next) => put(application, next));
    }
  }, [all]); // eslint-disable-line react-hooks/exhaustive-deps

  const of = (application) => known[keyOf(application)] ?? { is: application.service_id ? 'asking' : 'none' };
  const states = chosen.map(of);
  return {
    of,
    isReady: chosen.length > 0 && states.every(({ is }) => ['read', 'old', 'none'].includes(is)),
    listings: chosen.length > 0 && states.every(({ is }) => is === 'read')
      ? chosen.map((application) => ({ applicantId: application.id, serviceId: application.service_id, termsHash: of(application).facts.termsHash })) : undefined,
    again(application) {
      const { seen } = of(application);
      put(application, { is: 'asking' });
      read(application, seen).then((next) => put(application, next));
    },
    goOn: (application) => put(application, { is: 'read', facts: of(application).facts }),
    /** Reads them once more. Are they all still what the page shows? What isn't stands there then. */
    async lookAgain() {
      const mine = chosen.filter((application) => of(application).is === 'read');
      const next = await Promise.all(mine.map((application) => read(application, of(application).facts)));
      mine.forEach((application, i) => put(application, next[i]));
      return next.every(({ is }) => is === 'read');
    },
    /** `now`: what Junction41 says with OFFER_CHANGED that the listing of this `applicant` is. False: it says nothing that can be shown. */
    changed(applicant, now) {
      const application = chosen.find((one) => one.applicant_verus_id === applicant);
      const seen = application && of(application).facts;
      const facts = seen && { ...seen, ...now };
      if (!now || !facts || isSame(seen, facts) || !isListing(facts, applicant)) return false;
      put(application, heldAgainst(seen, facts));
      return true;
    },
  };
}
