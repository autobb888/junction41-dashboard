import { linesOf } from '../../utils/warningLines';
import { shown } from '../../utils/visibleText';
import { RunByWarnings } from '../RunBy';
import { GivenWarnings } from '../Warnings';

/** The seller, as the phone's own lines call them for what is hired. */
const WHOM = { computer: 'who you rent from', model: 'who you buy from' };
/** A warning, or how many there are where the phone has no room for them. */
const IS_WARNING = /^(Warning|\d+ warnings?) about /;

/**
 * What the phone shows beside the text that it signs, word for word: the worker held the request against `about`, which says who the two are, who runs the seller
 * and what is warned about (src/hires/phone.js). Where the phone has no room for the warnings, they stand here.
 */
export default function PhoneSays({ lines, about }) {
  const all = [about.warning, about.runBy?.warning, about.runBy?.ownerWarning].flatMap(linesOf);
  const says = (line, { text }) => line.endsWith(`: ${text}`);
  const isShort = all.some((w) => !lines.some((line) => says(line, w)));
  const answerTo = (line) => all.find((w) => says(line, w))?.sellerSays;
  return (
    <div className="phone-says">
      <p>Beside the text to sign, your phone shows this:</p>
      <ul>
        {lines.map((line) => <li key={line} data-warning={IS_WARNING.test(line) || undefined}>{shown(line)}{answerTo(line) && <span>{` They say: ${shown(answerTo(line))}`}</span>}</li>)}
      </ul>
      {isShort && <><GivenWarnings warning={about.warning} about={WHOM[about.kind] ?? 'who you hire'} /><RunByWarnings runBy={about.runBy} /></>}
      <p>If one of these lines is another one on your phone, don&apos;t approve it.</p>
    </div>
  );
}
