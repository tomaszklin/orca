import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { pluginWorkspaceIdSchema } from './plugin-host-api-workspace-methods'
import { spec, WORKER_ONLY } from './plugin-host-method-spec'

/** OrcaNext fork: release floor for host API 1.11 (`workspace.decorate`). */
export const PLUGIN_HOST_API_1_11_SINCE = '1.4.309'
export const PLUGIN_WORKSPACE_SUBTITLE_MAX_LENGTH = 200

const workspaceDecorateParams = lazyZodSchema(() =>
  z.strictObject({
    workspaceId: pluginWorkspaceIdSchema,
    subtitle: z.string().max(PLUGIN_WORKSPACE_SUBTITLE_MAX_LENGTH).nullable()
  })
)
const workspaceDecorateResult = lazyZodSchema(() => z.object({ ok: z.literal(true) }))

export const PLUGIN_WORKSPACE_DECORATION_API = {
  'workspace.decorate': spec({
    summary:
      "Sets the line under a workspace's name in the sidebar, where Orca shows its branch or folder path; `null` gives it back to Orca. Desktop app only; lasts until Orca restarts, and goes away while the plugin is disabled.",
    since: 11,
    scope: 'any-workspace',
    capability: 'workspace:write',
    // Why not audited: it only redraws one line of a card, possibly many times a minute.
    mutation: false,
    surfaces: WORKER_ONLY,
    params: workspaceDecorateParams,
    result: workspaceDecorateResult
  })
}
