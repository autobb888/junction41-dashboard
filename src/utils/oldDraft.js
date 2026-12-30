import { REVIEW_DRAFT } from './reviewDraft.js';

const DRAFT = 'hire-draft';

/** All that somebody typed here and that this tab keeps. */
export const dropDraft = () => Object.keys(sessionStorage).filter((name) => name === DRAFT || name.startsWith(REVIEW_DRAFT)).forEach((name) => sessionStorage.removeItem(name));

/** What this website kept of an order while it was typed, readable for everybody at this computer: that of a sovagent's work goes, once, when the site starts. */
export function dropOldDraft() {
  try {
    const draft = sessionStorage.getItem(DRAFT);
    if (draft && !JSON.parse(draft).serviceType) sessionStorage.removeItem(DRAFT);
  } catch {
    sessionStorage.removeItem(DRAFT);
  }
}
