import { useEffect } from 'react'
import { create } from 'zustand'
import type { PluginStatusBarOverrides } from '../../../../../shared/plugins/contributions/plugin-status-bar-state'

/** OrcaNext fork: mirrors main's snapshot of `workspace.decorate` lines (plugin key → workspace id). */
const usePluginWorkspaceSubtitleStore = create<{ overrides: PluginStatusBarOverrides }>(() => ({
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
    .then((overrides) => usePluginWorkspaceSubtitleStore.setState({ overrides }))
    // Why ignored: an older host has no decorations; cards keep Orca's own line.
    .catch(() => undefined)
}

/** The line a plugin set under this workspace's name (`text`), or the card title it set with it
 *  (`tooltip`), if any. Main drops disabled plugins' lines. */
function usePluginWorkspaceDecoration(
  workspaceId: string,
  field: 'text' | 'tooltip'
): string | undefined {
  useEffect(watchPluginWorkspaceSubtitles, [])
  return usePluginWorkspaceSubtitleStore((state) => {
    for (const items of Object.values(state.overrides)) {
      const item = items[workspaceId]
      if (item && item.visible !== false && item.text) {
        return item[field] || undefined
      }
    }
    return undefined
  })
}

export const usePluginWorkspaceSubtitle = (workspaceId: string): string | undefined =>
  usePluginWorkspaceDecoration(workspaceId, 'text')

export const usePluginWorkspaceTitle = (workspaceId: string): string | undefined =>
  usePluginWorkspaceDecoration(workspaceId, 'tooltip')
