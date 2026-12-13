import { describe, expect, it } from 'vitest'
import { GESTURES, GESTURE_COMMANDS, gestureChoices, gestureCommandLabel } from './remote-gestures'

describe('remote gestures', () => {
  it('starts with what the remotes always did', () => {
    expect(gestureChoices(null)).toEqual({
      'puck.click': 'read-last',
      'puck.double': 'next-session',
      'puck.triple': 'previous-session',
      'puck.which': 'say-selected',
      'puck.hold': 'reply-selected',
      'headset.hold': 'reply-router'
    })
  })

  it("keeps the owner's choice and drops what this build does not know", () => {
    const choices = gestureChoices({
      'puck.click': 'stop',
      'puck.double': 'fly-away',
      'headset.hold': 'nothing',
      'watch.pause': 'stop'
    })
    expect(choices['puck.click']).toBe('stop')
    expect(choices['puck.double']).toBe('next-session')
    expect(choices['headset.hold']).toBe('nothing')
    expect(Object.keys(choices)).toEqual(GESTURES.map(({ id }) => id))
  })

  it('names every default among the commands', () => {
    const commands = GESTURE_COMMANDS.map(({ value }) => value)
    for (const gesture of GESTURES) {
      expect(commands).toContain(gesture.default)
    }
    expect(gestureCommandLabel('reply-router')).toBe('Reply, or "Orka …" to the router')
  })
})
