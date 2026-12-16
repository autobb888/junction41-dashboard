import { MessageSquarePlus } from 'lucide-react';
import { useAttach } from '../../context/AttachContext';
import { MAX_LISTINGS, listingKey } from '../../utils/listing';

/**
 * On a listing in Browse (or one dataset, see datasetListing), while a conversation is open behind it: put it on your next
 * message there.
 */
export default function UseInChat({ service, className = '' }) {
  const attach = useAttach();
  if (!attach?.to || !service.id || !service.verusId) return null;
  const { title, full } = attach.to;
  return (
    <button
      type="button"
      data-use={listingKey(service)}
      className={`use-in-chat ${className}`}
      disabled={full}
      title={full ? `A message holds ${MAX_LISTINGS} listings at most` : `Add it to your next message in “${title}”`}
      onClick={(e) => { e.stopPropagation(); attach.use(service); }}
    >
      <MessageSquarePlus size={13} aria-hidden="true" /> Use in chat
    </button>
  );
}
