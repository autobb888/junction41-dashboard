import { Check, Minus } from 'lucide-react';
import { fitLines } from '../../utils/wanted';

/** How well a dataset fits a card, by Junction41's own count. */
export default function FitLines({ fit, card }) {
  return (
    <ul className="wanted-fit" aria-label="How well it fits">
      {fitLines(fit, card).map(({ ok, text }) => (
        <li key={text} data-ok={ok || undefined}>{ok ? <Check size={14} aria-hidden="true" /> : <Minus size={14} aria-hidden="true" />}{text}</li>
      ))}
    </ul>
  );
}
