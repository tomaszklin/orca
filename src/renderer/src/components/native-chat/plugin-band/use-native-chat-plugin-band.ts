import { useCallback, useEffect, useRef, useState } from 'react'
import { callStructuredAgentSession } from '@/runtime/native-chat/requests/structured-agent-session-call'
import { subscribeRuntimeRpc } from '@/runtime/rpc/subscriptions/runtime-rpc-subscribe'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { AgentSessionPluginUiRequestResult } from '../../../../../shared/rpc-contract/structured-agent-session/structured-agent-session-plugin-ui-params'

export type PluginUiNode =
  | string
  | {
      type: string
      props?: Record<string, unknown>
      children?: PluginUiNode[]
      press?: { plugin: string; handle: number }
    }

// `vscode` gets Box, Text, Button and Svg; `desktop` adds Client modules, code Orca cannot run.
const SURFACE = 'vscode'
const INSTANCE_ID = 'orca-band'
const ROWS = 40

const isNode = (value: unknown): value is PluginUiNode =>
  typeof value === 'string' || (typeof value === 'object' && value !== null && 'type' in value)

/** The band Claude Code mods draw above the prompt, redrawn on each `ui_invalidate`. */
export function useNativeChatPluginBand(
  target: RuntimeClientTarget,
  sessionId: string,
  /** Changes as the chat moves (its message count): a restarted Claude has no roster to tell. */
  redrawKey: number,
  columns: number
): {
  tree: PluginUiNode | null
  press: (press: { plugin: string; handle: number }, key: unknown) => void
} {
  const [tree, setTree] = useState<PluginUiNode | null>(null)
  const state = useRef({ inFlight: false, again: false })
  const props = useRef({ columns })
  props.current = { columns }

  const call = useCallback(
    (request: Record<string, unknown>) =>
      callStructuredAgentSession<AgentSessionPluginUiRequestResult>(
        target,
        'agentSession.pluginUiRequest',
        { sessionId, request }
      ),
    [target, sessionId]
  )

  const draw = useCallback(async (): Promise<void> => {
    // One ask at a time; invalidations that arrive meanwhile fold into one more.
    if (state.current.inFlight) {
      state.current.again = true
      return
    }
    state.current.inFlight = true
    try {
      const { columns: bodyColumns } = props.current
      const result = await call({
        subtype: 'ui_render',
        surface: SURFACE,
        client_id: 'orca',
        component: 'AbovePrompt',
        instance_id: INSTANCE_ID,
        viewport: { columns: bodyColumns, rows: ROWS },
        props: {
          hasSurvey: false,
          isCollapsed: false,
          isWorking: false,
          maxRows: ROWS,
          bodyColumns,
          scroll: { offset: 0, bodyRows: ROWS },
          view: {}
        }
      }).catch(() => null)
      const value = result?.ok ? result.value : null
      const next =
        typeof value === 'object' && value !== null && 'tree' in value ? value.tree : null
      setTree(isNode(next) && (typeof next === 'string' || next.type !== 'engine') ? next : null)
    } finally {
      state.current.inFlight = false
      if (state.current.again) {
        state.current.again = false
        void draw()
      }
    }
  }, [call])

  // New messages or width redraw; the ask also (re)joins a restarted Claude's roster.
  useEffect(() => {
    if (columns > 0) {
      void draw()
    }
  }, [draw, redrawKey, columns])

  useEffect(() => {
    let unsubscribe: (() => void) | null = null
    let disposed = false
    void subscribeRuntimeRpc(
      target,
      'agentSession.pluginUiSubscribe',
      { sessionId },
      {
        onEvent: (event) => {
          if (
            typeof event === 'object' &&
            event !== null &&
            'type' in event &&
            event.type === 'invalidate'
          ) {
            void draw()
          }
        },
        onError: () => {},
        onClose: () => {}
      }
    )
      .then((subscription) => {
        if (disposed) {
          subscription.unsubscribe()
        } else {
          unsubscribe = subscription.unsubscribe
        }
      })
      .catch(() => {})
    return () => {
      disposed = true
      unsubscribe?.()
    }
  }, [target, sessionId, draw])

  const press = useCallback(
    (handle: { plugin: string; handle: number }, key: unknown) => {
      void call({
        subtype: 'ui_press',
        plugin: handle.plugin,
        handle: handle.handle,
        ...(typeof key === 'string' ? { key } : {}),
        surface: SURFACE
      }).then(() => draw())
    },
    [call, draw]
  )

  return { tree, press }
}
