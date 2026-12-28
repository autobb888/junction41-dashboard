import { useContext } from 'react';
import { HireContext } from '../context/HireContext';
import { ADDRESS_UNKNOWN } from '../utils/payCode';

/** Stands where a code or a wallet command would, while nobody can be paid (utils/payCode.js payTo). The page reads the job again (hooks/useJobSession.js). */
export default function AddressUnknown({ className = 'text-sm text-amber-400' }) {
  const { why } = useContext(HireContext);
  return <p role="status" className={className}>{why ?? ADDRESS_UNKNOWN}</p>;
}
