import { useEffect } from 'react'
import { create } from 'zustand'
import type {
  PluginWorkspaceDecoration,
  PluginWorkspaceDecorations
} from '../../../../../shared/plugins/contributions/plugin-status-bar-state'

/** OrcaNext fork: mirrors main's snapshot of `workspace.decorate` lines (plugin key → workspace id). */
const usePluginWorkspaceSubtitleStore = create<{ overrides: PluginWorkspaceDecorations }>(() => ({
  overrides: {}
}))

let watching = false

function watchPluginWorkspaceSubtitles(): void {
  const plugins = window.api?.plugins
  if (watching || !plugins?.workspaceDecorations || !plugins.onWorkspaceDecorationsChanged) {
    return
  }
  watching = true
  plugins.onWorkspaceDecorationsChanged((overrides) =>
    usePluginWorkspaceSubtitleStore.setState({ overrides })
  )
  void plugins
    .workspaceDecorations()
    .then((overrides) => usePluginWorkspaceSubtitleStore.setState({ overrides: overrides ?? {} }))
    // Why ignored: an older host has no decorations; cards keep Orca's own line.
    .catch(() => undefined)
}

/** The line a plugin set under this workspace's name (`text`), or whether it hides that name, if it
 *  decorates the card. Main drops disabled plugins' decorations. */
function usePluginWorkspaceDecoration<K extends 'text' | 'hideName'>(
  workspaceId: string,
  field: K
): PluginWorkspaceDecoration[K] {
  useEffect(watchPluginWorkspaceSubtitles, [])
  return usePluginWorkspaceSubtitleStore((state) => {
    for (const items of Object.values(state.overrides)) {
      const item = items[workspaceId]
      if (item && item.visible !== false && (item.text || item.hideName)) {
        return item[field]
      }
    }
    return undefined
  })
}

export const usePluginWorkspaceSubtitle = (workspaceId: string): string | undefined =>
  usePluginWorkspaceDecoration(workspaceId, 'text') || undefined

export const usePluginWorkspaceNameHidden = (workspaceId: string): boolean =>
  usePluginWorkspaceDecoration(workspaceId, 'hideName') === true
