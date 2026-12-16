// The bar above every agent chat's prompt (`placement: "chat"`, an OrcaNext fork feature): this chat's
// status with its list (Orca draws the glyphs), the context fill, and in Divide workspaces the Unreal
// Editor.
import { atom, Box, Button, plugin, Progress, read, Row, Select, set, Text, ui } from 'orca'
import type { ReadonlyAtom } from 'orca'

type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger'
type UserState = 'hold' | 'closed' | 'dropped'
type Chat = {
  sessionId: string
  agent: string
  // Older Orcas send no title.
  title?: string | null
  status: 'working' | 'blocked' | 'waiting' | 'done' | null
  userState: UserState | null
  context: { percentage: number } | null
}
type Divide = {
  divide: boolean
  // The contextBar setting.
  context: boolean
  // The statusInBar setting.
  status: 'none' | 'icon' | 'iconName'
  editor: {
    svg?: string
    muted: boolean
    tooltip: string
    menu: { value: string; label: string; svg: string }[]
  } | null
}

declare module 'orca' {
  // oxlint-disable-next-line typescript/consistent-type-definitions -- declaration merging needs an interface
  interface PluginRequests {
    'divide.state': { input: null; output: Divide }
    // press, launch, cancel, close or force; the worker checks it. A launch names the editor by the chat.
    'divide.editor': { input: { action: string; chat: EditorChat | null }; output: string }
  }
  // oxlint-disable-next-line typescript/consistent-type-definitions -- declaration merging needs an interface
  interface PluginPanelEvents {
    'divide.state': Divide
  }
}

type EditorChat = { sessionId: string; agent: string; title: string | null }

// Same levels as the Claude band: yellow from 70%, red from 90%.
const WARN = 70
const ALARM = 90

const divide = atom<Divide>({ divide: false, editor: null, context: false, status: 'iconName' })
let chat: ReadonlyAtom<Chat | null> | null = null
let setChatState: (state: UserState | null) => void = () => undefined

export function setup(ctx: {
  chat?: ReadonlyAtom<Chat | null>
  setChatState?: (state: UserState | null) => void
  subscriptions: { dispose(): void }[]
}) {
  chat = ctx.chat ?? null
  setChatState = ctx.setChatState ?? setChatState
  ctx.subscriptions.push(plugin.on('divide.state', (state) => set(divide, state)))
  void plugin
    .request('divide.state', null)
    .then((state) => set(divide, state))
    .catch(() => undefined)
}

function contextTone(percent: number): Tone {
  return percent >= ALARM ? 'danger' : percent >= WARN ? 'warning' : 'neutral'
}

const AGENT = {
  working: { label: 'Working', state: 'working' },
  blocked: { label: 'Waiting', state: 'waiting' },
  waiting: { label: 'Waiting', state: 'waiting' },
  done: { label: 'Ready', state: 'ready' }
} as const
const USER_STATES = [
  { value: 'hold', label: 'On Hold' },
  { value: 'closed', label: 'Closed' },
  { value: 'dropped', label: 'Dropped' }
] as const

// An Orca from before the status glyphs refuses the whole bar over these props, so ask first.
const statusPickerSupported = ui.has('Select', 'iconOnly')

function isUserState(value: string): value is UserState {
  return USER_STATES.some((state) => state.value === value)
}

// The agent's own state comes first: picking it clears Closed or Dropped (hold ends with your next message).
function StatusPicker({ current, iconOnly }: { current: Chat; iconOnly: boolean }) {
  const agent = AGENT[current.status ?? 'done']
  return (
    <Select
      label="Session status"
      appearance="badge"
      iconOnly={iconOnly}
      value={current.userState ?? 'agent'}
      options={[
        { value: 'agent', label: agent.label, state: agent.state },
        ...USER_STATES.map(({ value, label }) => ({ value, label, state: value }))
      ]}
      onChange={(value) => setChatState(isUserState(value) ? value : null)}
    />
  )
}

export default function Bar() {
  const current = chat ? read(chat) : null
  const { divide: inDivide, editor, context, status } = read(divide)
  const percentage = current?.context?.percentage
  const percent = percentage === undefined ? undefined : Math.round(percentage)
  const launcher: EditorChat | null = current
    ? { sessionId: current.sessionId, agent: current.agent, title: current.title ?? null }
    : null
  return (
    <Row justify="between" gap="sm">
      <Row gap="md" align="center">
        {current && status !== 'none' && statusPickerSupported ? (
          <StatusPicker current={current} iconOnly={status === 'icon'} />
        ) : null}
        {percent === undefined || !context ? null : (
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
          {editor ? (
            <Button
              variant="ghost"
              size="xs"
              svg={editor.svg}
              muted={editor.muted}
              tooltip={editor.tooltip}
              menu={editor.menu.length > 0 ? editor.menu : undefined}
              onPress={() => plugin.request('divide.editor', { action: 'press', chat: launcher })}
              onSelect={(action) => plugin.request('divide.editor', { action, chat: launcher })}
            >
              Editor
            </Button>
          ) : null}
        </Row>
      ) : null}
    </Row>
  )
}
