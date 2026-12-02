import { readerLanguage } from './reader-words'
import type { RouterCandidate } from './voice-router-request'

// Orca Voice fork: "co się dzieje?" answered from the session list, without asking each chat
// (owner, 2026-12-01). Sessions that wait for the owner come first.

const NAMED_STATES = ['blocked', 'waiting', 'working'] as const
const MAX_NAMED = 6

const WORDS = {
  pl: {
    blocked: 'Czekają na zgodę',
    waiting: 'Czekają na ciebie',
    working: 'Pracują',
    done: (count: number) => `Skończone: ${count}.`,
    more: (count: number) => ` i ${count} innych`,
    none: 'Nie ma żadnych sesji.'
  },
  en: {
    blocked: 'Waiting for a permission',
    waiting: 'Waiting for you',
    working: 'Working',
    done: (count: number) => `Done: ${count}.`,
    more: (count: number) => ` and ${count} more`,
    none: 'There are no sessions.'
  }
}

/** A short spoken summary: who waits for the owner, who works, and how many are done. */
export function routerStatus(candidates: readonly RouterCandidate[]): string {
  const said = WORDS[readerLanguage() === 'pl' ? 'pl' : 'en']
  const parts = NAMED_STATES.flatMap((state) => {
    const titles = candidates
      .filter((candidate) => candidate.state === state)
      .map(({ title }) => title)
    if (titles.length === 0) {
      return []
    }
    const rest = titles.length > MAX_NAMED ? said.more(titles.length - MAX_NAMED) : ''
    return [`${said[state]}: ${titles.slice(0, MAX_NAMED).join(', ')}${rest}.`]
  })
  const done = candidates.filter((candidate) => candidate.state === 'done').length
  if (done > 0) {
    parts.push(said.done(done))
  }
  return parts.length > 0 ? parts.join(' ') : said.none
}
