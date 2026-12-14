// The Perforce panel, drawn in Source Control like Git's changes: the focused workspace's stream and
// sync state, then each changelist with its opened files, their line counts and status letters. Pick a
// file to see Orca's diff of it.
import {
  atom,
  Box,
  Button,
  Callout,
  EmptyState,
  Heading,
  IconButton,
  List,
  ListItem,
  plugin,
  read,
  Row,
  set,
  Skeleton,
  Stack,
  Text
} from 'orca'
import type { PanelContext } from 'orca'

type File = { path: string; action: string; type: string; added?: number; removed?: number }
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

declare module 'orca' {
  // oxlint-disable-next-line typescript/consistent-type-definitions -- declaration merging needs an interface
  interface PluginRequests {
    'perforce.state': { input: null; output: Snapshot }
    'perforce.refresh': { input: null; output: Snapshot }
    'perforce.show': { input: { path: string }; output: null }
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
const notice = atom<{ tone: 'success' | 'danger'; text: string } | null>(null)
const collapsed = atom<Record<string, boolean>>({})

type Tone = 'success' | 'warning' | 'danger' | 'accent'
// Git's letters: Added, Modified, Deleted, Renamed.
const STATUS: Record<string, { letter: string; tone: Tone; label: string }> = {
  edit: { letter: 'M', tone: 'warning', label: 'Opened for edit' },
  integrate: { letter: 'M', tone: 'warning', label: 'Opened for integrate' },
  add: { letter: 'A', tone: 'success', label: 'Opened for add' },
  branch: { letter: 'A', tone: 'success', label: 'Opened for branch' },
  import: { letter: 'A', tone: 'success', label: 'Opened for import' },
  'move/add': { letter: 'R', tone: 'accent', label: 'Moved here' },
  delete: { letter: 'D', tone: 'danger', label: 'Opened for delete' },
  'move/delete': { letter: 'D', tone: 'danger', label: 'Moved away' }
}

function statusOf(action: string): { letter: string; tone: Tone; label: string } {
  return (
    STATUS[action] ?? {
      letter: action.charAt(0).toUpperCase(),
      tone: 'warning',
      label: `Opened for ${action}`
    }
  )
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
}

function select(path: string): void {
  set(selected, path)
  void plugin
    .request('perforce.show', { path }, { timeoutMs: 60_000 })
    .catch((error: Error) => set(notice, { tone: 'danger', text: error.message }))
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

function FileRow({ file, current }: { file: File; current: boolean }) {
  const { name, dir } = splitPath(file.path)
  const status = statusOf(file.action)
  return (
    <ListItem icon="file" current={current} onPress={() => select(file.path)}>
      <Row gap="sm" justify="between">
        <Row gap="xs">
          <Text truncate>{name}</Text>
          {dir ? (
            <Text size="xs" muted truncate>
              {dir}
            </Text>
          ) : null}
        </Row>
        <Box direction="row" gap="xs" align="center" shrink={false}>
          {file.added ? (
            <Text size="xs" tone="success">
              {`+${file.added}`}
            </Text>
          ) : null}
          {file.removed ? (
            <Text size="xs" tone="danger">
              {`-${file.removed}`}
            </Text>
          ) : null}
          <Text size="xs" weight="semibold" tone={status.tone}>
            {status.letter}
          </Text>
        </Box>
      </Row>
    </ListItem>
  )
}

function ChangelistSection({ list, current }: { list: Changelist; current: string | null }) {
  const title = list.change === 'default' ? 'Default changelist' : `CL ${list.change}`
  const summary = list.description.split('\n')[0]
  const closed = read(collapsed)[list.change] === true
  return (
    <Stack gap="xs">
      <Row justify="between">
        <Row gap="xs">
          <Heading level={3}>{`${title} ${list.files.length}`}</Heading>
          <IconButton
            icon={closed ? 'next' : 'expand'}
            label={closed ? `Show ${title}` : `Hide ${title}`}
            size="xs"
            variant="ghost"
            onPress={() => set(collapsed, { ...read(collapsed), [list.change]: !closed })}
          />
        </Row>
        {list.files.length > 0 ? (
          <IconButton
            icon="remove"
            label="Revert unchanged files"
            tooltip="Revert unchanged files"
            size="xs"
            variant="ghost"
            onPress={() => revertUnchanged(list.change)}
          />
        ) : null}
      </Row>
      {summary ? (
        <Text size="xs" muted truncate>
          {summary}
        </Text>
      ) : null}
      {closed ? null : list.files.length > 0 ? (
        <List label={title}>
          {list.files.map((file) => (
            <FileRow key={file.path} file={file} current={file.path === current} />
          ))}
        </List>
      ) : (
        <Text size="xs" muted>
          No opened files.
        </Text>
      )}
    </Stack>
  )
}

function Header({ state }: { state: Ready }) {
  const { have, latest } = state.sync
  const behind = have !== null && latest !== null && latest > have
  const synced = have === null ? 'nothing synced' : behind ? `CL ${have} → ${latest}` : `CL ${have}`
  return (
    <Row justify="between">
      <Row gap="xs">
        <Text size="xs" muted truncate>
          {state.stream ?? state.client}
        </Text>
        <Text size="xs" tone={behind ? 'warning' : undefined} muted={!behind}>
          {synced}
        </Text>
      </Row>
      <IconButton
        icon="refresh"
        label="Refresh"
        tooltip={`Refresh Perforce (${state.client})`}
        size="xs"
        variant="ghost"
        disabled={read(refreshing)}
        onPress={refresh}
      />
    </Row>
  )
}

export default function Panel() {
  const state = read(snapshot)
  if (!state) {
    return (
      <EmptyState
        icon="layers"
        title="No version control"
        description="Source Control shows Perforce for a folder that holds a .p4config file."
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
    </Stack>
  )
}
