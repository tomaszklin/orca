import { voiceNativeModule } from './voice-native-module'

// Orca Voice fork: a message read aloud makes its session the remotes' current one (owner,
// 2026-11-30), so the Puck, the watch or the headset replies to the session just heard. Called when
// the message starts (from its intro), not when it is queued. RemoteHub.follow leaves routers out.

export function followReadSession(paneKey: string | null | undefined): void {
  if (paneKey) {
    voiceNativeModule()?.selectRemoteSession(paneKey)
  }
}

/** `intro` that also makes `paneKey` the remotes' current session, when the message starts. */
export function followingSession<T>(paneKey: string, intro: () => T): () => T {
  return () => {
    followReadSession(paneKey)
    return intro()
  }
}
