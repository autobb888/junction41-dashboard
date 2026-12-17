import { useEffect, useState } from 'react';
import { confirmationsFor } from '../utils/saleStage';

const API_BASE = import.meta.env.VITE_API_URL || '';

let reading = null; // one read serves the page; one that failed is tried again by whoever needs it next
async function readTiers() {
  const res = await fetch(`${API_BASE}/v1/pricing/confirmation-tiers`, { credentials: 'include' });
  const tiers = (await res.json()).data?.datasetSales?.tiers;
  if (!Array.isArray(tiers)) throw new Error('no table');
  return tiers;
}

/** How many confirmations the payment of this order for a dataset needs. null until Junction41 has said it. */
export function useConfirmations(job) {
  const [tiers, setTiers] = useState(null);
  useEffect(() => {
    let stopped = false;
    reading ??= readTiers().catch(() => { reading = null; return null; });
    reading.then((read) => { if (!stopped) setTiers(read); });
    return () => { stopped = true; };
  }, []);
  return confirmationsFor(tiers, job);
}
