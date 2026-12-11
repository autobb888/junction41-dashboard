// Follow-up Task 10: change your revocation and recovery authorities (audit B28) and your private address (B29) from
// Verus Mobile or with the CLI command that comes with the phone code.
//
// The server resolves each authority on chain and refuses one that is missing or revoked, any Junction41 platform
// identity (never, whatever is clicked: fix round 1, C-1), this identity being revoked, and a change only the current
// authority may sign; it never touches primary addresses or minimum signatures. Before drawing a code it shows each
// target by friendly name AND i-address with plain warnings judged on the resulting pair (freeze; one identity holding
// both roles needs its name typed), and you confirm. Both writes carry the identity's whole content map forward (an
// updateidentity without it wipes the content; testnet 2026-12-11).
import { useState } from 'react';
import IdentityUpdatePhone from './IdentityUpdatePhone';

const input = 'w-full px-3 py-1.5 bg-gray-900 border border-gray-700 rounded text-sm text-white placeholder-gray-500 focus:outline-none focus:border-verus-blue font-mono';

export function AuthoritiesUpdate({ onDone }) {
  const [revocation, setRevocation] = useState('');
  const [recovery, setRecovery] = useState('');
  const body = { kind: 'authorities', ...(revocation.trim() ? { revocation: revocation.trim() } : {}), ...(recovery.trim() ? { recovery: recovery.trim() } : {}) };
  const empty = !body.revocation && !body.recovery;
  return (
    <div className="space-y-3" data-testid="authorities-update">
      <h4 className="text-sm font-medium text-gray-300">Change revocation and recovery authorities</h4>
      <p className="text-xs text-gray-400">
        Name a separate VerusID you control (a friendly name like <span className="font-mono">yourname@</span> or an i-address). Leave one empty to keep it.
        Whoever controls the revocation identity can freeze this identity; whoever controls the recovery identity can take it back.
        Junction41's own identities can never be chosen.
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label htmlFor="auth-revocation" className="block text-xs text-gray-400 mb-1">Revocation identity</label>
          <input id="auth-revocation" aria-label="Revocation identity" value={revocation} onChange={(e) => setRevocation(e.target.value)} placeholder="yourname@" className={input} />
        </div>
        <div>
          <label htmlFor="auth-recovery" className="block text-xs text-gray-400 mb-1">Recovery identity</label>
          <input id="auth-recovery" aria-label="Recovery identity" value={recovery} onChange={(e) => setRecovery(e.target.value)} placeholder="yourname@" className={input} />
        </div>
      </div>
      <IdentityUpdatePhone
        testId="authorities-phone"
        target={() => (empty ? null : body)}
        version={JSON.stringify(body)}
        disabled={empty}
        onDone={onDone}
      />
    </div>
  );
}

export function PrivateAddressUpdate({ current, onDone }) {
  const [address, setAddress] = useState('');
  const a = address.trim();
  const shaped = /^zs1[02-9ac-hj-np-z]{60,90}$/.test(a);
  return (
    <div className="space-y-3" data-testid="private-address-update">
      <h4 className="text-sm font-medium text-gray-300">{current ? 'Change your private address' : 'Add a private address'}</h4>
      <p className="text-xs text-amber-300/90">
        Anyone can see a private address on an identity. Payments to it stay shielded, but the address itself is public.
      </p>
      <p className="text-xs text-gray-400">
        Copy a <span className="font-mono">zs1…</span> address from a wallet that holds private funds: Verus Desktop (make one with{' '}
        <span className="font-mono">z_getnewaddress</span>), or Verus Mobile if your version has a private wallet. Verus Mobile then asks you to approve the change.
      </p>
      <div>
        <label htmlFor="private-address" className="block text-xs text-gray-400 mb-1">Private address</label>
        <input id="private-address" aria-label="Private address" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="zs1…" className={input} />
        {a && !shaped && <p role="alert" className="text-xs text-amber-300 mt-1">That does not look like a private (zs1…) address.</p>}
      </div>
      <IdentityUpdatePhone
        testId="private-address-phone"
        target={() => (shaped ? { kind: 'private_address', address: a } : null)}
        version={a}
        disabled={!shaped}
        onDone={onDone}
      />
    </div>
  );
}

/** Both panels, as the profile page shows them under Addresses & Authorities. */
export default function IdentitySecurityUpdate({ privateAddress, onDone }) {
  return (
    <div className="space-y-6">
      <AuthoritiesUpdate onDone={onDone} />
      <PrivateAddressUpdate current={privateAddress} onDone={onDone} />
    </div>
  );
}
