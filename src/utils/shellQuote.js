// POSIX shell quoting for every copy-paste command the dashboard shows (Task 2, authenticity follow-ups).
//
// A double-quoted argument is not literal: bash and zsh still expand $, a backtick and \, and bash's history
// expansion eats !. The signed bytes then differ from the server's message and the signature fails. Single quotes
// are literal in every POSIX shell (bash, zsh, sh); the only character that cannot appear inside them is ' itself,
// written as '\'' (close, escaped quote, reopen). Verus names may contain ', $, a backtick and ! too, so names and
// JSON values are quoted the same way.
//
// Not covered: fish ('\'' works there, but fish unescapes \\ and \' inside single quotes, so a backslash in the
// message changes), Windows shells (not POSIX), and the Verus Desktop GUI console, which is not a shell (fix round 1,
// I-1): see guiCommand. There, copy the message and sign it in the wallet's sign-message dialog.

/** One argument, single-quoted for a POSIX shell. */
export function shellQuote(value) {
  return `'${String(value ?? '').replace(/'/g, `'\\''`)}'`;
}

/** The signmessage command (without the ./verus or run prefix SignCopyButtons adds), signer and message quoted. */
export function signMessageCommand(idName, message) {
  return `signmessage ${shellQuote(idName)} ${shellQuote(message)}`;
}

/** The sendcurrency command, sender and outputs JSON quoted. */
export function sendCurrencyCommand(sender, outputs) {
  return `sendcurrency ${shellQuote(sender)} ${shellQuote(JSON.stringify(outputs))}`;
}

/** The updateidentity command, its JSON (with the identity name inside) quoted. */
export function updateIdentityCommand(identity) {
  return `updateidentity ${shellQuote(JSON.stringify(identity))}`;
}

/** z_getoperationresult for a pasted operation id. */
export function opResultCommand(opid) {
  return `z_getoperationresult ${shellQuote(JSON.stringify([String(opid ?? '').trim()]))}`;
}

/**
 * Can the Verus Desktop GUI console take this command? The console is not a shell: it takes a plain single-quoted
 * argument (verus-wiki: `run verifysignature '{…}'`) but nothing shows it joins the '\'' pieces, and it breaks on
 * line breaks. So a command with either gets no GUI copy. If the owner check in the deploy notes shows the console
 * does join '\'', this can be relaxed to the line-break test alone.
 */
export function guiSafe(command) {
  return typeof command === 'string' && !command.includes("'\\''") && !/[\r\n]/.test(command);
}

/** The GUI console copy (`run <command>`), or null when the console cannot take it. */
export function guiCommand(command) {
  return guiSafe(command) ? `run ${command}` : null;
}

/**
 * The first argument of `verb '…' …` (shellQuote form), unquoted; or of an older backend's `verb "…"` form when the
 * name holds nothing a shell would expand. null otherwise.
 */
export function firstQuotedArg(command, verb) {
  const s = String(command ?? '');
  if (!s.startsWith(`${verb} `)) return null;
  const rest = s.slice(verb.length + 1);
  const single = /^'((?:[^']|'\\'')*)'(?=\s|$)/.exec(rest);
  if (single) return single[1].replace(/'\\''/g, "'");
  const legacy = /^"([^"\\$`!]*)"(?=\s|$)/.exec(rest);
  return legacy ? legacy[1] : null;
}

/** Shown beside every signing command. */
export const SHELL_HINT = "CLI: quoted for bash/zsh. GUI: the Verus Desktop console. On Windows, or when GUI is missing, use Copy message + your wallet's sign dialog.";

/** Shown instead of the GUI button when guiSafe is false. */
export const GUI_UNSAFE_NOTE = "The Verus Desktop console can't take a ' or a line break: use Copy message + your wallet's sign dialog, or the CLI copy.";
