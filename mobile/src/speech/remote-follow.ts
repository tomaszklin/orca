import type { RpcClient } from '../transport/rpc/rpc-client-contract'
import { carMessages, carSessions } from './car-sessions'
import { voiceNativeModule } from './voice-native-module'

// Orca Voice fork: the remotes' current session follows the owner (2026-11-30). A message read
// aloud makes its session the current one, so the Puck, the watch or the headset replies to the
// session just heard; so does a message sent from the phone, and the Read button. RemoteHub.follow
// leaves routers out.

export function followReadSession(paneKey: string | null | undefined): void {
  if (paneKey) {
    voiceNativeModule()?.selectRemoteSession(paneKey, false)
  }
}

/** The owner sent a message to `paneKey`: the current session, which the watch shows at once. */
export function followSentSession(paneKey: string | null | undefined): void {
  if (paneKey) {
    voiceNativeModule()?.selectRemoteSession(paneKey, true)
  }
}

/**
 * The phone said it sent the owner's spoken words to `paneKey` (or the router chose it by voice):
 * the Puck and the headset reply there, as after a message read (owner, 2026-12-18). Unlike
 * `followSentSession`, which only moves the watch: a message the phone merely saw sent is not one
 * the owner heard about.
 */
export function followHeardSession(paneKey: string | null | undefined): void {
  if (paneKey) {
    voiceNativeModule()?.heardRemoteSession?.(paneKey)
  }
}

/** `intro` that also makes `paneKey` the remotes' current session, when the message starts. */
export function followingSession<T>(paneKey: string, intro: () => T): () => T {
  return () => {
    followReadSession(paneKey)
    return intro()
  }
}

/** Where a message the phone sent went: an Orca chat's session, or an agent's terminal. */
export type SentTarget = { chat: string } | { terminal: string }

// A chat send names its session in the request envelope (mobile-structured-agent-session-rpc.ts).
const CHAT_SENDS = new Set(['agentSession.send', 'agentSession.queuedMessageSend'])

/** The target of a request that sends the owner's message; null for any other request. */
export function sentMessageTarget(method: string, params: unknown): SentTarget | null {
  if (typeof params !== 'object' || params === null) {
    return null
  }
  const fields = params as Record<string, unknown>
  if (CHAT_SENDS.has(method)) {
    const envelope =
      typeof fields.envelope === 'object'
        ? (fields.envelope as Record<string, unknown> | null)
        : null
    const sessionId = envelope?.sessionId ?? fields.sessionId
    return typeof sessionId === 'string' ? { chat: sessionId } : null
  }
  // Text submitted to an agent's terminal (Enter, or a prompt); plain key presses are not messages.
  if (method === 'terminal.send' && (fields.agentPrompt === true || Boolean(fields.enter))) {
    return typeof fields.terminal === 'string' ? { terminal: fields.terminal } : null
  }
  return null
}

/** The pane a sent message went to, among the sessions the remotes list. */
export function paneOfTarget(hostId: string, target: SentTarget): string | null {
  for (const [paneKey, session] of carSessions) {
    if (session.hostId !== hostId) {
      continue
    }
    if (
      'chat' in target ? session.chatSessionId === target.chat : session.address === target.terminal
    ) {
      return paneKey
    }
  }
  return null
}

/** Every message the phone sends through `client` moves the remotes' current session. */
export function followSentMessages(hostId: string, client: RpcClient): void {
  const send = client.sendRequest
  client.sendRequest = (method, params, options) => {
    const target = sentMessageTarget(method, params)
    if (target) {
      followSentSession(paneOfTarget(hostId, target))
    }
    return send.call(client, method, params, options)
  }
}

/** The Read button: the session of the message it reads, found by its text among recent ones. */
export function followReadText(markdown: string): void {
  const recent = carMessages.recent().find((message) => message.markdown === markdown)
  const newest = [...carSessions.keys()].find((paneKey) => carMessages.get(paneKey) === markdown)
  followReadSession(recent?.paneKey ?? newest)
}

// What another session, a background task or Orca itself puts in a session's latest prompt.
const NOT_THE_OWNER =
  /^(another claude session|<|\[system)|cross-session-message|task-notification/i

/** An agent row's latest prompt when it reads as the owner's own message, else null. */
export function ownerPrompt(prompt: string | null | undefined): string | null {
  const text = prompt?.trim() ?? ''
  return text && !NOT_THE_OWNER.test(text) ? text : null
}

const lastPrompts = new Map<string, string>()
const primedHosts = new Set<string>()

// A row's computer: its pane key is `<hostId>:<the host's own pane key>`.
function hostOfRow(row: { paneKey: string; rawPaneKey?: string }): string {
  return row.rawPaneKey && row.paneKey.endsWith(`:${row.rawPaneKey}`)
    ? row.paneKey.slice(0, row.paneKey.length - row.rawPaneKey.length - 1)
    : row.paneKey.slice(0, Math.max(0, row.paneKey.indexOf(':')))
}

/**
 * A new message from the owner in any session (typed on the phone or the computer, or sent by a
 * remote) shows as that session's new latest prompt, and a new session's first one too: the newest
 * such session becomes the current one on the watch (owner, 2026-11-30). Each computer's first list
 * only primes it: a computer that connected later made all its sessions look new, and the newest
 * of them took the selection (owner, 2026-12-18). The Puck and the headset do not follow this; they
 * reply to the session the owner heard (RemoteHub.current).
 */
export function followNewPrompts(
  rows: readonly {
    paneKey: string
    rawPaneKey?: string
    prompt?: string | null
    updatedAt?: number
  }[]
): void {
  let newest: { paneKey: string; at: number } | null = null
  const seenHosts = new Set<string>()
  for (const row of rows) {
    const host = hostOfRow(row)
    seenHosts.add(host)
    const prompt = ownerPrompt(row.prompt)
    if (!prompt) {
      continue
    }
    const before = lastPrompts.get(row.paneKey)
    lastPrompts.set(row.paneKey, prompt)
    const changed = before === undefined ? primedHosts.has(host) : before !== prompt
    if (changed && (!newest || (row.updatedAt ?? 0) > newest.at)) {
      newest = { paneKey: row.paneKey, at: row.updatedAt ?? 0 }
    }
  }
  for (const host of seenHosts) {
    primedHosts.add(host)
  }
  followSentSession(newest?.paneKey)
}
