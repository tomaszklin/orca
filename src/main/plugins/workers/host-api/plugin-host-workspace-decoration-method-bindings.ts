import { PLUGIN_HOST_API } from '../../../../shared/plugins/workers/plugin-host-api'
import { bind, type BoundPluginHostMethod } from './plugin-host-method-bind'
import { PluginHostCallError } from './plugin-host-call-scope'

/** OrcaNext fork: the line under a workspace's name in the sidebar, set by the calling plugin. */
export type PluginWorkspaceDecorationServices = {
  update(pluginKey: string, workspaceId: string, subtitle: string | null): void
}

export const PLUGIN_WORKSPACE_DECORATION_HANDLERS = {
  'workspace.decorate': bind(
    PLUGIN_HOST_API['workspace.decorate'],
    async ({ workspaceId, subtitle }, { pluginId, services }) => {
      if (!services.workspaceDecorations) {
        throw new PluginHostCallError('unavailable', 'this Orca has no workspace sidebar')
      }
      services.workspaceDecorations.update(pluginId, workspaceId, subtitle)
      return { ok: true as const }
    }
  )
} satisfies Record<string, BoundPluginHostMethod>
