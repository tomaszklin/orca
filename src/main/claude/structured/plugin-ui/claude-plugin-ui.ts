import type { StructuredAgentSessionPluginUi } from '../../../native-chat/agent-session-wire/providers/structured-agent-session-adapter'
import type { ClaudeSession } from '../claude-structured-session-state'

type Listener = (instances: unknown) => void

// Keyed by session id, so a restarted Claude process keeps its chat's subscribers.
const listeners = new Map<string, Set<Listener>>()

/** Takes a `ui_invalidate` frame away from the journal and tells the chat's band to draw again. */
export function takeClaudePluginUiInvalidate(
  sessionId: string,
  message: Record<string, unknown>
): boolean {
  if (message.type !== 'system' || message.subtype !== 'ui_invalidate') {
    return false
  }
  for (const listener of listeners.get(sessionId) ?? []) {
    listener(message.instances ?? null)
  }
  return true
}

export function createClaudePluginUi(
  sessions: ReadonlyMap<string, ClaudeSession>
): StructuredAgentSessionPluginUi {
  return {
    request: (sessionId, body) => {
      const connection = sessions.get(sessionId)?.connection
      const draw = connection?.closed ? undefined : connection?.mcp?.pluginUi
      if (!draw) {
        throw new Error('Claude is not running in this chat.')
      }
      return draw(body)
    },
    subscribe: (sessionId, listener) => {
      const set = listeners.get(sessionId) ?? new Set()
      listeners.set(sessionId, set.add(listener))
      return () => {
        set.delete(listener)
        if (set.size === 0 && listeners.get(sessionId) === set) {
          listeners.delete(sessionId)
        }
      }
    }
  }
}
