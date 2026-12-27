import { Link } from 'react-router-dom';
import ListingBoundary from '../ListingBoundary';
import PartOfBrand from '../PartOfBrand';
import { useSeller } from '../../hooks/useSeller';
import { contentsText, datasetListing, editionText, foundText, listingPrice, skillPath } from '../../utils/listing';
import { shown } from '../../utils/visibleText';
import WarningBadge from '../WarningBadge';

/** One skill for sale (a row of GET /v1/skills). It is bought on its page, where its files and what it needs stand. */
export default function SkillCard(props) {
  return (
    <ListingBoundary instead={<p className="dataset-card">This skill can&apos;t be shown right now.</p>}>
      <Card {...props} />
    </ListingBoundary>
  );
}

function Card({ skill, showSeller = true }) {
  const { name } = useSeller(skill);
  return (
    <article className="dataset-card" data-skill={skill.datasetId}>
      <h3><Link to={skillPath(skill)}>{shown(skill.title)}</Link></h3>
      {showSeller && <p className="dataset-from">by <Link to={`/sovagent/${encodeURIComponent(skill.seller)}`}>{name}</Link><WarningBadge account={skill.seller} warning={skill.warning} name={name} /></p>}
      {showSeller && <PartOfBrand brand={skill.brand} seller={skill.seller} />}
      {skill.description && <p className="dataset-about">{skill.description}</p>}
      <p className="dataset-size">{contentsText(skill)}</p>
      <p className="dataset-size">{editionText(skill.edition)}</p>
      <p className="dataset-size" data-warns={skill.found.warnings > 0 || undefined}>{foundText(skill.found)}</p>
      <div className="dataset-buy">
        <b>{listingPrice(datasetListing(skill))}</b>
        <Link className="btn-secondary" to={skillPath(skill)} aria-label={`Look at ${shown(skill.title)}`}>Look at it</Link>
      </div>
    </article>
  );
}
