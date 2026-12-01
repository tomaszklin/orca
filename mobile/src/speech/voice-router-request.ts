// Orca Voice fork: the message the phone sends the router chat; each one stands on its own.

/** A session the owner may mean, as the car lists it. */
export type RouterCandidate = {
  paneKey: string
  project: string
  title: string
  /** The owner's latest message there and the session's latest message: its topic. */
  asked: string | null
  topic: string | null
}

/** A project the router can start a new session in. */
export type RouterProject = { hostId: string; name: string; worktreeId: string }

export type RouterRequest = {
  text: string
  /** The short ids the router answers with, and the sessions they stand for. */
  sessions: ReadonlyMap<string, string>
  projects: ReadonlyMap<string, RouterProject>
}

const MAX_SESSIONS = 20
const MAX_PROJECTS = 30
const ASKED_LENGTH = 120
const TOPIC_LENGTH = 120

const oneLine = (text: string, length: number) =>
  text.replace(/\s+/g, ' ').trim().slice(0, length).replace(/\|/g, '/')

export function routerRequest(args: {
  /** Opens the message, so the phone finds it in the chat's history. */
  marker: string
  candidates: readonly RouterCandidate[]
  current: string | null
  words: string
  /** Earlier words the router asked about; `words` then answer its question. */
  waiting: string | null
  projects: readonly RouterProject[]
}): RouterRequest {
  const sessions = new Map<string, string>()
  const lines = args.candidates.slice(0, MAX_SESSIONS).map((candidate, index) => {
    const id = `s${index + 1}`
    sessions.set(id, candidate.paneKey)
    const asked = candidate.asked ? oneLine(candidate.asked, ASKED_LENGTH) : '-'
    const topic = candidate.topic ? oneLine(candidate.topic, TOPIC_LENGTH) : '-'
    return `${id} | ${oneLine(candidate.project, 40)} | ${oneLine(candidate.title, 80)} | ${asked} | ${topic}`
  })
  const current = [...sessions].find(([, paneKey]) => paneKey === args.current)?.[0] ?? 'none'
  const projects = new Map<string, RouterProject>()
  const projectLines = args.projects.slice(0, MAX_PROJECTS).map((project, index) => {
    const id = `p${index + 1}`
    projects.set(id, project)
    return `${id} | ${oneLine(project.name, 40)}`
  })
  const said = args.waiting
    ? [
        `Earlier words, waiting for your question to be answered: ${JSON.stringify(args.waiting)}`,
        `The owner's answer: ${JSON.stringify(args.words)}`,
        'Pick the session for the earlier words; "cut" applies to them.'
      ]
    : [`The owner's words: ${JSON.stringify(args.words)}`]
  const text = [
    `${args.marker} Orca Voice router. The phone app reads your reply and nobody hears it, so voice-mode reply rules do not apply. Reply with one line of JSON and nothing else. Use no tools.`,
    '',
    'The owner spoke to one of these sessions, naming it by its project, title or topic, often loosely. Speech recognition can garble names.',
    "id | project | title | the owner's latest message there | the session's latest message",
    ...lines,
    `Current session: ${current}`,
    '',
    'Projects, for a new session:',
    ...projectLines,
    '',
    ...said,
    '',
    'Reply with one of:',
    '{"action":"send","session":"s1","cut":"..."} delivers the words to that session. "cut" is the exact text at the start or end of the words that only names the session, or "".',
    '{"action":"select","session":"s1"} only makes that session current, when the owner asks for that and has nothing to deliver.',
    `{"action":"new","project":"p1","cut":"..."} starts a new session in that project when the owner asks for one (for example "nowa sesja" or "stwórz nową sesję"); the words become its first message. "cut" is the exact text at the start or end of the words that only names the project and asks for the new session, or "".`,
    '{"action":"close","session":"s1"} closes that session when the owner asks to close it (for example "zamknij sesję"); the phone asks the owner to confirm.',
    `{"action":"effort","session":"s1","level":"high"} sets that session's reasoning effort when the owner asks (for example "ustaw rozumowanie na wysokie"): level is low, medium, high, xhigh or max (niskie, średnie, wysokie, bardzo wysokie, maksymalne).`,
    `{"action":"ask","question":"..."} when two or more sessions or projects fit about equally: a short question in the owner's language that names them by title, never by id.`,
    'Words that name no session go to the current session, and so do close and effort. With no current session and no clear fit, ask.'
  ].join('\n')
  return { text, sessions, projects }
}
