// The YouTrack panel: connect with a permanent token, list issues by a YouTrack query, and start an
// agent on the picked issue in the workspace that is open.
import {
  atom,
  Button,
  Callout,
  Box,
  EmptyState,
  IconButton,
  Input,
  Link,
  Markdown,
  on,
  read,
  Row,
  Select,
  set,
  Skeleton,
  Slider,
  ui,
  Stack,
  Text
} from 'orca'
import type { PanelContext } from 'orca'
import {
  confirmDelete,
  connect,
  connecting,
  CUSTOM,
  deleteIssue,
  detail,
  disconnect,
  draftQuery,
  draftToken,
  draftUrl,
  filterText,
  filterIssues,
  load,
  loading,
  notice,
  openError,
  page,
  pageError,
  PRESETS,
  query,
  refreshStatus,
  saving,
  search,
  selected,
  start,
  starting,
  status,
  statusError,
  workspace,
  type Issue,
  type Status
} from './state'
import { IssueMeta, IssueTitle } from './issue-meta'
import { appearanceOpen, CardAppearance } from './card-appearance'
import { IssueTree, openIssue } from './issue-list'
import { OrderToggle, reordering } from './order'
import { ChangeEpic, editingEpic, EpicPicker } from './epic-picker'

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
      <Row gap="xs">
        <Box grow width={0} minWidth={0}>
          <Input
            label="Filter loaded issues"
            labelHidden
            type="search"
            placeholder="Filter loaded issues…"
            value={read(filterText)}
            onChange={(value) => set(filterText, value)}
          />
        </Box>
        {read(filterText) ? (
          <IconButton
            icon="close"
            label="Clear filter"
            size="xs"
            variant="ghost"
            onPress={() => set(filterText, '')}
          />
        ) : null}
        <OrderToggle />
        <IconButton
          icon="settings"
          label="Card appearance"
          variant={read(appearanceOpen) ? 'solid' : 'ghost'}
          size="xs"
          onPress={() => set(appearanceOpen, !read(appearanceOpen))}
        />
      </Row>
      {read(appearanceOpen) ? <CardAppearance /> : null}
    </Stack>
  )
}

const supportsResize = ui.has('Box', 'resizeTop')
const detailHeight = atom(33)

function Detail({ issue }: { issue: Issue }) {
  const full = read(detail)
  const editor =
    full && full !== 'loading' && !('error' in full) && full.id === issue.id ? full : undefined
  const confirming = editor?.deleteId && read(confirmDelete) === issue.id
  const moving = editor && editingEpic(editor)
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
          {!moving ? <IssueMeta issue={editor ?? issue} editor={editor} /> : null}
          {moving ? (
            <EpicPicker />
          ) : confirming && editor ? (
            <Callout tone="danger" title={`Delete ${issue.id} from YouTrack?`}>
              <Stack gap="xs">
                <Text>{editor.summary}</Text>
                <Row gap="xs">
                  <Button size="sm" variant="outline" onPress={() => set(confirmDelete, null)}>
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    variant="solid"
                    tone="danger"
                    onPress={() => deleteIssue(editor)}
                  >
                    Delete issue
                  </Button>
                </Row>
              </Stack>
            </Callout>
          ) : (
            <Row gap="xs" wrap>
              <Button
                variant="solid"
                icon="agent"
                size="sm"
                tooltip={target ? `In ${target.displayName}` : 'Open a workspace first'}
                disabled={!target || read(starting)}
                onPress={() => start(issue.id)}
              >
                {read(starting) ? 'Starting…' : 'Start agent'}
              </Button>
              <Button
                variant="ghost"
                icon="open-external"
                size="sm"
                onPress={() => openIssue(issue)}
              >
                Open in browser
              </Button>
              {editor ? <ChangeEpic issue={editor} /> : null}
              {editor?.deleteId ? (
                <Button
                  variant="ghost"
                  size="sm"
                  tone="danger"
                  disabled={read(saving)}
                  onPress={() => set(confirmDelete, issue.id)}
                >
                  Delete
                </Button>
              ) : null}
            </Row>
          )}
          {!moving && !confirming ? (
            <Text size="xs" muted>
              {target
                ? `New chat in ${target.displayName} · /resolve-youtrack ${issue.id}`
                : 'Open a workspace: the agent starts there.'}
            </Text>
          ) : null}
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

function Issues() {
  const current = read(page)
  const error = read(pageError)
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
  const filter = read(filterText).trim()
  const matches = filterIssues(current.issues, filter)
  return (
    <Stack gap="sm">
      {current.reviewError ? (
        <Callout tone="warning" title="Could not load reviews">
          {current.reviewError}
        </Callout>
      ) : null}
      {filter && !matches.length ? (
        <Text muted size="xs">
          No matches in loaded issues.
        </Text>
      ) : !current.reviewError && current.issues.length === 0 && current.nextSkip === null ? (
        <EmptyState icon="check" title="No issues" description="Nothing matches this query." />
      ) : null}
      {read(openError) ? <Callout tone="danger">{read(openError)}</Callout> : null}
      <IssueTree matches={matches} current={current} />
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
  const current = read(page)
  const issue =
    state.error || !current
      ? null
      : (current.issues.find((i) => i.id === picked) ??
        current.ancestors.find((i) => i.id === picked))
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
      {issue && !read(reordering) && !supportsResize ? (
        <Slider
          label="Issue details height"
          labelHidden
          min={15}
          max={80}
          value={read(detailHeight)}
          onChange={(value) => set(detailHeight, value)}
        />
      ) : null}
      {issue && !read(reordering) ? <Detail issue={issue} /> : null}
    </Box>
  )
}
