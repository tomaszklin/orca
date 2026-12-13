import { useAppStore } from '@/store'
import {
  usePluginPanels,
  type ActivePluginPanel
} from '@/store/plugins/catalog/plugin-contribution-catalog'

/** OrcaNext: the plugin panel (`placement: "sourceControl"`) a non-Git workspace's Source Control tab shows; the first one wins. */
export function useSourceControlPluginPanel(): ActivePluginPanel | null {
  const enabled = useAppStore((s) => s.settings?.pluginSystemEnabled === true)
  const panels = usePluginPanels()
  return enabled ? (panels.find((panel) => panel.placement === 'sourceControl') ?? null) : null
}
