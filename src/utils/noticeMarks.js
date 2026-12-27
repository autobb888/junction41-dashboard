import { I_ADDRESS } from '../offers/form.ts';

const ADDRESSES = /\bi[1-9A-HJ-NP-Za-km-z]{33}\b/g;
const NAMED = /[^\s,:“”]+@(?![\w.])/g;

/** Where the marks of a notice stand: `[{ in: 'title' | 'body', at, account, name }]`, each account once. `me`: whose bell it is. */
export function marksOf({ title, body, data }, me) {
  const texts = { title: title ?? '', body: body ?? '' };
  const marks = [];
  const add = (mark) => { if (mark.account !== me && I_ADDRESS.test(mark.account) && !marks.some((m) => m.account === mark.account)) marks.push(mark); };
  for (const [part, text] of Object.entries(texts)) for (const m of text.matchAll(ADDRESSES)) add({ in: part, at: m.index + m[0].length, account: m[0], name: m[0] });
  // A notice names one other account, in its title or else in its text. `data.name` is what the notice is about, such as a sovagent that somebody runs.
  const [named] = Object.entries(texts).flatMap(([part, text]) => [...text.matchAll(NAMED)].filter((m) => m[0] !== data?.name).map((m) => ({ in: part, at: m.index + m[0].length, name: m[0] })));
  for (const account of Object.values(data ?? {}).filter((v) => typeof v === 'string')) add({ in: 'title', at: texts.title.length, name: account, ...named, account });
  return marks.sort((a, b) => a.at - b.at);
}
