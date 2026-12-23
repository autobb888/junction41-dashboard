// Follow-up Task 10: the "Update with Verus Mobile" state (IdentityUpdatePhone.jsx draws it).
//
// The phone-code rules are the other phone panels' (Tasks 6, 7, 9): a code is drawn only when asked; a change to what
// would be written takes a drawn code down (invalidate) and the panel says so; an answer for an older code is dropped
// (gen / requestGen). There is no browser confirm here: the phone sends the transaction itself, and the server counts
// it once it is mined and the whole identity is what the request planned (a worker does so even with this page shut).
// This hook asks and polls. A refusal keeps its details (what differs; for STALE, what was reverted and a restore).
import { useState, useRef, useEffect } from 'react';
import { apiFetch } from '../utils/api';
import { safeWalletDeeplink } from '../utils/walletDeeplink';
import { requestIdentityUpdate, requestIdentityRestore, identityUpdateStatus, identityRefusal, PHONE_POLL_MS } from '../utils/identityUpdatePhone';

/**
 * target: { inboxId } or { kind, … }, or a function returning one (called when asked: a form's current values; null
 * asks nothing). onDone(data) runs once, when the update is on chain and checked.
 */
export default function useIdentityUpdatePhone({ target, onDone }) {
  const [update, setUpdate] = useState(null); // the drawn request: { requestId, deeplink, lines, cliCommand, identity, targets, warnings, movesKeys, notices }
  const [phase, setPhase] = useState('idle'); // idle | pending | submitted | approved
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [ack, setAck] = useState(null); // { targets, warnings, message, confirmName } waiting for the user's confirm (B28)
  const [refusal, setRefusal] = useState(null); // identityRefusal(): message, differences, reverted, restoreAvailable
  const [cliOnly, setCliOnly] = useState(null); // { message, cliCommand } when the phone can't take this update
  const [stale, setStale] = useState(false);
  const [txid, setTxid] = useState(null);
  const gen = useRef(0);
  const requestGen = useRef(0);
  const doneOnce = useRef(false);
  const targetRef = useRef(target);
  const onDoneRef = useRef(onDone);
  useEffect(() => { targetRef.current = target; onDoneRef.current = onDone; });

  function reset() {
    gen.current += 1;
    requestGen.current += 1;
    setUpdate(null);
    setPhase('idle');
    setBusy(false);
    setAck(null);
    setCliOnly(null);
    setError(null);
    setRefusal(null);
  }

  /** What would be written changed: a drawn code (or one being prepared) is taken down. */
  function invalidate() {
    if (doneOnce.current) return;
    if (update && phase === 'pending') setStale(true);
    if (phase === 'submitted') return; // already sent from the phone: keep following it
    reset();
  }

  async function request(extra = {}) {
    const t = typeof targetRef.current === 'function' ? targetRef.current() : targetRef.current;
    if (!t) return;
    return drawn(() => requestIdentityUpdate(apiFetch, t, extra));
  }

  /** After a STALE refusal: a request that puts back what the stale update reverted. */
  function restore() {
    const id = refusal?.requestId;
    if (!id) return undefined;
    return drawn(() => requestIdentityRestore(apiFetch, id));
  }

  async function drawn(ask) {
    const mine = ++requestGen.current;
    setError(null);
    setAck(null);
    setCliOnly(null);
    setRefusal(null);
    setBusy(true);
    const r = await ask();
    if (mine !== requestGen.current) return;
    setBusy(false);
    if (!r.ok) {
      const o = r.outcome;
      if (o.kind === 'ack') { setAck({ targets: o.targets, warnings: o.warnings, message: o.message, confirmName: o.confirmName || null, code: o.code }); return; }
      if (o.kind === 'cli') { setCliOnly({ message: o.message, cliCommand: o.cliCommand }); return; }
      setError(o.message);
      return;
    }
    if (!safeWalletDeeplink(r.data.deeplink)) { setError('The phone link could not be drawn.'); return; }
    gen.current += 1;
    setStale(false);
    setPhase('pending');
    setUpdate({
      requestId: r.data.requestId,
      deeplink: r.data.deeplink,
      lines: Array.isArray(r.data.lines) ? r.data.lines : [],
      cliCommand: typeof r.data.cliCommand === 'string' ? r.data.cliCommand : null,
      identity: r.data.identity || null,
      targets: Array.isArray(r.data.targets) ? r.data.targets : [],
      warnings: Array.isArray(r.data.warnings) ? r.data.warnings : [],
      movesKeys: typeof r.data.movesKeys === 'boolean' ? r.data.movesKeys : null, // null: a Junction41 that writes the old key names
      notices: Array.isArray(r.data.notices) ? r.data.notices.filter((n) => typeof n?.message === 'string') : [],
    });
  }

  /** The user read the authority warnings and confirms (typing the target's name when one identity would hold both). */
  function confirmAck(confirmName) { return request(confirmName ? { acknowledged: true, confirmName } : { acknowledged: true }); }

  useEffect(() => {
    const id = update?.requestId;
    if (!id) return undefined;
    const mine = gen.current;
    let stopped = false;
    let timer = null;
    const current = () => !stopped && mine === gen.current;

    function end(message, refused = null) {
      if (timer) clearInterval(timer);
      gen.current += 1;
      setUpdate(null);
      setPhase('idle');
      if (refused) setRefusal(refused); else setError(message);
    }

    async function tick() {
      const s = await identityUpdateStatus(apiFetch, id);
      if (!current() || !s) return;
      if (s.status === 'signed_out' || s.status === 'gone') { end(s.message); return; }
      if (s.txid) setTxid(s.txid);
      if (s.status === 'submitted') { setPhase('submitted'); return; }
      if (s.status === 'approved') {
        if (timer) clearInterval(timer);
        setPhase('approved');
        if (!doneOnce.current) { doneOnce.current = true; onDoneRef.current?.(s); }
        return;
      }
      if (s.status === 'expired') { end('This request expired or a newer one replaced it. Make a new one.'); return; }
      if (s.status === 'refused') end(null, identityRefusal({ ...s, requestId: s.requestId || id }));
      // pending keeps polling
    }

    tick();
    timer = setInterval(tick, PHONE_POLL_MS);
    const onVis = () => { if (document.visibilityState === 'visible') tick(); };
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVis);
    return () => {
      stopped = true;
      clearInterval(timer);
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVis);
    };
  }, [update]);

  return { update, phase, busy, error, ack, cliOnly, stale, txid, refusal, request, restore, confirmAck, invalidate, cancelAck: () => setAck(null) };
}
