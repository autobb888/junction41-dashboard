// Your own authenticity warnings and flags, with the "add statement" form (Task 9, ruling D3).
//
// Shows only what GET /v1/me/authenticity returns: each private warning with its public and party evidence items,
// the last day of its grace, and its statements; each public flag the same way; and the note when statements were
// capped. One statement per warning or flag: the form shows only while the server says one can be added.
//
// The statement message is the server's (src/utils/authenticityStatement.js): fetched, shown, signed with the
// person's VerusID through the signmessage path the other signed actions use, and posted back with the server's
// own text and timestamp. Follow-up Task 5: beside it, "Sign with Verus Mobile 1.1" (StatementPhoneSign.jsx) carries the
// same server message to the phone; the server saves it through the same acceptance.
import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../utils/api';
import SignCopyButtons from './SignCopyButtons';
import CopyButton from './CopyButton';
import Readers from './Readers';
import StatementPhoneSign from './StatementPhoneSign';
import useStatementPhone from '../hooks/useStatementPhone';
import { EvidenceList, StatementList, FlagItem, RulesLink } from './AuthenticityParts';
import { dateText, STATEMENTS_TRUNCATED_NOTE } from '../utils/authenticity';
import {
  requestStatementMessage, submitStatement, isPreparedExpired, signCommand, cleanSignature,
} from '../utils/authenticityStatement';

const MAX_TEXT = 2000;
const cap = (s) => (typeof s === 'string' && s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const ownStatement = (item, kind) => (item.statements || []).some((s) => s.madeOn === `this-${kind}`);

function Notice({ notice }) {
  if (!notice) return null;
  return <p role="alert" className="text-xs text-amber-300" data-testid="statement-notice">{notice.message}</p>;
}

export function StatementForm({ target, onChanged }) {
  const { user } = useAuth();
  const idName = user?.identityName ? `${user.identityName}@` : (user?.verusId || 'yourID@');
  const [text, setText] = useState('');
  const [prepared, setPrepared] = useState(null);
  const [signature, setSignature] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const phone = useStatementPhone({ target, onChanged });

  function editText(v) {
    setText(v);
    // The message is bound to the text: an edit needs a fresh one, and a phone code drawn for the old text comes down.
    if (prepared) { setPrepared(null); setSignature(''); }
    phone.invalidate();
  }

  async function getMessage() {
    setBusy(true);
    setNotice(null);
    const r = await requestStatementMessage(apiFetch, { target, text });
    setBusy(false);
    if (r.ok) { setPrepared(r.prepared); setSignature(''); return; }
    if (r.outcome.kind === 'closed' || r.outcome.kind === 'exists') { onChanged?.(r.outcome.message); return; }
    setNotice(r.outcome);
  }

  async function submit() {
    // Timed from when the message arrived here (I-3); a real expiry also comes back as 400 INVALID_TIMESTAMP.
    if (isPreparedExpired(prepared)) {
      setPrepared(null);
      setSignature('');
      setNotice({ kind: 'refetch', message: 'The signing window has passed. Get a fresh message and sign it again.' });
      return;
    }
    setBusy(true);
    setNotice(null);
    const r = await submitStatement(apiFetch, target, prepared, signature);
    setBusy(false);
    if (r.ok) { onChanged?.('Your statement was added. It is public and permanent.'); return; }
    const k = r.outcome.kind;
    if (k === 'closed' || k === 'exists') { onChanged?.(r.outcome.message); return; }
    setNotice(r.outcome);
    if (k === 'resign') setSignature('');
    else if (k === 'refetch') { setPrepared(null); setSignature(''); }
  }

  const cmd = prepared ? signCommand(idName, prepared.message) : null;
  return (
    <div className="space-y-2 pt-2" data-testid="statement-form" style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}>
      <label htmlFor={`statement-${target}`} className="block text-xs text-gray-300">Add a statement (one per warning or flag)</label>
      <textarea
        id={`statement-${target}`}
        value={text}
        onChange={(e) => editText(e.target.value)}
        disabled={phone.saving}
        maxLength={MAX_TEXT}
        rows={3}
        className="w-full rounded-lg p-2 text-sm text-white resize-none"
        style={{ background: 'var(--bg-inset, rgba(0,0,0,0.3))', border: '1px solid var(--border-subtle, rgba(255,255,255,0.1))' }}
        placeholder="Your side, in your own words"
      />
      <p className="text-[11px] text-gray-400 text-right">{text.length}/{MAX_TEXT}</p>
      <Readers kind="public-words" />
      <p className="text-xs text-gray-400">A statement stays. You can&apos;t change it or take it back.</p>
      {!prepared && (
        <button
          type="button"
          onClick={getMessage}
          disabled={busy || text.trim() === ''}
          className="text-xs px-3 py-1.5 rounded-lg font-medium text-black bg-teal-400 disabled:opacity-50"
        >
          {busy ? 'Preparing…' : 'Get the message to sign'}
        </button>
      )}
      {prepared && (
        <div className="space-y-2" data-testid="statement-signing">
          {prepared.note && <p className="text-xs text-amber-300">{prepared.note}</p>}
          <p className="text-xs text-gray-400">Junction41 prepared this message. Sign it exactly as shown with {idName}:</p>
          <pre className="rounded-lg p-2 text-[11px] text-gray-200 whitespace-pre-wrap break-all" style={{ background: 'var(--bg-inset, rgba(0,0,0,0.3))' }} data-testid="statement-message">{prepared.message}</pre>
          <div className="flex items-center gap-2 flex-wrap">
            <CopyButton text={prepared.message} label="Copy message" />
            <SignCopyButtons command={cmd} />
          </div>
          <code className="block rounded-lg p-2 text-[11px] text-green-400 break-all" style={{ background: 'rgba(0,0,0,0.4)' }} data-testid="statement-command">{cmd}</code>
          <label htmlFor={`statement-signature-${target}`} className="block text-xs text-gray-300">Paste signature</label>
          <input
            id={`statement-signature-${target}`}
            type="text"
            value={signature}
            onChange={(e) => setSignature(cleanSignature(e.target.value))}
            placeholder="Paste the signature (AW1B…)"
            className="w-full rounded-lg p-2 text-sm font-mono text-white"
            style={{ background: 'var(--bg-inset, rgba(0,0,0,0.3))', border: '1px solid var(--border-subtle, rgba(255,255,255,0.1))' }}
          />
          <button
            type="button"
            onClick={submit}
            disabled={busy || signature.trim() === ''}
            className="text-xs px-3 py-1.5 rounded-lg font-medium text-black bg-teal-400 disabled:opacity-50"
          >
            {busy ? 'Checking the signature…' : 'Add the signed statement'}
          </button>
        </div>
      )}
      <Notice notice={notice} />
      <StatementPhoneSign phone={phone} text={text} />
    </div>
  );
}

function WarningItem({ warning, onChanged }) {
  return (
    <li className="rounded-lg p-3 space-y-2" style={{ background: 'rgba(251,191,36,0.06)', border: '1px solid rgba(251,191,36,0.2)' }} data-testid="authenticity-warning">
      <p className="text-sm font-medium text-amber-300">Warning: {cap(warning.label || warning.ruleId)}</p>
      <p className="text-xs text-gray-400">
        Found {dateText(warning.warnedAt) || 'recently'}.{' '}
        {warning.graceLastDay
          ? <>Private until the end of {warning.graceLastDay} (UTC). If the pattern is still measured after that, it becomes a public flag.</>
          : <>The grace period starts once the private notice is delivered.</>}
      </p>
      <details open>
        <summary className="text-xs text-gray-300 cursor-pointer">Evidence</summary>
        <div className="mt-2"><EvidenceList items={warning.evidence} /></div>
      </details>
      <StatementList statements={warning.statements} />
      {warning.canAddStatement === true && !ownStatement(warning, 'warning') && <StatementForm target={warning.id} onChanged={onChanged} />}
    </li>
  );
}

export default function MyAuthenticityPanel({ hideWhenEmpty = false }) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);
  const [panelNotice, setPanelNotice] = useState(null);

  useEffect(() => {
    let live = true;
    (async () => {
      let r;
      try {
        const res = await apiFetch('/v1/me/authenticity');
        const body = await res.json().catch(() => null);
        r = res.ok && body && body.data ? { state: 'ok', data: body.data } : { state: 'error' };
      } catch {
        r = { state: 'error' };
      }
      if (live) setResult({ attempt, ...r });
    })();
    return () => { live = false; };
  }, [attempt]);

  // After a statement is added, or its target turns out closed, reload and say what happened.
  const reload = (message) => { setPanelNotice(typeof message === 'string' ? message : null); setAttempt((n) => n + 1); };
  const current = result && result.attempt === attempt ? result : (result || { state: 'loading' });

  if (current.state === 'loading') {
    return hideWhenEmpty ? null : <p className="text-xs text-gray-400" role="status">Loading your authenticity warnings…</p>;
  }
  if (current.state === 'error') {
    // Final review D M-6: even where the panel hides when empty (the dashboard), a failed load is not "nothing open":
    // say so, with a retry, so an open warning is not silently out of sight during an outage.
    return (
      <section className="card space-y-2" data-testid="my-authenticity" style={{ padding: '18px 20px' }}>
        <p className="text-sm text-gray-200">Couldn't load your authenticity warnings.</p>
        <button type="button" onClick={reload} className="text-xs px-3 py-1.5 rounded-lg text-gray-200" style={{ border: '1px solid rgba(255,255,255,0.15)' }}>Retry</button>
      </section>
    );
  }

  const d = current.data;
  const warnings = Array.isArray(d.warnings) ? d.warnings : [];
  const flags = Array.isArray(d.flags) ? d.flags : [];
  if (warnings.length === 0 && flags.length === 0 && hideWhenEmpty) return null;

  return (
    <section className="card space-y-3" data-testid="my-authenticity" style={{ padding: '18px 20px' }}>
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold text-white m-0">Your authenticity warnings and flags</h3>
        <RulesLink>The rules</RulesLink>
      </div>
      {panelNotice && <p role="status" className="text-xs text-teal-300" data-testid="my-authenticity-notice">{panelNotice}</p>}
      {warnings.length === 0 && flags.length === 0 && (
        <p className="text-xs text-gray-400">No open warnings or flags.</p>
      )}
      {warnings.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs text-gray-400">Private warnings: only you can see these. A statement you add is public and permanent.</p>
          <ul className="space-y-2">
            {warnings.map((w) => <WarningItem key={w.id} warning={w} onChanged={reload} />)}
          </ul>
        </div>
      )}
      {flags.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs text-gray-400">Public flags on your identity.</p>
          <ul className="space-y-2">
            {flags.map((f) => (
              <FlagItem key={f.id} flag={f}>
                {f.canAddStatement === true && !ownStatement(f, 'flag') && <StatementForm target={f.id} onChanged={reload} />}
              </FlagItem>
            ))}
          </ul>
        </div>
      )}
      {d.statementsTruncated === true && (
        <p className="text-xs text-gray-400" data-testid="authenticity-statements-truncated">{STATEMENTS_TRUNCATED_NOTE}</p>
      )}
    </section>
  );
}
