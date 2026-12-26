import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import DatasetCard from '../components/datasets/DatasetCard';
import AnswerWanted from '../components/wanted/AnswerWanted';
import CardFacts from '../components/wanted/CardFacts';
import FitLines from '../components/wanted/FitLines';
import ReportWanted from '../components/wanted/ReportWanted';
import { useAuth } from '../context/AuthContext';
import { datasetKey } from '../hooks/useDatasets';
import { WANTED } from '../sovdata/shared/index.ts';
import { shown } from '../utils/visibleText';
import { answerCard, joinCard, leaveCard, openUntil, readOneCard, takeBack } from '../utils/wanted';

const OVER = {
  ended: 'This card is over. Only those who asked on it or answered it still see it.',
  hidden: 'Junction41 has hidden this card. Only those who asked on it or answered it still see it.',
};

/** What you have to do with the card, and what you can do. */
function Yours({ card, busy, onJoin, onLeave, onAnswer, onTakeBack }) {
  const { ask = false, answers = [] } = card.you ?? {};
  if (card.state !== 'open') return null;
  if (ask) {
    return (
      <div className="wanted-yours">
        <p>{`You ask for this. Other people don’t see that, only Junction41 does. We tell you when a seller answers.${card.asked === 1 ? ' If you take yourself off and nobody else asks, the card is over.' : ''}`}</p>
        <button type="button" className="btn-secondary" disabled={busy} onClick={onLeave}>Take me off</button>
      </div>
    );
  }
  return (
    <div className="wanted-yours">
      {answers.map((id) => (
        <p key={id}>You answered with <span className="dataset-id">{id}</span> <button type="button" className="dataset-again" disabled={busy} onClick={() => onTakeBack(id)}>Take it back</button></p>
      ))}
      {answers.length === 0 && <button type="button" className="btn-primary" disabled={busy} onClick={onJoin}>I want this too</button>}
      {answers.length < WANTED.answersOnCard && <button type="button" className="btn-secondary" disabled={busy} onClick={onAnswer}>{answers.length > 0 ? 'Answer with another one' : 'I have this data'}</button>}
    </div>
  );
}

/** One card of wanted data (/wanted/:id): what is asked for, and the datasets that sellers answered with. */
export default function WantedPage() {
  const { id } = useParams();
  const { user, loading } = useAuth();
  // What stands there depends on who reads it: with another card or another person, everything starts anew.
  return <WantedCardPage key={`${id} ${loading ? '' : user?.verusId}`} id={id} waiting={loading} />;
}

function WantedCardPage({ id, waiting }) {
  const navigate = useNavigate();
  const { user, requireAuth } = useAuth();
  const [{ card, error }, setRead] = useState({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  const [answering, setAnswering] = useState(false);
  const [reporting, setReporting] = useState(null); // the answer that is reported, or {} for the card
  const [left, setLeft] = useState(false);

  const take = ({ data, error }) => setRead({ card: data, error });
  useEffect(() => { if (!waiting) readOneCard(id).then(take); }, [id, waiting]);

  /** Changes something, and shows the card as it is then. */
  async function change(request, after = () => {}) {
    if (!user) { requireAuth(); return; }
    setBusy(true);
    setProblem(null);
    setLeft(false);
    const answer = await request();
    if (answer.error) setProblem(answer.error.message);
    else { take(answer.data.left ? await readOneCard(id) : answer); after(); }
    setBusy(false);
  }
  const report = (what) => { if (user) setReporting(what); else requireAuth(); };

  const back = <Link to="/sovbounties?kind=data" className="wanted-back"><ArrowLeft size={14} aria-hidden="true" /> Data wanted</Link>;
  if (error) {
    return (
      <div className="wanted-page">
        {back}
        <div className="dataset-none" role="alert">
          <p>{error.message}</p>
          {error.status === 404 ? !user && <p>If you asked on it or answered it, sign in to see it.</p>
            : <button type="button" className="btn-secondary" onClick={() => { setRead({}); readOneCard(id).then(take); }}>Try again</button>}
        </div>
      </div>
    );
  }
  if (!card) return <div className="wanted-page">{back}<p role="status" className="dataset-note">Loading…</p></div>;
  return (
    <div className="wanted-page">
      {back}
      <article className="card">
        <h1>{shown(card.topic)}</h1>
        {OVER[card.state] && <p role="status" className="dataset-first">{OVER[card.state]}</p>}
        <CardFacts card={card} withTypes />
        {card.state === 'open' && <p className="dataset-hint">{`Open until ${openUntil(card)}, and longer if somebody joins.`}</p>}
        <Yours
          card={card} busy={busy}
          onJoin={() => change(() => joinCard(id))} onLeave={() => change(() => leaveCard(id), () => setLeft(true))}
          onTakeBack={(datasetId) => change(() => takeBack(id, datasetId))} onAnswer={() => (user ? setAnswering(true) : requireAuth())}
        />
        {left && <p role="status" className="dataset-hint">You are off it. Others see that from the next full hour.</p>}
        {problem && !answering && <p role="alert" className="dataset-problem">{problem}</p>}
        {card.state === 'open' && <p className="dataset-hint"><button type="button" className="wanted-report" onClick={() => report({})}>Report this card</button></p>}
      </article>

      <h2>Datasets that answer it</h2>
      {card.offers.length === 0 && <p className="dataset-note">None yet.</p>}
      <div className="dataset-list">
        {card.offers.map(({ fit, dataset }) => (
          <DatasetCard key={datasetKey(dataset)} dataset={dataset} onHire={() => navigate(`/sovagent/${encodeURIComponent(dataset.seller)}?dataset=${encodeURIComponent(dataset.datasetId)}`)}>
            <FitLines fit={fit} card={card} />
            <p className="dataset-hint"><button type="button" className="wanted-report" aria-label={`Report this answer: ${shown(dataset.title)}`} onClick={() => report(dataset)}>Report this answer</button></p>
          </DatasetCard>
        ))}
      </div>
      {reporting && <ReportWanted cardId={id} answer={reporting.datasetId && { ...reporting, title: shown(reporting.title) }} onClose={() => setReporting(null)} />}
      {answering && (
        <AnswerWanted
          card={card} seller={user.verusId} busy={busy} error={problem} onClose={() => { setAnswering(false); setProblem(null); }}
          onAnswer={(datasetId) => change(() => answerCard(id, datasetId), () => setAnswering(false))}
        />
      )}
    </div>
  );
}
