import { useSyncExternalStore } from 'react'
import {
  readPluginChatMark,
  type PluginChatMark
} from '../../../../../shared/plugins/declarative/plugin-chat-context'
import { usePluginPanels } from '@/store/plugins/catalog/plugin-contribution-catalog'

/**
 * OrcaNext: marks chat panels put before their chat's tab title, by session then plugin. Kept in
 * localStorage because a chat's bar runs only while the chat is shown, and its tab needs the mark always.
 */
type Marks = Record<string, Record<string, PluginChatMark>>

const STORAGE_KEY = 'orcanext.pluginChatMarks'
const listeners = new Set<() => void>()
let marks: Marks = load()

function load(): Marks {
  const loaded: Marks = {}
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')
    for (const [sessionId, byPlugin] of Object.entries(isRecord(parsed) ? parsed : {})) {
      for (const [pluginKey, raw] of Object.entries(isRecord(byPlugin) ? byPlugin : {})) {
        const mark = readPluginChatMark(raw)
        if (mark) {
          loaded[sessionId] = { ...loaded[sessionId], [pluginKey]: mark }
        }
      }
    }
  } catch {
    // Unreadable storage starts empty.
  }
  return loaded
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

export function setPluginChatMark(
  sessionId: string,
  pluginKey: string,
  mark: PluginChatMark | null
): void {
  const { [pluginKey]: _previous, ...others } = marks[sessionId] ?? {}
  const next = mark ? { ...others, [pluginKey]: mark } : others
  const { [sessionId]: _session, ...sessions } = marks
  marks = Object.keys(next).length > 0 ? { ...sessions, [sessionId]: next } : sessions
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(marks))
  } catch {
    // Full or blocked storage: the mark still shows until Orca restarts.
  }
  for (const listener of listeners) {
    listener()
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

const NONE: PluginChatMark[] = []

/** This chat's marks from plugins that still have a chat panel running. */
export function usePluginChatMarks(sessionId: string | undefined): PluginChatMark[] {
  const all = useSyncExternalStore(subscribe, () => marks)
  const panels = usePluginPanels()
  const session = sessionId ? all[sessionId] : undefined
  if (!session) {
    return NONE
  }
  const live = new Set(panels.filter((panel) => panel.placement === 'chat').map((p) => p.pluginKey))
  return Object.entries(session)
    .filter(([pluginKey]) => live.has(pluginKey))
    .map(([, mark]) => mark)
}
