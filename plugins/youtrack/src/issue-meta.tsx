import { Badge, read, Row, Select, Text, ui } from 'orca'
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

export function IssueMeta({ issue, editor }: { issue: Issue; editor?: IssueDetail }) {
  return (
    <Row gap="sm" wrap>
      {editor?.options.state.length ? (
        <FieldPicker issue={editor} field="state" />
      ) : issue.state ? (
        <Text size="xs" weight="medium" {...swatch(issue.stateColor)}>
          {issue.state}
        </Text>
      ) : null}
      {issue.type ? (
        <Text size="xs" {...swatch(issue.typeColor)}>
          {issue.type}
        </Text>
      ) : null}
      {editor?.options.priority.length ? (
        <FieldPicker issue={editor} field="priority" />
      ) : issue.priority ? (
        <Text size="xs" {...swatch(editor || !supportsBarColor ? issue.priorityColor : null)}>
          {issue.priority}
        </Text>
      ) : null}
      <Text size="xs" muted truncate={!editor}>
        {issue.assignee ?? 'Unassigned'}
      </Text>
    </Row>
  )
}
