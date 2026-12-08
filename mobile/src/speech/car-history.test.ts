import { describe, expect, it, vi } from 'vitest'

vi.mock('../session/native-chat/agent-session/mobile-structured-agent-session-rpc', () => ({
  callAgentSession: async () => ({})
}))
vi.mock('./speech-diagnostics', () => ({ logSpeechEvent: () => undefined }))

const { carHistoryFromItems } = await import('./car-history')

let sequence = 0

function turnRow(id: string, opener: object, state = 'completed') {
  return {
    itemId: `row-${id}`,
    sequence: ++sequence,
    observedAt: sequence,
    body: { kind: 'turn', turnId: id, state, startedAt: sequence, ...opener }
  }
}

const ownerTurn = (id: string, state?: string) =>
  turnRow(id, { userItemId: `user-${id}`, requestedAt: 1 }, state)
const peerTurn = (id: string) => turnRow(id, { userItemId: `row-${id}` })

function message(id: string, role: string, turnId: string, extra: object = {}) {
  return {
    itemId: id,
    sequence: ++sequence,
    observedAt: sequence,
    body: { kind: 'message', role, blocks: [{ type: 'text', text: id }], ...extra },
    turnScope: { kind: 'turn', turnItemId: `row-${turnId}` }
  }
}

const ids = (items: unknown[], spokenOnly: boolean) =>
  carHistoryFromItems(items as never, spokenOnly).map(({ id }) => id)

describe('carHistoryFromItems', () => {
  const items = [
    ownerTurn('a'),
    message('ask', 'user', 'a'),
    message('looking', 'assistant', 'a'),
    message('answer', 'assistant', 'a'),
    peerTurn('b'),
    message('to-peer', 'assistant', 'b'),
    ownerTurn('c', 'running'),
    message('again', 'user', 'c'),
    message('from-agent', 'user', 'c', { from: { kind: 'agent' } }),
    message('working', 'assistant', 'c')
  ]

  it('keeps every message without the filter', () => {
    expect(ids(items, false)).toEqual([
      'working',
      'from-agent',
      'again',
      'to-peer',
      'answer',
      'looking',
      'ask'
    ])
  })

  it('keeps only what the reader reads and what the owner wrote', () => {
    expect(ids(items, true)).toEqual(['again', 'answer', 'ask'])
  })
})
