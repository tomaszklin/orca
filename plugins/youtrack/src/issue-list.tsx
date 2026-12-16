import { Box, Link, List, ListItem, Row, Text, read, set, shell, ui } from 'orca'
import { message, openError, select, selected, status, type Issue, type IssueRef } from './state'
import { IssueMeta, IssueTitle, issueLabelStyle, supportsBarColor } from './issue-meta'

const supportsBadgePress = ui.has('ListItem', 'onBadgePress')
export function openIssue(issue: Issue): void {
  set(openError, null)
  void shell
    .openExternal(issue.url)
    .catch((error) => set(openError, `Could not open ${issue.id}: ${message(error)}`))
}

type Branch = { ref: IssueRef; issue?: Issue; children: Map<string, Branch> }

function branches(issues: Issue[]) {
  const roots = new Map<string, Branch>()
  for (const issue of issues) {
    let siblings = roots
    for (const ref of [...issue.parents, issue]) {
      let branch = siblings.get(ref.id)
      if (!branch) {
        branch = { ref, children: new Map() }
        siblings.set(ref.id, branch)
      }
      if (ref === issue) {
        branch.issue = issue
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
        {...(supportsBarColor && i.priorityColor ? { barColor: i.priorityColor } : {})}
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

function Rows({ nodes, site }: { nodes: Map<string, Branch>; site: string }) {
  return (
    <Box gap="none">
      {Array.from(nodes.values()).map(({ ref, issue, children }) => (
        <Box key={ref.id} gap="none">
          {issue ? (
            <IssueRow i={issue} />
          ) : (
            <Box direction="row" align="center" paddingX="sm" paddingY="xs" gap="xs">
              <Link href={`${site}/issue/${encodeURIComponent(ref.id)}`}>{ref.id}</Link>
              <Text muted truncate>
                {ref.summary}
              </Text>
            </Box>
          )}
          {children.size ? (
            <Row gap="none" align="start">
              <Box width={16} shrink={false} paddingY="xs">
                <Text muted size="xs">
                  {'\u21b3'}
                </Text>
              </Box>
              <Box grow minWidth={0}>
                <Rows nodes={children} site={site} />
              </Box>
            </Row>
          ) : null}
        </Box>
      ))}
    </Box>
  )
}

export function IssueRows({ issues }: { issues: Issue[] }) {
  return <Rows nodes={branches(issues)} site={read(status)?.url ?? ''} />
}
