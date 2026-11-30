import { followReadText } from '../speech/remote-follow'
import { speakReply } from '../speech/reply-speaker'

/** Orca Voice fork: reads a chat reply aloud. */
export type ReplySpeech = {
  /** False where nothing can speak, so the Read button is not drawn at all. */
  canSpeak: boolean
  speak: (id: string, markdown: string) => void
}

const shellSpeech: ReplySpeech = {
  canSpeak: true,
  speak: (id, markdown) => {
    // The remotes then reply to the session of the message read (owner, 2026-11-30).
    followReadText(markdown)
    speakReply(id, markdown, 'interrupt')
  }
}

/** Native side: the shell's own TTS, directly. The page sibling goes through the bridge. */
export function useReplySpeech(): ReplySpeech {
  return shellSpeech
}
