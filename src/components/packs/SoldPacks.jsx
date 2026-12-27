import { packText, siteAddress } from '../../utils/packs';
import { shown } from '../../utils/visibleText';

/** The packs of a listing, and the websites of its seller that sell them: they can't be bought here. Nothing where Junction41 names none. */
export default function SoldPacks({ listing }) {
  const packs = Array.isArray(listing.packs) ? listing.packs : [];
  const sites = (Array.isArray(listing.soldOn) ? listing.soldOn : []).map((site) => siteAddress(String(site))).filter(Boolean);
  if (packs.length === 0 || sites.length === 0) return null;
  return (
    <section className="seller-promises" aria-label="Packs of this listing">
      <h4>Packs</h4>
      <ul>{packs.map((p) => <li key={p.id}>{packText({ ...p, name: shown(p.name), unit: shown(p.unit), price: p.price.amount, currency: shown(p.price.currency) })}</li>)}</ul>
      <p>Sold on {sites.map((site, i) => <span key={site}>{i > 0 && ', '}<a href={site} target="_blank" rel="noopener noreferrer nofollow">{new URL(site).host}</a></span>)}, and not here. You need no VerusID there, and you pay the seller directly.</p>
    </section>
  );
}
