import { ShieldCheck } from 'lucide-react';
import { formatDateTime } from '../utils/date';

const RED = 'var(--status-error)';
const AMBER = 'var(--status-warning)';
const GREEN = 'var(--status-success)';
const DIM = { color: 'var(--text-tertiary)' };
const LAST_DAYS = 3;

/** In one line whether it is there, and its color. */
function stateOf(s) {
  if (!s) return ["Junction41 couldn't read how it is. Look at its log.", RED];
  if (!s.isSet) return ["Not set up. No sealed hire can have Junction41's SovGuard.", s.settingsProblem ? RED : 'var(--status-neutral)'];
  if (s.awaySince) return [`It has been away since ${formatDateTime(s.awaySince)}. The times of the hires that have it on stand still.`, RED];
  if (!s.lookedAt) return ['Nobody looked at it yet.', AMBER];
  return ['It is there.', GREEN];
}

function Fact({ name, children, color }) {
  return (
    <div className="flex flex-wrap gap-x-3 text-sm">
      <dt style={DIM}>{name}</dt>
      <dd className="min-w-0 break-words" style={{ color: color ?? 'var(--text-primary)', overflowWrap: 'anywhere' }}>{children}</dd>
    </div>
  );
}

function Outages({ outages }) {
  if (outages.length === 0) return <p className="text-sm" style={DIM}>Not away in the last 30 days.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left" style={DIM}>
            {['Away from', 'To', 'For', 'Why', 'Hires moved'].map((name) => <th key={name} className="pb-2 pr-4 font-medium whitespace-nowrap">{name}</th>)}
          </tr>
        </thead>
        <tbody>
          {outages.map((o) => (
            <tr key={o.from} className="border-t text-xs" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}>
              <td className="py-2 pr-4 whitespace-nowrap">{formatDateTime(o.from)}</td>
              <td className="py-2 pr-4 whitespace-nowrap" style={o.to ? undefined : { color: RED }}>{o.to ? formatDateTime(o.to) : 'Still away'}</td>
              <td className="py-2 pr-4 whitespace-nowrap">{o.length}</td>
              <td className="py-2 pr-4 font-mono">{o.reason || 'Unknown'}</td>
              <td className="py-2">{o.isMoved ? o.hiresMoved ?? 0 : 'Not yet'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** `sovguard` of the admin stats: Junction41's SovGuard for the hires that Junction41 can't read. Null when the server couldn't read it. */
export default function SovguardAdmin({ sovguard: s }) {
  if (s === undefined) return null; // a server that doesn't know it yet
  const [says, color] = stateOf(s);
  const days = s?.signingKeyDaysLeft;
  return (
    <div className="rounded-xl border p-5 space-y-4" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
      <div className="flex items-center gap-2">
        <ShieldCheck size={18} style={{ color }} />
        <h2 className="text-lg font-semibold text-white">SovGuard for sealed hires</h2>
      </div>
      <p className="text-sm" role="status" style={{ color }}>{says}</p>
      {s?.settingsProblem && <p className="text-sm" role="alert" style={{ color: RED }}>{`The settings aren't right: ${s.settingsProblem}`}</p>}
      {s?.isSet && (
        <>
          {s.warning && <p className="text-sm" role="alert" style={{ color: days <= LAST_DAYS ? RED : AMBER }}>{s.warning}</p>}
          <dl className="space-y-1">
            <Fact name="Address">{s.address}</Fact>
            <Fact name="Last looked at">{s.lookedAt ? `${formatDateTime(s.lookedAt)}: ${s.lastResult}` : 'Never'}</Fact>
            <Fact name="Signing key" color={s.warning ? (days <= LAST_DAYS ? RED : AMBER) : undefined}>
              {s.signingKeyEndsAt ? `ends ${formatDateTime(s.signingKeyEndsAt)}, ${days < 0 ? 'which has passed' : `in ${days} day${days === 1 ? '' : 's'}`}` : 'Its end is not known yet'}
            </Fact>
            <Fact name="Away for longer than">{`${s.refuseAfterMinutes} min: new hires that want it are refused`}</Fact>
            {s.passPublicKey && <Fact name="Pass key, for its own settings"><span className="font-mono text-xs">{s.passPublicKey}</span></Fact>}
          </dl>
          <Outages outages={Array.isArray(s.outages) ? s.outages : []} />
        </>
      )}
    </div>
  );
}
