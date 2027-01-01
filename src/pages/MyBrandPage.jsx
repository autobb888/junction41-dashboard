import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import AccountPageForm from '../components/brands/AccountPageForm';
import AccountSovguard, { AccountSovguardAsItIs } from '../components/brands/AccountSovguard';
import BrandCheckAsk from '../components/brands/BrandCheckAsk';
import BrandOffer from '../components/brands/BrandOffer';
import EndLink, { AFTER_IT } from '../components/brands/EndLink';
import LinkAccount from '../components/brands/LinkAccount';
import { useAuth } from '../context/AuthContext';
import { usePages } from '../hooks/usePages';
import usePageTitle from '../hooks/usePageTitle';
import { useServer } from '../hooks/useServer';
import { isWritten } from '../utils/accountPage';
import { readAccount, readHasOldNames, readIsSeller, writtenWord } from '../utils/accounts';
import { accountText, brandPath, readMyLinks } from '../utils/brands';
import { formatDate, formatDateTime } from '../utils/date';
import { accountTitle } from '../components/nav/siteNav';
import { ownKind } from '../utils/sellerProfile';
import WarningBadge from '../components/WarningBadge';

/** Where a link stands: it counts, it is still too fresh, or its main account holds it up. */
function standing({ state, since, waitsFor, countsFromBlock, endsAtBlock }) {
  if (endsAtBlock) return `ended in block ${endsAtBlock.toLocaleString('en-US')}, and is over about half an hour later`;
  if (state === 'counting') return `linked since ${formatDate(since)}`;
  if (waitsFor === 'main_account') return 'waits: the main account is revoked, or belongs to a brand itself';
  return countsFromBlock ? `written, counts from block ${countsFromBlock.toLocaleString('en-US')}, about half an hour after it was written` : 'written, and counts soon';
}

/** An account on the old key names can't have these beside them, so the form would only fail. */
const MoveFirst = () => (
  <section className="card" aria-label="Your page">
    <h2>Your page, and SovGuard when you buy</h2>
    <p role="status">Your VerusID was last written in an older form. Before you can write here, it has to be brought up to date once: change anything on <Link to="/profile">your profile</Link> with Verus Mobile, for instance who can recover it. That can&apos;t be undone, and a dispatcher before 2.41 can&apos;t read it afterwards. If you sell with a dispatcher, <code>j41-dispatcher keys move</code> does it too.</p>
  </section>
);

/** What the account says about itself: its page, and who checks what comes in when it buys. `sells`: its name says so already. */
function Says({ me, sells, canHavePage, canHaveWord }) {
  const [turn, setTurn] = useState(0);
  const [read, setRead] = useState({});
  useEffect(() => {
    let left = false;
    Promise.all([readAccount(me), readIsSeller(me), readHasOldNames()]).then(([account, seller, old]) => {
      // Whether the names are old is only said to spare a try that fails.
      if (!left) setRead(account.error || seller.error ? { error: account.error ?? seller.error } : {
        account: account.data, word: writtenWord(me, account.data?.sovguard ?? null) ?? account.data?.sovguard ?? null, isSeller: sells || seller.data, isOld: old.data ?? false,
      });
    });
    return () => { left = true; };
  }, [me, sells, turn]);
  const { account, word, isSeller, isOld } = read;
  const inside = (form) => {
    if (read.error) return <p role="alert" className="dataset-problem">{read.error.message} <button type="button" className="dataset-again" onClick={() => { setRead({}); setTurn((n) => n + 1); }}>Try again</button></p>;
    if (account === undefined) return <p role="status">Loading…</p>;
    return form();
  };
  if (isOld) return <MoveFirst />;
  return (
    <>
      {canHavePage && (
        <section className="card" aria-label="Your page">
          <h2>Your page</h2>
          {inside(() => (
            <>
              {isWritten(account?.page, isSeller) && <p><Link to={isSeller ? `/sovagent/${encodeURIComponent(me)}` : brandPath(me)}>See how others see it</Link></p>}
              {read.isGone && <p role="status">Your page is off your VerusID. Here it goes in about a minute.</p>}
              <AccountPageForm key={String(read.isGone)} page={account?.nameHeld ? { ...account.page, name: account.page?.name ?? account.writtenName ?? null } : account?.page ?? null} isSeller={isSeller} isNameHeld={account?.nameHeld === true} onGone={() => setRead((r) => ({ ...r, account: r.account && { ...r.account, page: null, nameHeld: false }, isGone: true }))} />
            </>
          ))}
        </section>
      )}
      {canHaveWord && <section className="card" aria-label="SovGuard when you buy"><h2>SovGuard when you buy</h2>{inside(() => <AccountSovguard me={me} now={word} />)}</section>}
    </>
  );
}

/** What the account says about SovGuard where Junction41 has no form for it yet: an order is held to it all the same. Nothing where it says nothing. */
function WordAsItIs({ me }) {
  const [turn, setTurn] = useState(0);
  const [read, setRead] = useState(null);
  useEffect(() => {
    let left = false;
    readAccount(me).then((answer) => { if (!left) setRead(answer); });
    return () => { left = true; };
  }, [me, turn]);
  const word = read?.data?.sovguard ?? null;
  if (!read?.error && !word) return null;
  return (
    <section className="card" aria-label="SovGuard when you buy">
      <h2>SovGuard when you buy</h2>
      {read.error ? <p role="alert" className="dataset-problem">{read.error.message} <button type="button" className="dataset-again" onClick={() => setTurn((n) => n + 1)}>Try again</button></p> : <AccountSovguardAsItIs now={word} />}
    </section>
  );
}

/** The accounts that belong together: the links from both sides, and the check mark. */
function Linked({ me, canHavePage }) {
  const [hasWritten, setHasWritten] = useState(false);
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
          {!brand && <p>If you have several accounts, you can link them to one of them, the main account. Buyers then see that they belong together; until then nobody does.</p>}
          {list.rows.some((m) => m.state === 'counting') && <p><Link to={brandPath(me)}>See them together, as others do</Link></p>}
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
      {!brand && canHavePage && <BrandCheckAsk />}
    </>
  );
}

function Mine({ me, sells }) {
  const server = useServer();
  const features = server?.features ?? [];
  // The key names of the page, the word and the check can come after those of the links.
  const [canHavePage, canHaveWord] = [features.includes('account-page.v1'), features.includes('account-sovguard.v1')];
  return (
    <>
      {(canHavePage || canHaveWord) && <Says me={me} sells={sells} canHavePage={canHavePage} canHaveWord={canHaveWord} />}
      {server && !canHaveWord && <WordAsItIs me={me} />}
      {(features.includes('brands.v1') || !canHaveWord) && <Linked me={me} canHavePage={canHavePage} />}
    </>
  );
}

/** What everybody reads about one's own account (/my-brand): its page, who checks what it gets, and, where Junction41 has them, who belongs to it and the check mark. */
export default function MyBrandPage() {
  const { user } = useAuth();
  const title = accountTitle(useServer()?.features);
  usePageTitle(title);
  return (
    <div className="wanted-page brand-page">
      <div>
        <h1>{title}</h1>
        <p className="dataset-note">What everybody can read about your account. Nobody has to write any of it.</p>
      </div>
      {user && <Mine key={user.verusId} me={user.verusId} sells={ownKind(user) !== null} />}
    </div>
  );
}
