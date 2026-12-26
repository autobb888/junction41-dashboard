import { useState } from 'react';
import { usePages } from '../../hooks/usePages';
import { formatDate, formatDateTime } from '../../utils/date';
import { coins, packText, readOrders } from '../../utils/packs';
import DispatcherCommand from '../DispatcherCommand';

const SHOWN = [['', 'All'], ['active', 'Running'], ['open', 'Not paid yet'], ['refund_owed', 'To send back'], ['finished', 'Finished']];

/** Where an order stands, in one sentence. */
function standing(o) {
  if (o.cancelAt && ['unsigned', 'open', 'part_paid', 'paid'].includes(o.state)) return 'The buyer stopped it before it began';
  switch (o.state) {
    case 'unsigned': return 'New. Your program has to sign it first';
    case 'open': return `Waits for the payment until ${formatDateTime(o.expiresAt)}`;
    case 'part_paid': return 'One part is paid, the rest not yet';
    case 'paid': return 'Paid. Your program begins it as soon as the buyer opens the page';
    case 'active': return `Runs until ${formatDateTime(o.endsAt)}`;
    case 'finished': return `Over since ${formatDate(o.finishedAt)}`;
    case 'expired': return 'Not paid in time';
    case 'refund_owed': return 'Money has to go back';
    case 'refunded': return 'The money went back';
    default: return 'This page doesn’t know yet where it stands';
  }
}

function backText({ from, amount, to, dueAt, txid }, currency) {
  const much = coins(amount, currency);
  const who = from === 'seller' ? 'You' : 'Junction41';
  if (txid) return `${who} sent back ${much}.`;
  const does = `${who} ${from === 'seller' ? 'send' : 'sends'} back ${much}`;
  return to ? `${does} to ${to} until ${formatDateTime(dueAt)}.` : `${does}. The buyer hasn’t said yet where to.`;
}

function Order({ order, site }) {
  return (
    <li>
      <p><b className="dataset-id">{order.code}</b> {packText(order.pack)}</p>
      <p>{`${standing(order)}${site ? `. Bought at ${site}` : ''}.`}</p>
      {order.used && <p>{`${order.used.used.toLocaleString('en-US')} of ${order.pack.units.toLocaleString('en-US')} used, said your program on ${formatDate(order.used.at)}.`}</p>}
      {order.claimDueAt && <p role="alert" className="dataset-first">{`The buyer says that it doesn’t answer. Your program replies by itself with how much was used, if it is running. Without a reply until ${formatDateTime(order.claimDueAt)} everybody sees a warning on your listings.`}</p>}
      {order.goesBack.length > 0 && <ul className="brand-lines">{order.goesBack.map((b, i) => <li key={i}>{backText(b, order.pack.currency)}</li>)}</ul>}
    </li>
  );
}

/** The orders for this seller's packs, newest first. `sites`: their websites, for the address where each was bought. */
export default function PackOrders({ sites }) {
  const [state, setState] = useState('');
  const list = usePages((cursor) => readOrders(new URLSearchParams({ limit: '20', ...(state && { state }), ...(cursor && { cursor }) })), state);
  const owes = list.rows.some((o) => o.goesBack.some((b) => b.from === 'seller' && !b.txid));
  return (
    <>
      <div className="wanted-filters" role="group" aria-label="Which orders">
        {SHOWN.map(([key, label]) => <button key={key} type="button" className="btn-secondary" aria-pressed={state === key} onClick={() => setState(key)}>{label}</button>)}
      </div>
      {owes && <div className="my-warning-says"><p>What you send back is on the list of your program. Nothing leaves your wallet before you approve it:</p><DispatcherCommand command="j41-dispatcher refunds list" /></div>}
      {list.error && <p role="alert" className="dataset-problem">{list.error.message} <button type="button" className="dataset-again" onClick={list.again}>Try again</button></p>}
      {list.state === 'reading' && list.rows.length === 0 && <p role="status">Loading…</p>}
      {list.state === 'ready' && list.rows.length === 0 && <p>There are none.</p>}
      <ul className="pack-rows">{list.rows.map((o) => <Order key={o.code} order={o} site={sites.find((s) => s.id === o.placementId)?.origin} />)}</ul>
      {list.next && <button type="button" className="btn-secondary" disabled={list.state === 'reading'} onClick={list.more}>Show more orders</button>}
    </>
  );
}
