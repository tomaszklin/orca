import { useSyncExternalStore } from 'react'
import { useAppStore } from '@/store/index'
import { chatPaneKey } from '../../../../../shared/agent-session/view/chat-pane-address'

/**
 * OrcaNext: a state the person gives a chat over its agent's own. `hold` is Orca's Sleep for that
 * chat; `closed` and `dropped` are kept here (localStorage) and end, like hold, when the chat works again.
 */
export type ChatUserState = 'hold' | 'closed' | 'dropped'
export type ChatMarkedState = Exclude<ChatUserState, 'hold'>

const STORAGE_KEY = 'orcanext.chatUserStates'
const listeners = new Set<() => void>()
let marked: Record<string, ChatMarkedState> = load()

function load(): Record<string, ChatMarkedState> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')
    return typeof parsed === 'object' && parsed !== null
      ? Object.fromEntries(
          Object.entries(parsed).filter(
            (entry): entry is [string, ChatMarkedState] =>
              entry[1] === 'closed' || entry[1] === 'dropped'
          )
        )
      : {}
  } catch {
    return {}
  }
}

export function setChatMarkedState(sessionId: string, state: ChatMarkedState | null): void {
  if ((marked[sessionId] ?? null) === state) {
    return
  }
  const { [sessionId]: _old, ...others } = marked
  marked = state ? { ...others, [sessionId]: state } : others
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(marked))
  } catch {
    // Blocked storage: the state still shows during this run.
  }
  for (const listener of listeners) {
    listener()
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useMarkedChatStates(): Record<string, ChatMarkedState> {
  return useSyncExternalStore(subscribe, () => marked)
}

/** The chat's user state: a mark it was given, else hold while Orca has it asleep. */
export function useChatUserState(sessionId: string | undefined): ChatUserState | null {
  const asleep = useAppStore(
    (s) =>
      sessionId !== undefined &&
      typeof s.structuredChatSleptAtByPaneKey[chatPaneKey(sessionId)] === 'number'
  )
  const mark = useSyncExternalStore(subscribe, () =>
    sessionId === undefined ? undefined : marked[sessionId]
  )
  return mark ?? (asleep ? 'hold' : null)
}
