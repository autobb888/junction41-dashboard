// Follow-up Task 8: extension, budget top-up, rework and paid reactivation payments from Verus Mobile.
//
// Verus Mobile pays one output per scan, so each of these payments is two scans: the sovagent's labour and the 5%
// platform fee, each a one-output VerusPay invoice for that leg (GET /v1/jobs/:id/payment-qr?type=agent|fee&leg=
// extension|rework|reactivation&legId=<id>). The payment watcher records each leg on its own. A buyer who pastes
// txids by hand says which leg each one paid: two txids (one per leg), or one txid for a single transaction that paid
// both outputs (the CLI `sendcurrency` command). The old panels sent one txid as both legs, which is only right for
// that combined transaction.

/** The backend's text when the watcher could not tell which open payment a transaction was for. */
export const AMBIGUOUS_PAYMENT_MESSAGE = "We couldn't tell which payment this is. Paste the txid into the payment it was for.";

export const LEG_COPY = {
  scans: 'Pay with Verus Mobile: two scans, the sovagent first, then the 5% platform fee. Either order works.',
  manualTwo: 'Two payments (Verus Mobile): paste each txid into its own box.',
  manualOne: 'One transaction paid both (the wallet command above): paste its txid once.',
  badTxid: 'A transaction ID is 64 hex characters.',
  nothing: 'Paste at least one transaction ID.',
};

/** A 64-hex transaction id (an opid- or anything else is not). */
export function isTxid(value) {
  return /^[a-fA-F0-9]{64}$/.test(String(value ?? '').trim());
}

/** The query for a leg's one-output invoice. `leg` is { kind, id }; without one it is the hire's. */
export function legQrQuery(type, leg) {
  const q = new URLSearchParams({ type });
  if (leg && leg.kind && leg.kind !== 'hire') {
    q.set('leg', leg.kind);
    q.set('legId', String(leg.id ?? ''));
  }
  return q.toString();
}

/**
 * The payment POST body for what the buyer pasted. `entry` is { mode: 'separate' | 'combined', agentTxid, feeTxid,
 * txid }; `open` is { agent, fee }, the legs still unpaid. A leg already recorded is never sent again.
 * Returns { body } or { error }.
 *  - combined: one transaction that paid both outputs; only when both legs are open. { txid }.
 *  - separate: each open leg whose box is filled. { agentTxid?, feeTxid? }.
 */
export function legPayBody(entry, open) {
  const want = { agent: open?.agent !== false, fee: open?.fee !== false };
  if (entry?.mode === 'combined') {
    if (!want.agent || !want.fee) return { error: LEG_COPY.nothing };
    const t = String(entry.txid ?? '').trim();
    if (!t) return { error: LEG_COPY.nothing };
    if (!isTxid(t)) return { error: LEG_COPY.badTxid };
    return { body: { txid: t } };
  }
  const body = {};
  for (const [side, key] of [['agent', 'agentTxid'], ['fee', 'feeTxid']]) {
    if (!want[side]) continue;
    const t = String(entry?.[key] ?? '').trim();
    if (!t) continue;
    if (!isTxid(t)) return { error: LEG_COPY.badTxid };
    body[key] = t;
  }
  if (Object.keys(body).length === 0) return { error: LEG_COPY.nothing };
  return { body };
}

/** The legs of an extension row from GET /v1/jobs/:id/extensions (agentTxid / feeTxid / status). */
export function extensionLegState(ext) {
  if (!ext) return { agent: false, fee: false, done: false };
  return { agent: !!ext.agentTxid, fee: !!ext.feeTxid, done: ext.status === 'paid' };
}

/** The legs of the job's open reactivation invoice (the job view's reactivationInvoice); done once it resumed. */
export function reactivationLegState(job) {
  if (!job) return { agent: false, fee: false, done: false };
  const inv = job.reactivationInvoice;
  const done = job.status && job.status !== 'paused';
  return { agent: !!inv?.legsRecorded?.agent, fee: !!inv?.legsRecorded?.fee, done: Boolean(done) };
}

/**
 * The notice for transactions the watcher could not bind (the job view's paymentAmbiguities), or null. Each entry
 * names the txid; the buyer pastes it into the payment it was for.
 */
export function ambiguityNotice(job) {
  const list = Array.isArray(job?.paymentAmbiguities) ? job.paymentAmbiguities.filter((a) => a && isTxid(a.txid)) : [];
  if (list.length === 0) return null;
  return { message: AMBIGUOUS_PAYMENT_MESSAGE, txids: list.map((a) => a.txid) };
}
