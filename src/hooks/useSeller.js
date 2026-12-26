import { useDisplayName } from '../context/IdentityContext';

/** The seller of a dataset or a skill: the whole name once it is read, else the name the seller goes by. */
export function useSeller({ seller, sellerName }) {
  const looked = useDisplayName(seller);
  const known = looked && !looked.includes('...');
  return { name: known ? looked : sellerName || looked, qualifiedName: known ? looked : undefined };
}
