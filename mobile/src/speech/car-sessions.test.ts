import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  carSessions,
  noteStartedChat,
  noteStartedChatSent,
  onStartedChat,
  startedChatId,
  startedChatKey,
  startedChatRows
} from './car-sessions'

const chat = (title: string) => ({
  hostId: 'home',
  address: null,
  chatSessionId: null,
  project: 'Orca',
  title
})

afterEach(() => {
  // Drops every started chat from the module's list.
  startedChatRows(new Set(['chat-1', 'chat-2']))
  carSessions.clear()
  vi.useRealTimers()
})

describe('started chats', () => {
  it('lists a chat the car started until the host lists it, newest first', () => {
    const heard = vi.fn()
    const stop = onStartedChat(heard)
    expect(noteStartedChat('chat-1', chat('Nowa sesja'))).toBe('new:chat-1')
    noteStartedChat('chat-2', chat('Pogoda'))
    expect(heard).toHaveBeenCalledTimes(2)
    expect(carSessions.get('new:chat-2')?.title).toBe('Pogoda')
    expect(startedChatRows(new Set()).map((row) => [row.paneKey, row.title, row.chatId])).toEqual([
      ['new:chat-2', 'Pogoda', 'chat-2'],
      ['new:chat-1', 'Nowa sesja', 'chat-1']
    ])
    expect(startedChatRows(new Set(['chat-2'])).map((row) => row.paneKey)).toEqual(['new:chat-1'])
    stop()
  })

  it('waits for the first message, then works', () => {
    noteStartedChat('chat-1', chat('Nowa sesja'))
    expect(startedChatRows(new Set())[0]).toMatchObject({ state: 'waiting', canReply: true })
    noteStartedChatSent('new:chat-1')
    expect(startedChatRows(new Set())[0]).toMatchObject({ state: 'working', project: 'Orca' })
  })

  it('drops an empty chat the host never lists after a while', () => {
    vi.useFakeTimers()
    noteStartedChat('chat-1', chat('Nowa sesja'))
    vi.advanceTimersByTime(16 * 60_000)
    expect(startedChatRows(new Set())).toEqual([])
  })

  it('maps temporary keys both ways', () => {
    expect(startedChatKey('chat-1')).toBe('new:chat-1')
    expect(startedChatId('new:chat-1')).toBe('chat-1')
    expect(startedChatId('home:structured-agent-session-chat-1:pane')).toBeNull()
  })
})
