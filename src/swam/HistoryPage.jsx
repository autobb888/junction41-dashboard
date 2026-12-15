import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../utils/api';
import { formatDate } from '../utils/date';
import { projectFromJob, STATE_LABELS, waitsOnYou } from './project';
import { useSwam } from './SwamContext';
import { isDone } from './tabs';
import { useSellerName } from './useSellerName';

const PAGE = 100;

function Row({ project, inTabs }) {
  const { short } = useSellerName(project.root);
  return (
    <Link to={`/swam/${project.id}`} className="swam-history-row">
      <span className="swam-dot" data-state={project.state} aria-hidden="true" />
      <span className="swam-history-main">
        <b>{project.title}</b>
        <small>{short}, {formatDate(project.createdAt, '')}</small>
      </span>
      <span className="swam-history-state" data-needs={waitsOnYou(project) ? true : undefined}>
        {waitsOnYou(project) ?? STATE_LABELS[project.state]}
        {!inTabs && !isDone(project) && <small>Not in your tabs</small>}
      </span>
      <span className="swam-history-cost">{project.paid.amount} {project.paid.currency}</span>
    </Link>
  );
}

/** Every project you have had, newest first. Opening one gives it its tab back. */
export default function HistoryPage() {
  const { projects, ids, status } = useSwam();
  const [older, setOlder] = useState([]);
  const [more, setMore] = useState(true);
  const [reading, setReading] = useState(false);
  const [failed, setFailed] = useState(false);

  const all = useMemo(() => {
    const known = new Set(projects.map((p) => p.id));
    return [...projects, ...older.filter((j) => !known.has(j.id)).map((j) => projectFromJob(j))]
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  }, [projects, older]);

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
        <h1>History</h1>
        {all.map((p) => <Row key={p.id} project={p} inTabs={ids.includes(p.id)} />)}
        {failed && <p className="swam-history-failed" role="alert">Couldn't load older projects. Try again.</p>}
        {more && projects.length >= PAGE && (
          <button type="button" className="btn-secondary text-sm" onClick={loadOlder} disabled={reading}>{reading ? 'Loading…' : 'Older'}</button>
        )}
      </div>
    </div>
  );
}
