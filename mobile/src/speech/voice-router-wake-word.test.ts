import { describe, expect, it } from 'vitest'
import { splitWakeWord } from './voice-router-wake-word'

describe('splitWakeWord', () => {
  it('leaves words that do not start with Orka to the current session', () => {
    expect(splitWakeWord('Popraw test w czytniku.')).toBeNull()
    expect(splitWakeWord('W Orce jest błąd, Orka źle czyta.')).toBeNull()
    expect(splitWakeWord('Orkan zerwał dach.')).toBeNull()
    expect(splitWakeWord('')).toBeNull()
  })

  it('makes everything after an opening Orka the command when none closes it', () => {
    expect(splitWakeWord('Orka, nowa sesja w Random, napisz wiersz o kotach.')).toEqual({
      command: 'nowa sesja w Random, napisz wiersz o kotach',
      message: null
    })
    expect(splitWakeWord('orca przełącz na Garmina')).toEqual({
      command: 'przełącz na Garmina',
      message: null
    })
    expect(splitWakeWord('Orko! Co się dzieje?')).toEqual({
      command: 'Co się dzieje',
      message: null
    })
  })

  it('splits at the closing Orka: the rest is the message, as said', () => {
    // The phone's recognizer ends each segment with a full stop and a capital.
    expect(splitWakeWord('Orka nowa sesja w Random. Orka napisz wiersz o kotach.')).toEqual({
      command: 'nowa sesja w Random',
      message: 'Napisz wiersz o kotach.'
    })
    expect(splitWakeWord('Orka, Garmin, Orka, sprawdź logi zegarka!')).toEqual({
      command: 'Garmin',
      message: 'Sprawdź logi zegarka!'
    })
  })

  it('keeps every later Orka in the message, with no escaping', () => {
    expect(splitWakeWord('Orka Garmin Orka zapisz, że Orka ma wysyłać. Orka, koniec.')).toEqual({
      command: 'Garmin',
      message: 'Zapisz, że Orka ma wysyłać. Orka, koniec.'
    })
  })

  it('lets the command name a project called Orka: twice in a row, or at the end', () => {
    expect(splitWakeWord('Orka nowa sesja w projekcie Orka, Orka, napraw czytnik.')).toEqual({
      command: 'nowa sesja w projekcie Orka',
      message: 'Napraw czytnik.'
    })
    expect(splitWakeWord('Orka, przełącz na Orka.')).toEqual({
      command: 'przełącz na Orka',
      message: null
    })
  })

  it('keeps an Orka that is part of a listed name in the command', () => {
    const names = ['OrcaNext', 'Orca', 'Random', 'Divide_1']
    // The owner's words on 2026-12-13: "Orka Next" was cut off as a closing word.
    expect(
      splitWakeWord('Orka stwórz sesję w projekcie Orka Next. Napisz plan wydania.', names)
    ).toEqual({ command: 'stwórz sesję w projekcie Orka Next. Napisz plan wydania', message: null })
    expect(
      splitWakeWord('Orka, nowa sesja w orca next, Orka, napisz plan wydania.', names)
    ).toEqual({ command: 'nowa sesja w orca next', message: 'Napisz plan wydania.' })
    expect(splitWakeWord('Orka nowa sesja w projekcie Orka, Orka, napraw czytnik.', names)).toEqual(
      {
        command: 'nowa sesja w projekcie Orka',
        message: 'Napraw czytnik.'
      }
    )
    // Without the list, the same words still split at the first Orka.
    expect(splitWakeWord('Orka nowa sesja w Orka Next, Orka, napisz plan.')).toEqual({
      command: 'nowa sesja w',
      message: 'Next, Orka, napisz plan.'
    })
  })

  it('gives the router all the words after Orka said twice at the start', () => {
    expect(splitWakeWord('Orka, Orka, co się dzieje?')).toEqual({
      command: 'co się dzieje',
      message: null
    })
  })

  it('gives an empty command for Orka alone', () => {
    expect(splitWakeWord('Orka.')).toEqual({ command: '', message: null })
  })
})
