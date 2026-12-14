/** OrcaNext: the agent chat a `placement: "chat"` panel sits in, sent as `ui.hydrate.chat` and `ui.chat`. */
export type PluginChatContext = {
  /** Orca's id for the chat session. */
  sessionId: string
  /** The chat's agent, e.g. `claude` or `codex`. */
  agent: string
  /** null until Orca has heard a status from the agent. */
  status: 'working' | 'blocked' | 'waiting' | 'done' | null
  /** null while the agent has reported no context use yet. */
  context: {
    /** null, with the window, when the agent states only a percentage. */
    usedTokens: number | null
    windowTokens: number | null
    percentage: number
    estimated: boolean
  } | null
  workspaceId: string | null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function finite(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function isStatus(value: unknown): value is NonNullable<PluginChatContext['status']> {
  return value === 'working' || value === 'blocked' || value === 'waiting' || value === 'done'
}

/** Guest-side read of a host value; anything malformed reads as no chat. */
export function readPluginChatContext(raw: unknown): PluginChatContext | null {
  if (!isRecord(raw) || typeof raw.sessionId !== 'string' || typeof raw.agent !== 'string') {
    return null
  }
  const context = isRecord(raw.context) ? raw.context : null
  const percentage = context ? finite(context.percentage) : null
  return {
    sessionId: raw.sessionId,
    agent: raw.agent,
    status: isStatus(raw.status) ? raw.status : null,
    context:
      context && percentage !== null
        ? {
            usedTokens: finite(context.usedTokens),
            windowTokens: finite(context.windowTokens),
            percentage,
            estimated: context.estimated === true
          }
        : null,
    workspaceId: typeof raw.workspaceId === 'string' ? raw.workspaceId : null
  }
}

/** OrcaNext: a short text (an emoji) a chat panel puts before its chat's name, sent as `ui.chatMark`. */
export type PluginChatMark = string

/** Host-side read of a guest's mark: null clears it, anything malformed is ignored (undefined). */
export function readPluginChatMark(raw: unknown): PluginChatMark | null | undefined {
  if (raw === null) {
    return null
  }
  return typeof raw === 'string' && raw.trim() === raw && raw.length > 0 && raw.length <= 8
    ? raw
    : undefined
}

/** OrcaNext: the mark each chat shows for its agent's state when no mark of its own is set. */
export type PluginChatStatusMarks = { working?: string; waiting?: string; done?: string }

/** Host-side read of a guest's status marks: null clears them, anything malformed is ignored. */
export function readPluginChatStatusMarks(raw: unknown): PluginChatStatusMarks | null | undefined {
  if (raw === null) {
    return null
  }
  if (!isRecord(raw)) {
    return undefined
  }
  const marks: PluginChatStatusMarks = {}
  for (const state of ['working', 'waiting', 'done'] as const) {
    const mark = readPluginChatMark(raw[state] ?? null)
    if (mark === undefined) {
      return undefined
    }
    if (mark !== null) {
      marks[state] = mark
    }
  }
  return marks
}
