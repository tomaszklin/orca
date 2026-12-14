import { expect, it } from 'vitest'
import { markedChatName } from './plugin-chat-marks'

it('puts a mark before a chat name, swaps it and takes it off without touching the name', () => {
  expect(markedChatName('Fix the door', undefined, '⏸️')).toBe('⏸️ Fix the door')
  expect(markedChatName('⏸️ Fix the door', '⏸️', '⚡')).toBe('⚡ Fix the door')
  expect(markedChatName('⚡ Fix the door', '⚡', null)).toBe('Fix the door')
  expect(markedChatName('⚡ Fix the door', '⚡', '⚡')).toBeNull()
  // A name the user rewrote keeps its text; the mark goes back in front.
  expect(markedChatName('New name', '⚡', '⚡')).toBe('⚡ New name')
})
