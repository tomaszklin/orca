import { plugin, read, set, type PanelContext } from 'orca'
import { editingEpic } from './epic-picker'
import {
  confirmDelete,
  detail,
  load,
  loading,
  message,
  page,
  pageError,
  refreshStatus,
  saving,
  selected,
  status,
  syncDetail
} from './state'

const refreshInterval = 5 * 60 * 1000

export async function refresh(signal?: AbortSignal) {
  const connection = read(status)
  if (!connection?.connected || read(loading) || read(saving)) {
    return
  }
  if (connection.error) {
    refreshStatus()
    return
  }
  const previous = read(page)
  await load('refresh')
  const current = read(page)
  const issue = read(detail)
  if (
    signal?.aborted ||
    !current ||
    current === previous ||
    !issue ||
    issue === 'loading' ||
    'error' in issue
  ) {
    return
  }
  const canUpdate = () =>
    !signal?.aborted &&
    read(page) === current &&
    read(detail) === issue &&
    read(selected) === issue.id &&
    !read(saving) &&
    !read(confirmDelete) &&
    !editingEpic(issue)
  const row =
    current.issues.find((item) => item.id === issue.id) ??
    current.ancestors.find((item) => item.id === issue.id)
  if (!row || row.updated === issue.updated || !canUpdate()) {
    return
  }
  try {
    const updated = await plugin.request('youtrack.issue', { id: issue.id })
    if (canUpdate()) {
      syncDetail(updated)
    }
  } catch (error) {
    if (canUpdate()) {
      set(pageError, message(error))
    }
  }
}

export function startAutoRefresh(ctx: PanelContext) {
  const timer = setInterval(() => void refresh(ctx.signal), refreshInterval)
  return () => clearInterval(timer)
}
