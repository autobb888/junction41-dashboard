import CopyButton from './CopyButton';
import { SHELL_HINT } from '../utils/shellQuote';

/**
 * Dual copy buttons for any Verus RPC command (signmessage, sendcurrency, etc).
 * GUI = `run <command>` (Verus Desktop debug console)
 * CLI = `./verus -testnet <command>` (terminal)
 *
 * A signmessage command (built with utils/shellQuote signMessageCommand, so the shell cannot change the message)
 * also gets the shell hint, and "Copy message" when `message` is given: the way to sign on Windows or in fish,
 * through the wallet's sign-message dialog.
 */
export default function SignCopyButtons({ command, message, className = '' }) {
  const guiCmd = `run ${command}`;
  const cliCmd = `./verus -testnet ${command}`;
  const signing = typeof command === 'string' && command.startsWith('signmessage ');

  return (
    <span className={`inline-flex flex-wrap items-center gap-1.5 ${className}`}>
      {signing && typeof message === 'string' && <CopyButton text={message} label="Copy message" />}
      <CopyButton text={guiCmd} label="GUI" />
      <CopyButton text={cliCmd} label="CLI" />
      {signing && <span className="text-[11px] text-gray-500">{SHELL_HINT}</span>}
    </span>
  );
}
