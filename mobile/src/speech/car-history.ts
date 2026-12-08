import { isRootAgentJournalItem } from '../../../src/shared/agent-session/journal/agent-session-journal-producer'
import type { AgentJournalRenderItem } from '../../../src/shared/agent-session/journal/agent-session-journal-types'
import { readAgentJournalTurn } from '../../../src/shared/agent-session/lifecycle/records/agent-session-turn-record'
import { assistantProse } from '../../../src/shared/agent-session/requests/structured-agent-session-assistant-prose'
import { withoutNativeChatVisualDirectiveLines } from '../../../src/shared/native-chat/visuals/native-chat-visual-directive'
import { callAgentSession } from '../session/native-chat/agent-session/mobile-structured-agent-session-rpc'
import type { RpcClient } from '../transport/rpc/rpc-client-contract'
import { turnAnswersOwner } from './structured-turn-opener'

// Orca Voice fork: a chat's messages for the car's session view, newest first (owner, 2026-11-26).

export type CarHistoryMessage = {
  id: string
  fromUser: boolean
  at: number
  markdown: string
  /** The host sent a shortened copy; the whole one is read before it is spoken. */
  shortened: boolean
}

// The host bounds the page by bytes too, keeping the newest items.
const HISTORY_ITEMS = 80
const HISTORY_LIMIT = 30
const READ_TIMEOUT_MS = 10_000

function messageText(item: AgentJournalRenderItem): string {
  const { body } = item
  if (!isRootAgentJournalItem(item) || body.kind !== 'message' || body.command) {
    return ''
  }
  if (body.role === 'assistant') {
    return withoutNativeChatVisualDirectiveLines(assistantProse(body.blocks))
  }
  if (body.role !== 'user') {
    return ''
  }
  return body.blocks.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('\n')
}

/**
 * The ids of the messages the reader would read or the owner wrote: per turn only its last reply,
 * once the turn has ended, and nothing from a turn the owner did not start or from another agent.
 * The car showed every bit of prose between tool calls and every answer to another session, which
 * the owner called "technical, not for me" (2026-12-08).
 */
function spokenIds(items: readonly AgentJournalRenderItem[]): Set<string> {
  const lastReply = new Map<string, string>()
  const rows = new Map<string, AgentJournalRenderItem>()
  for (const item of items) {
    if (readAgentJournalTurn(item.body)) {
      rows.set(item.itemId, item)
    } else if (
      item.turnScope?.kind === 'turn' &&
      item.body.kind === 'message' &&
      item.body.role === 'assistant' &&
      messageText(item).trim()
    ) {
      lastReply.set(item.turnScope.turnItemId, item.itemId)
    }
  }
  const kept = new Set<string>()
  for (const item of items) {
    const { body } = item
    if (body.kind !== 'message') {
      continue
    }
    if (body.role === 'user') {
      if (!body.from) {
        kept.add(item.itemId)
      }
      continue
    }
    if (item.turnScope?.kind !== 'turn') {
      kept.add(item.itemId)
      continue
    }
    const turnItemId = item.turnScope.turnItemId
    const row = rows.get(turnItemId)
    const turn = row ? readAgentJournalTurn(row.body) : null
    if (
      lastReply.get(turnItemId) === item.itemId &&
      turn?.state !== 'running' &&
      (!row || turnAnswersOwner(items, row) !== false)
    ) {
      kept.add(item.itemId)
    }
  }
  return kept
}

/**
 * The user's messages and the agent's own replies, newest first, without subagents and tools.
 * `spokenOnly` keeps just what the reader reads and what the owner wrote (`spokenIds`).
 */
export function carHistoryFromItems(
  items: readonly AgentJournalRenderItem[],
  spokenOnly = false
): CarHistoryMessage[] {
  const spoken = spokenOnly ? spokenIds(items) : null
  const messages: CarHistoryMessage[] = []
  for (let index = items.length - 1; index >= 0 && messages.length < HISTORY_LIMIT; index -= 1) {
    const item = items[index]!
    if (spoken && !spoken.has(item.itemId)) {
      continue
    }
    const markdown = messageText(item)
    if (markdown.trim()) {
      messages.push({
        id: item.itemId,
        fromUser: item.body.kind === 'message' && item.body.role === 'user',
        at: item.observedAt,
        markdown,
        shortened: item.shortened === true
      })
    }
  }
  return messages
}

export async function readCarHistory(
  client: RpcClient,
  sessionId: string,
  spokenOnly = false
): Promise<CarHistoryMessage[]> {
  const result = await callAgentSession<{ page?: { items?: AgentJournalRenderItem[] } }>(
    client,
    'agentSession.history',
    { sessionId, direction: 'tail', limit: HISTORY_ITEMS },
    READ_TIMEOUT_MS
  )
  return carHistoryFromItems(result.page?.items ?? [], spokenOnly)
}

/** The message whole, when the page carried a shortened copy. */
export async function wholeCarMessage(
  client: RpcClient,
  sessionId: string,
  message: CarHistoryMessage
): Promise<string> {
  if (!message.shortened) {
    return message.markdown
  }
  const { item } = await callAgentSession<{ item: AgentJournalRenderItem | null }>(
    client,
    'agentSession.item',
    { sessionId, itemId: message.id },
    READ_TIMEOUT_MS
  )
  const whole = item ? messageText(item) : ''
  return whole.trim() ? whole : message.markdown
}
