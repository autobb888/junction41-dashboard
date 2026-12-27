import { useCallback, useEffect, useId, useState } from 'react';
import { BadgeCheck } from 'lucide-react';
import { buildBrandCheckedText } from '../brands/index.ts';
import rules from '../rules/defaults.json';
import { accountText, brandText, readBrand, readOpenChecks, signCheck, takeCheckBack } from '../utils/brands';
import { formatDate } from '../utils/date';
import { shown } from '../utils/visibleText';
import CopyButton from './CopyButton';
import AwayLink from './AwayLink';
import WarningBadge from './WarningBadge';

const LASTS = rules.junction41['brand-check'].value.toLocaleString('en-US');
/** The sentence at the end of the text that is signed. */
const signedSentence = (brand) => buildBrandCheckedText({ network: 'verustest', brand, until: 1 }).split('|').at(-1);

/** For the operator: who asked for the check mark, a yes or a no for each, and taking back one that was given. */
export default function BrandChecks() {
  const id = useId();
  const [{ rows, error }, setRead] = useState({});
  const [saying, setSaying] = useState(null); // the brand whose yes is about to be signed
  const [name, setName] = useState('');
  const [{ busy, problem, done, ended }, setStep] = useState({});
  const load = useCallback(() => readOpenChecks().then((said) => setRead({ rows: said.data, error: said.error })), []);
  useEffect(() => { load(); }, [load]);

  async function press(asked, words) {
    setStep({ busy: true });
    const { data, error: refused } = await asked();
    setStep(refused ? { problem: refused.message } : { done: words(data), ended: data.endedValue });
    // Another name by now: the list is read again, and somebody has to look at it before they can sign.
    if (refused && refused.code !== 'BRAND_NAME_CHANGED') return;
    setSaying(null);
    load();
  }
  const no = (row) => press(() => takeCheckBack(row.id), () => `Junction41 doesn’t sign for ${accountText(row)}.`);
  const yes = (row) => press(() => signCheck(row.id, row.displayName ?? null), (d) => `Signed for ${accountText(row)}. It has to write it on its VerusID until block ${d.writeUntilBlock.toLocaleString('en-US')}.`);
  async function takeBack() {
    const typed = name.trim();
    if (!typed) { setStep({ problem: 'Type the VerusID of the brand.' }); return; }
    // The mark goes by the i-address. Whoever has no brand any more is only found by that.
    const { data } = await readBrand(typed, new URLSearchParams({ limit: '1' }));
    await press(() => takeCheckBack(data?.id ?? typed), () => `The mark of ${accountText({ id: typed, name: data?.name })} is gone here.`);
  }

  if (error?.notThere || (!rows && !error)) return null;
  return (
    <div className="rounded-xl border p-5" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
      <div className="flex items-center gap-2 mb-4"><BadgeCheck size={18} style={{ color: 'var(--accent)' }} /><h2 className="text-lg font-semibold text-white">Brands That Ask For The Check Mark</h2></div>
      {error && <p role="alert" className="dataset-problem">{error.message}</p>}
      {problem && <p role="alert" className="dataset-problem">{problem}</p>}
      {done && <p role="status" className="dataset-note">{done}</p>}
      {ended && <p className="dataset-note">For everybody else who reads the chain, Junction41 has to write this on its own VerusID, under <code>brand.ended</code>: <span className="dataset-id">{ended}</span> <CopyButton text={ended} label="Copy" /></p>}
      {rows?.length === 0 && <p className="dataset-note">Nobody waits</p>}
      {rows?.length > 0 && (
        <ul className="wanted-reports">
          {rows.map((r) => (
            <li key={r.id}>
              <p><b>{brandText(r)}</b><WarningBadge account={r.id} name={accountText(r)} /></p>
              {r.name && <p className="dataset-id">{r.id}</p>}
              <p>{r.website ? <>Website: <AwayLink address={r.website} words={r.website} />, which names this VerusID</> : 'No website'}</p>
              <p>{`${r.members} other ${r.members === 1 ? 'account' : 'accounts'}. Asked on ${formatDate(r.askedAt)}.`}</p>
              {saying === r.id && (
                <div className="brand-says">
                  <p>{`With your yes Junction41 signs this for ${accountText(r)}${r.displayName ? `, whose page is named “${shown(r.displayName)}”` : ''}${r.website ? `, and that it looked at ${r.website}` : ''}:`}</p>
                  <ul>
                    <li>{signedSentence(r.id)}</li>
                    <li>{`It counts for ${LASTS} blocks, about a year, and is over when the keys of the VerusID change.`}</li>
                    {!r.displayName && <li>It has no name on a page. It can take one later.</li>}
                    <li>The brand writes the signature on its own VerusID. Then everybody sees it, and only for this one.</li>
                  </ul>
                </div>
              )}
              {r.nameIsReserved && <p className="dataset-first">{`The name “${shown(r.displayName)}” is one of ours or of a partner, or looks like one. Nobody sees it now. With your yes everybody does.`}</p>}
              <div className="dataset-check">
                {saying === r.id ? <button type="button" className="btn-primary" disabled={busy} onClick={() => yes(r)}>Sign it</button>
                  : <button type="button" className="btn-secondary" disabled={busy} onClick={() => setSaying(r.id)}>{`Yes, sign for ${accountText(r)}`}</button>}
                <button type="button" className="btn-secondary" disabled={busy} aria-label={`No, don’t sign for ${accountText(r)}`} onClick={() => no(r)}>No</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="brand-take-back">
        <label htmlFor={id}>VerusID of the brand</label>
        <input id={id} type="text" className="dataset-field" placeholder="name@" value={name} onChange={(e) => { setName(e.target.value); setStep({}); }} />
        <button type="button" className="btn-secondary" disabled={busy} onClick={takeBack}>Take the mark back</button>
      </div>
    </div>
  );
}
