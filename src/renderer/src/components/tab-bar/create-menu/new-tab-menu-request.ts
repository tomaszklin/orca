import { useEffect, useSyncExternalStore } from 'react'
import { useAppStore } from '@/store'
import type { TabBarCreateMenuShell } from './use-tab-bar-create-menu-shell'

/** Viewport rect of the control the menu hangs under. */
export type NewTabMenuAnchor = { left: number; top: number; width: number; height: number }

// Why a TTL: a request whose workspace never shows must not pop the menu on a later visit.
const REQUEST_TTL_MS = 5000
let request: { worktreeId: string; anchor: NewTabMenuAnchor; at: number } | null = null
const listeners = new Set<() => void>()

const notify = (): void => listeners.forEach((listener) => listener())
const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Opens the new-tab menu of the workspace's focused tab bar under `anchor` once that workspace shows. */
export function requestNewTabMenu(worktreeId: string, anchor: NewTabMenuAnchor): void {
  request = { worktreeId, anchor, at: Date.now() }
  notify()
}

export function useOpenRequestedNewTabMenu(
  worktreeId: string,
  groupId: string,
  { setNewTabMenuOpen, setNewTabMenuAnchor }: TabBarCreateMenuShell
): void {
  const requested = useSyncExternalStore(subscribe, () => request?.worktreeId === worktreeId)
  // Why strict: a strip drawn before the workspace's group exists is replaced once it does, taking the menu with it.
  const focused = useAppStore(
    (s) =>
      s.activeView === 'terminal' &&
      s.activeWorktreeId === worktreeId &&
      s.activeGroupIdByWorktree[worktreeId] === groupId
  )
  useEffect(() => {
    if (!requested || !focused || !request) {
      return
    }
    const { anchor, at } = request
    request = null
    notify()
    if (Date.now() - at < REQUEST_TTL_MS) {
      setNewTabMenuAnchor(anchor)
      setNewTabMenuOpen(true)
    }
  }, [focused, requested, setNewTabMenuAnchor, setNewTabMenuOpen])
}
