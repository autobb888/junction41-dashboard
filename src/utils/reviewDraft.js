/**
 * The stars and words of a review that was signed and couldn't be saved, so that nobody types them again, also after a reload of this tab. They can outlive the
 * session, so they say whose they are; signing out takes them (oldDraft.js).
 */
export const REVIEW_DRAFT = 'review-draft:';

export function keepReview(jobId, buyer, { rating, words }) {
  try { sessionStorage.setItem(REVIEW_DRAFT + jobId, JSON.stringify({ buyer, rating, words })); } catch { /* a full or closed store: the page still has them */ }
}

/** { rating, words }, or null. */
export function keptReview(jobId, buyer) {
  try {
    const { buyer: whose, rating, words } = JSON.parse(sessionStorage.getItem(REVIEW_DRAFT + jobId));
    return buyer && whose === buyer && [1, 2, 3, 4, 5].includes(rating) && typeof words === 'string' ? { rating, words } : null;
  } catch { return null; }
}

export function dropReview(jobId) {
  try { sessionStorage.removeItem(REVIEW_DRAFT + jobId); } catch { /* nothing is kept there */ }
}
