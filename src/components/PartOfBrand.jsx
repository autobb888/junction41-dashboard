import { Link } from 'react-router-dom';
import { accountText, brandPath, brandText } from '../utils/brands';
import WarningBadge from './WarningBadge';

/**
 * The brand of a seller, from the listing or the seller itself (`brand`), always with its VerusID. `isNew`: the seller has no history of
 * its own yet, so the brand's stands there. `plain`: without a link, inside a card that is one. A warning about the main account is a mark after
 * its name; where the seller is that account, the badge beside the seller says it.
 */
export default function PartOfBrand({ brand, seller, isNew = false, plain = false, className = '' }) {
  if (typeof brand?.id !== 'string') return null;
  const what = brand.id === seller ? 'Main account of' : isNew && brand.jobs > 0 ? `New, from a brand with ${brand.jobs.toLocaleString('en-US')} ${brand.jobs === 1 ? 'job' : 'jobs'}:` : 'Part of';
  return (
    <span className={`part-of-brand ${className}`}>
      {`${what} `}
      {plain ? <b>{brandText(brand)}</b> : <Link to={brandPath(brand.id)} onClick={(e) => e.stopPropagation()}>{brandText(brand)}</Link>}
      {brand.id !== seller && <WarningBadge isMark account={brand.id} warning={brand.warning} name={accountText(brand)} />}
    </span>
  );
}
