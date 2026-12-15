import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import usePageTitle from '../hooks/usePageTitle';
import ClosePicker from './ClosePicker';
import HistoryPage from './HistoryPage';
import LookInsidePanel from './LookInsidePanel';
import MapPanel from './MapPanel';
import { allNodes } from './project';
import Panel from './Panel';
import ProjectSession from './ProjectSession';
import SecondRow from './SecondRow';
import SwarmHeader from './SwarmHeader';
import { useSwarm } from './SwarmContext';

/** The project named by the address, or null (`/swarm`, `/swarm/history`, a browse address). */
function projectInPath(pathname) {
  const id = /^\/swarm\/([^/]+)\/?$/.exec(pathname)?.[1];
  return id && id !== 'history' ? decodeURIComponent(id) : null;
}

// The card that answers "show me this one": a machine's access, a dataset's answer, or the hire itself.
const NODE_CARD = { compute: 'machine', data: 'dataset' };

function scrollToNode(node) {
  const card = (type) => document.querySelector(`[data-node="${node.id}"][data-type="${type}"]`);
  const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  (card(NODE_CARD[node.kind] ?? 'hired') ?? card('hired'))?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
}

const PROBLEMS = {
  'not-yours': { title: "This project isn't yours to open", text: "It belongs to another identity, or it doesn't exist. Check the link, or sign in with the identity that made the hire." },
  error: { title: "Couldn't open this project", text: 'Junction41 did not answer. Your hire is not affected.', retry: true },
};

function Notice({ title, text, children }) {
  return (
    <div className="swarm-notice" role="status">
      <h1>{title}</h1>
      <p>{text}</p>
      {children}
    </div>
  );
}

/**
 * The swarm manager: your projects as tabs, and the open one's conversation. It stays mounted while the address moves
 * between projects, History and Browse.
 */
export default function SwarmShell() {
  const swarm = useSwarm();
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const { status, projects, ids, activeId, open, pendingOpen } = swarm;
  const routeId = projectInPath(pathname);
  const browsing = !pathname.startsWith('/swarm');
  const onHistory = /^\/swarm\/history\/?$/.test(pathname);
  const ready = status === 'ready' || status === 'error';
  const [problem, setProblem] = useState(null); // { id, kind }
  const [attempt, setAttempt] = useState(0);
  const [mapOpen, setMapOpen] = useState(false);
  const [insideId, setInsideId] = useState(null);

  // The address names a project: give it a tab and show it.
  useEffect(() => {
    if (!routeId || !ready) return undefined;
    let stopped = false;
    open(routeId).then((result) => {
      if (!stopped) setProblem(PROBLEMS[result] ? { id: routeId, kind: result } : null);
    });
    return () => { stopped = true; };
  }, [routeId, ready, attempt, open]);

  const trouble = problem && problem.id === routeId ? PROBLEMS[problem.kind] : null;
  // The project in the address, at once; the one you had open while that is being read, or on any other address.
  const shownId = ids.includes(routeId) ? routeId : ids.includes(activeId) ? activeId : ids.at(-1) ?? null;
  const opening = Boolean(routeId) && ready && !trouble && !ids.includes(routeId) && pendingOpen !== routeId;
  const project = trouble || opening || onHistory ? null : projects.find((p) => p.id === shownId) ?? null;
  usePageTitle(browsing ? 'Browse' : onHistory ? 'History' : project?.title ?? 'Swarm');

  const inside = project && insideId ? allNodes(project).find((n) => n.id === insideId) : null;

  const payAsked = new URLSearchParams(search).get('action') === 'pay';
  const payOpened = useCallback(() => navigate(pathname, { replace: true }), [navigate, pathname]);
  const backToProject = () => navigate(shownId ? `/swarm/${shownId}` : '/swarm');

  if (pathname === '/swarm' && shownId) return <Navigate to={`/swarm/${shownId}`} replace />;

  return (
    <div className="swarm">
      <a href="#swarm-main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] focus:px-4 focus:py-2 focus:bg-verus-blue focus:text-white focus:rounded-lg focus:text-sm focus:font-medium">Skip to the conversation</a>
      <SwarmHeader project={project} onMap={() => setMapOpen(true)} />
      {project && <SecondRow project={project} onNode={scrollToNode} onMap={() => setMapOpen(true)} />}
      <main id="swarm-main" className="swarm-main">
        {opening && <p className="swarm-notice" role="status">Opening this project…</p>}
        {trouble && (
          <Notice title={trouble.title} text={trouble.text}>
            {trouble.retry && <button type="button" className="btn-primary" onClick={() => setAttempt((n) => n + 1)}>Try again</button>}
          </Notice>
        )}
        {!trouble && status === 'error' && projects.length === 0 && (
          <Notice title="Couldn't load your projects" text="Junction41 did not answer. Your hires are not affected.">
            <button type="button" className="btn-primary" onClick={() => swarm.refresh({ now: true })}>Try again</button>
          </Notice>
        )}
        {onHistory && <HistoryPage />}
        {!trouble && !opening && !onHistory && !project && status === 'ready' && (
          <Notice title="No open projects" text="Your earlier hires are in History. A new one starts with something from Browse.">
            <Link to="/listings" className="btn-primary">Browse</Link>
            <Link to="/swarm/history" className="btn-secondary">History</Link>
          </Notice>
        )}
        {/* Every tab keeps its chat connected; only the one shown draws anything. */}
        {ids.map((id) => (
          <ProjectSession
            key={id} projectId={id} visible={id === project?.id} payAsked={payAsked && id === routeId && id === project?.id}
            onPayOpened={payOpened} onLookInside={setInsideId}
          />
        ))}
      </main>
      {browsing && <Panel title="Browse" size="large" bodyKey={pathname} onClose={backToProject}><Outlet /></Panel>}
      {pendingOpen && !browsing && (
        <ClosePicker
          opening={projects.find((p) => p.id === pendingOpen)}
          projects={projects.filter((p) => ids.includes(p.id))}
          onPick={(id) => { swarm.resolvePending(id); navigate(`/swarm/${pendingOpen}`); }}
          onKeep={() => { swarm.resolvePending(null); backToProject(); }}
        />
      )}
      {project && mapOpen && (
        <MapPanel project={project} onNode={(id) => { setMapOpen(false); setInsideId(id); }} onClose={() => setMapOpen(false)} />
      )}
      {inside && <LookInsidePanel node={inside} project={project} onClose={() => setInsideId(null)} />}
    </div>
  );
}
