import { buildNativeChatSubscriptionId } from '../../../src/shared/native-chat/transcript/streaming/native-chat-stream-unsubscribe'
import { randomV4Uuid } from '../platform/random-v4-uuid'
import type { RpcClient } from '../transport/rpc/rpc-client-contract'
import { assistantText, frameSchema, sameMessageKey, type FrameMessage } from './chat-feed-frames'
import { chatTargetForPane, readWorktreeTabs, type ChatTarget, type Tab } from './chat-feed-target'
import { logSpeechEvent } from './speech-diagnostics'
import { sayByTurnOwner, type TurnOwner } from './structured-turn-opener'
import { turnOrigins } from './turn-origin'

/**
 * Orca Voice fork: every assistant message of every agent chat, as it lands in the transcript.
 *
 * `worktree.ps` only carries the message that ends a turn (Claude's Stop hook; mid-turn the row
 * holds tool output), so the auto-reader missed everything an agent wrote while working
 * (2026-10-21). Each main agent pane gets the same `nativeChat.subscribe` feed its chat screen
 * reads; Claude writes each content block whole, so an appended assistant row is final.
 */

/** A main agent pane from `worktree.ps`; `paneKey` carries the host prefix, `rawPaneKey` not. */
export type AgentPane = {
  paneKey: string
  rawPaneKey: string
  worktreeId: string
  /** Host clock (ms) when the running turn began, null while the agent is idle. */
  turnStartedAt: number | null
}

// A reconnect or rewrite replays a window: read only its latest few unheard messages.
const MAX_REPLAYED = 3
const UNRESOLVED_RETRY_MS = 10_000
const RESOLVED_RECHECK_MS = 60_000
const MAX_REMEMBERED = 20
// Why: a final reply the feed has not read by then is read from `worktree.ps` instead.
const FEED_GRACE_POLLS = 2

type Feed = {
  hostId: string
  client: RpcClient
  target: ChatTarget
  resolvedAt: number
  close: () => void
  seen: Set<string>
  baselined: boolean
  pendingBase: boolean
  turnStartedAt: number | null
  /** Whether the turn being written began with the user's own message; unknown counts as yes. */
  turnFromUser: boolean
  rawPaneKey: string
  /** Messages waiting for `turnOwner`, spoken in order. */
  queue: Promise<void>
}

export type AwaitedReply = { id: string; paneKey: string; text: string }

export type ChatMessageFeeds = {
  sync(hostId: string, client: RpcClient, panes: readonly AgentPane[], now: number): Promise<void>
  /** Whether this pane's messages are reaching the reader through a feed. */
  covers(paneKey: string): boolean
  /** Whether this reply was already spoken from the feed. */
  heard(paneKey: string, text: string): boolean
  /** Holds a final reply that this pane's feed should read. */
  awaitReply(reply: AwaitedReply): void
  /** Held replies the feed has not read within the grace, marked heard so it never reads them. */
  overdue(feedsReading: boolean): AwaitedReply[]
  /** Closes the feeds of hosts that are no longer known. */
  keepHosts(hostIds: ReadonlySet<string>): void
  closeAll(): void
}

type IsNested = (client: RpcClient, paneKey: string, target: ChatTarget) => Promise<boolean>

export type FeedSpeak = (
  paneKey: string,
  messageId: string,
  text: string,
  fromUser: boolean
) => boolean

/**
 * `speak` answers whether it handled the message (read it, or chose not to), which is what `heard`
 * remembers; `fromUser` says whether its turn began with the owner's own message. `isNested` says
 * whether a pane's reported session is only a run its agent started, which a feed does not follow.
 * `turnOwner` asks the chat's history, for an Orca chat hides another session's message, so the
 * feed alone takes the reply to it for the owner's (owner, 2026-11-29).
 */
export function createChatMessageFeeds(
  speak: FeedSpeak,
  isNested: IsNested = async () => false,
  turnOwner?: TurnOwner
): ChatMessageFeeds {
  const feeds = new Map<string, Feed>()
  const lastAttempt = new Map<string, number>()
  const spoken = new Map<string, string[]>()
  const awaited = new Map<string, AwaitedReply & { polls: number }>()

  const remember = (paneKey: string, text: string) => {
    const keys = [sameMessageKey(text), ...(spoken.get(paneKey) ?? [])]
    spoken.set(paneKey, keys.slice(0, MAX_REMEMBERED))
  }
  const heard = (paneKey: string, text: string) =>
    (spoken.get(paneKey) ?? []).includes(sameMessageKey(text))

  const announce = (
    paneKey: string,
    feed: Feed,
    messages: readonly FrameMessage[],
    fromUser: ReadonlyMap<string, boolean>
  ) =>
    sayByTurnOwner(
      feed,
      messages.filter((message) => assistantText(message)),
      turnOwner,
      () => feeds.get(paneKey) === feed,
      (message, byOwner) => {
        const text = assistantText(message)
        const byUser = byOwner === false ? false : (fromUser.get(message.id) ?? true)
        // Why: a reopened feed replays what an earlier feed or the final-reply check already read.
        if (text && !heard(paneKey, text) && speak(paneKey, message.id, text, byUser)) {
          remember(paneKey, text)
        }
      }
    )

  const drop = (paneKey: string, feed: Feed) => {
    if (feeds.get(paneKey) === feed) {
      feeds.delete(paneKey)
    }
    feed.close()
  }

  const onFrame = (paneKey: string, feed: Feed, raw: unknown) => {
    if (feeds.get(paneKey) !== feed) {
      return
    }
    const parsed = frameSchema.safeParse(raw)
    if (!parsed.success) {
      return
    }
    const frame = parsed.data
    if (frame.type === 'error' || frame.type === 'end') {
      logSpeechEvent(`chat feed ${frame.type}: ${paneKey}`)
      drop(paneKey, feed)
      return
    }
    // Why: an unreadable transcript is no baseline; the snapshot that replaces it is.
    if (frame.error) {
      return
    }
    if (frame.type === 'snapshot' && frame.pending) {
      // No transcript yet: whatever the next snapshot holds was written after this.
      feed.pendingBase = true
      return
    }
    const messages = frame.messages ?? []
    // A window's first turn may have its prompt off the page, so it counts as the user's.
    const window = frame.type === 'snapshot' || frame.type === 'replacement'
    const { origins: fromUser, last } = turnOrigins(messages, window || feed.turnFromUser)
    feed.turnFromUser = last
    const unseen = messages.filter((message) => !feed.seen.has(message.id))
    for (const message of unseen) {
      feed.seen.add(message.id)
    }
    if (frame.type === 'appended' && feed.baselined) {
      announce(paneKey, feed, unseen, fromUser)
      return
    }
    if (frame.type !== 'snapshot' && frame.type !== 'replacement') {
      return
    }
    if (feed.baselined) {
      announce(
        paneKey,
        feed,
        unseen.filter((message) => assistantText(message)).slice(-MAX_REPLAYED),
        fromUser
      )
      return
    }
    feed.baselined = true
    // Why: a feed opened mid-turn still owes the turn's earlier messages; idle history is not news.
    const since = feed.pendingBase ? Number.NEGATIVE_INFINITY : feed.turnStartedAt
    if (since !== null) {
      const thisTurn = unseen.filter(
        (message) => assistantText(message) && (message.timestamp ?? 0) >= since
      )
      announce(paneKey, feed, thisTurn.slice(-MAX_REPLAYED), fromUser)
    }
  }

  const open = (
    pane: AgentPane,
    hostId: string,
    client: RpcClient,
    target: ChatTarget,
    now: number
  ) => {
    const feed: Feed = {
      hostId,
      client,
      target,
      resolvedAt: now,
      close: () => undefined,
      seen: new Set(),
      baselined: false,
      pendingBase: false,
      turnStartedAt: pane.turnStartedAt,
      turnFromUser: true,
      rawPaneKey: pane.rawPaneKey,
      queue: Promise.resolve()
    }
    feeds.set(pane.paneKey, feed)
    feed.close = client.subscribe(
      'nativeChat.subscribe',
      {
        agent: target.agent,
        sessionId: target.sessionId,
        limit: 20,
        // Why: a token of its own, so the chat screen's feed on the same session is not evicted.
        subscriptionId: buildNativeChatSubscriptionId(
          target.agent,
          target.sessionId,
          randomV4Uuid()
        ),
        capabilities: { transcriptPending: 1 },
        ...(target.transcriptPath ? { transcriptPath: target.transcriptPath } : {})
      },
      (raw) => onFrame(pane.paneKey, feed, raw)
    )
  }

  return {
    async sync(hostId, client, panes, now) {
      const present = new Set(panes.map((pane) => pane.paneKey))
      for (const [paneKey, feed] of feeds) {
        if (feed.hostId !== hostId) {
          continue
        }
        // Why: a replaced host client ended this feed's subscription, so it reopens on the new one.
        if (feed.client !== client) {
          lastAttempt.delete(paneKey)
        }
        if (!present.has(paneKey) || feed.client !== client) {
          drop(paneKey, feed)
        }
      }
      const due = panes.filter((pane) => {
        const feed = feeds.get(pane.paneKey)
        return (
          now - (lastAttempt.get(pane.paneKey) ?? 0) >= UNRESOLVED_RETRY_MS &&
          (!feed || now - feed.resolvedAt >= RESOLVED_RECHECK_MS)
        )
      })
      for (const worktreeId of new Set(due.map((pane) => pane.worktreeId))) {
        const worktreePanes = due.filter((candidate) => candidate.worktreeId === worktreeId)
        for (const pane of worktreePanes) {
          lastAttempt.set(pane.paneKey, now)
        }
        let tabs: Tab[]
        try {
          tabs = await readWorktreeTabs(client, worktreeId)
        } catch {
          continue
        }
        for (const pane of worktreePanes) {
          const target = chatTargetForPane(tabs, pane.rawPaneKey)
          const feed = feeds.get(pane.paneKey)
          if (!target) {
            continue
          }
          if (feed && feed.client === client && feed.target.sessionId === target.sessionId) {
            feed.resolvedAt = now
            continue
          }
          if (await isNested(client, pane.paneKey, target)) {
            if (feed) {
              feed.resolvedAt = now
            }
            continue
          }
          if (feed) {
            drop(pane.paneKey, feed)
          }
          open(pane, hostId, client, target, now)
        }
      }
    },
    covers(paneKey) {
      return feeds.get(paneKey)?.baselined === true
    },
    heard,
    awaitReply(reply) {
      awaited.set(reply.id, { ...reply, polls: 0 })
    },
    overdue(feedsReading) {
      const due: AwaitedReply[] = []
      for (const [id, reply] of awaited) {
        reply.polls += 1
        const feed = feeds.get(reply.paneKey)
        if (heard(reply.paneKey, reply.text)) {
          awaited.delete(id)
          continue
        }
        if (feedsReading && feed?.baselined && reply.polls < FEED_GRACE_POLLS) {
          continue
        }
        awaited.delete(id)
        remember(reply.paneKey, reply.text)
        if (feed) {
          // Why: a feed that missed a reply may follow a session the pane has left; recheck it.
          feed.resolvedAt = Number.NEGATIVE_INFINITY
        }
        due.push({ id, paneKey: reply.paneKey, text: reply.text })
      }
      return due
    },
    keepHosts(hostIds) {
      for (const [paneKey, feed] of feeds) {
        if (!hostIds.has(feed.hostId)) {
          drop(paneKey, feed)
        }
      }
    },
    closeAll() {
      for (const [paneKey, feed] of feeds) {
        drop(paneKey, feed)
      }
      lastAttempt.clear()
    }
  }
}
