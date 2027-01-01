import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../utils/api';
import { readSoon } from '../utils/said';
import { projectFromJob, runsUntil } from './project';
import { useSold } from './useSold';
import { browserStorage, closeTab, loadTabs, nextActive, openTab, saveTabs, syncTabs } from './tabs';

const SwamContext = createContext(null);
const REFRESH_GAP_MS = 10_000;
const LONGEST_WAIT_MS = 2 ** 31 - 1; // a timer of a browser goes off at once for anything longer

const blank = (me) => ({
  me, status: 'idle', jobs: [], listReads: 0, extras: {}, activeId: null, pendingOpen: null,
  tabs: me ? loadTabs(me, browserStorage()) : { opened: [], closed: [] },
});

const projectsOf = (s) => s.jobs.map((j) => projectFromJob(j, s.extras[j.id]));
/** A row of the list, with what was read of the same hire before and a list leaves out: the text of the listing that it was made with, which never changes. */
const withText = (row, jobs) => {
  const known = jobs.find((j) => j.id === row.id)?.terms;
  return known?.text && row.terms && row.terms.text === undefined && row.terms.sha256 === known.sha256 ? { ...row, terms: known } : row;
};
const withJob = (jobs, job) => (jobs.some((j) => j.id === job.id) ? jobs.map((j) => (j.id === job.id ? job : j)) : [job, ...jobs]);

/** Counts up when the next of the rented computers in `jobs` has run out: what its hire waits on changes then, and nobody has to read it again for that. */
function useRunOut(jobs) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    const now = Date.now();
    const next = Math.min(...jobs.map(runsUntil).filter((end) => end > now));
    if (next === Infinity) return undefined;
    const timer = setTimeout(() => setCount((n) => n + 1), Math.min(next - now, LONGEST_WAIT_MS));
    return () => clearTimeout(timer);
  }, [jobs, count]);
  return count;
}

/** The state with `id` opened as a tab, or waiting for you to close one when there are ten. */
function opened(s, id) {
  const { tabs, ids } = syncTabs(projectsOf(s), s.tabs);
  const r = openTab(tabs, id, ids);
  return r.full ? { ...s, tabs, pendingOpen: id } : { ...s, tabs: r.tabs, activeId: id, pendingOpen: null };
}

/** Everything that changes the state. Made once: `latest` always holds the newest state, for late answers and for two
 *  changes in one event. */
function swamActions(initial, setStored) {
  let latest = initial;
  const sync = (state) => { latest = state; };
  // When each project was last read on its own, and when the list was last asked for.
  const touched = new Map();
  let loadedAt = 0;

  function commit(change) {
    const next = change(latest);
    if (next === latest) return;
    latest = next;
    setStored(next);
  }

  /** `isAsked`: by a person, who then sees that it is being read. Otherwise the page stays as it is: with what is open and written on it. */
  async function load(isAsked) {
    const startedAt = Date.now();
    const forMe = latest.me;
    loadedAt = startedAt;
    commit((s) => (s.status === 'ready' || (s.status === 'error' && !isAsked) ? s : { ...s, status: 'loading' }));
    const { data: rows } = await readSoon((within) => apiFetch('/v1/me/jobs?role=buyer&limit=100', within));
    if (latest.me !== forMe) return;
    if (!Array.isArray(rows)) {
      commit((s) => (s.status === 'ready' ? s : { ...s, status: 'error' }));
      return;
    }
    // A project read on its own since this list was asked for is newer than its row here.
    const newer = (id) => (touched.get(id) ?? 0) > startedAt;
    commit((s) => ({
      ...s,
      status: 'ready',
      listReads: s.listReads + 1,
      jobs: rows.reduce((jobs, row) => (newer(row.id) && jobs.some((j) => j.id === row.id) ? jobs : withJob(jobs, withText(row, jobs))), s.jobs),
    }));
  }

  function ensureLoaded() {
    if (latest.me && latest.status === 'idle') load(true);
  }

  /** Read the list again, at most once in ten seconds. `now` is for a person pressing "Try again". */
  function refresh({ now = false } = {}) {
    if (!latest.me || latest.status === 'idle') return;
    if (now || Date.now() - loadedAt >= REFRESH_GAP_MS) load(now);
  }

  function setJob(job) {
    touched.set(job.id, Date.now());
    commit((s) => (s.jobs.some((j) => j.id === job.id) ? { ...s, jobs: withJob(s.jobs, job) } : s));
  }

  async function open(id) {
    const forMe = latest.me;
    if (!latest.jobs.some((j) => j.id === id)) {
      const { data: job, error } = await readSoon((within) => apiFetch(`/v1/jobs/${encodeURIComponent(id)}`, within));
      if (latest.me !== forMe) return 'error';
      if (error) return error.status === 403 || error.status === 404 ? 'not-yours' : 'error';
      // Someone else's job comes back without its buyer.
      if (job.buyerVerusId !== forMe) return 'not-yours';
      touched.set(id, Date.now());
      commit((s) => ({ ...s, jobs: withJob(s.jobs, job) }));
    }
    commit((s) => opened(s, id));
    return latest.pendingOpen === id ? 'full' : 'open';
  }

  /** Do you still owe this hire a review? Then its tab stays. One not looked for yet is looked for now; if that cannot
   *  be read the answer is no, because a tab must not be stuck on a server that does not answer. */
  async function owesReview(id) {
    const project = projectsOf(latest).find((p) => p.id === id);
    if (project?.review !== 'unknown') return project?.review === 'pending';
    const { data, error } = await readSoon((within) => apiFetch(`/v1/reviews/job/${project.root.record.jobHash}`, within));
    // An answer without a review in it, or a 404: there is none. Anything else says nothing.
    const reviewed = data ? [data].flat().some(Boolean) : [200, 404].includes(error.status) ? false : undefined;
    if (reviewed !== undefined) setExtra(id, { reviewed });
    return reviewed === false;
  }

  /** Close a tab. Returns the tab to show next, or null when none is left. */
  function close(id) {
    const s = latest;
    const projects = projectsOf(s);
    const { tabs, ids } = syncTabs(projects, s.tabs);
    const project = projects.find((p) => p.id === id);
    if (!project) return s.activeId;
    const next = s.activeId === id ? nextActive(ids, id) : s.activeId;
    commit((prev) => ({ ...prev, tabs: closeTab(tabs, project), activeId: next }));
    return next;
  }

  /** A job that was just made. One of which only the number is known is read by its page, as any address is. */
  function hired(job) {
    if (!job.status) return 'unread';
    touched.set(job.id, Date.now());
    commit((s) => opened({ ...s, jobs: withJob(s.jobs, job) }, job.id));
    return latest.pendingOpen === job.id ? 'full' : 'open';
  }

  /** Answer "which one to close?": an id to close, or null to keep all ten. */
  function resolvePending(closeId) {
    const id = latest.pendingOpen;
    if (!id) return;
    if (closeId) {
      close(closeId);
      commit((s) => opened(s, id));
    } else {
      // Kept out on purpose, so it does not take the next free place by itself. It stays in History.
      const project = projectsOf(latest).find((p) => p.id === id);
      commit((s) => ({ ...s, pendingOpen: null, tabs: project ? closeTab(s.tabs, project) : s.tabs }));
    }
  }

  function setExtra(id, extra) {
    commit((s) => {
      const next = { ...s.extras[id], ...extra };
      return JSON.stringify(next) === JSON.stringify(s.extras[id]) ? s : { ...s, extras: { ...s.extras, [id]: next } };
    });
  }

  return { sync, commit, ensureLoaded, refresh, open, close, owesReview, hired, setJob, setExtra, resolvePending };
}

/**
 * Your projects (every hire you made, newest 100 plus any older one you opened) and which of them are tabs. It sits
 * above the routes, so it survives moving around the site. Nothing is fetched until the swam manager asks.
 */
export function SwamProvider({ children }) {
  const { user } = useAuth();
  const me = user?.verusId ?? null;
  const [stored, setStored] = useState(() => blank(me));
  const fresh = useMemo(() => blank(me), [me]);
  // Another identity signed in: none of the previous one's projects may show, not even for a frame.
  const state = stored.me === me ? stored : fresh;

  const [actions] = useState(() => swamActions(state, setStored));
  const { sync: syncActions, commit, refresh } = actions;
  // In the layout phase: the effects of everything inside this provider run before its own, and they call these actions.
  useLayoutEffect(() => { syncActions(state); });

  useEffect(() => {
    const back = () => refresh();
    const shown = () => { if (document.visibilityState === 'visible') refresh(); };
    window.addEventListener('focus', back);
    globalThis.document?.addEventListener('visibilitychange', shown);
    return () => {
      window.removeEventListener('focus', back);
      globalThis.document?.removeEventListener('visibilitychange', shown);
    };
  }, [refresh]);

  const { jobs, extras } = state;
  const ranOut = useRunOut(jobs);
  const sold = useSold(jobs);
  const projects = useMemo(
    () => jobs.map((j) => projectFromJob(j, { sold: sold[j.id], ...extras[j.id] })).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))),
    [jobs, extras, ranOut, sold], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const jobsById = useMemo(() => Object.fromEntries(jobs.map((j) => [j.id, j])), [jobs]);
  const sync = useMemo(() => syncTabs(projects, state.tabs), [projects, state.tabs]);

  // A project that got a tab keeps it once it finishes, so what is shown is written back, then saved.
  useEffect(() => {
    if (!me || state.status !== 'ready' || jobs.length === 0) return;
    if (JSON.stringify(sync.tabs) === JSON.stringify(state.tabs)) saveTabs(me, state.tabs, browserStorage());
    // From the newest state, not from what was drawn: a project opened since then would lose its tab again.
    else commit((s) => (s.me === me ? { ...s, tabs: syncTabs(projectsOf(s), s.tabs).tabs } : s));
  }, [me, state.status, state.tabs, sync, jobs.length, commit]);

  const value = {
    status: state.status, projects, jobsById, ids: sync.ids, hidden: sync.hidden,
    activeId: state.activeId, pendingOpen: state.pendingOpen, extras, listReads: state.listReads,
    ensureLoaded: actions.ensureLoaded, refresh, open: actions.open, close: actions.close, owesReview: actions.owesReview, hired: actions.hired,
    setJob: actions.setJob, setExtra: actions.setExtra, resolvePending: actions.resolvePending,
  };
  return <SwamContext.Provider value={value}>{children}</SwamContext.Provider>;
}

export function useSwam() {
  return useContext(SwamContext);
}
