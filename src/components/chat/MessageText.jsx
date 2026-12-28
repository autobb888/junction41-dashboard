import Markdown from 'react-markdown';
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize';
import { listingKey, listingsIn } from '../../utils/listing';
import AwayLink from '../AwayLink';
import ListingCard from './ListingCard';

// The default schema of rehype-sanitize keeps `style`, which can load things from elsewhere. The array stays the same one, so that
// react-markdown doesn't build its processor again for every message.
const SANITIZE_SCHEMA = {
  ...defaultSchema,
  attributes: Object.fromEntries(
    Object.entries(defaultSchema.attributes || {}).map(([tag, attrs]) => [
      tag,
      (attrs || []).filter((a) => (Array.isArray(a) ? a[0] !== 'style' : a !== 'style')),
    ])
  ),
};

const DRAWN = '\\u2580\\u2584\\u2588\\u258C\\u2590\\u2596-\\u259F\\u25A0\\u25A1\\u25AA\\u25AB\\u25FB-\\u25FE\\u2B1B\\u2B1C\\u{1F7E5}-\\u{1F7EB}\\u{1FB00}-\\u{1FB3B}';
const DRAWN_ROW = new RegExp(`[${DRAWN} ]*[${DRAWN}][${DRAWN} ]*`, 'gu');
const DRAWN_ALL = new RegExp(`[${DRAWN}]`, 'gu');
const pieces = (row) => row.match(/(.)\1*/gu).length;

const textsIn = (node) => (node.type === 'text' ? [node] : (node.children ?? []).flatMap(textsIn));
/** A picture that is made of characters is a picture too. The rows of a chart have few pieces, so it stays. */
const wordsOnly = () => (tree) => {
  const texts = textsIn(tree);
  const rows = texts.map((t) => t.value).join('').match(DRAWN_ROW) ?? [];
  if (rows.filter((row) => pieces(row) >= 8).length < 6) return;
  for (const t of texts) t.value = t.value.replace(DRAWN_ALL, '');
  tree.children.unshift({ type: 'element', tagName: 'p', properties: {}, children: [{ type: 'text', value: 'A drawing in characters stood here. Messages show only words.' }] });
};
const REHYPE_PLUGINS = [[rehypeSanitize, SANITIZE_SCHEMA], wordsOnly];

const wordsOf = (node) => (node.type === 'text' ? node.value : node.properties?.alt ?? (node.children ?? []).map(wordsOf).join(''));

// What a message may draw. Headings are paragraphs, a picture is a link to it, and every link says where it leads.
const DRAWS = ['p', 'br', 'strong', 'em', 'del', 'code', 'pre', 'blockquote', 'ul', 'ol', 'li', 'a', 'img', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'];
const COMPONENTS = {
  ...Object.fromEntries(['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].map((tag) => [tag, 'p'])),
  a: ({ node }) => <AwayLink address={node.properties.href} words={wordsOf(node)} />,
  img: ({ node }) => <AwayLink address={node.properties.src} words={node.properties.alt} />,
};

/**
 * A message's words, and a card for each listing it links to. `asTyped` shows the words letter for letter. `isSealed`: a link stays a link, because
 * a card would ask Junction41 for the listing and so tell what is talked about.
 */
export default function MessageText({ content, asTyped = false, isSealed = false }) {
  const { text, listings } = isSealed ? { text: content, listings: [] } : listingsIn(content);
  return (
    <>
      {text && (asTyped ? <p>{text}</p> : <Markdown rehypePlugins={REHYPE_PLUGINS} allowedElements={DRAWS} unwrapDisallowed components={COMPONENTS}>{text}</Markdown>)}
      {listings.map((l) => <ListingCard key={listingKey(l)} link={l} />)}
    </>
  );
}
