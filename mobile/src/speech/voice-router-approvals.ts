import type { AgentJournalRenderItem } from '../../../src/shared/agent-session/journal/agent-session-journal-types'
import {
  callAgentSession,
  requestStructuredAgentSessionMutation
} from '../session/native-chat/agent-session/mobile-structured-agent-session-rpc'
import type { RpcClient } from '../transport/rpc/rpc-client-contract'
import { toSpeechText } from './speech-text'

// Orca Voice fork: a permission a chat waits for, read aloud and answered by voice (owner, 2026-12-01).

export type PendingApproval = {
  itemId: string
  revision: number
  /** What the agent asks to do, as speech. */
  what: string
  allowId: string | null
  denyId: string | null
}

const HISTORY_ITEMS = 40
const READ_TIMEOUT_MS = 10_000
const WHAT_LENGTH = 240

/** The newest approval the chat still waits for; null when it waits for none. */
export async function pendingApproval(
  client: RpcClient,
  sessionId: string
): Promise<PendingApproval | null> {
  const history = await callAgentSession<{ page?: { items?: AgentJournalRenderItem[] } }>(
    client,
    'agentSession.history',
    { sessionId, direction: 'tail', limit: HISTORY_ITEMS },
    READ_TIMEOUT_MS
  )
  const items = history.page?.items ?? []
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const { body, itemId, revision } = items[index]!
    if (body.kind !== 'approval' || body.resolution.state !== 'pending') {
      continue
    }
    const intent = (...names: string[]) =>
      body.options.find((option) => option.intent && names.includes(option.intent))?.id ?? null
    const said = [body.displayName ?? body.title, body.description ?? body.detail ?? '']
      .filter(Boolean)
      .join(': ')
    return {
      itemId,
      revision,
      what: toSpeechText(said).trim().slice(0, WHAT_LENGTH),
      allowId: intent('allow_once', 'allow_always'),
      denyId: intent('reject_once', 'reject_always')
    }
  }
  return null
}

/** Answers the approval with one of its own options, as the chat's buttons do. */
export async function answerApproval(
  client: RpcClient,
  sessionId: string,
  approval: PendingApproval,
  optionId: string
): Promise<'accepted' | 'unknown' | 'refused'> {
  const history = await callAgentSession<{ page?: { fence?: number }; fence?: number }>(
    client,
    'agentSession.history',
    { sessionId, direction: 'tail', limit: 1 },
    READ_TIMEOUT_MS
  )
  const fence = history.page?.fence ?? history.fence
  if (typeof fence !== 'number') {
    return 'refused'
  }
  const result = await requestStructuredAgentSessionMutation<unknown>({
    client,
    method: 'agentSession.respondToApproval',
    fingerprintMethod: 'agentSession.respondTo:approval',
    sessionId,
    expectedRuntimeFence: fence,
    fields: { itemId: approval.itemId, expectedRevision: approval.revision, optionId }
  })
  return result.status === 'accepted'
    ? 'accepted'
    : result.status === 'unknown'
      ? 'unknown'
      : 'refused'
}
