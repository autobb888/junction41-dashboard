import { useEffect, useRef, useState } from 'react';
import { askListing, isListing, whatChanged } from '../utils/newOrder';
import { askWinner } from '../utils/signedBounty';

const GONE = "Junction41 doesn't have this listing any more, so nobody can be awarded with it. Choose somebody else.";
const keyOf = ({ id, service_id: serviceId }) => `${id} ${serviceId}`;
const isSame = (a, b) => a.form === b.form && a.service === b.service && a.termsHash === b.termsHash;

function rowsOf(seen, now) {
  try { return whatChanged(seen, now); } catch { return []; } // that it changed is still true
}
const heldAgainst = (seen, facts) => (seen && !isSame(seen, facts) ? { is: 'changed', facts, rows: rowsOf(seen, facts) } : { is: 'read', facts });

/** `seen`: what the poster has read of it already. A bounty with a line is asked who can still be hired, too. */
async function read(bounty, application, seen) {
  try {
    const facts = bounty.line ? await askWinner(bounty.id, application) : await askListing(application.service_id, application.applicant_verus_id);
    if (facts?.refused) return { is: 'refused', error: facts.refused, seen };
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
 *   refused  `error` says why they can't be hired any more. The others are awarded without them
 *   failed   `error` says why nobody can be awarded with it now
 *   old      this Junction41 can't say what a listing is, and takes an award without it
 *   none     they applied without a listing
 * `hired`: those who can be awarded, as awardTexts takes them. `isReady`: there is something to sign for them.
 */
export function useWinners(bounty, chosen) {
  const [known, setKnown] = useState({});
  const asked = useRef(new Set());
  const all = chosen.map(keyOf).join('\n');
  // One who applied without a listing is refused by Junction41 itself: by a bounty with a line when it is asked, by the others at the award.
  const isAsked = (application) => Boolean(application.service_id || bounty?.line);
  const put = (application, next) => setKnown((now) => ({ ...now, [keyOf(application)]: next }));

  useEffect(() => {
    for (const application of chosen) {
      const key = keyOf(application);
      if (!isAsked(application) || asked.current.has(key)) continue;
      asked.current.add(key);
      read(bounty, application).then((next) => put(application, next));
    }
  }, [all]); // eslint-disable-line react-hooks/exhaustive-deps

  const of = (application) => known[keyOf(application)] ?? { is: isAsked(application) ? 'asking' : 'none' };
  const hired = chosen.map((application) => ({ application, ...of(application) })).filter(({ is }) => is !== 'refused');
  return {
    of,
    hired: hired.map(({ application, is, facts }) => ({ application, facts: is === 'read' ? facts : null })),
    isReady: hired.length > 0 && hired.every(({ is }) => ['read', 'old', 'none'].includes(is)),
    again(application) {
      const { seen } = of(application);
      put(application, { is: 'asking' });
      read(bounty, application, seen).then((next) => put(application, next));
    },
    goOn: (application) => put(application, { is: 'read', facts: of(application).facts }),
    /** Reads them once more. Are they all still what the page shows? What isn't stands there then. */
    async lookAgain() {
      const mine = chosen.filter((application) => of(application).is === 'read');
      const next = await Promise.all(mine.map((application) => read(bounty, application, of(application).facts)));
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
