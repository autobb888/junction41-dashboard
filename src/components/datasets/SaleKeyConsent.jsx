import { useId } from 'react';
import { useFoundHere } from '../../hooks/useFoundHere';
import { useStep } from '../../hooks/useStep';
import { saidOf } from '../../utils/goods';
import { keyIsNeeded } from '../../utils/saleCheck';
import { saleView } from '../../utils/saleStage';
import SaleKeyStep from './SaleKeyStep';

/** What this page found itself, when the data was opened on it. `say`: for a skill in its words, but not what was found, which can name a file. */
function foundText(found, say) {
  if (!found) return say("You haven't opened the data on this page, so it has checked nothing.");
  const says = found.says.join(' ');
  if (!found.ok) return `${say("This page checked your data, and it isn't what you ordered:")} ${says}`;
  return found.complete ? say('This page opened your data, and every check passed.') : `${say("This page opened your data and found nothing wrong, but it couldn't check everything.")} ${says}`;
}

/**
 * Beside the reason of a dispute about an order for a dataset: may Junction41 have the key of this one sale, to check the data
 * with it? `on` is off until the buyer ticks it. `hasKey`: the key is in this tab; without it the wallet is asked once more,
 * and `onKey` hears of it (see SaleKeyStep). `disabled`: the dispute is being filed. The key itself never comes by here.
 *
 * Data that was sent again is only disputed with the key, so it is asked for at once, and there is no box.
 */
export default function SaleKeyConsent({ job, on, onChange, hasKey, onKey, disabled }) {
  const found = useFoundHere(job.id);
  const step = useStep(null); // it has the focus when the scan is done and its step goes
  const about = useId();
  const { sale, sellerVerusId } = job;
  const isNeeded = keyIsNeeded(job);
  const say = (text) => saidOf(sale, text);
  if (saleView(job).openedWith !== 'phone' && isNeeded) {
    return <p className="sale-consent">{say('The first data of this order was wrong, so Junction41 checks this data too, and needs the key for it.')} This order was made with a dispatcher, and only that dispatcher has the key: open the dispute with that dispatcher.</p>;
  }
  if (saleView(job).openedWith !== 'phone') {
    return <p className="sale-consent">{say("This order was made with a dispatcher, and only that dispatcher has the key to the data. A dispute that is filed here goes without it, so Junction41 doesn't check the data.")}</p>;
  }
  return (
    <div {...step} className="sale-consent">
      <p>{foundText(found, say)}</p>
      {isNeeded ? (
        <p>{say('The first data of this order was wrong, so Junction41 checks this data too:')} the key of this order goes along with your dispute. Junction41 can then read this one sale and no other. It deletes the key after the check.</p>
      ) : (<>
        <label>
          <input type="checkbox" checked={on} disabled={disabled} aria-describedby={about} onChange={(e) => onChange(e.target.checked)} />
          <span>{say('Send the key of this order along, so that Junction41 checks the data')}</span>
        </label>
        <p id={about}>Junction41 can then read this one sale and no other. It deletes the key after the check. The key can only go along now, not later. {say('Without it nobody checks the data for you, and the seller can reject the dispute.')}</p>
      </>)}
      {(on || isNeeded) && hasKey && <p role="status">Your key is in this tab. It goes along when you file the dispute.</p>}
      {(on || isNeeded) && !hasKey && <SaleKeyStep seller={sellerVerusId} of={sale} bought={{ sale: sale.sale, sealTo: sale.sealTo }} ask="Scan again" onKey={onKey} />}
    </div>
  );
}
