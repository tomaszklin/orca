import React, { useCallback } from 'react'
import { usePluginWorkspaceNameHidden } from '@/store/plugins/workspace-decorations/plugin-workspace-subtitles'
import type { Repo } from '../../../../../../shared/repository/repo-types'
import { getRepoMainWorktreeId } from '../../../../../../shared/worktree/id'
import {
  useAppStoreEntry,
  useAppStoreFields,
  useAppStoreFieldsWhen,
  useAppStoreKey
} from '@/store/use-app-store-keys'
import { useAppViewExternalStore } from '@/store/retained-views/app-state-view'
import { useTranslate } from '@/i18n/use-translate'
import {
  getWorkspacePortsByWorktreeId,
  workspacePortTargetForWorktree
} from '@/lib/workspace-ports/workspace-port-groups'
import { workspacePortScanKeyForTarget } from '@/lib/workspace-ports/workspace-port-scan-requests'
import { getIndexedWorktreeMap } from '@/store/slices/worktrees/listing/worktree-catalog-index'
import { WorktreeCardDetailsHover } from '../../workspace-card/details/WorktreeCardMeta'
import {
  WorktreeCardPortsDetails,
  WorktreeCardPortsTrigger
} from '../../workspace-card/details/WorktreeCardPorts'
import { cn } from '@/lib/class-names'
import { selectListsProjectSessions } from '@/store/appearance/worktree-card-style'

// Hover actions overlay titles; touch keeps them in flow. Pointer/self-stretch prevent action gutters becoming drag handles.
export const PROJECT_HEADER_ACTIONS_CLASS_NAME = cn(
  'flex shrink-0 cursor-pointer items-center gap-0.5 self-stretch',
  'can-hover:absolute can-hover:right-1 can-hover:top-1/2 can-hover:z-10 can-hover:-translate-y-1/2',
  'can-hover:rounded-md can-hover:bg-worktree-sidebar can-hover:pl-1',
  'can-hover:pointer-events-none can-hover:opacity-0 can-hover:transition-opacity',
  'group-hover:pointer-events-auto group-hover:opacity-100',
  'has-[:focus-visible]:pointer-events-auto has-[:focus-visible]:opacity-100',
  'has-[button[aria-expanded=true]]:pointer-events-auto has-[button[aria-expanded=true]]:opacity-100'
)

function useProjectListsSessions(workspaceId: string): boolean {
  const nameHidden = usePluginWorkspaceNameHidden(workspaceId)
  const lists = useAppStoreFields(
    ['settings', 'worktreeCardsIntroChoice', 'worktreeCardProperties'],
    selectListsProjectSessions
  )
  return lists || nameHidden
}

export function ProjectHeaderPorts({ repo }: { repo: Repo }): React.JSX.Element | null {
  const workspaceId = getRepoMainWorktreeId(repo)
  const nameHidden = useProjectListsSessions(workspaceId)
  const worktree = useAppStoreKey('worktreesByRepo', (byRepo) =>
    getIndexedWorktreeMap(byRepo).get(workspaceId)
  )
  // Same host lookup as the card's own ports (use-worktree-card-foundation.ts).
  const runtimeTarget = workspacePortTargetForWorktree(worktree ?? {}, repo)
  const scanKey = runtimeTarget ? workspacePortScanKeyForTarget(runtimeTarget) : null
  const ports = useAppStoreFieldsWhen(
    nameHidden && scanKey !== null,
    ['worktreeCardProperties', 'workspacePortScansByKey'],
    ({ worktreeCardProperties, workspacePortScansByKey }) =>
      worktreeCardProperties.includes('ports') && scanKey
        ? getWorkspacePortsByWorktreeId(workspacePortScansByKey[scanKey]).get(workspaceId)
        : undefined,
    undefined
  )
  if (!ports?.length) {
    return null
  }
  return (
    <WorktreeCardDetailsHover
      issue={null}
      linearIssue={null}
      review={null}
      comment={null}
      detailsAfter={<WorktreeCardPortsDetails ports={ports} runtimeTarget={runtimeTarget} />}
    >
      <span data-repo-header-action="" className="inline-flex shrink-0">
        <WorktreeCardPortsTrigger ports={ports} />
      </span>
    </WorktreeCardDetailsHover>
  )
}

/** Root agent sessions open across the project's workspaces, as their cards list them. */
export function ProjectHeaderSessionCount({ repo }: { repo: Repo }): React.JSX.Element | null {
  const t = useTranslate()
  const ids = useAppStoreEntry(
    'worktreesByRepo',
    repo.id,
    (list) => list?.map((worktree) => worktree.id).join('\n') ?? ''
  )
  const projection = useAppStoreKey('agentStatusByPaneKey', (status) => status.projection)
  const subscribe = useCallback(
    (listener: () => void) => {
      const offs = ids
        ? ids.split('\n').map((id) => projection.subscribe(`roots\0${id}`, listener))
        : []
      return () => offs.forEach((off) => off())
    },
    [ids, projection]
  )
  const read = useCallback(
    () =>
      ids ? ids.split('\n').reduce((sum, id) => sum + projection.display.roots(id).length, 0) : 0,
    [ids, projection]
  )
  const count = useAppViewExternalStore(subscribe, read)
  if (count === 0) {
    return null
  }
  const label = t('sidebar.repoHeader.openSessions', '{{count}} open sessions', {
    count,
    defaultValue_one: '{{count}} open session'
  })
  return (
    <span
      title={label}
      aria-label={label}
      className="shrink-0 text-2xs font-normal text-muted-foreground tabular-nums"
    >
      {count}
    </span>
  )
}

export function ProjectHeaderActions({
  repo,
  collapseAffordance,
  children
}: {
  repo?: Repo
  collapseAffordance: React.ReactNode
  children: React.ReactNode
}): React.JSX.Element {
  const listsSessions = useProjectListsSessions(repo ? getRepoMainWorktreeId(repo) : '')
  const persistentToggle = Boolean(repo) && listsSessions && Boolean(collapseAffordance)
  return (
    <>
      <div
        data-repo-header-actions=""
        className={cn(PROJECT_HEADER_ACTIONS_CLASS_NAME, persistentToggle && 'can-hover:right-8')}
      >
        {!persistentToggle && collapseAffordance}
        {children}
      </div>
      {persistentToggle && collapseAffordance}
    </>
  )
}
