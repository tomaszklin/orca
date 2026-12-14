import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { OptionsParams } from './structured-agent-session-params'

// OrcaNext: `agentSession.sleep` puts one chat on hold, as a workspace Sleep does for each of its chats.
export const SleepParams = lazyZodSchema(() => OptionsParams.strict())
