import { hiddenIn, withoutHidden } from '../../utils/visibleText';

/**
 * Under a field: the typed text holds characters nobody can see, which, and a press to take them out. Nothing when there are none.
 * The press goes with them, so the focus goes to the field, `fieldRef`.
 */
export default function HiddenCharacters({ text, fieldRef, onChange }) {
  const found = hiddenIn(text);
  if (found.length === 0) return null;
  const many = found.length > 1;
  return (
    <p role="status" className="dataset-problem">
      {`This text has ${many ? 'hidden characters' : 'a hidden character'} (${found.join(', ')}), perhaps from where it was copied. `}
      <button type="button" className="dataset-again" onClick={() => { onChange(withoutHidden(text)); fieldRef.current?.focus(); }}>{many ? 'Remove them' : 'Remove it'}</button>
    </p>
  );
}
