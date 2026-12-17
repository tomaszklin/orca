// YouTrack for Orca: the panel lists issues by a YouTrack query, and Start agent launches an agent
// on the picked issue in the focused workspace (no new branch or worktree: Perforce workspaces too).

const PAGE = 50
const TIMEOUT_MS = 30_000
const DESCRIPTION_MAX = 20_000
const BASE_FIELDS = 'idReadable,summary,updated,resolved'
const FIELD_COLOR = 'color(id,background,foreground)'
const FIELD_VALUE = `$type,name,value(name,fullName,login,isResolved,${FIELD_COLOR})`
const ISSUE_FIELDS = `${BASE_FIELDS},customFields(${FIELD_VALUE})`
const DETAIL_FIELDS = `${BASE_FIELDS},id,project(shortName),description,customFields(${FIELD_VALUE},id,possibleEvents(id,presentation),projectCustomField(bundle(values(id,name,archived,${FIELD_COLOR})))),${parentFields(5)}`
const LIST_FIELDS = `${ISSUE_FIELDS},${parentFields(5, ISSUE_FIELDS)}`

let orca

function fail(message, code = 'action_failed') {
  return Object.assign(new Error(message), { code })
}

/** The site root from what the person pasted: a bare host, the site, or a link inside it. */
export function siteUrl(input) {
  const text = `${input ?? ''}`.trim()
  if (!text) {
    throw fail('Enter your YouTrack address.', 'invalid_params')
  }
  let url
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`)
  } catch {
    throw fail(`${text} is not a web address.`, 'invalid_params')
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw fail('The YouTrack address must start with https://.', 'invalid_params')
  }
  const path = url.pathname
    .replace(/\/(issue|issues|agiles|dashboard|projects|admin|api|users|articles)(\/.*)?$/i, '')
    .replace(/\/+$/, '')
  return `${url.origin}${path}`
}

async function connection() {
  const settings = await orca.settings.get()
  const token = (await orca.secrets.get('token')) ?? ''
  let site = null
  try {
    site = settings.url ? siteUrl(settings.url) : null
  } catch {
    // A malformed address reads as not connected; the connect form shows it.
  }
  return { site, token, settings }
}

async function yt(site, token, path, params, signal, { method = 'GET', data } = {}) {
  const query = params ? `?${new URLSearchParams(params)}` : ''
  const timeout = AbortSignal.timeout(TIMEOUT_MS)
  let response
  try {
    response = await fetch(`${site}/api/${path}${query}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
        ...(data ? { 'Content-Type': 'application/json' } : {})
      },
      method,
      ...(method !== 'GET' ? { redirect: 'error' } : {}),
      ...(data ? { body: JSON.stringify(data) } : {}),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout
    })
  } catch (error) {
    throw fail(
      timeout.aborted
        ? `${site} did not answer within 30 s.`
        : `Cannot reach ${site}: ${error.cause?.message ?? error.message}`,
      'unavailable'
    )
  }
  const text = await response.text()
  let body = null
  try {
    body = text ? JSON.parse(text) : null
  } catch {
    // Not JSON: a web page, so this is not YouTrack's REST API.
  }
  if (response.status === 401) {
    throw fail(
      'YouTrack refused the token. Create a permanent token with the YouTrack scope and connect again.'
    )
  }
  if (!response.ok && body) {
    const detail = body.error_description ?? body.error ?? ''
    throw Object.assign(fail(`YouTrack ${response.status}${detail ? `: ${detail}` : ''}`), {
      status: response.status
    })
  }
  if (!response.ok || (text && !body)) {
    throw fail(`No YouTrack at ${site} (HTTP ${response.status}). Check the address.`)
  }
  return body
}

function valueName(value) {
  if (Array.isArray(value)) {
    return value.map(valueName).filter(Boolean).join(', ') || null
  }
  return value?.fullName ?? value?.name ?? value?.login ?? null
}

const REVIEW_SITE = 'https://nextepisode.youtrack.cloud'

function awaitingVerification(site, id, state) {
  return (
    site === REVIEW_SITE &&
    (id.startsWith('DIV-') || id.startsWith('DIVX-')) &&
    /^to\s+ver[yi]f(?:y|ie)$/i.test(state?.trim() ?? '')
  )
}

function isReviewer(issue, login) {
  return issue.customFields?.some(
    ({ name, value }) =>
      /^reviewers?$/i.test(name) && [value].flat().some((user) => user?.login === login)
  )
}

function fieldColor(value) {
  const color = value?.color
  // YouTrack's unassigned style still returns a white background and dark text.
  if (color?.id === '0' || color?.id === 0) {
    return null
  }
  for (const candidate of [color?.background, color?.foreground]) {
    if (typeof candidate === 'string' && /^#?[a-f0-9]{3}$/i.test(candidate)) {
      return `#${candidate.slice(-3).replace(/./g, '$&$&')}`
    }
    if (typeof candidate === 'string' && /^#?[a-f0-9]{6}$/i.test(candidate)) {
      return candidate.startsWith('#') ? candidate : `#${candidate}`
    }
  }
  return null
}

function extraFields(fields, primary) {
  return fields.flatMap((field) => {
    if (
      !field.name ||
      primary.includes(field) ||
      !/(Enum|State|StateMachine|User|Version|Build|Owned)IssueCustomField$/.test(field.$type)
    ) {
      return []
    }
    const values = [field.value].flat().flatMap((value) => {
      const label = valueName(value)
      return label ? [{ label, color: fieldColor(value) }] : []
    })
    return [{ name: field.name, colorable: !field.$type.endsWith('UserIssueCustomField'), values }]
  })
}

function parentFields(depth, fields = 'idReadable,summary,customFields(name,value(name))') {
  const next = depth > 1 ? `,${parentFields(depth - 1, fields)}` : ''
  return `parent(issues(${fields}${next}))`
}

function ancestorRows(site, sources, rows) {
  const visible = new Map(rows.map((row) => [row.id, row]))
  const result = new Map()
  for (const source of sources) {
    const row = visible.get(source.idReadable)
    if (!row) {
      continue
    }
    let node = source
    while (node && node.idReadable !== row.epic?.id) {
      node = node.parent?.issues?.[0]
      if (!node?.idReadable || result.has(node.idReadable) || visible.has(node.idReadable)) {
        break
      }
      result.set(node.idReadable, toIssue(site, node))
    }
  }
  return Array.from(result.values())
}

function hierarchy(issue) {
  const parents = []
  const seen = new Set()
  for (let current = issue; current; current = current.parent?.issues?.[0]) {
    const id = current.idReadable
    if (!id || seen.has(id)) {
      break
    }
    seen.add(id)
    const ref = { id, summary: current.summary || id }
    const type = current.customFields?.find((field) => field.name === 'Type')
    if (valueName(type?.value)?.toLowerCase() === 'epic') {
      return { epic: ref, parents }
    }
    if (current !== issue) {
      parents.unshift(ref)
    }
  }
  return { epic: null, parents }
}

function stateFields(fields) {
  return fields.filter((f) =>
    ['StateIssueCustomField', 'StateMachineIssueCustomField'].includes(f.$type)
  )
}

function stateField(states) {
  return states.find((f) => f.name === 'State') ?? states[0]
}

function toIssue(site, issue) {
  const fields = issue.customFields ?? []
  const named = (name) => fields.find((f) => f.name === name)
  // The state field may be renamed per project; its type stays.
  const states = stateFields(fields)
  const state = stateField(states) ?? named('State')
  const stateName = valueName(state?.value)
  const priority = named('Priority')?.value
  const type = named('Type')?.value
  const assignee = named('Assignee') ?? fields.find((f) => f.$type === 'SingleUserIssueCustomField')
  return {
    id: issue.idReadable,
    ...hierarchy(issue),
    summary: issue.summary ?? '',
    state: stateName,
    assignee: valueName(assignee?.value),
    priority: valueName(priority),
    type: valueName(type),
    stateColor: fieldColor(state?.value),
    priorityColor: fieldColor(priority),
    typeColor: fieldColor(type),
    extraFields: extraFields(fields, [state, named('Priority'), named('Type'), assignee]),
    resolved:
      issue.resolved != null ||
      awaitingVerification(site, issue.idReadable, stateName) ||
      (states.length > 0 && states.every((field) => field.value?.isResolved === true)),
    updated: issue.updated ?? null,
    url: `${site}/issue/${issue.idReadable}`
  }
}

function editableField(fields, key) {
  if (key === 'state') {
    return stateField(stateFields(fields))
  }
  if (key === 'priority') {
    return fields.find((f) => f.name === 'Priority' && f.$type === 'SingleEnumIssueCustomField')
  }
  return null
}

function choices(field) {
  const events = field?.$type === 'StateMachineIssueCustomField'
  const values = events ? field.possibleEvents : field?.projectCustomField?.bundle?.values
  return (values ?? [])
    .filter((v) => !v.archived && v.id && (events ? v.presentation : v.name))
    .map((v) => ({ value: v.id, label: events ? v.presentation : v.name, color: fieldColor(v) }))
}

function isDivx(site, issue) {
  return (
    site === REVIEW_SITE &&
    issue.project?.shortName === 'DIVX' &&
    /^DIVX-\d+$/.test(issue.idReadable)
  )
}

function toDetail(site, issue) {
  const fields = issue.customFields ?? []
  const description = `${issue.description ?? ''}`.trim()
  return {
    ...toIssue(site, issue),
    deleteId: isDivx(site, issue) ? issue.id : null,
    options: {
      state: choices(editableField(fields, 'state')),
      priority: choices(editableField(fields, 'priority'))
    },
    description:
      description.length > DESCRIPTION_MAX
        ? `${description.slice(0, DESCRIPTION_MAX)}\n\n(cut at ${DESCRIPTION_MAX} characters)`
        : description
  }
}

async function readIssue(site, token, id, signal) {
  const path = `issues/${encodeURIComponent(id)}`
  return toDetail(site, await yt(site, token, path, { fields: DETAIL_FIELDS }, signal))
}

async function updateField({ id, key, value, previous }, { signal }) {
  if (typeof id !== 'string' || !/^.+-\d+$/.test(id)) {
    throw fail('Invalid issue ID.', 'invalid_params')
  }
  const { site, token } = await requireConnection()
  const path = `issues/${encodeURIComponent(id)}`
  const params = { fields: DETAIL_FIELDS }
  const current = await yt(site, token, path, params, signal)
  const field = editableField(current.customFields ?? [], key)
  if (
    current.idReadable !== id ||
    !field ||
    !choices(field).some((option) => option.value === value)
  ) {
    throw fail('This choice is no longer available. Reopen the issue.')
  }
  if (valueName(field.value) !== previous) {
    throw fail('This field changed in YouTrack. Reopen the issue before editing.')
  }
  const property = field.$type === 'StateMachineIssueCustomField' ? 'event' : 'value'
  const change = { id: field.id, name: field.name, $type: field.$type, [property]: { id: value } }
  const updated = await yt(site, token, path, params, signal, {
    method: 'POST',
    data: { customFields: [change] }
  })
  return toDetail(site, updated)
}

async function deleteIssue({ id, deleteId, updated }, { signal }) {
  const { site, token } = await requireConnection()
  if (site !== REVIEW_SITE || !/^DIVX-\d+$/.test(id) || !deleteId) {
    throw fail('Only DIVX issues can be deleted.', 'invalid_params')
  }
  const path = `issues/${encodeURIComponent(id)}`
  const current = await yt(
    site,
    token,
    path,
    { fields: 'id,idReadable,updated,project(shortName)' },
    signal
  )
  if (
    !isDivx(site, current) ||
    current.idReadable !== id ||
    current.id !== deleteId ||
    current.updated !== updated
  ) {
    throw fail('The issue changed. Reopen it before deleting.')
  }
  await yt(site, token, path, null, signal, { method: 'DELETE' })
  return { id }
}

async function requireConnection() {
  const at = await connection()
  if (!at.site || !at.token) {
    throw fail('Connect to YouTrack first.', 'invalid_request')
  }
  return at
}

async function status(signal) {
  const { site, token, settings } = await connection()
  if (!site || !token) {
    return { connected: false, url: `${settings.url ?? ''}`, me: null, error: null }
  }
  try {
    const me = await yt(site, token, 'users/me', { fields: 'login,fullName' }, signal)
    return {
      connected: true,
      url: site,
      me: { login: me.login, name: me.fullName || me.login },
      error: null
    }
  } catch (error) {
    return { connected: true, url: site, me: null, error: error.message }
  }
}

async function connect({ url, token }, { signal }) {
  const site = siteUrl(url)
  const secret = `${token ?? ''}`.trim()
  if (!secret) {
    throw fail('Paste a permanent token.', 'invalid_params')
  }
  await yt(site, secret, 'users/me', { fields: 'login' }, signal)
  await orca.secrets.set('token', secret)
  await orca.settings.set('url', site)
  return status(signal)
}

async function reviewCandidates(search) {
  const projects = 'project: DIV, DIVX'
  for (const filter of ['Reviewer: me', 'Reviewers: me', 'State: {To Verify}']) {
    try {
      return await search(`${projects} ${filter}`)
    } catch (error) {
      if (error.status !== 400) {
        throw error
      }
    }
  }
  return search(projects)
}

async function issues({ query, skip = 0, login }, { signal }) {
  const { site, token } = await requireConnection()
  const text = `${query ?? ''}`.trim()
  const assignedToMe = text === 'for: me #Unresolved'
  const includeReviews = site === REVIEW_SITE && assignedToMe && login
  const unresolvedOnly = /(^|\s)#unresolved(?=\s|$)/i.test(text) && !/\bor\b|[()"]/i.test(text)
  let offset = skip
  const search = (filter) => {
    const sorted = /\bsort by\s*:/i.test(filter) ? filter : `${filter} sort by: updated desc`.trim()
    return yt(
      site,
      token,
      'issues',
      {
        query: sorted,
        fields: LIST_FIELDS,
        $skip: String(offset),
        $top: String(PAGE + 1)
      },
      signal
    )
  }
  while (true) {
    let reviewError
    const [list, candidates] = await Promise.all([
      search(text),
      includeReviews
        ? reviewCandidates(search).catch((error) => {
            reviewError = error.message
            return []
          })
        : []
    ])
    const rows = list
      .slice(0, PAGE)
      .map((issue) => toIssue(site, issue))
      .filter((row) => !unresolvedOnly || !row.resolved)
      .filter((row) => !assignedToMe || !/^on[\s-]*hold$/i.test(row.state?.trim() ?? ''))
    for (const issue of candidates.slice(0, PAGE)) {
      const row = toIssue(site, issue)
      if (awaitingVerification(site, row.id, row.state) && isReviewer(issue, login)) {
        rows.push(row)
      }
    }
    if (includeReviews) {
      rows.sort((a, b) => b.updated - a.updated)
    }
    offset += PAGE
    const hasMore = Math.max(list.length, candidates.length) > PAGE
    if (rows.length === 0 && hasMore && !reviewError && offset - skip < PAGE * 4) {
      continue
    }
    return {
      issues: rows,
      ancestors: ancestorRows(site, [...list, ...candidates], rows),
      nextSkip: hasMore ? offset : null,
      ...(reviewError ? { reviewError } : {})
    }
  }
}

async function issue({ id }, { signal }) {
  const { site, token } = await requireConnection()
  return readIssue(site, token, id, signal)
}

function projectKey(id) {
  const project = typeof id === 'string' && /^([\p{L}\p{N}_-]+)-\d+$/u.exec(id)?.[1]
  if (!project) {
    throw fail('Invalid YouTrack issue ID.', 'invalid_params')
  }
  return project
}

function epicProjects(site, id) {
  const project = projectKey(id)
  return site === REVIEW_SITE && ['DIV', 'DIVX'].includes(project) ? ['DIV', 'DIVX'] : [project]
}

async function epics({ id }, { signal }) {
  const { site, token } = await requireConnection()
  const projects = epicProjects(site, id)
  const list = await yt(
    site,
    token,
    'issues',
    {
      query: `project: ${projects.join(', ')} Type: Epic`,
      fields: 'idReadable,summary',
      $top: '500'
    },
    signal
  )
  return list
    .map((item) => ({ id: item.idReadable, summary: item.summary ?? '' }))
    .sort((a, b) => a.summary.localeCompare(b.summary) || a.id.localeCompare(b.id))
}

async function moveToEpic({ id, epicId, parentId, updated }, { signal }) {
  const { site, token } = await requireConnection()
  if (id === epicId || !epicProjects(site, id).includes(projectKey(epicId))) {
    throw fail('Invalid target epic.', 'invalid_params')
  }
  const [current, target] = await Promise.all([
    readIssue(site, token, id, signal),
    yt(
      site,
      token,
      `issues/${encodeURIComponent(epicId)}`,
      { fields: 'idReadable,customFields(name,value(name))' },
      signal
    )
  ])
  const parent = current.parents.at(-1) ?? current.epic
  if (current.id !== id || current.updated !== updated || (parent?.id ?? null) !== parentId) {
    throw fail('The issue changed. Reopen it before moving.')
  }
  if (
    current.epic?.id === id ||
    current.epic?.id === epicId ||
    hierarchy(target).epic?.id !== epicId
  ) {
    throw fail('Choose a different epic.')
  }
  await yt(site, token, 'commands', null, signal, {
    method: 'POST',
    data: { query: `subtask of ${epicId}`, issues: [{ idReadable: id }] }
  })
  const result = await readIssue(site, token, id, signal)
  if (result.epic?.id !== epicId || result.parents.length) {
    throw fail('YouTrack did not confirm the new parent. Refresh the list.')
  }
  return result
}

async function activeWorkspaceId(target) {
  // Only the worker gets path-based IDs for workspaces such as Perforce.
  const active = await orca.host.call('workspace.readContext', {})
  if (!active?.workspaceId) {
    throw fail('Open a workspace first: the agent starts there.', 'invalid_params')
  }
  if (
    target.workspaceId
      ? target.workspaceId !== active.workspaceId
      : target.displayName !== active.displayName || target.branch !== active.branch
  ) {
    throw fail('The active workspace changed. Check the target and try again.')
  }
  return active.workspaceId
}

async function start({ id, target }) {
  if (!orca.host.has('agent.launchChat')) {
    throw fail('Update OrcaNext to start an agent in chat.')
  }
  projectKey(id)
  const { settings } = await requireConnection()
  const workspaceId = await activeWorkspaceId(target)
  return orca.host.call('agent.launchChat', {
    workspaceId,
    agent: `${settings.agent ?? ''}`.trim() || 'claude',
    prompt: `/resolve-youtrack ${id}`
  })
}

export default function activate(api) {
  orca = api
  orca.panels.handle('youtrack.state', (_, { signal }) => status(signal))
  orca.panels.handle('youtrack.connect', connect)
  orca.panels.handle('youtrack.disconnect', async (_, { signal }) => {
    await orca.secrets.delete('token')
    return status(signal)
  })
  orca.panels.handle('youtrack.issues', issues)
  orca.panels.handle('youtrack.issue', issue)
  orca.panels.handle('youtrack.epics', epics)
  orca.panels.handle('youtrack.moveToEpic', moveToEpic)
  orca.panels.handle('youtrack.updateField', updateField)
  orca.panels.handle('youtrack.delete', deleteIssue)
  orca.panels.handle('youtrack.start', start)
}
