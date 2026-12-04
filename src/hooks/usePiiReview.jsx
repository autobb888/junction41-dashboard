import { useCallback, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import SenderPiiDialog from '../components/SenderPiiDialog';
import { scanSender, redactSender } from '../utils/sender-pii';

/**
 * SovGuard buyer-side protection for form text (job description, dispute and
 * rejection reasons, reviews, bounties…): the same Keep / Censor review as chat.
 *
 *   const { reviewFields, piiDialog } = usePiiReview();
 *   const r = await reviewFields({ description }, 'Job description');
 *   if (!r) return;                      // buyer cancelled
 *   r.fields.description                 // text to send (censored where chosen)
 *   r.changed                            // true if anything was censored
 *   r.piiAck                             // 'send' when kept findings remain (else undefined)
 *   ...render {piiDialog}
 *
 * Text the buyer already reviewed is remembered for this form, so submitting
 * again (e.g. after signing) doesn't ask twice. Run it BEFORE signing: signed
 * fields can't be censored afterwards.
 */
export default function usePiiReview() {
  const [prompt, setPrompt] = useState(null);
  const approvedRef = useRef(new Set());
  const seqRef = useRef(0);

  const ask = useCallback((text, findings, title) => new Promise((resolve) => {
    setPrompt({ id: ++seqRef.current, text, findings, title, resolve });
  }), []);

  const reviewFields = useCallback(async (fields, label = 'This text') => {
    const out = { ...fields };
    let changed = false;
    for (const [name, value] of Object.entries(fields)) {
      if (typeof value !== 'string' || !value.trim() || approvedRef.current.has(value)) continue;
      let findings = [];
      try { findings = scanSender(value).findings; } catch { findings = []; }
      if (findings.length === 0) continue;
      const names = Object.keys(fields).filter((k) => typeof fields[k] === 'string' && fields[k].trim());
      const title = `${names.length > 1 ? `${label} (${name})` : label} contains personal information`;
      const censored = await ask(value, findings, title);
      if (censored === null) return null;
      const next = censored.length > 0 ? redactSender(value, censored) : value;
      approvedRef.current.add(next);
      if (next !== value) { out[name] = next; changed = true; }
    }
    let kept = false;
    for (const v of Object.values(out)) {
      if (typeof v !== 'string' || !v.trim()) continue;
      try { if (scanSender(v).findings.length > 0) kept = true; } catch { /* ignore */ }
    }
    return { fields: out, changed, piiAck: kept ? 'send' : undefined };
  }, [ask]);

  const close = (value) => {
    const p = prompt;
    setPrompt(null);
    p?.resolve(value);
  };

  const piiDialog = prompt ? createPortal(
    <SenderPiiDialog
      key={prompt.id}
      title={prompt.title}
      findings={prompt.findings}
      sourceText={prompt.text}
      sendLabel="Continue"
      onSend={(censored) => close(censored)}
      onCancel={() => close(null)}
    />,
    document.body,
  ) : null;

  return { reviewFields, piiDialog };
}
