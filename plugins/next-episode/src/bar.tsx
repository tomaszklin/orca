// The bar above every agent chat's prompt (`placement: "chat"`, an OrcaNext fork feature): this chat's
// status (the agent's, or one the user picks) and context fill, and in Divide workspaces the pending
// Perforce changes and the Unreal Editor.
import { atom, Box, Button, plugin, Progress, read, Row, Select, set, Text } from 'orca'
import type { Atom, ReadonlyAtom } from 'orca'

type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger'
type Chat = {
  sessionId: string
  agent: string
  status: 'working' | 'blocked' | 'waiting' | 'done' | null
  context: { percentage: number; estimated: boolean } | null
}
type Divide = {
  divide: boolean
  editor: {
    svg?: string
    muted: boolean
    tooltip: string
    menu: { value: string; label: string; svg: string }[]
  } | null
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
    // press, launch, cancel, close or force; the worker checks it.
    'divide.editor': { input: { action: string }; output: string }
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
// The Claude band's marks: colour emoji, so they keep their colour in a chat's name too.
// The emoji carries the colour, so the badge stays neutral (a toned badge adds its own dot).
const STATUS: Record<string, { label: string; mark: string }> = {
  working: { label: 'Working', mark: '⚡' },
  blocked: { label: 'Waiting', mark: '❓' },
  waiting: { label: 'Waiting', mark: '❓' },
  done: { label: 'Ready', mark: '🟢' },
  hold: { label: 'Hold', mark: '⏸️' },
  closed: { label: 'Closed', mark: '⚫' },
  dropped: { label: 'Dropped', mark: '⛔' }
}
// Same levels as the Claude band: yellow from 70%, red from 90%.
const WARN = 70
const ALARM = 90

const divide = atom<Divide>({ divide: false, editor: null, p4: null })
let chat: ReadonlyAtom<Chat | null> | null = null
// One guest per chat, so one kept pick per session.
let pick: Atom<Pick | null> = atom<Pick | null>(null)
let lastAgentStatus: Chat['status'] | undefined
let idleSince = 0
// A pick's mark goes into the chat's name over its state's.
let setChatMark: (mark: string | null) => void = () => undefined

export function setup(ctx: {
  chat?: ReadonlyAtom<Chat | null>
  setChatMark?: (mark: string | null) => void
  setChatStatusMarks?: (marks: { working?: string; waiting?: string; done?: string }) => void
  subscriptions: { dispose(): void }[]
}) {
  chat = ctx.chat ?? null
  setChatMark = ctx.setChatMark ?? setChatMark
  // Every chat's name carries its agent's state (the Claude band's marks); a pick goes over it.
  ctx.setChatStatusMarks?.({
    working: STATUS.working.mark,
    waiting: STATUS.waiting.mark,
    done: STATUS.done.mark
  })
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
// outlives that turn. ponytail: a turn is working after 5 s or more of not working, so a short dip
// between steps is not one; and it is seen only while this chat's bar is drawn. Move to the worker
// once native chats reach agent.status.changed.
function endPickOnNewTurn(status: Chat['status']): void {
  const now = Date.now()
  if (status !== 'working' && (lastAgentStatus === 'working' || lastAgentStatus === undefined)) {
    idleSince = now
  }
  const newTurn =
    status === 'working' &&
    lastAgentStatus !== undefined &&
    lastAgentStatus !== 'working' &&
    now - idleSince >= 5000
  lastAgentStatus = status
  if (newTurn && read(pick)) {
    // Never write while drawing.
    void Promise.resolve().then(() => set(pick, null))
  }
}

function labelOf(status: string): string {
  return `${STATUS[status].mark} ${STATUS[status].label}`
}

function isPick(value: string): value is Pick {
  return (PICKS as string[]).includes(value)
}

// The agent's own status (`agent`) comes first, so a wrong pick can go back.
function StatusPicker({ agentStatus, picked }: { agentStatus: string; picked: Pick | null }) {
  return (
    <Select
      label="Session status"
      appearance="badge"
      value={picked ?? 'agent'}
      options={[
        { value: 'agent', label: labelOf(agentStatus) },
        ...PICKS.map((option) => ({ value: option, label: labelOf(option) }))
      ]}
      onChange={(value) => set(pick, isPick(value) ? value : null)}
    />
  )
}

export default function Bar() {
  const current = chat ? read(chat) : null
  const { divide: inDivide, editor, p4 } = read(divide)
  endPickOnNewTurn(current?.status ?? null)
  const agentStatus = current?.status ?? 'done'
  const picked = read(pick)
  setChatMark(picked ? STATUS[picked].mark : null)
  const percentage = current?.context?.percentage
  const percent = percentage === undefined ? undefined : Math.round(percentage)
  return (
    <Row justify="between" gap="sm">
      <Row gap="md" align="center">
        <StatusPicker agentStatus={agentStatus} picked={picked} />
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
              {`${percent}%`}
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
              variant="ghost"
              size="xs"
              svg={editor.svg}
              muted={editor.muted}
              tooltip={editor.tooltip}
              menu={editor.menu.length > 0 ? editor.menu : undefined}
              onPress={() => plugin.request('divide.editor', { action: 'press' })}
              onSelect={(action) => plugin.request('divide.editor', { action })}
            >
              Editor
            </Button>
          ) : null}
        </Row>
      ) : null}
    </Row>
  )
}
