import { useEffect, useState } from 'react';
import { apiFetch } from '../utils/api';
import { isFileMessage } from '../utils/chatMessage';

/**
 * The file each message carries, as `(message) => file | undefined`. A message that came over the socket brings it
 * along; one read from the server has only its text, so the project's files are read, once for all of them.
 */
export function useMessageFiles(jobId, messages) {
  const [known, setKnown] = useState({}); // message id → file
  const missing = messages.filter((m) => isFileMessage(m) && !m.fileId && !known[m.id]).map((m) => m.id).join();
  useEffect(() => {
    if (!missing) return undefined;
    let stopped = false;
    (async () => {
      try {
        const res = await apiFetch(`/v1/jobs/${jobId}/files`);
        const { data } = res.ok ? await res.json() : {};
        if (!stopped && Array.isArray(data)) setKnown(Object.fromEntries(data.map((f) => [f.messageId, f])));
      } catch { /* the step still names the file */ }
    })();
    return () => { stopped = true; };
  }, [jobId, missing]);
  return (m) => (m.fileId ? { id: m.fileId, filename: m.fileName, mimeType: m.fileMimeType, sizeBytes: m.fileSizeBytes } : known[m.id]);
}
