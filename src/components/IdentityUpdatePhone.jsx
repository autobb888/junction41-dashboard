// Follow-up Task 10: "Update with Verus Mobile" for a write to your own identity: the buyer receipt (B26), a review on
// the sovagent's identity (S12), the profile and services (S2), the revocation and recovery authorities (B28) and the
// private address (B29).
//
// It draws what useIdentityUpdatePhone holds: the button, the authority targets and warnings to confirm (each target by
// friendly name AND i-address), the QR (or, past QR capacity, only the deeplink button a phone-only user taps), what
// the phone will be asked to do, the experimental-deeplinks switch note, the status while the transaction is mined, and
// the same update as a shell-quoted command for Verus Desktop or the CLI. The server builds the update from the
// identity as it is on chain, so nothing else on the identity is lost.
import { useEffect, useRef } from 'react';
import QRCode from 'react-qr-code';
import CopyButton from './CopyButton';
import ExperimentalDeeplinksNote from './ExperimentalDeeplinksNote';
import useIdentityUpdatePhone from '../hooks/useIdentityUpdatePhone';
import { safeWalletDeeplink } from '../utils/walletDeeplink';
import { GENREQ_LABEL } from '../utils/walletProtocol';
import { QR_MAX_CHARS, QR_SIZE } from '../utils/identityUpdatePhone';

const WHY = 'Verus Mobile 1.1 keeps identity updates behind this switch.';

function CliCommand({ command, label = 'Or paste this into Verus Desktop (Help → Debug Window → Console) or the CLI:' }) {
  if (!command) return null;
  return (
    <div className="space-y-1">
      <p className="text-xs text-gray-400">{label}</p>
      <div className="relative">
        <pre data-testid="identity-update-cli" className="bg-gray-900 rounded-lg p-3 pr-20 text-[11px] text-green-400 overflow-x-auto whitespace-pre-wrap break-all border border-gray-700 max-h-48 overflow-y-auto">{command}</pre>
        <CopyButton text={command} className="absolute top-2 right-2" />
      </div>
    </div>
  );
}

function Target({ t }) {
  return (
    <li className="text-xs text-gray-200">
      <span className="capitalize">{t.role}</span>: <strong className="text-white">{t.name}</strong>{' '}
      <span className="font-mono text-gray-400 break-all">{t.iAddress}</span>
    </li>
  );
}

/**
 * target: { inboxId } or { kind, … }, or a function returning one when asked (a form's current values). title names the
 * write; note is shown under it (e.g. "Anyone can see a private address"). version: change it when what would be
 * written changes, and a drawn code is taken down.
 */
export default function IdentityUpdatePhone({ target, title, note, onDone, disabled, version, buttonLabel = 'Update with Verus Mobile', testId = 'identity-update-phone' }) {
  const phone = useIdentityUpdatePhone({ target, onDone });
  const u = phone.update;
  const link = u ? safeWalletDeeplink(u.deeplink) : null;
  const fitsQr = link && link.length <= QR_MAX_CHARS;
  const ask = (extra) => phone.request(extra);
  const lastVersion = useRef(version);
  useEffect(() => {
    if (lastVersion.current === version) return;
    lastVersion.current = version;
    phone.invalidate();
  }, [version]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="rounded-lg p-3 space-y-3" style={{ background: 'var(--bg-inset)', border: '1px solid var(--border-subtle)' }} data-testid={testId}>
      {title && <p className="text-sm text-white font-medium">{title}</p>}
      {note && <p className="text-xs text-gray-400">{note}</p>}

      {phone.phase === 'approved' ? (
        <div className="space-y-1" role="status" data-testid="identity-update-done">
          <p className="text-sm text-emerald-300">Done: the update is on chain and your identity shows it.</p>
          {phone.txid && <p className="text-[11px] font-mono text-gray-500 break-all">tx {phone.txid}</p>}
        </div>
      ) : u ? (
        <div className="space-y-2">
          <ExperimentalDeeplinksNote required why={WHY} />
          {u.identity && (
            <p className="text-xs text-gray-300">
              Updating <strong className="text-white">{u.identity.name}</strong> <span className="font-mono text-gray-500 break-all">{u.identity.iAddress}</span>
            </p>
          )}
          {phone.phase === 'pending' && (
            <>
              {fitsQr ? (
                <div className="bg-white p-4 rounded-lg inline-block max-w-full">
                  <QRCode value={link} size={QR_SIZE} level="L" title="Identity update phone code QR" style={{ height: 'auto', maxWidth: '100%', width: `min(${QR_SIZE}px, 100%)` }} />
                </div>
              ) : (
                <p className="text-xs text-amber-300" data-testid="identity-update-too-long">
                  This update is too long for a QR code. Open this page on the phone that has {GENREQ_LABEL} and tap the button below, or use the command.
                </p>
              )}
              <div>
                <a href={link} className="inline-flex items-center justify-center gap-2 text-xs px-3 py-1.5 rounded-lg font-medium text-black bg-teal-400">
                  Open in Verus Mobile
                </a>
              </div>
            </>
          )}
          <details>
            <summary className="text-xs text-gray-300 cursor-pointer">What the phone will ask you to do</summary>
            <ul className="mt-2 list-disc pl-5 text-[11px] text-gray-200 space-y-0.5" data-testid="identity-update-lines">
              {u.lines.map((l, i) => <li key={i}>{l}</li>)}
            </ul>
          </details>
          <p className="text-xs text-gray-400" role="status" data-testid="identity-update-status">
            {phone.phase === 'submitted'
              ? 'Sent from the phone. Waiting for the transaction to be mined and checked (about a minute)…'
              : 'Waiting for the phone…'}
          </p>
          <CliCommand command={u.cliCommand} />
        </div>
      ) : phone.ack ? (
        <div className="space-y-2" data-testid="identity-update-ack">
          <p className="text-xs text-gray-300">You are about to set:</p>
          <ul className="space-y-1">{phone.ack.targets.map((t) => <Target key={t.role} t={t} />)}</ul>
          {phone.ack.warnings.map((w, i) => (
            <p key={i} role="alert" className="text-xs text-amber-300">{w.message}</p>
          ))}
          <div className="flex gap-2">
            <button type="button" onClick={() => ask({ acknowledged: true })} disabled={phone.busy} className="text-xs px-3 py-1.5 rounded-lg font-medium text-black bg-amber-400 disabled:opacity-50">
              I understand, continue
            </button>
            <button type="button" onClick={phone.cancelAck} className="text-xs px-3 py-1.5 rounded-lg text-gray-300 border border-white/10">
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          {phone.stale && <p className="text-xs text-amber-300" role="status">You changed the form after the code was drawn, so that code will not be used. Make a new one.</p>}
          <button
            type="button"
            onClick={() => ask()}
            disabled={phone.busy || disabled}
            className="text-xs px-3 py-1.5 rounded-lg font-medium text-black bg-teal-400 disabled:opacity-50"
          >
            {phone.busy ? 'Preparing…' : buttonLabel}
          </button>
        </div>
      )}
      {phone.cliOnly && (
        <div className="space-y-2" data-testid="identity-update-cli-only">
          <p role="alert" className="text-xs text-amber-300">{phone.cliOnly.message}</p>
          <CliCommand command={phone.cliOnly.cliCommand} label="Paste this into Verus Desktop (Help → Debug Window → Console) or the CLI:" />
        </div>
      )}
      {phone.error && <p role="alert" className="text-xs text-amber-300" data-testid="identity-update-error">{phone.error}</p>}
    </div>
  );
}
