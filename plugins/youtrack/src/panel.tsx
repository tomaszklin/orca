// The YouTrack panel: connect with a permanent token, list issues by a YouTrack query, and start an
// agent on the picked issue in the workspace that is open.
import {
  atom,
  Button,
  Callout,
  Box,
  Collapsible,
  EmptyState,
  IconButton,
  Input,
  Link,
  List,
  ListItem,
  Markdown,
  on,
  read,
  Row,
  Select,
  Separator,
  set,
  shell,
  Skeleton,
  Slider,
  ui,
  Stack,
  Text
} from 'orca'
import type { PanelContext } from 'orca'
import {
  connect,
  connecting,
  CUSTOM,
  detail,
  disconnect,
  draftQuery,
  draftToken,
  draftUrl,
  load,
  loading,
  message,
  notice,
  openError,
  page,
  pageError,
  PRESETS,
  query,
  refreshStatus,
  search,
  select,
  selected,
  start,
  starting,
  status,
  statusError,
  workspace,
  type Issue,
  type Status
} from './state'

export function setup(ctx: PanelContext) {
  ctx.subscriptions.push(on('workspace.changed', ({ context }) => set(workspace, context)))
  refreshStatus()
}

function ConnectForm({ state }: { state: Status | null }) {
  const error = read(statusError)
  return (
    <Stack gap="md">
      <Text size="sm">
        Connect YouTrack to list its issues here and start a workspace from one.
      </Text>
      <Input
        label="YouTrack address"
        placeholder="https://example.youtrack.cloud"
        value={read(draftUrl)}
        onChange={(value) => set(draftUrl, value)}
      />
      <Input
        label="Permanent token"
        type="password"
        value={read(draftToken)}
        onChange={(value) => set(draftToken, value)}
        onSubmit={connect}
      />
      <Text size="xs" muted>
        In YouTrack: your avatar, Profile, Account Security, New token, with the YouTrack scope.
        Orca keeps it encrypted on this computer.
      </Text>
      {error ? <Callout tone="danger">{error}</Callout> : null}
      {state === null && !error ? <Skeleton shape="text" lines={1} label="Reading" /> : null}
      <Row>
        <Button
          variant="solid"
          icon="plug"
          disabled={read(connecting) || !read(draftUrl).trim() || !read(draftToken).trim()}
          onPress={connect}
        >
          {read(connecting) ? 'Connecting…' : 'Connect'}
        </Button>
      </Row>
    </Stack>
  )
}

function Header({ state }: { state: Status }) {
  return (
    <Row justify="between" align="center" gap="sm">
      <Text size="xs" muted truncate>
        {state.me ? `${state.me.name} · ` : ''}
        {state.url.replace(/^https?:\/\//, '')}
      </Text>
      <Row gap="xs">
        <IconButton
          icon="refresh"
          label="Refresh"
          size="xs"
          variant="ghost"
          disabled={read(loading)}
          onPress={() => (read(status)?.error ? refreshStatus() : load())}
        />
        <IconButton
          icon="close"
          label="Disconnect"
          size="xs"
          variant="ghost"
          onPress={disconnect}
        />
      </Row>
    </Row>
  )
}

function QueryBar() {
  const current = read(query)
  const preset = PRESETS.some((p) => p.value === current) ? current : CUSTOM
  return (
    <Stack gap="xs">
      <Select
        label="Issues"
        labelHidden
        value={preset}
        options={[...PRESETS, { value: CUSTOM, label: 'Custom query' }]}
        onChange={(value) => (value === CUSTOM ? set(draftQuery, current) : search(value))}
      />
      <Input
        label="YouTrack query"
        labelHidden
        type="search"
        placeholder="project: ABC #Unresolved"
        value={read(draftQuery) ?? current}
        onChange={(value) => set(draftQuery, value)}
        onSubmit={search}
      />
    </Stack>
  )
}

const supportsAccentBar = ui.has('ListItem', 'accentBar')
const supportsSwatches = ui.has('Text', 'dotColor')

function swatch(color: string | null) {
  return supportsSwatches && color ? { dotColor: color } : {}
}

function IssueTitle({ issue }: { issue: Issue }) {
  return (
    <Text weight="medium" truncate>
      <Text size="xs" muted>
        {issue.id}
      </Text>{' '}
      {issue.summary}
    </Text>
  )
}

function IssueMeta({ issue, expanded = false }: { issue: Issue; expanded?: boolean }) {
  return (
    <Row gap="sm" wrap>
      {issue.state ? (
        <Text size="xs" weight="medium" {...swatch(issue.stateColor)}>
          {issue.state}
        </Text>
      ) : null}
      {issue.type ? (
        <Text size="xs" {...swatch(issue.typeColor)}>
          {issue.type}
        </Text>
      ) : null}
      {issue.priority ? (
        <Text size="xs" {...swatch(issue.priorityColor)}>
          {issue.priority}
        </Text>
      ) : null}
      <Text size="xs" muted truncate={!expanded}>
        {issue.assignee ?? 'Unassigned'}
      </Text>
    </Row>
  )
}

function openIssue(issue: Issue): void {
  set(openError, null)
  void shell
    .openExternal(issue.url)
    .catch((error) => set(openError, `Could not open ${issue.id}: ${message(error)}`))
}

const supportsResize = ui.has('Box', 'resizeTop')
const detailHeight = atom(33)

function Detail({ issue }: { issue: Issue }) {
  const full = read(detail)
  const target = read(workspace)
  const said = read(notice)
  return (
    <Box
      height={`${read(detailHeight)}%`}
      {...(supportsResize ? { resizeTop: 'Resize issue details' } : {})}
      shrink={false}
      background="muted"
      border
      radius="md"
      padding="sm"
      gap="xs"
    >
      <Box direction="row" justify="between" shrink={false} gap="xs">
        <IssueTitle issue={issue} />
        <IconButton
          icon="close"
          label="Close issue details"
          size="xs"
          variant="ghost"
          onPress={() => set(selected, null)}
        />
      </Box>
      <Box key={issue.id} grow minHeight={0} scroll="y">
        <Stack gap="sm">
          <IssueMeta issue={issue} expanded />
          <Row gap="xs" wrap>
            <Button
              variant="solid"
              icon="agent"
              size="sm"
              tooltip={target?.workspaceId ? `In ${target.displayName}` : 'Open a workspace first'}
              disabled={!target?.workspaceId || read(starting)}
              onPress={() => start(issue.id)}
            >
              {read(starting) ? 'Starting…' : 'Start agent'}
            </Button>
            <Button variant="ghost" icon="open-external" size="sm" onPress={() => openIssue(issue)}>
              Open in browser
            </Button>
          </Row>
          <Text size="xs" muted>
            {target?.workspaceId
              ? `Starts in ${target.displayName}, in a new terminal.`
              : 'Open a workspace: the agent starts there.'}
          </Text>
          {said ? <Callout tone={said.tone}>{said.text}</Callout> : null}
          {full === 'loading' || full === null ? (
            <Skeleton shape="text" lines={3} label="Reading the issue" />
          ) : 'error' in full ? (
            <Callout tone="danger">{full.error}</Callout>
          ) : full.description ? (
            <Markdown content={full.description.slice(0, 12_000)} />
          ) : (
            <Text size="xs" muted>
              No description.
            </Text>
          )}
        </Stack>
      </Box>
    </Box>
  )
}

type EpicGroup = { id: string; title: string; issues: Issue[] }

function groupByEpic(issues: Issue[]): EpicGroup[] {
  const groups = new Map<string, EpicGroup>()
  const ungrouped: EpicGroup = { id: 'without-epic', title: 'Without Epic', issues: [] }
  for (const issue of issues) {
    const epic = issue.epic
    if (!epic) {
      ungrouped.issues.push(issue)
      continue
    }
    let group = groups.get(epic.id)
    if (!group) {
      group = { id: epic.id, title: epic.summary, issues: [] }
      groups.set(epic.id, group)
    }
    group.issues.push(issue)
  }
  const result = Array.from(groups.values())
  if (ungrouped.issues.length) {
    result.push(ungrouped)
  }
  return result
}

function Issues() {
  const current = read(page)
  const error = read(pageError)
  const picked = read(selected)
  if (error) {
    return (
      <Stack gap="sm">
        <Callout tone="danger">{error}</Callout>
        <Row>
          <Button size="xs" variant="outline" icon="refresh" onPress={() => load()}>
            Retry
          </Button>
        </Row>
      </Stack>
    )
  }
  if (!current) {
    return <Skeleton shape="text" lines={6} label="Reading issues" />
  }
  return (
    <Stack gap="sm">
      {current.reviewError ? (
        <Callout tone="warning" title="Could not load reviews">
          {current.reviewError}
        </Callout>
      ) : null}
      {!current.reviewError && current.issues.length === 0 && current.nextSkip === null ? (
        <EmptyState icon="check" title="No issues" description="Nothing matches this query." />
      ) : null}
      {read(openError) ? <Callout tone="danger">{read(openError)}</Callout> : null}
      {groupByEpic(current.issues).map((group) => (
        <Stack key={group.id} gap="xs">
          <Separator />
          <Collapsible title={`${group.title} (${group.issues.length})`} defaultOpen>
            <Stack gap="none">
              {group.issues.map((i) => (
                <Row key={i.id} justify="between" gap="xs">
                  <List label={i.id}>
                    <ListItem
                      {...(supportsAccentBar && i.id.startsWith('DIVX-')
                        ? { accentBar: true }
                        : {})}
                      current={i.id === picked}
                      onPress={() => select(i.id)}
                    >
                      <IssueTitle issue={i} />
                      <IssueMeta issue={i} />
                    </ListItem>
                  </List>
                  <IconButton
                    icon="open-external"
                    label={`Open ${i.id} in browser`}
                    tooltip="Open in browser"
                    variant="ghost"
                    size="xs"
                    onPress={() => openIssue(i)}
                  />
                </Row>
              ))}
            </Stack>
          </Collapsible>
        </Stack>
      ))}
      {current.nextSkip !== null ? (
        <Row>
          <Button size="xs" variant="ghost" disabled={read(loading)} onPress={() => load(true)}>
            Load more
          </Button>
        </Row>
      ) : null}
    </Stack>
  )
}

export default function Panel() {
  const state = read(status)
  if (!state || !state.connected) {
    return <ConnectForm state={state} />
  }
  const picked = read(selected)
  const issue = state.error ? null : read(page)?.issues.find((i) => i.id === picked)
  return (
    <Box height="100%" minHeight={0} gap={supportsResize ? 'none' : 'sm'}>
      <Box grow minHeight={0} scroll="y">
        <Stack gap="md">
          <Header state={state} />
          {state.error ? (
            <Callout tone="danger" title="YouTrack" icon="warning">
              {state.error}
            </Callout>
          ) : (
            <Stack gap="sm">
              <QueryBar />
              <Issues />
            </Stack>
          )}
          <Link href="https://www.jetbrains.com/help/youtrack/cloud/search-and-command-attributes.html">
            Query syntax
          </Link>
        </Stack>
      </Box>
      {issue && !supportsResize ? (
        <Slider
          label="Issue details height"
          labelHidden
          min={15}
          max={80}
          value={read(detailHeight)}
          onChange={(value) => set(detailHeight, value)}
        />
      ) : null}
      {issue ? <Detail issue={issue} /> : null}
    </Box>
  )
}
