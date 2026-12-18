import { useEffect, useSyncExternalStore } from 'react'
import { mainAgentState } from '../../../src/shared/agent-status/lifecycle/main-agent-status'
import { parseOrcaSessionAddress } from '../../../src/shared/agent-session/identity/orca-session-address'
import { loadStoredHostProfiles } from '../host-catalog/host-metadata-store'
import { useRpcClientContext } from '../transport/connection/client-context'
import { latestHostWorktrees, type AutoReadAgentRow } from './auto-read-agent-rows'
import { setCarSessionActive } from './background-reading-state'
import { closeFromCar } from './car-close-session'
import { loadCarHistory, readForCar, refreshCarHistory } from './car-history-store'
import { createHostRowsKeeper } from './car-host-rows'
import { newSessionFromCar } from './car-new-session'
import { isCarWorktreeHidden, refreshCarHiddenProjects } from './car-hidden-projects'
import { carProjects } from './car-projects'
import { byWorkWeek, refreshHostWork } from './host-work-week'
import { modelLabel, refreshSessionModels, sessionModel } from './car-session-models'
import { replyFromCar } from './car-replies'
import {
  carMessages as messages,
  carSessions as sessions,
  carSnippet as snippet,
  onStartedChat,
  startedChatKey,
  startedChatRows,
  type HostClient
} from './car-sessions'
import { readerLanguage } from './reader-words'
import { speakReply } from './reply-speaker'
import { structuredSessionId } from './structured-reply-text'
import { logSpeechEvent } from './speech-diagnostics'
import { voiceNativeModule } from './voice-native-module'
import {
  isRouterPane,
  isRouterProject,
  preferredRouters,
  replyByWord,
  routeFromVoice,
  withRouters
} from './voice-router'

// The auto-reader reaches it here, beside the other remotes' hooks it uses.
export { followingSession } from './remote-follow'
import { followNewPrompts } from './remote-follow'

// Orca Voice fork: what Orca's Android Auto screens show (OrcaCarApp.kt, CarMediaBrowser.kt), and their requests.

const HOST_NAMES_EVERY_MS = 60_000

let hostNames = new Map<string, string>()
let hostNamesAt = 0
let lastRows: readonly AutoReadAgentRow[] = []
let lastHosts: readonly HostClient[] = []
// The session the car follows live: its messages are read, and only its.
let live: string | null = null
let autoReadOn = false
let carSession = false
// Where a new chat from the car goes: each host's project's worktree.
const projectWorktrees = new Map<string, string>()
const projectKey = (hostId: string, project: string) => `${hostId}\u001f${project}`
const carSessionListeners = new Set<() => void>()

/** Notes an agent's message for the car; false when the car's choices keep it from being read. */
export function carLetsRead(paneKey: string, markdown: string, agentMessage: boolean): boolean {
  // The router's answers are for the phone, not the owner.
  if (isRouterPane(paneKey)) {
    return false
  }
  if (agentMessage) {
    messages.note(paneKey, markdown)
  }
  return live === null ? autoReadOn : paneKey === live
}

function refreshHostNames(): void {
  if (Date.now() - hostNamesAt < HOST_NAMES_EVERY_MS) {
    return
  }
  hostNamesAt = Date.now()
  void loadStoredHostProfiles()
    .then((profiles) => {
      hostNames = new Map((profiles ?? []).map((profile) => [profile.id, profile.name]))
    })
    .catch(() => undefined)
}

/**
 * Sends the car its computers (busiest this week first), sessions (most recently active first)
 * and latest messages.
 */
export function publishCarData(
  rows: readonly AutoReadAgentRow[],
  hosts: readonly HostClient[]
): void {
  lastRows = rows
  lastHosts = hosts
  const native = voiceNativeModule()
  if (!native) {
    return
  }
  refreshHostNames()
  refreshCarHiddenProjects(hosts)
  // Projects hidden in Orca stay hidden in the car, with their sessions (owner, 2026-11-28).
  const shownWorktrees = (hostId: string) =>
    latestHostWorktrees(hostId).filter((worktree) => !isCarWorktreeHidden(hostId, worktree))
  const hiddenWorktrees = new Set(
    hosts.flatMap(({ hostId }) =>
      latestHostWorktrees(hostId)
        .filter((worktree) => isCarWorktreeHidden(hostId, worktree))
        .map((worktree) => projectKey(hostId, worktree.worktreeId))
    )
  )
  const hostOf = (row: AutoReadAgentRow) =>
    row.paneKey.slice(0, row.paneKey.length - row.rawPaneKey.length - 1)
  // Sessions of archived worktrees stay out of the car, the watch and the Puck (owner,
  // 2026-11-29): latestHostWorktrees leaves archived worktrees out, so a row whose worktree it
  // does not list belongs to one.
  const listedWorktrees = new Set(
    hosts.flatMap(({ hostId }) =>
      latestHostWorktrees(hostId).map((worktree) => projectKey(hostId, worktree.worktreeId))
    )
  )
  const archived = (row: AutoReadAgentRow) =>
    row.worktreeId !== null &&
    latestHostWorktrees(hostOf(row)).length > 0 &&
    !listedWorktrees.has(projectKey(hostOf(row), row.worktreeId))
  const mainRows = rows.filter(
    (row) =>
      !row.parentPaneKey &&
      !(row.worktreeId && hiddenWorktrees.has(projectKey(hostOf(row), row.worktreeId))) &&
      !archived(row)
  )
  // The router stays reachable when Orca hides or filters out its project (owner, 2026-12-03: hidden,
  // so it is never closed by mistake); lists show it only as the router.
  const routerRows = preferredRouters(
    rows.filter((row) => !row.parentPaneKey && isRouterProject(row.project) && !archived(row))
  )
  const listedRows = [...mainRows.filter((row) => !isRouterProject(row.project)), ...routerRows]
  // Most recent work first; the car lists projects in the order their sessions come.
  const lastActive = (row: AutoReadAgentRow) =>
    Math.max(row.updatedAt ?? 0, row.mainAgent?.stateStartedAt ?? row.stateStartedAt)
  const sessionRows = [...listedRows]
    .sort((a, b) => lastActive(b) - lastActive(a))
    .map((row) => {
      const hostId = hostOf(row)
      const address = row.address ?? null
      const chatSessionId = structuredSessionId(row.rawPaneKey)
      const stamp = lastActive(row)
      refreshCarHistory(hosts, row.paneKey, stamp)
      // A car screen opened before the host listed the chat asks under the temporary key.
      if (chatSessionId) {
        refreshCarHistory(hosts, startedChatKey(chatSessionId), stamp)
      }
      sessions.set(row.paneKey, {
        hostId,
        address,
        chatSessionId,
        project: row.project,
        title: row.title ?? 'Agent'
      })
      return {
        paneKey: row.paneKey,
        hostId,
        project: row.project ?? 'Orca',
        title: row.title ?? 'Agent',
        state: mainAgentState(row),
        model: modelLabel(sessionModel(row.paneKey)?.model ?? null),
        effort: sessionModel(row.paneKey)?.effort ?? null,
        snippet: snippet(messages.sync(row)),
        canReply:
          chatSessionId !== null || (address !== null && parseOrcaSessionAddress(address) === null),
        // The car finds a chat it started (`new:<session id>`) by it once the host lists it.
        chatId: chatSessionId
      }
    })
  // Chats started from the car or the router have no host row before their first turn.
  const startedRows = startedChatRows(
    new Set(rows.flatMap((row) => structuredSessionId(row.rawPaneKey) ?? []))
  )
  refreshSessionModels(mainRows, hosts, hostOf, () => publishCarData(lastRows, lastHosts))
  const activity = mainRows.map((row) => ({
    hostId: hostOf(row),
    project: row.project ?? 'Orca',
    lastActive: lastActive(row),
    worktreeId: row.worktreeId
  }))
  const projects = carProjects(
    hosts.map(({ hostId }) => hostId),
    shownWorktrees,
    activity
  )
  for (const project of projects) {
    if (project.worktreeId) {
      projectWorktrees.set(projectKey(project.hostId, project.name), project.worktreeId)
    }
  }
  // Computers by how much they worked this week, the busiest first (owner, 2026-12-10).
  refreshHostWork(hosts, () => publishCarData(lastRows, lastHosts))
  const hostActive = (hostId: string) =>
    Math.max(0, ...activity.filter((row) => row.hostId === hostId).map((row) => row.lastActive))
  const data = {
    projects: projects.map(({ hostId, name, lastActive }) => ({ hostId, name, lastActive })),
    hosts: byWorkWeek(hosts, hostActive).map(({ hostId, client }) => ({
      id: hostId,
      name: hostNames.get(hostId) ?? 'Orca',
      connected: client.getState() === 'connected'
    })),
    sessions: withRouters(
      [...startedRows, ...sessionRows],
      new Map(mainRows.map((row) => [row.paneKey, row.prompt ?? null])),
      projects,
      (hostId) => hostNames.get(hostId) ?? null
    ),
    recent: messages.recent().map((message) => ({
      id: message.id,
      paneKey: message.paneKey,
      project: sessions.get(message.paneKey)?.project ?? 'Orca',
      at: message.at,
      snippet: snippet(message.markdown) ?? ''
    })),
    live
  }
  try {
    native.setSessions(JSON.stringify(data))
  } catch (error) {
    logSpeechEvent(`car data failed: ${error instanceof Error ? error.message : String(error)}`)
  }
  // After setSessions, so a new session is on the native list when it becomes the current one.
  followNewPrompts(mainRows)
}

const listedHosts = createHostRowsKeeper<AutoReadAgentRow>()

/**
 * `publishCarData` with this round's rows of each connected host (null: its read failed). A host
 * briefly unreachable keeps its last rows, so its sessions stay on the remotes' list.
 */
export function publishHostRows(
  known: readonly HostClient[],
  connected: readonly HostClient[],
  rows: readonly (readonly AutoReadAgentRow[] | null)[]
): void {
  const fresh = new Map(
    connected.map(({ hostId }, index) => [hostId, rows[index] ?? null] as const)
  )
  publishCarData(
    listedHosts.rows(
      known.map(({ hostId }) => hostId),
      fresh,
      Date.now()
    ),
    known
  )
}

// The media list has no toast, so the reader says what Read new did.
function liveWords(paneKey: string | null): string {
  const polish = readerLanguage() === 'pl'
  if (!paneKey) {
    return polish ? 'Czytanie na bieżąco wyłączone.' : 'Reading as it comes is off.'
  }
  const title = sessions.get(paneKey)?.title ?? 'Agent'
  return polish ? `Czytam na bieżąco: ${title}.` : `Reading as it comes: ${title}.`
}

function subscribeCarSession(listener: () => void): () => void {
  carSessionListeners.add(listener)
  return () => carSessionListeners.delete(listener)
}

/** Answers Orca's car screens; true while one is open, which keeps auto-read's checks running. */
export function useCarControls(autoRead: boolean): boolean {
  const rpc = useRpcClientContext()
  useEffect(() => {
    autoReadOn = autoRead
  }, [autoRead])
  useEffect(() => {
    const native = voiceNativeModule()
    if (!native) {
      return
    }
    const setSession = (active: boolean) => {
      if (carSession === active) {
        return
      }
      carSession = active
      live = active ? live : null
      setCarSessionActive(active)
      logSpeechEvent(active ? 'car screen opened' : 'car screen closed')
      carSessionListeners.forEach((listener) => listener())
    }
    setSession(native.isCarSessionActive())
    // A started chat is on the lists before the car, a remote or the router hears of it.
    const stopStarted = onStartedChat(() => publishCarData(lastRows, lastHosts))
    const subscriptions = [
      native.addListener('onCarSession', ({ active }) => setSession(active)),
      native.addListener('onRemoteRead', ({ paneKey, messageId }) => {
        void readForCar(rpc.getAllClients(), paneKey, messageId)
      }),
      native.addListener('onCarHistory', ({ paneKey }) => {
        void loadCarHistory(rpc.getAllClients(), paneKey)
      }),
      native.addListener('onRemoteNewSession', (request) => {
        const worktreeId = projectWorktrees.get(projectKey(request.hostId, request.project))
        void newSessionFromCar(rpc.getAllClients(), request, worktreeId)
      }),
      native.addListener('onCarLive', ({ paneKey, announce }) => {
        live = paneKey
        logSpeechEvent(paneKey ? `car follows live: ${paneKey}` : 'car stopped following live')
        publishCarData(lastRows, lastHosts)
        if (announce) {
          speakReply(`car-live@${Date.now()}`, liveWords(paneKey), 'interrupt')
        }
      }),
      native.addListener('onRemoteReply', ({ requestId, paneKey, text, byWord }) => {
        const hosts = rpc.getAllClients()
        const routed = byWord
          ? replyByWord(hosts, requestId, paneKey, text)
          : isRouterPane(paneKey)
            ? routeFromVoice(hosts, requestId, paneKey, text)
            : null
        void (routed
          ? routed.then(() => publishCarData(lastRows, lastHosts))
          : replyFromCar(hosts, requestId, paneKey, text))
      }),
      native.addListener('onRemoteClose', ({ requestId, paneKey }) => {
        void closeFromCar(rpc.getAllClients(), requestId, paneKey)
      })
    ]
    return () => {
      stopStarted()
      subscriptions.forEach((subscription) => subscription.remove())
    }
  }, [rpc])
  return useSyncExternalStore(subscribeCarSession, () => carSession)
}
