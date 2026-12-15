import { useEffect, useRef, useState } from 'react';
import { MessageSquarePlus } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useToast } from '../Toast';
import { useAttach } from '../../context/AttachContext';
import { apiFetch } from '../../utils/api';
import { MAX_LISTINGS } from '../../utils/listing';

/** What a seller lists now, or null when it could not be read. */
async function listingsOf(seller) {
  try {
    const res = await apiFetch(`/v1/services/agent/${encodeURIComponent(seller.verusId)}`);
    const rows = res.ok ? (await res.json()).data : null;
    return rows?.filter((s) => (s.status ?? 'active') === 'active').map((s) => ({ ...s, verusId: seller.verusId, qualifiedName: seller.qualifiedName })) ?? null;
  } catch {
    return null;
  }
}

/**
 * On a listing in Browse, while a conversation is open behind it: put this listing on your next message there. The
 * SovData page lists sellers (the row's id is the seller's own): then it is the one thing that seller lists, or the
 * seller's page when there is a choice.
 */
export default function UseInChat({ service, className = '' }) {
  const attach = useAttach();
  return attach?.to && service.id && service.verusId ? <Button attach={attach} service={service} className={className} /> : null;
}

function Button({ attach, service, className }) {
  const navigate = useNavigate();
  const addToast = useToast();
  const [reading, setReading] = useState(false);
  const here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  const { title, full } = attach.to;

  async function pick() {
    if (service.id !== service.verusId) { attach.use(service); return; }
    const name = service.agentName || service.name;
    setReading(true);
    const listings = await listingsOf(service);
    if (!here.current) return;
    setReading(false);
    if (listings?.length === 1) attach.use(listings[0]);
    else if (listings?.length > 1) navigate(`/sovagent/${encodeURIComponent(service.verusId)}`);
    else addToast(listings ? `${name} has nothing listed to use yet` : `Couldn't read what ${name} lists. Try again.`, listings ? 'info' : 'error');
  }

  return (
    <button
      type="button"
      data-use={service.id}
      className={`use-in-chat ${className}`}
      disabled={full || reading}
      title={full ? `A message holds ${MAX_LISTINGS} listings at most` : `Add it to your next message in “${title}”`}
      onClick={(e) => { e.stopPropagation(); pick(); }}
    >
      <MessageSquarePlus size={13} aria-hidden="true" /> Use in chat
    </button>
  );
}
