import { useDisplayName } from '../context/IdentityContext';

/** A node's seller: `full` is the whole name (or a shortened address until it is known), `short` its first part. */
export function useSellerName(node) {
  const looked = useDisplayName(node?.verusId);
  const full = node?.name || looked;
  return { full, short: full.includes('...') ? full : full.replace(/@$/, '').split('.')[0] };
}
