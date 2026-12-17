export const PRESETS = [
  { value: 'assignee: me #Unresolved', label: 'Assigned to me' },
  {
    value:
      'assignee: me State: Open, Reopen, {In Progress}, {On Hold} or Reviewer: me State: {To Verify}',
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
  return PRESETS.some((preset) => preset.value === updated) ? updated : stored
}
