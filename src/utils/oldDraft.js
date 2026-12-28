const DRAFT = 'hire-draft';

/** What this website kept of an order while it was typed, readable for everybody at this computer: that of a sovagent's work goes, once, when the site starts. */
export function dropOldDraft() {
  try {
    const draft = sessionStorage.getItem(DRAFT);
    if (draft && !JSON.parse(draft).serviceType) sessionStorage.removeItem(DRAFT);
  } catch {
    sessionStorage.removeItem(DRAFT);
  }
}
