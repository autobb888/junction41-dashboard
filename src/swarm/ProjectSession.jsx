import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useJobChat } from '../hooks/useJobChat';
import { useJobSession } from '../hooks/useJobSession';
import { chatIsLive } from '../utils/chatReconnect';
import ProjectStream from './ProjectStream';
import { useSwarm } from './SwarmContext';

/**
 * One open project. It stays mounted while its tab is open, so its chat stays connected and a half-typed message is
 * kept; only the project being shown (`visible`) draws anything or polls.
 */
export default function ProjectSession({ projectId, visible, onLookInside }) {
  const { user } = useAuth();
  const { jobsById, projects, setJob, setExtra, refresh } = useSwarm();
  const [draft, setDraft] = useState('');
  const known = jobsById[projectId] ?? null;
  const session = useJobSession(projectId, { user, active: visible, initialJob: known });
  // The newest copy: what this session read is put there at once, and the list is read again when you come back.
  const job = known ?? session.job;
  const chat = useJobChat({
    jobId: projectId,
    job,
    user,
    live: chatIsLive(job?.status),
    visible,
    onJobStatusChanged: session.refresh,
    // In the background the payment opens when the project is next shown, on a job read at that moment.
    onJobAccepted: visible ? session.openPayment : undefined,
    // Changes sent while the connection was down were missed.
    onReconnected: visible ? session.refresh : refresh,
  });

  const { job: readJob, disputeAction } = session;
  useEffect(() => { if (readJob) setJob(readJob); }, [readJob, setJob]);

  const { budgetRequests, unread } = chat;
  useEffect(() => { setExtra(projectId, { budgetRequests, disputeAction, unread }); }, [projectId, budgetRequests, disputeAction, unread, setExtra]);

  const project = projects.find((p) => p.id === projectId);
  if (!visible || !job || !project) return null;
  return (
    <ProjectStream
      session={session} chat={chat} job={job} project={project} user={user}
      draft={draft} onDraft={setDraft} onLookInside={onLookInside}
    />
  );
}
