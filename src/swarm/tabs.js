// Which projects are tabs (spec 2026-12-15 §9.3), and remembering them per identity in the browser.
//   opened: ids that have a tab (a project keeps it after finishing, until you close it)
//   closed: unfinished projects you closed, so they do not come back by themselves
// `storage` is always passed in. Reading or writing it never throws: blocked or corrupt storage means default tabs.

export const MAX_TABS = 10;
const PREFIX = 'j41.swarm.tabs.v1:';

/** The project has ended. Disputed and needs-you projects have not. */
export const isDone = (project) => project.state === 'finished' || project.state === 'cancelled';

/** The browser's storage, or undefined where it is blocked (reading the property itself can throw). */
export function browserStorage() {
  try { return window.localStorage; } catch { return undefined; }
}

const ids = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);

export function loadTabs(verusId, storage) {
  try {
    const saved = JSON.parse(storage.getItem(PREFIX + verusId));
    return { opened: ids(saved?.opened), closed: ids(saved?.closed) };
  } catch {
    return { opened: [], closed: [] };
  }
}

export function saveTabs(verusId, tabs, storage) {
  try {
    storage.setItem(PREFIX + verusId, JSON.stringify(tabs));
  } catch { /* the tabs are only not remembered */ }
}

/** Has any identity used the swarm manager in this browser? */
export function hasSavedTabs(storage) {
  try {
    for (let i = 0; i < storage.length; i++) if (storage.key(i)?.startsWith(PREFIX)) return true;
  } catch { /* blocked: the same as none */ }
  return false;
}

/**
 * The tabs to show for these projects. `tabs` comes back with every shown project in `opened`, so a project that
 * finishes keeps its tab. `hidden` holds the unfinished projects that did not fit. Saved ids missing from `projects`
 * are kept: the list holds only the newest hires.
 */
export function syncTabs(projects, tabs) {
  const byId = new Map(projects.map((p) => [p.id, p]));
  const closed = tabs.closed.filter((id) => !byId.has(id) || !isDone(byId.get(id)));
  const shown = tabs.opened.filter((id) => byId.has(id));
  const waiting = projects
    .filter((p) => !isDone(p) && !closed.includes(p.id) && !shown.includes(p.id))
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  const cut = Math.max(0, waiting.length - Math.max(0, MAX_TABS - shown.length));
  const added = waiting.slice(cut).map((p) => p.id);
  return {
    tabs: { opened: [...tabs.opened, ...added], closed },
    ids: [...shown, ...added],
    hidden: waiting.slice(0, cut).map((p) => p.id),
  };
}

/** Give a project a tab. `full`: there are ten already, and nothing changed. `shownIds` are the tabs on screen. */
export function openTab(tabs, id, shownIds) {
  if (shownIds.includes(id)) return { tabs, full: false };
  if (shownIds.length >= MAX_TABS) return { tabs, full: true };
  return {
    tabs: {
      opened: tabs.opened.includes(id) ? tabs.opened : [...tabs.opened, id],
      closed: tabs.closed.filter((x) => x !== id),
    },
    full: false,
  };
}

export function closeTab(tabs, project) {
  const closed = tabs.closed.filter((x) => x !== project.id);
  return { opened: tabs.opened.filter((x) => x !== project.id), closed: isDone(project) ? closed : [...closed, project.id] };
}

/** The tab to show once `closedId` is gone: the one after it, else the one before it. */
export function nextActive(shownIds, closedId) {
  const i = shownIds.indexOf(closedId);
  return shownIds[i + 1] ?? shownIds[i - 1] ?? null;
}
