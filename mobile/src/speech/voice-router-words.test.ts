import { describe, expect, it } from 'vitest'
import { pauseAfter } from './voice-router-words'

describe('pauseAfter', () => {
  it('ends the sentence once and adds the blank line the remotes pause at', () => {
    expect(pauseAfter('Wysłałem do Komenda "Orka" dla routera')).toBe(
      'Wysłałem do Komenda "Orka" dla routera.\n\n'
    )
    expect(pauseAfter('Wysłałem do Co się dzieje?')).toBe('Wysłałem do Co się dzieje.\n\n')
    expect(pauseAfter('Komputer nie jest połączony. ')).toBe('Komputer nie jest połączony.\n\n')
    expect(pauseAfter('')).toBe('\n\n')
  })
})
