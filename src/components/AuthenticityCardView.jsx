// The authenticity score card, given a loaded state (Task 9, rulings D1 and D2). AuthenticityCard wraps it with
// the fetch. States: loading; none (404, or no snapshot for the role) shows the new tier; unavailable (503) is a
// neutral "temporarily unavailable" with a retry that honours Retry-After, never shown as a bad rating; error.
// The card informs only: nothing in it blocks a hire or a review.
import { TierPill, RulesLink, EvidenceList, FlagItem } from './AuthenticityParts';
import {
  tierCopy, roleSummary, partialNote, dateText, NEW_HEADLINE, TIER_RULES, NO_SCORE_NOTE,
  statusCopy, WARNS_ONLY_NOTE, STATEMENTS_TRUNCATED_NOTE,
} from '../utils/authenticity';

const API_BASE = import.meta.env.VITE_API_URL || '';

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const ROLE_TEXT = { seller: 'as a seller', buyer: 'as a buyer' };

function Frame({ role, children, state }) {
  return (
    <section
      className="card space-y-3"
      style={{ padding: '18px 20px' }}
      data-testid="authenticity-card"
      data-state={state}
      aria-label={`Authenticity rating ${ROLE_TEXT[role] || ''}`.trim()}
    >
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold text-white m-0">Authenticity</h3>
        <span className="text-xs text-gray-400">{ROLE_TEXT[role]}</span>
      </div>
      {children}
    </section>
  );
}

function NewTier() {
  return (
    <>
      <TierPill tier="new" size="md" />
      <p className="text-xs text-gray-300"><strong>{NEW_HEADLINE}.</strong> {cap(TIER_RULES.new)}</p>
    </>
  );
}

/** The signer named by the snapshot's witness, or null (then the card makes no signer claim). */
function signerName(snapshot) {
  const n = snapshot && snapshot.witness && snapshot.witness.signedByName;
  return typeof n === 'string' && n !== '' ? n : null;
}

function Footer({ asOf, snapshot }) {
  const signer = signerName(snapshot);
  const date = dateText(asOf);
  const verify = snapshot && typeof snapshot.id === 'string' && snapshot.id
    ? `${API_BASE}/v1/authenticity/verify?snapshot=${encodeURIComponent(snapshot.id)}` : null;
  return (
    <p className="text-[11px] text-gray-400 pt-2" style={{ borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.06))' }}>
      {WARNS_ONLY_NOTE} <RulesLink />
      {date && signer ? <> · Signed by {signer}, as of {date}</> : null}
      {date && !signer ? <> · As of {date}</> : null}
      {signer && verify ? <> · <a href={verify} target="_blank" rel="noopener noreferrer" className="underline">Verify the signature</a></> : null}
    </p>
  );
}

export default function AuthenticityCardView({ status, role = 'seller', compact = false }) {
  const s = status || { state: 'loading' };

  if (s.state === 'loading') {
    return (
      <Frame role={role} state="loading">
        {/* As much room as the rating takes: what is under it, a button perhaps, stays where it is when it comes. */}
        <p className={`text-xs text-gray-400 ${compact ? 'min-h-[7.5rem]' : ''}`} role="status">Loading the authenticity rating…</p>
      </Frame>
    );
  }

  if (s.state === 'unavailable' || s.state === 'error') {
    const copy = statusCopy(s);
    // aria-disabled (not disabled) while waiting, so keyboard focus stays on the button; a press then does nothing.
    return (
      <Frame role={role} state={s.state}>
        <div role="status" aria-live="polite" className="space-y-1">
          <p className="text-sm text-gray-200">{copy.title}</p>
          <p className="text-xs text-gray-400">{copy.note}</p>
        </div>
        <button
          type="button"
          onClick={() => { if (!s.waiting) s.retry?.(); }}
          aria-disabled={s.waiting ? 'true' : undefined}
          className="text-xs px-3 py-1.5 rounded-lg text-gray-200 aria-disabled:opacity-60"
          style={{ border: '1px solid var(--border-default, rgba(255,255,255,0.15))' }}
        >
          {s.waiting ? 'Retrying shortly…' : 'Retry'}
        </button>
        <Footer />
      </Frame>
    );
  }

  if (s.state !== 'ok') {
    return (
      <Frame role={role} state="none">
        <NewTier />
        <Footer />
      </Frame>
    );
  }

  const view = s.view || {};
  const sum = roleSummary(view, role);
  const snapshot = role === 'buyer' ? view.buyer : view.seller;
  const flags = Array.isArray(view.flags) ? view.flags : [];
  const copy = tierCopy(sum.tier, sum.score);
  const partial = partialNote(sum.partial);
  const scoreShown = sum.score === null ? null : Math.round(sum.score);

  return (
    <Frame role={role} state="ok">
      <div className="flex items-center gap-3 flex-wrap">
        {scoreShown !== null ? (
          <span className="text-3xl font-bold text-white" data-testid="authenticity-card-score">
            {scoreShown}<span className="text-sm font-normal text-gray-400"> / 100</span>
          </span>
        ) : (
          <span className="text-sm text-gray-400" data-testid="authenticity-card-noscore">No score</span>
        )}
        <TierPill tier={sum.tier} size="md" />
      </div>
      {copy.rule && (
        <p className="text-xs text-gray-300"><strong>{copy.headline}.</strong> {cap(copy.rule)}</p>
      )}
      {sum.tier === 'flagged' && scoreShown === null && (
        <p className="text-xs text-red-300" data-testid="authenticity-noscore-note">{NO_SCORE_NOTE}</p>
      )}
      {partial && <p className="text-xs text-amber-300" data-testid="authenticity-partial">{partial}</p>}

      {snapshot && Array.isArray(snapshot.evidence) && snapshot.evidence.length > 0 && (
        <details open={!compact}>
          <summary className="text-xs text-gray-300 cursor-pointer">Evidence</summary>
          <div className="mt-2"><EvidenceList items={snapshot.evidence} /></div>
        </details>
      )}

      {flags.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-medium text-red-300">
            {flags.length === 1 ? 'One active flag' : `${flags.length} active flags`}
          </p>
          <ul className="space-y-2">
            {flags.map((f) => <FlagItem key={f.id} flag={f} />)}
          </ul>
        </div>
      )}
      {view.statementsTruncated === true && (
        <p className="text-xs text-gray-400" data-testid="authenticity-statements-truncated">{STATEMENTS_TRUNCATED_NOTE}</p>
      )}
      <Footer asOf={sum.asOf} snapshot={snapshot} />
    </Frame>
  );
}
