import { atom, Box, IconButton, read, set, Text } from 'orca'
import { requestEpicMove } from './epic-picker'
import { message, page, saving, status, syncDetail, type Issue, type IssueDetail } from './state'

type Feedback = { tone: 'neutral' | 'success' | 'danger'; text: string }
const feedback = atom<Feedback | null>(null)

function movedRow(row: Issue, moved: IssueDetail): Issue {
  if (row.id === moved.id) {
    return moved
  }
  const index = row.parents.findIndex((parent) => parent.id === moved.id)
  return index === -1 ? row : { ...row, epic: moved.epic, parents: row.parents.slice(index) }
}

export async function transferIssue(id: string, epic: Issue, onPlaced: () => void) {
  const current = read(page)
  const site = read(status)?.url
  if (read(saving)) {
    set(feedback, {
      tone: 'danger',
      text: 'Wait for the current save to finish, then move the issue.'
    })
    return
  }
  const issue =
    current?.issues.find((row) => row.id === id) ?? current?.ancestors.find((row) => row.id === id)
  if (!issue || issue.type?.toLowerCase() === 'epic') {
    return
  }
  if (issue.epic?.id === epic.id) {
    if (!issue.parents.length) {
      onPlaced()
    }
    return
  }
  set(saving, true)
  set(feedback, { tone: 'neutral', text: `Moving ${id} to ${epic.id}…` })
  try {
    const updated = await requestEpicMove(issue, epic.id)
    if (read(status)?.url !== site) {
      set(feedback, null)
      return
    }
    const latest = read(page)
    if (latest) {
      set(page, {
        ...latest,
        issues: latest.issues.map((row) => movedRow(row, updated)),
        ancestors: latest.ancestors.map((row) => movedRow(row, updated))
      })
    }
    syncDetail(updated)
    onPlaced()
    set(feedback, { tone: 'success', text: `${id} moved to ${epic.id} · ${epic.summary}` })
  } catch (error) {
    set(feedback, { tone: 'danger', text: `${id} → ${epic.id}: ${message(error)}` })
  } finally {
    set(saving, false)
  }
}

export function TransferNotice() {
  const result = read(feedback)
  if (!result) {
    return null
  }
  return (
    <Box direction="row" align="center" shrink={false} padding="xs" gap="xs">
      <Box grow width={0}>
        <Text size="xs" tone={result.tone}>
          {result.text}
        </Text>
      </Box>
      {result.tone !== 'neutral' ? (
        <IconButton
          label="Dismiss move result"
          icon="close"
          size="xs"
          variant="ghost"
          onPress={() => set(feedback, null)}
        />
      ) : null}
    </Box>
  )
}
