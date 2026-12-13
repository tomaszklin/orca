import * as z from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { SessionId } from './structured-agent-session-identifiers'

// Only drawing and pressing: the CLI checks each body's own shape.
export const AgentSessionPluginUiRequestParams = lazyZodSchema(() =>
  z
    .object({
      sessionId: SessionId,
      request: z.object({ subtype: z.enum(['ui_render', 'ui_press']) }).catchall(z.unknown())
    })
    .strict()
)

export const AgentSessionPluginUiSubscribeParams = lazyZodSchema(() =>
  z.object({ sessionId: SessionId }).strict()
)

export type AgentSessionPluginUiRequestResult =
  | { ok: true; value: unknown }
  | { ok: false; message: string }

export type AgentSessionPluginUiEvent = { type: 'invalidate'; instances: unknown }
