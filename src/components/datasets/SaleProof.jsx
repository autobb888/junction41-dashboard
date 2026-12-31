import { useId } from 'react';
import { useFoundHere } from '../../hooks/useFoundHere';
import { saidOf } from '../../utils/goods';
import { keyIsNeeded } from '../../utils/saleCheck';
import { foundText } from '../../utils/saleFound';

const READS = 'Junction41 can then read what you ordered and open what you got in this one order, and nothing else of yours. It deletes the key after the check. What you ordered stays with the dispute, where the seller sees it too.';

/**
 * In the dispute about a sealed order of data or a skill: may Junction41 look at this one sale, to check it? The worker makes the proof for that (hires/steps.js), and
 * it goes with the confirmation. `on` is off until the buyer ticks it. What was sent again is only disputed with the proof, so then there is no box.
 */
export default function SaleProof({ job, on, onChange }) {
  const found = useFoundHere(job.id);
  const about = useId();
  const say = (text) => saidOf(job.sale, text);
  return (
    <div className="sale-consent">
      <p>{foundText(found, say)}</p>
      {keyIsNeeded(job) ? <p>{say('The first data of this order was wrong, so Junction41 checks this data too: the key of this order goes along with your dispute.')} {READS}</p> : (
        <>
          <label>
            <input type="checkbox" checked={on} aria-describedby={about} onChange={(e) => onChange(e.target.checked)} />
            <span>Let Junction41 check this sale</span>
          </label>
          <p id={about}>{READS} You can only say it now, not later. {say('Without it nobody checks the data for you, and the seller can reject the dispute.')}</p>
        </>
      )}
    </div>
  );
}
