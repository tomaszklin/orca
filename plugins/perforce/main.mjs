// Perforce for projects whose top folder holds a .p4config: the client, its stream and sync state, and
// the files opened in each changelist. Drives the `p4` status bar item and answers the Perforce panel.
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'

// `changes //client/...#have` scans the client's have list on the server: read it rarely.
const SYNC_MS = 5 * 60_000
const TICK_MS = 15_000
// Cards of workspaces that are not focused.
const CARDS_MS = 5 * 60_000
// New files longer than this get no line count.
const COUNT_MAX = 2 * 1024 * 1024
// Host API `editor.openDiff` takes at most 10 MiB of text.
const DIFF_BASE_MAX = 10 * 1024 * 1024
const NEW_FILE = /add|branch|import/
// The Perforce logo (Simple Icons, CC0), as in the manifest.
const P4_ICON = {
  path: 'm7.386 14.957 2.279-1.316-.576-.333A1.48 1.48 0 0 1 8.334 12c0-.262.073-.915.755-1.308l10.31-5.953a1.49 1.49 0 0 1 1.51 0c.228.13.755.52.755 1.308v11.906c0 .788-.527 1.178-.754 1.308s-.828.393-1.51 0l-2.732-1.577-2.334 1.348 3.899 2.251a3.81 3.81 0 0 0 3.845 0A3.81 3.81 0 0 0 24 17.953V6.047a3.81 3.81 0 0 0-1.922-3.33 3.83 3.83 0 0 0-1.923-.52c-.66 0-1.32.173-1.922.52L7.923 8.67A3.81 3.81 0 0 0 6 12c0 1.17.51 2.234 1.386 2.956zm9.228-5.913-2.279 1.316.576.333c.682.393.755 1.046.755 1.308 0 .263-.073.915-.755 1.308l-10.31 5.954a1.49 1.49 0 0 1-1.51 0 1.48 1.48 0 0 1-.755-1.308V6.047c0-.788.527-1.178.754-1.308s.828-.393 1.51 0l2.732 1.577 2.334-1.348-3.899-2.251a3.81 3.81 0 0 0-3.845 0A3.81 3.81 0 0 0 0 6.047v11.906c0 1.39.72 2.635 1.922 3.33a3.83 3.83 0 0 0 1.923.52c.66 0 1.32-.173 1.922-.52l10.31-5.953A3.81 3.81 0 0 0 18 12c0-1.17-.51-2.234-1.386-2.956',
  mode: 'fill'
}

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
/** What each Perforce workspace's card shows (`card()` as JSON), by workspace id. */
const cards = new Map()
let cardsAt = 0
let cardsBusy = false
let decorateOffered = true
let diffOffered = true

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

/** Lines added and removed by each file opened for edit, from `p4 diff -ds` (a file record, then its
 *  summary: `add A chunks X lines`, `deleted B chunks Y lines`, `changed C chunks P / Q lines`). */
function diffStats(records) {
  const stats = new Map()
  let depotFile = null
  for (const record of records) {
    if (record.depotFile) {
      depotFile = record.depotFile
      continue
    }
    const match =
      depotFile &&
      /add \d+ chunks (\d+) lines\s+deleted \d+ chunks (\d+) lines\s+changed \d+ chunks (\d+) \/ (\d+) lines/.exec(
        `${record.data ?? ''}`
      )
    if (match) {
      const [, added, deleted, changedFrom, changedTo] = match.map(Number)
      stats.set(depotFile, { added: added + changedTo, removed: deleted + changedFrom })
    }
    depotFile = null
  }
  return stats
}

/** A new text file's lines, all of them added; null when it is binary, missing or too big to read. */
async function newFileLines(root, path) {
  const file = join(root, path)
  const info = await stat(file).catch(() => null)
  if (!info?.isFile() || info.size > COUNT_MAX) {
    return null
  }
  const text = await readFile(file, 'utf8')
  return text.length === 0 ? 0 : text.split('\n').length - (text.endsWith('\n') ? 1 : 0)
}

/** Each opened file's `added` and `removed` lines, where they can be told. */
async function countLines(at, lists) {
  const stats = diffStats(await p4(at, ['diff', '-ds']).catch(() => []))
  await Promise.all(
    lists.flatMap((list) =>
      list.files.map(async (file) => {
        const counted = stats.get(file.depotFile)
        if (counted) {
          Object.assign(file, counted)
        } else if (NEW_FILE.test(file.action) && /^(text|unicode)/.test(file.type)) {
          const lines = await newFileLines(at.root, file.path).catch(() => null)
          if (lines !== null) {
            Object.assign(file, { added: lines, removed: 0 })
          }
        }
        delete file.depotFile
      })
    )
  )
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
      type: file.type,
      depotFile: file.depotFile
    })
  }
  return [...lists.values()].filter((list) => list.change !== 'default' || list.files.length > 0)
}

async function read(at, forceSync, withLines = false) {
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
  if (withLines) {
    await countLines(at, lists)
  }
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
  busy = read(at, forceSync, true)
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
    void decorate(focus.workspaceId, card(state))
  }
}

/** The card: no name, which the project row above already shows, so only its agents; a P4 error as
 *  its line. With neither, Orca keeps the name so the card can still be clicked. */
function card(read) {
  if (read.error) {
    return { subtitle: `P4: ${read.error}`.slice(0, 200), hideName: true }
  }
  return { subtitle: null, hideName: true }
}

/** `workspace.decorate` is an OrcaNext fork method: other Orca builds keep their own card line. */
async function decorate(workspaceId, next) {
  const key = JSON.stringify(next)
  if (!decorateOffered || cards.get(workspaceId) === key) {
    return
  }
  try {
    await orca.host.call(
      'workspace.decorate',
      next ? { workspaceId, ...next } : { workspaceId, subtitle: null }
    )
    if (next === null) {
      cards.delete(workspaceId)
    } else {
      cards.set(workspaceId, key)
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
      await decorate(workspace.id, card(next))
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
      icon: P4_ICON,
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
    icon: P4_ICON,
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

/** Orca's own diff of an opened file against its synced revision; the file itself when Orca cannot. */
async function show({ path }) {
  const file = openedFile(path)
  if (file.action.includes('delete')) {
    throw Object.assign(new Error('The file is opened for delete.'), { code: 'invalid_params' })
  }
  const { workspaceId } = focus
  if (diffOffered && !/binary|utf16/.test(file.type)) {
    const original = NEW_FILE.test(file.action)
      ? ''
      : await p4(focus, ['print', '-q', `//${state.client}/${path}#have`], { json: false })
    if (original.length <= DIFF_BASE_MAX) {
      try {
        await orca.host.call('editor.openDiff', { workspaceId, path, original })
        return null
      } catch (error) {
        if (error.code !== 'unknown_method' && error.code !== 'not_permitted') {
          throw error
        }
        diffOffered = false
      }
    }
  }
  await orca.host.call('editor.open', { workspaceId, path })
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
  orca.panels.handle('perforce.show', show)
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
