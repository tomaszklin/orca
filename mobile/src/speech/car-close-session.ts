import type { HostClient } from './car-sessions'
import { readerLanguage } from './reader-words'
import { logSpeechEvent } from './speech-diagnostics'
import { voiceNativeModule } from './voice-native-module'
import { isRouterPane } from './voice-router'
import { closeSession } from './voice-router-session-actions'

// Orca Voice fork: "Orka zamknij sesję" on the car's reply screen closes that chat (owner,
// 2026-12-10). The car finds the words (VoiceCommand.CLOSE); this closes the chat and tells the car
// how it went. The router chat is never closed this way: the owner keeps it out of reach.

/** Closes the chat the car's reply screen was for, and answers the car with what happened. */
export async function closeFromCar(
  hosts: readonly HostClient[],
  requestId: string,
  paneKey: string
): Promise<void> {
  const outcome = isRouterPane(paneKey)
    ? {
        ok: false,
        said: readerLanguage() === 'pl' ? 'Routera nie zamykam.' : "I don't close the router."
      }
    : await closeSession(hosts, paneKey)
  logSpeechEvent(`car close ${outcome.ok ? 'done' : 'not done'}: ${paneKey}`)
  voiceNativeModule()?.closeResult(requestId, outcome.ok, outcome.said)
}
