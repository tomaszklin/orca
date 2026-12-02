import { isRecord } from '../../../src/shared/agent-status/child-work/agent-status-child-work-value-guards'
import {
  hostRepoCatalogSnapshotRead,
  hostViewSettingsRead
} from '../host-screen/host-screen-operations'
import type { HostWorktree } from './auto-read-agent-rows'
import type { HostClient } from './car-sessions'

// Orca Voice fork: projects kept out of sight in Orca stay out of the car (owner, 2026-11-28): the
// ones hidden with Hide project, and the ones in a project group collapsed in Orca's sidebar.

// Hiding or collapsing is rare; the car learns of it within a minute.
const READ_EVERY_MS = 60_000

type HostHidden = {
  snapshotId: string | null
  repos: readonly unknown[]
  repoIds: ReadonlySet<string>
  readAt: number
}

const hosts = new Map<string, HostHidden>()
const reading = new Set<string>()

// Also the projects Orca's project filter leaves out (owner, 2026-12-02: "only the projects I see
// in Orca"). As in Orca, a filter naming only hidden or removed projects filters nothing.
function hiddenRepoIds(
  repos: readonly unknown[],
  collapsed: ReadonlySet<string>,
  filterRepoIds: readonly string[]
): Set<string> {
  const ids = new Set<string>()
  const listed: string[] = []
  for (const repo of repos) {
    if (!isRecord(repo) || typeof repo.id !== 'string') {
      continue
    }
    const group = typeof repo.projectGroupId === 'string' ? repo.projectGroupId : null
    if (typeof repo.hiddenAt === 'number') {
      ids.add(repo.id)
      continue
    }
    listed.push(repo.id)
    if (group !== null && collapsed.has(`project-group:${group}`)) {
      ids.add(repo.id)
    }
  }
  const filter = new Set(filterRepoIds.filter((id) => listed.includes(id)))
  if (filter.size > 0) {
    for (const id of listed) {
      if (!filter.has(id)) {
        ids.add(id)
      }
    }
  }
  return ids
}

async function readHidden(hostId: string, client: HostClient['client']): Promise<void> {
  if (reading.has(hostId)) {
    return
  }
  reading.add(hostId)
  try {
    const held = hosts.get(hostId)
    const [repoReply, uiReply] = await Promise.all([
      hostRepoCatalogSnapshotRead.request(client, { afterSnapshotId: held?.snapshotId ?? null }),
      hostViewSettingsRead.request(client)
    ])
    const repos = hostRepoCatalogSnapshotRead.interpret(repoReply)
    const ui = hostViewSettingsRead.interpret(uiReply)
    if (!repos?.accepted) {
      return
    }
    const { value } = repos
    const catalog =
      value.kind === 'catalog'
        ? { snapshotId: value.snapshotId, repos: value.repos as readonly unknown[] }
        : held && value.snapshotId === held.snapshotId
          ? held
          : null
    if (!catalog) {
      // An unchanged reply for a snapshot no longer held: read it whole next time.
      hosts.delete(hostId)
      return
    }
    const collapsed = new Set(ui?.accepted ? (ui.value.collapsedGroups ?? []) : [])
    const filterRepoIds = ui?.accepted ? (ui.value.filterRepoIds ?? []) : []
    hosts.set(hostId, {
      snapshotId: catalog.snapshotId,
      repos: catalog.repos,
      repoIds: hiddenRepoIds(catalog.repos, collapsed, filterRepoIds),
      readAt: Date.now()
    })
  } catch {
    // What was known stays until the next read.
  } finally {
    reading.delete(hostId)
  }
}

/** Reads each connected host's hidden projects about once a minute. */
export function refreshCarHiddenProjects(clients: readonly HostClient[]): void {
  const now = Date.now()
  for (const { hostId, client } of clients) {
    const readAt = hosts.get(hostId)?.readAt ?? 0
    if (client.getState() === 'connected' && now - readAt >= READ_EVERY_MS) {
      void readHidden(hostId, client)
    }
  }
}

export function isCarWorktreeHidden(
  hostId: string,
  worktree: Pick<HostWorktree, 'repoId'>
): boolean {
  return worktree.repoId !== null && (hosts.get(hostId)?.repoIds.has(worktree.repoId) ?? false)
}
