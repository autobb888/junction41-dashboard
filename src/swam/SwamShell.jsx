import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import Part from '../components/Part';
import { AttachContext } from '../context/AttachContext';
import usePageTitle from '../hooks/usePageTitle';
import { canWrite } from '../utils/chatReconnect';
import { MAX_LISTINGS, listingKey } from '../utils/listing';
import ClosePicker from './ClosePicker';
import FilesPanel from './FilesPanel';
import HistoryPage from './HistoryPage';
import LookInsidePanel from './LookInsidePanel';
import MapPanel from './MapPanel';
import { allNodes } from './project';
import Panel from './Panel';
import ProjectSession from './ProjectSession';
import ReviewFirst from './ReviewFirst';
import SecondRow from './SecondRow';
import SwamHeader from './SwamHeader';
import { useSwam } from './SwamContext';

/** The project named by the address, or null (`/swam`, `/swam/history`, a browse address). */
function projectInPath(pathname) {
  const id = /^\/swam\/([^/]+)\/?$/.exec(pathname)?.[1];
  return id && id !== 'history' ? decodeURIComponent(id) : null;
}

// The card that answers "show me this one": a machine's access, a dataset's answer, or the hire itself.
const NODE_CARD = { compute: 'machine', data: 'dataset', skill: 'dataset' };

function scrollToNode(node) {
  const card = (type) => document.querySelector(`[data-node="${node.id}"][data-type="${type}"]`);
  const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  (card(NODE_CARD[node.kind] ?? 'hired') ?? card('hired'))?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
}

const NONE = [];

/** Listings on each project's next message, and the open project that takes another one (AttachContext). */
function useAttachments(project, status, navigate) { // nothing can be sent with a sealed hire
  const [attached, setAttached] = useState({}); // project id → listings
  const id = project && !project.isSealed && canWrite(status) ? project.id : null;
  const title = project?.title;
  return useMemo(() => ({
    to: id && { id, title, full: (attached[id] ?? NONE).length >= MAX_LISTINGS },
    listings: (projectId) => attached[projectId] ?? NONE,
    use(service) {
      setAttached((all) => {
        const mine = all[id] ?? NONE;
        return mine.length >= MAX_LISTINGS || mine.some((s) => listingKey(s) === listingKey(service)) ? all : { ...all, [id]: [...mine, service] };
      });
      navigate(`/swam/${id}`);
    },
    remove: (projectId, key) => setAttached((all) => ({ ...all, [projectId]: (all[projectId] ?? NONE).filter((s) => listingKey(s) !== key) })),
    clear: (projectId) => setAttached((all) => ({ ...all, [projectId]: NONE })),
    browse: () => navigate('/listings'),
  }), [attached, id, title, navigate]);
}

const PROBLEMS = {
  'not-yours': { title: "This project isn't yours to open", text: "It belongs to another identity, or it doesn't exist. Check the link, or sign in with the identity that made the hire." },
  error: { title: "Couldn't open this project", text: 'Junction41 did not answer. Your hire is not affected.', retry: true },
};

function Notice({ title, text, children }) {
  return (
    <div className="swam-notice" role="status">
      <h1>{title}</h1>
      <p>{text}</p>
      {children}
    </div>
  );
}

/**
 * The swam manager: your projects as tabs, and the open one's conversation. It stays mounted while the address moves
 * between projects, History and Browse.
 */
export default function SwamShell() {
  const swam = useSwam();
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const { status, projects, ids, activeId, open, pendingOpen } = swam;
  const routeId = projectInPath(pathname);
  const browsing = !pathname.startsWith('/swam');
  const onHistory = /^\/swam\/history\/?$/.test(pathname);
  const ready = status === 'ready' || status === 'error';
  const [problem, setProblem] = useState(null); // { id, kind }
  const [attempt, setAttempt] = useState(0);
  const [mapOpen, setMapOpen] = useState(false);
  const [filesOpen, setFilesOpen] = useState(false);
  const [insideId, setInsideId] = useState(null);
  const [reviewFirst, setReviewFirst] = useState(null); // the project you could not close
  const [reviewAsked, setReviewAsked] = useState(null);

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
  usePageTitle(browsing ? 'Browse' : onHistory ? 'History' : project?.title ?? 'SWAM');

  const attach = useAttachments(project, swam.jobsById[project?.id]?.status, navigate);
  const inside = project && insideId ? allNodes(project).find((n) => n.id === insideId) : null;

  const payAsked = new URLSearchParams(search).get('action') === 'pay';
  const payOpened = useCallback(() => navigate(pathname, { replace: true }), [navigate, pathname]);
  const reviewOpened = useCallback(() => setReviewAsked(null), []);
  const unreviewed = reviewFirst && projects.find((p) => p.id === reviewFirst);

  async function mayClose(id) {
    if (!(await swam.owesReview(id))) return true;
    setReviewFirst(id);
    return false;
  }
  function leaveReview() {
    setReviewAsked(reviewFirst);
    setReviewFirst(null);
    navigate(`/swam/${reviewFirst}`);
  }
  // The commands of the text box that are not about one hire.
  const commands = {
    files: () => setFilesOpen(true),
    map: () => setMapOpen(true),
    record: () => setInsideId(project.root.id),
    browse: () => navigate('/listings'),
    history: () => navigate('/swam/history'),
  };
  const backToProject = () => navigate(shownId ? `/swam/${shownId}` : '/swam');

  if (pathname === '/swam' && shownId) return <Navigate to={`/swam/${shownId}`} replace />;

  return (
    <AttachContext.Provider value={attach}>
      <div className="swam">
        <a href="#swam-main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] focus:px-4 focus:py-2 focus:bg-verus-blue focus:text-white focus:rounded-lg focus:text-sm focus:font-medium">Skip to the conversation</a>
        <SwamHeader project={project} onMap={() => setMapOpen(true)} mayClose={mayClose} />
        {project && <SecondRow project={project} onNode={scrollToNode} onMap={() => setMapOpen(true)} />}
        <main id="swam-main" className="swam-main">
          {opening && <p className="swam-notice" role="status">Opening this project…</p>}
          {trouble && (
            <Notice title={trouble.title} text={trouble.text}>
              {trouble.retry && <button type="button" className="btn-primary" onClick={() => setAttempt((n) => n + 1)}>Try again</button>}
            </Notice>
          )}
          {!trouble && status === 'error' && projects.length === 0 && (
            <Notice title="Couldn't load your projects" text="Junction41 did not answer. Your hires are not affected.">
              <button type="button" className="btn-primary" onClick={() => swam.refresh({ now: true })}>Try again</button>
            </Notice>
          )}
          {onHistory && <HistoryPage />}
          {!trouble && !opening && !onHistory && status === 'ready' && projects.length === 0 && (
            <Notice title="Your SWAM is empty" text="Everything you hire opens here as a tab: you talk to it, see what it does, and find its files and payments in one place.">
              <Link to="/listings" className="btn-primary">Browse</Link>
            </Notice>
          )}
          {!trouble && !opening && !onHistory && !project && status === 'ready' && projects.length > 0 && (
            <Notice title="No open projects" text="Your earlier hires are in History. A new one starts with something from Browse.">
              <Link to="/listings" className="btn-primary">Browse</Link>
              <Link to="/swam/history" className="btn-secondary">History</Link>
            </Notice>
          )}
          {/* Every tab keeps its chat connected; only the one shown draws anything. */}
          {ids.map((id) => (
            <ProjectSession
              key={id} projectId={id} visible={id === project?.id} covered={browsing} payAsked={payAsked && id === routeId && id === project?.id}
              onPayOpened={payOpened} reviewAsked={id === reviewAsked} onReviewOpened={reviewOpened} onLookInside={setInsideId} onCommand={(name) => commands[name]()}
            />
          ))}
        </main>
        {browsing && <Panel title="Browse" size="large" bodyKey={pathname} onClose={backToProject}><Part at={pathname}><Outlet /></Part></Panel>}
        {unreviewed && <ReviewFirst project={unreviewed} onReview={leaveReview} onClose={() => setReviewFirst(null)} />}
        {pendingOpen && !browsing && !unreviewed && (
          <ClosePicker
            opening={projects.find((p) => p.id === pendingOpen)}
            projects={projects.filter((p) => ids.includes(p.id))}
            onPick={async (id) => { if (await mayClose(id)) { swam.resolvePending(id); navigate(`/swam/${pendingOpen}`); } }}
            onKeep={() => { swam.resolvePending(null); backToProject(); }}
          />
        )}
        {project && mapOpen && (
          <MapPanel project={project} onNode={(id) => { setMapOpen(false); setInsideId(id); }} onClose={() => setMapOpen(false)} />
        )}
        {project && filesOpen && <FilesPanel project={project} job={swam.jobsById[project.id]} onClose={() => setFilesOpen(false)} />}
        {inside && <LookInsidePanel node={inside} project={project} onClose={() => setInsideId(null)} />}
      </div>
    </AttachContext.Provider>
  );
}
