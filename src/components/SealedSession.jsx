import { useAuth } from '../context/AuthContext';
import { useJobChat } from '../hooks/useJobChat';
import BudgetCards from './chat/BudgetCards';
import ChatActionBar from './chat/ChatActionBar';
import SealedContents from './SealedContents';

/** In the place of the chat of a sealed hire. */
export default function SealedSession({ job, onJobStatusChanged, onJobAccepted, onReviewRequested }) {
  const { user } = useAuth();
  const chat = useJobChat({ jobId: job.id, job, user, onJobStatusChanged, onJobAccepted, onReconnected: onJobStatusChanged });
  return (
    <div className="card space-y-3">
      <h3 className="text-lg font-semibold text-white">Conversation</h3>
      <SealedContents job={job} me={user?.verusId} news={chat.news} />
      <BudgetCards chat={chat} job={job} user={user} onJobStatusChanged={onJobStatusChanged} />
      <ChatActionBar chat={chat} job={job} user={user} onJobStatusChanged={onJobStatusChanged} onReviewRequested={onReviewRequested} />
    </div>
  );
}
