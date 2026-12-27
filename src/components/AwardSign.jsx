import CopyButton from './CopyButton';
import SignCopyButtons from './SignCopyButtons';
import SignedWords from './SignedWords';
import { signMessageCommand } from '../utils/shellQuote';
import { signaturesIn } from '../utils/signedBounty';

const box = { border: '1px solid var(--border-subtle)', borderRadius: 10, padding: 14, background: 'var(--bg-elevated)', display: 'flex', flexDirection: 'column', gap: 12 };
const code = { display: 'block', background: 'var(--bg-inset)', border: '1px solid var(--border-subtle)', borderRadius: 8, padding: 10, fontSize: 11, color: 'var(--accent-primary)', wordBreak: 'break-all', fontFamily: 'monospace' };
const field = { width: '100%', padding: '8px 12px', borderRadius: 8, border: '1px solid var(--border-default)', background: 'var(--bg-inset)', color: 'var(--text-primary)', fontSize: 13, fontFamily: 'monospace', outline: 'none', resize: 'vertical' };

/**
 * What the poster of a bounty signs by command to award it: a text for each winner. All of them can be copied in one go, and one field takes
 * all that the commands print. `made`: awardTexts'. `pasted`: what stands in that field.
 */
export default function AwardSign({ idName, made: { texts, words }, pasted, onPasted, onRefresh }) {
  const isOne = texts.length === 1;
  const commands = texts.map(({ text }) => signMessageCommand(idName, text));
  return (
    <div style={box}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <span style={{ fontSize: 12, flex: '1 1 220px', color: 'var(--text-tertiary)' }}>
          {isOne ? 'Sign in the Verus CLI or Desktop console, then paste the signature.' : `Sign these ${texts.length} texts in the Verus CLI or Desktop console, in this order, then paste all that they print.`} They count for 10 minutes.
        </span>
        {!isOne && <CopyButton text={commands.map((command) => `./verus -testnet ${command}`).join('\n')} label="Copy all for the CLI" />}
        <button type="button" onClick={onRefresh} className="text-xs text-verus-blue hover:text-blue-400">Refresh</button>
      </div>
      {texts.some(({ says }) => says) && <p className="text-sm text-gray-300 whitespace-pre-wrap break-words">{words}</p>}
      {texts.map(({ id, text, says }, i) => (
        <div key={id} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {!isOne && <p className="text-xs text-gray-400">{`${i + 1} of ${texts.length}`}</p>}
          {says && <SignedWords says={says} text={text} />}
          {!says && texts.length > 1 && <p className="text-xs text-gray-300">One text for the winners whose program doesn't read an order yet.</p>}
          <SignCopyButtons command={commands[i]} message={text} />
          <code style={code}>{commands[i]}</code>
        </div>
      ))}
      <textarea
        rows={isOne ? 1 : 4}
        aria-label={isOne ? 'Signature' : 'Signatures'}
        value={pasted}
        onChange={(e) => onPasted(e.target.value)}
        placeholder={isOne ? 'Paste signature (AW1B...)' : 'Paste what the commands print, one after the other'}
        style={field}
      />
      {!isOne && <p role="status" className="text-xs text-gray-400">{`${signaturesIn(pasted).length} of ${texts.length} signatures`}</p>}
    </div>
  );
}
