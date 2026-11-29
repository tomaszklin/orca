// Orca Voice fork: what the router chat answered, and the owner's words it delivers (owner, 2026-11-29).

export type RouterDecision =
  | { action: 'send'; session: string; cut: string }
  | { action: 'select'; session: string }
  | { action: 'ask'; question: string }

const FLAT_OBJECT = /\{[^{}]*\}/g

function decisionOf(value: unknown, sessions: ReadonlySet<string>): RouterDecision | null {
  if (typeof value !== 'object' || value === null) {
    return null
  }
  const { action, session, cut, question } = value as Record<string, unknown>
  if (action === 'ask') {
    return typeof question === 'string' && question.trim()
      ? { action, question: question.trim() }
      : null
  }
  if (typeof session !== 'string' || !sessions.has(session)) {
    return null
  }
  if (action === 'select') {
    return { action, session }
  }
  return action === 'send' ? { action, session, cut: typeof cut === 'string' ? cut : '' } : null
}

/** The router's JSON line, wherever it sits in its reply; null when no valid one is there. */
export function parseRouterDecision(
  reply: string,
  sessions: ReadonlySet<string>
): RouterDecision | null {
  for (const [candidate] of reply.matchAll(FLAT_OBJECT)) {
    try {
      const decision = decisionOf(JSON.parse(candidate), sessions)
      if (decision) {
        return decision
      }
    } catch {
      // Not JSON; the next object may be.
    }
  }
  return null
}

const LEADING = /^[\s,.:;!?–—-]+/
const TRAILING = /[\s,.:;!?–—-]+$/
const WORD_CHARACTER = /[\p{L}\p{N}]/u

/**
 * The words without the whole words at their start or end that only named the session. Any other
 * `cut` changes nothing, so the router can never rewrite what the owner said.
 */
export function withoutTargetWords(words: string, cut: string): string {
  const said = words.trim()
  const naming = cut.replace(LEADING, '').replace(TRAILING, '').toLocaleLowerCase()
  // A sentence's closing mark belongs to the naming words that end it.
  const body = said.replace(/[\s.!?]+$/, '')
  let rest: string
  if (!naming) {
    return said
  } else if (
    said.toLocaleLowerCase().startsWith(naming) &&
    !WORD_CHARACTER.test(said.charAt(naming.length))
  ) {
    rest = said.slice(naming.length).replace(LEADING, '')
  } else if (
    body.toLocaleLowerCase().endsWith(naming) &&
    !WORD_CHARACTER.test(body.charAt(body.length - naming.length - 1))
  ) {
    rest = body.slice(0, body.length - naming.length).replace(TRAILING, '')
  } else {
    return said
  }
  return rest.charAt(0).toLocaleUpperCase() + rest.slice(1)
}
