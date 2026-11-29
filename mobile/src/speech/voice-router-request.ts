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

export type RouterRequest = {
  text: string
  /** The short ids the router answers with, and the sessions they stand for. */
  sessions: ReadonlyMap<string, string>
}

const MAX_SESSIONS = 20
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
    ...said,
    '',
    'Reply with one of:',
    '{"action":"send","session":"s1","cut":"..."} delivers the words to that session. "cut" is the exact text at the start or end of the words that only names the session, or "".',
    '{"action":"select","session":"s1"} only makes that session current, when the owner asks for that and has nothing to deliver.',
    `{"action":"ask","question":"..."} when two or more sessions fit about equally: a short question in the owner's language that names them by title, never by id.`,
    'Words that name no session go to the current session. With no current session and no clear fit, ask.'
  ].join('\n')
  return { text, sessions }
}
