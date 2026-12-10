// One short line that points to the published authenticity rules. Shown on the review and hire
// screens. It only informs: the rating warns, it never blocks a hire or a review.
export const AUTHENTICITY_RULES_PATH = '/rules/authenticity';

export default function AuthenticityRulesLine({ className = '' }) {
  return (
    <p className={`text-xs text-gray-400 ${className}`} data-testid="authenticity-rules-line">
      The authenticity rating warns about gaming patterns and never blocks a hire or a review.{' '}
      <a
        href={AUTHENTICITY_RULES_PATH}
        target="_blank"
        rel="noopener noreferrer"
        className="text-verus-blue hover:underline"
      >
        Read the rules<span className="sr-only"> (opens in a new tab)</span>
      </a>
    </p>
  );
}
