// What a chat message is, for the two places that draw one: the job page and the swam manager.
const UPLOADED = /^📎 Uploaded file:\s*/u;

/** A file arrives as a message with this text; what the file is may come with it, or is read from the job's files. */
export const isFileMessage = (msg) => UPLOADED.test(msg.content ?? '');
export const uploadedName = (msg) => msg.content.replace(UPLOADED, '').trim();

export function fileSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  return bytes < 1048576 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1048576).toFixed(1)} MB`;
}

/** More than this may stop halfway on a phone when it is opened as an order: a tab there gets little memory. */
export const isMuchForPhone = (bytes) => bytes > 50_000_000;

/** Only the block tier counts as flagged: a message that is shown was allowed through. */
export const isFlagged = (msg) => msg.safetyScore != null && msg.safetyScore >= 0.7;

/** Why SovGuard flagged it, in words: { what, flags }. */
export function flaggedFor(msg) {
  const detail = msg.safetyDetail;
  return {
    what: detail?.classification?.replace(/_/g, ' ') ?? '',
    flags: (detail?.flags ?? []).map((f) => (typeof f === 'string' ? f.split(':')[0] : f.type)).join(', '),
  };
}
