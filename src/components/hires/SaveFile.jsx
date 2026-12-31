import { useState } from 'react';
import { hireWords } from '../../hires/words';
import { fileSize } from '../../utils/chatMessage';
import { canRun, saveFile } from '../../utils/saveFile';
import { shown } from '../../utils/visibleText';

/** A file of a sealed hire: its name, its size where it has one, and a button that opens it in this browser and saves it. `openFile`: useSealedHire. */
export default function SaveFile({ file, openFile }) {
  const [state, setState] = useState({});
  const { isOpening, problem } = state;
  async function save() {
    setState({ isOpening: true });
    try {
      saveFile(await openFile(file.place));
      setState({});
    } catch (e) {
      setState({ problem: e });
    }
  }
  const name = shown(file.name);
  return (
    <div className="hire-file">
      <b dir="auto">{name}</b>
      <span>{file.size !== undefined && fileSize(file.size)}</span>
      <button type="button" className="sealed-more" disabled={isOpening} aria-label={`Save ${name}`} onClick={save}>{isOpening ? 'Opening…' : 'Save'}</button>
      {canRun(file.name) && <p className="swam-flag">This can start something on your device. Open it only if you know what it is.</p>}
      {problem && <p className="swam-flag" role="alert">{hireWords(problem)}</p>}
    </div>
  );
}
