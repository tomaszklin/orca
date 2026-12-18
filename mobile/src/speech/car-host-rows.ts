// Orca Voice fork: a computer that is briefly unreachable keeps its sessions on the remotes' list.
//
// The phone's Wi-Fi changed every few seconds (log, 2026-12-18), and each change reconnects the
// hosts. A host that was not connected, or whose read failed, dropped out of the list with all its
// sessions, so the headset's words went to the session that replied last instead of the one just
// heard. Its last rows stay listed for a while; a reply to one of them then says the computer is not
// connected, rather than going to another session.

/** How long a host's last rows stay listed after it stopped answering. */
export const HOST_ROWS_KEPT_MS = 2 * 60_000

/**
 * Remembers each host's last rows. `rows(knownHosts, fresh, now)`: `fresh` has the rows of each host
 * read this round (null for a read that failed); a known host without fresh rows lists its last ones
 * until `HOST_ROWS_KEPT_MS` passed. Hosts no longer known are forgotten.
 */
export function createHostRowsKeeper<T>(): {
  rows: (
    knownHosts: readonly string[],
    fresh: ReadonlyMap<string, readonly T[] | null>,
    now: number
  ) => T[]
} {
  const last = new Map<string, { rows: readonly T[]; at: number }>()
  return {
    rows(knownHosts, fresh, now) {
      const known = new Set(knownHosts)
      for (const hostId of last.keys()) {
        if (!known.has(hostId)) {
          last.delete(hostId)
        }
      }
      const listed: T[] = []
      for (const hostId of knownHosts) {
        const read = fresh.get(hostId)
        if (read) {
          last.set(hostId, { rows: read, at: now })
          listed.push(...read)
          continue
        }
        const kept = last.get(hostId)
        if (kept && now - kept.at < HOST_ROWS_KEPT_MS) {
          listed.push(...kept.rows)
        }
      }
      return listed
    }
  }
}
