// The bar above every agent chat's prompt (`placement: "chat"`, an OrcaNext fork feature): this chat's
// status and context fill, and in Divide workspaces the pending Perforce changes and the Unreal Editor.
import { atom, Badge, Box, Button, plugin, Progress, read, Row, set, Text } from 'orca'
import type { ReadonlyAtom } from 'orca'

type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger'
type Chat = {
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

const STATUS: Record<string, { label: string; tone: Tone }> = {
  working: { label: 'Working', tone: 'accent' },
  blocked: { label: 'Waiting', tone: 'danger' },
  waiting: { label: 'Waiting', tone: 'danger' },
  done: { label: 'Ready', tone: 'success' }
}
// Same levels as the Claude band: yellow from 70%, red from 90%.
const WARN = 70
const ALARM = 90

const divide = atom<Divide>({ divide: false, editor: null, p4: null })
let chat: ReadonlyAtom<Chat | null> | null = null

export function setup(ctx: {
  chat?: ReadonlyAtom<Chat | null>
  subscriptions: { dispose(): void }[]
}) {
  chat = ctx.chat ?? null
  ctx.subscriptions.push(plugin.on('divide.state', (state) => set(divide, state)))
  void plugin
    .request('divide.state', null)
    .then((state) => set(divide, state))
    .catch(() => undefined)
}

function contextTone(percent: number): Tone {
  return percent >= ALARM ? 'danger' : percent >= WARN ? 'warning' : 'neutral'
}

export default function Bar() {
  const current = chat ? read(chat) : null
  const { divide: inDivide, editor, p4 } = read(divide)
  const status = STATUS[current?.status ?? 'done']
  const percent = current?.context?.percentage
  return (
    <Row justify="between" gap="sm">
      <Row gap="md" align="center">
        <Badge tone={status.tone}>{status.label}</Badge>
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
  )
}
