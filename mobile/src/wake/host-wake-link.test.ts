import { describe, expect, it } from 'vitest'
import { endpointAddress, halWakeUrl } from './host-wake-link'

describe('endpointAddress', () => {
  it('takes the host of a direct endpoint', () => {
    expect(endpointAddress('ws://172.24.212.29:6768')).toBe('172.24.212.29')
    expect(endpointAddress('wss://pc.local/path')).toBe('pc.local')
    expect(endpointAddress('ws://[fe80::1]:6768')).toBe('fe80::1')
  })

  it('has nothing for a missing or schemeless endpoint', () => {
    expect(endpointAddress(undefined)).toBeNull()
    expect(endpointAddress('')).toBeNull()
    expect(endpointAddress('relay-id')).toBeNull()
  })
})

describe('halWakeUrl', () => {
  it('passes the address and both names', () => {
    expect(
      halWakeUrl({ name: 'dom', machineName: 'TOMEK_PC', endpoint: 'ws://172.24.212.29:6768' })
    ).toBe('hal9000://wake?address=172.24.212.29&name=dom&name=TOMEK_PC&back=1')
  })

  it('names a computer once when both names agree, and encodes them', () => {
    expect(halWakeUrl({ name: 'Mój PC', machineName: 'Mój PC' })).toBe(
      'hal9000://wake?name=M%C3%B3j%20PC&back=1'
    )
  })

  it('still asks HAL with no clues at all', () => {
    expect(halWakeUrl({})).toBe('hal9000://wake?back=1')
  })
})
