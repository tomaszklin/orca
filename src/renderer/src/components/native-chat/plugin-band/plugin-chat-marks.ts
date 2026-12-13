import { useEffect, useSyncExternalStore } from 'react'
import type { PluginChatMark } from '../../../../../shared/plugins/declarative/plugin-chat-context'
import { useAppStore } from '@/store/index'
import { findRenamableUnifiedTab } from '@/store/terminals/tabs/presentation/renamable-unified-tab'
import { useStructuredChatTabNaming } from '@/runtime/native-chat/naming/structured-conversation-name'

/**
 * OrcaNext: a chat plugin's mark (an emoji) rides in the chat's saved name, as `<mark> <name>`, so
 * tabs, sidebars, phones and `orca agent list` all show it. The mark last written is kept per
 * session (localStorage) so it can be taken off again, also after a restart.
 */
const STORAGE_KEY = 'orcanext.pluginChatNameMarks'
const listeners = new Set<() => void>()
// What each chat's plugin asks for now (this run), and what its name carries.
const wanted = new Map<string, PluginChatMark | null>()
let written: Record<string, PluginChatMark> = load()

function load(): Record<string, PluginChatMark> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')
    return typeof parsed === 'object' && parsed !== null
      ? Object.fromEntries(
          Object.entries(parsed).filter(
            (entry): entry is [string, string] => typeof entry[1] === 'string'
          )
        )
      : {}
  } catch {
    return {}
  }
}

function remember(sessionId: string, mark: PluginChatMark | null): void {
  const { [sessionId]: _old, ...others } = written
  written = mark ? { ...others, [sessionId]: mark } : others
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(written))
  } catch {
    // Blocked storage: the mark still comes off during this run.
  }
}

export function setPluginChatMark(sessionId: string, mark: PluginChatMark | null): void {
  wanted.set(sessionId, mark)
  for (const listener of listeners) {
    listener()
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The name with `mark` in place of the mark it carried; null while there is nothing to change. */
export function markedChatName(
  name: string,
  carried: PluginChatMark | undefined,
  mark: PluginChatMark | null
): string | null {
  const base = carried && name.startsWith(`${carried} `) ? name.slice(carried.length + 1) : name
  const next = mark ? `${mark} ${base}` : base
  return next === name ? null : next
}

/** Keeps the shown chat's name carrying the mark its plugin asks for. */
export function usePluginChatNameMark(sessionId: string, tabId: string): void {
  const mark = useSyncExternalStore(subscribe, () => wanted.get(sessionId))
  const tab = useAppStore((s) => findRenamableUnifiedTab(s.unifiedTabsByWorktree, tabId))
  const name = useStructuredChatTabNaming(tab).name
  useEffect(() => {
    // Unnamed chats wait: Orca's own naming skips a chat that already has a name.
    if (mark === undefined || name === null) {
      return
    }
    const next = markedChatName(name, written[sessionId], mark)
    remember(sessionId, mark)
    if (next !== null) {
      useAppStore.getState().setTabCustomTitle(tabId, next)
    }
  }, [mark, name, sessionId, tabId])
}
