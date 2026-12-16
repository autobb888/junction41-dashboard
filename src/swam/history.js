// History is one list in groups (spec 2026-12-15 §14.5): what waits on you, what is running, then the rest by month.
import { parseDate } from '../utils/date.js';
import { KIND_LABELS, waitsOnYou } from './project.js';
import { isDone } from './tabs.js';

const UNDATED = 'Earlier';
const monthOf = (project) => parseDate(project.createdAt)?.toLocaleDateString([], { month: 'long', year: 'numeric' }) ?? UNDATED;

/** [{ title, projects }], in the order they are shown. `projects` is newest first, and stays so inside a group. */
export function historyGroups(projects) {
  const waiting = projects.filter(waitsOnYou);
  const running = projects.filter((p) => !waitsOnYou(p) && !isDone(p));
  const groups = [{ title: 'Waiting on you', projects: waiting }, { title: 'Running', projects: running }];
  const months = new Map();
  for (const p of projects) {
    if (waitsOnYou(p) || !isDone(p)) continue;
    const title = monthOf(p);
    if (!months.has(title)) months.set(title, []);
    months.get(title).push(p);
  }
  const undated = months.get(UNDATED);
  months.delete(UNDATED);
  for (const [title, done] of months) groups.push({ title, projects: done });
  if (undated) groups.push({ title: UNDATED, projects: undated });
  return groups.filter((g) => g.projects.length > 0);
}

/** The kinds among these projects, in a fixed order. */
export function kindsIn(projects) {
  const there = new Set(projects.map((p) => p.root.kind));
  return Object.keys(KIND_LABELS).filter((k) => there.has(k));
}
