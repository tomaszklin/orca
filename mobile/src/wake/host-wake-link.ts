// Orca fork: wake a sleeping computer through the HAL 9000 app (the owner's home app), which sends
// the magic packet itself on the home Wi-Fi and asks Home Assistant to do it from anywhere else.
// Orca only opens HAL's wake link; HAL picks its computer by address or name and returns here.

export const HAL_WAKE_URL = 'hal9000://wake'

export type HostWakeTarget = {
  /** The name this phone shows for the computer ("dom"). */
  name?: string | null
  /** The name the desktop reports for itself ("TOMEK_PC"). */
  machineName?: string | null
  /** The direct endpoint Orca dials, e.g. ws://172.24.212.29:6768; relays have no address HAL knows. */
  endpoint?: string | null
}

/** The bare host of an endpoint URL, or null when it has none (e.g. a relay id). */
export function endpointAddress(endpoint: string | null | undefined): string | null {
  if (!endpoint) {
    return null
  }
  const match = /^[a-z][a-z0-9+.-]*:\/\/(\[[^\]]+\]|[^/:?#]+)/i.exec(endpoint.trim())
  return match ? match[1].replace(/^\[|\]$/g, '') : null
}

/** HAL's wake link: every clue it may match its computer by; back=1 sends HAL back to Orca once sent. */
export function halWakeUrl(target: HostWakeTarget): string {
  const params: string[] = []
  const add = (key: string, value: string | null | undefined) => {
    const v = value?.trim()
    if (v) {
      params.push(`${key}=${encodeURIComponent(v)}`)
    }
  }
  add('address', endpointAddress(target.endpoint))
  add('name', target.name)
  if (target.machineName?.trim() !== target.name?.trim()) {
    add('name', target.machineName)
  }
  params.push('back=1')
  return `${HAL_WAKE_URL}?${params.join('&')}`
}
