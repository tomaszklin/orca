import type { Issue } from './state'

export const PRESETS = [
  { value: 'assignee: me #Unresolved', label: 'Assigned to me' },
  {
    value:
      '(assignee: me State: Open, Reopen, Reopened, Blocked, {In Progress}) or (Reviewer: me State: {To Verify})',
    label: 'To do for me'
  },
  { value: 'reported by: me #Unresolved', label: 'Reported by me' },
  { value: '#Unresolved', label: 'All unresolved' },
  { value: 'assignee: me #Resolved', label: 'Done by me' }
]

export function migrateQuery(stored: unknown): string {
  if (typeof stored !== 'string' || stored === 'for: me') {
    return PRESETS[0].value
  }
  const updated = stored.replace(/^for: me\b/, 'assignee: me')
  if (
    updated ===
      'assignee: me State: Open, Reopen, {In Progress}, {On Hold} or Reviewer: me State: {To Verify}' ||
    updated ===
      '(assignee: me State: Open, Reopened, Blocked, {In Progress}) or (Reviewer: me State: {To Verify})'
  ) {
    return PRESETS[1].value
  }
  return PRESETS.some((preset) => preset.value === updated) ? updated : stored
}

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

export function filterIssues(issues: Issue[], filter: string): Issue[] {
  const terms = filter.toLowerCase().split(/\s+/).filter(Boolean)
  return terms.length ? issues.filter((issue) => matchesFilter(issue, terms)) : issues
}
