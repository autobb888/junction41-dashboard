import CopyButton from './CopyButton';
import { SHELL_HINT, GUI_UNSAFE_NOTE, guiCommand } from '../utils/shellQuote';

/**
 * Dual copy buttons for any Verus RPC command (signmessage, sendcurrency, etc).
 * GUI = `run <command>` (Verus Desktop debug console)
 * CLI = `./verus -testnet <command>` (terminal)
 *
 * Commands come from utils/shellQuote, so a POSIX shell cannot change them. The GUI console is not known to join
 * '\'' (owner check in the deploy notes): a command with a ' (written '\'') or a line break gets no GUI copy (Task 2
 * fix round 1, I-1). A signmessage command also gets the shell hint, "Copy message" when `message` is given (the way
 * to sign on Windows, in fish or in the GUI, through the wallet's sign-message dialog), and the note saying so when
 * the GUI copy is missing. Other commands (sendcurrency) have no Copy message, so they get no such note (Task 6).
 * No command (null, empty) renders nothing, never `./verus -testnet null`.
 */
export default function SignCopyButtons({ command, message, className = '' }) {
  if (typeof command !== 'string' || !command.trim()) return null;
  const guiCmd = guiCommand(command);
  const cliCmd = `./verus -testnet ${command}`;
  const signing = command.startsWith('signmessage ');

  return (
    <span className={`inline-flex flex-wrap items-center gap-1.5 ${className}`}>
      {signing && typeof message === 'string' && <CopyButton text={message} label="Copy message" />}
      {guiCmd && <CopyButton text={guiCmd} label="GUI" name="GUI: copy it for Verus Desktop" />}
      <CopyButton text={cliCmd} label="CLI" name="CLI: copy it for a terminal" />
      {signing && !guiCmd && <span className="text-[11px] text-amber-300/80">{GUI_UNSAFE_NOTE}</span>}
      {signing && <span className="text-[11px] text-gray-500">{SHELL_HINT}</span>}
    </span>
  );
}
