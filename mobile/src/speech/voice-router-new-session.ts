import { carReplyWords, sendCarReply, type CarReplyResult } from './car-replies'
import { createCarSession } from './car-new-session'
import {
  clientOf,
  noteStartedChat,
  noteStartedChatSent,
  type CarSession,
  type HostClient
} from './car-sessions'
import { readerLanguage } from './reader-words'
import { pauseAfter } from './voice-router-words'
import type { RouterProject } from './voice-router-request'

// Orca Voice fork: a session the router starts (owner, 2026-12-01): "PrivateChat, nowa sesja, …".

type Started = { ok: boolean; said: string; paneKey: string | null }

const FIRST_SEND_TRIES = 3
const FIRST_SEND_RETRY_MS = 1_500

const WORDS = {
  pl: {
    title: 'Nowa sesja',
    called: (project: string, title: string | null) =>
      title ? `nową sesję „${title}” w ${project}` : `nową sesję w ${project}`,
    created: (session: string) => `Utworzyłem ${session}. Powiedz pierwszą wiadomość.`,
    askFirst: (session: string) => `Założę ${session}. Jaka ma być pierwsza wiadomość?`,
    sent: (session: string, text: string) =>
      `${pauseAfter(`Utworzyłem ${session} i wysłałem`)}${text}`,
    notSent: (session: string, reason: string, text: string) =>
      `Utworzyłem ${session}, ale nie wysłałem. ${pauseAfter(reason)}Treść: ${text}`,
    notCreated: (project: string, reason: string) => `Nie utworzyłem sesji w ${project}. ${reason}`,
    text: (text: string) => `\n\nTreść: ${text}`,
    // The phone may not rename a chat itself; the chat does it with Orca's command.
    rename: (title: string) =>
      `Nadaj temu czatowi nazwę „${title}” poleceniem orca chat rename i nie wspominaj o tym w odpowiedzi.`
  },
  en: {
    title: 'New session',
    called: (project: string, title: string | null) =>
      title ? `the new session "${title}" in ${project}` : `a new session in ${project}`,
    created: (session: string) => `Created ${session}. Say the first message.`,
    askFirst: (session: string) => `I'll start ${session}. What's the first message?`,
    sent: (session: string, text: string) => `${pauseAfter(`Created ${session}, sent`)}${text}`,
    notSent: (session: string, reason: string, text: string) =>
      `Created ${session}, but not sent. ${pauseAfter(reason)}Text: ${text}`,
    notCreated: (project: string, reason: string) =>
      `No session was created in ${project}. ${reason}`,
    text: (text: string) => `\n\nText: ${text}`,
    rename: (title: string) =>
      `Name this chat "${title}" with orca chat rename, and don't mention it in your reply.`
  }
}

const words = () => WORDS[readerLanguage() === 'pl' ? 'pl' : 'en']

// A chat this new may not have the fence a send needs yet.
async function sendFirst(
  client: Parameters<typeof sendCarReply>[0],
  target: CarSession,
  text: string,
  sleep: (ms: number) => Promise<void>
): Promise<CarReplyResult> {
  let result = await sendCarReply(client, target, text)
  for (let tries = 1; result.outcome === 'old-host' && tries < FIRST_SEND_TRIES; tries += 1) {
    await sleep(FIRST_SEND_RETRY_MS)
    result = await sendCarReply(client, target, text)
  }
  return result
}

/** The phone's question for the first message of a new session, which it starts once it has one. */
export function firstMessageQuestion(project: RouterProject, title: string | null): string {
  const said = words()
  return said.askFirst(said.called(project.name, title))
}

/** A new Claude chat in the project, with `text` as its first message when there is any. */
export async function startRouterSession(
  hosts: readonly HostClient[],
  project: RouterProject,
  text: string,
  sleep: (ms: number) => Promise<void>,
  title: string | null = null
): Promise<Started> {
  const said = words()
  const session = said.called(project.name, title)
  const client = clientOf(hosts, project.hostId)
  const created = await createCarSession(client, project.worktreeId)
  if ('error' in created || !client) {
    const reason = 'error' in created ? created.error : ''
    const lost = text ? said.text(text) : ''
    return { ok: false, paneKey: null, said: `${said.notCreated(project.name, reason)}${lost}` }
  }
  const target: CarSession = {
    hostId: project.hostId,
    address: null,
    chatSessionId: created.sessionId,
    project: project.name,
    title: title ?? said.title
  }
  // Listed at once, also among the router's choices, as the host lists it only after its first turn.
  const paneKey = noteStartedChat(created.sessionId, target)
  const first = [title ? said.rename(title) : '', text].filter(Boolean).join('\n\n')
  const result = first ? await sendFirst(client, target, first, sleep) : null
  if (result?.outcome === 'sent') {
    noteStartedChatSent(paneKey)
  }
  if (!text) {
    return { ok: true, paneKey, said: said.created(session) }
  }
  return result?.outcome === 'sent'
    ? { ok: true, paneKey, said: said.sent(session, text) }
    : { ok: false, paneKey, said: said.notSent(session, result ? carReplyWords(result) : '', text) }
}
