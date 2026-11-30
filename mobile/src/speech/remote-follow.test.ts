import { beforeEach, describe, expect, it, vi } from 'vitest'

const selectRemoteSession = vi.fn()
vi.mock('./voice-native-module', () => ({ voiceNativeModule: () => ({ selectRemoteSession }) }))

const { carMessages, carSessions } = await import('./car-sessions')
const { followReadSession, followReadText, followSentMessages, paneOfTarget, sentMessageTarget } =
  await import('./remote-follow')

const CHAT_PANE = 'local:structured-agent-session-chat-1:0'
const TERMINAL_PANE = 'local:tab-1:leaf-1'

beforeEach(() => {
  selectRemoteSession.mockClear()
  carSessions.clear()
  carSessions.set(CHAT_PANE, {
    hostId: 'local',
    address: null,
    chatSessionId: 'chat-1',
    project: 'Orca',
    title: 'Architektura'
  })
  carSessions.set(TERMINAL_PANE, {
    hostId: 'local',
    address: 'term-7',
    chatSessionId: null,
    project: 'Orca',
    title: 'Puck.js'
  })
})

describe('followReadSession', () => {
  it("makes the session of the message read the remotes' current one", () => {
    followReadSession(CHAT_PANE)
    expect(selectRemoteSession).toHaveBeenCalledWith(CHAT_PANE)
  })

  it('leaves the selection alone without a session', () => {
    followReadSession(null)
    followReadSession('')
    expect(selectRemoteSession).not.toHaveBeenCalled()
  })
})

describe('messages the phone sends', () => {
  it('knows a chat send and a prompt for a terminal agent, and nothing else', () => {
    expect(sentMessageTarget('agentSession.send', { envelope: { sessionId: 'chat-1' } })).toEqual({
      chat: 'chat-1'
    })
    expect(sentMessageTarget('agentSession.sendRecorded', { sessionId: 'chat-1' })).toBeNull()
    expect(sentMessageTarget('terminal.send', { terminal: 'term-7', agentPrompt: true })).toEqual({
      terminal: 'term-7'
    })
    expect(
      sentMessageTarget('terminal.send', { terminal: 'term-7', text: 'ok', enter: true })
    ).toEqual({
      terminal: 'term-7'
    })
    expect(sentMessageTarget('terminal.send', { terminal: 'term-7', text: 'l' })).toBeNull()
    expect(sentMessageTarget('agentSession.history', { sessionId: 'chat-1' })).toBeNull()
  })

  it('finds the pane among the listed sessions of that computer', () => {
    expect(paneOfTarget('local', { chat: 'chat-1' })).toBe(CHAT_PANE)
    expect(paneOfTarget('local', { terminal: 'term-7' })).toBe(TERMINAL_PANE)
    expect(paneOfTarget('other-host', { chat: 'chat-1' })).toBeNull()
  })

  it('moves the current session when a send goes out, and still sends it', async () => {
    const sendRequest = vi.fn(async () => ({ ok: true as const, result: null }))
    const client = { sendRequest } as unknown as Parameters<typeof followSentMessages>[1]
    followSentMessages('local', client)
    await client.sendRequest('agentSession.send', { envelope: { sessionId: 'chat-1' }, body: {} })
    await client.sendRequest('agentSession.history', { sessionId: 'chat-1' })
    expect(selectRemoteSession).toHaveBeenCalledTimes(1)
    expect(selectRemoteSession).toHaveBeenCalledWith(CHAT_PANE)
    expect(sendRequest).toHaveBeenCalledTimes(2)
  })
})

describe('the Read button', () => {
  it('finds the session by the text of a recent message', () => {
    carMessages.note(TERMINAL_PANE, 'Gotowe, build 140.')
    followReadText('Gotowe, build 140.')
    expect(selectRemoteSession).toHaveBeenCalledWith(TERMINAL_PANE)
  })

  it('does nothing for a message it never saw', () => {
    followReadText('Something old.')
    expect(selectRemoteSession).not.toHaveBeenCalled()
  })
})
