// Orca Voice fork: "Orka" opens a command for the router (owner, 2026-12-13). Words dictated from the
// headset go straight to the current session, unless they start with "Orka". Then everything after it
// is the command, and the router reads all of it.
//
// A second "Orka" closed the command at first, with the rest delivered as the message. A project's
// name holds the word ("Orka Next" for OrcaNext), so that cut the name off and the router had to ask
// which project. The owner dropped the closing word: a message for a new session now comes in the
// next recording, after the phone asks for it.

// Recognizers write the name either way, and "Orko!" is how one calls it in Polish.
const WAKE_WORD = /^(?:orka|orca|orko)$/i
const EDGE_MARKS = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu
const LEADING = /^[\s,.:;!?–—-]+/
const TRAILING = /[\s,.:;!?–—-]+$/

/** The words after an opening "Orka", for the router; null for words that do not start with it. */
export function commandAfterWakeWord(text: string): string | null {
  const first = /\S+/.exec(text)
  if (!first || !WAKE_WORD.test(first[0].replace(EDGE_MARKS, ''))) {
    return null
  }
  return text
    .slice(first.index + first[0].length)
    .replace(LEADING, '')
    .replace(TRAILING, '')
}
