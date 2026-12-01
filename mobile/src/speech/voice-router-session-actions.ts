import {
  callAgentSession,
  requestStructuredAgentSessionMutation
} from '../session/native-chat/agent-session/mobile-structured-agent-session-rpc'
import { carSessions, clientOf, type HostClient } from './car-sessions'
import { readerLanguage } from './reader-words'
import type { EffortLevel } from './voice-router-decision'

// Orca Voice fork: the router closes a chat and sets a chat's reasoning effort (owner, 2026-12-01).
// A close waits for the owner's spoken yes, since a misheard name would close the wrong chat.

type Outcome = { ok: boolean; said: string }

const CLOSE_ANSWER_MS = 90_000
const READ_TIMEOUT_MS = 10_000
const YES = /^(tak|potwierdzam|zamknij|zamykaj|yes|ok)\b/
const NO = /^(nie|anuluj|stop|no)\b/

let awaitingClose: { paneKey: string; at: number } | null = null

const WORDS = {
  pl: {
    level: {
      low: 'niskie',
      medium: 'średnie',
      high: 'wysokie',
      xhigh: 'bardzo wysokie',
      max: 'maksymalne'
    },
    confirm: (title: string) => `Zamknąć sesję ${title}? Powiedz tak.`,
    kept: (title: string) => `Nie zamykam sesji ${title}.`,
    closed: (title: string) => `Zamknąłem sesję ${title}.`,
    notClosed: (title: string, reason: string) => `Nie zamknąłem sesji ${title}. ${reason}`,
    notChat: (title: string) => `${title} nie jest czatem Orki, tego nie umiem.`,
    effortSet: (title: string, level: string) => `Ustawiłem rozumowanie ${level} w sesji ${title}.`,
    effortUnknown: (title: string) => `Nie wiem, czy rozumowanie w sesji ${title} się zmieniło.`,
    effortRefused: (title: string, level: string) =>
      `Sesja ${title} nie przyjęła rozumowania ${level}.`,
    offline: 'Komputer nie jest połączony.',
    oldHost: 'Zaktualizuj Orkę na komputerze.'
  },
  en: {
    level: { low: 'low', medium: 'medium', high: 'high', xhigh: 'extra high', max: 'max' },
    confirm: (title: string) => `Close the session ${title}? Say yes.`,
    kept: (title: string) => `Keeping the session ${title}.`,
    closed: (title: string) => `Closed the session ${title}.`,
    notClosed: (title: string, reason: string) => `Did not close ${title}. ${reason}`,
    notChat: (title: string) => `${title} is not an Orca chat; that I can't do.`,
    effortSet: (title: string, level: string) => `Effort in ${title} is now ${level}.`,
    effortUnknown: (title: string) => `Not sure the effort in ${title} changed.`,
    effortRefused: (title: string, level: string) => `${title} refused the ${level} effort.`,
    offline: 'The computer is not connected.',
    oldHost: 'Update Orca on the computer.'
  }
}

const words = () => WORDS[readerLanguage() === 'pl' ? 'pl' : 'en']

function chatOf(hosts: readonly HostClient[], paneKey: string) {
  const target = carSessions.get(paneKey)
  const title = target?.title ?? 'Agent'
  const client = target ? clientOf(hosts, target.hostId) : undefined
  return { title, sessionId: target?.chatSessionId ?? null, client }
}

/** The router chose a chat to close: it is closed only after the owner's yes. */
export function askToClose(paneKey: string): Outcome {
  awaitingClose = { paneKey, at: Date.now() }
  return { ok: false, said: words().confirm(carSessions.get(paneKey)?.title ?? 'Agent') }
}

/**
 * The owner's answer to "Close …?", decided on the phone without the router. Null when no close
 * waits or the words are something else; the waiting close is dropped either way.
 */
export async function answerToClose(
  hosts: readonly HostClient[],
  spoken: string
): Promise<(Outcome & { closed: string | null }) | null> {
  const waiting = awaitingClose
  awaitingClose = null
  if (!waiting || Date.now() - waiting.at > CLOSE_ANSWER_MS) {
    return null
  }
  const answer = spoken
    .toLocaleLowerCase()
    .replace(/[^\p{L}\s]/gu, '')
    .trim()
  if (NO.test(answer)) {
    return {
      ok: true,
      closed: null,
      said: words().kept(carSessions.get(waiting.paneKey)?.title ?? 'Agent')
    }
  }
  if (!YES.test(answer)) {
    return null
  }
  const said = words()
  const { title, sessionId, client } = chatOf(hosts, waiting.paneKey)
  if (!sessionId) {
    return { ok: false, closed: null, said: said.notChat(title) }
  }
  if (!client) {
    return { ok: false, closed: null, said: said.notClosed(title, said.offline) }
  }
  try {
    await callAgentSession(client, 'agentSession.close', { sessionId }, READ_TIMEOUT_MS)
  } catch (error) {
    const reason = error instanceof Error ? error.message : ''
    return { ok: false, closed: null, said: said.notClosed(title, reason) }
  }
  return { ok: true, closed: waiting.paneKey, said: said.closed(title) }
}

/** Sets a chat's reasoning effort, as the chat's own effort picker does. */
export async function setEffort(
  hosts: readonly HostClient[],
  paneKey: string,
  level: EffortLevel
): Promise<Outcome> {
  const said = words()
  const name = said.level[level]
  const { title, sessionId, client } = chatOf(hosts, paneKey)
  if (!sessionId) {
    return { ok: false, said: said.notChat(title) }
  }
  if (!client) {
    return { ok: false, said: said.effortRefused(title, name) + ' ' + said.offline }
  }
  const history = await callAgentSession<{ page?: { fence?: number }; fence?: number }>(
    client,
    'agentSession.history',
    { sessionId, direction: 'tail', limit: 1 },
    READ_TIMEOUT_MS
  )
  const fence = history.page?.fence ?? history.fence
  if (typeof fence !== 'number') {
    return { ok: false, said: said.oldHost }
  }
  const result = await requestStructuredAgentSessionMutation<unknown>({
    client,
    method: 'agentSession.setOption',
    fingerprintMethod: 'agentSession.setOption',
    sessionId,
    expectedRuntimeFence: fence,
    fields: { key: 'effort', value: level }
  })
  if (result.status === 'accepted') {
    return { ok: true, said: said.effortSet(title, name) }
  }
  return {
    ok: false,
    said: result.status === 'unknown' ? said.effortUnknown(title) : said.effortRefused(title, name)
  }
}
