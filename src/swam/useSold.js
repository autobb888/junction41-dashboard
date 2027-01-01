import { useEffect, useState } from 'react';
import { askHires } from '../hires/hireWorker.js';
import { isUntoldSale } from './project';

/** What the sealed orders for data and skills among `jobs` are, `{ [job id]: kind }`, as this browser knows it (src/hires/sale.js, `sold`). Each is asked for once. */
export function useSold(jobs) {
  const [sold, setSold] = useState({});
  const ids = jobs.filter((job) => isUntoldSale(job) && !(job.id in sold)).map((job) => job.id).join();
  useEffect(() => {
    if (!ids) return undefined;
    let left = false;
    const jobIds = ids.split(',');
    askHires('sold', { jobIds }).then((known) => {
      if (!left) setSold((was) => ({ ...was, ...Object.fromEntries(jobIds.map((id) => [id, known[id] ?? null])) }));
    }, () => {}); // then it stays "data or skill"
    return () => { left = true; };
  }, [ids]);
  return sold;
}
