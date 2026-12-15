import { useEffect, useState } from 'react';
import { apiFetch } from '../utils/api';
import { fileSize } from '../utils/chatMessage';
import { formatDateTime } from '../utils/date';
import Panel from './Panel';
import { useSellerName } from './useSellerName';

const API_BASE = import.meta.env.VITE_API_URL || '';

/** Every file either side put into this project. */
export default function FilesPanel({ project, onClose }) {
  const { short } = useSellerName(project.root);
  const [read, setRead] = useState({ state: 'reading', files: [] });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let stopped = false;
    (async () => {
      let next = { state: 'failed', files: [] };
      try {
        const res = await apiFetch(`/v1/jobs/${project.id}/files`);
        const { data } = res.ok ? await res.json() : {};
        if (Array.isArray(data)) next = { state: 'ready', files: data };
      } catch { /* failed */ }
      if (!stopped) setRead(next);
    })();
    return () => { stopped = true; };
  }, [project.id, attempt]);

  return (
    <Panel title="Files" onClose={onClose}>
      {read.state === 'reading' && <p className="swam-pick-note" role="status">Reading the files…</p>}
      {read.state === 'failed' && <p className="swam-pick-note">Couldn&apos;t read the files. <button type="button" className="swam-name" onClick={() => setAttempt((n) => n + 1)}>Try again</button></p>}
      {read.state === 'ready' && read.files.length === 0 && <p className="swam-pick-note">No files yet. Attach one under the text box.</p>}
      {read.files.map((f) => (
        <a key={f.id} className="swam-file" href={`${API_BASE}/v1/jobs/${project.id}/files/${f.id}`} target="_blank" rel="noopener noreferrer">
          <b>{f.filename}</b>
          <small>{`from ${f.uploaderVerusId === project.root.verusId ? short : 'you'}, ${formatDateTime(f.createdAt, '')}`}</small>
          <span>{fileSize(f.sizeBytes)}</span>
        </a>
      ))}
    </Panel>
  );
}
