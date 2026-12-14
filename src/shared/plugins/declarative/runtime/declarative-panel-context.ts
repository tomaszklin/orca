import { hostAtom, hydrateAtoms } from './declarative-atoms'
import { readHostMessage, readStoredValues } from './declarative-host-messages'
import type { OrcaPanelContext } from './declarative-runtime-types'
import {
  readPluginChatContext,
  type PluginChatContext,
  type PluginChatMark,
  type PluginChatStatusMarks
} from '../plugin-chat-context'

/**
 * The `setup(ctx)` context, and hydration: panel id, visibility and persisted atoms from Orca.
 * `onRetain` runs when Orca asks for keyed memory atoms, to hand them to a dev hot reload.
 * `postChatMark` sends a chat panel's name marks to Orca.
 */
export function createPanelContext(
  onRetain?: () => void,
  postChatMark?: (
    fields: { mark: PluginChatMark | null } | { statusMarks: PluginChatStatusMarks | null }
  ) => void
) {
  const visibility = hostAtom(true)
  const chat = hostAtom<PluginChatContext | null>(null)
  const lifetime = new AbortController()
  // Plugins may set marks on every draw; only a change crosses to Orca.
  let sentMark: string | undefined
  let sentStatusMarks: string | undefined
  const context: OrcaPanelContext = {
    subscriptions: [],
    signal: lifetime.signal,
    visible: visibility.atom,
    panel: { id: '' },
    chat: chat.atom,
    setChatMark(mark) {
      const json = JSON.stringify(mark)
      if (json !== sentMark) {
        sentMark = json
        postChatMark?.({ mark })
      }
    },
    setChatStatusMarks(marks) {
      const json = JSON.stringify(marks)
      if (json !== sentStatusMarks) {
        sentStatusMarks = json
        postChatMark?.({ statusMarks: marks })
      }
    }
  }
  let hydratedNow = false
  let resolve: () => void = () => undefined
  const hydrated = new Promise<void>((done) => {
    resolve = () => {
      hydratedNow = true
      done()
    }
  })

  function setVisibility(payload: unknown): void {
    const { visible } = readHostMessage(payload)
    if (typeof visible === 'boolean') {
      visibility.set(visible)
    }
  }

  function setChat(payload: unknown): void {
    const message = readHostMessage(payload)
    if (message.chat !== undefined) {
      chat.set(readPluginChatContext(message.chat))
    }
  }

  return {
    context,
    hydrated,
    isHydrated: () => hydratedNow,
    markHydrated: () => resolve(),
    setVisibility,
    setChat,
    /** `ui.hydrate`: on boot, and again with the new workspace's values after a switch. */
    hydrate(payload: unknown): void {
      const message = readHostMessage(payload)
      if (typeof message.panelId === 'string') {
        context.panel = { id: message.panelId }
      }
      setVisibility(payload)
      setChat(payload)
      for (const scope of ['plugin', 'workspace', 'memory'] as const) {
        const values = readStoredValues(message[scope])
        if (values) {
          hydrateAtoms(scope, values)
        }
      }
      if (message.retain === true) {
        onRetain?.()
      }
      resolve()
    },
    abort: () => lifetime.abort()
  }
}
