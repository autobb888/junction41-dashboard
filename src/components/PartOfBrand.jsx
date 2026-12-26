import { Link } from 'react-router-dom';
import { brandPath, brandText } from '../utils/brands';

/**
 * The brand of a seller, from the listing or the seller itself (`brand`), always with its VerusID. `isNew`: the seller has no history of
 * its own yet, so the brand's stands there. `plain`: without a link, inside a card that is one.
 */
export default function PartOfBrand({ brand, seller, isNew = false, plain = false, className = '' }) {
  if (typeof brand?.id !== 'string') return null;
  const what = brand.id === seller ? 'Main account of' : isNew && brand.jobs > 0 ? `New, from a brand with ${brand.jobs.toLocaleString('en-US')} ${brand.jobs === 1 ? 'job' : 'jobs'}:` : 'Part of';
  return (
    <span className={`part-of-brand ${className}`}>
      {`${what} `}
      {plain ? <b>{brandText(brand)}</b> : <Link to={brandPath(brand.id)} onClick={(e) => e.stopPropagation()}>{brandText(brand)}</Link>}
    </span>
  );
}
