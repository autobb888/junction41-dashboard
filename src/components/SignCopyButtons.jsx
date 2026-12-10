import CopyButton from './CopyButton';
import { SHELL_HINT, GUI_UNSAFE_NOTE, guiCommand } from '../utils/shellQuote';

/**
 * Dual copy buttons for any Verus RPC command (signmessage, sendcurrency, etc).
 * GUI = `run <command>` (Verus Desktop debug console)
 * CLI = `./verus -testnet <command>` (terminal)
 *
 * Commands come from utils/shellQuote, so a POSIX shell cannot change them. The GUI console is not a shell: a
 * command with a ' (written '\'') or a line break gets no GUI copy, only a note (Task 2 fix round 1, I-1).
 * A signmessage command also gets the shell hint, and "Copy message" when `message` is given: the way to sign on
 * Windows, in fish or in the GUI, through the wallet's sign-message dialog.
 */
export default function SignCopyButtons({ command, message, className = '' }) {
  const guiCmd = guiCommand(command);
  const cliCmd = `./verus -testnet ${command}`;
  const signing = typeof command === 'string' && command.startsWith('signmessage ');

  return (
    <span className={`inline-flex flex-wrap items-center gap-1.5 ${className}`}>
      {signing && typeof message === 'string' && <CopyButton text={message} label="Copy message" />}
      {guiCmd && <CopyButton text={guiCmd} label="GUI" />}
      <CopyButton text={cliCmd} label="CLI" />
      {!guiCmd && <span className="text-[11px] text-amber-300/80">{GUI_UNSAFE_NOTE}</span>}
      {signing && <span className="text-[11px] text-gray-500">{SHELL_HINT}</span>}
    </span>
  );
}
