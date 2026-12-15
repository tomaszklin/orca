import { beforeEach, describe, expect, it, vi } from 'vitest'

const setAutoPlay = vi.fn()
vi.mock('./reply-speaker', () => ({ setAutoPlay }))

const saved = new Map<string, string>()
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn(async (key: string) => saved.get(key) ?? null),
    setItem: vi.fn(async (key: string, value: string) => {
      saved.set(key, value)
    })
  }
}))

const KEY = 'orca:voiceAutoReadPaused'

async function freshModule() {
  vi.resetModules()
  return import('./auto-read-pause')
}

describe('auto-read pause', () => {
  beforeEach(() => {
    saved.clear()
    setAutoPlay.mockClear()
  })

  it('starts resumed and turns the reader auto-play off and on', async () => {
    const { isAutoReadPaused, setAutoReadPaused, restoreAutoReadPaused } = await freshModule()
    await restoreAutoReadPaused()
    expect(isAutoReadPaused()).toBe(false)
    setAutoReadPaused(true)
    expect(isAutoReadPaused()).toBe(true)
    expect(setAutoPlay).toHaveBeenLastCalledWith(false)
    setAutoReadPaused(true)
    expect(setAutoPlay).toHaveBeenCalledTimes(1)
    setAutoReadPaused(false)
    expect(isAutoReadPaused()).toBe(false)
    expect(setAutoPlay).toHaveBeenLastCalledWith(true)
  })

  it('keeps the pause across a restart', async () => {
    const first = await freshModule()
    first.setAutoReadPaused(true)
    expect(saved.get(KEY)).toBe('true')

    const second = await freshModule()
    await second.restoreAutoReadPaused()
    expect(second.isAutoReadPaused()).toBe(true)
    expect(setAutoPlay).toHaveBeenLastCalledWith(false)

    second.setAutoReadPaused(false)
    const third = await freshModule()
    await third.restoreAutoReadPaused()
    expect(third.isAutoReadPaused()).toBe(false)
  })

  it('lets a choice made before the load win', async () => {
    saved.set(KEY, 'true')
    const { isAutoReadPaused, setAutoReadPaused, restoreAutoReadPaused } = await freshModule()
    setAutoReadPaused(false)
    await restoreAutoReadPaused()
    expect(isAutoReadPaused()).toBe(false)
    expect(saved.get(KEY)).toBe('false')
  })
})
