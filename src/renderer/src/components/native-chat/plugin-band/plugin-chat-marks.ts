/** OrcaNext: the emoji a chat plugin once put before chat names, stacked when states changed fast. */
const MARKS = ['⚡', '❓', '🟢', '⏸️', '⏸', '⚫', '⛔']

/** The name without its leading run of those marks; null when there is none to take off. */
export function unmarkedChatName(name: string): string | null {
  let next = name
  for (let mark = MARKS.find((m) => next.startsWith(`${m} `)); mark;) {
    next = next.slice(mark.length + 1)
    mark = MARKS.find((m) => next.startsWith(`${m} `))
  }
  return next === name || next.trim() === '' ? null : next
}
