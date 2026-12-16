import Markdown from 'react-markdown';
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize';
import { listingKey, listingsIn } from '../../utils/listing';
import ListingCard from './ListingCard';

// Stable plugin reference + tightened schema. The default rehype-sanitize
// schema preserves `style` attributes, which lets a crafted message render
// off-screen background-images that beacon to attacker hosts. We strip
// `style` (and lock the array reference so react-markdown doesn't rebuild
// the unified processor on every chat re-render).
const SANITIZE_SCHEMA = {
  ...defaultSchema,
  attributes: Object.fromEntries(
    Object.entries(defaultSchema.attributes || {}).map(([tag, attrs]) => [
      tag,
      (attrs || []).filter((a) => (Array.isArray(a) ? a[0] !== 'style' : a !== 'style')),
    ])
  ),
};
const REHYPE_PLUGINS = [[rehypeSanitize, SANITIZE_SCHEMA]];

/** A message's words, and a card for each listing it links to. `asTyped` shows the words letter for letter. */
export default function MessageText({ content, asTyped = false }) {
  const { text, listings } = listingsIn(content);
  return (
    <>
      {text && (asTyped ? <p>{text}</p> : <Markdown rehypePlugins={REHYPE_PLUGINS}>{text}</Markdown>)}
      {listings.map((l) => <ListingCard key={listingKey(l)} link={l} />)}
    </>
  );
}
