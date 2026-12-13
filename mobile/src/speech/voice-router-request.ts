// Orca Voice fork: the message the phone sends the router chat; each one stands on its own.

/** A session the owner may mean, as the car lists it. */
export type RouterCandidate = {
  paneKey: string
  /** The name of the computer it runs on, as the phone calls it. */
  computer: string | null
  project: string
  title: string
  /** working, blocked (waits for a permission), waiting (for the owner) or done. */
  state: string | null
  /** The owner's latest message there and the session's latest message: its topic. */
  asked: string | null
  topic: string | null
}

/** A project the router can start a new session in. */
export type RouterProject = {
  hostId: string
  name: string
  worktreeId: string
  /** The name of the computer it is on, as the phone calls it. */
  computer: string | null
}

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
  /** A message said after the command's closing "Orka": the phone delivers it as it is. */
  hasMessage?: boolean
  projects: readonly RouterProject[]
}): RouterRequest {
  const sessions = new Map<string, string>()
  const lines = args.candidates.slice(0, MAX_SESSIONS).map((candidate, index) => {
    const id = `s${index + 1}`
    sessions.set(id, candidate.paneKey)
    const asked = candidate.asked ? oneLine(candidate.asked, ASKED_LENGTH) : '-'
    const topic = candidate.topic ? oneLine(candidate.topic, TOPIC_LENGTH) : '-'
    const state = candidate.state ?? '-'
    const computer = candidate.computer ? oneLine(candidate.computer, 30) : '-'
    return `${id} | ${computer} | ${oneLine(candidate.project, 40)} | ${oneLine(candidate.title, 80)} | ${state} | ${asked} | ${topic}`
  })
  const current = [...sessions].find(([, paneKey]) => paneKey === args.current)?.[0] ?? 'none'
  const projects = new Map<string, RouterProject>()
  const projectLines = args.projects.slice(0, MAX_PROJECTS).map((project, index) => {
    const id = `p${index + 1}`
    projects.set(id, project)
    const computer = project.computer ? oneLine(project.computer, 30) : '-'
    return `${id} | ${computer} | ${oneLine(project.name, 40)}`
  })
  const said = args.waiting
    ? [
        `Earlier words, waiting for your question to be answered: ${JSON.stringify(args.waiting)}`,
        `The owner's answer: ${JSON.stringify(args.words)}`,
        'Pick the session for the earlier words; "cut" applies to them.'
      ]
    : [`The owner's words: ${JSON.stringify(args.words)}`]
  // The message itself stays out: the command alone says where it goes (owner, 2026-12-13).
  const message = args.hasMessage
    ? [
        'A separate message for the session follows these words. The phone delivers it unchanged after your decision, so pick its session or new session from the words alone and give "cut":"".'
      ]
    : []
  const text = [
    `${args.marker} Orca Voice router. The phone app reads your reply and nobody hears it, so voice-mode reply rules do not apply. Reply with one line of JSON and nothing else. Use no tools.`,
    'You only route: never answer, comment on or work on what the owner says. A question or a task in the words belongs to the session they go to.',
    '',
    'The owner spoke to one of these sessions, naming it by its project, title or topic, often loosely. Speech recognition can garble names.',
    // Two computers may have a project of the same name (owner, 2026-12-13).
    'The sessions and projects run on several computers. When a name fits on more than one computer, the computer the owner names decides; if the owner names none, pick the one on the same computer as the current session (whatever its project), and ask which computer only when that computer has none of them.',
    "id | computer | project | title | state | the owner's latest message there | the session's latest message",
    ...lines,
    `Current session: ${current}`,
    '',
    'Projects, for a new session (id | computer | project):',
    ...projectLines,
    '',
    ...said,
    ...message,
    '',
    'Reply with one of:',
    '{"action":"send","session":"s1","cut":"..."} delivers the words to that session. "cut" is the exact text at the start or end of the words that only names the session, or "".',
    '{"action":"select","session":"s1"} only makes that session current, when the owner asks for that and has nothing to deliver.',
    `{"action":"new","project":"p1","cut":"...","title":"..."} starts a new session in that project when the owner asks for one (for example "nowa sesja" or "stwórz nową sesję"); the words become its first message. "title" is the name the owner gives the new session (for example "o tytule Pogoda", "nazwij ją Pogoda"); leave it out when none is given. "cut" is the exact text at the start or end of the words that only names the project, asks for the new session and gives its title, or "".`,
    '{"action":"close","session":"s1"} closes that session when the owner asks to close it (for example "zamknij sesję"); the phone asks the owner to confirm.',
    `{"action":"effort","session":"s1","level":"high"} sets that session's reasoning effort when the owner asks (for example "ustaw rozumowanie na wysokie"): level is low, medium, high, xhigh or max (niskie, średnie, wysokie, bardzo wysokie, maksymalne).`,
    '{"action":"status"} when the owner asks what the sessions are doing (for example "co się dzieje?", "podsumuj sesje").',
    '{"action":"read","session":"s1"} reads that session’s latest message aloud (for example "co odpisał Garmin?", "przeczytaj ostatnią odpowiedź").',
    '{"action":"approval","session":"s1","answer":"allow"} answers a session that waits for the owner’s permission (state blocked): "allow" for "zatwierdź", "deny" for "odrzuć", and no answer when the owner only asks what it wants. The phone reads the request and asks before it allows anything.',
    '{"action":"stop","session":"s1"} stops that session’s current work (for example "zatrzymaj Garmina").',
    '{"action":"model","session":"s1","model":"opus"} switches that session’s model; model is the family the owner names: opus, sonnet, haiku or fable.',
    '{"action":"command","session":"s1","command":"wait-what"} runs a skill or slash command in that session. wait-what is for "zaraz, co?", "nie rozumiem", "wytłumacz prościej" and garbled "łejt łot"; for another skill the owner names, give its name in lowercase with dashes.',
    `{"action":"ask","question":"..."} when two or more sessions or projects fit about equally: a short question in the owner's language that names them by title, never by id.`,
    'Words that name no session go to the current session, and so do read, approval, stop, model, command, close and effort. With no current session and no clear fit, ask.'
  ].join('\n')
  return { text, sessions, projects }
}
