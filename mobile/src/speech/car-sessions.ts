import type { RpcClient } from '../transport/rpc/rpc-client-contract'
import { createCarAgentMessages } from './car-agent-messages'
import { toSpeechText } from './speech-text'

// Orca Voice fork: what the car's screens and their requests share (`car-agents.ts`).

export type HostClient = { hostId: string; client: RpcClient }

export type CarSession = {
  hostId: string
  address: string | null
  /** An Orca chat's session id; replies go there rather than to a terminal. */
  chatSessionId: string | null
  project: string | null
  title: string
}

/** The sessions the car lists, by pane key, and the chats it started (`new:<session id>`). */
export const carSessions = new Map<string, CarSession>()

const STARTED_PREFIX = 'new:'
// An empty chat may never get a host row; it leaves the lists after this.
const STARTED_CHAT_MS = 15 * 60_000

type StartedChat = { paneKey: string; sessionId: string; at: number; sent: boolean }

/** Chats started from the car, a remote or the router, by session id, until the host lists them. */
const startedChats = new Map<string, StartedChat>()
const startedListeners = new Set<() => void>()

/** The temporary pane key of a chat started from the car, until the host lists it. */
export function startedChatKey(sessionId: string): string {
  return `${STARTED_PREFIX}${sessionId}`
}

/** The session id a temporary pane key stands for; null for any other key. */
export function startedChatId(paneKey: string): string | null {
  return paneKey.startsWith(STARTED_PREFIX) ? paneKey.slice(STARTED_PREFIX.length) : null
}

/** Hears every started chat and every first message sent to one, to show them in the lists at once. */
export function onStartedChat(listener: () => void): () => void {
  startedListeners.add(listener)
  return () => startedListeners.delete(listener)
}

/**
 * A chat just started. A chat has no host row before its first turn, so the car's lists show it
 * under its temporary key until then (owner, 2026-12-08: a new session was missing from the list).
 */
export function noteStartedChat(sessionId: string, session: CarSession): string {
  const paneKey = startedChatKey(sessionId)
  carSessions.set(paneKey, session)
  startedChats.set(sessionId, { paneKey, sessionId, at: Date.now(), sent: false })
  startedListeners.forEach((listener) => listener())
  return paneKey
}

/** Its first message went out, so the lists show it working. */
export function noteStartedChatSent(paneKey: string): void {
  const id = startedChatId(paneKey)
  const chat = id ? startedChats.get(id) : undefined
  if (chat && !chat.sent) {
    chat.sent = true
    startedListeners.forEach((listener) => listener())
  }
}

/**
 * The started chats as the car lists sessions, newest first. Ones the host lists (`listed`: their
 * session ids) or that are too old drop out.
 */
export function startedChatRows(listed: ReadonlySet<string>) {
  const now = Date.now()
  for (const [id, chat] of startedChats) {
    if (listed.has(id) || now - chat.at > STARTED_CHAT_MS) {
      startedChats.delete(id)
    }
  }
  return [...startedChats.values()].toReversed().flatMap(({ paneKey, sessionId, sent }) => {
    const session = carSessions.get(paneKey)
    return session
      ? [
          {
            paneKey,
            hostId: session.hostId,
            project: session.project ?? 'Orca',
            title: session.title,
            // Until its first message the chat waits for the owner.
            state: sent ? 'working' : 'waiting',
            model: null,
            effort: null,
            snippet: null,
            canReply: true,
            chatId: sessionId
          }
        ]
      : []
  })
}

/** Each pane's newest message, and the latest few of all, as auto-read handled them. */
export const carMessages = createCarAgentMessages()

const SNIPPET_LENGTH = 400

/** A message as the car shows it: plain speech text, cut short. */
export function carSnippet(markdown: string | null): string | null {
  const text = markdown ? toSpeechText(markdown).trim() : ''
  return text ? text.slice(0, SNIPPET_LENGTH) : null
}

export function clientOf(hosts: readonly HostClient[], hostId: string): RpcClient | undefined {
  return hosts.find((host) => host.hostId === hostId)?.client
}
