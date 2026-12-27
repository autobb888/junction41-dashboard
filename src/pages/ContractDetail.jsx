import { useState, useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../utils/api';
import usePageTitle from '../hooks/usePageTitle';
import { stateLabel, stateTone, stateKey, modeLabel, endReasonLabel, money, when, duration, unitName, uptime } from '../utils/contractView';
import WarningBadge from '../components/WarningBadge';

function Row({ label, children }) {
  if (children == null || children === '' || children === false) return null;
  return (
    <div className="flex justify-between gap-4 py-1.5 text-sm border-b border-gray-700/40 last:border-0">
      <span className="text-gray-400">{label}</span>
      <span className="text-white text-right break-all">{children}</span>
    </div>
  );
}
const Card = ({ title, children }) => (
  <section className="bg-gray-800/50 rounded-xl p-5 mb-4 border border-gray-700/50">
    <h2 className="text-lg font-semibold text-white mb-3">{title}</h2>
    {children}
  </section>
);

export default function ContractDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  usePageTitle('Contract');
  const [c, setC] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const res = await apiFetch(`/v1/contracts/${encodeURIComponent(id)}`);
        const body = await res.json().catch(() => ({}));
        if (!live) return;
        if (!res.ok || !body.data) setError(body?.error?.message || 'Could not load this contract');
        else setC(body.data);
      } catch {
        if (live) setError('Could not load this contract');
      }
    })();
    return () => { live = false; };
  }, [id]);

  return (
    <div className="max-w-3xl mx-auto px-4 py-8">
      <Link to="/contracts" className="text-sm text-verus-blue hover:underline">&larr; All contracts</Link>
      {error && <div className="bg-red-500/10 border border-red-500/30 text-red-400 rounded-lg p-4 mt-4" role="alert">{error}</div>}
      {!error && !c && <p className="text-gray-400 mt-4" role="status">Loading contract...</p>}
      {c && <Body c={c} me={user?.verusId} />}
    </div>
  );
}

function Body({ c, me }) {
  const key = stateKey(c);
  const terms = c.terms && typeof c.terms === 'object' ? c.terms : {};
  const role = me && me === c.buyer ? 'Buyer' : me && me === c.seller ? 'Sovagent (seller)' : null;
  const payments = Array.isArray(c.credited) ? c.credited : [];
  const refund = money(c.refundOwed, c.currency);
  const settled = key === 'settled';
  const ext = Number(c.extensionSeconds) || 0;
  const given = Number(c.disputeSeconds) || 0;
  // The real end is termEnd plus the added time (the backend's own end check does the same sum).
  const added = ext + given;
  const endMs = c.termEnd ? new Date(c.termEnd).getTime() + added * 1000 : NaN;
  const endsAt = c.termEnd && Number.isFinite(endMs) ? new Date(endMs).toISOString() : c.termEnd;
  // Stage 2B: a data contract is on one dataset and counts answered queries (terms.unit 'query'); a model one tokens.
  // A metered contract pays the unit price per unit and has no cap; a pass is paid up front, never per unit, and
  // counts against its daily cap (the seller's dispatcher prices a unit only when metered and caps only a pass).
  const pass = c.mode === 'pass';
  const unitPrice = pass ? null : money(terms.unitPrice, c.currency);
  const cap = pass ? terms.fairUse?.dailyUnits : null;
  return (
    <>
      <div className="flex items-center justify-between flex-wrap gap-3 my-4">
        <h1 className="text-2xl font-bold text-white">{c.kind || 'Contract'} · {modeLabel(c.mode)}</h1>
        <span className={`text-sm px-3 py-1 rounded-full ${stateTone(c)}`}>{stateLabel(c)}</span>
      </div>

      <Card title="Contract">
        <Row label="Your side">{role}</Row>
        <Row label="Buyer">{c.buyer}<WarningBadge account={c.buyer} name={c.buyer} /></Row>
        <Row label="Sovagent">{c.seller}<WarningBadge account={c.seller} name={c.seller} /></Row>
        <Row label="Dataset">{c.kind === 'data' ? c.datasetId : null}</Row>
        <Row label="Price">{money(c.price, c.currency)}</Row>
        <Row label="Fee">{money(c.fee, c.currency)}</Row>
        <Row label="Requested">{when(c.createdAt)}</Row>
        <Row label="Why it ended">{endReasonLabel(c.endReason)}</Row>
        <Row label="Why it was refused">{c.refuseReason}</Row>
        {key === 'ended' && <Row label="Settles by">{when(c.settleBy)}</Row>}
        {settled && <Row label="Settled">{when(c.settledAt)}</Row>}
        {refund && Number(c.refundOwed) > 0 && <Row label="Refund">{`Refund owed ${refund}`}</Row>}
      </Card>

      <Card title="Terms">
        <Row label="Mode">{modeLabel(c.mode)}</Row>
        <Row label="Unit">{terms.unit}</Row>
        <Row label="Unit price">{unitPrice && terms.unit ? `${unitPrice} per ${unitName(terms.unit)}` : unitPrice}</Row>
        <Row label="Minimum deposit">{terms.minDeposit}</Row>
        <Row label="Requests per second">{terms.fairUse?.rps}</Row>
        <Row label="Concurrent calls">{terms.fairUse?.concurrent}</Row>
        <Row label="Daily cap">{Number.isInteger(cap) ? `${cap} ${unitName(terms.unit, cap) || 'units'}` : null}</Row>
        <Row label="Uptime target">{uptime(terms.uptimeTarget)}</Row>
      </Card>

      <Card title="Term">
        <Row label="Length">{c.termDays ? `${c.termDays} days` : null}</Row>
        <Row label="Starts">{when(c.termStart)}</Row>
        <Row label="Ends">{c.termEnd ? `${when(endsAt)}${added > 0 ? ` (includes ${duration(added)} added)` : ''}` : null}</Row>
        <Row label="Extensions">{ext > 0 ? `Extension ${duration(ext)}` : 'None'}</Row>
        <Row label="Paused time given back">{given > 0 ? duration(given) : null}</Row>
      </Card>

      <Card title="Payments">
        {payments.length === 0 ? <p className="text-sm text-gray-400">No payment credited yet.</p> : payments.map((p) => (
          <Row key={`${p.txid}-${p.kind}`} label={`${p.kind} ${p.txid}`}>{money(p.amount, c.currency)}</Row>
        ))}
      </Card>
    </>
  );
}
