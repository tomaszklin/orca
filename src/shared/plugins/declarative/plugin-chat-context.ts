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

/** OrcaNext: what a chat panel shows in front of its chat's tab title, sent as `ui.chatMark`. */
export type PluginChatMark = {
  /** A plugin icon name. */
  icon: string
  tone: (typeof MARK_TONES)[number]
  /** Its tooltip and accessible name, e.g. `Hold`. */
  label: string
}

const MARK_TONES = ['neutral', 'accent', 'success', 'warning', 'danger'] as const

/** Host-side read of a guest's mark: null clears it, anything malformed is ignored (undefined). */
export function readPluginChatMark(raw: unknown): PluginChatMark | null | undefined {
  if (raw === null) {
    return null
  }
  if (
    !isRecord(raw) ||
    typeof raw.icon !== 'string' ||
    !/^[a-z0-9-]{1,64}$/.test(raw.icon) ||
    typeof raw.label !== 'string' ||
    raw.label.length === 0 ||
    raw.label.length > 40
  ) {
    return undefined
  }
  return {
    icon: raw.icon,
    tone: MARK_TONES.find((tone) => tone === raw.tone) ?? 'neutral',
    label: raw.label
  }
}
