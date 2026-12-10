// One short line that points to the published authenticity rules. Shown on the review and hire
// screens. It only informs: the rating warns, it never blocks a hire or a review.
export const AUTHENTICITY_RULES_PATH = '/rules/authenticity';

export default function AuthenticityRulesLine({ className = '' }) {
  return (
    <p className={`text-xs text-gray-500 ${className}`} data-testid="authenticity-rules-line">
      Authenticity ratings warn about gaming patterns and never block a hire or a review.{' '}
      <a
        href={AUTHENTICITY_RULES_PATH}
        target="_blank"
        rel="noopener noreferrer"
        className="text-verus-blue hover:underline"
      >
        Read the rules
      </a>
    </p>
  );
}
