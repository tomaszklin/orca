import { defineCheck } from 'orca/testing'

// The check host has no manifest defaults; Orca itself fills them in.
export default defineCheck({
  defaults: {
    settings: {
      greeting: 'Cześć!',
      notes: 'Pierwsza linia\nDruga linia',
      refreshSeconds: 60,
      compact: false,
      tone: 'accent'
    }
  },
  compact: {
    settings: { greeting: 'Hej', notes: '', refreshSeconds: 5, compact: true, tone: 'danger' }
  }
})
