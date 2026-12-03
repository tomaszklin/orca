import type { RpcClient } from '../transport/rpc/rpc-client-contract'
import { readCarHistory } from './car-history'
import { carReplyWords, sendCarReply } from './car-replies'
import { carSessions, clientOf, type HostClient } from './car-sessions'
import { readerLanguage } from './reader-words'
import { logSpeechEvent } from './speech-diagnostics'
import { voiceNativeModule } from './voice-native-module'
import {
  parseRouterDecision,
  withoutTargetWords,
  type RouterDecision
} from './voice-router-decision'
import {
  listedRouterSession,
  pendingRouterSession,
  startRouterSession
} from './voice-router-new-session'
import { routerRequest, type RouterCandidate, type RouterProject } from './voice-router-request'
import { answerAwaiting, runSessionAction } from './voice-router-session-actions'
import { routerStatus } from './voice-router-status'

// Orca Voice fork: the router (owner's design, 2026-11-29). A chat in the project named SessionRouter
// picks the session the owner's words are for; the phone sends them there as the owner's own.

// SessionRouter since 2026-11-29 (owner's choice); Rozdzielacz was its first name.
const ROUTER_PROJECTS = new Set(['sessionrouter', 'rozdzielacz', 'router'])
const POLL_MS = 1_500
const READ_TIMEOUT_MS = 10_000
const DECISION_TIMEOUT_MS = 75_000
// Past this the watch has already said nothing was sent (SessionHub's router timeout is 150 s).
const DELIVERY_DEADLINE_MS = 120_000
// A reply without a decision may still be streaming.
const UNCLEAR_GRACE_MS = 6_000
const WAITING_MS = 5 * 60_000

type Outcome = { ok: boolean; said: string }
type ListedSession = {
  paneKey: string
  project: string
  title: string
  snippet: string | null
  canReply: boolean
  state: string
}

let routers: ReadonlySet<string> = new Set()
let candidates: readonly RouterCandidate[] = []
let projects: readonly RouterProject[] = []
let current: string | null = null
let waiting: { words: string; at: number } | null = null

const WORDS = {
  pl: {
    sent: (title: string, text: string) => `Wysłałem do ${title}: ${text}`,
    notSent: (title: string, reason: string, text: string) =>
      `Nie wysłałem do ${title}. ${reason} Treść: ${text}`,
    nothingSent: (reason: string, text: string) => `${reason} Nic nie wysłałem. Treść: ${text}`,
    selected: (title: string) => `Bieżąca sesja: ${title}.`,
    notChat: (router: string) => `${router} musi być czatem Orki.`,
    offline: 'Komputer nie jest połączony.',
    noSessions: 'Nie ma sesji, do których mogę wysłać.',
    noAnswer: (router: string) => `${router} nie odpowiedział.`,
    unclear: (router: string) => `${router} odpowiedział niejasno.`,
    gone: 'Tej sesji już nie ma.'
  },
  en: {
    sent: (title: string, text: string) => `Sent to ${title}: ${text}`,
    notSent: (title: string, reason: string, text: string) =>
      `Not sent to ${title}. ${reason} Text: ${text}`,
    nothingSent: (reason: string, text: string) => `${reason} Nothing was sent. Text: ${text}`,
    selected: (title: string) => `Current session: ${title}.`,
    notChat: (router: string) => `${router} must be an Orca chat.`,
    offline: 'The computer is not connected.',
    noSessions: 'There are no sessions to send to.',
    noAnswer: (router: string) => `${router} did not answer.`,
    unclear: (router: string) => `${router}'s answer was unclear.`,
    gone: 'This session is gone.'
  }
}

const words = () => WORDS[readerLanguage() === 'pl' ? 'pl' : 'en']

function plainName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[\s_-]+/g, '')
    .toLocaleLowerCase()
}

export function isRouterProject(project: string | null | undefined): boolean {
  return typeof project === 'string' && ROUTER_PROJECTS.has(plainName(project))
}

/** The router chats to use: a SessionRouter project's when there is one, else the older names'. */
export function preferredRouters<T extends { project: string | null }>(rows: readonly T[]): T[] {
  const named = rows.filter((row) => plainName(row.project ?? '') === 'sessionrouter')
  return named.length > 0 ? named : [...rows]
}

export function isRouterPane(paneKey: string): boolean {
  return routers.has(paneKey)
}

/** The session a router chat sends to now, in its place; any other pane unchanged. */
export function routedPane(paneKey: string): string {
  return routers.has(paneKey) && current ? current : paneKey
}

function titleOf(paneKey: string): string {
  return carSessions.get(paneKey)?.title ?? 'Agent'
}

// The router is called what its project is called, so a rename on the computer is enough.
function routerName(routerPane: string): string {
  return carSessions.get(routerPane)?.project ?? 'SessionRouter'
}

/** The car's sessions with the router chats first, named for their project and where they send now. */
export function withRouters<T extends ListedSession>(
  rows: readonly T[],
  prompts: ReadonlyMap<string, string | null>,
  listedProjects: readonly { hostId: string; name: string; worktreeId: string | null }[]
): (T & { router: boolean })[] {
  projects = listedProjects.flatMap(({ hostId, name, worktreeId }) =>
    worktreeId && !isRouterProject(name) ? [{ hostId, name, worktreeId }] : []
  )
  const listed = listedRouterSession(
    (sessionId) =>
      rows.find((row) => carSessions.get(row.paneKey)?.chatSessionId === sessionId)?.paneKey
  )
  if (listed && current === listed.from) {
    current = listed.to
  }
  routers = new Set(rows.filter((row) => isRouterProject(row.project)).map((row) => row.paneKey))
  const others = rows.filter((row) => !routers.has(row.paneKey))
  candidates = others
    .filter((row) => row.canReply)
    .map(({ paneKey, project, title, snippet, state }) => ({
      paneKey,
      project,
      title,
      state,
      asked: prompts.get(paneKey) ?? null,
      topic: snippet
    }))
  const target = current && candidates.some(({ paneKey }) => paneKey === current) ? current : null
  return [
    ...rows
      .filter((row) => routers.has(row.paneKey))
      .map((row) => ({
        ...row,
        title: target ? `${row.project}: ${titleOf(target)}` : row.project,
        snippet: null,
        router: true
      })),
    ...others.map((row) => ({ ...row, router: false }))
  ]
}

// JS timers stop off screen, where the watch and the Puck are used; the native module's do not.
function sleep(ms: number): Promise<void> {
  const native = voiceNativeModule()
  return native ? native.sleep(ms) : new Promise((resolve) => setTimeout(resolve, ms))
}

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([work, sleep(ms).then(() => null)])
}

async function awaitDecision(
  client: RpcClient,
  sessionId: string,
  marker: string,
  ids: ReadonlySet<string>,
  projectIds: ReadonlySet<string>
): Promise<RouterDecision | 'timeout' | 'unclear'> {
  const started = Date.now()
  let unclearSince: number | null = null
  while (Date.now() - started < DECISION_TIMEOUT_MS) {
    await sleep(POLL_MS)
    const messages = await withTimeout(
      readCarHistory(client, sessionId).catch(() => null),
      READ_TIMEOUT_MS
    )
    const asked = messages?.findIndex(
      (message) => message.fromUser && message.markdown.includes(marker)
    )
    if (!messages || asked === undefined || asked < 0) {
      continue
    }
    const replies = messages
      .slice(0, asked)
      .filter((message) => !message.fromUser)
      .toReversed()
    for (const reply of replies) {
      const decision = parseRouterDecision(reply.markdown, ids, projectIds)
      if (decision) {
        return decision
      }
    }
    if (replies.length > 0) {
      unclearSince ??= Date.now()
      if (Date.now() - unclearSince > UNCLEAR_GRACE_MS) {
        return 'unclear'
      }
    }
  }
  return 'timeout'
}

async function deliver(
  hosts: readonly HostClient[],
  paneKey: string,
  text: string,
  started: number,
  router: string
): Promise<Outcome> {
  const said = words()
  const target = carSessions.get(paneKey)
  const title = titleOf(paneKey)
  const client = target ? clientOf(hosts, target.hostId) : undefined
  if (!target || !client) {
    return { ok: false, said: said.notSent(title, target ? said.offline : said.gone, text) }
  }
  if (Date.now() - started > DELIVERY_DEADLINE_MS) {
    return { ok: false, said: said.notSent(title, said.noAnswer(router), text) }
  }
  const result = await sendCarReply(client, target, text)
  if (result.outcome !== 'sent') {
    return { ok: false, said: said.notSent(title, carReplyWords(result), text) }
  }
  current = paneKey
  return { ok: true, said: said.sent(title, text) }
}

async function route(
  hosts: readonly HostClient[],
  routerPane: string,
  spoken: string
): Promise<Outcome> {
  const started = Date.now()
  const said = words()
  const name = routerName(routerPane)
  const router = carSessions.get(routerPane)
  const client = router ? clientOf(hosts, router.hostId) : undefined
  if (!router?.chatSessionId) {
    return { ok: false, said: said.nothingSent(said.notChat(name), spoken) }
  }
  if (!client) {
    return { ok: false, said: said.nothingSent(said.offline, spoken) }
  }
  const answered = await answerAwaiting(hosts, spoken)
  if (answered) {
    current = answered.closed === current ? null : current
    return answered
  }
  const earlier = waiting && started - waiting.at < WAITING_MS ? waiting.words : null
  const marker = `[r-${started.toString(36)}]`
  const fresh = pendingRouterSession()
  const request = routerRequest({
    marker,
    candidates: fresh ? [...candidates, fresh] : candidates,
    current,
    words: spoken,
    waiting: earlier,
    projects
  })
  if (request.sessions.size === 0 && request.projects.size === 0) {
    return { ok: false, said: said.nothingSent(said.noSessions, spoken) }
  }
  const asked = await sendCarReply(client, router, request.text)
  if (asked.outcome !== 'sent') {
    return { ok: false, said: said.nothingSent(`${name}: ${carReplyWords(asked)}`, spoken) }
  }
  const ids = new Set(request.sessions.keys())
  const projectIds = new Set(request.projects.keys())
  const decision = await awaitDecision(client, router.chatSessionId, marker, ids, projectIds)
  if (decision === 'timeout' || decision === 'unclear') {
    const reason = decision === 'timeout' ? said.noAnswer(name) : said.unclear(name)
    return { ok: false, said: said.nothingSent(reason, earlier ?? spoken) }
  }
  if (decision.action === 'ask') {
    waiting = { words: earlier ?? spoken, at: Date.now() }
    return { ok: false, said: decision.question }
  }
  waiting = null
  if (decision.action === 'status') {
    return { ok: true, said: routerStatus(candidates) }
  }
  if (decision.action === 'new') {
    const first = withoutTargetWords(earlier ?? spoken, decision.cut)
    if (Date.now() - started > DELIVERY_DEADLINE_MS) {
      return { ok: false, said: said.nothingSent(said.noAnswer(name), first) }
    }
    const project = request.projects.get(decision.project)!
    const made = await startRouterSession(hosts, project, first, sleep)
    current = made.paneKey ?? current
    return made
  }
  const paneKey = request.sessions.get(decision.session)!
  if (decision.action !== 'send' && decision.action !== 'select') {
    current = decision.action === 'close' ? current : paneKey
    return runSessionAction(hosts, paneKey, decision)
  }
  const text = decision.action === 'send' ? withoutTargetWords(earlier ?? spoken, decision.cut) : ''
  if (!text) {
    current = paneKey
    // The remotes (watch, Puck, headset) take the chosen session too, and the watch shows it
    // at once: a spoken "przełącz na …" left the watch on the old session (owner, 2026-12-01).
    voiceNativeModule()?.selectRemoteSession(paneKey, true)
    return { ok: true, said: said.selected(titleOf(paneKey)) }
  }
  return deliver(hosts, paneKey, text, started, name)
}

/** Words spoken to a router chat: it picks the session, the phone sends them there and says so. */
export async function routeFromVoice(
  hosts: readonly HostClient[],
  requestId: string,
  routerPane: string,
  spoken: string
): Promise<void> {
  const outcome = await route(hosts, routerPane, spoken).catch((error: unknown): Outcome => ({
    ok: false,
    said: words().nothingSent(
      error instanceof Error ? error.message : words().unclear(routerName(routerPane)),
      spoken
    )
  }))
  logSpeechEvent(`router ${outcome.ok ? 'sent' : 'did not send'}: ${outcome.said}`)
  voiceNativeModule()?.replyResult(requestId, outcome.ok, outcome.said)
}
