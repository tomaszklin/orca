import { useSyncExternalStore } from 'react'
import type {
  PluginChatMark,
  PluginChatStatusMarks
} from '../../../../../shared/plugins/declarative/plugin-chat-context'

/**
 * OrcaNext: the marks (emoji) chat plugins put before chat names, as `<mark> <name>`: one per agent
 * state for every chat, and a chat's own mark over it. Kept in localStorage, since a chat's bar runs
 * only while the chat is shown and its name must follow it all the time. `written` is the mark each
 * name carries now, so it can be taken off again.
 */
type Marks = {
  status: PluginChatStatusMarks | null
  own: Record<string, PluginChatMark>
  written: Record<string, PluginChatMark>
}

const STORAGE_KEY = 'orcanext.pluginChatNameMarks.v2'
const listeners = new Set<() => void>()
let marks: Marks = load()

function strings(value: unknown): Record<string, string> {
  return typeof value === 'object' && value !== null
    ? Object.fromEntries(
        Object.entries(value).filter(
          (entry): entry is [string, string] => typeof entry[1] === 'string'
        )
      )
    : {}
}

function load(): Marks {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')
    const record = typeof parsed === 'object' && parsed !== null ? parsed : {}
    const status = 'status' in record && record.status ? strings(record.status) : null
    return {
      status,
      own: strings('own' in record ? record.own : null),
      written: strings('written' in record ? record.written : null)
    }
  } catch {
    return { status: null, own: {}, written: {} }
  }
}

function change(next: Marks): void {
  marks = next
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(marks))
  } catch {
    // Blocked storage: marks still apply during this run.
  }
  for (const listener of listeners) {
    listener()
  }
}

function withEntry(
  map: Record<string, PluginChatMark>,
  key: string,
  value: PluginChatMark | null
): Record<string, PluginChatMark> {
  const { [key]: _old, ...others } = map
  return value ? { ...others, [key]: value } : others
}

export function setPluginChatMark(sessionId: string, mark: PluginChatMark | null): void {
  if ((marks.own[sessionId] ?? null) !== mark) {
    change({ ...marks, own: withEntry(marks.own, sessionId, mark) })
  }
}

export function setPluginChatStatusMarks(status: PluginChatStatusMarks | null): void {
  if (JSON.stringify(marks.status) !== JSON.stringify(status)) {
    change({ ...marks, status })
  }
}

export function notePluginChatMarkWritten(sessionId: string, mark: PluginChatMark | null): void {
  if ((marks.written[sessionId] ?? null) !== mark) {
    change({ ...marks, written: withEntry(marks.written, sessionId, mark) })
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function usePluginChatMarks(): Marks {
  return useSyncExternalStore(subscribe, () => marks)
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
