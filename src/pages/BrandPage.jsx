import { useCallback, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertTriangle, BadgeCheck } from 'lucide-react';
import MarketplaceCard from '../components/marketplace/MarketplaceCard';
import PublicRating from '../components/marketplace/PublicRating';
import Report from '../components/Report';
import WarningBadge from '../components/WarningBadge';
import { isLive, VERTICALS } from '../config/verticals';
import { useAuth } from '../context/AuthContext';
import { usePages } from '../hooks/usePages';
import { useWarnings } from '../hooks/useWarning';
import { linesOf } from '../utils/warningLines';
import usePageTitle from '../hooks/usePageTitle';
import { publicRatingText } from '../utils/authenticity';
import { accountText, readBrand, readBrandListings } from '../utils/brands';
import { formatDate } from '../utils/date';
import { shown } from '../utils/visibleText';
import { leadsTo } from '../utils/leadsTo';
import AwayLink from '../components/AwayLink';

const ACCOUNTS_SHOWN = 10;
const LISTINGS_SHOWN = 12;
const ENDED = {
  revoked: 'The VerusID of this brand is revoked, so the brand has ended.',
  part_of_another: 'This account belongs to another brand now, so its own has ended.',
};
const KINDS = VERTICALS.map((v) => [v.idKind ?? v.listingKind, v]).filter(([kind]) => kind);

const AccountLink = ({ account }) => <Link to={`/sovagent/${encodeURIComponent(account.id)}`}>{accountText(account)}</Link>;
const Account = ({ account }) => <><AccountLink account={account} /><WarningBadge account={account.id} warning={account.warning} name={accountText(account)} /></>;

function languageName(code) {
  try { return new Intl.DisplayNames(['en'], { type: 'language' }).of(code); } catch { return code; }
}

/** What the brand says about itself. All of it is the brand's own words, shown as text. */
function Profile({ profile }) {
  const links = (profile.links ?? []).filter((l) => leadsTo(l.url));
  return (
    <>
      {profile.tagline && <p className="brand-tagline">{shown(profile.tagline)}</p>}
      {profile.about && <p className="whitespace-pre-line">{profile.about}</p>}
      <dl className="brand-facts">
        {leadsTo(profile.website) && <div><dt>Website</dt><dd><AwayLink address={profile.website} /></dd></div>}
        {profile.contact && <div><dt>Contact</dt><dd>{shown(profile.contact)}</dd></div>}
        {links.length > 0 && <div><dt>Links</dt><dd>{links.map((l) => <span key={l.url}>{`${shown(l.kind)}: `}<AwayLink address={l.url} words={l.url} /></span>)}</dd></div>}
        {profile.languages?.length > 0 && <div><dt>Languages</dt><dd>{profile.languages.map(languageName).join(', ')}</dd></div>}
      </dl>
    </>
  );
}

/** Junction41's mark. Without the lines that say what was looked at there is none. */
function Checked({ checked }) {
  if (!checked?.says?.length) return null;
  return (
    <section className="brand-checked" aria-label="What Junction41 looked at">
      <BadgeCheck size={16} aria-hidden="true" />
      <ul>{checked.says.map((line) => <li key={line}>{line}</li>)}</ul>
    </section>
  );
}

const some = (n, one) => [n.toLocaleString('en-US'), n === 1 ? one : `${one}s`];
/** Sold, by how many, what went wrong, and bought. A server from before doesn't say what was bought. */
function Counts({ numbers, className }) {
  const counts = [some(numbers.jobs, 'finished job').concat(' sold'), some(numbers.buyers, 'buyer'), some(numbers.disputes, 'dispute'), ...(Number.isInteger(numbers.bought) ? [some(numbers.bought, 'job').concat(' bought')] : [])];
  return <ul className={className}>{counts.map(([n, what, how = '']) => <li key={what + how}><b>{n}</b> {what + how}</li>)}</ul>;
}

function Numbers({ numbers }) {
  return (
    <section className="card" aria-label="Numbers">
      <h2>All its accounts together</h2>
      {numbers ? (
        <>
          <Counts numbers={numbers} className="brand-numbers" />
          <p className="dataset-hint">{`Counted on ${formatDate(numbers.asOf)}. Accounts that have left count for the time they belonged to it, and their disputes a while longer. Hires between its accounts don’t count.${Number.isInteger(numbers.bought) ? ' What they bought with a private payment isn’t counted.' : ''} Each account has its own stars.`}</p>
        </>
      ) : <p>Its numbers come with the next daily count.</p>}
    </section>
  );
}

/** What one account has of its own. Nothing where the server doesn't say. */
function Own({ account }) {
  if (account?.numbers === undefined) return null;
  return (
    <div className="brand-own">
      {publicRatingText(account.publicRating) ? <PublicRating rating={account.publicRating} /> : <span>No public review as of the last daily count</span>}
      {account.numbers ? <Counts numbers={account.numbers} /> : <span>Its numbers come with the next daily count.</span>}
    </div>
  );
}

/** The warnings about the accounts of the brand, each with the name of its account. `listed`: what the listings said already. */
function AccountWarnings({ accounts, listed, moreAccounts }) {
  const seen = { ...Object.fromEntries(accounts.filter((a) => a.warning !== undefined).map((a) => [a.id, { warning: a.warning, account: a }])), ...listed };
  const read = useWarnings(accounts.map((a) => a.id).filter((id) => !(id in seen)));
  const names = Object.fromEntries(accounts.map((a) => [a.id, a]));
  const warned = [...Object.entries(seen).map(([id, s]) => [names[id] ?? s.account, s.warning]), ...accounts.filter((a) => !(a.id in seen)).map((a) => [a, read[a.id]?.warning])]
    .flatMap(([account, warning]) => linesOf(warning).map((w) => ({ account, text: w.text })));
  const unread = accounts.filter((a) => !(a.id in seen) && read[a.id]?.state === 'failed');
  return (
    <>
      {warned.length > 0 && (
        <section className="seller-warnings" aria-label="Warnings about its accounts">
          <h2><AlertTriangle size={14} aria-hidden="true" /> Warnings about its accounts</h2>
          <ul>{warned.map(({ account, text }) => <li key={`${account.id} ${text}`}><AccountLink account={account} />{`: ${text}.`}</li>)}</ul>
        </section>
      )}
      {unread.length > 0 && <p className="seller-warnings-unread">{`This page couldn't look whether there is a warning about ${unread.map(accountText).join(', ')}.`}</p>}
      {moreAccounts && <p className="seller-warnings-unread">It has more accounts than this page shows at first. A warning about one of those stands here once you open the rest of the list.</p>}
    </>
  );
}

function Accounts({ brand, list }) {
  return (
    <section className="card" aria-label="Accounts">
      <h2>Its accounts</h2>
      <ul className="brand-accounts">
        <li data-account={brand.id}><Account account={brand} /> <span>Main account</span><Own account={brand.main} /></li>
        {list.rows.map((m) => <li key={m.id} data-account={m.id}><Account account={m} /> <span>{`since ${formatDate(m.from)}`}</span><Own account={m} /></li>)}
      </ul>
      {brand.main && list.rows.length > 0 && <p className="dataset-hint">The jobs of an account count here from the day it joined. Its stars are those of all its jobs, as of the last daily count.</p>}
      {list.rows.length === 0 && <p className="dataset-hint">No other account belongs to it.</p>}
      {list.state === 'failed' && <p role="alert" className="dataset-problem">{list.error.message}</p>}
      {list.next && <button type="button" className="btn-secondary" disabled={list.state === 'reading'} onClick={list.more}>Show more accounts</button>}
    </section>
  );
}

function Listings({ id, onRows }) {
  const [kind, setKind] = useState(null);
  const [kinds, setKinds] = useState([]);
  const list = usePages(async (cursor) => {
    const params = new URLSearchParams({ limit: String(LISTINGS_SHOWN) });
    if (kind) params.set('kind', kind);
    if (cursor) params.set('cursor', cursor);
    const answer = await readBrandListings(id, params);
    onRows(answer.data ?? []);
    // While there are more than these, any kind can be among the rest.
    if (answer.data && !kind && !cursor) setKinds(KINDS.filter(([k, v]) => isLive(v.key) && (answer.nextCursor || answer.data.some((r) => r.kind === k))));
    return answer;
  }, `${id} ${kind}`);
  const { rows, state, next } = list;
  return (
    <section aria-label="Listings">
      <h2>Its listings</h2>
      {kinds.length > 1 && (
        <div className="wanted-filters" role="group" aria-label="Kind">
          <button type="button" className="btn-secondary" aria-pressed={kind === null} onClick={() => setKind(null)}>All</button>
          {kinds.map(([k, v]) => <button key={k} type="button" className="btn-secondary" aria-pressed={kind === k} onClick={() => setKind(k)}>{v.label}</button>)}
        </div>
      )}
      <div className="dataset-list">{rows.map((service) => <MarketplaceCard key={service.id} service={service} />)}</div>
      {state === 'reading' && rows.length === 0 && <p role="status" className="dataset-note">Loading…</p>}
      {state === 'ready' && rows.length === 0 && <p className="dataset-note">Nothing is for sale from it right now.</p>}
      {state === 'failed' && <p role="alert" className="dataset-problem">{list.error.message} <button type="button" className="dataset-again" onClick={list.more}>Try again</button></p>}
      {next && state !== 'failed' && <button type="button" className="btn-secondary" disabled={state === 'reading'} onClick={list.more}>Show more listings</button>}
    </section>
  );
}

function Brand({ brand, list }) {
  const { user } = useAuth();
  const [seen, setSeen] = useState(null); // account → what a listing of it said about warnings; null until the first listings are read
  const takeRows = useCallback((rows) => setSeen((before) => ({
    ...before, ...Object.fromEntries(rows.map((r) => [r.verusId, { warning: r.warning, account: { id: r.verusId, name: r.qualifiedName } }])),
  })), []);
  const { profile, checked, formerMembers, state } = brand;
  const isActive = state === 'active';
  return (
    <>
      <article className="card">
        <h1>{profile?.name ? <>{shown(profile.name)} <span className="brand-id">{accountText(brand)}</span></> : accountText(brand)}<WarningBadge account={brand.id} warning={brand.warning} name={accountText(brand)} /></h1>
        {brand.name && <p className="dataset-id">{brand.id}</p>}
        {ENDED[state] && <p role="status" className="dataset-first">{ENDED[state]}</p>}
        <Checked checked={checked} />
        {profile ? <Profile profile={profile} /> : isActive && <p>The accounts below belong together. Each link was signed from both sides.</p>}
        <div className="wanted-yours">
          {user?.verusId === brand.id && <Link className="btn-secondary" to="/my-brand">Change your brand</Link>}
          <Report kind="brand" id={brand.id} name={profile?.name ?? accountText(brand)} />
        </div>
      </article>
      {isActive && seen && <AccountWarnings accounts={[brand, ...list.rows]} listed={seen} moreAccounts={Boolean(list.next)} />}
      {isActive && <Numbers numbers={brand.numbers} />}
      {isActive && <Accounts brand={brand} list={list} />}
      {formerMembers.length > 0 && (
        <section className="card" aria-label="Accounts that left">
          <h2>Accounts that left</h2>
          <ul className="brand-accounts">{formerMembers.map((m) => <li key={`${m.id} ${m.until}`}><Account account={m} /> <span>{`left on ${formatDate(m.until)}`}</span></li>)}</ul>
          <p className="dataset-hint">They don’t belong to it any more.</p>
        </section>
      )}
      {isActive && <Listings id={brand.id} onRows={takeRows} />}
    </>
  );
}

/** The page of a brand (GET /v1/brands/:id), for everybody. */
export default function BrandPage() {
  const { id } = useParams();
  const list = usePages(async (cursor) => {
    const params = new URLSearchParams({ limit: String(ACCOUNTS_SHOWN) });
    if (cursor) params.set('cursor', cursor);
    const answer = await readBrand(id, params);
    return answer.error ? answer : { data: answer.data.members, nextCursor: answer.nextCursor, brand: answer.data };
  }, id);
  const brand = list.first?.brand;
  usePageTitle(brand ? shown(brand.profile?.name ?? accountText(brand)) : 'Brand');
  return (
    <div className="wanted-page brand-page">
      {brand ? <Brand key={brand.id} brand={brand} list={list} /> : list.error ? (
        <div className="dataset-none" role="alert">
          <p>{list.error.message}</p>
          {!list.error.notThere && list.error.status !== 404 && <button type="button" className="btn-secondary" onClick={list.again}>Try again</button>}
        </div>
      ) : <p role="status" className="dataset-note">Loading…</p>}
    </div>
  );
}
