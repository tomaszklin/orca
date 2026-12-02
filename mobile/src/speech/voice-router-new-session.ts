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
    created: (project: string) => `Utworzyłem nową sesję w ${project}. Powiedz pierwszą wiadomość.`,
    sent: (project: string, text: string) =>
      `Utworzyłem nową sesję w ${project} i wysłałem: ${text}`,
    notSent: (project: string, reason: string, text: string) =>
      `Utworzyłem nową sesję w ${project}, ale nie wysłałem. ${reason} Treść: ${text}`,
    notCreated: (project: string, reason: string) => `Nie utworzyłem sesji w ${project}. ${reason}`,
    text: (text: string) => ` Treść: ${text}`
  },
  en: {
    title: 'New session',
    created: (project: string) => `New session in ${project}. Say the first message.`,
    sent: (project: string, text: string) => `New session in ${project}, sent: ${text}`,
    notSent: (project: string, reason: string, text: string) =>
      `New session in ${project}, but not sent. ${reason} Text: ${text}`,
    notCreated: (project: string, reason: string) =>
      `No session was created in ${project}. ${reason}`,
    text: (text: string) => ` Text: ${text}`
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
  sleep: (ms: number) => Promise<void>
): Promise<Started> {
  const said = words()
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
    title: said.title
  }
  carSessions.set(paneKey, target)
  pending = {
    candidate: {
      paneKey,
      project: project.name,
      title: said.title,
      state: null,
      asked: null,
      topic: null
    },
    sessionId: created.sessionId
  }
  if (!text) {
    return { ok: true, paneKey, said: said.created(project.name) }
  }
  const result = await sendFirst(client, target, text, sleep)
  return result.outcome === 'sent'
    ? { ok: true, paneKey, said: said.sent(project.name, text) }
    : { ok: false, paneKey, said: said.notSent(project.name, carReplyWords(result), text) }
}
