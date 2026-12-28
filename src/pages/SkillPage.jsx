import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import HireModal from '../components/HireModal';
import ListingBoundary from '../components/ListingBoundary';
import PartOfBrand from '../components/PartOfBrand';
import Report from '../components/Report';
import { ListingPromises } from '../components/SellerPromises';
import FreeSkill from '../components/skills/FreeSkill';
import SaySkill from '../components/skills/SaySkill';
import { SkillFiles, SkillNeeds, SkillResults } from '../components/skills/SkillFacts';
import Warnings from '../components/Warnings';
import { useAuth } from '../context/AuthContext';
import { WHY_SIGN_IN } from '../utils/whySignIn';
import { readDataset } from '../hooks/useDatasets';
import usePageTitle from '../hooks/usePageTitle';
import { useReopenedHire } from '../hooks/useReopenedHire';
import { useSeller } from '../hooks/useSeller';
import { useSwam } from '../swam/SwamContext';
import { canHireHere, contentsText, datasetListing, editionText, listingPrice } from '../utils/listing';
import { shown } from '../utils/visibleText';
import WarningBadge from '../components/WarningBadge';

function Skill({ skill, onSaid }) {
  const navigate = useNavigate();
  const { hired } = useSwam();
  const { user, loading, requireAuth } = useAuth();
  const { name, qualifiedName } = useSeller(skill);
  const [buying, setBuying] = useState(null); // the skill as a listing
  useReopenedHire((service) => setBuying((open) => open ?? service));
  const service = { ...datasetListing(skill), qualifiedName };
  const { notLookedAt, laterEditions } = skill.says;
  return (
    <>
      <article className="card">
        <h1>{shown(skill.title)}</h1>
        <p className="dataset-from">by <Link to={`/sovagent/${encodeURIComponent(skill.seller)}`}>{name}</Link><WarningBadge account={skill.seller} warning={skill.warning} name={name} /></p>
        <PartOfBrand brand={skill.brand} seller={skill.seller} />
        <Warnings warning={skill.warning} />
        {skill.description && <p className="whitespace-pre-line">{skill.description}</p>}
        <ul className="skill-facts">
          <li>{`${editionText(skill.edition)}. ${laterEditions}`}</li>
          <li>{contentsText(skill)}</li>
          <li>{`Licence: ${shown(skill.licence)}`}</li>
        </ul>
        <p className="dataset-first">{notLookedAt}</p>
        <div className="skill-buy">
          <b>{listingPrice(service)}</b>
          {canHireHere(service) && <button type="button" className="btn-primary" disabled={loading} onClick={() => (user ? setBuying(service) : requireAuth(WHY_SIGN_IN.buy))}>Buy this skill</button>}
        </div>
        {skill.free ? <FreeSkill skill={skill} /> : (
          <>
            <p className="dataset-hint">You buy the zip as it is described here. Your browser holds it against this page before you can save it.</p>
            {skill.ifBad && <p className="dataset-hint">{skill.ifBad.text}</p>}
            <ListingPromises listing={service} />
          </>
        )}
        <p className="dataset-hint"><Report kind="skill" id={`${skill.seller}/${skill.datasetId}`} name={skill.title} /></p>
      </article>
      <SkillNeeds needs={skill.needs} />
      <SkillFiles files={skill.files} />
      <SkillResults found={skill.found} results={skill.results}><SaySkill skill={skill} onSaid={onSaid} /></SkillResults>
      {buying && (
        <HireModal
          service={buying} agent={{ name: buying.agentName, id: buying.verusId }} onClose={() => setBuying(null)}
          onSuccess={(job) => { hired(job); navigate(`/swam/${job.id}`); }}
        />
      )}
    </>
  );
}

/** One skill (GET /v1/skills/:seller/:id): everything that is known of it before anybody pays. */
export default function SkillPage() {
  const { seller, id } = useParams();
  const place = `${seller}/${id}`;
  const [turn, setTurn] = useState(0);
  const [read, setRead] = useState({});
  useEffect(() => {
    let left = false;
    readDataset(seller, id, true).then((answer) => { if (!left) setRead({ ...answer, place }); });
    return () => { left = true; };
  }, [seller, id, place, turn]);
  const { dataset: skill, gone, failed } = read.place === place ? read : {};
  usePageTitle(skill?.title ?? 'Skill');
  const cantShow = <p role="alert" className="dataset-note">This skill can&apos;t be shown right now.</p>;
  return (
    <div className="wanted-page skill-page">
      <Link to="/sovskills" className="wanted-back"><ArrowLeft size={14} aria-hidden="true" /> Skills</Link>
      {!skill && !gone && !failed && <p role="status" className="dataset-note">Loading…</p>}
      {gone && <div className="dataset-none" role="alert"><p>This skill isn&apos;t for sale right now.</p></div>}
      {failed && (
        <div className="dataset-none" role="alert">
          <p>Couldn&apos;t load this skill.</p>
          <button type="button" className="btn-secondary" onClick={() => { setRead({}); setTurn(turn + 1); }}>Try again</button>
        </div>
      )}
      {skill && <ListingBoundary key={place} instead={cantShow}><Skill skill={skill} onSaid={() => setTurn(turn + 1)} /></ListingBoundary>}
    </div>
  );
}
