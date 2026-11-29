import type { AgentSessionHistoryResult } from '../../../src/shared/agent-session/agent-session-wire'
import type { AgentJournalRenderItem } from '../../../src/shared/agent-session/journal/agent-session-journal-types'
import { readAgentJournalTurn } from '../../../src/shared/agent-session/lifecycle/records/agent-session-turn-record'
import { callAgentSession } from '../session/native-chat/agent-session/mobile-structured-agent-session-rpc'
import type { RpcClient } from '../transport/rpc/rpc-client-contract'
import { logSpeechEvent } from './speech-diagnostics'

/**
 * Orca Voice fork: whether a turn of Orca's own agent chat answers the owner. The owner asked on
 * 2026-11-29 that a reply to another session's message is not read: "that's a message to an agent,
 * not a final response".
 *
 * A message sent through Orca opens its turn: typed, spoken, or sent by the phone for the owner. The
 * host keys the turn to that user item and records when it was sent. When another Claude session's
 * message or a finished background task opens a turn, the turn row keys itself and has no send
 * time, and the chat does not show that prompt. A message the owner sends while such a turn runs
 * lands in it, so the turn answers the owner from that message on.
 */

const TAIL_ITEMS = 60
const READ_TIMEOUT_MS = 10_000

/** True when a sent message opened `row`'s turn, false when nothing did, null when the host does not say. */
export function turnOpenedByMessage(row: AgentJournalRenderItem): boolean | null {
  const turn = row.body.kind === 'turn' ? readAgentJournalTurn(row.body) : null
  if (!turn) {
    return null
  }
  if (turn.requestedAt !== undefined) {
    return true
  }
  // Absent on hosts that predate it.
  if (!turn.userItemId) {
    return null
  }
  return turn.userItemId !== row.itemId
}

/**
 * Whether `row`'s turn answers the owner up to `until` (host clock), with `items` the journal page.
 * The turn answers the owner when a sent message opened it, or when the owner's message reached it.
 */
export function turnAnswersOwner(
  items: readonly AgentJournalRenderItem[],
  row: AgentJournalRenderItem,
  until = Number.POSITIVE_INFINITY
): boolean | null {
  const opened = turnOpenedByMessage(row)
  if (opened !== false) {
    return opened
  }
  return items.some(
    (item) =>
      item.turnScope?.kind === 'turn' &&
      item.turnScope.turnItemId === row.itemId &&
      item.body.kind === 'message' &&
      item.body.role === 'user' &&
      item.observedAt <= until
  )
}

/** `replies` without those of turns the owner did not start, each written to the reader's log. */
export function withoutOthersTurns<T extends { paneKey: string; byOwner?: boolean }>(
  replies: readonly T[]
): T[] {
  for (const { paneKey } of replies.filter((reply) => reply.byOwner === false)) {
    logSpeechEvent(`skipped reply in ${paneKey}: the owner did not start its turn`)
  }
  return replies.filter((reply) => reply.byOwner !== false)
}

function startedAt(item: AgentJournalRenderItem): number | null {
  return item.body.kind === 'turn' ? (readAgentJournalTurn(item.body)?.startedAt ?? null) : null
}

/** The turn row of a message written at `at`. Returns null when the page does not reach it. */
async function turnRowAt(
  client: RpcClient,
  sessionId: string,
  items: readonly AgentJournalRenderItem[],
  at: number
): Promise<AgentJournalRenderItem | null> {
  const rows = items.filter((item) => startedAt(item) !== null)
  if (rows.length > 0) {
    // The page runs oldest first, so the message belongs to the last turn that started by `at`.
    return rows.findLast((row) => (startedAt(row) ?? Number.POSITIVE_INFINITY) <= at) ?? null
  }
  // A long turn's row lies before the page, and every item on the page is in that turn.
  const scope = items.findLast((item) => item.turnScope?.kind === 'turn')?.turnScope
  if (scope?.kind !== 'turn') {
    return null
  }
  const { item } = await callAgentSession<{
    item: AgentJournalRenderItem | null
  }>(client, 'agentSession.item', { sessionId, itemId: scope.turnItemId }, READ_TIMEOUT_MS)
  const start = item ? startedAt(item) : null
  return item && start !== null && start <= at ? item : null
}

/** Whether a pane's message written at `at` (host clock) is in a turn the owner started; null when unknown. */
export type TurnOwner = (
  client: RpcClient,
  rawPaneKey: string,
  at: number | null
) => Promise<boolean | null>

/** `sessionOf` names an Orca chat's session from its pane key, null for any other pane. */
export function createTurnOwnerCheck(sessionOf: (rawPaneKey: string) => string | null): TurnOwner {
  // Each chat's last journal page, and the host time of its newest item.
  const pages = new Map<string, { items: readonly AgentJournalRenderItem[]; newest: number }>()
  return async (client, rawPaneKey, at) => {
    const sessionId = sessionOf(rawPaneKey)
    if (sessionId === null || at === null) {
      return null
    }
    let page = pages.get(sessionId)
    // A page read before the message was written may not hold its turn yet.
    if (!page || page.newest < at) {
      const result = await callAgentSession<AgentSessionHistoryResult>(
        client,
        'agentSession.history',
        { sessionId, direction: 'tail', limit: TAIL_ITEMS },
        READ_TIMEOUT_MS
      )
      const items = result.page.items
      page = {
        items,
        newest: Math.max(0, ...items.map((item) => item.observedAt))
      }
      pages.set(sessionId, page)
    }
    const row = await turnRowAt(client, sessionId, page.items, at)
    return row ? turnAnswersOwner(page.items, row, at) : null
  }
}

/**
 * Hands each message to `say` with whether its turn is the owner's, in order: at once without an
 * `owner` check, otherwise once the chat's history answers. It stops when `live` turns false, as a
 * feed closed meanwhile hands its unread messages to the one that replaces it.
 */
export function sayByTurnOwner<M extends { timestamp?: number | null }>(
  feed: { client: RpcClient; rawPaneKey: string; queue: Promise<void> },
  messages: readonly M[],
  owner: TurnOwner | undefined,
  live: () => boolean,
  say: (message: M, byOwner: boolean | null) => void
): void {
  if (!owner) {
    for (const message of messages) {
      say(message, null)
    }
    return
  }
  if (messages.length === 0) {
    return
  }
  feed.queue = feed.queue
    .then(async () => {
      for (const message of messages) {
        // Unknown when the history cannot be read: then the message is read, as before.
        const byOwner = await owner(feed.client, feed.rawPaneKey, message.timestamp ?? null).catch(
          () => null
        )
        if (!live()) {
          return
        }
        say(message, byOwner)
      }
    })
    .catch((error: unknown) => {
      const reason = error instanceof Error ? error.message : String(error)
      logSpeechEvent(`turn owner ${feed.rawPaneKey}: ${reason}`)
    })
}
