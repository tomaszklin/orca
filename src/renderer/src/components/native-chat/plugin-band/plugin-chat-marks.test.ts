import { expect, it } from 'vitest'
import { unmarkedChatName } from './plugin-chat-marks'

it('takes every stacked mark off a chat name and leaves the name itself', () => {
  expect(unmarkedChatName('⚡ 🟢 ⚡ 🟢 ⏸️ OrcaNext: GitHub')).toBe('OrcaNext: GitHub')
  expect(unmarkedChatName('🟢 Fix the door')).toBe('Fix the door')
  expect(unmarkedChatName('Fix the door')).toBeNull()
  expect(unmarkedChatName('Fix ⚡ the door')).toBeNull()
  // A name of marks alone is left as it is rather than emptied.
  expect(unmarkedChatName('⚡ ')).toBeNull()
})
