import { beforeEach, describe, expect, it, vi } from 'vitest'

const selectRemoteSession = vi.fn()
vi.mock('./voice-native-module', () => ({ voiceNativeModule: () => ({ selectRemoteSession }) }))

const { followReadSession } = await import('./remote-follow')

describe('followReadSession', () => {
  beforeEach(() => selectRemoteSession.mockClear())

  it("makes the session of the message read the remotes' current one", () => {
    followReadSession('local:structured:abc:1')
    expect(selectRemoteSession).toHaveBeenCalledWith('local:structured:abc:1')
  })

  it('leaves the selection alone without a session', () => {
    followReadSession(null)
    followReadSession('')
    expect(selectRemoteSession).not.toHaveBeenCalled()
  })
})
