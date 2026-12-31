import { useEffect, useState } from 'react';
import AwayLink from '../AwayLink';
import { useServer } from '../../hooks/useServer';
import { readAccount } from '../../utils/accounts';
import { leadsTo } from '../../utils/leadsTo';
import { shown } from '../../utils/visibleText';

function languageName(code) {
  try { return new Intl.DisplayNames(['en'], { type: 'language' }).of(code); } catch { return code; }
}

/** What an account says about itself on its page. All of it is its own words, shown as text. */
export function PageWords({ page }) {
  const links = (page.links ?? []).filter((l) => leadsTo(l.url));
  return (
    <>
      {page.tagline && <p className="brand-tagline">{shown(page.tagline)}</p>}
      {page.about && <p className="whitespace-pre-line">{page.about}</p>}
      <dl className="brand-facts">
        {leadsTo(page.website) && <div><dt>Website</dt><dd><AwayLink address={page.website} /></dd></div>}
        {page.contact && <div><dt>Contact</dt><dd>{shown(page.contact)}</dd></div>}
        {links.length > 0 && <div><dt>Links</dt><dd>{links.map((l) => <span key={l.url}>{`${shown(l.kind)}: `}<AwayLink address={l.url} words={l.url} /></span>)}</dd></div>}
        {page.languages?.length > 0 && <div><dt>Languages</dt><dd>{page.languages.map(languageName).join(', ')}</dd></div>}
      </dl>
    </>
  );
}

/** The page of a seller beside what they sell. Their name and website stand above it already. Nothing where they have none, or where Junction41 has no pages. */
export default function AboutAccount({ id }) {
  const hasPages = useServer()?.features.includes('account-page.v1') ?? false;
  const [read, setRead] = useState(null); // { id, page }
  useEffect(() => {
    if (!hasPages) return undefined;
    let left = false;
    readAccount(id).then(({ data }) => { if (!left) setRead({ id, page: data?.page ?? null }); });
    return () => { left = true; };
  }, [id, hasPages]);
  const { name: _name, website: _website, ...page } = (read?.id === id && read.page) || {};
  if (!Object.values(page).some((value) => (typeof value === 'string' || Array.isArray(value)) && value.length > 0)) return null;
  return (
    <section className="card brand-page" style={{ marginBottom: 20 }} aria-label="About this account">
      <h2>About this account</h2>
      <PageWords page={page} />
    </section>
  );
}
