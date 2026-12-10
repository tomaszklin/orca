import AsyncStorage from '@react-native-async-storage/async-storage'
import * as z from 'zod'
import { salvagedOptional } from '../../../src/shared/validation/zod-salvage'
import { bindDeferredRpcOperation, defineRpcOperation } from '../transport/rpc/rpc-operation'
import { rpcResultVariant } from '../transport/rpc/rpc-operation-result-reader'
import type { HostClient } from './car-sessions'

// Orca Voice fork: how much each computer worked in the last 7 days, so the car lists the busiest
// first (owner, 2026-12-10: "where I work the most, for example in a weekly window"; counting
// sessions would not do). The measure is the computer's own agent time (`stats.summary`
// totalAgentTimeMs: the time its agents spent working, added as each turn ends). The phone
// samples it and keeps 8 days of samples, so a week is how much it grew in the last 7 days, also
// over days the phone was away from that computer. A relayed server shows its Mac's total, as
// the Mac answers `stats.summary` itself.

const STORE_KEY = 'orcaVoice.hostWorkSamples.v1'
const SAMPLE_EVERY_MS = 15 * 60_000
// Samples closer than this replace the newest one, so a host keeps about one an hour.
const SAMPLE_SPACING_MS = 60 * 60_000
const WEEK_MS = 7 * 24 * 60 * 60_000
const KEEP_MS = 8 * 24 * 60 * 60_000

type Sample = { at: number; total: number }

const statsRead = bindDeferredRpcOperation(
  defineRpcOperation({
    name: 'stats.car-work-week-or-skip',
    method: 'stats.summary',
    acceptance: 'success-result-or-skip',
    barrier: 'after-caller-barrier',
    read: rpcResultVariant(
      'car-work-week-stats',
      z
        .looseObject({ totalAgentTimeMs: salvagedOptional('totalAgentTimeMs', z.number()) })
        .nullish()
        .catch(undefined)
    )
  })
)

const samples = new Map<string, Sample[]>()
const readAt = new Map<string, number>()
const reading = new Set<string>()
let loadState: 'no' | 'loading' | 'done' = 'no'

const sampleSchema = z.array(z.object({ at: z.number(), total: z.number() }))

function load(changed: () => void): void {
  if (loadState !== 'no') {
    return
  }
  loadState = 'loading'
  void AsyncStorage.getItem(STORE_KEY)
    .then((raw) => {
      const stored = raw ? (JSON.parse(raw) as unknown) : null
      if (stored && typeof stored === 'object') {
        for (const [hostId, list] of Object.entries(stored)) {
          const parsed = sampleSchema.safeParse(list)
          // Samples taken while loading are newer, so they go after the stored ones.
          if (parsed.success) {
            samples.set(hostId, [...parsed.data, ...(samples.get(hostId) ?? [])])
          }
        }
      }
    })
    .catch(() => undefined)
    .finally(() => {
      loadState = 'done'
      changed()
    })
}

function save(): void {
  if (loadState !== 'done') {
    return
  }
  void AsyncStorage.setItem(STORE_KEY, JSON.stringify(Object.fromEntries(samples))).catch(
    () => undefined
  )
}

/** Notes a computer's agent-time total at a moment; exported for tests. */
export function addSample(hostId: string, sample: Sample): void {
  const list = samples.get(hostId) ?? []
  const previous = list[list.length - 2]
  if (previous && sample.at - previous.at < SAMPLE_SPACING_MS) {
    list[list.length - 1] = sample
  } else {
    list.push(sample)
  }
  // Keep the last sample from before the 8 days, as the start of the oldest stretch.
  const firstKept = list.findIndex((kept) => kept.at >= sample.at - KEEP_MS)
  samples.set(hostId, firstKept > 0 ? list.slice(firstKept - 1) : list)
}

/** The agent time (ms) a computer worked in the last 7 days, as far as its samples tell. */
export function hostWorkWeek(hostId: string, now = Date.now()): number {
  const list = samples.get(hostId) ?? []
  const from = now - WEEK_MS
  let work = 0
  for (let index = 1; index < list.length; index++) {
    const before = list[index - 1]
    const after = list[index]
    if (after.at <= from) {
      continue
    }
    // A total that went down was reset on the computer and counts again from zero.
    const grown = after.total >= before.total ? after.total - before.total : after.total
    // A stretch that starts before the week counts with the part inside it.
    const share = before.at >= from ? 1 : (after.at - from) / Math.max(1, after.at - before.at)
    work += grown * share
  }
  return work
}

/** Samples each connected computer's agent time every 15 minutes; `changed` runs when a sample is new. */
export function refreshHostWork(hosts: readonly HostClient[], changed: () => void): void {
  load(changed)
  const now = Date.now()
  for (const { hostId, client } of hosts) {
    if (client.getState() !== 'connected' || reading.has(hostId)) {
      continue
    }
    if (now - (readAt.get(hostId) ?? 0) < SAMPLE_EVERY_MS) {
      continue
    }
    readAt.set(hostId, now)
    reading.add(hostId)
    void statsRead
      .request(client)
      .then((reply) => {
        const summary = statsRead.interpret(reply)
        const total = summary.accepted ? summary.value?.totalAgentTimeMs : undefined
        if (typeof total !== 'number') {
          return
        }
        const before = hostWorkWeek(hostId)
        addSample(hostId, { at: Date.now(), total })
        save()
        if (hostWorkWeek(hostId) !== before) {
          changed()
        }
      })
      .catch(() => undefined)
      .finally(() => reading.delete(hostId))
  }
}

/**
 * Computers by agent time in the last 7 days, most first. Ties (no samples yet, or no work) go by
 * the latest session activity on them, then keep Orca's order.
 */
export function byWorkWeek<T extends { hostId: string }>(
  hosts: readonly T[],
  lastActive: (hostId: string) => number
): T[] {
  const now = Date.now()
  // Minutes, so a few seconds' difference does not reorder the list.
  const work = new Map(
    hosts.map(({ hostId }) => [hostId, Math.floor(hostWorkWeek(hostId, now) / 60_000)])
  )
  return [...hosts].sort(
    (a, b) =>
      (work.get(b.hostId) ?? 0) - (work.get(a.hostId) ?? 0) ||
      lastActive(b.hostId) - lastActive(a.hostId)
  )
}
