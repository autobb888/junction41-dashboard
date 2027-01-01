import { Link } from 'react-router-dom';
import { hireWords } from '../hires/words';

/** At the top, in place of every form for an order: what the buyer's own account says stands in the way of it. `problem`: isOfAccount (src/hires/words.js). */
export default function AccountBars({ problem, onAgain, ref }) {
  return (
    <div ref={ref} tabIndex={-1} role="alert" className="dataset-problem">
      <p>{hireWords(problem)}{' '}<Link to="/my-brand" className="underline">What your account says</Link></p>
      <button type="button" className="btn-secondary text-sm mt-3" onClick={onAgain}>Look again</button>
    </div>
  );
}
