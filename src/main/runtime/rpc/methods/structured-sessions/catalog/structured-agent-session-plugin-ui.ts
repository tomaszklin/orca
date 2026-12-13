// Claude Code mods' band above the prompt: drawn and pressed by the chat's running agent.

import {
  AgentSessionPluginUiRequestParams,
  AgentSessionPluginUiSubscribeParams,
  type AgentSessionPluginUiEvent,
  type AgentSessionPluginUiRequestResult
} from '../../../../../../shared/rpc-contract/structured-agent-session/structured-agent-session-plugin-ui-params'
import type { StructuredAgentSessionPluginUi } from '../../../../../native-chat/agent-session-wire/providers/structured-agent-session-adapter'
import { defineMethod, defineStreamingMethod, type RpcContext } from '../../../core'
import { STRUCTURED_AGENT_SESSION_MCP_APP_METHODS } from './structured-agent-session-mcp-app'
import { requireInstalledStructuredHost } from '../creation/structured-agent-session-gate'

async function pluginUiOf(
  ctx: RpcContext,
  sessionId: string
): Promise<StructuredAgentSessionPluginUi> {
  const host = await requireInstalledStructuredHost(ctx, sessionId)
  const saved = host.deps.store.getRecord(sessionId)
  const ui = saved && host.deps.agents.registration(saved.provider)?.adapter.pluginUi
  if (!ui) {
    throw new Error('This agent draws no plugin UI.')
  }
  return ui
}

let subscriptionSeq = 0

const PLUGIN_UI_METHODS = [
  defineMethod({
    name: 'agentSession.pluginUiRequest',
    permission: 'workspace',
    share: 'not-shared',
    params: AgentSessionPluginUiRequestParams,
    handler: async ({ sessionId, request }, ctx): Promise<AgentSessionPluginUiRequestResult> => {
      try {
        return {
          ok: true,
          value: await (await pluginUiOf(ctx, sessionId)).request(sessionId, request)
        }
      } catch (error) {
        return { ok: false, message: error instanceof Error ? error.message : String(error) }
      }
    }
  }),
  defineStreamingMethod({
    name: 'agentSession.pluginUiSubscribe',
    permission: 'workspace',
    share: 'not-shared',
    params: AgentSessionPluginUiSubscribeParams,
    handler: async ({ sessionId }, ctx, emit) => {
      const ui = await pluginUiOf(ctx, sessionId)
      const { runtime, connectionId, signal } = ctx
      const stopped = Promise.withResolvers<void>()
      const unsubscribe = ui.subscribe(sessionId, (instances) =>
        emit({ type: 'invalidate', instances } satisfies AgentSessionPluginUiEvent)
      )
      const subscriptionId = `plugin-ui-${connectionId ?? 'inproc'}-${++subscriptionSeq}`
      const release = (): void => runtime.cleanupSubscription(subscriptionId)
      runtime.registerSubscriptionCleanup(
        subscriptionId,
        () => {
          unsubscribe()
          signal?.removeEventListener('abort', release)
          stopped.resolve()
        },
        connectionId
      )
      try {
        if (signal?.aborted) {
          release()
        } else {
          signal?.addEventListener('abort', release, { once: true })
        }
        await stopped.promise
        emit({ type: 'end' })
      } finally {
        release()
      }
    }
  })
]

/** UI the chat's agent draws: its tools' MCP Apps and its mods' band. */
export const STRUCTURED_AGENT_SESSION_UI_METHODS = [
  ...STRUCTURED_AGENT_SESSION_MCP_APP_METHODS,
  ...PLUGIN_UI_METHODS
]
