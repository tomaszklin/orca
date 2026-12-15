import AsyncStorage from '@react-native-async-storage/async-storage'
import { useSyncExternalStore } from 'react'
import { AUTO_READ_PAUSED_KEY } from '../storage/speech-preferences'
import { setAutoPlay } from './reply-speaker'
import { logSpeechEvent } from './speech-diagnostics'
import { voiceNativeModule } from './voice-native-module'

/**
 * Orca Voice fork: pausing auto-read for now, from the reading notification's button or the Read
 * aloud settings (owner's requests, 2026-10-21 and 2026-10-29). New messages wait in the queue
 * rather than being dropped, and the one being read pauses. It leaves the auto-read setting alone.
 * Saved on the phone, so a restart of Orca keeps it (owner's request, 2026-12-15; until then a
 * restart always resumed it).
 */
let paused = false
// Why: a choice made before the saved one has loaded wins over it.
let chosen = false
const listeners = new Set<() => void>()

export function isAutoReadPaused(): boolean {
  return paused
}

function apply(next: boolean, event: string): void {
  paused = next
  logSpeechEvent(event)
  setAutoPlay(!next)
  voiceNativeModule()?.setAutoReadPaused(next)
  for (const listener of listeners) {
    listener()
  }
}

export function setAutoReadPaused(next: boolean): void {
  chosen = true
  // Saved even when nothing changes here: before the load, the saved value may differ.
  void AsyncStorage.setItem(AUTO_READ_PAUSED_KEY, next ? 'true' : 'false').catch(() => undefined)
  if (next !== paused) {
    apply(next, next ? 'auto-read paused' : 'auto-read resumed')
  }
}

/** Loads the pause saved before the last restart; called once when this module loads. */
export async function restoreAutoReadPaused(): Promise<void> {
  let saved: string | null
  try {
    saved = await AsyncStorage.getItem(AUTO_READ_PAUSED_KEY)
  } catch {
    return
  }
  if (!chosen && saved === 'true' && !paused) {
    apply(true, 'auto-read pause kept from before the restart')
  }
}

void restoreAutoReadPaused()

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useAutoReadPaused(): boolean {
  return useSyncExternalStore(subscribe, () => paused)
}
