import { defineCheck } from 'orca/testing'

const changelists = {
  workspaceId: 'w1',
  client: 'demo_ws',
  stream: '//demo/main',
  user: 'demo',
  sync: { have: 1200, latest: 1234 },
  changelists: [
    {
      change: 'default',
      description: '',
      files: [
        { path: 'Config/DefaultGame.ini', action: 'edit', type: 'text', added: 2, removed: 1 }
      ]
    },
    {
      change: '1240',
      description: 'Add a dash ability\n\nWith its cooldown and input.',
      files: [
        { path: 'Source/Demo/DashAbility.cpp', action: 'add', type: 'text', added: 84, removed: 0 },
        { path: 'Source/Demo/Player.cpp', action: 'edit', type: 'text', added: 12, removed: 5 },
        { path: 'Source/Demo/OldDash.cpp', action: 'delete', type: 'text' },
        { path: 'Content/Abilities/GA_Dash.uasset', action: 'edit', type: 'binary+l' }
      ]
    }
  ],
  files: 5,
  error: null,
  refreshedAt: Date.now()
}

export default defineCheck({
  'not perforce': { requests: { 'perforce.state': null } },
  error: {
    requests: {
      'perforce.state': {
        workspaceId: 'w1',
        error: 'Connect to server failed; check $P4PORT.',
        refreshedAt: Date.now()
      }
    }
  },
  changelists: { requests: { 'perforce.state': changelists } }
})
