import { describe, expect, it } from 'vitest'
import { parseRouterDecision, withoutTargetWords } from './voice-router-decision'

const sessions = new Set(['s1', 's2'])

describe('parseRouterDecision', () => {
  it('finds the JSON line in prose or a code fence', () => {
    expect(
      parseRouterDecision(
        'Sure.\n```json\n{"action":"send","session":"s2","cut":"Garmin"}\n```',
        sessions
      )
    ).toEqual({ action: 'send', session: 's2', cut: 'Garmin' })
    expect(parseRouterDecision('{"action":"select","session":"s1"}', sessions)).toEqual({
      action: 'select',
      session: 's1'
    })
    expect(parseRouterDecision('{"action":"ask","question":"Garmin czy auto?"}', sessions)).toEqual(
      { action: 'ask', question: 'Garmin czy auto?' }
    )
  })

  it('starts a new session only in a project the phone listed', () => {
    const projects = new Set(['p1', 'p2'])
    expect(
      parseRouterDecision(
        '{"action":"new","project":"p2","cut":"PrivateChat, nowa sesja"}',
        sessions,
        projects
      )
    ).toEqual({ action: 'new', project: 'p2', cut: 'PrivateChat, nowa sesja', title: null })
    expect(
      parseRouterDecision('{"action":"new","project":"p7","cut":""}', sessions, projects)
    ).toBeNull()
    expect(
      withoutTargetWords(
        'Stwórz nową sesję w PrivateChat, sprawdź pogodę na jutro.',
        'Stwórz nową sesję w PrivateChat'
      )
    ).toBe('Sprawdź pogodę na jutro.')
  })

  it('closes a listed session and sets only a known effort level', () => {
    expect(parseRouterDecision('{"action":"close","session":"s1"}', sessions)).toEqual({
      action: 'close',
      session: 's1'
    })
    expect(
      parseRouterDecision('{"action":"effort","session":"s2","level":"xhigh"}', sessions)
    ).toEqual({ action: 'effort', session: 's2', level: 'xhigh' })
    expect(
      parseRouterDecision('{"action":"effort","session":"s2","level":"turbo"}', sessions)
    ).toBeNull()
  })

  it('reads the commands for one chat and the status of all', () => {
    expect(parseRouterDecision('{"action":"status"}', sessions)).toEqual({ action: 'status' })
    expect(parseRouterDecision('{"action":"read","session":"s1"}', sessions)).toEqual({
      action: 'read',
      session: 's1'
    })
    expect(
      parseRouterDecision('{"action":"approval","session":"s1","answer":"deny"}', sessions)
    ).toEqual({
      action: 'approval',
      session: 's1',
      answer: 'deny'
    })
    expect(parseRouterDecision('{"action":"approval","session":"s1"}', sessions)).toEqual({
      action: 'approval',
      session: 's1',
      answer: null
    })
    expect(
      parseRouterDecision('{"action":"command","session":"s2","command":"/wait-what"}', sessions)
    ).toEqual({
      action: 'command',
      session: 's2',
      command: 'wait-what'
    })
    expect(
      parseRouterDecision('{"action":"command","session":"s2","command":"rm -rf"}', sessions)
    ).toBeNull()
    expect(
      parseRouterDecision('{"action":"model","session":"s2","model":"opus"}', sessions)
    ).toEqual({
      action: 'model',
      session: 's2',
      model: 'opus'
    })
  })

  it('gives a new session the title the owner said', () => {
    expect(
      parseRouterDecision(
        '{"action":"new","project":"p1","cut":"","title":" Pogoda "}',
        sessions,
        new Set(['p1'])
      )
    ).toEqual({ action: 'new', project: 'p1', cut: '', title: 'Pogoda' })
  })

  it('refuses a session the phone did not list and an empty question', () => {
    expect(parseRouterDecision('{"action":"send","session":"s9","cut":""}', sessions)).toBeNull()
    expect(parseRouterDecision('{"action":"ask","question":" "}', sessions)).toBeNull()
    expect(parseRouterDecision('Wysłałem do Garmina.', sessions)).toBeNull()
  })
})

describe('withoutTargetWords', () => {
  it('drops naming words at the start or the end', () => {
    expect(withoutTargetWords('Garmin, dodaj przycisk pauzy.', 'Garmin')).toBe(
      'Dodaj przycisk pauzy.'
    )
    expect(
      withoutTargetWords('dodaj przycisk pauzy, to do sesji o zegarku.', 'to do sesji o zegarku')
    ).toBe('Dodaj przycisk pauzy')
    expect(withoutTargetWords('Garmin.', 'Garmin')).toBe('')
  })

  it('keeps the words whole when the cut is elsewhere or inside a word', () => {
    expect(withoutTargetWords('dodaj do Garmina przycisk', 'do Garmina')).toBe(
      'dodaj do Garmina przycisk'
    )
    expect(withoutTargetWords('Garminowi dodaj przycisk', 'Garmin')).toBe(
      'Garminowi dodaj przycisk'
    )
  })
})
