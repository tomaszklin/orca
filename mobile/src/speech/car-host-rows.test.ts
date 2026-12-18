import { describe, expect, it } from 'vitest'
import { createHostRowsKeeper, HOST_ROWS_KEPT_MS } from './car-host-rows'

describe('createHostRowsKeeper', () => {
  it('keeps a host that briefly stopped answering on the list', () => {
    const keeper = createHostRowsKeeper<string>()
    expect(
      keeper.rows(
        ['home', 'office'],
        new Map([
          ['home', ['blendspace']],
          ['office', ['mail']]
        ]),
        0
      )
    ).toEqual(['blendspace', 'mail'])
    // The office's read failed, then it was not connected at all.
    expect(
      keeper.rows(
        ['home', 'office'],
        new Map([
          ['home', ['blendspace']],
          ['office', null]
        ]),
        1_000
      )
    ).toEqual(['blendspace', 'mail'])
    expect(keeper.rows(['home', 'office'], new Map([['home', ['blendspace']]]), 2_000)).toEqual([
      'blendspace',
      'mail'
    ])
  })

  it('lets a host go once it was away too long, or is no longer known', () => {
    const keeper = createHostRowsKeeper<string>()
    keeper.rows(['home', 'office'], new Map([['office', ['mail']]]), 0)
    expect(keeper.rows(['home', 'office'], new Map(), HOST_ROWS_KEPT_MS + 1)).toEqual([])
    keeper.rows(['office'], new Map([['office', ['mail']]]), 0)
    expect(keeper.rows(['home'], new Map(), 1)).toEqual([])
  })
})
