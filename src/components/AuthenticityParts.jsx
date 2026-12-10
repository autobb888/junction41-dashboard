// Pieces the authenticity score card and the owner's warnings panel share (Task 9): the tier pill, an evidence
// list, a flag with its evidence and statements, and a statement list. Labels are the ones the server signed;
// copy and colours come from src/utils/authenticity.js.
import {
  AUTHENTICITY_RULES_PATH, tierLabel, tierStyle, evidenceRows, flagStaleNote, dateText,
} from '../utils/authenticity';
import StrongLanguage from './StrongLanguage';

const cap = (s) => (typeof s === 'string' && s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

export function TierPill({ tier, score = null, size = 'sm' }) {
  const st = tierStyle(tier);
  const small = size === 'sm';
  return (
    <span
      data-testid="authenticity-tier"
      className={`inline-flex items-center gap-1.5 rounded-full font-medium whitespace-nowrap ${small ? 'px-2 py-0.5 text-[10px]' : 'px-3 py-1 text-xs'}`}
      style={{ background: st.bg, border: `1px solid ${st.border}`, color: st.color, letterSpacing: '0.04em' }}
      title={`Authenticity: ${tierLabel(tier)}${score !== null ? `, score ${score}` : ''}`}
    >
      <span className="w-1.5 h-1.5 rounded-full" style={{ background: st.color }} aria-hidden="true" />
      {score !== null && <span data-testid="authenticity-score">{score}</span>}
      {score !== null && <span aria-hidden="true">·</span>}
      {tierLabel(tier)}
    </span>
  );
}

export function RulesLink({ children = 'How the rating works' }) {
  return (
    <a href={AUTHENTICITY_RULES_PATH} target="_blank" rel="noopener noreferrer" className="text-verus-blue hover:underline">
      {children}<span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

export function EvidenceList({ items }) {
  const rows = evidenceRows(items);
  if (rows.length === 0) return <p className="text-xs text-gray-400">No evidence items.</p>;
  return (
    <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-xs" data-testid="authenticity-evidence">
      {rows.map((r) => (
        <div key={r.key} className="contents">
          <dt className="text-gray-400">{cap(r.label)}</dt>
          <dd className="text-gray-200 text-right">{r.value ?? ''}</dd>
        </div>
      ))}
    </dl>
  );
}

const MADE_ON = {
  'earlier-flag': 'Made on an earlier flag of this pattern',
  warning: 'Made on the private warning that came before this',
};

export function StatementList({ statements }) {
  if (!Array.isArray(statements) || statements.length === 0) return null;
  return (
    <ul className="space-y-2" data-testid="authenticity-statements">
      {statements.map((s, i) => (
        <li key={`${s.targetKind}-${s.targetId}-${i}`} className="rounded-lg p-3 text-xs" style={{ background: 'var(--bg-inset, rgba(0,0,0,0.25))', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>
          <p className="text-gray-400 mb-1">
            Statement by the identity{s.signedAt ? `, signed ${dateText(s.signedAt)}` : ''}
            {MADE_ON[s.madeOn] ? ` · ${MADE_ON[s.madeOn]}` : ''}
            {s.format === 'legacy-contest-v1' ? ' · Made under the old flag system' : ''}
          </p>
          {s.format === 'legacy-contest-v1' && Array.isArray(s.legacyContests) && s.legacyContests.length > 0 ? (
            <ul className="space-y-1">
              {s.legacyContests.map((c, j) => (
                <li key={j} className={c.text ? 'text-gray-200' : 'text-gray-400 italic'}>
                  <StrongLanguage warning={c.contentWarning} kind="statement">{c.text ?? c.systemNote}</StrongLanguage>
                </li>
              ))}
            </ul>
          ) : (
            <StrongLanguage warning={s.contentWarning} kind="statement">
              <p className="text-gray-200 whitespace-pre-wrap break-words">{s.text}</p>
            </StrongLanguage>
          )}
        </li>
      ))}
    </ul>
  );
}

/** One flag: its rule, when it was raised, the stale marker, its current evidence and its statements. */
export function FlagItem({ flag, children }) {
  const stale = flagStaleNote(flag);
  return (
    <li className="rounded-lg p-3 space-y-2" style={{ background: 'rgba(248,113,113,0.06)', border: '1px solid rgba(248,113,113,0.2)' }} data-testid="authenticity-flag">
      <div className="flex items-start justify-between gap-2 flex-wrap">
        <p className="text-sm font-medium text-red-300">Flag: {cap(flag.label || flag.ruleId)}</p>
        {stale && (
          <span className="text-[10px] px-2 py-0.5 rounded-full text-amber-300" style={{ border: '1px solid rgba(251,191,36,0.3)' }} data-testid="authenticity-flag-stale">
            {stale}
          </span>
        )}
      </div>
      <p className="text-xs text-gray-400">
        Raised {dateText(flag.raisedAt) || 'on an unknown date'}
        {flag.lastConfirmedAt ? `, last confirmed ${dateText(flag.lastConfirmedAt)}` : ''}
      </p>
      <details>
        <summary className="text-xs text-gray-300 cursor-pointer">Evidence</summary>
        <div className="mt-2"><EvidenceList items={flag.evidence} /></div>
      </details>
      <StatementList statements={flag.statements} />
      {children}
    </li>
  );
}
