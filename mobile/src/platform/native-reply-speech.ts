import { speechControlParamsSchema } from '../mobile-web-shell/bridge/bridge-reply-speech-verbs'
import { followReadText } from '../speech/remote-follow'
import { speakReply } from '../speech/reply-speaker'

/** The device side of `native.speech.control`: the page's Read button, spoken by the shell's TTS. */
export async function serveNativeReplySpeechVerb(params: unknown): Promise<{ accepted: boolean }> {
  // The host parsed these against the same schema before dispatching; parsing again types them.
  const { id, markdown } = speechControlParamsSchema.parse(params)
  followReadText(markdown)
  speakReply(id, markdown, 'interrupt')
  return { accepted: true }
}
