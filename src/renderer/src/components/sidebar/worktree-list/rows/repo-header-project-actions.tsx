import { useTranslation } from 'react-i18next'
import React, { createContext, useCallback, useContext, useMemo, useState } from 'react'
import { activateAndRevealWorkspace } from '@/lib/workspace/activation/worktree-activation'
import { Ellipsis, Plus } from 'lucide-react'
import { lazyWithRetry } from '@/app-shell/startup/lazy-with-retry'
import { useLatchedOpen } from '@/app-shell/root-surfaces/use-latched-open'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { DropdownMenu, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import type { ProjectGroup } from '../../../../../../shared/project/groups/project-group-types'
import type {
  Repo,
  WorktreeVisibilityDefaults
} from '../../../../../../shared/repository/repo-types'
import { REPO_HEADER_ACTION_BUTTON_CLASS } from './repo-header-action-button-class'
import { requestNewTabMenu } from '@/components/tab-bar/create-menu/new-tab-menu-request'
import { warmTabBarNewTabMenu } from '@/components/tab-bar/create-menu/tab-bar-new-tab-menu-preload'
import { getRepoMainWorktreeId } from '../../../../../../shared/worktree/id'
import {
  handleRepoHeaderActionPointerDown,
  stopRepoHeaderKeyboardToggle
} from './header-event-guards'
import {
  getProjectHeaderWindowEntries,
  type ResolvedProjectWindowEntry
} from './RepoHeaderWindowMenuItems'

const LazyRepoHeaderProjectActionsMenuContent = lazyWithRetry(
  () =>
    import('./RepoHeaderProjectActionsMenuContent').then((module) => ({
      default: module.RepoHeaderProjectActionsMenuContent
    })),
  { reloadKey: 'repo-header-project-actions-menu-content' }
)

export type RepoHeaderProjectActions = {
  getWorktreeVisibilityDefaults: (repo: Repo) => WorktreeVisibilityDefaults | undefined
  onOpenRepoSettings: (projectId: string, sectionId?: string) => void
  onOpenWorktreeVisibility: (repo: Repo) => void
  onCreateGroupFromRepo: (repo: Repo) => void
  onMoveProjectToGroup: (repo: Repo, groupId: string) => void
  onRemoveProjectFromGroup: (repo: Repo) => void
  onRemoveProject: (repo: Repo) => void
}

type RepoHeaderMenuContextValue = {
  readonly buttonMenuOpen: boolean
  readonly onButtonOpenChange: (open: boolean) => void
  readonly resolvedWindowEntries: readonly ResolvedProjectWindowEntry[] | null
}

const RepoHeaderMenuContext = createContext<RepoHeaderMenuContextValue | null>(null)

export function RepoHeaderMenuScope({
  repo,
  hostRepos,
  label,
  projectGroups,
  actions,
  children
}: {
  repo: Repo | null
  hostRepos?: ReadonlyMap<string, Repo>
  label: string
  projectGroups: readonly ProjectGroup[]
  actions: RepoHeaderProjectActions
  children: React.ReactNode
}): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [anchorPoint, setAnchorPoint] = useState<{ x: number; y: number } | null>(null)
  const [resolvedWindowEntries, setResolvedWindowEntries] = useState<
    readonly ResolvedProjectWindowEntry[] | null
  >(null)
  const hasOpenedContextMenu = useLatchedOpen(open && anchorPoint !== null)

  const requestOpen = useCallback(
    (point: { x: number; y: number } | null): void => {
      if (!repo) {
        return
      }
      setResolvedWindowEntries(getProjectHeaderWindowEntries(repo, hostRepos))
      setAnchorPoint(point)
      setOpen(true)
    },
    [hostRepos, repo]
  )

  const handleOpenChange = useCallback(
    (nextOpen: boolean): void => {
      if (!nextOpen) {
        setOpen(false)
        setAnchorPoint(null)
        setResolvedWindowEntries(null)
        return
      }
      requestOpen(null)
    },
    [requestOpen]
  )

  const buttonMenuOpen = open && anchorPoint === null
  const contextValue = useMemo<RepoHeaderMenuContextValue>(
    () => ({
      buttonMenuOpen,
      onButtonOpenChange: handleOpenChange,
      resolvedWindowEntries
    }),
    [buttonMenuOpen, handleOpenChange, resolvedWindowEntries]
  )

  if (!repo) {
    return <>{children}</>
  }

  const handleContextMenu = (event: React.MouseEvent<HTMLDivElement>): void => {
    event.preventDefault()
    event.stopPropagation()
    const isKeyboardTrigger = event.clientX === 0 && event.clientY === 0
    if (isKeyboardTrigger) {
      requestOpen(null)
      return
    }
    const bounds = event.currentTarget.getBoundingClientRect()
    requestOpen({ x: event.clientX - bounds.left, y: event.clientY - bounds.top })
  }

  return (
    <RepoHeaderMenuContext.Provider value={contextValue}>
      <div className="relative" onContextMenu={handleContextMenu}>
        {children}
        {anchorPoint !== null ? (
          <DropdownMenu modal={false} open={open} onOpenChange={handleOpenChange}>
            <DropdownMenuTrigger asChild>
              <button
                aria-hidden
                tabIndex={-1}
                className="pointer-events-none absolute size-px opacity-0"
                style={{ left: anchorPoint.x, top: anchorPoint.y }}
              />
            </DropdownMenuTrigger>
            {hasOpenedContextMenu ? (
              <React.Suspense fallback={null}>
                <LazyRepoHeaderProjectActionsMenuContent
                  repo={repo}
                  hostRepos={hostRepos}
                  label={label}
                  projectGroups={projectGroups}
                  actions={actions}
                  resolvedWindowEntries={resolvedWindowEntries}
                  align="start"
                  sideOffset={0}
                />
              </React.Suspense>
            ) : null}
          </DropdownMenu>
        ) : null}
      </div>
    </RepoHeaderMenuContext.Provider>
  )
}

// Memoized: the sidebar re-renders every header row when the active workspace changes.
export const RepoHeaderProjectActionsMenu = React.memo(function RepoHeaderProjectActionsMenu({
  repo,
  hostRepos,
  label,
  projectGroups,
  actions
}: {
  repo: Repo
  /** A header spanning hosts: every copy it shows, which Hide hides together. */
  hostRepos?: ReadonlyMap<string, Repo>
  label: string
  projectGroups: readonly ProjectGroup[]
  actions: RepoHeaderProjectActions
}): React.JSX.Element {
  const t = useTranslate()
  // Memoized: subscribe so a language change still repaints its labels.
  useTranslation()
  const scope = useContext(RepoHeaderMenuContext)
  const [localOpen, setLocalOpen] = useState(false)
  const [localResolved, setLocalResolved] = useState<readonly ResolvedProjectWindowEntry[] | null>(
    null
  )

  const handleLocalOpenChange = (nextOpen: boolean): void => {
    if (!nextOpen) {
      setLocalOpen(false)
      setLocalResolved(null)
      return
    }
    setLocalResolved(getProjectHeaderWindowEntries(repo, hostRepos))
    setLocalOpen(true)
  }

  const open = scope ? scope.buttonMenuOpen : localOpen
  const onOpenChange = scope ? scope.onButtonOpenChange : handleLocalOpenChange
  const resolvedWindowEntries = scope ? scope.resolvedWindowEntries : localResolved
  const hasOpened = useLatchedOpen(open)

  return (
    <DropdownMenu modal={false} open={open} onOpenChange={onOpenChange}>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              className={REPO_HEADER_ACTION_BUTTON_CLASS}
              data-repo-header-action=""
              data-repo-header-actions-menu-trigger=""
              aria-label={t(
                'auto.components.sidebar.WorktreeList.609633a9e6',
                'Project actions for {{value0}}',
                { value0: label }
              )}
              onClick={(event) => event.stopPropagation()}
              onKeyDown={stopRepoHeaderKeyboardToggle}
              onPointerDown={handleRepoHeaderActionPointerDown}
            >
              <Ellipsis className="size-3.5" />
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent side="bottom" sideOffset={6}>
          {t('auto.components.sidebar.WorktreeList.2ef41bf9a7', 'Project actions')}
        </TooltipContent>
      </Tooltip>
      {hasOpened ? (
        <React.Suspense fallback={null}>
          <LazyRepoHeaderProjectActionsMenuContent
            repo={repo}
            hostRepos={hostRepos}
            label={label}
            projectGroups={projectGroups}
            actions={actions}
            resolvedWindowEntries={resolvedWindowEntries}
          />
        </React.Suspense>
      ) : null}
    </DropdownMenu>
  )
})

export function RepoHeaderRepoButtons({
  repo,
  hostRepos,
  label,
  projectGroups,
  actions
}: {
  repo: Repo
  hostRepos?: ReadonlyMap<string, Repo>
  label: string
  projectGroups: readonly ProjectGroup[]
  actions: RepoHeaderProjectActions
}): React.JSX.Element {
  return (
    <>
      <RepoHeaderProjectActionsMenu
        repo={repo}
        hostRepos={hostRepos}
        label={label}
        projectGroups={projectGroups}
        actions={actions}
      />
      <RepoHeaderNewSessionButton repo={repo} label={label} />
    </>
  )
}

/** Opens the new-tab menu (agents, terminal, browser) in the project's main workspace. */
const RepoHeaderNewSessionButton = React.memo(function RepoHeaderNewSessionButton({
  repo,
  label
}: {
  repo: Repo
  label: string
}): React.JSX.Element {
  const t = useTranslate()
  // Memoized: subscribe so a language change still repaints its labels.
  useTranslation()
  const newSessionLabel = t('sidebar.repoHeader.newSession', 'New session in {{value0}}', {
    value0: label
  })
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className={REPO_HEADER_ACTION_BUTTON_CLASS}
          data-repo-header-action=""
          aria-label={newSessionLabel}
          onKeyDown={stopRepoHeaderKeyboardToggle}
          onPointerDown={handleRepoHeaderActionPointerDown}
          onPointerEnter={() => warmTabBarNewTabMenu({ worktreeId: getRepoMainWorktreeId(repo) })}
          onClick={(event) => {
            event.preventDefault()
            event.stopPropagation()
            const { left, top, width, height } = event.currentTarget.getBoundingClientRect()
            const worktreeId = getRepoMainWorktreeId(repo)
            const executionHostId = repo.executionHostId ?? undefined
            if (activateAndRevealWorkspace(worktreeId, { executionHostId }) !== false) {
              requestNewTabMenu(worktreeId, { left, top, width, height })
            }
          }}
        >
          <Plus className="size-3" />
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom" sideOffset={6}>
        {newSessionLabel}
      </TooltipContent>
    </Tooltip>
  )
})
