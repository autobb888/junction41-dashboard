// Follow-up Task 3 (owner, 12-10: "we should hide reviews with cuss words, user can expand if they want"). The server
// marks a review or statement with contentWarning: 'profanity'; this collapses that one item's text behind a real
// "Show anyway" button. The text is never altered, and the decision is the server's (no list in the dashboard).
// Wrap only the text: the stars, date and author stay outside, visible.
import { useId, useState } from 'react';

export default function StrongLanguage({ warning, kind = 'review', children }) {
  const [shown, setShown] = useState(false);
  const id = useId();
  if (!warning) return children;
  return (
    <div data-testid="strong-language">
      <p className="text-xs text-gray-400 italic">
        This {kind} contains strong language{' — '}
        <button
          type="button"
          aria-expanded={shown}
          aria-controls={id}
          onClick={() => setShown((v) => !v)}
          className="not-italic text-verus-blue hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-verus-blue rounded"
        >
          {shown ? 'Hide' : 'Show anyway'}
        </button>
      </p>
      {/* the region always exists, so aria-controls always names it; the text is only rendered once asked for */}
      <div id={id}>{shown ? children : null}</div>
    </div>
  );
}
