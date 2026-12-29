import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import BrandCheckAsk from '../components/brands/BrandCheckAsk';
import BrandOffer from '../components/brands/BrandOffer';
import BrandPageForm from '../components/brands/BrandPageForm';
import EndLink, { AFTER_IT } from '../components/brands/EndLink';
import LinkAccount from '../components/brands/LinkAccount';
import { useAuth } from '../context/AuthContext';
import { usePages } from '../hooks/usePages';
import usePageTitle from '../hooks/usePageTitle';
import { useServer } from '../hooks/useServer';
import { accountText, brandPath, readBrand, readMyLinks } from '../utils/brands';
import { formatDate, formatDateTime } from '../utils/date';
import WarningBadge from '../components/WarningBadge';

/** Where a link stands: it counts, it is still too fresh, or its main account holds it up. */
function standing({ state, since, waitsFor, countsFromBlock, endsAtBlock }) {
  if (endsAtBlock) return `ended in block ${endsAtBlock.toLocaleString('en-US')}, and is over about half an hour later`;
  if (state === 'counting') return `linked since ${formatDate(since)}`;
  if (waitsFor === 'main_account') return 'waits: the main account is revoked, or belongs to a brand itself';
  return countsFromBlock ? `written, counts from block ${countsFromBlock.toLocaleString('en-US')}, about half an hour after it was written` : 'written, and counts soon';
}

/** The page of the brand as it is now, and the form for it. */
function OwnPage({ me }) {
  const [turn, setTurn] = useState(0);
  const [read, setRead] = useState({});
  useEffect(() => {
    let left = false;
    readBrand(me, new URLSearchParams({ limit: '1' })).then(({ data, error }) => { if (!left) setRead({ brand: data ?? null, error: error?.code === 'BRAND_NOT_FOUND' ? null : error }); });
    return () => { left = true; };
  }, [me, turn]);
  if (read.error) return <p role="alert" className="dataset-problem">{read.error.message} <button type="button" className="dataset-again" onClick={() => setTurn((n) => n + 1)}>Try again</button></p>;
  if (read.brand === undefined) return <p role="status">Loading…</p>;
  return (
    <>
      {read.brand && <p><Link to={brandPath(me)}>See how others see it</Link></p>}
      {read.isGone && <p role="status">Your page is off your VerusID. Here it goes in about a minute.</p>}
      <BrandPageForm key={String(read.isGone)} profile={read.brand?.profile ?? null} onGone={() => setRead({ brand: null, isGone: true })} />
    </>
  );
}

function Mine({ me }) {
  const [hasWritten, setHasWritten] = useState(false);
  // The key names of the page and the check can come after those of the links.
  const canHavePage = useServer()?.features.includes('brand-page.v1') ?? false;
  const list = usePages(async (cursor) => {
    const answer = await readMyLinks(new URLSearchParams(cursor ? { cursor } : {}));
    return answer.error ? answer : { data: answer.data.members, nextCursor: answer.nextCursor, links: answer.data };
  }, me);
  const links = list.first?.links;
  if (!links) {
    return list.error ? (
      <div className="dataset-none" role="alert">
        <p>{list.error.message}</p>
        {!list.error.notThere && <button type="button" className="btn-secondary" onClick={list.again}>Try again</button>}
      </div>
    ) : <p role="status" className="dataset-note">Loading…</p>;
  }
  const { brand, offersToYou, offersByYou } = links;
  const wrote = () => { setHasWritten(true); list.again(); };
  return (
    <>
      {hasWritten && <p role="status" className="card">It is on your VerusID. This page shows it once Junction41 has read the block, in about a minute. <button type="button" className="dataset-again" onClick={list.again}>Look again</button></p>}
      {offersToYou.length > 0 && (
        <section className="card" aria-label="Offers to you">
          <h2>Somebody wants to link you</h2>
          {offersToYou.map((offer) => <BrandOffer key={offer.id} offer={offer} onWritten={wrote} onRefused={list.again} />)}
        </section>
      )}
      {brand && (
        <section className="card" aria-label="The brand you belong to">
          <h2>{'Your account belongs to the brand of '}<Link to={brandPath(brand.id)}>{accountText(brand)}</Link><WarningBadge account={brand.id} name={accountText(brand)} /></h2>
          <p>{`${standing(brand).replace(/^./, (c) => c.toUpperCase())}. While it belongs to this one, it has no brand of its own.`}</p>
          <p>{AFTER_IT}</p>
          <EndLink open="Leave this brand" title={`Leave the brand of ${accountText(brand)}`} press="Leave the brand" target={{ kind: 'brand_leave' }} onDone={wrote} />
        </section>
      )}
      {(!brand || list.rows.length > 0) && (
        <section className="card" aria-label="Your accounts">
          <h2>Your accounts</h2>
          {!canHavePage && list.rows.some((m) => m.state === 'counting') && <p><Link to={brandPath(me)}>See how others see it</Link></p>}
          <ul className="brand-accounts">
            {list.rows.map((m) => (
              <li key={m.id}>
                <Link to={`/sovagent/${encodeURIComponent(m.id)}`}>{accountText(m)}</Link><WarningBadge account={m.id} warning={m.warning} name={accountText(m)} /> <span>{standing(m)}</span>
                <EndLink open={`End the link with ${accountText(m)}`} title={`End the link with ${accountText(m)}`} press="End this link" note={AFTER_IT} target={{ kind: 'brand_ended', members: [m.id] }} onDone={wrote} />
              </li>
            ))}
            {offersByYou.map((o) => <li key={o.id}><b>{accountText({ id: o.member, name: o.name })}</b><WarningBadge account={o.member} name={accountText({ id: o.member, name: o.name })} /> <span>{`has your offer, and can take it until ${formatDateTime(o.expiresAt)}`}</span></li>)}
          </ul>
          {list.rows.length + offersByYou.length === 0 && <p>No other account is linked to yours.</p>}
          {list.next && <button type="button" className="btn-secondary" disabled={list.state === 'reading'} onClick={list.more}>Show more accounts</button>}
          {list.rows.length > 1 && <EndLink open="End all links" title="End the link with every account" press="End them all" note={AFTER_IT} target={{ kind: 'brand_ended', all: true }} onDone={wrote} />}
          {!brand && <><h3>Add an account</h3><LinkAccount onOffered={list.again} /></>}
        </section>
      )}
      {!brand && canHavePage && <section className="card" aria-label="Your page"><h2>Your page</h2><OwnPage me={me} /></section>}
      {!brand && canHavePage && <BrandCheckAsk />}
    </>
  );
}

/** One's own brand (/my-brand): who belongs to it, and, where Junction41 has them, its page and the check mark. */
export default function MyBrandPage() {
  usePageTitle('Your brand');
  const { user } = useAuth();
  return (
    <div className="wanted-page brand-page">
      <div>
        <h1>Your brand</h1>
        <p className="dataset-note">If you have several accounts, you can link them to one of them, the main account. Buyers then see that they belong together. Nobody has to.</p>
      </div>
      {user && <Mine key={user.verusId} me={user.verusId} />}
    </div>
  );
}
