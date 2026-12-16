/** OrcaNext: the agent chat a `placement: "chat"` panel sits in, sent as `ui.hydrate.chat` and `ui.chat`. */
export type PluginChatContext = {
  /** Orca's id for the chat session. */
  sessionId: string
  /** The chat's agent, e.g. `claude` or `codex`. */
  agent: string
  /** OrcaNext: the chat's name as its tab shows it; null when Orca has none yet. */
  title: string | null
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
  /** OrcaNext: a state the person gave the chat over its agent's own; null when none. */
  userState: PluginChatUserState | null
}

/** OrcaNext: `hold` is Orca's Sleep for the chat; `closed` and `dropped` are marks. */
export const PLUGIN_CHAT_USER_STATES = ['hold', 'closed', 'dropped'] as const
export type PluginChatUserState = (typeof PLUGIN_CHAT_USER_STATES)[number]

/** Host-side read of a guest's chat state: null clears it, anything else unknown is ignored. */
export function readPluginChatUserState(raw: unknown): PluginChatUserState | null | undefined {
  return raw === null ? null : PLUGIN_CHAT_USER_STATES.find((state) => state === raw)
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
    title: typeof raw.title === 'string' ? raw.title : null,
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
    workspaceId: typeof raw.workspaceId === 'string' ? raw.workspaceId : null,
    userState: readPluginChatUserState(raw.userState) ?? null
  }
}
