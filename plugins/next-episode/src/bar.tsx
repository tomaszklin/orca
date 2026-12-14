// The bar above every agent chat's prompt (`placement: "chat"`, an OrcaNext fork feature): this chat's
// context fill, and in Divide workspaces the Unreal Editor. Orca itself shows the chat's state.
import { atom, Box, Button, plugin, Progress, read, Row, set, Text } from 'orca'
import type { ReadonlyAtom } from 'orca'

type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger'
type Chat = { context: { percentage: number } | null }
type Divide = {
  divide: boolean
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
    // press, launch, cancel, close or force; the worker checks it.
    'divide.editor': { input: { action: string }; output: string }
  }
  // oxlint-disable-next-line typescript/consistent-type-definitions -- declaration merging needs an interface
  interface PluginPanelEvents {
    'divide.state': Divide
  }
}

// Same levels as the Claude band: yellow from 70%, red from 90%.
const WARN = 70
const ALARM = 90

const divide = atom<Divide>({ divide: false, editor: null })
let chat: ReadonlyAtom<Chat | null> | null = null

export function setup(ctx: {
  chat?: ReadonlyAtom<Chat | null>
  // Only an Orca from 2026-12-14 morning has these; clearing them stops it marking chat names.
  setChatMark?: (mark: null) => void
  setChatStatusMarks?: (marks: null) => void
  subscriptions: { dispose(): void }[]
}) {
  chat = ctx.chat ?? null
  ctx.setChatStatusMarks?.(null)
  ctx.setChatMark?.(null)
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
  const { divide: inDivide, editor } = read(divide)
  const percentage = current?.context?.percentage
  const percent = percentage === undefined ? undefined : Math.round(percentage)
  return (
    <Row justify="between" gap="sm">
      <Row gap="md" align="center">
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
