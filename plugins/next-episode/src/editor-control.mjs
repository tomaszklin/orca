// Unreal Editor control for Divide workspaces, moved from the old next-episode-band plugin; drives the band's editor.ps1.
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'

const EDITOR_SCRIPT = 'Tools/Agents/ClaudeMods/NextEpisodeBand/editor.ps1'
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
  running: { text: 'UE running', icon: 'check', tone: 'success', tip: 'Unreal Editor is running.' }
}
const CLOSE_HINT = 'Close it from the command palette: Divide: Close Unreal Editor.'

let orca
let root = null
let editor = null
let editorAt = 0
let fastUntil = 0
let editorBusy = false
let timer

function run(file, args, cwd, timeout) {
  return new Promise((resolve, reject) => {
    execFile(
      file,
      args,
      { cwd, timeout, windowsHide: true, maxBuffer: 16 * 1024 * 1024 },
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

function editorScript(action) {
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
  return run('powershell.exe', args, root, 60_000).then((out) => JSON.parse(out))
}

function show(view) {
  return orca.host
    .call('statusBar.update', { id: 'editor', visible: true, ...view })
    .catch((e) => orca.log(`statusBar editor: ${e.message}`))
}

function hide() {
  return orca.host.call('statusBar.update', { id: 'editor', visible: false }).catch(() => {})
}

function editorView(state) {
  if (state.State === 'unknown' || !EDITOR_VIEW[state.State]) {
    return {
      text: 'UE ?',
      icon: 'warning',
      tone: 'danger',
      tooltip: `Unreal Editor state unknown: ${state.Error ?? 'no answer'}`
    }
  }
  if (state.State === 'off' && state.BuildError) {
    return {
      text: 'UE build failed',
      icon: 'error',
      tone: 'danger',
      tooltip: `${state.BuildError} Click to build and launch again.`
    }
  }
  const view = EDITOR_VIEW[state.State]
  if (state.State !== 'running') {
    return { text: view.text, icon: view.icon, tone: view.tone, tooltip: view.tip }
  }
  const mcp =
    state.Mcp === 'this'
      ? ` Its MCP server is up on port ${state.McpPort}.`
      : state.Mcp === 'other'
        ? ` Another process holds MCP port ${state.McpPort}.`
        : ' Its MCP server is not up yet.'
  return {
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
    editor = state
    await show(editorView(state))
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
  if (process.platform !== 'win32' || !context?.workspaceId) {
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
  editorAt = 0
  if (!root) {
    return hide()
  }
  await refreshEditor()
}

async function editorAction(action, done) {
  if (!root) {
    return 'No Divide workspace is focused.'
  }
  fastUntil = Date.now() + PRESS_MS
  const result = await editorScript(action).catch((e) => ({ Ok: false, Error: e.message }))
  editorAt = 0
  void refreshEditor()
  return result.Ok ? done : `Unreal Editor: ${result.Error}`
}

export async function activateEditorControl(api) {
  orca = api
  await hide()

  orca.commands.register('editor.press', () => {
    if (editor?.State === 'building') {
      return editorAction('cancel', 'Build cancelled.')
    }
    if (editor?.State === 'off') {
      return editorAction('launch', 'Building the editor; it starts after the build.')
    }
    fastUntil = Date.now() + PRESS_MS
    void refreshEditor()
    return editor ? `Unreal Editor is ${editor.State}. ${CLOSE_HINT}` : 'Reading the editor state.'
  })
  orca.commands.register('editor.close', () =>
    editorAction('close', 'Asked the editor to close. It asks to save unsaved work.')
  )
  orca.commands.register('editor.force', () => editorAction('force', 'Editor process ended.'))

  orca.events.on('workspace.changed', ({ context }) => focus(context))

  timer = setInterval(() => {
    const now = Date.now()
    if (root && now - editorAt >= (now < fastUntil ? TICK_MS : EDITOR_MS)) {
      void refreshEditor()
    }
  }, TICK_MS)

  await focus(await orca.host.call('workspace.readContext', {}).catch(() => null))
}

export function deactivateEditorControl() {
  clearInterval(timer)
}
