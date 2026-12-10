import { describe, expect, it, vi } from 'vitest'

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { getItem: vi.fn(async () => null), setItem: vi.fn(async () => undefined) }
}))

const { addSample, byWorkWeek, hostWorkWeek } = await import('./host-work-week')

const HOUR = 60 * 60_000
const DAY = 24 * HOUR

describe('host work week', () => {
  it('counts growth in the last 7 days, a part of a stretch that starts earlier, and a reset', () => {
    const now = 20 * DAY
    addSample('a', { at: now - 10 * DAY, total: 0 })
    // 3 of the 6 days of this stretch are inside the week: 7.5 h of its 15 h.
    addSample('a', { at: now - 4 * DAY, total: 15 * HOUR })
    addSample('a', { at: now - 2 * DAY, total: 17 * HOUR })
    // Reset on the computer: counts again from zero.
    addSample('a', { at: now - DAY, total: HOUR })
    expect(hostWorkWeek('a', now)).toBeCloseTo((7.5 + 2 + 1) * HOUR, -3)
  })

  it('orders by the week, then by latest activity', () => {
    const now = Date.now()
    addSample('busy', { at: now - 3 * DAY, total: 0 })
    addSample('busy', { at: now - HOUR, total: 5 * HOUR })
    addSample('quiet', { at: now - 3 * DAY, total: 0 })
    addSample('quiet', { at: now - HOUR, total: HOUR })
    const hosts = [{ hostId: 'new' }, { hostId: 'quiet' }, { hostId: 'fresh' }, { hostId: 'busy' }]
    const active = (hostId: string) => (hostId === 'fresh' ? 2 : 1)
    expect(byWorkWeek(hosts, active).map(({ hostId }) => hostId)).toEqual([
      'busy',
      'quiet',
      'fresh',
      'new'
    ])
  })
})
