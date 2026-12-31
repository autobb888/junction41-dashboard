import { hireWords } from '../../hires/words';
import { useComputerAccess } from '../../hooks/useComputerAccess';
import { shortTime } from '../../utils/date';
import CopyButton from '../CopyButton';
import WasAway from '../WasAway';
import SaveFile from './SaveFile';

/** A line to copy as it is. */
const Line = ({ text, name }) => <div className="hire-line"><code>{text}</code><CopyButton text={text} label="Copy" name={name} /></div>;

function Fact({ label, value }) {
  return <div><dt>{label}</dt><dd>{value}</dd><CopyButton text={String(value)} label="Copy" name={`Copy ${label.toLowerCase()}`} /></div>;
}

/** How one gets in: from a computer with the two files and a line to copy, from a phone with an app that takes the key file and is told the rest. */
function WayIn({ access: { changedAt, files, protect, command, host, port, user, fingerprint, again }, openFile }) {
  return (
    <>
      {changedAt && <p role="status" className="swam-flag">{`The seller sent another way in on ${shortTime(changedAt)}. Save the second file again in the same folder, and take the new command: the ones from before may not work any more.`}</p>}
      <h3>With a computer</h3>
      <p>Save both files in one folder. The first one is your key: whoever has it gets into the computer.</p>
      {['key', 'host'].map((which) => <SaveFile key={which} file={{ name: files[which], place: which }} openFile={openFile} />)}
      <p>In the folder with both files, on Linux and macOS once before the first time:</p>
      <Line text={protect} name="Copy the line that protects the key" />
      <p>Then connect:</p>
      <Line text={command} name="Copy the command" />
      <h3>With a phone</h3>
      <p>Save the first file, take it into an SSH app as the key, and type:</p>
      <dl>
        <Fact label="Host" value={host} />
        <Fact label="Port" value={port} />
        <Fact label="User" value={user} />
        <Fact label="Fingerprint" value={fingerprint} />
      </dl>
      <p>The app shows a fingerprint the first time. Go on only if it is this one.</p>
      <p>If you can&apos;t get in any more after a break: <button type="button" className="sealed-more" onClick={again}>Look again</button></p>
    </>
  );
}

/** A rented computer of a sealed hire that is open in this browser, for its buyer. `hire`: useSealedHire. */
export default function ComputerAccess({ job, hire }) {
  const access = useComputerAccess(job, hire);
  const { is, problem, isAway, isDisputed, again } = access;
  if (is === 'looking') return <p role="status">Looking for the way in…</p>;
  if (is === 'none') return <p role="status">The seller&apos;s program is starting the computer. The way in comes here by itself.</p>;
  if (isAway) return <WasAway onAgain={again} />;
  if (isDisputed) return <p role="status">While a dispute is open, Junction41 gives no way to this computer.</p>;
  if (problem) return <p role="alert" className="swam-flag">{hireWords(problem)} <button type="button" className="sealed-more" onClick={again}>Ask again</button></p>;
  return <div className="hire-access"><WayIn access={access} openFile={hire.openAccessFile} /></div>;
}
