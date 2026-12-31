import { moreTokens } from '../utils/moreTokens';

const TIMES = [1, 2, 3];

/** What more tokens cost in this hire, once, twice and three times as many as its price was for; `onPick` gets the amount. Nothing where the listing names no number of tokens. */
export default function MoreTokens({ job, onPick }) {
  const said = moreTokens(job);
  if (!said) return null;
  const { tokens, percent, cost } = said;
  return (
    <div className="mb-2 rounded-lg p-3 space-y-1" style={{ background: 'rgba(139, 92, 246, 0.08)', border: '1px solid rgba(139, 92, 246, 0.2)' }}>
      <p className="text-xs font-medium" style={{ color: 'var(--accent-purple)' }}>
        {`The price of this hire is for up to ${tokens.toLocaleString('en-US')} tokens of work. More costs the same for each${percent > 0 ? `, and ${percent}% on top` : ''}:`}
      </p>
      <div className="flex gap-3 flex-wrap">
        {TIMES.map((times) => {
          const amount = String(cost(tokens * times));
          return (
            <button key={times} type="button" onClick={() => onPick(amount)} className="text-xs px-2 py-1 rounded transition-colors"
              style={{ background: 'var(--bg-inset)', color: 'var(--text-secondary)', border: '1px solid var(--border-subtle)' }}>
              {`${(tokens * times).toLocaleString('en-US')} more: ${amount} ${job.currency}`}
            </button>
          );
        })}
      </div>
    </div>
  );
}
