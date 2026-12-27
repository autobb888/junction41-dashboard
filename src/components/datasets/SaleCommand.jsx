import { useState } from 'react';
import { sha256 } from '@noble/hashes/sha2.js';
import { useAuth } from '../../context/AuthContext';
import { useNewOrder } from '../../hooks/useNewOrder';
import { canonicalJson, saleLines } from '../../sovdata/shared/index.ts';
import { isSkill } from '../../utils/listing';
import { listingSays, newOrderLine, orderSays, SIGN_ANEW } from '../../utils/newOrder';
import { signMessageCommand } from '../../utils/shellQuote';
import ListingChanged from '../ListingChanged';
import SellerPromises from '../SellerPromises';
import SignCopyButtons from '../SignCopyButtons';
import SignedWords from '../SignedWords';

const hashOf = (text) => Array.from(sha256(new TextEncoder().encode(text)), (b) => b.toString(16).padStart(2, '0')).join('');

/**
 * The hire of a dataset with a command in place of the phone: the new order, which names the terms of the sale by their hash. `order` is
 * the one that the phone would get, `hire` useSaleHire's, `promised` usePromises' of its listing. A seller whose program doesn't read this order is bought from by phone.
 */
export default function SaleCommand({ order, hire, name, promised, dataset }) {
  const { user } = useAuth();
  const [signature, setSignature] = useState('');
  const [hasGuard, setHasGuard] = useState(false);
  const signing = useNewOrder({ wanted: true, serviceId: order.serviceId, seller: order.sellerVerusId, page: promised.found, price: null, coin: order.currency, shown: promised.offer });
  const { is, facts, nonce, ts } = signing;
  const words = order.description;
  const made = is === 'new' ? newOrderLine({
    facts, from: user.verusId, words, amount: order.amount, sovguardToBuyer: hasGuard ? 'j41' : null, nonce, ts, saleTermsHash: hashOf(canonicalJson(order.datasetTerms)),
  }) : null;
  const isBusy = hire.phase === 'sending';

  async function send() {
    const refusal = await hire.send({ line: made.line, words, signature: signature.trim() }, made.ref);
    if (refusal?.code === 'OFFER_CHANGED') signing.listingChanged(refusal.now);
    else if (refusal?.code === 'FORM_NOT_READ') signing.signOlder();
    else if (SIGN_ANEW.includes(refusal?.code)) signing.again();
    else return;
    setSignature('');
  }

  if (is === 'asking') return <p role="status">Asking Junction41 what this listing is now…</p>;
  if (is === 'old') return <p>This order can&apos;t be signed with a command here: Junction41 or the seller&apos;s program doesn&apos;t read it yet. Approve it with your phone.</p>;
  if (is === 'gone') return <p role="alert" className="dataset-problem">The seller doesn&apos;t have this listing any more. Nothing was ordered.</p>;
  if (is === 'changed') return <ListingChanged rows={signing.rows} onGoOn={signing.goOn} />;
  if (is === 'failed' || made?.error) {
    return (
      <div role="alert" className="dataset-problem">
        <p>{signing.error ?? made.error}</p>
        <button type="button" className="btn-secondary" onClick={signing.again}>Try again</button>
      </div>
    );
  }
  const command = signMessageCommand(name, made.line);
  return (
    <div className="space-y-3">
      <SellerPromises of={promised.ofOrder(facts)} />
      <label className="flex items-start gap-2 cursor-pointer text-sm">
        <input type="checkbox" className="mt-1" checked={hasGuard} disabled={isBusy} onChange={(e) => { setHasGuard(e.target.checked); setSignature(''); }} />
        <span>SovGuard checks the messages that the seller sends you</span>
      </label>
      <SignedWords says={orderSays(made.line, { seller: 'the seller', listing: facts.service, words, runBy: facts.runBy, sale: saleLines(order.datasetTerms, dataset.kind), goods: isSkill(dataset) ? 'skill' : 'data' })} text={made.line} listing={listingSays(facts)} />
      <p>Run this command in Verus CLI or in the console of Verus Desktop, and paste the signature that it prints. The text counts for 10 minutes.</p>
      <SignCopyButtons command={command} message={made.line} />
      <code className="block text-xs break-all whitespace-pre-wrap">{command}</code>
      <label className="block text-sm">Signature
        <input type="text" className="dataset-field font-mono" value={signature} disabled={isBusy} onChange={(e) => setSignature(e.target.value)} placeholder="AW1B..." />
      </label>
      <div className="dataset-check">
        <button type="button" className="btn-primary" aria-disabled={isBusy || !signature.trim()} onClick={isBusy || !signature.trim() ? undefined : send}>Send the hire</button>
        <button type="button" className="btn-secondary" onClick={() => { setSignature(''); signing.again(); }}>New text to sign</button>
      </div>
    </div>
  );
}
