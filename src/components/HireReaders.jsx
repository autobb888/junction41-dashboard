import { readersOf, readersText, saleReads } from '../utils/sealedHire';

/** Who can read this hire, in one line. A press says what is hidden and what isn't. */
export default function HireReaders({ job, note }) {
  const { who, says } = readersOf(job);
  const sale = saleReads(job);
  return (
    <div className="hire-readers">
      <details data-readers={who}>
        <summary>{says}</summary>
        {readersText(job).map((text) => <p key={text}>{text}</p>)}
        {note && <p>{note}</p>}
      </details>
      {sale && <p>{sale}</p>}
    </div>
  );
}

/** The same before one orders. The website makes no sealed hires. */
export const OrderReaders = ({ serviceType, isSale }) => (
  <HireReaders job={{ buyerVerusId: 'you', serviceType, sale: isSale ? {} : undefined }} note={isSale ? undefined : 'A hire that is made on this website is never sealed.'} />
);

/** The same in a list, in a few words. */
export function ReadersMark({ job, readers = readersOf(job) }) {
  const { who, says, mark } = readers;
  return <span className="readers-mark" data-readers={who} title={says}><span aria-hidden="true">{mark}</span><span className="sr-only">{says}</span></span>;
}
