import type { RpcClient } from '../transport/rpc/rpc-client-contract'
import { carMessages, carSessions } from './car-sessions'
import { voiceNativeModule } from './voice-native-module'

// Orca Voice fork: the remotes' current session follows the owner (2026-11-30). A message read
// aloud makes its session the current one, so the Puck, the watch or the headset replies to the
// session just heard; so does a message sent from the phone, and the Read button. RemoteHub.follow
// leaves routers out.

export function followReadSession(paneKey: string | null | undefined): void {
  if (paneKey) {
    voiceNativeModule()?.selectRemoteSession(paneKey)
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
      followReadSession(paneOfTarget(hostId, target))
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
