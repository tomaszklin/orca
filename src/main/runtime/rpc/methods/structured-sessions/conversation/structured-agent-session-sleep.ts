// OrcaNext: `agentSession.sleep` puts one chat on hold: Orca's workspace Sleep narrowed to this
// chat stops its agent and marks it asleep, and the next message wakes it, as after a Sleep.

import { defineMethod } from '../../../core'
import { requireInstalledStructuredHost } from '../creation/structured-agent-session-gate'
import { SleepParams } from '../../../../../../shared/rpc-contract/structured-agent-session/structured-agent-session-sleep-params'

export const STRUCTURED_AGENT_SESSION_SLEEP_METHODS = [
  defineMethod({
    name: 'agentSession.sleep',
    permission: 'workspace',
    share: 'not-shared',
    params: SleepParams,
    handler: async (params, ctx) => {
      const host = await requireInstalledStructuredHost(ctx, params.sessionId)
      const workspaceId = host.deps.store.getConversation(params.sessionId)?.location.workspaceId
      if (!workspaceId) {
        throw new Error('agent_session_identity_required')
      }
      // A working chat is not quiet, so it stays awake and reports asleep: false.
      const result = await host.sleepWorkspace(
        workspaceId,
        true,
        undefined,
        (sessionId) => sessionId === params.sessionId
      )
      return { asleep: result.stoppedSessionIds.includes(params.sessionId) }
    }
  })
]
