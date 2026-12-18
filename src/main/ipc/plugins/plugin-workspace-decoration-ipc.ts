import { BrowserWindow, ipcMain } from 'electron'
import type { PluginService } from '../../plugins/plugin-service'
import { pluginStatusBarRevision } from '../../plugins/status-bar/plugin-status-bar-state'
import { PLUGIN_WORKSPACE_DECORATIONS_CHANGED_CHANNEL } from '../../../shared/plugins/contributions/plugin-status-bar-state'
import type { IpcHandleRegistrar } from '../lazy-ipc-handle-group'

/** OrcaNext fork: desktop windows read the workers' workspace subtitles, then hear each new snapshot. */
export function registerPluginWorkspaceDecorationHandlers(
  pluginService: PluginService,
  ipc: IpcHandleRegistrar = ipcMain
): void {
  const { workspaceDecorations } = pluginService.options
  ipc.handle('plugins:workspaceDecorations', () => workspaceDecorations?.snapshot() ?? {})
  if (!workspaceDecorations) {
    return
  }
  pluginService.onChanged(() =>
    workspaceDecorations.prune((pluginKey) => {
      const plugin = pluginService.findApprovedPlugin(pluginKey, true)
      return plugin ? pluginStatusBarRevision(plugin) : null
    })
  )
  workspaceDecorations.onChanged((overrides) => {
    for (const window of BrowserWindow.getAllWindows()) {
      if (!window.isDestroyed()) {
        window.webContents.send(PLUGIN_WORKSPACE_DECORATIONS_CHANGED_CHANNEL, overrides)
      }
    }
  })
}
