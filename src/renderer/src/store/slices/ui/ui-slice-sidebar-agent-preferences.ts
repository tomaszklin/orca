import type { UISlice, UISliceSet } from './ui-slice-contract'
import {
  DEFAULT_AGENT_ACTIVITY_DISPLAY_MODE,
  normalizeAgentActivityDisplayMode
} from '../../../../../shared/agent-status/presentation/agent-activity-display-mode'

export function createSidebarAgentPreferences(set: UISliceSet): Partial<UISlice> {
  return {
    showAgentIcons: true,
    setShowAgentIcons: (show) => {
      set({ showAgentIcons: show })
      window.api.ui.set({ showAgentIcons: show }).catch(console.error)
    },
    showAgentModels: false,
    setShowAgentModels: (show) => {
      set({ showAgentModels: show })
      window.api.ui.set({ showAgentModels: show }).catch(console.error)
    },
    agentActivityDisplayMode: DEFAULT_AGENT_ACTIVITY_DISPLAY_MODE,
    setAgentActivityDisplayMode: (mode) => {
      const normalized = normalizeAgentActivityDisplayMode(mode)
      window.api.ui.set({ agentActivityDisplayMode: normalized }).catch(console.error)
      set({ agentActivityDisplayMode: normalized })
    }
  }
}
