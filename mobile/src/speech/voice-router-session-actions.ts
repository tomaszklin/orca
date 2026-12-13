import {
  callAgentSession,
  requestStructuredAgentSessionMutation
} from '../session/native-chat/agent-session/mobile-structured-agent-session-rpc'
import { readCarHistory } from './car-history'
import { sendCarReply } from './car-replies'
import { carMessages, carSessions, clientOf, type HostClient } from './car-sessions'
import { readerLanguage } from './reader-words'
import { toSpeechText } from './speech-text'
import { answerApproval, pendingApproval, type PendingApproval } from './voice-router-approvals'
import type { RouterDecision } from './voice-router-decision'
import { setEffort, setModel, type ChatTarget } from './voice-router-session-options'

// Orca Voice fork: what the router does to one chat (owner, 2026-12-01). A close and an allowed
// permission wait for the owner's spoken yes, since a misheard name would hit the wrong chat.

type Outcome = { ok: boolean; said: string }
export type SessionAction = Extract<
  RouterDecision,
  { action: 'close' | 'read' | 'stop' | 'effort' | 'model' | 'approval' | 'command' }
>

const ANSWER_MS = 90_000
const READ_TIMEOUT_MS = 10_000
const YES = /^(tak|potwierdzam|zatwierdź|zatwierdz|zamknij|zamykaj|dobrze|yes|ok)\b/
const NO = /^(nie|odrzuć|odrzuc|anuluj|stop|no)\b/

type Awaiting =
  | { kind: 'close'; paneKey: string; at: number }
  | { kind: 'approval'; paneKey: string; at: number; approval: PendingApproval }

let awaiting: Awaiting | null = null

const WORDS = {
  pl: {
    confirmClose: (title: string) => `Zamknąć sesję ${title}? Powiedz tak.`,
    kept: (title: string) => `Nie zamykam sesji ${title}.`,
    closed: (title: string) => `Zamknąłem sesję ${title}.`,
    notClosed: (title: string, reason: string) => `Nie zamknąłem sesji ${title}. ${reason}`,
    asks: (title: string, what: string) =>
      `${title} prosi o zgodę: ${what}. Zatwierdzić? Powiedz tak albo nie.`,
    noApproval: (title: string) => `Sesja ${title} nie czeka na zgodę.`,
    noOption: 'Tej prośby nie umiem zatwierdzić głosem.',
    allowed: (title: string) => `Zatwierdziłem w sesji ${title}.`,
    denied: (title: string) => `Odrzuciłem w sesji ${title}.`,
    unknown: (title: string) => `Nie wiem, czy sesja ${title} to przyjęła.`,
    refused: (title: string) => `Sesja ${title} tego nie przyjęła.`,
    stopped: (title: string) => `Zatrzymałem sesję ${title}.`,
    noReply: (title: string) => `W sesji ${title} nie ma jeszcze odpowiedzi.`,
    ran: (title: string, command: string) => `Uruchomiłem /${command} w sesji ${title}.`,
    notChat: (title: string) => `${title} nie jest czatem Orki, tego nie umiem.`,
    offline: 'Komputer nie jest połączony.'
  },
  en: {
    confirmClose: (title: string) => `Close the session ${title}? Say yes.`,
    kept: (title: string) => `Keeping the session ${title}.`,
    closed: (title: string) => `Closed the session ${title}.`,
    notClosed: (title: string, reason: string) => `Did not close ${title}. ${reason}`,
    asks: (title: string, what: string) => `${title} asks: ${what}. Allow it? Say yes or no.`,
    noApproval: (title: string) => `${title} waits for no permission.`,
    noOption: "That request can't be answered by voice.",
    allowed: (title: string) => `Allowed in ${title}.`,
    denied: (title: string) => `Refused in ${title}.`,
    unknown: (title: string) => `Not sure ${title} took it.`,
    refused: (title: string) => `${title} did not take it.`,
    stopped: (title: string) => `Stopped ${title}.`,
    noReply: (title: string) => `${title} has no reply yet.`,
    ran: (title: string, command: string) => `Ran /${command} in ${title}.`,
    notChat: (title: string) => `${title} is not an Orca chat; that I can't do.`,
    offline: 'The computer is not connected.'
  }
}

const words = () => WORDS[readerLanguage() === 'pl' ? 'pl' : 'en']

function chatOf(hosts: readonly HostClient[], paneKey: string): ChatTarget | Outcome {
  const said = words()
  const target = carSessions.get(paneKey)
  const title = target?.title ?? 'Agent'
  const client = target ? clientOf(hosts, target.hostId) : undefined
  if (!target?.chatSessionId) {
    return { ok: false, said: said.notChat(title) }
  }
  return client
    ? { title, sessionId: target.chatSessionId, client }
    : { ok: false, said: `${said.refused(title)} ${said.offline}` }
}

async function answered(
  chat: ChatTarget,
  approval: PendingApproval,
  allow: boolean
): Promise<Outcome> {
  const said = words()
  const optionId = allow ? approval.allowId : approval.denyId
  if (!optionId) {
    return { ok: false, said: said.noOption }
  }
  const result = await answerApproval(chat.client, chat.sessionId, approval, optionId)
  if (result === 'accepted') {
    return { ok: true, said: allow ? said.allowed(chat.title) : said.denied(chat.title) }
  }
  return {
    ok: false,
    said: result === 'unknown' ? said.unknown(chat.title) : said.refused(chat.title)
  }
}

/** Whether "Close …?" or "Allow …?" still waits for the owner's yes or no. */
export function isAnswerAwaited(): boolean {
  return awaiting !== null && Date.now() - awaiting.at <= ANSWER_MS
}

/**
 * The owner's yes or no to "Close …?" or "Allow …?", decided on the phone without the router. Null
 * when nothing waits or the words are something else; what waited is dropped either way.
 */
export async function answerAwaiting(
  hosts: readonly HostClient[],
  spoken: string
): Promise<(Outcome & { closed: string | null }) | null> {
  const waited = awaiting
  awaiting = null
  if (!waited || Date.now() - waited.at > ANSWER_MS) {
    return null
  }
  const answer = spoken
    .toLocaleLowerCase()
    .replace(/[^\p{L}\s]/gu, '')
    .trim()
  const yes = YES.test(answer)
  if (!yes && !NO.test(answer)) {
    return null
  }
  const chat = chatOf(hosts, waited.paneKey)
  if (!('client' in chat)) {
    return { ...chat, closed: null }
  }
  const said = words()
  if (waited.kind === 'approval') {
    return { ...(await answered(chat, waited.approval, yes)), closed: null }
  }
  if (!yes) {
    return { ok: true, closed: null, said: said.kept(chat.title) }
  }
  return closeChat(chat, waited.paneKey)
}

/**
 * Closes a chat at once, with no question: "Orka zamknij sesję" said in the session itself in the
 * car (owner, 2026-12-10), where no misheard name can pick the wrong one.
 */
export async function closeSession(
  hosts: readonly HostClient[],
  paneKey: string
): Promise<Outcome & { closed: string | null }> {
  const chat = chatOf(hosts, paneKey)
  return 'client' in chat ? closeChat(chat, paneKey) : { ...chat, closed: null }
}

async function closeChat(
  chat: ChatTarget,
  paneKey: string
): Promise<Outcome & { closed: string | null }> {
  const said = words()
  try {
    await callAgentSession(
      chat.client,
      'agentSession.close',
      { sessionId: chat.sessionId },
      READ_TIMEOUT_MS
    )
  } catch (error) {
    const reason = error instanceof Error ? error.message : ''
    return { ok: false, closed: null, said: said.notClosed(chat.title, reason) }
  }
  return { ok: true, closed: paneKey, said: said.closed(chat.title) }
}

async function approval(chat: ChatTarget, paneKey: string, answer: 'allow' | 'deny' | null) {
  const said = words()
  const pending = await pendingApproval(chat.client, chat.sessionId)
  if (!pending) {
    return { ok: false, said: said.noApproval(chat.title) }
  }
  if (answer === 'deny') {
    return answered(chat, pending, false)
  }
  awaiting = { kind: 'approval', paneKey, at: Date.now(), approval: pending }
  return { ok: false, said: said.asks(chat.title, pending.what || chat.title) }
}

async function stop(chat: ChatTarget): Promise<Outcome> {
  const said = words()
  const history = await callAgentSession<{ page?: { fence?: number }; fence?: number }>(
    chat.client,
    'agentSession.history',
    { sessionId: chat.sessionId, direction: 'tail', limit: 1 },
    READ_TIMEOUT_MS
  )
  const fence = history.page?.fence ?? history.fence
  const result =
    typeof fence === 'number'
      ? await requestStructuredAgentSessionMutation<unknown>({
          client: chat.client,
          method: 'agentSession.cancel',
          fingerprintMethod: 'agentSession.cancel',
          sessionId: chat.sessionId,
          expectedRuntimeFence: fence,
          fields: {}
        })
      : null
  if (result?.status === 'accepted') {
    return { ok: true, said: said.stopped(chat.title) }
  }
  return {
    ok: false,
    said: result?.status === 'unknown' ? said.unknown(chat.title) : said.refused(chat.title)
  }
}

async function read(chat: ChatTarget, paneKey: string): Promise<Outcome> {
  const said = words()
  const noted = carMessages.get(paneKey)
  const latest =
    noted ??
    (await readCarHistory(chat.client, chat.sessionId)
      .then((messages) => messages.find((message) => !message.fromUser)?.markdown ?? null)
      .catch(() => null))
  return latest
    ? { ok: true, said: `${chat.title}: ${toSpeechText(latest)}` }
    : { ok: false, said: said.noReply(chat.title) }
}

/** Runs the router's decision for one chat; `closed` names a chat that is gone now. */
export async function runSessionAction(
  hosts: readonly HostClient[],
  paneKey: string,
  decision: SessionAction
): Promise<Outcome> {
  if (decision.action === 'close') {
    awaiting = { kind: 'close', paneKey, at: Date.now() }
    return { ok: false, said: words().confirmClose(carSessions.get(paneKey)?.title ?? 'Agent') }
  }
  const chat = chatOf(hosts, paneKey)
  if (!('client' in chat)) {
    return chat
  }
  switch (decision.action) {
    case 'read':
      return read(chat, paneKey)
    case 'stop':
      return stop(chat)
    case 'effort':
      return setEffort(chat, decision.level)
    case 'model':
      return setModel(chat, decision.model)
    case 'approval':
      return approval(chat, paneKey, decision.answer)
    case 'command': {
      const result = await sendCarReply(
        chat.client,
        { chatSessionId: chat.sessionId, address: null },
        `/${decision.command}`
      )
      return result.outcome === 'sent'
        ? { ok: true, said: words().ran(chat.title, decision.command) }
        : { ok: false, said: words().refused(chat.title) }
    }
  }
}
