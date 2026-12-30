import { askAnew, AWAY } from '../utils/away';

/** In place of what is shown only to somebody who wasn't away for more than an hour (utils/away.js). They have closed the sign-in window; this opens it again. */
export default function WasAway({ onAgain }) {
  return (
    <div role="status">
      <p className="text-sm text-gray-200">{AWAY}</p>
      <button type="button" className="btn-secondary mt-2 py-2 px-4" onClick={() => { askAnew(); onAgain(); }}>Scan to go on</button>
    </div>
  );
}
