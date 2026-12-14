import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import {
  isPluginWorkspaceRelativePath,
  PLUGIN_HOST_ID_MAX_LENGTH,
  pluginWorkspaceIdSchema
} from './plugin-host-api-workspace-methods'
import { spec, WORKER_ONLY } from './plugin-host-method-spec'

/** OrcaNext fork: release floor for host API 1.11 (`workspace.decorate`, `editor.openDiff`). */
export const PLUGIN_HOST_API_1_11_SINCE = '1.4.309'
export const PLUGIN_WORKSPACE_SUBTITLE_MAX_LENGTH = 200
export const PLUGIN_DIFF_ORIGINAL_MAX_LENGTH = 10 * 1024 * 1024

const workspaceDecorateParams = lazyZodSchema(() =>
  z.strictObject({
    workspaceId: pluginWorkspaceIdSchema,
    subtitle: z.string().max(PLUGIN_WORKSPACE_SUBTITLE_MAX_LENGTH).nullable(),
    /** Hides the name on the card while it sits under its project's row, which shows that name,
     *  and the card has a line or agent rows to show instead. */
    hideName: z.boolean().optional()
  })
)
const workspaceDecorateResult = lazyZodSchema(() => z.object({ ok: z.literal(true) }))

const editorOpenDiffParams = lazyZodSchema(() =>
  z.strictObject({
    workspaceId: pluginWorkspaceIdSchema,
    /** Relative to the workspace, `/`-separated; it must stay inside it. */
    path: z
      .string()
      .min(1)
      .max(PLUGIN_HOST_ID_MAX_LENGTH)
      .refine(isPluginWorkspaceRelativePath, 'path must be relative and inside the workspace'),
    /** The text the file is compared with; empty for a file that is new. */
    original: z.string().max(PLUGIN_DIFF_ORIGINAL_MAX_LENGTH)
  })
)
const editorOpenDiffResult = lazyZodSchema(() => z.object({ opened: z.literal(true) }))

export const PLUGIN_WORKSPACE_DECORATION_API = {
  'workspace.decorate': spec({
    summary:
      "Sets the line under a workspace's name in the sidebar, where Orca shows its branch or folder path. `hideName: true` hides the workspace's name on its card while the card sits under its project's row, which already shows that name (a folder project's only workspace), and the card has that line or agent rows to show. `subtitle: null` without `hideName` gives the card back to Orca. Desktop app only; lasts until Orca restarts, and goes away while the plugin is disabled.",
    since: 11,
    scope: 'any-workspace',
    capability: 'workspace:write',
    // Why not audited: it only redraws one line of a card, possibly many times a minute.
    mutation: false,
    surfaces: WORKER_ONLY,
    params: workspaceDecorateParams,
    result: workspaceDecorateResult
  }),
  'editor.openDiff': spec({
    summary:
      "Opens Orca's diff of a workspace file against `original` in an editor tab, as for a Git file's working-tree changes: for a file under another version control system, `original` is its checked-out revision. The file's side stays editable and saves to disk. Desktop app only; after Orca restarts the tab cannot load until the plugin opens it again.",
    since: 11,
    scope: 'any-workspace',
    capability: 'workspace:write',
    // Why not audited: it only opens a tab, and the summary would carry a whole file.
    mutation: false,
    surfaces: WORKER_ONLY,
    params: editorOpenDiffParams,
    result: editorOpenDiffResult
  })
}
