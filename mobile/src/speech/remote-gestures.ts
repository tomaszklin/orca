import type { Option } from './read-aloud-setting-rows'

// Orca Voice fork: the gestures the owner can set on the Remote controls screen, and the commands
// each may run (step 6 of the remotes refactor, 2026-11-29). The ids match RemoteGestures.kt, which
// keeps the choice on the phone so the remotes read it even with Orca's screen off.

export type GestureId =
  | 'puck.click'
  | 'puck.double'
  | 'puck.triple'
  | 'puck.which'
  | 'puck.hold'
  | 'headset.hold'

export type GestureCommand =
  | 'read-last'
  | 'stop'
  | 'next-session'
  | 'previous-session'
  | 'say-selected'
  | 'reply-selected'
  | 'reply-router'
  | 'nothing'

/** The settable gestures, in the order the screen lists them, with what they do by default. */
export const GESTURES: readonly { id: GestureId; label: string; default: GestureCommand }[] = [
  { id: 'puck.click', label: 'Puck: one press', default: 'read-last' },
  { id: 'puck.double', label: 'Puck: two presses', default: 'next-session' },
  { id: 'puck.triple', label: 'Puck: three presses', default: 'previous-session' },
  { id: 'puck.which', label: 'Puck: press, then hold', default: 'say-selected' },
  { id: 'puck.hold', label: 'Puck: hold', default: 'reply-selected' },
  { id: 'headset.hold', label: 'Headset: hold 2 s', default: 'reply-router' }
]

export const GESTURE_COMMANDS: readonly Option<GestureCommand>[] = [
  { value: 'read-last', label: 'Read the last message' },
  { value: 'stop', label: 'Stop reading' },
  { value: 'next-session', label: 'Next session' },
  { value: 'previous-session', label: 'Previous session' },
  { value: 'say-selected', label: 'Say the selected session' },
  { value: 'reply-selected', label: 'Reply to the selected session' },
  {
    value: 'reply-router',
    label: 'Reply, or "Orka …" to the router',
    sublabel: 'Words without "Orka" go to the selected session'
  },
  { value: 'nothing', label: 'Nothing' }
]

const known = new Set<string>(GESTURE_COMMANDS.map(({ value }) => value))

/** Every gesture's command: what the phone saved, or the default when it saved nothing usable. */
export function gestureChoices(
  saved: Readonly<Record<string, string>> | null | undefined
): Record<GestureId, GestureCommand> {
  const choices = {} as Record<GestureId, GestureCommand>
  for (const gesture of GESTURES) {
    const value = saved?.[gesture.id]
    choices[gesture.id] = value && known.has(value) ? (value as GestureCommand) : gesture.default
  }
  return choices
}

/** The label of a gesture's command, for its row. */
export function gestureCommandLabel(command: GestureCommand): string {
  return GESTURE_COMMANDS.find(({ value }) => value === command)?.label ?? command
}
