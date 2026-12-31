import { outageText } from '../../utils/saleKey';
import { shown } from '../../utils/visibleText';
import PhoneSays from '../hires/PhoneSays';
import WalletRequest from '../WalletRequest';

/** The phone has to approve the order. It doesn't show what is bought, so the page does. `ordered`: { title, lines }. */
export default function DatasetRequest({ came, order: { deeplink, lines, about, outage, isAnswered, answerRefused }, ordered, name, onTakeBack }) {
  return (
    <section ref={came} tabIndex={-1} className="sealed-order-request" aria-label="Approve it on your phone">
      <PhoneSays lines={lines} about={about} />
      <div className="dataset-asks">
        <p>It can&apos;t show what you buy, because that is locked. This is what you order:</p>
        <ul><li>{shown(ordered.title)}</li>{ordered.lines.map((line) => <li key={line}>{line}</li>)}</ul>
      </div>
      <WalletRequest deeplink={deeplink} name={name} size={480} note={outage ? outageText(outage) : null} isAnswered={isAnswered} answerRefused={answerRefused} />
      <button type="button" className="btn-secondary" onClick={onTakeBack}>Change it</button>
    </section>
  );
}
