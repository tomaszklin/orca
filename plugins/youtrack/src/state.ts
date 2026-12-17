// The YouTrack panel's state and its requests to the worker (main.mjs).
import { atom, plugin, read, set } from 'orca'

export type Status = {
  connected: boolean
  url: string
  me: { login: string; name: string } | null
  error: string | null
}
export type IssueRef = { id: string; summary: string }
export type Issue = IssueRef & {
  epic: IssueRef | null
  parents: IssueRef[]
  state: string | null
  assignee: string | null
  priority: string | null
  type: string | null
  stateColor: string | null
  priorityColor: string | null
  typeColor: string | null
  extraFields: {
    name: string
    colorable: boolean
    values: { label: string; color: string | null }[]
  }[]
  resolved: boolean
  updated: number | null
  url: string
}
type EpicGroup = { id: string; title: string; issues: Issue[] }

function matchesFilter(issue: Issue, terms: string[]): boolean {
  const text = [
    issue.id,
    issue.summary,
    issue.state,
    issue.priority,
    issue.type,
    issue.assignee ?? 'Unassigned',
    ...issue.extraFields.flatMap((field) => field.values.map((value) => value.label)),
    issue.epic?.id,
    issue.epic?.summary ?? 'Without Epic',
    ...issue.parents.flatMap((parent) => [parent.id, parent.summary])
  ]
    .join(' ')
    .toLowerCase()
  return terms.every((term) => text.includes(term))
}

export function groupByEpic(issues: Issue[], filter: string): EpicGroup[] {
  const terms = filter.toLowerCase().split(/\s+/).filter(Boolean)
  const seen = new Set<string>()
  const groups = new Map<string, EpicGroup>()
  const ungrouped: EpicGroup = { id: 'without-epic', title: 'Without Epic', issues: [] }
  for (const issue of issues) {
    if (seen.has(issue.id) || (terms.length && !matchesFilter(issue, terms))) {
      continue
    }
    seen.add(issue.id)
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

export type EditableKey = 'state' | 'priority'
export type IssueDetail = Issue & {
  description: string
  deleteId: string | null
  options: Record<EditableKey, { value: string; label: string; color: string | null }[]>
}
export type Page = { issues: Issue[]; nextSkip: number | null; reviewError?: string }
type Workspace = { workspaceId?: string; displayName: string; branch: string }

declare module 'orca' {
  // oxlint-disable-next-line typescript/consistent-type-definitions -- declaration merging needs an interface
  interface PluginRequests {
    'youtrack.state': { input: null; output: Status }
    'youtrack.connect': { input: { url: string; token: string }; output: Status }
    'youtrack.disconnect': { input: null; output: Status }
    'youtrack.issues': { input: { query: string; skip?: number; login?: string }; output: Page }
    'youtrack.issue': { input: { id: string }; output: IssueDetail }
    'youtrack.updateField': {
      input: { id: string; key: EditableKey; value: string; previous: string | null }
      output: IssueDetail
    }
    'youtrack.delete': {
      input: { id: string; deleteId: string; updated: number | null }
      output: { id: string }
    }
    'youtrack.start': { input: { id: string; target: Workspace }; output: { sessionId: string } }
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
export const filterText = atom('')
export const page = atom<Page | null>(null)
export const openError = atom<string | null>(null)
export const pageError = atom<string | null>(null)
export const loading = atom(false)
export const selected = atom<string | null>(null)
export const saving = atom(false)
export const confirmDelete = atom<string | null>(null)
export const detail = atom<IssueDetail | { error: string } | 'loading' | null>(null)
/** The focused workspace, where Start agent launches. */
export const workspace = atom<Workspace | null>(null)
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
  set(filterText, '')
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
  set(filterText, '')
  set(page, null)
  set(query, text.trim())
  set(draftQuery, null)
  set(selected, null)
  set(detail, null)
  void load()
}

let detailRequest = 0

export function select(id: string): void {
  const request = ++detailRequest
  set(confirmDelete, null)
  set(selected, id)
  set(detail, 'loading')
  set(notice, null)
  void plugin
    .request('youtrack.issue', { id })
    .then((next) => request === detailRequest && read(selected) === id && set(detail, next))
    .catch(
      (error) =>
        request === detailRequest && read(selected) === id && set(detail, { error: message(error) })
    )
}

async function save(issue: IssueDetail, change: () => Promise<IssueDetail | null>): Promise<void> {
  if (read(saving) || read(selected) !== issue.id || read(detail) !== issue) {
    return
  }
  set(saving, true)
  set(confirmDelete, null)
  set(notice, null)
  try {
    const updated = await change()
    if (read(selected) === issue.id) {
      detailRequest++
      set(detail, updated)
      if (!updated) {
        set(selected, null)
      }
    }
    const current = read(page)
    if (current) {
      const issues = current.issues.flatMap((row) =>
        row.id !== issue.id
          ? [row]
          : updated
            ? [{ ...updated, epic: row.epic, parents: row.parents }]
            : []
      )
      set(page, { ...current, issues })
      void load()
    }
  } catch (error) {
    if (read(selected) === issue.id) {
      set(notice, { tone: 'danger', text: message(error) })
    } else {
      set(openError, `${issue.id}: ${message(error)}`)
    }
  } finally {
    set(saving, false)
  }
}

export function updateField(issue: IssueDetail, key: EditableKey, value: string): void {
  void save(issue, () =>
    plugin.request('youtrack.updateField', { id: issue.id, key, value, previous: issue[key] })
  )
}

export function deleteIssue(issue: IssueDetail): void {
  const { id, deleteId, updated } = issue
  if (!deleteId || read(confirmDelete) !== id) {
    return
  }
  void save(issue, async () => {
    await plugin.request('youtrack.delete', { id, deleteId, updated })
    return null
  })
}

export function start(id: string): void {
  const active = read(workspace)
  if (!active || read(starting)) {
    return
  }
  const { workspaceId, displayName, branch } = active
  const target = { displayName, branch, ...(workspaceId ? { workspaceId } : {}) }
  set(starting, true)
  set(notice, null)
  void plugin
    .request('youtrack.start', { id, target }, { timeoutMs: 120_000 })
    .then(() =>
      set(notice, { tone: 'success', text: `Started a chat for ${id} in ${target.displayName}.` })
    )
    .catch((error) => set(notice, { tone: 'danger', text: message(error) }))
    .finally(() => set(starting, false))
}
