import { AgentStateDot } from '@/components/agent/status/AgentStateDot'
import type { PluginSelectOptionState } from '../../../../../shared/plugins/declarative/plugin-declarative-catalog'
import { ChatUserStateIcon } from './ChatUserStateIcon'

/** OrcaNext: Orca's own glyph for a chat state, for plugin UI (a Select option's `state`). */
export function ChatStateGlyph({ state }: { state: PluginSelectOptionState }): React.JSX.Element {
  if (state === 'working' || state === 'waiting') {
    return <AgentStateDot state={state} size="md" title={null} />
  }
  if (state === 'ready') {
    return <AgentStateDot state="done" size="md" title={null} />
  }
  return <ChatUserStateIcon state={state} size="md" title={null} />
}
