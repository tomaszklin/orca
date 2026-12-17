import { Badge, Button, read, Row, Select, Text, ui } from 'orca'
import { isVisible } from './card-appearance'
import {
  confirmDelete,
  saving,
  updateField,
  type EditableKey,
  type Issue,
  type IssueDetail
} from './state'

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

function dot(color: string | null) {
  return color
    ? {
        svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="4" fill="${color}"/></svg>`
      }
    : {}
}

function FieldPicker({ issue, field }: { issue: IssueDetail; field: EditableKey }) {
  const options = issue.options[field]
  const label = field === 'state' ? 'Status' : 'Priority'
  const current = issue[field]
  const disabled = read(saving) || read(confirmDelete) === issue.id
  const color = field === 'state' ? issue.stateColor : issue.priorityColor
  if (ui.has('Button', 'menu') && (color || options.some((option) => option.color))) {
    return (
      <Button
        size="xs"
        variant="outline"
        {...dot(color)}
        disabled={disabled}
        menu={options.map((option) => ({
          value: option.value,
          label: option.label,
          ...dot(option.color)
        }))}
        onSelect={(value) => {
          if (options.find((option) => option.value === value)?.label !== current) {
            updateField(issue, field, value)
          }
        }}
      >
        {current ?? label}
        {' \u25be'}
      </Button>
    )
  }
  return (
    <Select
      key={`${issue.id}-${field}-${current}`}
      label={label}
      labelHidden
      appearance="badge"
      placeholder={current ?? label}
      value={options.find((option) => option.label === current)?.value ?? ''}
      options={options.map(({ value, label }) => ({ value, label }))}
      disabled={disabled}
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
  const visible = (key: string) => !card || isVisible(key)
  const state = visible('state') && issue.state
  const type = visible('type') && issue.type
  const priority = visible('priority') && issue.priority
  const assignee = visible('assignee')
  const extras = issue.extraFields.flatMap((field) =>
    isVisible(`extra:${field.name}`)
      ? field.values.map(({ label, color }) => (
          <Text key={`${field.name}:${label}`} size="xs" muted {...swatch(color)}>
            {label}
          </Text>
        ))
      : []
  )
  if (card && !state && !type && !priority && !assignee && !extras.length) {
    return null
  }
  return (
    <Row gap="sm" wrap>
      {editor?.options.state.length ? (
        <FieldPicker issue={editor} field="state" />
      ) : state ? (
        <Text size="xs" muted {...swatch(issue.stateColor)}>
          {state}
        </Text>
      ) : null}
      {type ? (
        <Text size="xs" muted {...swatch(issue.typeColor)}>
          {type}
        </Text>
      ) : null}
      {editor?.options.priority.length ? (
        <FieldPicker issue={editor} field="priority" />
      ) : priority ? (
        <Text size="xs" muted {...swatch(issue.priorityColor)}>
          {priority}
        </Text>
      ) : null}
      {assignee ? (
        <Text size="xs" muted truncate={!editor}>
          {issue.assignee ?? 'Unassigned'}
        </Text>
      ) : null}
      {extras}
    </Row>
  )
}
