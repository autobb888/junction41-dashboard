import { cardFacts, COLUMN_TYPES } from '../../utils/wanted';
import { shown } from '../../utils/visibleText';

const TYPES = Object.fromEntries(COLUMN_TYPES.map(([type, label]) => [type, label.toLowerCase()]));

/** What a card asks for: the columns, and the rest line by line. */
export default function CardFacts({ card, withTypes = false }) {
  return (
    <>
      <ul className="dataset-columns" aria-label="Columns">
        {card.columns.map(({ name, type }) => <li key={name}>{shown(name)}{withTypes && <small>{` ${TYPES[type]}`}</small>}</li>)}
      </ul>
      <dl className="wanted-facts">
        {cardFacts(card).map(([name, text]) => <div key={name}><dt>{name}</dt><dd>{text}</dd></div>)}
      </dl>
    </>
  );
}
