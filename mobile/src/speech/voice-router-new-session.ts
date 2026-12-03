import { carReplyWords, sendCarReply, type CarReplyResult } from './car-replies'
import { createCarSession } from './car-new-session'
import { carSessions, clientOf, type CarSession, type HostClient } from './car-sessions'
import { readerLanguage } from './reader-words'
import type { RouterCandidate, RouterProject } from './voice-router-request'

// Orca Voice fork: a session the router starts (owner, 2026-12-01): "PrivateChat, nowa sesja, …".

type Started = { ok: boolean; said: string; paneKey: string | null }

const FIRST_SEND_TRIES = 3
const FIRST_SEND_RETRY_MS = 1_500

// A chat has no worktree.ps row before its first turn, so until then the router lists it itself.
let pending: { candidate: RouterCandidate; sessionId: string } | null = null

const WORDS = {
  pl: {
    title: 'Nowa sesja',
    called: (project: string, title: string | null) =>
      title ? `nową sesję „${title}” w ${project}` : `nową sesję w ${project}`,
    created: (session: string) => `Utworzyłem ${session}. Powiedz pierwszą wiadomość.`,
    sent: (session: string, text: string) => `Utworzyłem ${session} i wysłałem: ${text}`,
    notSent: (session: string, reason: string, text: string) =>
      `Utworzyłem ${session}, ale nie wysłałem. ${reason} Treść: ${text}`,
    notCreated: (project: string, reason: string) => `Nie utworzyłem sesji w ${project}. ${reason}`,
    text: (text: string) => ` Treść: ${text}`,
    // The phone may not rename a chat itself; the chat does it with Orca's command.
    rename: (title: string) =>
      `Nadaj temu czatowi nazwę „${title}” poleceniem orca chat rename i nie wspominaj o tym w odpowiedzi.`
  },
  en: {
    title: 'New session',
    called: (project: string, title: string | null) =>
      title ? `the new session "${title}" in ${project}` : `a new session in ${project}`,
    created: (session: string) => `Created ${session}. Say the first message.`,
    sent: (session: string, text: string) => `Created ${session}, sent: ${text}`,
    notSent: (session: string, reason: string, text: string) =>
      `Created ${session}, but not sent. ${reason} Text: ${text}`,
    notCreated: (project: string, reason: string) =>
      `No session was created in ${project}. ${reason}`,
    text: (text: string) => ` Text: ${text}`,
    rename: (title: string) =>
      `Name this chat "${title}" with orca chat rename, and don't mention it in your reply.`
  }
}

const words = () => WORDS[readerLanguage() === 'pl' ? 'pl' : 'en']

/** The router's new chat while the host does not list it yet. */
export function pendingRouterSession(): RouterCandidate | null {
  return pending?.candidate ?? null
}

/** Once the host lists the new chat: its temporary key and its own pane key. */
export function listedRouterSession(
  paneKeyOf: (sessionId: string) => string | undefined
): { from: string; to: string } | null {
  const listed = pending ? paneKeyOf(pending.sessionId) : undefined
  if (!pending || !listed) {
    return null
  }
  const from = pending.candidate.paneKey
  pending = null
  return { from, to: listed }
}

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
  const paneKey = `new:${created.sessionId}`
  const target: CarSession = {
    hostId: project.hostId,
    address: null,
    chatSessionId: created.sessionId,
    project: project.name,
    title: title ?? said.title
  }
  carSessions.set(paneKey, target)
  pending = {
    candidate: {
      paneKey,
      project: project.name,
      title: title ?? said.title,
      state: null,
      asked: null,
      topic: null
    },
    sessionId: created.sessionId
  }
  const first = [title ? said.rename(title) : '', text].filter(Boolean).join('\n\n')
  const result = first ? await sendFirst(client, target, first, sleep) : null
  if (!text) {
    return { ok: true, paneKey, said: said.created(session) }
  }
  return result?.outcome === 'sent'
    ? { ok: true, paneKey, said: said.sent(session, text) }
    : { ok: false, paneKey, said: said.notSent(session, result ? carReplyWords(result) : '', text) }
}
