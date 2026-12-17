import { fetchBody, PRESS_LIMIT_MS } from './fetchWithin.js';

export const DISPUTE_UNREAD = "This dispute can't be read right now. Try again.";

/** The dispute of a job, or null when it can't be read. Its window doesn't open without it: it would offer to file another one. */
export const fetchDispute = (jobId) => fetchBody(`/v1/jobs/${jobId}/dispute`, { ms: PRESS_LIMIT_MS }).then(({ dispute }) => dispute ?? null, () => null);
