import { atom, Box, Button, Input, plugin, read, Row, Select, set, Text } from 'orca'
import {
  detail,
  message,
  save,
  notice,
  saving,
  type Issue,
  type IssueDetail,
  type IssueRef
} from './state'

type Picker = {
  issue: IssueDetail
  choices: IssueRef[] | null
  search: string
  target: string
}
const picker = atom<Picker | null>(null)

async function openPicker(issue: IssueDetail) {
  const pending = { issue, choices: null, search: '', target: '' }
  set(notice, null)
  set(picker, pending)
  try {
    const epics = await plugin.request('youtrack.epics', { id: issue.id })
    if (read(picker) === pending) {
      set(picker, { ...pending, choices: epics.filter((epic) => epic.id !== issue.epic?.id) })
    }
  } catch (error) {
    if (read(picker) === pending && read(detail) === issue) {
      set(picker, null)
      set(notice, { tone: 'danger', text: message(error) })
    }
  }
}

export function requestEpicMove(issue: Issue, epicId: string) {
  const parent = issue.parents.at(-1) ?? issue.epic
  return plugin.request('youtrack.moveToEpic', {
    id: issue.id,
    epicId,
    parentId: parent?.id ?? null,
    updated: issue.updated
  })
}

export function ChangeEpic({ issue }: { issue: IssueDetail }) {
  if (issue.epic?.id === issue.id) {
    return null
  }
  return (
    <Button size="sm" variant="ghost" disabled={read(saving)} onPress={() => openPicker(issue)}>
      {issue.epic ? 'Change epic' : 'Set epic'}
    </Button>
  )
}

export function editingEpic(issue: IssueDetail) {
  return read(picker)?.issue === issue
}

export function EpicPicker() {
  const draft = read(picker)
  if (!draft) {
    return null
  }
  const { issue, choices, search, target } = draft
  const parent = issue.parents.at(-1)
  const options = (choices ?? [])
    .map(({ id, summary }) => ({
      value: id,
      label: `${id} · ${summary}`.slice(0, 1024)
    }))
    .filter((option) => option.label.toLowerCase().includes(search.trim().toLowerCase()))
  const chosen = options.find((option) => option.value === target)
  return (
    <Box gap="xs">
      <Text size="xs" muted>
        {issue.epic ? `Current epic: ${issue.epic.id} · ${issue.epic.summary}` : 'Without Epic'}
      </Text>
      {parent ? (
        <Text size="xs" tone="warning">
          {`This will replace the direct parent ${parent.id} · ${parent.summary}. Only ${issue.id} and its subtasks will move.`}
        </Text>
      ) : null}
      {choices ? (
        <Input
          type="search"
          label="Find epic"
          labelHidden
          placeholder="Find epic by ID or title"
          value={search}
          onChange={(value) => set(picker, { ...draft, search: value, target: '' })}
        />
      ) : (
        <Text muted>Loading epics…</Text>
      )}
      {options.length ? (
        <Select
          label="New epic"
          labelHidden
          placeholder="Choose epic"
          options={options}
          value={target}
          onChange={(value) => set(picker, { ...draft, target: value })}
        />
      ) : choices ? (
        <Text size="xs" muted>
          No matching epics.
        </Text>
      ) : null}
      <Row gap="xs">
        <Button size="sm" variant="outline" onPress={() => set(picker, null)}>
          Cancel
        </Button>
        <Button
          size="sm"
          variant="solid"
          disabled={!chosen || read(saving)}
          onPress={() => {
            if (chosen) {
              set(picker, null)
              void save(issue, () => requestEpicMove(issue, chosen.value))
            }
          }}
        >
          {chosen ? `Move to ${chosen.value}` : 'Move'}
        </Button>
      </Row>
    </Box>
  )
}
