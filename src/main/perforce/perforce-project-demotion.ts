import type { BrowserWindow } from 'electron'
import type { Store } from '../persistence/loading-store/store'
import { isFolderRepo } from '../../shared/repository/repo-kind'
import {
  getRepoExecutionHostId,
  getRepoRoutingConnectionId,
  LOCAL_EXECUTION_HOST_ID
} from '../../shared/execution-host/execution-host'
import { isPerforceRoot } from './perforce-root'

/** Perforce projects saved as Git (e.g. Unreal's GitDependencies leaves a .git/ue-gitdeps) go back to folder projects. */
export async function demotePerforceGitProjects(
  store: Store,
  mainWindow: BrowserWindow | null
): Promise<void> {
  const local = store
    .getRepos()
    .filter(
      (repo) =>
        !isFolderRepo(repo) &&
        !getRepoRoutingConnectionId(repo) &&
        getRepoExecutionHostId(repo) === LOCAL_EXECUTION_HOST_ID
    )
  const isRoot = await Promise.all(local.map((repo) => isPerforceRoot(repo.path)))
  const candidates = local.filter((_, index) => isRoot[index])
  if (candidates.length === 0) {
    return
  }
  const [{ reopenProjectAsFolder }, { invalidateAuthorizedRootsCache }, notifications, worktrees] =
    await Promise.all([
      import('../workspaces/catalog/reopen-project-as-folder'),
      import('../ipc/worktrees/removal/registered-worktree-roots-cache'),
      import('../ipc/repos/repos-changed-notification'),
      import('../ipc/worktrees/worktree-remote')
    ])
  for (const repo of candidates) {
    try {
      await reopenProjectAsFolder(store, repo)
      invalidateAuthorizedRootsCache()
      notifications.notifyReposChanged(mainWindow)
      worktrees.notifyWorktreesChanged(mainWindow, repo.id)
    } catch (error) {
      console.warn('[perforce] could not reopen a Perforce project as a folder:', repo.path, error)
    }
  }
}
