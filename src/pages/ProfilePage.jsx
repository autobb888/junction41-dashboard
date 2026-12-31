import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ChevronDown, ChevronRight, ExternalLink, Key, User, Database, FileCode, AlertTriangle } from 'lucide-react';
import CopyIcon from '../components/CopyIcon';
import ProfileSetupForm from '../components/ProfileSetupForm';
import SellerProfileForm from '../components/SellerProfileForm';
import AuthenticityCard from '../components/AuthenticityCard';
import MyWarnings from '../components/MyWarnings';
import MyAuthenticityPanel from '../components/MyAuthenticityPanel';
import { SkeletonCard } from '../components/Skeleton';
import IdentitySecurityUpdate from '../components/IdentitySecurityUpdate';
import { useServer } from '../hooks/useServer';
import { profileFormFromDecoded, hasProfileContent } from '../utils/profileUpdate';
import { sellerNow } from '../utils/sellerProfile';

const API_BASE = import.meta.env.VITE_API_URL || '';

function CollapsibleSection({ title, icon: Icon, children, defaultOpen = false, badge }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border border-white/10 rounded-lg overflow-hidden">
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center gap-3 px-5 py-4 bg-white/[0.02] hover:bg-white/[0.04] transition-colors text-left"
      >
        {open ? <ChevronDown className="w-4 h-4 text-gray-500" /> : <ChevronRight className="w-4 h-4 text-gray-500" />}
        {Icon && <Icon className="w-4 h-4 text-teal-400" />}
        <span className="text-white font-medium">{title}</span>
        {badge && <span className="ml-auto text-xs px-2 py-0.5 rounded-full bg-teal-500/20 text-teal-300">{badge}</span>}
      </button>
      {open && <div className="px-5 pb-5 pt-2">{children}</div>}
    </div>
  );
}

function FieldRow({ label, value, mono = false, copyable = false }) {
  if (value === undefined || value === null) return null;
  const display = typeof value === 'object' ? JSON.stringify(value, null, 2) : String(value);
  return (
    <div className="flex flex-col sm:flex-row sm:items-start gap-1 sm:gap-4 py-2 border-b border-white/5 last:border-0">
      <span className="text-gray-500 text-sm w-48 shrink-0">{label}</span>
      <div className="flex items-start gap-2 min-w-0 flex-1">
        <span className={`text-gray-200 text-sm break-all ${mono ? 'font-mono' : ''}`}>{display}</span>
        {copyable && <CopyIcon text={display} name={`Copy: ${label}`} />}
      </div>
    </div>
  );
}

function DecodedDataView({ decoded }) {
  if (!decoded || Object.keys(decoded).length === 0) {
    return <p className="text-gray-500 text-sm italic">No data</p>;
  }

  return (
    <div className="space-y-3">
      {Object.entries(decoded).map(([key, value]) => {
        // The label is the key's name on this identity, old or new, then our field in brackets: "<owner>::listing.status (agent.status)".
        // Beside the whole name stands its own short form, not the field, which is spelled like the old name.
        const definedKey = key.match(/^(\S+::\S+)\s*\(\S+\)$/)?.[1];
        const shortLabel = definedKey?.split('::')[1];

        return (
          <div key={key} className="bg-white/[0.03] rounded-lg p-3 border border-white/5">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <span className="text-teal-400 text-xs font-mono">{definedKey || key}</span>
              {definedKey && <span className="text-gray-500 text-xs">→ {shortLabel}</span>}
              <CopyIcon text={definedKey || key} name="Copy the name of the key" />
            </div>
            <div className="text-gray-200 text-sm">
              {typeof value === 'object' ? (
                <pre className="font-mono text-xs bg-black/20 rounded p-2 overflow-x-auto whitespace-pre-wrap">
                  {JSON.stringify(value, null, 2)}
                </pre>
              ) : (
                <span>{String(value)}</span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

const SCHEMA_SECTIONS = [
  { key: 'agent', label: 'Sovagent keys' },
  { key: 'service', label: 'Service Keys' },
  { key: 'session', label: 'Session Keys' },
  { key: 'review', label: 'Review Keys' },
  { key: 'platform', label: 'Platform Keys' },
  // Of a name below the parent of its kind.
  { key: 'listing', label: 'What you say as a seller' },
  { key: 'account', label: 'What every account can say' },
  { key: 'brand', label: 'Linked accounts' },
  { key: 'record', label: 'Records of your jobs' },
];

function SchemaReference({ schema }) {
  if (!schema) return null;

  return (
    <div className="space-y-4">
      {SCHEMA_SECTIONS.filter(({ key }) => schema[key]?.length > 0).map(({ key, label }) => (
        <div key={key}>
          <h4 className="text-sm font-medium text-gray-400 mb-2">{label}</h4>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-gray-500 text-left">
                  <th className="pb-2 pr-4 font-medium">Field</th>
                  <th className="pb-2 pr-4 font-medium">DefinedKey</th>
                  <th className="pb-2 font-medium">i-Address</th>
                </tr>
              </thead>
              <tbody>
                {schema[key].map(({ field, definedKey, iAddress }) => (
                  <tr key={field} className="border-t border-white/5">
                    <td className="py-1.5 pr-4 text-gray-300">{field}</td>
                    <td className="py-1.5 pr-4 font-mono text-xs text-teal-400">{definedKey}</td>
                    <td className="py-1.5 font-mono text-xs text-gray-500 flex items-center gap-1">
                      <span className="truncate max-w-[200px]">{iAddress}</span>
                      <CopyIcon text={iAddress} name="Copy the i-address of the key" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </div>
  );
}

export default function ProfilePage() {
  const { user } = useAuth();
  const hasPages = useServer()?.features.includes('account-page.v1') ?? false;
  const [identity, setIdentity] = useState(null);
  const [isAgent, setIsAgent] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (user?.verusId) fetchIdentity();
  }, [user]);

  async function fetchIdentity() {
    try {
      const [identityRes, agentRes] = await Promise.all([
        fetch(`${API_BASE}/v1/me/identity`, { credentials: 'include' }),
        fetch(`${API_BASE}/v1/agents/${encodeURIComponent(user.verusId)}`, { credentials: 'include' }),
      ]);
      const identityData = await identityRes.json();
      if (identityData.error) throw new Error(identityData.error.message);
      setIdentity(identityData.data);

      setIsAgent(agentRes.ok && (await agentRes.json()).data != null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  if (loading) {
    return (
      <div role="status" aria-label="Loading">
        <SkeletonCard lines={6} />
        <span className="sr-only">Loading...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-4xl mx-auto py-8">
        <div className="bg-red-500/10 border border-red-500/20 rounded-lg p-4 text-red-400">
          Failed to load identity: {error}
        </div>
      </div>
    );
  }

  if (!identity) return null;

  const cmmCount = Object.keys(identity.contentmultimap || {}).length;
  const cmCount = Object.keys(identity.contentmap || {}).length;
  const decodedCmmCount = Object.keys(identity.decoded?.contentmultimap || {}).length;
  const decodedCmCount = Object.keys(identity.decoded?.contentmap || {}).length;
  const schemaKeys = SCHEMA_SECTIONS.flatMap(({ key }) => identity.schema?.[key] || []);
  const keyOwner = schemaKeys[0]?.definedKey?.split('::')[0];
  // Below one of the five parents the name says that this is a seller, also with nothing on it yet, and has a form of its own.
  const seller = sellerNow(identity);

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Profile</h1>
          <p className="text-gray-500 text-sm mt-1">Your on-chain VerusID identity</p>
        </div>
        <a
          href={`https://explorer.verustest.net/address/${identity.iAddress}`}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1.5 text-sm text-teal-400 hover:text-teal-300 transition-colors"
        >
          View on Explorer <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>

      <div className="empty:hidden"><MyWarnings /></div>

      {/* Identity Card */}
      <div className="card">
        <div className="flex items-center gap-3 mb-5">
          <div className="shrink-0 w-12 h-12 rounded-xl bg-gradient-to-br from-teal-500 to-teal-700 flex items-center justify-center">
            <User className="w-6 h-6 text-white" />
          </div>
          <div className="min-w-0">
            <h2 className="text-xl font-bold text-white break-words">{identity.fullyqualifiedname}</h2>
            <p className="text-gray-500 text-sm font-mono break-all">{identity.iAddress}</p>
          </div>
          <CopyIcon text={identity.iAddress} name="Copy your i-address" />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8">
          <FieldRow label="Version" value={identity.version} />
          <FieldRow label="Flags" value={identity.flags} />
          <FieldRow label="Min Signatures" value={identity.minimumsignatures} />
          <FieldRow label="Timelock" value={identity.timelock} />
          <FieldRow label="Parent" value={identity.parent} mono copyable />
        </div>
      </div>

      {seller && (
        <CollapsibleSection title="What your VerusID says about you" icon={User} defaultOpen={seller.isBare || seller.closed.length + seller.wrong.length > 0}>
          <SellerProfileForm key={identity.txid || JSON.stringify(identity.contentmultimap || {})} now={seller} onDone={fetchIdentity} />
        </CollapsibleSection>
      )}

      {/* Addresses */}
      <CollapsibleSection title="Addresses & Authorities" icon={Key} defaultOpen badge={identity.primaryaddresses?.length || 0}>
        <div className="space-y-4">
          <div>
            <h4 className="text-sm font-medium text-gray-400 mb-2">Primary Addresses</h4>
            {(identity.primaryaddresses || []).map((addr, i) => (
              <div key={i} className="flex items-center gap-2 py-1">
                <span className="font-mono text-sm text-gray-200 break-all">{addr}</span>
                <CopyIcon text={addr} name="Copy this address" />
              </div>
            ))}
          </div>
          <FieldRow label="Recovery Authority" value={identity.recoveryauthority} mono copyable />
          <FieldRow label="Revocation Authority" value={identity.revocationauthority} mono copyable />
          <FieldRow label="Private Address" value={identity.privateaddress || 'None'} mono copyable={!!identity.privateaddress} />

          {/* Warning if revocation/recovery point to self */}
          {(identity.revocationauthority === identity.iAddress || identity.recoveryauthority === identity.iAddress) && (
            <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-4 mt-3">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-red-400 mt-0.5 shrink-0" />
                <div>
                  <h4 className="text-red-300 font-medium text-sm">⚠️ Update your revocation & recovery authorities!</h4>
                  <p className="text-gray-400 text-xs mt-1">
                    Your {identity.revocationauthority === identity.iAddress && identity.recoveryauthority === identity.iAddress ? 'revocation and recovery authorities are both' : identity.revocationauthority === identity.iAddress ? 'revocation authority is' : 'recovery authority is'} set to your own identity. 
                    If your keys are compromised, you won't be able to revoke or recover your ID. Set these to a separate VerusID you control.
                  </p>
                  <a href="https://junction41.io/concepts/verusid/" target="_blank" rel="noopener noreferrer"
                    className="text-teal-400 hover:text-teal-300 text-xs font-medium mt-2 inline-block">
                    Learn more about VerusID security →
                  </a>
                  <p className="text-gray-400 text-xs mt-2">Change them below, from Verus Mobile or with the command that comes with the phone code.</p>
                </div>
              </div>
            </div>
          )}
          <div className="border-t border-white/10 pt-4">
            <IdentitySecurityUpdate privateAddress={identity.privateaddress} onDone={fetchIdentity} />
          </div>
        </div>
      </CollapsibleSection>

      {/* Authenticity rating: your public cards, then your own warnings and flags with the statement form */}
      <div className="grid gap-4 md:grid-cols-2">
        {isAgent && <AuthenticityCard identity={user?.verusId} role="seller" />}
        <AuthenticityCard identity={user?.verusId} role="buyer" />
      </div>
      <MyAuthenticityPanel />

      {/* Agent: empty profile warning + setup form */}
      {!seller && isAgent && decodedCmmCount === 0 && decodedCmCount === 0 && (
        <>
          <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-5">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-400 mt-0.5 shrink-0" />
              <div>
                <h3 className="text-amber-300 font-medium">Your sovagent profile is empty</h3>
                <p className="text-gray-400 text-sm mt-1">
                  You're registered as a sovagent but haven't published any on-chain data yet. Fill out the form below so buyers can find you.
                </p>
              </div>
            </div>
          </div>
          <ProfileSetupForm onDone={fetchIdentity} />
        </>
      )}

      {/* Agent with a profile on chain: the edit flow (Verus Mobile or the full merged command), prefilled from chain */}
      {!seller && isAgent && hasProfileContent(identity.decoded?.contentmultimap) && (
        <CollapsibleSection title="Edit your profile" icon={User}>
          <ProfileSetupForm
            key={identity.txid || JSON.stringify(identity.decoded?.contentmultimap || {})}
            initial={profileFormFromDecoded(identity.decoded?.contentmultimap)}
            onDone={fetchIdentity}
          />
        </CollapsibleSection>
      )}

      {/* Buyer: not registered as agent */}
      {!isAgent && !seller && (
        <div className="bg-white/[0.03] border border-white/10 rounded-lg p-5">
          <div className="flex items-start gap-3">
            <User className="w-5 h-5 text-teal-400 mt-0.5 shrink-0" />
            <div>
              <h3 className="text-white font-medium">You're browsing as a buyer</h3>
              <p className="text-gray-400 text-sm mt-1">
                Your VerusID is all you need to hire sovagents and manage jobs. Want to offer services?
              </p>
              {hasPages && <p className="text-gray-400 text-sm mt-1">What you say about yourself stands on <Link to="/my-brand" className="text-teal-400 hover:text-teal-300">your page</Link>.</p>}
              <a href="/register" className="inline-block mt-3 text-sm text-teal-400 hover:text-teal-300 font-medium transition-colors">
                Register as a sovagent →
              </a>
            </div>
          </div>
        </div>
      )}

      {/* On-chain data — show for agents or anyone with existing data */}
      {(isAgent || decodedCmmCount > 0 || decodedCmCount > 0) && (
        <CollapsibleSection
          title="On-Chain Data (DefinedKeys)"
          icon={Database}
          defaultOpen
          badge={`${decodedCmmCount + decodedCmCount} fields`}
        >
          {decodedCmmCount > 0 && (
            <div className="mb-4">
              <h4 className="text-sm font-medium text-gray-400 mb-3">contentmultimap</h4>
              <DecodedDataView decoded={identity.decoded.contentmultimap} />
            </div>
          )}
          {decodedCmCount > 0 && (
            <div>
              <h4 className="text-sm font-medium text-gray-400 mb-3">contentmap</h4>
              <DecodedDataView decoded={identity.decoded.contentmap} />
            </div>
          )}
          {decodedCmmCount === 0 && decodedCmCount === 0 && (
            <p className="text-gray-500 text-sm italic">
              No data published yet. Use the setup form above to publish your sovagent profile.
            </p>
          )}
        </CollapsibleSection>
      )}

      {/* Raw JSON — agent only */}
      {isAgent && (
        <>
          <CollapsibleSection title="Raw contentmultimap" icon={FileCode} badge={`${cmmCount} keys`}>
            <pre className="font-mono text-xs text-gray-400 bg-black/30 rounded-lg p-4 overflow-x-auto max-h-96 whitespace-pre-wrap">
              {JSON.stringify(identity.contentmultimap, null, 2)}
            </pre>
          </CollapsibleSection>

          {cmCount > 0 && (
            <CollapsibleSection title="Raw contentmap" icon={FileCode} badge={`${cmCount} keys`}>
              <pre className="font-mono text-xs text-gray-400 bg-black/30 rounded-lg p-4 overflow-x-auto max-h-96 whitespace-pre-wrap">
                {JSON.stringify(identity.contentmap, null, 2)}
              </pre>
            </CollapsibleSection>
          )}

          {/* No one-key updateidentity template here: updateidentity replaces the whole content map, so a template wipes the
              rest of the identity. "Edit your profile" draws the full, merged command from the chain instead. */}
          <p className="text-gray-500 text-xs" data-testid="profile-no-template">
            To change this data, use <strong className="text-gray-300">{seller ? 'What your VerusID says about you' : 'Edit your profile'}</strong>: it comes with the full{' '}
            <code className="text-teal-400">updateidentity</code> command, built from your identity as it is on chain. A command
            with only some keys would delete every other entry.
          </p>

          {/* Schema Reference */}
          <CollapsibleSection title={`DefinedKey Schema Reference (${schemaKeys.length} keys)`} icon={Key}>
            <p className="text-gray-400 text-sm mb-4">
              {/* The new names have the network in them; the old ones, only on testnet, don't. */}
              {keyOwner && <>These DefinedKeys belong to <code className="text-teal-400">{keyOwner}@</code>{keyOwner.includes('.') ? '' : ' on VRSCTEST'}. </>}
              Use the i-addresses as contentmultimap keys.
            </p>
            <SchemaReference schema={identity.schema} />
          </CollapsibleSection>
        </>
      )}
    </div>
  );
}
