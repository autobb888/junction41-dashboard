import { AlertTriangle } from 'lucide-react';
import { useSellerWarnings } from '../hooks/useSellerWarnings';

/** The lines as Junction41 has them. They are printed as they are: no words are made here. */
export const linesOf = (warning) => (Array.isArray(warning) ? warning.filter((w) => typeof w?.text === 'string') : []);

/** On a card: that there is one. The lines stand on the seller's page, and here for whoever points at it or hears it. */
export function WarningMark({ warning, className = '' }) {
  const lines = linesOf(warning).map((w) => `${w.text}.`).join(' ');
  if (!lines) return null;
  return <span className={`warning-mark ${className}`} data-warning title={lines}><AlertTriangle size={11} aria-hidden="true" /> Warning<span className="sr-only">{`: ${lines}`}</span></span>;
}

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
