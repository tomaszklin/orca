import { beforeEach, describe, expect, it, vi } from 'vitest'

const calls: { method: string; params: { itemId?: string } }[] = []
const replies = new Map<string, unknown>()

vi.mock('../session/native-chat/agent-session/mobile-structured-agent-session-rpc', () => ({
  callAgentSession: async (_client: unknown, method: string, params: { itemId?: string }) => {
    calls.push({ method, params })
    return replies.get(method)
  }
}))
vi.mock('./speech-diagnostics', () => ({ logSpeechEvent: () => undefined }))

const { createTurnOwnerCheck, turnAnswersOwner, turnOpenedByMessage, withoutOthersTurns } =
  await import('./structured-turn-opener')

const client = {} as never
const session = 'a1d618d5-213e-48ea-be7e-a970aa372626'
let sequence = 0

// As the host wrote them on 2026-11-29: the owner's message keys the turn to its user item and
// carries its send time; another session's message leaves the row keyed to itself.
function ownerTurn(id: string, startedAt: number) {
  return turnRow(id, startedAt, {
    userItemId: `claude:${id}`,
    requestedAt: startedAt - 50
  })
}

function peerTurn(id: string, startedAt: number) {
  return turnRow(id, startedAt, { userItemId: `row-${id}` })
}

function turnRow(id: string, startedAt: number, opener: object) {
  return {
    itemId: `row-${id}`,
    sequence: ++sequence,
    observedAt: startedAt,
    body: {
      kind: 'turn',
      turnId: id,
      state: 'completed',
      startedAt,
      ...opener
    }
  }
}

function message(id: string, role: string, turnId: string, observedAt: number) {
  return {
    itemId: id,
    sequence: ++sequence,
    observedAt,
    body: { kind: 'message', role, blocks: [{ type: 'text', text: id }] },
    turnScope: { kind: 'turn', turnItemId: `row-${turnId}` }
  }
}

function history(...items: unknown[]) {
  replies.set('agentSession.history', { ok: true, page: { items } })
}

beforeEach(() => {
  calls.length = 0
  replies.clear()
})

describe('turnOpenedByMessage', () => {
  it('tells a sent message from a turn that opened by itself', () => {
    expect(turnOpenedByMessage(ownerTurn('a', 1000) as never)).toBe(true)
    expect(turnOpenedByMessage(peerTurn('b', 1000) as never)).toBe(false)
    // A sent message the host bound by its time only, and a host that predates the key.
    expect(turnOpenedByMessage(turnRow('c', 1000, { requestedAt: 990 }) as never)).toBe(true)
    expect(turnOpenedByMessage(turnRow('d', 1000, {}) as never)).toBe(null)
    expect(turnOpenedByMessage(message('m', 'assistant', 'a', 1000) as never)).toBe(null)
  })
})

describe('turnAnswersOwner', () => {
  it('counts a turn the owner wrote into while it ran, from that message on', () => {
    const row = peerTurn('p', 1000)
    const items = [row, message('ok', 'assistant', 'p', 1100), message('owner', 'user', 'p', 1200)]
    expect(turnAnswersOwner(items as never, row as never, 1150)).toBe(false)
    expect(turnAnswersOwner(items as never, row as never, 1250)).toBe(true)
    expect(turnAnswersOwner(items as never, row as never)).toBe(true)
  })
})

describe('withoutOthersTurns', () => {
  it('drops only the replies known to be in a turn the owner did not start', () => {
    const replies = [
      { paneKey: 'a', byOwner: false },
      { paneKey: 'b', byOwner: true },
      { paneKey: 'c' }
    ]
    expect(withoutOthersTurns(replies)).toEqual([{ paneKey: 'b', byOwner: true }, { paneKey: 'c' }])
  })
})

describe('createTurnOwnerCheck', () => {
  it("answers for the turn a message was written in, not the chat's latest", async () => {
    history(
      ownerTurn('own', 1000),
      message('reply', 'assistant', 'own', 1500),
      peerTurn('peer', 2000),
      message('ok', 'assistant', 'peer', 2100)
    )
    const check = createTurnOwnerCheck((rawPaneKey) => rawPaneKey)
    expect(await check(client, session, 1500)).toBe(true)
    expect(await check(client, session, 2100)).toBe(false)
    expect(await check(client, session, null)).toBe(null)
    // One read covers both: the page already held both messages.
    expect(calls.filter(({ method }) => method === 'agentSession.history')).toHaveLength(1)
  })

  it('reads the page again for a message newer than it', async () => {
    history(ownerTurn('own', 1000), message('reply', 'assistant', 'own', 1500))
    const check = createTurnOwnerCheck((rawPaneKey) => rawPaneKey)
    expect(await check(client, session, 1500)).toBe(true)
    history(
      ownerTurn('own', 1000),
      message('reply', 'assistant', 'own', 1500),
      peerTurn('peer', 2000),
      message('ok', 'assistant', 'peer', 2100)
    )
    expect(await check(client, session, 2100)).toBe(false)
    expect(calls.filter(({ method }) => method === 'agentSession.history')).toHaveLength(2)
  })

  it("fetches a long turn's row when the page starts inside the turn", async () => {
    history(message('step', 'assistant', 'peer', 2100), message('ok', 'assistant', 'peer', 2200))
    replies.set('agentSession.item', { item: peerTurn('peer', 2000) })
    const check = createTurnOwnerCheck((rawPaneKey) => rawPaneKey)
    expect(await check(client, session, 2200)).toBe(false)
    expect(calls.at(-1)).toEqual({
      method: 'agentSession.item',
      params: { sessionId: session, itemId: 'row-peer' }
    })
  })

  it('does not know a message older than every turn on the page', async () => {
    history(peerTurn('peer', 2000), message('ok', 'assistant', 'peer', 2100))
    expect(await createTurnOwnerCheck((rawPaneKey) => rawPaneKey)(client, session, 1500)).toBe(null)
  })
})
