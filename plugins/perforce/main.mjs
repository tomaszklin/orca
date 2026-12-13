// Perforce for projects whose top folder holds a .p4config: the client, its stream and sync state, and
// the files opened in each changelist. Drives the `p4` status bar item and answers the Perforce panel.
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

// `changes //client/...#have` scans the client's have list on the server: read it rarely.
const SYNC_MS = 5 * 60_000
const TICK_MS = 15_000
// Cards of workspaces that are not focused.
const CARDS_MS = 5 * 60_000
// CodeView draws at most 64 KiB.
const DIFF_MAX = 60 * 1024
const NEW_FILE = /add|branch|import/

let orca
let settings = { p4Path: 'p4', refreshSeconds: 60 }
let lastWorkspaceId
/** The focused workspace when it is a local Perforce one: { workspaceId, root, config }. */
let focus = null
/** What the panel draws for `focus`. */
let state = null
let busy = null
let timer
/** Sync state by workspace folder: { at, value }. */
const syncCache = new Map()
/** The subtitle each Perforce workspace's card shows, by workspace id. */
const cards = new Map()
let cardsAt = 0
let cardsBusy = false
let decorateOffered = true

function configName(dir) {
  return ['.p4config', process.env.P4CONFIG].find((name) => name && existsSync(join(dir, name)))
}

function isLocal(workspace) {
  return (
    (!workspace.hostId || workspace.hostId === 'local') &&
    !/^[\\/]{2}wsl(\.localhost|\$)[\\/]/i.test(workspace.path)
  )
}

/** Runs p4 in the workspace folder, so it reads that folder's P4CONFIG file. */
function p4({ root, config }, args, { json = true } = {}) {
  return new Promise((resolve, reject) => {
    execFile(
      settings.p4Path,
      [...(json ? ['-ztag', '-Mj'] : []), '-d', root, ...args],
      {
        cwd: root,
        timeout: 60_000,
        windowsHide: true,
        maxBuffer: 64 * 1024 * 1024,
        env: { ...process.env, P4CONFIG: config, PWD: root }
      },
      (error, stdout, stderr) => {
        const records = json
          ? `${stdout}`
              .split(/\r?\n/)
              .filter((line) => line.startsWith('{'))
              .map((line) => JSON.parse(line))
          : null
        const failed = records?.find((record) => record.severity >= 3)
        if (error?.code === 'ENOENT') {
          return reject(error)
        }
        if (failed || (error && !records?.length)) {
          const message =
            failed?.data ??
            // The first line after p4's header is its own (English); later ones can be the OS's, in another code page.
            `${stderr}`
              .split(/\r?\n/)
              .map((line) => line.trim())
              .find((line) => line && !/^Perforce client error:$/.test(line)) ??
            error.message
          return reject(new Error(`${message}`.trim()))
        }
        // Warnings such as "file(s) not opened on this client." are not data.
        resolve(json ? records.filter((record) => record.severity === undefined) : `${stdout}`)
      }
    )
  })
}

function explain(error) {
  const message = error.code === 'ENOENT' ? `${settings.p4Path} was not found.` : error.message
  return /P4PASSWD|password|session has expired|login/i.test(message)
    ? `${message} Run p4 login in a terminal.`
    : message
}

async function readSync(at, client, stream, force) {
  const cached = syncCache.get(at.root)
  if (!force && cached && Date.now() - cached.at < SYNC_MS) {
    return cached.value
  }
  const [[have], [latest]] = await Promise.all([
    p4(at, ['changes', '-m1', `//${client}/...#have`]),
    stream ? p4(at, ['changes', '-m1', '-s', 'submitted', `${stream}/...`]) : []
  ])
  const value = {
    have: have ? Number(have.change) : null,
    latest: latest ? Number(latest.change) : null
  }
  syncCache.set(at.root, { at: Date.now(), value })
  return value
}

function changelists(client, pending, opened) {
  const prefix = `//${client}/`
  const lists = new Map([['default', { change: 'default', description: '', files: [] }]])
  for (const change of pending) {
    lists.set(change.change, {
      change: change.change,
      description: `${change.desc ?? ''}`.trim(),
      files: []
    })
  }
  for (const file of opened) {
    if (!lists.has(file.change)) {
      lists.set(file.change, { change: file.change, description: '', files: [] })
    }
    lists.get(file.change).files.push({
      path: file.clientFile.startsWith(prefix)
        ? file.clientFile.slice(prefix.length)
        : file.clientFile,
      action: file.action,
      type: file.type
    })
  }
  return [...lists.values()].filter((list) => list.change !== 'default' || list.files.length > 0)
}

async function read(at, forceSync) {
  const [info] = await p4(at, ['info'])
  const client = info?.clientName
  if (!client || client === '*unknown*') {
    throw new Error(`No Perforce client: set P4CLIENT in ${at.config}.`)
  }
  const stream = info.clientStream ?? null
  const [opened, pending, sync] = await Promise.all([
    p4(at, ['opened']),
    p4(at, ['changes', '-s', 'pending', '-L', '-c', client]),
    readSync(at, client, stream, forceSync)
  ])
  const lists = changelists(client, pending, opened)
  return {
    workspaceId: at.workspaceId,
    client,
    stream,
    user: info.userName ?? null,
    sync,
    changelists: lists,
    files: lists.reduce((sum, list) => sum + list.files.length, 0),
    error: null,
    refreshedAt: Date.now()
  }
}

function refresh(forceSync = false) {
  if (!focus) {
    return Promise.resolve()
  }
  if (busy) {
    return busy
  }
  const at = focus
  busy = read(at, forceSync)
    .catch((error) => ({
      workspaceId: at.workspaceId,
      error: explain(error),
      refreshedAt: Date.now()
    }))
    .then((next) => {
      if (focus === at) {
        state = next
        publish()
      }
    })
    .finally(() => {
      busy = null
    })
  return busy
}

function snapshot() {
  return focus ? (state ?? { workspaceId: focus.workspaceId, loading: true }) : null
}

function publish() {
  orca.panels.post('perforce.state', snapshot())
  void showStatus().catch((e) => orca.log(`statusBar: ${e.message}`))
  if (focus && state && !state.loading) {
    void decorate(focus.workspaceId, subtitle(state))
  }
}

/** The card line: `//divide/main · CL 12249 → 12345 · 9 open` (→ the newest CL when behind). */
function subtitle(read) {
  if (read.error) {
    return `P4: ${read.error}`.slice(0, 200)
  }
  const { have, latest } = read.sync
  const synced =
    have === null
      ? 'nothing synced'
      : latest !== null && latest > have
        ? `CL ${have} → ${latest}`
        : `CL ${have}`
  return [read.stream ?? read.client, synced, read.files > 0 ? `${read.files} open` : null]
    .filter(Boolean)
    .join(' · ')
    .slice(0, 200)
}

/** `workspace.decorate` is an OrcaNext fork method: other Orca builds keep their own card line. */
async function decorate(workspaceId, line) {
  if (!decorateOffered || cards.get(workspaceId) === line) {
    return
  }
  try {
    await orca.host.call('workspace.decorate', { workspaceId, subtitle: line })
    if (line === null) {
      cards.delete(workspaceId)
    } else {
      cards.set(workspaceId, line)
    }
  } catch (error) {
    decorateOffered = error.code !== 'unknown_method' && error.code !== 'not_permitted'
    orca.log(`workspace.decorate: ${error.message}`)
  }
}

/** Every local Perforce workspace's card, one at a time; the focused one follows `refresh`. */
async function decorateCards() {
  if (cardsBusy || !decorateOffered) {
    return
  }
  cardsBusy = true
  cardsAt = Date.now()
  try {
    const { workspaces } = await orca.host.call('workspace.list', {})
    const seen = new Set()
    for (const workspace of workspaces) {
      const config = isLocal(workspace) ? configName(workspace.path) : undefined
      if (!config) {
        continue
      }
      seen.add(workspace.id)
      if (workspace.id === focus?.workspaceId) {
        continue
      }
      const at = { workspaceId: workspace.id, root: workspace.path, config }
      const next = await read(at, false).catch((error) => ({ error: explain(error) }))
      await decorate(workspace.id, subtitle(next))
    }
    for (const workspaceId of cards.keys()) {
      if (!seen.has(workspaceId)) {
        await decorate(workspaceId, null)
      }
    }
  } catch (error) {
    orca.log(`cards: ${error.message}`)
  } finally {
    cardsBusy = false
  }
}

function showStatus() {
  if (!focus) {
    return orca.host.call('statusBar.update', { id: 'p4', visible: false })
  }
  if (!state || state.loading) {
    return orca.host.call('statusBar.update', {
      id: 'p4',
      visible: true,
      text: 'P4',
      tone: 'neutral',
      tooltip: 'Perforce: reading…'
    })
  }
  if (state.error) {
    return orca.host.call('statusBar.update', {
      id: 'p4',
      visible: true,
      text: 'P4 !',
      icon: 'warning',
      tone: 'danger',
      tooltip: `Perforce: ${state.error} Click to retry.`
    })
  }
  const { have, latest } = state.sync
  const behind = have !== null && latest !== null && latest > have
  const synced =
    have === null
      ? 'nothing synced'
      : `synced to CL ${have}${behind ? `, newest is ${latest}` : ''}`
  return orca.host.call('statusBar.update', {
    id: 'p4',
    visible: true,
    text: state.files > 0 ? `P4 ${state.files}` : 'P4',
    icon: 'layers',
    tone: behind ? 'warning' : 'neutral',
    tooltip: `${state.client}${state.stream ? ` on ${state.stream}` : ''}: ${synced}; ${state.files} open file(s). Click to refresh.`
  })
}

async function onWorkspace(context) {
  const workspaceId = context?.workspaceId ?? null
  if (workspaceId === lastWorkspaceId) {
    return
  }
  lastWorkspaceId = workspaceId
  let next = null
  if (workspaceId) {
    const { workspaces } = await orca.host
      .call('workspace.list', {})
      .catch((e) => (orca.log(`workspace.list: ${e.message}`), { workspaces: [] }))
    const workspace = workspaces.find((w) => w.id === workspaceId)
    const config = workspace && isLocal(workspace) ? configName(workspace.path) : undefined
    next = config ? { workspaceId, root: workspace.path, config } : null
  }
  if (workspaceId !== lastWorkspaceId) {
    return
  }
  focus = next
  state = null
  publish()
  await refresh()
}

/** A file the panel names must be one of the opened files, never any path. */
function openedFile(path) {
  const file = state?.changelists?.flatMap((list) => list.files).find((f) => f.path === path)
  if (!focus || !file) {
    throw Object.assign(new Error('That file is not opened in this workspace.'), {
      code: 'invalid_params'
    })
  }
  return file
}

async function diff({ path }) {
  const file = openedFile(path)
  if (NEW_FILE.test(file.action)) {
    return { text: null, note: 'New file: there is no depot revision to compare with.' }
  }
  if (file.action === 'delete') {
    return { text: null, note: 'Opened for delete.' }
  }
  if (/binary|utf16/.test(file.type)) {
    return { text: null, note: `${file.type} file: no text diff.` }
  }
  const text = await p4(focus, ['diff', '-du', `//${state.client}/${path}`], { json: false })
  const body = text.trim()
  if (!body || !/^@@/m.test(body)) {
    return { text: null, note: 'No changes against the synced revision.' }
  }
  return body.length > DIFF_MAX
    ? { text: body.slice(0, DIFF_MAX), note: 'The diff is cut at 60 KB.' }
    : { text: body, note: null }
}

async function open({ path }) {
  const file = openedFile(path)
  if (file.action.includes('delete')) {
    throw Object.assign(new Error('The file is opened for delete.'), { code: 'invalid_params' })
  }
  await orca.host.call('editor.open', { workspaceId: focus.workspaceId, path })
  return null
}

async function revertUnchanged({ change }) {
  if (!focus || !state?.changelists?.some((list) => list.change === change)) {
    throw Object.assign(new Error('No such changelist in this workspace.'), {
      code: 'invalid_params'
    })
  }
  const reverted = await p4(focus, ['revert', '-a', '-c', change])
  await refresh()
  return reverted.length
}

async function readSettings() {
  const { settings: stored } = await orca.host.call('settings.get', {})
  settings = {
    p4Path: typeof stored.p4Path === 'string' && stored.p4Path.trim() ? stored.p4Path.trim() : 'p4',
    refreshSeconds: Number.isInteger(stored.refreshSeconds) ? stored.refreshSeconds : 60
  }
}

export default async function activate(api) {
  orca = api
  await readSettings().catch((e) => orca.log(`settings: ${e.message}`))
  await orca.host.call('statusBar.update', { id: 'p4', visible: false }).catch(() => {})

  orca.commands.register('refresh', async () => {
    if (!focus) {
      return 'This workspace is not a Perforce workspace (no .p4config in its folder).'
    }
    await refresh(true)
    return state?.error ? `Perforce: ${state.error}` : 'Perforce refreshed.'
  })
  orca.panels.handle('perforce.state', () => {
    if (
      focus &&
      state &&
      !busy &&
      Date.now() - state.refreshedAt >= settings.refreshSeconds * 1000
    ) {
      void refresh()
    }
    return snapshot()
  })
  orca.panels.handle('perforce.refresh', async () => {
    await refresh(true)
    return snapshot()
  })
  orca.panels.handle('perforce.diff', diff)
  orca.panels.handle('perforce.open', open)
  orca.panels.handle('perforce.revertUnchanged', revertUnchanged)

  orca.events.on('workspace.changed', ({ context }) => onWorkspace(context))
  // A finished turn is when an agent has most likely opened or changed files.
  orca.events.on('agent.status.changed', ({ state: agentState }) => {
    if (agentState !== 'working') {
      void refresh()
    }
  })

  timer = setInterval(() => {
    void readSettings()
      .catch(() => {})
      .then(() => {
        if (focus && state && Date.now() - state.refreshedAt >= settings.refreshSeconds * 1000) {
          void refresh()
        }
        if (Date.now() - cardsAt >= CARDS_MS) {
          void decorateCards()
        }
      })
  }, TICK_MS)

  await onWorkspace(await orca.host.call('workspace.readContext', {}).catch(() => null))
  void decorateCards()
}

export function deactivate() {
  clearInterval(timer)
}
