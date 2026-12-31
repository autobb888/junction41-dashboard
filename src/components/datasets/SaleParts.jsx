import { setSavedHere } from '../../hooks/useSavedHere';
import { formatDateTime, shortTime } from '../../utils/date';
import { checkedText, isRight, NO_PROOF, wrongTexts } from '../../utils/saleFound';
import { saleView } from '../../utils/saleStage';
import { isSealed } from '../../utils/sealedHire';
import { shown } from '../../utils/visibleText';
import AwayLink from '../AwayLink';
import SkillFound from '../skills/SkillFound';

// What the page says of data or a skill that it opens, for the orders of before (OpenSale.jsx) and for the sealed ones (OpenSealedSale.jsx).

/** Why a format can't be made of the data (saveAs.js). */
const WHY = {
  UNREADABLE: "some of it can't be read as rows",
  TIME: 'it takes too long',
  TOO_DEEP: 'a value in it is nested too deeply',
  NO_COLUMNS: 'the seller lists no columns',
  NO_ROOM: 'it is too much for this browser',
};

/** Where to go with data that isn't right, and until when. */
export function DisputeWay({ job, onDispute }) {
  if (['disputed', 'rework'].includes(job.status)) return <p>There is a dispute about this order already.</p>;
  if (!saleView(job).choices.includes('dispute')) return <p>{`Ask support what can be done: order ${job.id}.`}</p>;
  return (
    <>
      <p>{`You can open a dispute until ${shortTime(job.sale.partsExpireAt)}.`}</p>
      {onDispute && <div className="dataset-check"><button type="button" className="btn-danger" onClick={onDispute}>Open a dispute</button></div>}
    </>
  );
}

/** For trouble that can pass and needn't be the seller's: where to go if it stays. Nothing where no dispute can be opened now. */
export function DisputeIfItStays({ job }) {
  return !['disputed', 'rework'].includes(job.status) && saleView(job).choices.includes('dispute')
    ? <p>{`If it stays so, open a dispute before ${shortTime(job.sale.partsExpireAt)}.`}</p> : null;
}

/** The links, and whether it is saved. The browser doesn't say that, so a press of a link counts. `now`: what to save it for. */
function Files({ job, files, saved, isLast, now }) {
  return (
    <>
      <p>{saved ? 'Check that it is in your downloads before you leave this page.' : <><b>{isLast ? 'Nothing is saved yet, and Junction41 has no copy any more.' : 'Nothing is saved yet.'}</b> {now}</>}</p>
      <div className="dataset-check sale-files">
        {files.map(({ id, label, name, url }) => <a key={id} href={url} download={name} onClick={() => setSavedHere(job.id, true)} className="btn-secondary">{id === 'file' ? `Save the ${label}` : `Save as ${label}`}</a>)}
      </div>
    </>
  );
}

/** What is said while the worker is at it. The words change part by part, and not with every byte: each change is read out. */
export function Working({ at }) {
  if (!at) return <p>Getting ready…</p>;
  return <p>{at.part === at.of ? 'Opening and checking it. This can take a minute.' : `Downloading part ${at.part + 1} of ${at.of}.`}</p>;
}

/** What came of it: the data is what was ordered, or what is wrong with it. */
export function Found({ sale, result }) {
  if (isRight(result)) return <><h3>{result.skill ? 'Your skill is here' : 'Your data is open'}</h3><p>{checkedText(result, sale)}</p></>;
  return <><h3>This isn&apos;t what you ordered</h3><ul>{wrongTexts(result, sale).map((text) => <li key={text}>{text}</li>)}</ul></>;
}

/** Which formats can't be had, and what the others are. */
function aboutFormats(files, { json, csv }) {
  const none = (names, code) => `${names} can't be made of it here: ${WHY[code]}.`;
  return [
    ...(json && json === csv ? [none('JSON and CSV', json)] : [json && none('JSON', json), csv && none('CSV', csv)]),
    'JSON Lines is the data exactly as it came.',
    files.some(({ id }) => id === 'csv') && "CSV has only the columns that the seller lists. Its numbers keep about 16 digits, and one that is too large reads Infinity. Text that a spreadsheet would read as a formula gets a ' in front.",
  ].filter(Boolean).join(' ');
}

/** Date and link of the first rows, where the dataset has them. The links lead away, to pages that nobody here has looked at. */
function Seen({ rows }) {
  if (!rows?.length) return null;
  return (
    <details className="sale-seen">
      <summary>When and where the first rows were seen</summary>
      <ul>
        {rows.map(({ no, at, url }) => (
          <li key={no}>{`Row ${no}: ${[at !== null && formatDateTime(at * 1000), url && 'from '].filter(Boolean).join(', ')}`}{url && <AwayLink address={url} words={shown(url)} />}</li>
        ))}
      </ul>
      <p className="dataset-hint">The seller wrote this. Junction41 hasn&apos;t opened the links.</p>
    </details>
  );
}

/** What can be done with it now. */
export function Next({ job, result, files, onDispute, ...saving }) {
  if (!isRight(result)) {
    return (
      <>
        <DisputeWay job={job} onDispute={onDispute} />
        {files.length === 0 ? <p>Nothing was saved, so nothing of it is on this computer.</p> : <Files job={job} files={files} {...saving} now="Save what came, to show what you got:" />}
      </>
    );
  }
  return (
    <>
      {!result.proof && <p className="dataset-rounded">{NO_PROOF}</p>}
      <p>{`The seller's signature: checked by ${isSealed(job) ? 'this page' : 'Junction41'}.`}</p>
      <Files job={job} files={files} {...saving} now="Save it before you leave this page:" />
      <Seen rows={result.seen} />
      {result.skill && <SkillFound found={result.skill} withdrawn={result.withdrawn} />}
      {files[0].id !== 'file' && <p className="dataset-hint">{aboutFormats(files, result.missing)}</p>}
    </>
  );
}
