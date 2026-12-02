import {
  callAgentSession,
  requestStructuredAgentSessionMutation
} from '../session/native-chat/agent-session/mobile-structured-agent-session-rpc'
import type { RpcClient } from '../transport/rpc/rpc-client-contract'
import { readerLanguage } from './reader-words'
import type { EffortLevel } from './voice-router-decision'

// Orca Voice fork: the router sets a chat's effort or model, as the chat's own pickers do
// (owner, 2026-12-01).

type Outcome = { ok: boolean; said: string }
export type ChatTarget = { title: string; sessionId: string; client: RpcClient }

const READ_TIMEOUT_MS = 10_000

const WORDS = {
  pl: {
    level: {
      low: 'niskie',
      medium: 'średnie',
      high: 'wysokie',
      xhigh: 'bardzo wysokie',
      max: 'maksymalne'
    },
    effortSet: (title: string, level: string) => `Ustawiłem rozumowanie ${level} w sesji ${title}.`,
    modelSet: (title: string, model: string) => `Przełączyłem sesję ${title} na ${model}.`,
    noModel: (title: string, model: string) => `W sesji ${title} nie ma modelu ${model}.`,
    unknown: (title: string) => `Nie wiem, czy sesja ${title} przyjęła zmianę.`,
    refused: (title: string) => `Sesja ${title} nie przyjęła zmiany.`,
    oldHost: 'Zaktualizuj Orkę na komputerze.'
  },
  en: {
    level: { low: 'low', medium: 'medium', high: 'high', xhigh: 'extra high', max: 'max' },
    effortSet: (title: string, level: string) => `Effort in ${title} is now ${level}.`,
    modelSet: (title: string, model: string) => `${title} now runs ${model}.`,
    noModel: (title: string, model: string) => `${title} has no ${model} model.`,
    unknown: (title: string) => `Not sure ${title} took the change.`,
    refused: (title: string) => `${title} refused the change.`,
    oldHost: 'Update Orca on the computer.'
  }
}

const words = () => WORDS[readerLanguage() === 'pl' ? 'pl' : 'en']

async function setOption(chat: ChatTarget, key: string, value: string): Promise<Outcome | null> {
  const said = words()
  const history = await callAgentSession<{ page?: { fence?: number }; fence?: number }>(
    chat.client,
    'agentSession.history',
    { sessionId: chat.sessionId, direction: 'tail', limit: 1 },
    READ_TIMEOUT_MS
  )
  const fence = history.page?.fence ?? history.fence
  if (typeof fence !== 'number') {
    return { ok: false, said: said.oldHost }
  }
  const result = await requestStructuredAgentSessionMutation<unknown>({
    client: chat.client,
    method: 'agentSession.setOption',
    fingerprintMethod: 'agentSession.setOption',
    sessionId: chat.sessionId,
    expectedRuntimeFence: fence,
    fields: { key, value }
  })
  if (result.status === 'accepted') {
    return null
  }
  return {
    ok: false,
    said: result.status === 'unknown' ? said.unknown(chat.title) : said.refused(chat.title)
  }
}

export async function setEffort(chat: ChatTarget, level: EffortLevel): Promise<Outcome> {
  const said = words()
  return (
    (await setOption(chat, 'effort', level)) ?? {
      ok: true,
      said: said.effortSet(chat.title, said.level[level])
    }
  )
}

/** Switches to the chat's own model whose id or name holds the family the owner said. */
export async function setModel(chat: ChatTarget, family: string): Promise<Outcome> {
  const said = words()
  const options = await callAgentSession<{ models?: { id: string; label?: string }[] }>(
    chat.client,
    'agentSession.options',
    { sessionId: chat.sessionId },
    READ_TIMEOUT_MS
  )
  const wanted = family.toLocaleLowerCase()
  const model = (options.models ?? []).find((choice) =>
    `${choice.id} ${choice.label ?? ''}`.toLocaleLowerCase().includes(wanted)
  )
  if (!model) {
    return { ok: false, said: said.noModel(chat.title, family) }
  }
  const name = model.label ?? model.id
  return (
    (await setOption(chat, 'model', model.id)) ?? {
      ok: true,
      said: said.modelSet(chat.title, name)
    }
  )
}
