import { describe, expect, it } from 'vitest'
import { commandAfterWakeWord } from './voice-router-wake-word'

describe('commandAfterWakeWord', () => {
  it('leaves words that do not start with Orka to the current session', () => {
    expect(commandAfterWakeWord('Popraw test w czytniku.')).toBeNull()
    expect(commandAfterWakeWord('W Orce jest błąd, Orka źle czyta.')).toBeNull()
    expect(commandAfterWakeWord('Orkan zerwał dach.')).toBeNull()
    expect(commandAfterWakeWord('')).toBeNull()
  })

  it('gives the router everything after the opening Orka', () => {
    expect(commandAfterWakeWord('Orka, nowa sesja w Random.')).toBe('nowa sesja w Random')
    expect(commandAfterWakeWord('orca przełącz na Garmina')).toBe('przełącz na Garmina')
    expect(commandAfterWakeWord('Orko! Co się dzieje?')).toBe('Co się dzieje')
  })

  it('closes nothing at a later Orka, so a project named with it stays whole', () => {
    // The owner's words on 2026-12-13: the second "Orka" cut "Orka Next" off the command.
    expect(commandAfterWakeWord('Orka stwórz sesję w projekcie Orka Next.')).toBe(
      'stwórz sesję w projekcie Orka Next'
    )
    expect(commandAfterWakeWord('Orka, Garmin, Orka, sprawdź logi.')).toBe(
      'Garmin, Orka, sprawdź logi'
    )
  })

  it('gives an empty command for Orka alone', () => {
    expect(commandAfterWakeWord('Orka.')).toBe('')
  })
})
