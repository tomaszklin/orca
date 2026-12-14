import { useSyncExternalStore } from 'react'

/**
 * OrcaNext: chat plugins once put an emoji mark before chat names (`<mark> <name>`); this keeps the
 * mark each name still carries (localStorage) until Orca takes it off. Remove once it is empty
 * everywhere.
 */
const STORAGE_KEY = 'orcanext.pluginChatNameMarks.v2'
const listeners = new Set<() => void>()
let written: Record<string, string> = load()

function load(): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')
    const record = typeof parsed === 'object' && parsed !== null && 'written' in parsed
    const marks: unknown = record ? parsed.written : null
    return typeof marks === 'object' && marks !== null
      ? Object.fromEntries(
          Object.entries(marks).filter(
            (entry): entry is [string, string] => typeof entry[1] === 'string'
          )
        )
      : {}
  } catch {
    return {}
  }
}

export function forgetPluginChatMark(sessionId: string): void {
  const { [sessionId]: _taken, ...others } = written
  written = others
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ written }))
  } catch {
    // Blocked storage: the mark is still off this name.
  }
  for (const listener of listeners) {
    listener()
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useWrittenPluginChatMarks(): Record<string, string> {
  return useSyncExternalStore(subscribe, () => written)
}

/** The name with `mark` in place of the mark it carried; null while there is nothing to change. */
export function markedChatName(
  name: string,
  carried: string | undefined,
  mark: string | null
): string | null {
  const base = carried && name.startsWith(`${carried} `) ? name.slice(carried.length + 1) : name
  const next = mark ? `${mark} ${base}` : base
  return next === name ? null : next
}
