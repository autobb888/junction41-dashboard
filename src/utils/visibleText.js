// Text that looks like other text. Whoever reads or types a filter sees words; the seller's side compares characters. So a
// character nobody can see is refused where it is typed, and named where it is shown.

// Draws nothing, or changes how the text around it is drawn. Not U+200C and U+200D, which some scripts need, nor the
// variation selectors of emoji: LOOSE finds those where they do nothing that can be seen. U+2800 is the blank braille cell.
const HIDDEN = /[\p{Cc}\p{Zl}\p{Zp}\p{Cs}\u2800]|(?!\u200C|\u200D|\uFE0E|\uFE0F)[\p{Cf}\p{DI}]/gu;
const LOOSE = /(?<![\p{M}\p{Extended_Pictographic}\p{Emoji_Modifier}]|(?!\p{Script=Latin})\p{L})(?:\u200C|\u200D|\uFE0E|\uFE0F)/gu;

const code = (char) => `U+${char.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`;

/** One ordinary space for every run of spaces, whichever kind they are. Lines stay lines. */
export const spaced = (text) => String(text ?? '').replace(/[\p{Zs}\t]+/gu, ' ');

/** The names of the hidden characters in typed text, each once. Line breaks are not hidden: they separate the values of a list. */
export const hiddenIn = (text) => [...new Set((spaced(text).match(HIDDEN) ?? []).filter((char) => char !== '\n').map(code))];

export const withoutHidden = (text) => spaced(text).replace(HIDDEN, (char) => (char === '\n' ? char : ''));

/** Text as it is, with every character that cannot be seen named in brackets: a hidden one, and a space that looks like another. */
export function shown(text) {
  return String(text ?? '')
    .replace(LOOSE, (char) => `[hidden ${code(char)}]`)
    .replace(HIDDEN, (char) => `[hidden ${code(char)}]`)
    .replace(/ {2,}/g, (run) => `[${run.length} spaces]`)
    .replace(/(?! )\p{Zs}/gu, (char) => `[space ${code(char)}]`)
    .replace(/^ | $/g, '[space]');
}

/** A longer text: its lines and its spaces stay, and every other character that cannot be seen is named in brackets. */
export const linesShown = (text) => String(text ?? '').replace(/\r\n?/g, '\n')
  .replace(LOOSE, (char) => `[hidden ${code(char)}]`)
  .replace(HIDDEN, (char) => (char === '\n' || char === '\t' ? char : `[hidden ${code(char)}]`));

/** For text between quote marks: no quote mark in it can pass for the one that ends it. */
export const escaped = (text) => text.replace(/["'`\\´ʹ-ʽ‘-‟‹›«»′-‷＂＇]/g, '\\$&');
