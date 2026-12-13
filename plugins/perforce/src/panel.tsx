// The Perforce panel: the focused workspace's client, stream and sync state, and its changelists with
// their opened files. Pick a file to see its diff and open it in the editor.
import {
  atom,
  Button,
  Callout,
  CodeView,
  Collapsible,
  EmptyState,
  IconButton,
  KeyValue,
  List,
  ListItem,
  plugin,
  read,
  RelativeTime,
  Row,
  set,
  Skeleton,
  Stack,
  Text
} from 'orca'
import type { IconName, PanelContext } from 'orca'

type File = { path: string; action: string; type: string }
type Changelist = { change: string; description: string; files: File[] }
type Ready = {
  workspaceId: string
  client: string
  stream: string | null
  user: string | null
  sync: { have: number | null; latest: number | null }
  changelists: Changelist[]
  files: number
  error: null
  refreshedAt: number
  loading?: undefined
}
type Failed = { workspaceId: string; error: string; refreshedAt: number; loading?: undefined }
type Loading = { workspaceId: string; loading: true; error?: undefined }
type Snapshot = Ready | Failed | Loading | null
type Diff = { text: string | null; note: string | null }

declare module 'orca' {
  // oxlint-disable-next-line typescript/consistent-type-definitions -- declaration merging needs an interface
  interface PluginRequests {
    'perforce.state': { input: null; output: Snapshot }
    'perforce.refresh': { input: null; output: Snapshot }
    'perforce.diff': { input: { path: string }; output: Diff }
    'perforce.open': { input: { path: string }; output: null }
    'perforce.revertUnchanged': { input: { change: string }; output: number }
  }
  // oxlint-disable-next-line typescript/consistent-type-definitions -- declaration merging needs an interface
  interface PluginPanelEvents {
    'perforce.state': Snapshot
  }
}

const snapshot = atom<Snapshot>(null)
const refreshing = atom(false)
const selected = atom<string | null>(null)
const diff = atom<Diff | { error: string } | 'loading' | null>(null)
const notice = atom<{ tone: 'success' | 'danger'; text: string } | null>(null)

const ACTION_ICON: Record<string, IconName> = {
  edit: 'edit',
  add: 'add',
  'move/add': 'next',
  delete: 'delete',
  'move/delete': 'delete',
  branch: 'branch',
  integrate: 'branch'
}

function openedFiles(state: Snapshot): File[] {
  return state && 'changelists' in state ? state.changelists.flatMap((list) => list.files) : []
}

function receive(next: Snapshot): void {
  const previous = read(snapshot)
  set(snapshot, next)
  const path = read(selected)
  if (!path) {
    return
  }
  if (
    next?.workspaceId !== previous?.workspaceId ||
    !openedFiles(next).some((f) => f.path === path)
  ) {
    set(selected, null)
    set(diff, null)
  }
}

export function setup(ctx: PanelContext) {
  ctx.subscriptions.push(plugin.on('perforce.state', receive))
  void plugin
    .request('perforce.state', null)
    .then(receive)
    .catch(() => undefined)
}

function refresh(): void {
  set(refreshing, true)
  void plugin
    .request('perforce.refresh', null, { timeoutMs: 120_000 })
    .then(receive)
    .catch(() => undefined)
    .finally(() => set(refreshing, false))
  const path = read(selected)
  if (path) {
    select(path)
  }
}

function select(path: string): void {
  set(selected, path)
  set(diff, 'loading')
  void plugin
    .request('perforce.diff', { path }, { timeoutMs: 60_000 })
    .then((result) => {
      if (read(selected) === path) {
        set(diff, result)
      }
    })
    .catch((error: Error) => {
      if (read(selected) === path) {
        set(diff, { error: error.message })
      }
    })
}

function revertUnchanged(change: string): void {
  void plugin
    .request('perforce.revertUnchanged', { change }, { timeoutMs: 120_000 })
    .then((count) =>
      set(notice, {
        tone: 'success',
        text: count > 0 ? `Reverted ${count} unchanged file(s).` : 'No unchanged files to revert.'
      })
    )
    .catch((error: Error) => set(notice, { tone: 'danger', text: error.message }))
}

function splitPath(path: string): { name: string; dir: string } {
  const at = path.lastIndexOf('/')
  return at === -1 ? { name: path, dir: '' } : { name: path.slice(at + 1), dir: path.slice(0, at) }
}

function ChangelistSection({ list, current }: { list: Changelist; current: string | null }) {
  const title = list.change === 'default' ? 'Default changelist' : `CL ${list.change}`
  const summary = list.description.split('\n')[0]
  const count = `${list.files.length} file${list.files.length === 1 ? '' : 's'}`
  return (
    <Collapsible title={title} description={summary ? `${summary} · ${count}` : count} defaultOpen>
      <Stack gap="xs">
        {list.files.length > 0 ? (
          <List label={title}>
            {list.files.map((file) => {
              const { name, dir } = splitPath(file.path)
              return (
                <ListItem
                  key={file.path}
                  title={name}
                  description={`${dir} · ${file.action} · ${file.type}`}
                  icon={ACTION_ICON[file.action] ?? 'file'}
                  current={file.path === current}
                  onPress={() => select(file.path)}
                />
              )
            })}
          </List>
        ) : (
          <Text size="xs" muted>
            No opened files.
          </Text>
        )}
        {list.files.length > 0 ? (
          <Row>
            <Button
              size="xs"
              variant="ghost"
              icon="refresh"
              onPress={() => revertUnchanged(list.change)}
            >
              Revert unchanged
            </Button>
          </Row>
        ) : null}
      </Stack>
    </Collapsible>
  )
}

function DiffView({ path, file }: { path: string; file: File | undefined }) {
  const result = read(diff)
  const canOpen = file !== undefined && !file.action.includes('delete')
  return (
    <Stack gap="xs">
      <Row justify="between" align="center" gap="sm">
        <Text size="sm" weight="medium" truncate>
          {splitPath(path).name}
        </Text>
        <Row gap="xs">
          {canOpen ? (
            <Button
              size="xs"
              variant="outline"
              icon="open-external"
              onPress={() => void plugin.request('perforce.open', { path }).catch(() => undefined)}
            >
              Open
            </Button>
          ) : null}
          <IconButton
            icon="close"
            label="Close the diff"
            size="xs"
            variant="ghost"
            onPress={() => {
              set(selected, null)
              set(diff, null)
            }}
          />
        </Row>
      </Row>
      {result === 'loading' || result === null ? (
        <Skeleton shape="block" label="Reading the diff" />
      ) : 'error' in result ? (
        <Callout tone="danger">{result.error}</Callout>
      ) : (
        <Stack gap="xs">
          {result.note ? (
            <Text size="xs" muted>
              {result.note}
            </Text>
          ) : null}
          {result.text ? (
            <CodeView code={result.text} language="diff" label={`Diff of ${path}`} maxHeight="lg" />
          ) : null}
        </Stack>
      )}
    </Stack>
  )
}

function Header({ state }: { state: Ready }) {
  const { have, latest } = state.sync
  const behind = have !== null && latest !== null && latest > have
  const synced =
    have === null
      ? 'Nothing synced'
      : behind
        ? `CL ${have} (newest ${latest})`
        : `CL ${have} (newest)`
  return (
    <Stack gap="xs">
      <KeyValue
        items={[
          { label: 'Client', value: state.client, code: true },
          { label: 'Stream', value: state.stream ?? 'none', code: state.stream !== null },
          { label: 'Synced', value: synced, ...(behind ? { tone: 'warning' as const } : {}) },
          ...(state.user ? [{ label: 'User', value: state.user }] : [])
        ]}
      />
      <Row justify="between" align="center">
        <Text size="xs" muted>
          Read <RelativeTime at={state.refreshedAt} />
        </Text>
        <IconButton
          icon="refresh"
          label="Refresh"
          size="xs"
          variant="ghost"
          disabled={read(refreshing)}
          onPress={refresh}
        />
      </Row>
    </Stack>
  )
}

export default function Panel() {
  const state = read(snapshot)
  if (!state) {
    return (
      <EmptyState
        icon="layers"
        title="Not a Perforce workspace"
        description="This panel shows Perforce for a workspace whose folder holds a .p4config file."
      />
    )
  }
  if (state.loading) {
    return <Skeleton shape="text" lines={5} label="Reading Perforce" />
  }
  if (state.error !== null) {
    return (
      <Stack gap="sm">
        <Callout tone="danger" title="Perforce" icon="warning">
          {state.error}
        </Callout>
        <Row>
          <Button
            size="xs"
            variant="outline"
            icon="refresh"
            disabled={read(refreshing)}
            onPress={refresh}
          >
            Retry
          </Button>
        </Row>
      </Stack>
    )
  }
  const current = read(selected)
  const message = read(notice)
  return (
    <Stack gap="md">
      <Header state={state} />
      {message ? <Callout tone={message.tone}>{message.text}</Callout> : null}
      {state.changelists.length === 0 ? (
        <EmptyState
          icon="check"
          title="No opened files"
          description="Files opened with p4 edit, add or delete show here, by changelist."
        />
      ) : (
        <Stack gap="xs">
          {state.changelists.map((list) => (
            <ChangelistSection key={list.change} list={list} current={current} />
          ))}
        </Stack>
      )}
      {current ? (
        <DiffView path={current} file={openedFiles(state).find((f) => f.path === current)} />
      ) : null}
    </Stack>
  )
}
