import type { PluginStatusBarItemPatch } from './plugin-status-bar-item-contribution'

/** What workers set, by plugin key then item id; main pushes it to the renderer. */
export type PluginOverrides<P> = Readonly<Record<string, Readonly<Record<string, P>>>>

/** Runtime changes workers made to their status bar items. */
export type PluginStatusBarOverrides = PluginOverrides<PluginStatusBarItemPatch>

/** OrcaNext fork: a card's `workspace.decorate`: the line under its name (`text`), and whether its
 *  name hides under the project row; `visible: false` gives the card back to Orca. */
export type PluginWorkspaceDecoration = { text?: string; hideName?: boolean; visible?: boolean }
export type PluginWorkspaceDecorations = PluginOverrides<PluginWorkspaceDecoration>

/** main → renderer: a new PluginStatusBarOverrides snapshot. */
export const PLUGIN_STATUS_BAR_CHANGED_CHANNEL = 'plugins:statusBarChanged'

/** OrcaNext fork, main → renderer: a new PluginWorkspaceDecorations snapshot (keyed by workspace id). */
export const PLUGIN_WORKSPACE_DECORATIONS_CHANGED_CHANNEL = 'plugins:workspaceDecorationsChanged'
