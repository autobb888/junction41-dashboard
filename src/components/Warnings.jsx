import { AlertTriangle } from 'lucide-react';
import { useSellerWarnings } from '../hooks/useSellerWarnings';
import { linesOf } from '../utils/warningLines';

/** The warnings about a seller, or about whoever `about` names, with the newest sentence of theirs beside each. They stop nothing. */
export default function Warnings({ warning, about = 'this seller' }) {
  const lines = linesOf(warning);
  if (lines.length === 0) return null;
  return (
    <section className="seller-warnings" aria-label={`Warning about ${about}`}>
      <h4><AlertTriangle size={14} aria-hidden="true" /> {`Warning about ${about}`}</h4>
      <ul>
        {lines.map((w) => <li key={w.text}>{`${w.text}.`}{w.sellerSays && <span>{` ${about === 'this seller' ? 'The seller says' : 'They say'}: ${w.sellerSays}`}</span>}</li>)}
      </ul>
    </section>
  );
}

/** The same where only the seller is known: above a place to sign, and beside a payment code. */
export function SellerWarnings({ seller }) {
  const { state, warning } = useSellerWarnings(seller);
  if (state === 'failed') return <p className="seller-warnings-unread">This page couldn&apos;t look whether there is a warning about this seller.</p>;
  return <Warnings warning={warning} />;
}
