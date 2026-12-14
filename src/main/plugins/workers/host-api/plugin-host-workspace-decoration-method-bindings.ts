import { PLUGIN_HOST_API } from '../../../../shared/plugins/workers/plugin-host-api'
import { bind, type BoundPluginHostMethod } from './plugin-host-method-bind'
import { PluginHostCallError } from './plugin-host-call-scope'
import { pluginHostRenderer } from './plugin-host-runtime-call'

/** OrcaNext fork: the line under a workspace's name in the sidebar, set by the calling plugin. */
export type PluginWorkspaceDecorationServices = {
  update(
    pluginKey: string,
    workspaceId: string,
    subtitle: string | null,
    title: string | null
  ): void
}

export const PLUGIN_WORKSPACE_DECORATION_HANDLERS = {
  'workspace.decorate': bind(
    PLUGIN_HOST_API['workspace.decorate'],
    async ({ workspaceId, subtitle, title }, { pluginId, services }) => {
      if (!services.workspaceDecorations) {
        throw new PluginHostCallError('unavailable', 'this Orca has no workspace sidebar')
      }
      services.workspaceDecorations.update(pluginId, workspaceId, subtitle, title ?? null)
      return { ok: true as const }
    }
  ),
  'editor.openDiff': bind(
    PLUGIN_HOST_API['editor.openDiff'],
    async ({ workspaceId, path, original }, { services, scope }) => {
      scope.assertActive()
      await pluginHostRenderer(services).openFile(workspaceId, path, original)
      return { opened: true as const }
    }
  )
} satisfies Record<string, BoundPluginHostMethod>
