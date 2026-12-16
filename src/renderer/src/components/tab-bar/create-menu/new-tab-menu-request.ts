import { useEffect, useSyncExternalStore } from 'react'
import { useAppStore } from '@/store'

// Why a TTL: a request whose workspace never shows must not pop the menu on a later visit.
const REQUEST_TTL_MS = 5000
let request: { worktreeId: string; at: number } | null = null
const listeners = new Set<() => void>()

const notify = (): void => listeners.forEach((listener) => listener())
const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Opens the new-tab menu of the workspace's focused tab bar once that workspace shows. */
export function requestNewTabMenu(worktreeId: string): void {
  request = { worktreeId, at: Date.now() }
  notify()
}

export function useOpenRequestedNewTabMenu(
  worktreeId: string,
  groupId: string,
  setOpen: (open: boolean) => void
): void {
  const requested = useSyncExternalStore(subscribe, () => request?.worktreeId === worktreeId)
  const focused = useAppStore(
    (s) =>
      s.activeView === 'terminal' &&
      s.activeWorktreeId === worktreeId &&
      (s.activeGroupIdByWorktree[worktreeId] ?? groupId) === groupId
  )
  useEffect(() => {
    if (!requested || !focused || !request) {
      return
    }
    const fresh = Date.now() - request.at < REQUEST_TTL_MS
    request = null
    notify()
    if (fresh) {
      setOpen(true)
    }
  }, [focused, requested, setOpen])
}
