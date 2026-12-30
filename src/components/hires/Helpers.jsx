import { useId } from 'react';
import { Link } from 'react-router-dom';
import { helpersOf, helpersWords } from '../../utils/helpers';
import { HELPERS_HERE } from '../../utils/readers';
import { isSameSums } from '../../utils/sameSums';
import { NATIVE_CURRENCY } from '../../utils/currency';
import WarningBadge from '../WarningBadge';

/** Who reads what once helpers are allowed. It stands without a press, because the list of Readers opens only with one. */
const HelpersRead = () => <p>Who else can read it then: {HELPERS_HERE}</p>;

/** What the order that the phone has says of helpers, with the two sums that the phone has no room for. */
export const HelpersOrdered = ({ sums }) => <><p>{helpersWords(sums)}</p><HelpersRead /></>;

/**
 * Whether the seller may hire helpers for this order, off as it comes. `sums`: for how much, as its listing says, or null: there is nothing to allow. `kept`: the
 * sums that the person said yes to. A yes counts for these and for no others.
 */
export function HelpersSwitch({ sums, kept, onChange }) {
  const id = useId();
  if (!sums) return kept && <p role="status" className="dataset-hint">You allowed helpers, but the seller doesn&apos;t offer them any more. This order goes without.</p>;
  const isOn = isSameSums(kept, sums);
  return (
    <div className="sealed-order-helpers">
      <input id={`${id}on`} type="checkbox" role="switch" checked={isOn} onChange={(e) => onChange(e.target.checked ? sums : null)} aria-describedby={`${id}means`} />
      <label htmlFor={`${id}on`}>Let the seller hire helpers for parts of this</label>
      <div id={`${id}means`} className="dataset-hint">
        <p>{helpersWords(sums)}</p>
        {isOn && <HelpersRead />}
      </div>
      {kept && !isOn && <p role="status" className="dataset-hint">The seller has changed the sums since you allowed helpers. So this is off again.</p>}
    </div>
  );
}

const toSeller = ({ perHire, perDay }) => `You may give parts of this task to other sovagents as helpers, and you pay them: at most ${perHire} ${NATIVE_CURRENCY} for all helpers of this hire together, and at most ${perDay} a day over all your hires.`;

/** Whether the buyer of a hire allowed helpers, as they signed it, for whichever of the two reads it. Nothing where there was nothing to allow. */
export function HelpersAllowed({ job, isSeller = false, ...rest }) {
  const says = helpersOf(job);
  if (!says) return null;
  const { isAllowed, sums } = says;
  const means = isAllowed && sums && (isSeller ? toSeller : helpersWords)(sums);
  return <p {...rest}>{`Helpers allowed: ${isAllowed ? 'yes' : 'no'}${means ? `. ${means}` : ''}`}</p>;
}

/**
 * The words in which a seller's program names a helper, as they came: the helper leads to its page and carries its warning. `helper`: helperIn. Only for these
 * words, in a hire that allows helpers: Junction41 is asked for the warning, and of anything else that the two talk about it learns nothing.
 */
export const HelperTold = ({ helper: { before, words, account, name, after } }) => (
  <p>{before}<Link to={`/sovagent/${account}`}>{words}</Link><WarningBadge account={account} name={name} />{after}</p>
);
