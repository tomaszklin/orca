// The YouTrack panel's state and its requests to the worker (main.mjs).
import { atom, plugin, read, set } from 'orca'

export type Status = {
  connected: boolean
  url: string
  me: { login: string; name: string } | null
  error: string | null
}
export type Issue = {
  id: string
  summary: string
  epic: { id: string; summary: string } | null
  state: string | null
  assignee: string | null
  priority: string | null
  type: string | null
  stateColor: string | null
  priorityColor: string | null
  typeColor: string | null
  resolved: boolean
  updated: number | null
  url: string
}
type EpicGroup = { id: string; title: string; issues: Issue[] }

export function groupByEpic(issues: Issue[]): EpicGroup[] {
  const groups = new Map<string, EpicGroup>()
  const ungrouped: EpicGroup = { id: 'without-epic', title: 'Without Epic', issues: [] }
  for (const issue of issues) {
    const epic = issue.epic
    if (!epic) {
      ungrouped.issues.push(issue)
      continue
    }
    let group = groups.get(epic.id)
    if (!group) {
      group = { id: epic.id, title: epic.summary, issues: [] }
      groups.set(epic.id, group)
    }
    group.issues.push(issue)
  }
  const result = Array.from(groups.values())
  if (ungrouped.issues.length) {
    result.push(ungrouped)
  }
  return result
}

export type IssueDetail = Issue & { description: string }
export type Page = { issues: Issue[]; nextSkip: number | null; reviewError?: string }
export type Workspace = { workspaceId?: string; displayName: string } | null

declare module 'orca' {
  // oxlint-disable-next-line typescript/consistent-type-definitions -- declaration merging needs an interface
  interface PluginRequests {
    'youtrack.state': { input: null; output: Status }
    'youtrack.connect': { input: { url: string; token: string }; output: Status }
    'youtrack.disconnect': { input: null; output: Status }
    'youtrack.issues': { input: { query: string; skip?: number; login?: string }; output: Page }
    'youtrack.issue': { input: { id: string }; output: IssueDetail }
    'youtrack.start': { input: { id: string; workspaceId: string }; output: { terminalId: string } }
  }
}

export const PRESETS = [
  { value: 'for: me #Unresolved', label: 'Assigned to me' },
  { value: 'reported by: me #Unresolved', label: 'Reported by me' },
  { value: '#Unresolved', label: 'All unresolved' },
  { value: 'for: me #Resolved', label: 'Done by me' }
]
export const CUSTOM = 'custom'

export const status = atom<Status | null>(null)
export const statusError = atom<string | null>(null)
export const draftUrl = atom('')
export const draftToken = atom('')
export const connecting = atom(false)
export const query = atom('youtrack.query', PRESETS[0].value, { persist: 'plugin' })
export const draftQuery = atom<string | null>(null)
export const page = atom<Page | null>(null)
export const openError = atom<string | null>(null)
export const pageError = atom<string | null>(null)
export const loading = atom(false)
export const selected = atom<string | null>(null)
export const detail = atom<IssueDetail | { error: string } | 'loading' | null>(null)
/** The focused workspace, where Start agent launches. */
export const workspace = atom<Workspace>(null)
export const starting = atom(false)
export const notice = atom<{ tone: 'success' | 'danger'; text: string } | null>(null)

export const message = (error: unknown) => (error instanceof Error ? error.message : String(error))

export function receiveStatus(next: Status): void {
  set(status, next)
  set(statusError, null)
  if (next.connected && !next.error) {
    void load()
  } else if (!next.connected) {
    set(draftUrl, read(draftUrl) || next.url)
  }
}

export function refreshStatus(): void {
  set(statusError, null)
  void plugin
    .request('youtrack.state', null)
    .then(receiveStatus)
    .catch((error) => set(statusError, message(error)))
}

export function connect(): void {
  set(connecting, true)
  set(statusError, null)
  void plugin
    .request('youtrack.connect', { url: read(draftUrl), token: read(draftToken) })
    .then((next) => {
      set(draftToken, '')
      receiveStatus(next)
    })
    .catch((error) => set(statusError, message(error)))
    .finally(() => set(connecting, false))
}

export function disconnect(): void {
  loadId++
  set(loading, false)
  set(page, null)
  set(selected, null)
  set(detail, null)
  void plugin
    .request('youtrack.disconnect', null)
    .then(receiveStatus)
    .catch((error) => set(statusError, message(error)))
}

let loadId = 0

export async function load(more = false): Promise<void> {
  const id = ++loadId
  const previous = read(page)
  const skip = more ? (previous?.nextSkip ?? 0) : 0
  set(loading, true)
  set(pageError, null)
  set(openError, null)
  try {
    const next = await plugin.request('youtrack.issues', {
      query: read(query),
      skip,
      login: read(status)?.me?.login
    })
    if (id === loadId) {
      if (more && previous) {
        const issues = [...previous.issues, ...next.issues]
        if (read(query) === PRESETS[0].value) {
          issues.sort((a, b) => (b.updated ?? 0) - (a.updated ?? 0))
        }
        set(page, { ...next, issues, reviewError: previous.reviewError ?? next.reviewError })
      } else {
        set(page, next)
      }
    }
  } catch (error) {
    if (id === loadId) {
      set(pageError, message(error))
    }
  } finally {
    if (id === loadId) {
      set(loading, false)
    }
  }
}

export function search(text: string): void {
  set(page, null)
  set(query, text.trim())
  set(draftQuery, null)
  set(selected, null)
  set(detail, null)
  void load()
}

export function select(id: string): void {
  set(selected, id)
  set(detail, 'loading')
  set(notice, null)
  void plugin
    .request('youtrack.issue', { id })
    .then((next) => read(selected) === id && set(detail, next))
    .catch((error) => read(selected) === id && set(detail, { error: message(error) }))
}

export function start(id: string): void {
  const target = read(workspace)
  if (!target?.workspaceId) {
    return
  }
  set(starting, true)
  set(notice, null)
  void plugin
    .request('youtrack.start', { id, workspaceId: target.workspaceId }, { timeoutMs: 120_000 })
    .then(() =>
      set(notice, { tone: 'success', text: `Started an agent on ${id} in ${target.displayName}.` })
    )
    .catch((error) => set(notice, { tone: 'danger', text: message(error) }))
    .finally(() => set(starting, false))
}
