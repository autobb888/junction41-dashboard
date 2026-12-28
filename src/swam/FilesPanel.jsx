import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import SaveFile from '../components/hires/SaveFile';
import { SealedLines } from '../components/SealedContents';
import { filesOf } from '../hires/talk';
import { useSealedHire } from '../hooks/useSealedHire';
import { useSealedContents } from '../hooks/useSealedContents';
import { apiFetch } from '../utils/api';
import { fileSize } from '../utils/chatMessage';
import { formatDateTime } from '../utils/date';
import { TEXTS_REMOVED } from '../utils/textsRemoved';
import Panel from './Panel';
import { useSellerName } from './useSellerName';
import WarningBadge from '../components/WarningBadge';

const API_BASE = import.meta.env.VITE_API_URL || '';

/** Of a sealed hire: its files with their names where it is open in this browser, and else only which there are. */
function SealedFilesPanel(props) {
  const hire = useSealedHire(props.job);
  if (hire?.is === 'looking') return <Panel title="Files" onClose={props.onClose}><p className="swam-pick-note" role="status">Reading the files…</p></Panel>;
  return hire?.is === 'open' ? <OpenedFilesPanel hire={hire} onClose={props.onClose} /> : <LockedFilesPanel {...props} isByProgram={hire?.byProgram !== false} />;
}

function OpenedFilesPanel({ hire, onClose }) {
  const files = filesOf(hire.items);
  return (
    <Panel title="Files" onClose={onClose}>
      {files.length === 0 && <p className="swam-pick-note">No files yet. Attach one under the text box.</p>}
      {files.map((file) => (
        <div key={`${file.place.no}-${file.place.i}`} className="hire-file-row">
          <SaveFile file={file} openFile={hire.openFile} />
          <small>{`from ${file.isMine ? 'you' : 'the seller'}, ${formatDateTime(file.at, '')}`}</small>
        </div>
      ))}
    </Panel>
  );
}

function LockedFilesPanel({ job, onClose, isByProgram }) {
  const { user } = useAuth();
  const { files, isRead, hasFailed, readAgain } = useSealedContents(job, { texts: false });
  if (job.textsRemovedAt) return <Panel title="Files" onClose={onClose}><p className="swam-pick-note">{TEXTS_REMOVED}</p></Panel>;
  return (
    <Panel title="Files" onClose={onClose}>
      {!isRead && !hasFailed && <p className="swam-pick-note" role="status">Reading the files…</p>}
      {hasFailed && <p className="swam-pick-note">Couldn&apos;t read the files. <button type="button" className="swam-name" onClick={readAgain}>Try again</button></p>}
      {isRead && <p className="swam-pick-note">{files.length > 0 ? `These files are sealed, and so are their names. ${isByProgram ? 'The program that made this hire opens them.' : 'Open this hire first, then they are here.'}` : 'No files yet.'}</p>}
      {files.length > 0 && <ol className="sealed-list"><SealedLines lines={files} job={job} me={user?.verusId} /></ol>}
    </Panel>
  );
}

/** Every file either side put into this project. */
export default function FilesPanel(props) {
  return props.project.isSealed ? <SealedFilesPanel {...props} /> : <OpenFilesPanel {...props} />;
}

function OpenFilesPanel({ project, onClose }) {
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
          <small>{f.uploaderVerusId === project.root.verusId ? <>{`from ${short}`}<WarningBadge account={project.root.verusId} name={short} /></> : 'from you'}{`, ${formatDateTime(f.createdAt, '')}`}</small>
          <span>{fileSize(f.sizeBytes)}</span>
        </a>
      ))}
    </Panel>
  );
}
