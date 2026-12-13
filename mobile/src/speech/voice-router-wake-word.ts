// Orca Voice fork: "Orka" opens a command for the router (owner, 2026-12-13). Words dictated from the
// headset go straight to the current session, unless they start with "Orka". Then the words up to the
// next "Orka" are the command for the router (where the message goes, a new session, …), and what
// follows that closing "Orka" is the message, delivered as it was said. Without a closing word the
// command runs to the end. Like a comment in code, with an opening and a closing mark.
//
// A message never needs escaping: only the first "Orka" after the opening one closes the command, and
// any later "Orka" belongs to the message. Inside the command, a project called Orka works when said
// twice in a row ("w projekcie Orka, Orka, napraw…": the last of the run closes) or at the very end.

export type WakeWordParts = {
  /** For the router: the words between the opening "Orka" and the closing one, or to the end. */
  command: string
  /** The words after the closing "Orka", as said; null when no "Orka" closed the command. */
  message: string | null
}

// Recognizers write the name either way, and "Orko!" is how one calls it in Polish.
const WAKE_WORD = /^(?:orka|orca|orko)$/i
const EDGE_MARKS = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu
const WORD_CHARACTER = /[\p{L}\p{N}]/u
const LEADING = /^[\s,.:;!?–—-]+/
const TRAILING = /[\s,.:;!?–—-]+$/

function isWakeWord(token: string): boolean {
  return WAKE_WORD.test(token.replace(EDGE_MARKS, ''))
}

function trimmed(text: string): string {
  return text.replace(LEADING, '').replace(TRAILING, '')
}

/** The message as the session gets it: its own closing mark stays, its first letter is a capital. */
function messageText(text: string): string {
  const rest = text.replace(LEADING, '').trimEnd()
  return rest.charAt(0).toLocaleUpperCase() + rest.slice(1)
}

/** The command and the message of words that start with "Orka"; null for any other words. */
export function splitWakeWord(text: string): WakeWordParts | null {
  const tokens = [...text.matchAll(/\S+/g)].map((match) => ({
    word: match[0],
    start: match.index ?? 0,
    end: (match.index ?? 0) + match[0].length
  }))
  if (tokens.length === 0 || !isWakeWord(tokens[0].word)) {
    return null
  }
  const opened = tokens[0].end
  for (let at = 1; at < tokens.length; at += 1) {
    if (!isWakeWord(tokens[at].word)) {
      continue
    }
    let closing = at
    while (closing + 1 < tokens.length && isWakeWord(tokens[closing + 1].word)) {
      closing += 1
    }
    const after = text.slice(tokens[closing].end)
    // An "Orka" with nothing after it names something; there is no message to close the command for.
    if (!WORD_CHARACTER.test(after)) {
      break
    }
    const command = trimmed(text.slice(opened, tokens[closing].start))
    // "Orka, Orka, …" with nothing between: all of it is for the router, as with no closing word.
    return command
      ? { command, message: messageText(after) }
      : { command: trimmed(after), message: null }
  }
  return { command: trimmed(text.slice(opened)), message: null }
}
