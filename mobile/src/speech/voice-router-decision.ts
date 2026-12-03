// Orca Voice fork: what the router chat answered, and the owner's words it delivers (owner, 2026-11-29).

export const EFFORT_LEVELS = ['low', 'medium', 'high', 'xhigh', 'max'] as const
export type EffortLevel = (typeof EFFORT_LEVELS)[number]

export type RouterDecision =
  | { action: 'send'; session: string; cut: string }
  | { action: 'select'; session: string }
  | { action: 'close' | 'read' | 'stop'; session: string }
  | { action: 'ask'; question: string }
  | { action: 'new'; project: string; cut: string; title: string | null }
  | { action: 'effort'; session: string; level: EffortLevel }
  | { action: 'model'; session: string; model: string }
  | { action: 'approval'; session: string; answer: 'allow' | 'deny' | null }
  | { action: 'command'; session: string; command: string }
  | { action: 'status' }

const FLAT_OBJECT = /\{[^{}]*\}/g
const SESSION_ONLY = ['close', 'read', 'stop'] as const
const TITLE_LENGTH = 80
const MODEL_NAME = /^[a-z0-9.[\]-]{2,40}$/i
const COMMAND_NAME = /^[a-z0-9][a-z0-9:_-]{0,60}$/i

function sessionDecision(record: Record<string, unknown>, session: string): RouterDecision | null {
  const { action, cut, level, model, answer, command } = record
  if (action === 'select') {
    return { action, session }
  }
  const only = SESSION_ONLY.find((name) => name === action)
  if (only) {
    return { action: only, session }
  }
  switch (action) {
    case 'send':
      return { action, session, cut: typeof cut === 'string' ? cut : '' }
    case 'effort': {
      const known = EFFORT_LEVELS.find((name) => name === level)
      return known ? { action, session, level: known } : null
    }
    case 'model':
      return typeof model === 'string' && MODEL_NAME.test(model) ? { action, session, model } : null
    case 'approval':
      return { action, session, answer: answer === 'allow' || answer === 'deny' ? answer : null }
    case 'command': {
      const name = typeof command === 'string' ? command.replace(/^\//, '') : ''
      return COMMAND_NAME.test(name) ? { action, session, command: name } : null
    }
    default:
      return null
  }
}

function decisionOf(
  value: unknown,
  sessions: ReadonlySet<string>,
  projects: ReadonlySet<string>
): RouterDecision | null {
  if (typeof value !== 'object' || value === null) {
    return null
  }
  const record = value as Record<string, unknown>
  const { action, session, project, cut, question, title } = record
  if (action === 'status') {
    return { action }
  }
  if (action === 'new') {
    return typeof project === 'string' && projects.has(project)
      ? {
          action,
          project,
          cut: typeof cut === 'string' ? cut : '',
          title:
            typeof title === 'string' && title.trim() ? title.trim().slice(0, TITLE_LENGTH) : null
        }
      : null
  }
  if (action === 'ask') {
    return typeof question === 'string' && question.trim()
      ? { action, question: question.trim() }
      : null
  }
  return typeof session === 'string' && sessions.has(session)
    ? sessionDecision(record, session)
    : null
}

/** The router's JSON line, wherever it sits in its reply; null when no valid one is there. */
export function parseRouterDecision(
  reply: string,
  sessions: ReadonlySet<string>,
  projects: ReadonlySet<string> = new Set()
): RouterDecision | null {
  for (const [candidate] of reply.matchAll(FLAT_OBJECT)) {
    try {
      const decision = decisionOf(JSON.parse(candidate), sessions, projects)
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
