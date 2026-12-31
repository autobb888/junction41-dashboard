import { factsOf, sellersSovguard } from '../utils/offerFacts';
import { sovguardSays } from '../utils/listing';

/** What a listing says beside its price and its promises, a line for each, and who checks what comes in. */
export default function OfferFacts({ service, className = 'dataset-hint' }) {
  return [...factsOf(service), sellersSovguard(service), sovguardSays(service)].filter(Boolean).map((line) => <p key={line} className={className}>{line}</p>);
}
