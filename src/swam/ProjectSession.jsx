import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { PausedContext } from '../context/PausedContext';
import { useJobChat } from '../hooks/useJobChat';
import { useJobSession } from '../hooks/useJobSession';
import { chatIsLive } from '../utils/chatReconnect';
import ActionCard from './ActionCard';
import ProjectStream from './ProjectStream';
import { useSwam } from './SwamContext';

/**
 * One open project. It stays mounted while its tab is open, so its chat stays connected and a half-typed message is
 * kept; only the project being shown (`visible`) draws anything. While Browse is open over it (`covered`) it is still
 * drawn, but nobody is reading it: it polls nothing, marks nothing read and opens nothing by itself.
 */
export default function ProjectSession({ projectId, visible, covered = false, payAsked = false, onPayOpened, reviewAsked = false, onReviewOpened, onLookInside }) {
  const { user } = useAuth();
  const inFront = visible && !covered;
  const { jobsById, projects, listReads, setJob, setExtra, refresh, owesReview } = useSwam();
  const [draft, setDraft] = useState('');
  const [actions, setActions] = useState({ panelOpen: false, extensionRequests: 0, extensionsToPay: 0, extensions: [] });
  // Something was asked for or agreed in the chat's own controls: read the job and its extensions again.
  const [changes, setChanges] = useState(0);
  const known = jobsById[projectId] ?? null;
  const session = useJobSession(projectId, { user, active: inFront, initialJob: known });
  // The newest copy: what this session read is put there at once, and the list is read again when you come back.
  const job = known ?? session.job;
  const chat = useJobChat({
    jobId: projectId,
    job,
    user,
    live: chatIsLive(job?.status),
    visible: inFront,
    onJobStatusChanged: session.refresh,
    // In the background the payment opens when the project is next shown, on a job read at that moment.
    onJobAccepted: inFront ? session.openPayment : undefined,
    // Changes sent while the connection was down were missed.
    onReconnected: inFront ? session.refresh : refresh,
  });

  // A link that asks to pay (?action=pay). The panel itself waits for a fresh read of the job.
  const { openPayment } = session;
  useEffect(() => {
    if (!payAsked) return;
    openPayment();
    onPayOpened?.();
  }, [payAsked, openPayment, onPayOpened]);

  // You tried to close this project and chose to leave its review first.
  const { reviewChecked, review, reviewWindow } = session;
  useEffect(() => {
    if (!reviewAsked || !reviewChecked) return;
    reviewWindow.request();
    onReviewOpened?.();
  }, [reviewAsked, reviewChecked, reviewWindow, onReviewOpened]);

  const { job: readJob, disputeAction } = session;
  useEffect(() => { if (readJob) setJob(readJob); }, [readJob, setJob]);

  const { budgetRequests, unread } = chat;
  const { extensionRequests, extensionsToPay } = actions;
  useEffect(() => {
    setExtra(projectId, { budgetRequests, extensionRequests, extensionsToPay, disputeAction, unread });
  }, [projectId, budgetRequests, extensionRequests, extensionsToPay, disputeAction, unread, setExtra]);
  useEffect(() => { if (reviewChecked) setExtra(projectId, { reviewed: Boolean(review) }); }, [projectId, reviewChecked, review, setExtra]);

  const refreshRef = useRef(session.refresh);
  useEffect(() => { refreshRef.current = session.refresh; });
  const changed = useCallback(() => { refreshRef.current(); setChanges((n) => n + 1); }, []);

  const project = projects.find((p) => p.id === projectId);
  // A finished hire behind another tab: look once for its review, so the tab can say it is missing. The open one reads
  // its own.
  const lookForReview = !inFront && project?.review === 'unknown';
  useEffect(() => { if (lookForReview) owesReview(projectId); }, [lookForReview, projectId, owesReview]);
  // A payment, a signature or a half-written review under way stays alive out of sight, so switching tabs loses nothing.
  const busy = actions.panelOpen || Boolean(chat.budgetPayment) || session.reviewWindow.mounted;
  if ((!visible && !busy) || !job || !project) return null;
  return (
    <PausedContext.Provider value={!inFront}>
      <div className="swam-project" hidden={!visible}>
        <ProjectStream
          session={session} chat={chat} job={job} project={project} user={user}
          draft={draft} onDraft={setDraft} onLookInside={onLookInside}
          extensions={actions.extensions} onChanged={changed}
        >
          <ActionCard
            session={session} chat={chat} job={job} user={user} needs={project.needs} visible={inFront}
            panelOpen={actions.panelOpen} onStateChange={setActions}
            onChanged={changed} extensionsVersion={`${changes}:${listReads}`}
          />
        </ProjectStream>
      </div>
    </PausedContext.Provider>
  );
}
