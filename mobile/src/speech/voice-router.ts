import { carReplyWords, sendCarReply } from './car-replies'
import { carMessages, carSessions, clientOf, startedChatId, type HostClient } from './car-sessions'
import { followHeardSession } from './remote-follow'
import { logSpeechEvent } from './speech-diagnostics'
import { voiceNativeModule } from './voice-native-module'
import { withoutTargetWords } from './voice-router-decision'
import { firstMessageQuestion, startRouterSession } from './voice-router-new-session'
import { routerRequest, type RouterCandidate, type RouterProject } from './voice-router-request'
import { awaitDecision, sleep } from './voice-router-wait'
import { answerAwaiting, isAnswerAwaited, runSessionAction } from './voice-router-session-actions'
import { routerStatus } from './voice-router-status'
import { routerWords as words } from './voice-router-words'
import { commandAfterWakeWord } from './voice-router-wake-word'

// Orca Voice fork: the router (owner's design, 2026-11-29). A chat in the project named SessionRouter
// picks the session the owner's words are for; the phone sends them there as the owner's own.

// SessionRouter since 2026-11-29 (owner's choice); Rozdzielacz was its first name.
const ROUTER_PROJECTS = new Set(['sessionrouter', 'rozdzielacz', 'router'])
// Past this the watch has already said nothing was sent (SessionHub's router timeout is 150 s).
const DELIVERY_DEADLINE_MS = 120_000
const WAITING_MS = 5 * 60_000
// Words without "Orka" answer the router's question, or give a new session's first message, only
// this soon after the phone asked; later they go straight to the current session.
const ANSWER_WITHOUT_WORD_MS = 2 * 60_000
const CANCEL = /^(anuluj|nieważne|nie ważne|cancel|never mind)[\s.!]*$/i

type Outcome = { ok: boolean; said: string }
type ListedSession = {
  paneKey: string
  hostId: string
  project: string
  title: string
  snippet: string | null
  canReply: boolean
  state: string
  /** An Orca chat's session id. */
  chatId: string | null
}

let routers: ReadonlySet<string> = new Set()
let candidates: readonly RouterCandidate[] = []
let projects: readonly RouterProject[] = []
let current: string | null = null
let waiting: { words: string; at: number } | null = null
// The router chose a project for a new session; the phone asked for its first message.
let starting: { project: RouterProject; title: string | null; at: number } | null = null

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

/**
 * The session a router chat stands for when its last message is asked for: the one it sends to now,
 * else the newest that spoke. Its own answers are for the phone, so never the router itself (null).
 */
export function routedPane(paneKey: string): string | null {
  if (!routers.has(paneKey)) {
    return paneKey
  }
  return (
    current ??
    carMessages.recent().find((message) => !routers.has(message.paneKey))?.paneKey ??
    null
  )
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
  listedProjects: readonly { hostId: string; name: string; worktreeId: string | null }[],
  computerOf: (hostId: string) => string | null = () => null
): (T & { router: boolean })[] {
  projects = listedProjects.flatMap(({ hostId, name, worktreeId }) =>
    worktreeId && !isRouterProject(name)
      ? [{ hostId, name, worktreeId, computer: computerOf(hostId) }]
      : []
  )
  // A chat started here goes by a temporary key until the host lists it under its own.
  const started = current ? startedChatId(current) : null
  const listed = started
    ? rows.find((row) => row.chatId === started && row.paneKey !== current)
    : undefined
  if (listed) {
    current = listed.paneKey
  }
  routers = new Set(rows.filter((row) => isRouterProject(row.project)).map((row) => row.paneKey))
  const others = rows.filter((row) => !routers.has(row.paneKey))
  candidates = others
    .filter((row) => row.canReply)
    .map(({ paneKey, hostId, project, title, snippet, state }) => ({
      paneKey,
      computer: computerOf(hostId),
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
  // "Wysłałem do …": the Puck and the headset reply there next (RemoteHub.current).
  followHeardSession(paneKey)
  return { ok: true, said: said.sent(title, text) }
}

function recent(asked: { at: number } | null): boolean {
  return asked !== null && Date.now() - asked.at < ANSWER_WITHOUT_WORD_MS
}

/** Whether the phone asked something (the router's question, a yes or no, a first message). */
function awaitsAnswer(): boolean {
  return isAnswerAwaited() || recent(waiting) || recent(starting)
}

/** The first message of the new session the router chose: the words, as said, start it. */
async function startWithFirstMessage(
  hosts: readonly HostClient[],
  next: NonNullable<typeof starting>,
  spoken: string
): Promise<Outcome> {
  if (CANCEL.test(spoken.trim())) {
    return { ok: true, said: words().newCancelled }
  }
  const made = await startRouterSession(hosts, next.project, spoken, sleep, next.title)
  current = made.paneKey ?? current
  followHeardSession(made.paneKey)
  return made
}

/** `spoken`: the words for the router; `heard`: all the owner said, with "Orka". */
async function route(
  hosts: readonly HostClient[],
  routerPane: string,
  spoken: string,
  heard: string
): Promise<Outcome> {
  const started = Date.now()
  const said = words()
  const name = routerName(routerPane)
  const router = carSessions.get(routerPane)
  const client = router ? clientOf(hosts, router.hostId) : undefined
  if (!router?.chatSessionId) {
    return { ok: false, said: said.nothingSent(said.notChat(name), heard) }
  }
  if (!client) {
    return { ok: false, said: said.nothingSent(said.offline, heard) }
  }
  const answered = await answerAwaiting(hosts, spoken)
  if (answered) {
    current = answered.closed === current ? null : current
    return answered
  }
  const earlier = waiting && started - waiting.at < WAITING_MS ? waiting.words : null
  const marker = `[r-${started.toString(36)}]`
  const request = routerRequest({
    marker,
    candidates,
    current,
    words: spoken,
    waiting: earlier,
    projects
  })
  if (request.sessions.size === 0 && request.projects.size === 0) {
    return { ok: false, said: said.nothingSent(said.noSessions, heard) }
  }
  const sentAsk = await sendCarReply(client, router, request.text)
  if (sentAsk.outcome !== 'sent') {
    return { ok: false, said: said.nothingSent(`${name}: ${carReplyWords(sentAsk)}`, heard) }
  }
  const ids = new Set(request.sessions.keys())
  const projectIds = new Set(request.projects.keys())
  const decision = await awaitDecision(client, router.chatSessionId, marker, ids, projectIds)
  if (decision === 'timeout' || decision === 'unclear') {
    const reason = decision === 'timeout' ? said.noAnswer(name) : said.unclear(name)
    return { ok: false, said: said.nothingSent(reason, earlier ?? heard) }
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
    // Two steps (owner, 2026-12-13): the phone asks for the first message, and the next words,
    // as said, start the session. The router never cuts a message out of a command.
    const project = request.projects.get(decision.project)!
    starting = { project, title: decision.title, at: Date.now() }
    return { ok: true, said: firstMessageQuestion(project, decision.title) }
  }
  const paneKey = request.sessions.get(decision.session)!
  if (decision.action !== 'send' && decision.action !== 'select') {
    current = decision.action === 'close' ? current : paneKey
    if (decision.action !== 'close') {
      followHeardSession(paneKey)
    }
    return runSessionAction(hosts, paneKey, decision)
  }
  const text = decision.action === 'send' ? withoutTargetWords(earlier ?? spoken, decision.cut) : ''
  if (!text) {
    current = paneKey
    // The remotes (watch, Puck, headset) take the chosen session too, and the watch shows it
    // at once: a spoken "przełącz na …" left the watch on the old session (owner, 2026-12-01).
    voiceNativeModule()?.selectRemoteSession(paneKey, true)
    followHeardSession(paneKey)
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
  // Words for the router may open with "Orka" too. Without it, they may be a new session's first
  // message; "Orka" starts a new command instead.
  const command = commandAfterWakeWord(spoken)
  const next = command === null && recent(starting) ? starting : null
  starting = null
  const work = (): Promise<Outcome> =>
    next
      ? startWithFirstMessage(hosts, next, spoken)
      : route(hosts, routerPane, command ?? spoken, spoken)
  const outcome =
    command === ''
      ? { ok: false, said: words().nothingAfterWord }
      : await work().catch((error: unknown): Outcome => ({
          ok: false,
          said: words().nothingSent(
            error instanceof Error ? error.message : words().unclear(routerName(routerPane)),
            spoken
          )
        }))
  logSpeechEvent(`router ${outcome.ok ? 'sent' : 'did not send'}: ${outcome.said}`)
  voiceNativeModule()?.replyResult(requestId, outcome.ok, outcome.said)
}

/**
 * Words from the headset (owner, 2026-12-13): those that start with "Orka" go to the router, any
 * others straight to `paneKey`, the selected session. Words that answer the router's question, or
 * the phone's "Powiedz tak", go to the router without "Orka". A selected router hears everything.
 */
export async function replyByWord(
  hosts: readonly HostClient[],
  requestId: string,
  paneKey: string,
  spoken: string
): Promise<void> {
  const routerPane = routers.has(paneKey) ? paneKey : ([...routers][0] ?? null)
  const forRouter =
    routers.has(paneKey) ||
    commandAfterWakeWord(spoken) !== null ||
    (routerPane !== null && awaitsAnswer())
  if (forRouter && routerPane) {
    // The session the headset's other words go to is the one the router calls current.
    if (!routers.has(paneKey) && carSessions.get(paneKey)) {
      current = paneKey
    }
    logSpeechEvent('headset words: to the router')
    return routeFromVoice(hosts, requestId, routerPane, spoken)
  }
  // The owner moved on: a question the phone asked earlier no longer waits for these words.
  waiting = null
  starting = null
  const said = words()
  const outcome = forRouter
    ? { ok: false, said: said.nothingSent(said.noRouter, spoken) }
    : await deliver(hosts, paneKey, spoken, Date.now(), 'SessionRouter').catch(
        (error: unknown): Outcome => ({
          ok: false,
          said: said.notSent(titleOf(paneKey), error instanceof Error ? error.message : '', spoken)
        })
      )
  logSpeechEvent(`headset words ${outcome.ok ? 'sent' : 'not sent'}: ${outcome.said}`)
  voiceNativeModule()?.replyResult(requestId, outcome.ok, outcome.said)
}
