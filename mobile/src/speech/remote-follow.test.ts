import { beforeEach, describe, expect, it, vi } from 'vitest'

const selectRemoteSession = vi.fn()
const heardRemoteSession = vi.fn()
vi.mock('./voice-native-module', () => ({
  voiceNativeModule: () => ({ selectRemoteSession, heardRemoteSession })
}))

const { carMessages, carSessions } = await import('./car-sessions')
const {
  followHeardSession,
  followNewPrompts,
  followReadSession,
  followReadText,
  followSentMessages,
  ownerPrompt,
  paneOfTarget,
  sentMessageTarget
} = await import('./remote-follow')

const CHAT_PANE = 'local:structured-agent-session-chat-1:0'
const TERMINAL_PANE = 'local:tab-1:leaf-1'

beforeEach(() => {
  selectRemoteSession.mockClear()
  heardRemoteSession.mockClear()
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
    // Quiet: a restart of the watch player would hold up the reading.
    expect(selectRemoteSession).toHaveBeenCalledWith(CHAT_PANE, false)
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
    expect(selectRemoteSession).toHaveBeenCalledWith(CHAT_PANE, true)
    expect(sendRequest).toHaveBeenCalledTimes(2)
  })
})

describe('the Read button', () => {
  it('finds the session by the text of a recent message', () => {
    carMessages.note(TERMINAL_PANE, 'Gotowe, build 140.')
    followReadText('Gotowe, build 140.')
    expect(selectRemoteSession).toHaveBeenCalledWith(TERMINAL_PANE, false)
  })

  it('does nothing for a message it never saw', () => {
    followReadText('Something old.')
    expect(selectRemoteSession).not.toHaveBeenCalled()
  })
})

describe('a new message from the owner, from anywhere', () => {
  it('tells the owner from other sessions, tasks and Orca', () => {
    expect(ownerPrompt('Ile kosztuje prąd w tym miesiącu?')).toBe(
      'Ile kosztuje prąd w tym miesiącu?'
    )
    expect(
      ownerPrompt('Another Claude session sent a message: <cross-session-message from=…')
    ).toBeNull()
    expect(ownerPrompt('<task-notification> done')).toBeNull()
    expect(ownerPrompt('  ')).toBeNull()
  })

  it('primes on the first list, then follows a changed prompt and a new session', () => {
    followNewPrompts([
      { paneKey: CHAT_PANE, prompt: 'Pierwsza', updatedAt: 1 },
      { paneKey: TERMINAL_PANE, prompt: 'Druga', updatedAt: 2 }
    ])
    expect(selectRemoteSession).not.toHaveBeenCalled()
    followNewPrompts([
      { paneKey: CHAT_PANE, prompt: 'Pierwsza', updatedAt: 1 },
      { paneKey: TERMINAL_PANE, prompt: 'Nowa wiadomość', updatedAt: 3 }
    ])
    expect(selectRemoteSession).toHaveBeenLastCalledWith(TERMINAL_PANE, true)
    followNewPrompts([
      { paneKey: CHAT_PANE, prompt: 'Pierwsza', updatedAt: 1 },
      { paneKey: TERMINAL_PANE, prompt: 'Nowa wiadomość', updatedAt: 3 },
      { paneKey: 'local:koszt-pradu', prompt: 'Policz koszt prądu', updatedAt: 4 }
    ])
    expect(selectRemoteSession).toHaveBeenLastCalledWith('local:koszt-pradu', true)
  })

  it('primes a computer that connects later on its own first list', () => {
    const office = 'biuro:tab-9:leaf-1'
    followNewPrompts([
      { paneKey: CHAT_PANE, prompt: 'Pierwsza', updatedAt: 1 },
      { paneKey: office, rawPaneKey: 'tab-9:leaf-1', prompt: 'Blendspace 3D', updatedAt: 50 }
    ])
    expect(selectRemoteSession).not.toHaveBeenCalled()
    followNewPrompts([
      { paneKey: CHAT_PANE, prompt: 'Pierwsza', updatedAt: 1 },
      { paneKey: office, rawPaneKey: 'tab-9:leaf-1', prompt: 'Popraw blendspace', updatedAt: 60 }
    ])
    expect(selectRemoteSession).toHaveBeenLastCalledWith(office, true)
    expect(heardRemoteSession).not.toHaveBeenCalled()
  })

  it("does not follow another session's message", () => {
    followNewPrompts([
      { paneKey: CHAT_PANE, prompt: 'Another Claude session sent a message: hi', updatedAt: 9 }
    ])
    expect(selectRemoteSession).not.toHaveBeenCalled()
  })
})

describe('followHeardSession', () => {
  it('tells the remotes where the spoken words went, apart from the watch', () => {
    followHeardSession(CHAT_PANE)
    expect(heardRemoteSession).toHaveBeenCalledWith(CHAT_PANE)
    expect(selectRemoteSession).not.toHaveBeenCalled()
    followHeardSession(null)
    expect(heardRemoteSession).toHaveBeenCalledTimes(1)
  })
})
