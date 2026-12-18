/**
 * Orca Voice fork: the Android module in `modules/orca-voice-background` — the background reading
 * service and the navigation-voiced TTS. Null on other platforms, in tests, and in a build that
 * does not carry the module.
 */
export type NativeVoice = {
  name: string
  /** BCP 47, e.g. `pl-PL`. */
  language: string
  needsInternet: boolean
  installed: boolean
}

export type NativeVoiceList = {
  voices: NativeVoice[]
  defaultVoice: string | null
  /** What the engine reads in when no voice is chosen. */
  language: string
}

/** `rate` 1 = normal; null rate or voice = the phone's text-to-speech setting. */
export type SpeechOptions = { rate: number | null; voice: string | null }

export type ReaderState = 'idle' | 'reading' | 'paused' | 'stopped'

/** `ReadAloudControls` in the module. */
export type ReaderControl =
  | 'stop'
  | 'previous'
  | 'pause'
  | 'play'
  | 'next'
  | 'autoReadOff'
  | 'autoReadOn'

/** `progress` carries `percent`; `failed` and `installFailed` (after the download) a `message`. */
export type UpdateDownloadEvent = {
  event: 'progress' | 'done' | 'failed' | 'installFailed'
  percent: number | null
  message: string | null
}

export type VoiceNativeModule = {
  start(tickMs: number): boolean
  stop(): boolean
  isRunning(): boolean
  /** `language`: primary subtag of a voice to read this one in; null for the reading voice. */
  speak(id: string, text: string, language: string | null): boolean
  /**
   * The phone's guess at each text's language (Android 10+), null where it has none. Synchronous:
   * one call per message, before it is read.
   */
  detectLanguages(texts: string[]): ({ language: string; confidence: number } | null)[]
  /** Plays the two-note chime as one utterance, with the speech's audio attributes and focus. */
  chime(id: string): boolean
  stopSpeech(): void
  /** Where the word being read in utterance `id` starts; 0 when the engine reports no words. */
  spokenOffset(id: string): number
  /**
   * `phoneRate`: the rate the phone's text-to-speech settings give, 1 = normal. `language`: BCP 47
   * tag of the voice the reader last read with, null before its engine first started.
   */
  getSpeechOptions():
    | (SpeechOptions & { phoneRate: number; language: string | null; recordable: boolean })
    | null
  /** Speech as media audio, so a screen recording captures it; navigation audio otherwise. */
  setRecordable(on: boolean): boolean
  setSpeechOptions(rate: number | null, voice: string | null): boolean
  /** Null when the engine did not start. */
  getVoices(): Promise<NativeVoiceList | null>
  /** The phone's text-to-speech settings: engine, more voices to download. */
  openTtsSettings(): boolean
  /** What the notification's title and auto-read button show. */
  setAutoReadPaused(paused: boolean): void
  /**
   * The reader's state: picks the notification's buttons and text (`status`), and holds the
   * headset and steering-wheel buttons while not idle; `title` is what a car's display shows.
   * `outsideQueue`: the Read button's message, whose Pause shows even while auto-read is paused.
   */
  setReaderState(
    state: ReaderState,
    title: string | null,
    status: string | null,
    canRepeat: boolean,
    canPrevious: boolean,
    canNext: boolean,
    outsideQueue: boolean,
    /** Messages waiting to be read, also when the reader is idle (the car's Reading tab). */
    waiting: number
  ): void
  /** Whether sound goes to headphones, a car or the like rather than the phone's own speaker. */
  isPrivateOutput(): boolean
  /** Starts downloading an update, reported by `onUpdateDownload`; false when it could not start. */
  installUpdate(url: string): boolean
  /**
   * Installs the downloaded update through Shizuku; false when the download is gone. Without
   * Shizuku it installs nothing and reports `installFailed` (owner, 2026-12-09).
   */
  openUpdateInstaller(): boolean
  /** The address of the update downloaded in full and waiting to install, or null. */
  downloadedUpdateUrl(): string | null
  /** Whether Shizuku runs, the only way Orca installs its updates. */
  canInstallUpdates(): boolean
  /** Opens the Shizuku app so the owner can start it; false when it did not open. */
  openInstallPermission(): boolean
  /** What Orca's Android Auto screens show, as JSON (`car-agents.ts`). */
  setSessions(json: string): void
  /** A session's messages for the car, newest first, as JSON (`car-agents.ts`). */
  setCarHistory(paneKey: string, json: string): void
  /** How a reply spoken in the car went; the car shows `message`, and says it for a router chat. */
  replyResult(requestId: string, ok: boolean, message: string): void
  /** How closing a chat went; the car shows and says `message`. */
  closeResult(requestId: string, ok: boolean, message: string): void
  /** A wait that also ends off screen, where JS timers stop. */
  sleep(ms: number): Promise<void>
  /** A new chat from the car: its pane key for the car's reply screen, or why it failed. */
  newSessionResult(requestId: string, ok: boolean, value: string): void
  /** Whether Orca's screen is open in Android Auto; `onCarSession` reports changes. */
  isCarSessionActive(): boolean
  /** Whether Android Auto lists Orca as a media player too, besides the full screen. */
  /** The remotes' log (Puck, watch, headset, voice): its last `lines` lines, oldest first. */
  readRemoteLog(lines: number): string[]
  clearRemoteLog(): void
  /** Test mode: presses on the remotes are only logged. Off again when Orca restarts. */
  setRemoteTest(on: boolean): void
  isRemoteTest(): boolean
  /** Which command each remote gesture runs: `{ 'puck.click': 'read-last', … }` (RemoteGestures.kt). */
  getRemoteGestures(): Record<string, string>
  /** False for a gesture or a command this build does not know. */
  setRemoteGesture(gesture: string, command: string): boolean
  /** The remotes' current session (RemoteHub.follow): a message sent to it (`show`) or read from it. */
  selectRemoteSession(paneKey: string, show: boolean): void
  /** The owner's spoken words went to this session, or it was chosen by voice: the Puck and the headset reply there. */
  heardRemoteSession?(paneKey: string): void
  /** The car API level Android Auto reported when Orca's car screen last opened; 0: never. */
  carApiLevel?(): number
  isCarMediaEnabled(): boolean
  /** Off: the player is gone from the car until it is turned on again. */
  setCarMediaEnabled(on: boolean): void
  addListener(
    event: 'onCarSession',
    listener: (payload: { active: boolean }) => void
  ): { remove(): void }
  /** Read a session's last message, or one message of its history or of the recent list. */
  addListener(
    event: 'onRemoteRead',
    listener: (payload: { paneKey: string | null; messageId: string | null }) => void
  ): { remove(): void }
  /** New Claude chat in a project; answered with `newSessionResult`. */
  addListener(
    event: 'onRemoteNewSession',
    listener: (payload: {
      requestId: string
      hostId: string
      project: string
      announce?: boolean
    }) => void
  ): { remove(): void }
  /** A car view of the session opened: send its messages with `setCarHistory`. */
  addListener(
    event: 'onCarHistory',
    listener: (payload: { paneKey: string }) => void
  ): { remove(): void }
  /** Follow a session live, or stop (null). */
  addListener(
    event: 'onCarLive',
    listener: (payload: { paneKey: string | null; announce?: boolean }) => void
  ): { remove(): void }
  /** A reply spoken in the car; answered with `replyResult`. */
  addListener(
    event: 'onRemoteReply',
    /** `byWord`: headset words, which go to the router when they start with "Orka". */
    listener: (payload: {
      requestId: string
      paneKey: string
      text: string
      byWord?: boolean
    }) => void
  ): { remove(): void }
  /** "Orka zamknij sesję" in the car: close this chat, answered with `closeResult`. */
  addListener(
    event: 'onRemoteClose',
    listener: (payload: { requestId: string; paneKey: string }) => void
  ): { remove(): void }
  addListener(event: 'onTick' | 'onAutoReadToggle', listener: () => void): { remove(): void }
  addListener(
    event: 'onUpdateDownload',
    listener: (payload: UpdateDownloadEvent) => void
  ): { remove(): void }
  /** The notification's and the headset's reading buttons. */
  addListener(
    event: 'onReaderControl',
    listener: (payload: { action: ReaderControl; from?: string | null }) => void
  ): { remove(): void }
  addListener(
    event: 'onSpeech',
    listener: (payload: { event: string; id: string; message: string | null }) => void
  ): { remove(): void }
}

let nativeModule: VoiceNativeModule | null | undefined

export function voiceNativeModule(): VoiceNativeModule | null {
  if (nativeModule === undefined) {
    nativeModule = null
    try {
      // Both required lazily, so suites that reach this file through the chat or the bridge never
      // load React Native's Flow sources or the native module system.
      // oxlint-disable-next-line typescript/no-require-imports
      const { Platform } = require('react-native') as { Platform: { OS: string } }
      if (Platform.OS === 'android') {
        // oxlint-disable-next-line typescript/no-require-imports
        const core = require('expo-modules-core') as {
          requireOptionalNativeModule<T>(name: string): T | null
        }
        nativeModule = core.requireOptionalNativeModule<VoiceNativeModule>('OrcaVoiceBackground')
      }
    } catch {
      nativeModule = null
    }
  }
  return nativeModule
}
