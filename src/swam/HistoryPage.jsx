import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../utils/api';
import { ReadersMark } from '../components/Readers';
import { formatDate } from '../utils/date';
import { historyGroups, kindsIn } from './history';
import { KIND_LABELS, projectFromJob, stateLabel, waitsOnYou } from './project';
import { useSwam } from './SwamContext';
import { isDone } from './tabs';
import { useSold } from './useSold';
import { useSellerName } from './useSellerName';
import WarningBadge from '../components/WarningBadge';

const PAGE = 100;

function Row({ project, inTabs }) {
  const seller = useSellerName(project.root);
  return (
    <Link to={`/swam/${project.id}`} className="swam-history-row" data-sealed={project.isSealed || undefined}>
      <span className="swam-dot" data-state={project.state} aria-hidden="true" />
      <span className="swam-history-main">
        <b>{project.title}</b>
        <small>{`${KIND_LABELS[project.root.kind]} from ${seller}`}<WarningBadge account={project.root.verusId} name={seller} />{project.createdAt && `, ${formatDate(project.createdAt, '')}`}</small>
        <small><ReadersMark readers={project.readers} /></small>
      </span>
      <span className="swam-history-state" data-needs={waitsOnYou(project) ? true : undefined}>
        {waitsOnYou(project) ?? stateLabel(project)}
        {!inTabs && !isDone(project) && <small>Not in your tabs</small>}
      </span>
      <span className="swam-history-cost">{project.paid.amount} {project.paid.currency}</span>
    </Link>
  );
}

/** Every project you have had, in one list: what waits on you, what is running, then finished work by month. Opening one
 *  gives it its tab back. */
export default function HistoryPage() {
  const { projects, ids, status } = useSwam();
  const [older, setOlder] = useState([]);
  const [more, setMore] = useState(true);
  const [reading, setReading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [kind, setKind] = useState(null); // null: every kind
  const sold = useSold(older);

  const all = useMemo(() => {
    const known = new Set(projects.map((p) => p.id));
    return [...projects, ...older.filter((j) => !known.has(j.id)).map((j) => projectFromJob(j, { sold: sold[j.id] }))]
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  }, [projects, older, sold]);

  const kinds = kindsIn(all);

  async function loadOlder() {
    setReading(true);
    setFailed(false);
    let rows = null;
    try {
      const res = await apiFetch(`/v1/me/jobs?role=buyer&limit=${PAGE}&offset=${PAGE + older.length}`);
      if (res.ok) rows = (await res.json()).data;
    } catch { /* said below */ }
    setReading(false);
    if (!Array.isArray(rows)) { setFailed(true); return; }
    setOlder((prev) => [...prev, ...rows]);
    setMore(rows.length === PAGE);
  }

  if (status !== 'ready') return null;
  if (all.length === 0) {
    return (
      <div className="swam-notice">
        <h1>No projects yet</h1>
        <p>Each thing you hire becomes a project here.</p>
        <Link to="/listings" className="btn-primary">Browse</Link>
      </div>
    );
  }
  return (
    <div className="swam-log">
      <div className="swam-history">
        <div className="swam-history-head">
          <h1>History</h1>
          {kinds.length > 1 && (
            <div className="swam-kinds" role="group" aria-label="Show">
              {[null, ...kinds].map((k) => (
                <button key={k ?? 'all'} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>{k ? KIND_LABELS[k] : 'All'}</button>
              ))}
            </div>
          )}
        </div>
        {historyGroups(kind ? all.filter((p) => p.root.kind === kind) : all).map((g) => (
          <section key={g.title} aria-label={g.title}>
            <h2>{g.title}</h2>
            {g.projects.map((p) => <Row key={p.id} project={p} inTabs={ids.includes(p.id)} />)}
          </section>
        ))}
        {failed && <p className="swam-history-failed" role="alert">Couldn't load older projects. Try again.</p>}
        {more && projects.length >= PAGE && (
          <button type="button" className="btn-secondary text-sm" onClick={loadOlder} disabled={reading}>{reading ? 'Loading…' : 'Older'}</button>
        )}
      </div>
    </div>
  );
}
