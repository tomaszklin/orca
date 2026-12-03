import type { RpcClient } from '../transport/rpc/rpc-client-contract'
import { readCarHistory } from './car-history'
import { voiceNativeModule } from './voice-native-module'
import { parseRouterDecision, type RouterDecision } from './voice-router-decision'

// Orca Voice fork: waiting for the router chat's answer, also off screen (owner's router, 2026-11-29).

const POLL_MS = 1_500
const READ_TIMEOUT_MS = 10_000
const DECISION_TIMEOUT_MS = 75_000
// A reply without a decision may still be streaming.
const UNCLEAR_GRACE_MS = 6_000

// JS timers stop off screen, where the watch and the Puck are used; the native module's do not.
export function sleep(ms: number): Promise<void> {
  const native = voiceNativeModule()
  return native ? native.sleep(ms) : new Promise((resolve) => setTimeout(resolve, ms))
}

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([work, sleep(ms).then(() => null)])
}

export async function awaitDecision(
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
