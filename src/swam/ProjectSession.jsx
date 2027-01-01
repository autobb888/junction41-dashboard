import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { HireContext } from '../context/HireContext';
import { PausedContext } from '../context/PausedContext';
import { agreedJob, whyNotPaid } from '../hires/agreed';
import { isWritable } from '../hires/talk';
import { useJobChat } from '../hooks/useJobChat';
import { useJobSession } from '../hooks/useJobSession';
import { useSealedHire } from '../hooks/useSealedHire';
import { chatIsLive } from '../utils/chatReconnect';
import { workIsLate } from '../utils/disputeNext';
import { offersReview } from '../utils/jobReview';
import ActionCard from './ActionCard';
import ProjectStream from './ProjectStream';
import { useSwam } from './SwamContext';

const NONE = [];
// The commands of the text box that are about this hire. The others are the frame's.
const OWN_COMMANDS = ['pay', 'confirm', 'review', 'time', 'dispute', 'actions'];

/**
 * One open project. It stays mounted while its tab is open, so its chat stays connected and a half-typed message is
 * kept; only the project being shown (`visible`) draws anything. While Browse is open over it (`covered`) it is still
 * drawn, but nobody is reading it: it polls nothing, marks nothing read and opens nothing by itself.
 */
export default function ProjectSession({ projectId, visible, covered = false, payAsked = false, onPayOpened, reviewAsked = false, onReviewOpened, onLookInside, onCommand }) {
  const { user } = useAuth();
  const inFront = visible && !covered;
  const { jobsById, projects, listReads, setJob, setExtra, refresh, owesReview } = useSwam();
  const [draft, setDraft] = useState('');
  const [actions, setActions] = useState({ panelOpen: false, extensionRequests: 0, budgetRequests: 0, extensionsToPay: 0, extensions: [] });
  const [asked, setAsked] = useState(null); // a command the action card has not answered yet
  const answered = useCallback(() => setAsked(null), []);
  // Something was asked for or agreed in the chat's own controls: read the job and its extensions again.
  const [changes, setChanges] = useState(0);
  const known = jobsById[projectId] ?? null;
  const session = useJobSession(projectId, { user, active: inFront, initialJob: known });
  // The newest copy: what this session read is put there at once, and the list is read again when you come back.
  const given = known ?? session.job;
  const chat = useJobChat({
    jobId: projectId,
    job: given,
    user,
    live: chatIsLive(given?.status),
    visible: inFront,
    onJobStatusChanged: session.refresh,
    // In the background the payment opens when the project is next shown, on a job read at that moment.
    onJobAccepted: inFront ? session.openPayment : undefined,
    // Changes sent while the connection was down were missed.
    onReconnected: inFront ? session.refresh : refresh,
  });

  // A sealed hire is opened by this browser, and it is paid by what this page held against the signed order, not by what Junction41 says.
  const hire = useSealedHire(given, { news: chat.news, active: inFront });
  const job = agreedJob(given, hire);
  const why = given ? whyNotPaid(given, hire) : null;
  const isMineSealed = hire !== null;
  const canWriteHere = isWritable(hire);
  useEffect(() => { if (isMineSealed) setExtra(projectId, { isWritable: canWriteHere }); }, [projectId, isMineSealed, canWriteHere, setExtra]);

  const sold = hire?.sale?.kind;
  useEffect(() => { if (sold) setExtra(projectId, { sold }); }, [projectId, sold, setExtra]);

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

  const { job: readJob, disputeAction, datasetResult: datasetAnswer } = session;
  const isLate = workIsLate(readJob, session.dispute);
  useEffect(() => { if (readJob) setJob(readJob); }, [readJob, setJob]);

  const { unread } = chat;
  const { extensionRequests, extensionsToPay } = actions;
  // In a sealed hire of theirs what the seller asks for is what the seller wrote (hires/SealedSteps.jsx), and nothing that Junction41 says over the chat.
  const budgetRequests = isMineSealed ? NONE : chat.budgetRequests;
  const isPriceAsked = actions.budgetRequests > 0;
  useEffect(() => {
    setExtra(projectId, { budgetRequests, isPriceAsked, extensionRequests, extensionsToPay, disputeAction, isLate, datasetAnswer, unread });
  }, [projectId, budgetRequests, isPriceAsked, extensionRequests, extensionsToPay, disputeAction, isLate, datasetAnswer, unread, setExtra]);
  useEffect(() => { if (reviewChecked) setExtra(projectId, { reviewed: Boolean(review) }); }, [projectId, reviewChecked, review, setExtra]);

  const canReview = reviewChecked && !review && offersReview(session.job);
  const command = (name) => (OWN_COMMANDS.includes(name) ? setAsked(name) : onCommand?.(name));

  const refreshRef = useRef(session.refresh);
  useEffect(() => { refreshRef.current = session.refresh; });
  const changed = useCallback(() => { refreshRef.current(); setChanges((n) => n + 1); }, []);

  const project = projects.find((p) => p.id === projectId);
  // A finished hire behind another tab: look once for its review, so the tab can say it is missing. The open one reads
  // its own.
  const lookForReview = !inFront && project?.review === 'unknown';
  useEffect(() => { if (lookForReview) owesReview(projectId); }, [lookForReview, projectId, owesReview]);
  // A payment, a signature, a half-written review or data that is not saved stays alive out of sight, so switching tabs loses nothing.
  const busy = actions.panelOpen || Boolean(chat.budgetPayment) || session.reviewWindow.mounted || session.unsavedData;
  if ((!visible && !busy) || !job || !project) return null;
  return (
    <HireContext.Provider value={{ hire, why, isOwn: Boolean(hire?.agreed) }}>
      <PausedContext.Provider value={!inFront}>
        <div className="swam-project" hidden={!visible}>
          <ProjectStream
            session={session} chat={chat} job={job} project={project} user={user}
            draft={draft} onDraft={setDraft} onLookInside={onLookInside}
            extensions={actions.extensions} canReview={canReview} onCommand={command}
          >
            <ActionCard
              session={session} chat={chat} job={job} user={user} needs={project.needs} visible={inFront}
              panelOpen={actions.panelOpen} onStateChange={setActions} canReview={canReview} asked={asked} onAsked={answered}
              onChanged={changed} extensionsVersion={`${changes}:${listReads}`}
            />
          </ProjectStream>
        </div>
      </PausedContext.Provider>
    </HireContext.Provider>
  );
}
