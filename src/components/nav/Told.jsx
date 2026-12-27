import { Fragment } from 'react';
import WarningBadge from '../WarningBadge';

/** A sentence of a notice, with the mark of a warning right after the name of each account whose address the notice has. `marks`: utils/noticeMarks.js. */
export default function Told({ text, marks }) {
  if (marks.length === 0) return text;
  return (
    <>
      {marks.map((m, i) => <Fragment key={m.account}>{text.slice(marks[i - 1]?.at ?? 0, m.at)}<WarningBadge isMark account={m.account} name={m.name} /></Fragment>)}
      {text.slice(marks.at(-1).at)}
    </>
  );
}
