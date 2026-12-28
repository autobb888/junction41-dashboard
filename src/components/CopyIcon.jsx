import { Check, Copy } from 'lucide-react';
import CopyButton from './CopyButton';

/** The button that copies as a picture alone, beside an address or in the corner of a block of code. It has no words, so `name` says what it copies. */
export default function CopyIcon({ text, name, className }) {
  return (
    <CopyButton
      text={text} name={name} className={className} variant="icon"
      label={<Copy size={14} aria-hidden="true" />}
      done={<Check size={14} className="text-green-400" aria-hidden="true" />}
    />
  );
}
