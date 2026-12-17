import {
  atom,
  Box,
  IconButton,
  List,
  ListItem,
  Row,
  Stack,
  Text,
  read,
  set,
  shell,
  ui,
  update
} from 'orca'
import {
  filterText,
  message,
  openError,
  select,
  selected,
  status,
  type Issue,
  type Page
} from './state'
import { IssueMeta, IssueTitle, issueLabelStyle } from './issue-meta'
import { cardBar } from './card-appearance'
import { ordered, OrderRow, reordering } from './order'

const supportsBadgePress = ui.has('ListItem', 'onBadgePress')
export function openIssue(issue: Issue): void {
  set(openError, null)
  void shell
    .openExternal(issue.url)
    .catch((error) => set(openError, `Could not open ${issue.id}: ${message(error)}`))
}

type Branch = { id: string; issue: Issue; children: Map<string, Branch> }
const collapsed = atom<string[]>('youtrack.collapsedIssues', [], { persist: 'plugin' })
const filteredCollapse = atom<string[]>([])

function branches(matches: Issue[], current: Page) {
  const available = new Map(
    [...current.ancestors, ...current.issues].map((issue) => [issue.id, issue])
  )
  const roots = new Map<string, Branch>()
  for (const issue of matches) {
    const path = [...issue.parents, issue]
    if (issue.epic && issue.epic.id !== issue.id) {
      path.unshift(issue.epic)
    }
    let siblings = roots
    for (const ref of path) {
      const row = available.get(ref.id)
      if (!row) {
        continue
      }
      let branch = siblings.get(row.id)
      if (!branch) {
        branch = { id: row.id, issue: row, children: new Map() }
        siblings.set(row.id, branch)
      }
      siblings = branch.children
    }
  }
  return roots
}

function IssueRow({ i }: { i: Issue }) {
  const picked = read(selected)
  return (
    <List label={i.id}>
      <ListItem
        {...cardBar(i)}
        {...(supportsBadgePress
          ? {
              badge: i.id,
              labelStyle: issueLabelStyle(i),
              onBadgePress: () => openIssue(i),
              title: i.summary.slice(0, 1024)
            }
          : {})}
        current={i.id === picked}
        onPress={() => select(i.id)}
      >
        {!supportsBadgePress ? <IssueTitle issue={i} /> : null}
        <IssueMeta issue={i} card />
      </ListItem>
    </List>
  )
}

function Rows({
  nodes,
  parent,
  depth
}: {
  nodes: Map<string, Branch>
  parent: string
  depth: number
}) {
  const rows = ordered(parent, Array.from(nodes.values()))
  const ids = rows.map((row) => row.id)
  const editing = read(reordering)
  const hidden = read(filterText).trim() ? filteredCollapse : collapsed
  return (
    <Box gap="none">
      {rows.map(({ id, issue, children }, index) => {
        const key = `${read(status)?.url}/${id}`
        const closed = read(hidden).includes(key)
        return (
          <Box key={id} gap="none">
            <Row gap="none">
              <Box width={24 + depth * 14} shrink={false} align="end">
                {children.size ? (
                  <IconButton
                    icon={closed ? 'next' : 'expand'}
                    label={`${closed ? 'Expand' : 'Collapse'} ${id} (${children.size})`}
                    size="xs"
                    variant="ghost"
                    onPress={() =>
                      update(hidden, (keys) =>
                        keys.includes(key) ? keys.filter((entry) => entry !== key) : [...keys, key]
                      )
                    }
                  />
                ) : null}
              </Box>
              <Box grow width={0}>
                {editing ? (
                  <OrderRow parent={parent} ids={ids} index={index} title={issue.summary} />
                ) : (
                  <IssueRow i={issue} />
                )}
              </Box>
            </Row>
            {!closed && children.size ? (
              <Rows nodes={children} parent={id} depth={depth + 1} />
            ) : null}
          </Box>
        )
      })}
    </Box>
  )
}

export function IssueTree({ matches, current }: { matches: Issue[]; current: Page }) {
  return (
    <Stack gap="xs">
      {read(reordering) ? (
        <Text size="xs" muted>
          Order in Orca only. Use the arrows, then select {'\u2713'}.
        </Text>
      ) : null}
      <Rows nodes={branches(matches, current)} parent="roots" depth={0} />
    </Stack>
  )
}
