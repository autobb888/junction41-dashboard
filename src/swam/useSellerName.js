import { useDisplayName } from '../context/IdentityContext';

/** The whole name of a node's seller, or a shortened address until it is known. `alice` below two parents may be two people. */
export function useSellerName(node) {
  const looked = useDisplayName(node?.verusId);
  return node?.name || looked;
}
