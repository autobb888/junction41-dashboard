import { Fragment } from 'react';
import { I_ADDRESS } from '../../offers/form.ts';
import WarningBadge from '../WarningBadge';

const ADDRESSES = /\bi[1-9A-HJ-NP-Za-km-z]{33}\b/g;
const NAMED = /[^\s,:“”]+@(?![\w.])/g;

/** Where the marks of a notice stand: `[{ in: 'title' | 'body', at, account, name }]`, each account once. `me`: whose bell it is. */
export function marksOf({ title, body, data }, me) {
  const texts = { title: title ?? '', body: body ?? '' };
  const marks = [];
  const add = (mark) => { if (mark.account !== me && I_ADDRESS.test(mark.account) && !marks.some((m) => m.account === mark.account)) marks.push(mark); };
  for (const [part, text] of Object.entries(texts)) for (const m of text.matchAll(ADDRESSES)) add({ in: part, at: m.index + m[0].length, account: m[0], name: m[0] });
  for (const account of Object.values(data ?? {}).filter((v) => typeof v === 'string')) {
    const named = [...texts.title.matchAll(NAMED)][0]; // a notice names one other account, in its title
    add({ in: 'title', at: named ? named.index + named[0].length : texts.title.length, account, name: named?.[0] ?? account });
  }
  return marks.sort((a, b) => a.at - b.at);
}

/** A sentence of a notice, with the mark of a warning right after the name of each account whose address the notice has. */
export default function Told({ text, marks }) {
  if (marks.length === 0) return text;
  let from = 0;
  return (
    <>
      {marks.map((m) => { const piece = text.slice(from, m.at); from = m.at; return <Fragment key={m.account}>{piece}<WarningBadge isMark account={m.account} name={m.name} /></Fragment>; })}
      {text.slice(from)}
    </>
  );
}
