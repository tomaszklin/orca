import { readWorktreeTabs, tabForPane } from './chat-feed-target'
import type { HostClient } from './car-sessions'

// Orca Voice fork: each session's model and effort for the car's session rows (owner,
// 2026-12-01: "beside done / working, the model and the effort set"). `worktree.ps` rows do not
// carry them; the tabs of a worktree do, in each agent's status.

export type SessionModel = { model: string | null; effort: string | null }

const READ_EVERY_MS = 60_000

const models = new Map<string, SessionModel>()
const readAt = new Map<string, number>()

/** The model and effort last read for a session (full pane key), or undefined. */
export function sessionModel(paneKey: string): SessionModel | undefined {
  return models.get(paneKey)
}

type ModelRow = {
  paneKey: string
  rawPaneKey: string
  worktreeId: string | null
}

/**
 * Reads each worktree's tabs at most once a minute; `changed` runs when a session's model or
 * effort is new, so the car gets them.
 */
export function refreshSessionModels<T extends ModelRow>(
  rows: readonly T[],
  hosts: readonly HostClient[],
  hostOf: (row: T) => string,
  changed: () => void
): void {
  const byWorktree = new Map<
    string,
    { client: HostClient['client']; worktreeId: string; rows: T[] }
  >()
  for (const row of rows) {
    if (!row.worktreeId) {
      continue
    }
    const hostId = hostOf(row)
    const host = hosts.find((candidate) => candidate.hostId === hostId)
    if (!host || host.client.getState() !== 'connected') {
      continue
    }
    const key = `${hostId}\u001f${row.worktreeId}`
    const entry = byWorktree.get(key) ?? {
      client: host.client,
      worktreeId: row.worktreeId,
      rows: []
    }
    entry.rows.push(row)
    byWorktree.set(key, entry)
  }
  const now = Date.now()
  for (const [key, { client, worktreeId, rows: worktreeRows }] of byWorktree) {
    if (now - (readAt.get(key) ?? 0) < READ_EVERY_MS) {
      continue
    }
    readAt.set(key, now)
    void readWorktreeTabs(client, worktreeId)
      .then((tabs) => {
        let anyChange = false
        for (const row of worktreeRows) {
          const status = tabForPane(tabs, row.rawPaneKey)?.agentStatus
          const model = status?.model
          const effort = status?.providerSession?.effort
          const next: SessionModel = {
            model: typeof model === 'string' ? model : null,
            effort: typeof effort === 'string' ? effort : null
          }
          const before = models.get(row.paneKey)
          if (before?.model !== next.model || before?.effort !== next.effort) {
            models.set(row.paneKey, next)
            anyChange = true
          }
        }
        if (anyChange) {
          changed()
        }
      })
      .catch(() => undefined)
  }
}

/** "claude-opus-5-5" → "Opus 5.5"; other names stay as they are. */
export function modelLabel(model: string | null): string | null {
  if (!model) {
    return null
  }
  const family = /(opus|sonnet|haiku|fable)[-_ ]?(\d+)?(?:[-_.](\d+))?/i.exec(model)
  if (!family) {
    return model
  }
  const name = family[1][0].toUpperCase() + family[1].slice(1).toLowerCase()
  const version = [family[2], family[3]].filter(Boolean).join('.')
  return version ? `${name} ${version}` : name
}
