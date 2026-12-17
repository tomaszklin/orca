import { atom, Box, Checkbox, read, Row, Select, set, Text, ui, update } from 'orca'
import { page, type Issue } from './state'

export const appearanceOpen = atom(false)
export const showEpicId = atom('youtrack.showEpicId', true, { persist: 'plugin' })
const showEpicColorBar = atom('youtrack.showEpicColorBar', true, { persist: 'plugin' })
const scheme = atom('youtrack.colorScheme', 'priority', { persist: 'plugin' })
const defaults: Record<string, boolean> = {
  state: true,
  type: true,
  priority: true,
  assignee: false
}
const visibleFields = atom('youtrack.cardFields', defaults, { persist: 'plugin' })
const supportsBarColor = ui.has('ListItem', 'barColor')

export function isVisible(key: string) {
  return read(visibleFields)[key] ?? defaults[key] ?? false
}

export function cardBar(issue: Issue) {
  const key = read(scheme)
  if (
    !supportsBarColor ||
    key === 'none' ||
    (issue.type?.toLowerCase() === 'epic' && !read(showEpicColorBar))
  ) {
    return {}
  }
  const color =
    key === 'priority' || key === 'type' || key === 'state'
      ? issue[`${key}Color` as const]
      : issue.extraFields
          .find((field) => `extra:${field.name}` === key)
          ?.values.find((v) => v.color)?.color
  return color ? { barColor: color } : {}
}

export function CardAppearance() {
  const fields = new Map([
    ['state', { label: 'State', colorable: true }],
    ['type', { label: 'Type', colorable: true }],
    ['priority', { label: 'Priority', colorable: true }],
    ['assignee', { label: 'Assignee', colorable: false }]
  ])
  for (const issue of read(page)?.issues ?? []) {
    for (const field of issue.extraFields) {
      fields.set(`extra:${field.name}`, { label: field.name, colorable: field.colorable })
    }
  }
  const selected = read(scheme)
  const options = [{ value: 'none', label: 'None' }]
  for (const [value, field] of fields) {
    if (field.colorable) {
      options.push({ value, label: field.label })
    }
  }
  if (selected.startsWith('extra:') && !fields.has(selected)) {
    options.push({ value: selected, label: selected.slice(6) })
  }
  return (
    <Box border radius="md" padding="sm" gap="sm">
      <Row gap="sm">
        <Text size="xs" muted>
          Color scheme
        </Text>
        <Box grow minWidth={0}>
          <Select
            label="Color scheme"
            labelHidden
            value={selected}
            options={options}
            onChange={(value) => set(scheme, value)}
          />
        </Box>
      </Row>
      <Checkbox
        label="Show epic ID"
        checked={read(showEpicId)}
        onChange={(checked) => set(showEpicId, checked)}
      />
      <Checkbox
        label="Show epic color bar"
        checked={read(showEpicColorBar)}
        onChange={(checked) => set(showEpicColorBar, checked)}
      />
      <Text size="xs" muted>
        Fields below summary
      </Text>
      <Box columns={2} gap="sm">
        {Array.from(fields, ([key, field]) => (
          <Checkbox
            key={key}
            label={field.label}
            checked={isVisible(key)}
            onChange={(checked) =>
              update(visibleFields, (values) => ({ ...values, [key]: checked }))
            }
          />
        ))}
      </Box>
    </Box>
  )
}
