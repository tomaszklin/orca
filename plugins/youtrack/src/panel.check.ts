import { defineCheck } from 'orca/testing'

const connected = {
  connected: true,
  url: 'https://example.youtrack.cloud',
  me: { login: 'demo', name: 'Demo User' },
  error: null
}
const issue = (id: string, summary: string, state: string, assignee: string | null) => ({
  id,
  summary,
  epic: null,
  parents: [],
  state,
  assignee,
  priority: 'Normal',
  type: 'Task',
  typeColor: '#357acf',
  priorityColor: '#37ab87',
  stateColor: null,
  extraFields: [
    { name: 'Team', colorable: true, values: [{ label: 'Design', color: '#068287' }] },
    { name: 'Reviewer', colorable: false, values: [{ label: 'Demo Reviewer', color: null }] }
  ],
  resolved: false,
  updated: Date.now(),
  personal: false,
  url: `https://example.youtrack.cloud/issue/${id}`
})
const page = {
  ancestors: [
    { ...issue('DEMO-1', 'Player', 'Open', null), type: 'Epic' },
    { ...issue('DEMO-2', 'Tutorial', 'Open', null), type: 'Epic' }
  ],
  issues: [
    {
      ...issue('DEMO-12', 'Dash ability with a cooldown', 'In Progress', 'Demo User'),
      epic: { id: 'DEMO-1', summary: 'Player' }
    },
    {
      ...issue('DEMO-9', 'Main menu freezes after a lost connection', 'Blocked', null),
      type: 'Bug',
      typeColor: '#dd5767',
      priorityColor: '#eda92c',
      priority: 'Major'
    },
    {
      ...issue('DEMO-4', 'Save slots for the tutorial', 'To Verify', 'Demo User'),
      epic: { id: 'DEMO-2', summary: 'Tutorial' }
    },
    {
      ...issue('DEMOX-15', 'Adjust jump height', 'Open', 'Demo User'),
      personal: true,
      parents: [{ id: 'DEMO-12', summary: 'Dash ability with a cooldown' }],
      epic: { id: 'DEMO-1', summary: 'Player' }
    }
  ],
  nextSkip: 4
}

export default defineCheck({
  'not connected': {
    requests: {
      'youtrack.state': { connected: false, url: '', me: null, error: null }
    }
  },
  issues: {
    requests: {
      'youtrack.state': connected,
      'youtrack.issues': page
    }
  },
  'token refused': {
    requests: {
      'youtrack.state': {
        ...connected,
        me: null,
        error:
          'YouTrack refused the token. Create a permanent token with the YouTrack scope and connect again.'
      }
    }
  }
})
