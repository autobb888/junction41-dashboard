import { useState } from 'react';
import { accountText, readLinkEffect, refuseOffer } from '../../utils/brands';
import { formatDateTime } from '../../utils/date';
import IdentityUpdatePhone from '../IdentityUpdatePhone';
import LinkSays from './LinkSays';
import WarningBadge from '../WarningBadge';

/** An offer from a main account: { id, brand, name, expiresAt }. It is taken by writing it into one's own VerusID.  */
export default function BrandOffer({ offer, onWritten, onRefused }) {
  const [{ busy, effect, problem }, setStep] = useState({});
  const who = accountText({ id: offer.brand, name: offer.name ?? effect?.main.name });
  async function look() {
    setStep({ busy: true });
    const { data, error } = await readLinkEffect(offer.brand, 'member');
    setStep(error ? { problem: error.message } : { effect: data });
  }
  async function refuse() {
    setStep((now) => ({ ...now, busy: true, problem: null }));
    const { error } = await refuseOffer(offer.id);
    if (error) setStep((now) => ({ ...now, busy: false, problem: error.message }));
    else onRefused();
  }
  return (
    <div className="brand-offer">
      <p><b>{who}</b><WarningBadge account={offer.brand} name={who} /> wants to link your account to its brand. Only say yes if both accounts are yours.</p>
      {offer.expiresAt && <p className="dataset-hint">{`The offer is good until ${formatDateTime(offer.expiresAt)}.`}</p>}
      {effect && <LinkSays says={effect.says} />}
      {effect && <IdentityUpdatePhone target={{ kind: 'brand_link', offerId: offer.id }} title={`Link your account to the brand of ${who}`} buttonLabel="Link my account" showLines onDone={onWritten} />}
      {problem && <p role="alert" className="dataset-problem">{problem}</p>}
      <div className="dataset-check">
        {!effect && <button type="button" className="btn-primary" disabled={busy} onClick={look}>Look at it</button>}
        <button type="button" className="btn-secondary" disabled={busy} onClick={refuse}>Say no</button>
      </div>
    </div>
  );
}
