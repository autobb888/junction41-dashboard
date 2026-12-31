import { useEffect, useId } from 'react';
import { useAuth } from '../../context/AuthContext';
import useSaleKey from '../../hooks/useSaleKey';
import { useStep } from '../../hooks/useStep';
import { saidOf } from '../../utils/goods';
import { outageText, refusalText } from '../../utils/saleKey';
import WalletRequest from '../WalletRequest';

const OPEN_AGAIN = 'Open the answer again';
const NOW = { making: 'Making the request…', waiting: 'Waiting for your phone.', opening: 'Opening the answer…', ready: 'Your key is ready.' };

/**
 * Gets the key of a purchase that was made before every order was sealed into this tab once more, from the wallet that it was made with. `bought`: { sale, sealTo }.
 * `onKey` gets the same once this tab has the key and has tried it, and null when it is gone. `ask`: what the button says. `of`: the `sale` of the order.
 */
export default function SaleKeyStep({ seller, of, bought, ask = 'Scan again to open', onKey }) {
  const { user } = useAuth();
  const { phase, request, answer, problem, outage, isAnswered, start, again, openAgain } = useSaleKey({ seller, ...bought });
  const step = useStep(phase === 'idle' ? null : phase);
  const title = useId();
  const { sale, addressHex: sealTo } = answer ?? {};
  useEffect(() => {
    if (!sale) return undefined;
    onKey({ sale, sealTo });
    return () => onKey(null);
  }, [sale, sealTo, onKey]);

  const name = user.identityName ? `${user.identityName}@` : user.verusId;
  const note = outage ? outageText(outage) : problem && refusalText(problem, name, openAgain ? `${OPEN_AGAIN}.` : 'Ask again.');
  const [label, press] = { idle: [ask, start], making: [ask, null], failed: openAgain ? [OPEN_AGAIN, openAgain] : ['Ask again', again] }[phase] ?? [];
  return (
    <section {...step} aria-labelledby={title} className="dataset-step">
      <h3 id={title}>Get your key again</h3>
      {phase === 'failed' && <p role="alert" className="dataset-problem">{note}</p>}
      {phase === 'idle' && <p>{saidOf(of, "Your key isn't in this tab. The wallet that you bought with makes the same one again, and the data opens with it.")}</p>}
      <div role="status">{NOW[phase] && !(phase === 'waiting' && isAnswered) && <p>{NOW[phase]}</p>}</div>
      {phase === 'waiting' && <WalletRequest makesKey deeplink={request.deeplink} note={note} name={name} advice={problem !== 'NO_ANSWER' || Boolean(outage)} isAnswered={isAnswered} />}
      {phase === 'ready' && <p className="dataset-hint">This tab keeps it until you are signed out, and your wallet can make the same one again.</p>}
      {label && <div className="dataset-check"><button type="button" className="btn-primary" aria-disabled={!press} onClick={press}>{label}</button></div>}
    </section>
  );
}
