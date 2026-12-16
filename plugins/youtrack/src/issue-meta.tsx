import { atom, Badge, Button, env, read, Row, Select, Text, ui, update } from 'orca'
import {
  confirmDelete,
  saving,
  updateField,
  type EditableKey,
  type Issue,
  type IssueDetail
} from './state'

export const supportsBarColor = ui.has('ListItem', 'barColor')
const supportsLabels = ui.has('Badge', 'labelStyle')
const supportsSwatches = ui.has('Text', 'dotColor')

const allFields = { assignee: true, priority: true, type: true }
const visibleFields = atom(
  'youtrack.cardFields',
  { ...allFields, assignee: false },
  { persist: 'plugin' }
)
const fields = [
  {
    key: 'assignee',
    label: 'assignee',
    path: 'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2'
  },
  { key: 'priority', label: 'priority text', path: 'M5 22V4c6-5 9 5 16 0v11c-7 5-10-5-16 0' },
  { key: 'type', label: 'issue type', path: 'M3 3h10l9 9-10 10-9-9ZM8 8h.1' }
] as const

export function CardFieldToggles() {
  const visible = read(visibleFields)
  const stroke = env.theme.colorScheme === 'dark' ? '#f0f0f0' : '#0a0a0a'
  return (
    <Row gap="xs">
      {fields.map(({ key, label, path }) => (
        <Button
          key={key}
          size="xs"
          variant={visible[key] ? 'solid' : 'ghost'}
          tooltip={`${visible[key] ? 'Hide' : 'Show'} ${label}`}
          svg={`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="${visible[key] ? 1 : 0.55}"><path d="${path}"/></svg>`}
          onPress={() => update(visibleFields, (current) => ({ ...current, [key]: !current[key] }))}
        />
      ))}
    </Row>
  )
}

function swatch(color: string | null) {
  return supportsSwatches && color ? { dotColor: color } : {}
}

export function issueLabelStyle(issue: Issue): 'violet' | 'neutral' {
  return issue.id.startsWith('DIVX-') ? 'violet' : 'neutral'
}

export function IssueTitle({ issue }: { issue: Issue }) {
  const style = issueLabelStyle(issue)
  const label = supportsLabels
    ? { labelStyle: style }
    : { tone: style === 'violet' ? ('accent' as const) : ('neutral' as const) }
  return (
    <Row gap="xs">
      <Badge {...label}>{issue.id}</Badge>
      <Text weight="medium" truncate>
        {issue.summary}
      </Text>
    </Row>
  )
}

function FieldPicker({ issue, field }: { issue: IssueDetail; field: EditableKey }) {
  const options = issue.options[field]
  const label = field === 'state' ? 'Status' : 'Priority'
  const current = issue[field]
  return (
    <Select
      key={`${issue.id}-${field}-${current}`}
      label={label}
      labelHidden
      appearance="badge"
      placeholder={current ?? label}
      value={options.find((option) => option.label === current)?.value ?? ''}
      options={options}
      disabled={read(saving) || read(confirmDelete) === issue.id}
      onChange={(value) => updateField(issue, field, value)}
    />
  )
}

export function IssueMeta({
  issue,
  editor,
  card = false
}: {
  issue: Issue
  editor?: IssueDetail
  card?: boolean
}) {
  const visible = card ? read(visibleFields) : allFields
  return (
    <Row gap="sm" wrap>
      {editor?.options.state.length ? (
        <FieldPicker issue={editor} field="state" />
      ) : issue.state ? (
        <Text size="xs" weight="medium" {...swatch(issue.stateColor)}>
          {issue.state}
        </Text>
      ) : null}
      {visible.type && issue.type ? (
        <Text size="xs" {...swatch(issue.typeColor)}>
          {issue.type}
        </Text>
      ) : null}
      {editor?.options.priority.length ? (
        <FieldPicker issue={editor} field="priority" />
      ) : visible.priority && issue.priority ? (
        <Text size="xs" {...swatch(editor || !supportsBarColor ? issue.priorityColor : null)}>
          {issue.priority}
        </Text>
      ) : null}
      {visible.assignee ? (
        <Text size="xs" muted truncate={!editor}>
          {issue.assignee ?? 'Unassigned'}
        </Text>
      ) : null}
    </Row>
  )
}
