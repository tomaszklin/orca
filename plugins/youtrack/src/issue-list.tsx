import {
  atom,
  Box,
  IconButton,
  List,
  ListItem,
  Row,
  Stack,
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
  page,
  select,
  selected,
  status,
  type Issue,
  type Page
} from './state'
import { IssueMeta, IssueTitle, issueLabelStyle } from './issue-meta'
import { cardBar, showEpicId } from './card-appearance'
import { ordered, move, place } from './order'
import { transferIssue } from './issue-transfer'

const supportsReorder = ui.has('Stack', 'onReorder')
const supportsTransfer = ui.has('Stack', 'onTransfer')
const supportsEmphasis = ui.has('ListItem', 'emphasized')
const supportsBadgePress = ui.has('ListItem', 'onBadgePress')
const toggleWidth = 16
const levelIndent = 8
export function openIssue(issue: Issue): void {
  set(openError, null)
  void shell
    .openExternal(issue.url)
    .catch((error) => set(openError, `Could not open ${issue.id}: ${message(error)}`))
}

type Branch = { id: string; issue: Issue | null; children: Map<string, Branch> }
const collapsed = atom<string[]>([])
const filteredCollapse = atom<string[]>([])

function branches(matches: Issue[], current: Page) {
  const available = new Map(
    [...current.ancestors, ...current.issues].map((issue) => [issue.id, issue])
  )
  const roots = new Map<string, Branch>()
  const ungrouped: Branch = { id: 'without-epic', issue: null, children: new Map() }
  for (const issue of matches) {
    const path = [...issue.parents, issue]
    if (issue.epic && issue.epic.id !== issue.id) {
      path.unshift(issue.epic)
    }
    let siblings = issue.epic || issue.type?.toLowerCase() === 'epic' ? roots : ungrouped.children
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
  if (ungrouped.children.size) {
    roots.set(ungrouped.id, ungrouped)
  }
  return roots
}

function IssueRow({ i }: { i: Issue }) {
  const picked = read(selected)
  const epic = i.type?.toLowerCase() === 'epic'
  const showId = !epic || read(showEpicId)
  return (
    <List label={i.id}>
      <ListItem
        {...cardBar(i)}
        {...(epic && supportsEmphasis ? { emphasized: true } : {})}
        title={supportsBadgePress || !showId ? i.summary.slice(0, 1024) : undefined}
        {...(supportsBadgePress && showId
          ? {
              badge: i.id,
              labelStyle: issueLabelStyle(i),
              onBadgePress: () => openIssue(i)
            }
          : {})}
        current={i.id === picked}
        onPress={() => select(i.id)}
      >
        {!supportsBadgePress && showId ? <IssueTitle issue={i} /> : null}
        {!epic ? <IssueMeta issue={i} card /> : null}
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
  const hidden = read(filterText).trim() ? filteredCollapse : collapsed
  const transfer =
    depth === 0 && supportsTransfer
      ? {
          transferTargets: rows
            .filter((row) => row.issue?.type?.toLowerCase() === 'epic')
            .map((row) => row.id),
          onTransfer: (id: string, target: string, before?: string) => {
            const epic = nodes.get(target)?.issue
            if (epic) {
              const key = `${read(status)?.url}/${target}`
              void transferIssue(id, epic, () => {
                const current = read(page)
                const children = current && branches(current.issues, current).get(target)?.children
                if (children) {
                  place(target, Array.from(children.keys()), id, before)
                }
                update(hidden, (keys) => keys.filter((entry) => entry !== key))
              })
            }
          }
        }
      : {}
  return (
    <Stack
      gap="none"
      {...transfer}
      {...(supportsReorder
        ? { onReorder: (from: number, to: number) => move(parent, ids, from, to) }
        : {})}
    >
      {rows.map(({ id, issue, children }) => {
        const key = `${read(status)?.url}/${id}`
        const closed = read(hidden).includes(key)
        const toggle = () =>
          update(hidden, (keys) =>
            keys.includes(key) ? keys.filter((entry) => entry !== key) : [...keys, key]
          )
        return (
          <Box key={id} gap="none">
            <Row gap="none">
              <Box width={toggleWidth + depth * levelIndent} shrink={false} align="end">
                {children.size ? (
                  <Box width={toggleWidth}>
                    <IconButton
                      icon={closed ? 'next' : 'expand'}
                      label={`${closed ? 'Expand' : 'Collapse'} ${issue?.id ?? 'Without Epic'} (${children.size})`}
                      size="xs"
                      variant="ghost"
                      onPress={toggle}
                    />
                  </Box>
                ) : null}
              </Box>
              <Box grow width={0}>
                {issue ? (
                  <IssueRow i={issue} />
                ) : (
                  <List label="Without Epic">
                    <ListItem
                      title="Without Epic"
                      {...(supportsEmphasis ? { emphasized: true } : {})}
                      onPress={toggle}
                    />
                  </List>
                )}
              </Box>
            </Row>
            {!closed && children.size ? (
              <Rows nodes={children} parent={id} depth={depth + 1} />
            ) : null}
          </Box>
        )
      })}
    </Stack>
  )
}

export function IssueTree({ matches, current }: { matches: Issue[]; current: Page }) {
  return <Rows nodes={branches(matches, current)} parent="roots" depth={0} />
}
