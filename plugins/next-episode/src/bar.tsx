// The bar above every agent chat's prompt (`placement: "chat"`, an OrcaNext fork feature): this chat's
// status (the agent's, or one the user picks) and context fill, and in Divide workspaces the pending
// Perforce changes and the Unreal Editor.
import {
  atom,
  Badge,
  Box,
  Button,
  IconButton,
  plugin,
  Progress,
  read,
  Row,
  set,
  Stack,
  Text
} from 'orca'
import type { Atom, IconName, ReadonlyAtom } from 'orca'

type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger'
type Chat = {
  sessionId: string
  agent: string
  status: 'working' | 'blocked' | 'waiting' | 'done' | null
  context: { percentage: number; estimated: boolean } | null
}
type Divide = {
  divide: boolean
  editor: { text: string; icon: 'play'; tone: Tone; tooltip: string } | null
  p4: {
    added: number
    removed: number
    files: number
    changelists: number
    error: string | null
    tooltip?: string
  } | null
}

declare module 'orca' {
  // oxlint-disable-next-line typescript/consistent-type-definitions -- declaration merging needs an interface
  interface PluginRequests {
    'divide.state': { input: null; output: Divide }
    'divide.editor': { input: { action: 'press' | 'close' | 'force' }; output: string }
    'divide.p4.refresh': { input: null; output: null }
  }
  // oxlint-disable-next-line typescript/consistent-type-definitions -- declaration merging needs an interface
  interface PluginPanelEvents {
    'divide.state': Divide
  }
}

// The user's statuses, as in a bug workflow: the agent sets Working / Waiting / Ready, you set these.
type Pick = 'hold' | 'closed' | 'dropped'
const PICKS: Pick[] = ['hold', 'closed', 'dropped']
const STATUS: Record<string, { label: string; tone: Tone; icon: IconName }> = {
  working: { label: 'Working', tone: 'accent', icon: 'zap' },
  blocked: { label: 'Waiting', tone: 'danger', icon: 'warning' },
  waiting: { label: 'Waiting', tone: 'danger', icon: 'warning' },
  done: { label: 'Ready', tone: 'success', icon: 'check' },
  hold: { label: 'Hold', tone: 'warning', icon: 'pause' },
  closed: { label: 'Closed', tone: 'neutral', icon: 'stop' },
  dropped: { label: 'Dropped', tone: 'neutral', icon: 'close' }
}
// Same levels as the Claude band: yellow from 70%, red from 90%.
const WARN = 70
const ALARM = 90

const divide = atom<Divide>({ divide: false, editor: null, p4: null })
let chat: ReadonlyAtom<Chat | null> | null = null
// One guest per chat, so one kept pick per session.
let pick: Atom<Pick | null> = atom<Pick | null>(null)
const menuOpen = atom(false)
let lastAgentStatus: Chat['status'] | undefined

export function setup(ctx: {
  chat?: ReadonlyAtom<Chat | null>
  subscriptions: { dispose(): void }[]
}) {
  chat = ctx.chat ?? null
  const sessionId = chat ? read(chat)?.sessionId : undefined
  if (sessionId) {
    pick = atom<Pick | null>(`status:${sessionId}`, null, { persist: 'plugin' })
  }
  ctx.subscriptions.push(plugin.on('divide.state', (state) => set(divide, state)))
  void plugin
    .request('divide.state', null)
    .then((state) => set(divide, state))
    .catch(() => undefined)
}

function contextTone(percent: number): Tone {
  return percent >= ALARM ? 'danger' : percent >= WARN ? 'warning' : 'neutral'
}

// A new turn (your next message) ends a pick, as a reopened bug does; a pick made during a turn
// outlives that turn. ponytail: seen only while this chat's bar is drawn; a turn that starts while the
// chat is closed keeps the pick. Move to the worker once native chats reach agent.status.changed.
function endPickOnNewTurn(status: Chat['status']): void {
  const newTurn =
    status === 'working' && lastAgentStatus !== undefined && lastAgentStatus !== 'working'
  lastAgentStatus = status
  if (newTurn && read(pick)) {
    // Never write while drawing.
    void Promise.resolve().then(() => set(pick, null))
  }
}

function choose(next: Pick | null): void {
  set(pick, next)
  set(menuOpen, false)
}

function StatusMenu({ agentStatus, picked }: { agentStatus: string; picked: Pick | null }) {
  return (
    <Row gap="xs" wrap>
      {/* The agent's own status comes first, so a wrong pick can go back. */}
      <Button
        size="xs"
        variant={picked ? 'ghost' : 'solid'}
        icon={STATUS[agentStatus].icon}
        tooltip="Back to the status the agent sets"
        onPress={() => choose(null)}
      >
        {STATUS[agentStatus].label}
      </Button>
      {PICKS.map((option) => (
        <Button
          key={option}
          size="xs"
          variant={picked === option ? 'solid' : 'ghost'}
          icon={STATUS[option].icon}
          onPress={() => choose(option)}
        >
          {STATUS[option].label}
        </Button>
      ))}
    </Row>
  )
}

export default function Bar() {
  const current = chat ? read(chat) : null
  const { divide: inDivide, editor, p4 } = read(divide)
  endPickOnNewTurn(current?.status ?? null)
  const agentStatus = current?.status ?? 'done'
  const picked = read(pick)
  const status = STATUS[picked ?? agentStatus]
  const open = read(menuOpen)
  const percent = current?.context?.percentage
  return (
    <Stack gap="xs">
      {open ? <StatusMenu agentStatus={agentStatus} picked={picked} /> : null}
      <Row justify="between" gap="sm">
        <Row gap="md" align="center">
          <Row gap="none" align="center">
            <Badge tone={status.tone}>{status.label}</Badge>
            <IconButton
              icon={open ? 'collapse' : 'expand'}
              label="Change the session status"
              size="xs"
              variant="ghost"
              onPress={() => set(menuOpen, !open)}
            />
          </Row>
          {percent === undefined ? null : (
            <Row gap="sm" align="center">
              <Box width={72} direction="column">
                <Progress
                  label="Context used"
                  labelHidden
                  value={Math.min(100, Math.max(0, percent))}
                />
              </Box>
              <Text size="xs" tone={contextTone(percent)}>
                {`${current?.context?.estimated ? '~' : ''}${percent}%`}
              </Text>
            </Row>
          )}
        </Row>
        {inDivide ? (
          <Row gap="sm">
            {p4 && (p4.error || p4.files > 0) ? (
              <Button
                variant="ghost"
                size="xs"
                tone={p4.error ? 'danger' : 'neutral'}
                tooltip={
                  p4.error
                    ? `Perforce: ${p4.error}`
                    : `Perforce: ${p4.files} open file(s) in ${p4.changelists} changelist(s). ${p4.tooltip ?? ''} Click to refresh.`
                }
                onPress={() => plugin.request('divide.p4.refresh', null)}
              >
                {p4.error ? 'P4 !' : `± +${p4.added} -${p4.removed}`}
              </Button>
            ) : null}
            {editor ? (
              <Button
                variant="outline"
                size="xs"
                icon={editor.icon}
                tone={editor.tone}
                tooltip={editor.tooltip}
                onPress={() => plugin.request('divide.editor', { action: 'press' })}
              >
                {editor.text}
              </Button>
            ) : null}
          </Row>
        ) : null}
      </Row>
    </Stack>
  )
}
