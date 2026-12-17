import { useEffect, useId } from 'react';
import { useAuth } from '../../context/AuthContext';
import useSaleKey from '../../hooks/useSaleKey';
import { useStep } from '../../hooks/useStep';
import { outageText, refusalText } from '../../utils/saleKey';
import WalletRequest from '../WalletRequest';

const OPEN_AGAIN = 'Open the answer again';
const NOW = { making: 'Making the request…', waiting: 'Waiting for your phone.', opening: 'Opening the answer…', ready: 'Your key is ready.' };

/**
 * The first step of a purchase from `seller`: the buyer's wallet makes a key for it. `onKey` gets { sale, sealTo } once this tab
 * has the key and has tried it, also one from before a reload, and null when it is gone. `says`: why a new key is needed.
 */
export default function SaleKeyStep({ seller, says, onKey }) {
  const { user } = useAuth();
  const { phase, request, answer, problem, outage, start, again, openAgain } = useSaleKey({ seller });
  const step = useStep(phase);
  const title = useId();
  const { sale, addressHex: sealTo } = answer ?? {};
  useEffect(() => {
    if (!sale) return undefined;
    onKey({ sale, sealTo });
    return () => onKey(null);
  }, [sale, sealTo, onKey]);

  const name = user.identityName ? `${user.identityName}@` : user.verusId;
  const note = outage ? outageText(outage) : problem && refusalText(problem, name, openAgain ? `${OPEN_AGAIN}.` : 'Ask again.');
  const [label, press] = { idle: ['Get your key', start], making: ['Get your key', null], failed: openAgain ? [OPEN_AGAIN, openAgain] : ['Ask again', again] }[phase] ?? [];
  return (
    <section {...step} aria-labelledby={title} className="dataset-step">
      <h3 id={title}>1. Get your key</h3>
      {phase === 'idle' && says && <p role="alert" className="dataset-problem">{says}</p>}
      {phase === 'failed' && <p role="alert" className="dataset-problem">{note}</p>}
      {phase === 'idle' && <p>Your wallet makes a key for this one purchase. The data opens with it.</p>}
      <div role="status">{NOW[phase] && <p>{NOW[phase]}</p>}</div>
      {phase === 'waiting' && <WalletRequest deeplink={request.deeplink} note={note} name={name} advice={problem !== 'NO_ANSWER' || Boolean(outage)} />}
      {phase === 'ready' && <p className="dataset-hint">This tab keeps it until you sign out, and your wallet can make the same one again.</p>}
      {label && <div className="dataset-check"><button type="button" className="btn-primary" aria-disabled={!press} onClick={press}>{label}</button></div>}
    </section>
  );
}
