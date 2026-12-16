// Divide workspaces: Unreal Editor control (the band's editor.ps1).
// Drives the `UE` status bar item and answers the chat bar (`divide.state`, `divide.editor`).
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

const EDITOR_SCRIPT = 'Tools/Agents/ClaudeMods/NextEpisodeBand/editor.ps1'
// The engine's logo, read from the workspace (as the Claude band did), so the plugin ships no Epic art.
const ENGINE_LOGO = 'Engine/Content/Slate/Starship/Common/unreal-circle-thin.svg'
// editor.ps1 walks the process table, so read it no more often than the band does.
const TICK_MS = 5_000
const EDITOR_MS = 15_000
const PRESS_MS = 60_000

const EDITOR_VIEW = {
  off: {
    text: 'UE off',
    icon: 'play',
    tone: 'neutral',
    tip: 'Unreal Editor is off. Click to build and launch it.'
  },
  building: {
    text: 'UE building',
    icon: 'hammer',
    tone: 'warning',
    tip: 'Building the editor; it starts after the build. Click to cancel the build.'
  },
  loading: {
    text: 'UE loading',
    icon: 'refresh',
    tone: 'accent',
    tip: 'Unreal Editor is loading.'
  },
  running: { text: 'UE running', icon: 'check', tone: 'success', tip: 'Unreal Editor is running.' },
  closing: { text: 'UE closing', icon: 'stop', tone: 'neutral', tip: 'Unreal Editor is closing.' }
}
const CLOSE_HINT = 'Close it from the command palette: Divide: Close Unreal Editor.'

let orca
let root = null
let editor = null
let logo = null
// While the launch script runs its build runner has no record yet, so a read must not say off.
let launching = false
let editorAt = 0
let fastUntil = 0
let editorBusy = false
let timer
let show = { editor: true, context: false, status: 'iconName' }
const STATUS_MODES = ['none', 'icon', 'iconName']

async function readSettings() {
  const stored = await orca.settings.get()
  show = {
    editor: stored.editorControl !== false,
    context: stored.contextBar === true,
    status: STATUS_MODES.includes(stored.statusInBar) ? stored.statusInBar : 'iconName'
  }
}

function run(file, args, cwd, timeout, env) {
  return new Promise((resolve, reject) => {
    execFile(
      file,
      args,
      { cwd, env, timeout, windowsHide: true, maxBuffer: 256 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (!error) {
          return resolve(stdout)
        }
        const last = `${stderr}`
          .trim()
          .split(/\r?\n/)
          .pop()
          ?.replace(/^\w+Error: /, '')
        reject(new Error(last || error.message))
      }
    )
  })
}

// The editor names its window by the chat that launched it (Divide's DivideWindowIdentity): the
// variables of a Claude or Codex session, and the chat's name as Orca shows it.
function chatEnv(chat) {
  if (typeof chat?.sessionId !== 'string' || !chat.sessionId) {
    return undefined
  }
  const id =
    chat.agent === 'claude'
      ? { CLAUDECODE: '1', CLAUDE_CODE_SESSION_ID: chat.sessionId }
      : chat.agent === 'codex'
        ? { CODEX_THREAD_ID: chat.sessionId }
        : {}
  const title = typeof chat.title === 'string' ? chat.title.replace(/\0/g, '').slice(0, 200) : ''
  return { ...process.env, ...id, ...(title ? { DIVIDE_CHAT_TITLE: title } : {}) }
}

function editorScript(action, env) {
  const args = [
    '-NoProfile',
    '-ExecutionPolicy',
    'Bypass',
    '-File',
    join(root, EDITOR_SCRIPT),
    '-Action',
    action,
    '-Root',
    root
  ]
  return run('powershell.exe', args, root, 60_000, env).then((out) => JSON.parse(out))
}

/** What the chat bar draws; null fields are not known (yet) or not a Divide workspace. */
function snapshot() {
  return {
    divide: root !== null,
    editor: root && editor ? chatEditor(editor) : null,
    context: show.context,
    status: show.status
  }
}

// The chat bar's control, drawn as the Claude band drew it: the engine's U in a ring whose colour and
// motion tell the state (dim off, amber building, blue loading, white running, green with MCP, red closing),
// then a dim or bright "Editor" whose menu holds what the state allows.
const ring = (color, width, extra = '') =>
  `<circle cx="50" cy="50" r="${48 - width / 2}" fill="none" stroke="${color}" stroke-width="${width}"${extra}/>`
const turningArc = (color) =>
  '<g><animateTransform attributeName="transform" type="rotate" from="0 50 50" to="360 50 50" dur="1.1s" repeatCount="indefinite"/>' +
  `${ring(color, 8, ' stroke-dasharray="190 99" stroke-linecap="round"')}</g>`
const DIM_RING = ring('#888', 5, ' opacity="0.45"')
const RINGS = {
  off: DIM_RING,
  building: turningArc('#f0a020'),
  loading: turningArc('#378add'),
  running: ring('#fff', 5),
  mcp: ring('#3fd13f', 7),
  closing: turningArc('#e5484d'),
  unknown: DIM_RING
}
const CROSS =
  '<path d="M36 36L64 64M64 36L36 64" stroke="#fff" stroke-width="9" stroke-linecap="round"/>'
const mark = (color, sign) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="46" fill="${color}"/>${sign}</svg>`
const MENU = {
  launch: { label: 'Launch', svg: mark('#3fd13f', '<path d="M40 30L70 50L40 70Z" fill="#fff"/>') },
  cancel: {
    label: 'Cancel Build',
    svg: mark('#f0a020', '<rect x="34" y="34" width="32" height="32" rx="4" fill="#fff"/>')
  },
  close: { label: 'Close', svg: mark('#5f5e5a', CROSS) },
  force: { label: 'Force Close', svg: mark('#e5484d', CROSS) }
}
// Off has one thing to do, so its press launches with no menu.
const MENU_BY_STATE = {
  off: [],
  building: ['cancel'],
  loading: ['force'],
  running: ['close', 'force'],
  closing: ['force'],
  unknown: ['launch', 'force']
}
const CHAT_TIPS = {
  off: 'off. Click to build and launch it.',
  building: 'building; it starts after the build.',
  loading: 'loading.',
  running: 'running.',
  closing: 'closing.',
  unknown: 'no state.'
}

function editorLogo(state) {
  if (!logo) {
    return undefined
  }
  const up = state === 'running' || state === 'mcp'
  const head = logo.slice(0, logo.indexOf('>') + 1)
  // Only the U: the engine's thin circle gives way to the ring of the state.
  const u = logo
    .slice(head.length)
    .replace(/<\/svg>\s*$/, '')
    .replace(/<circle[^>]*\/>/g, '')
  const paint = up ? u : u.replace(/"white"/g, '"#888"')
  const opacity = up ? '1' : state === 'building' || state === 'loading' ? '0.6' : '0.45'
  return `${head}<g opacity="${opacity}">${paint}</g>${RINGS[state]}</svg>`
}

function chatEditor(raw) {
  const state = EDITOR_VIEW[raw.State] ? raw.State : 'unknown'
  const mcp = state === 'running' && raw.Mcp === 'this'
  const failed =
    state === 'off' && raw.BuildError ? ` The last build failed: ${raw.BuildError}` : ''
  const why = state === 'unknown' && raw.Error ? ` ${raw.Error}` : ''
  return {
    svg: editorLogo(mcp ? 'mcp' : state),
    muted: !['running', 'loading', 'building'].includes(state),
    tooltip: `Unreal Editor: ${CHAT_TIPS[state]}${mcp ? ' Its MCP server is up.' : ''}${failed}${why}`,
    menu: MENU_BY_STATE[state].map((value) => ({ value, ...MENU[value] }))
  }
}

function notify() {
  orca.panels.post('divide.state', snapshot())
}

function showEditor(view) {
  return orca.host
    .call('statusBar.update', { id: 'editor', visible: true, ...view })
    .catch((e) => orca.log(`statusBar editor: ${e.message}`))
}

function hideEditor() {
  return orca.host.call('statusBar.update', { id: 'editor', visible: false }).catch(() => {})
}

function editorView(state) {
  if (state.State === 'unknown' || !EDITOR_VIEW[state.State]) {
    return {
      state: 'unknown',
      text: 'UE ?',
      icon: 'warning',
      tone: 'danger',
      tooltip: `Unreal Editor state unknown: ${state.Error ?? 'no answer'}`
    }
  }
  if (state.State === 'off' && state.BuildError) {
    return {
      state: 'off',
      text: 'UE build failed',
      icon: 'error',
      tone: 'danger',
      tooltip: `${state.BuildError} Click to build and launch again.`
    }
  }
  const view = EDITOR_VIEW[state.State]
  if (state.State !== 'running') {
    return {
      state: state.State,
      text: view.text,
      icon: view.icon,
      tone: view.tone,
      tooltip: view.tip
    }
  }
  const mcp =
    state.Mcp === 'this'
      ? ` Its MCP server is up on port ${state.McpPort}.`
      : state.Mcp === 'other'
        ? ` Another process holds MCP port ${state.McpPort}.`
        : ' Its MCP server is not up yet.'
  return {
    state: 'running',
    text: state.Mcp === 'this' ? 'UE · MCP' : view.text,
    icon: view.icon,
    tone: state.Mcp === 'other' ? 'warning' : view.tone,
    tooltip: `${view.tip}${mcp} ${CLOSE_HINT}`
  }
}

async function refreshEditor() {
  if (editorBusy || !root) {
    return
  }
  editorBusy = true
  editorAt = Date.now()
  const at = root
  try {
    const state = await editorScript('state').catch((e) => ({ State: 'unknown', Error: e.message }))
    if (root !== at) {
      return
    }
    // No main window means still loading or already closing; only the reading before tells which.
    if (
      state.State === 'loading' &&
      editor?.Pid === state.Pid &&
      (editor.State === 'running' || editor.State === 'closing')
    ) {
      state.State = 'closing'
    }
    if (state.State === 'off' && launching) {
      state.State = 'building'
    }
    logo ??= await readFile(join(at, ENGINE_LOGO), 'utf8')
      .then((text) => (text.includes('<svg') ? text.slice(text.indexOf('<svg')) : null))
      .catch(() => null)
    editor = state
    const { state: _, ...view } = editorView(state)
    await showEditor(view)
    notify()
  } finally {
    editorBusy = false
  }
}

function isLocal(workspace) {
  return (
    (!workspace.hostId || workspace.hostId === 'local') &&
    !/^[\\/]{2}wsl(\.localhost|\$)[\\/]/i.test(workspace.path)
  )
}

async function divideRoot(context) {
  if (process.platform !== 'win32' || !show.editor || !context?.workspaceId) {
    return null
  }
  const { workspaces } = await orca.host.call('workspace.list', {})
  const workspace = workspaces.find((w) => w.id === context.workspaceId)
  if (!workspace || !isLocal(workspace)) {
    return null
  }
  for (let dir = workspace.path; ; dir = dirname(dir)) {
    if (existsSync(join(dir, EDITOR_SCRIPT))) {
      return dir
    }
    if (dirname(dir) === dir) {
      return null
    }
  }
}

async function focus(context) {
  const next = await divideRoot(context).catch((e) => (orca.log(`workspace: ${e.message}`), null))
  if (next === root) {
    return
  }
  root = next
  editor = null
  logo = null
  editorAt = 0
  notify()
  if (!root) {
    return hideEditor()
  }
  await refreshEditor()
}

async function editorAction(action, done, chat) {
  if (!root) {
    return 'No Divide workspace is focused.'
  }
  fastUntil = Date.now() + PRESS_MS
  launching = action === 'launch'
  if (launching && editor) {
    editor = { ...editor, State: 'building', BuildError: null }
    notify()
  }
  const result = await editorScript(action, launching ? chatEnv(chat) : undefined)
    .catch((e) => ({ Ok: false, Error: e.message }))
    .finally(() => (launching = false))
  editorAt = 0
  void refreshEditor()
  return result.Ok ? done : `Unreal Editor: ${result.Error}`
}

function pressEditor(chat) {
  if (editor?.State === 'building') {
    return editorAction('cancel', 'Build cancelled.')
  }
  if (editor?.State === 'off') {
    return editorAction('launch', 'Building the editor; it starts after the build.', chat)
  }
  fastUntil = Date.now() + PRESS_MS
  void refreshEditor()
  return editor ? `Unreal Editor is ${editor.State}. ${CLOSE_HINT}` : 'Reading the editor state.'
}

const EDITOR_ACTIONS = {
  press: pressEditor,
  launch: (chat) => editorAction('launch', 'Building the editor; it starts after the build.', chat),
  cancel: () => editorAction('cancel', 'Build cancelled.'),
  close: () => editorAction('close', 'Asked the editor to close. It asks to save unsaved work.'),
  force: () => editorAction('force', 'Editor process ended.')
}

export async function activateDivide(api) {
  orca = api
  await readSettings().catch((e) => orca.log(`settings: ${e.message}`))
  await hideEditor()

  orca.commands.register('editor.press', () => EDITOR_ACTIONS.press())
  orca.commands.register('editor.close', EDITOR_ACTIONS.close)
  orca.commands.register('editor.force', EDITOR_ACTIONS.force)

  orca.panels.handle('divide.state', snapshot)
  orca.panels.handle('divide.editor', (input) => {
    const action = Object.hasOwn(EDITOR_ACTIONS, input?.action)
      ? EDITOR_ACTIONS[input.action]
      : null
    if (!action) {
      throw Object.assign(new Error('unknown editor action'), { code: 'invalid_params' })
    }
    return action(input.chat)
  })

  orca.events.on('workspace.changed', ({ context }) => focus(context))
  orca.settings.onDidChange(async () => {
    await readSettings().catch((e) => orca.log(`settings: ${e.message}`))
    notify()
    await focus(await orca.host.call('workspace.readContext', {}).catch(() => null))
  })

  timer = setInterval(() => {
    if (!root) {
      return
    }
    const now = Date.now()
    if (now - editorAt >= (now < fastUntil ? TICK_MS : EDITOR_MS)) {
      void refreshEditor()
    }
  }, TICK_MS)

  await focus(await orca.host.call('workspace.readContext', {}).catch(() => null))
}

export function deactivateDivide() {
  clearInterval(timer)
}
