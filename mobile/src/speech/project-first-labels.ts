/**
 * Orca Voice fork (owner's request, 2026-11-14): session lists lead with the project, not the
 * branch. Orca names a workspace after its branch until someone renames it, so a main checkout
 * shows as "main" on every row under a project header that looks quieter than the row. The owner
 * rarely uses branches: a main checkout shows no branch at all, and a row that would only repeat
 * its project header drops its title.
 */

const DEFAULT_BRANCHES = new Set(['main', 'master'])

/** Rows under a project header sit this much deeper than the header's title. */
export const PROJECT_ROW_NEST = 16

export function shortBranchName(branch: string | null | undefined): string {
  return branch?.replace(/^refs\/heads\//, '').trim() ?? ''
}

/** A name worth showing next to the project: set by someone, not copied from branch or project. */
export function ownWorkspaceName(args: {
  name: string | null | undefined
  repo: string
  branch: string | null | undefined
}): string {
  const name = args.name?.trim() ?? ''
  return name === args.repo || name === shortBranchName(args.branch) ? '' : name
}

/**
 * What a row is called: its own name, else (not for a main checkout) its branch unless that is a
 * default one, else the project.
 */
export function projectFirstTitle(args: {
  name: string | null | undefined
  repo: string
  branch: string | null | undefined
  main?: boolean
}): string {
  const branch = args.main ? '' : shortBranchName(args.branch)
  return (
    ownWorkspaceName(args) || (branch && !DEFAULT_BRANCHES.has(branch) ? branch : '') || args.repo
  )
}

/** The branch line under a row's title, or '' when it would repeat the title or name a default branch. */
export function shownBranchName(branch: string | null | undefined, title: string): string {
  const short = shortBranchName(branch)
  return short === title || DEFAULT_BRANCHES.has(short) ? '' : short
}

/** A workspace row's title and line below it; a folder workspace keeps its own line. */
export function projectFirstRowText(
  item: { displayName: string; repo: string; branch: string; isMainWorktree?: boolean },
  folderMeta: string | null
): { title: string; metaText: string } {
  if (folderMeta !== null) {
    return { title: item.displayName || item.repo, metaText: folderMeta }
  }
  const main = item.isMainWorktree === true
  const title = projectFirstTitle({ ...item, name: item.displayName, main })
  return { title, metaText: main ? '' : shownBranchName(item.branch, title) }
}

/**
 * A workspace row's text and nesting. Under a project header a workspace with sessions shows only
 * them (owner, 2026-12-21, like OrcaNext's "Only sessions under projects"): no name, branch, PR or
 * marks. One without sessions keeps just its name so it can still be opened, and a name that only
 * repeats the project reads as a quiet "No sessions".
 */
export function projectFirstRow(
  item: Parameters<typeof projectFirstRowText>[0] & {
    workspaceKind?: string
    agents?: readonly unknown[]
  },
  folderMeta: string,
  underProject: boolean,
  inlineAgents: boolean
) {
  const isFolder = item.workspaceKind === 'folder-workspace'
  const text = projectFirstRowText(item, isFolder ? folderMeta : null)
  const titleRepeats = underProject && text.title === item.repo
  const sessionsOnly = underProject && inlineAgents && (item.agents?.length ?? 0) > 0
  return {
    ...text,
    metaText: underProject ? '' : text.metaText,
    nest: underProject ? PROJECT_ROW_NEST : 0,
    underProject,
    titleRepeats,
    hideTitle: sessionsOnly,
    sessionsOnly
  }
}

/** The sessions a workspace lists at its top level; agents it spawned sit under them. */
export function topLevelSessionCount(
  agents: readonly { paneKey: string; parentPaneKey: string | null }[] | undefined
): number {
  if (!agents) {
    return 0
  }
  const keys = new Set(agents.map((agent) => agent.paneKey))
  return agents.filter((agent) => !agent.parentPaneKey || !keys.has(agent.parentPaneKey)).length
}

/**
 * A project header's number: its open sessions, not its workspaces (owner, 2026-12-21). Counted
 * from every live row, so a collapsed project, whose rows the list leaves out, still has it.
 */
export function projectSessionCounts(
  rows: readonly {
    repoId: string
    isArchived?: boolean
    botHome?: boolean
    agents?: readonly { paneKey: string; parentPaneKey: string | null }[]
  }[]
): Map<string, number> {
  const counts = new Map<string, number>()
  for (const row of rows) {
    if (row.isArchived || row.botHome) {
      continue
    }
    counts.set(row.repoId, (counts.get(row.repoId) ?? 0) + topLevelSessionCount(row.agents))
  }
  return counts
}

/** The agent row's footer: project first, then the workspace's own name if it has one. */
export function projectFirstPlace(args: {
  workspaceName: string
  repo: string
  branch: string | null | undefined
}): string {
  return [args.repo, ownWorkspaceName({ ...args, name: args.workspaceName })]
    .filter(Boolean)
    .join(' · ')
}
