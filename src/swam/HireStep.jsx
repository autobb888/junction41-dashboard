import { useContext } from 'react';
import SaveFile from '../components/hires/SaveFile';
import { HireContext } from '../context/HireContext';
import { hireWords } from '../hires/words';
import { counted, entryWords } from '../utils/sealedHire';
import { linesShown } from '../utils/visibleText';
import Step, { Result } from './Step';

const FROM = { true: 'from you', false: 'from the seller' };
const Notes = ({ notes }) => notes.map((note) => <p key={note} className="swam-flag">{note}</p>);

/** What was done or sent in a sealed hire, apart from a message: files, a reason, a step, or something that stays shut. `msg`: src/hires/talk.js. */
export default function HireStep({ msg: { item, createdAt, notes } }) {
  const { hire } = useContext(HireContext);
  const { type, kind, by, isMine, event, text, files = [], code, isAccess } = item;
  if (type === 'unread') return <Step verb="Not opened" what="something that came in" at={createdAt} tone="wait"><Result>{hireWords({ code })}</Result></Step>;
  const from = by === 'junction41' ? 'from Junction41' : FROM[isMine];
  if (type === 'step') return <Step verb={entryWords({ event }).what} what={from} at={createdAt} tone={code ? 'wait' : undefined}>{code && <Result>{hireWords({ code })}</Result>}</Step>;
  if (isAccess) return <Step verb="The way into the computer" what={from} at={createdAt} />; // the card of the computer has it
  const isFiles = kind === 'file';
  return (
    <Step verb={isFiles ? (isMine ? 'Sent' : 'Received') : entryWords({ kind }).what} what={isFiles ? counted(files.length, 'file') : from} at={createdAt}>
      <div className="swam-step-body">
        {text && <p className="swam-said">{linesShown(text)}</p>}
        {files.map((file) => <SaveFile key={file.place.i} file={file} openFile={hire.openFile} />)}
        <Notes notes={notes} />
      </div>
    </Step>
  );
}
