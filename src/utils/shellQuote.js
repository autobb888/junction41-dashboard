// POSIX shell quoting for every copy-paste signing command the dashboard shows (Task 2, authenticity follow-ups).
//
// A double-quoted argument is not literal: bash and zsh still expand $, a backtick and \, and bash's history
// expansion eats !. The signed bytes then differ from the server's message and the signature fails. Single quotes
// are literal in every POSIX shell (bash, zsh, sh); the only character that cannot appear inside them is ' itself,
// written as '\'' (close, escaped quote, reopen). fish treats \' inside single quotes differently, and Windows
// shells are not POSIX: there, copy the message and sign it in the wallet's sign-message dialog.

/** One argument, single-quoted for a POSIX shell. */
export function shellQuote(value) {
  return `'${String(value ?? '').replace(/'/g, `'\\''`)}'`;
}

/** The signmessage command (without the ./verus or run prefix SignCopyButtons adds), signer and message quoted. */
export function signMessageCommand(idName, message) {
  return `signmessage ${shellQuote(idName)} ${shellQuote(message)}`;
}

/** Shown beside every signing command. */
export const SHELL_HINT = "Quoted for bash/zsh; on Windows use Copy message + your wallet's sign dialog.";
