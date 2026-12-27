import { leadsTo, linkText } from '../utils/leadsTo';

/** A link to another website, from somebody else's words. It says where it leads; one that can't be told is words and no link. */
export default function AwayLink({ address, words, icon, ...rest }) {
  const to = leadsTo(address);
  if (!to) return words ?? null;
  return <a href={to.href} target="_blank" rel="noopener noreferrer nofollow" dir="auto" {...rest}>{icon}{linkText(to, words)}</a>;
}
