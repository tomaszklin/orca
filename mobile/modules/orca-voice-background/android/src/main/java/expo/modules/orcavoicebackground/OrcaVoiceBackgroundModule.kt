package expo.modules.orcavoicebackground

import android.content.Intent
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Orca Voice fork: starts and stops [ReadAloudService], forwards its ticks to JS, speaks
 * through [ReadAloudSpeech], and installs updates through [UpdateInstaller].
 */
class OrcaVoiceBackgroundModule : Module() {
  private val sleeper = Handler(Looper.getMainLooper())

  override fun definition() = ModuleDefinition {
    Name("OrcaVoiceBackground")

    Events(
      "onTick", "onSpeech", "onAutoReadToggle", "onReaderControl", "onUpdateDownload",
      "onRemoteRead", "onRemoteReply", "onCarLive", "onCarSession", "onCarHistory", "onRemoteNewSession",
      "onRemoteClose"
    )

    // Wired at creation rather than on first observer: a module instance exists only while the
    // app's JS runs, which is exactly what the sticky service checks the ticker listener for.
    OnCreate {
      ReadAloudTicker.listener = { sendEvent("onTick", emptyMap<String, Any>()) }
      ReadAloudSpeech.listener = { event, id, message ->
        sendEvent("onSpeech", mapOf("event" to event, "id" to id, "message" to message))
      }
      ReadAloudControls.listener = { control, from ->
        if (control == ReadAloudControls.TOGGLE_AUTO_READ) {
          sendEvent("onAutoReadToggle", emptyMap<String, Any>())
        } else {
          sendEvent("onReaderControl", mapOf("action" to control, "from" to from))
        }
      }
      UpdateInstaller.listener = { event, percent, message ->
        sendEvent("onUpdateDownload", mapOf("event" to event, "percent" to percent, "message" to message))
      }
      SessionHub.listener = { event, payload -> sendEvent(event, payload) }
      appContext.reactContext?.let {
        ReadAloudOutput.watch(it)
        UpdateInstaller.dismissUpdated(it)
        Remotes.start(it, appContext.currentActivity)
      }
    }

    // Again on screen: the "Nearby devices" answer, or Bluetooth turned on since, starts the Puck.
    OnActivityEntersForeground {
      appContext.reactContext?.let { Remotes.start(it, appContext.currentActivity) }
    }

    /** What Orca's Android Auto screens show, as JSON: hosts, sessions, recent and live. */
    Function("setSessions") { json: String ->
      SessionHub.set(json)
    }

    /** A session's messages for the car, newest first, as JSON: `[{ id, fromUser, at, snippet }]`. */
    Function("setCarHistory") { paneKey: String, json: String ->
      SessionHub.setHistory(paneKey, json)
    }

    /** A new chat from the car: its pane key for the reply screen, or why it failed. */
    Function("newSessionResult") { requestId: String, ok: Boolean, value: String ->
      SessionHub.newSessionResult(requestId, ok, value)
    }

    /** How a reply spoken in the car went; the car shows `message`. */
    Function("replyResult") { requestId: String, ok: Boolean, message: String ->
      SessionHub.replyResult(requestId, ok, message)
    }

    /** How closing a chat went ("Orka zamknij sesję"); the car shows and says `message`. */
    Function("closeResult") { requestId: String, ok: Boolean, message: String ->
      SessionHub.closeResult(requestId, ok, message)
    }

    /** Whether Orca's screen is open in Android Auto; `onCarSession` reports changes. */
    Function("isCarSessionActive") { SessionHub.sessionActive }

    /** Whether Android Auto lists Orca as a media player too, besides the full screen. */
    Function("isCarMediaEnabled") {
      appContext.reactContext?.let { CarMediaBrowser.isEnabled(it) } ?: true
    }

    /** The car API level Android Auto reported when Orca's screen last opened; 0: never. */
    Function("carApiLevel") {
      appContext.reactContext?.getSharedPreferences(CAR_PREFS, android.content.Context.MODE_PRIVATE)?.getInt(CAR_API_LEVEL, 0) ?: 0
    }

    Function("setCarMediaEnabled") { on: Boolean ->
      appContext.reactContext?.let { CarMediaBrowser.setEnabled(it, on) }
    }

    /** The remotes' log for the Controls screen: its last `lines` lines, oldest first. */
    Function("readRemoteLog") { lines: Int ->
      appContext.reactContext?.let { RemoteHub.readLog(it, lines) } ?: emptyList()
    }

    Function("clearRemoteLog") {
      appContext.reactContext?.let { RemoteHub.clearLog(it) }
    }

    /** Test mode: presses on the Puck, the watch and the headset are only logged. Off on restart. */
    Function("setRemoteTest") { on: Boolean -> RemoteHub.testMode = on }

    Function("isRemoteTest") { RemoteHub.testMode }

    /**
     * The owner sent a message to this session ([show]: the watch shows it at once), or the reader
     * started one from it: it becomes the remotes' current one. Only a message read is one the
     * owner heard, so only it moves where the Puck and the headset reply ([RemoteHub.current]).
     */
    Function("selectRemoteSession") { paneKey: String, show: Boolean ->
      val from = if (show) "Wiadomość" else RemoteHub.FROM_READER
      appContext.reactContext?.let { RemoteHub.follow(it, paneKey, from, quiet = !show, heard = !show) }
      Unit
    }

    /** The phone said it sent the owner's spoken words to this session, or made it current by voice. */
    Function("heardRemoteSession") { paneKey: String ->
      appContext.reactContext?.let { RemoteHub.follow(it, paneKey, "Głos", quiet = false, heard = true) }
      Unit
    }

    /** Which command each remote gesture runs (Remote controls screen): { "puck.click": "read-last", … }. */
    Function("getRemoteGestures") {
      appContext.reactContext?.let { RemoteGestures.all(it) } ?: RemoteGestures.DEFAULTS
    }

    /** False for a gesture or a command this build does not know. */
    Function("setRemoteGesture") { gesture: String, command: String ->
      appContext.reactContext?.let { RemoteGestures.set(it, gesture, command) } ?: false
    }

    /** False when Android refused the service, e.g. a start attempted from the background. */
    Function("start") { tickMs: Double ->
      val context = appContext.reactContext ?: return@Function false
      ReadAloudService.start(context, tickMs.toLong())
    }

    Function("stop") {
      val context = appContext.reactContext ?: return@Function false
      ReadAloudService.stop(context)
    }

    Function("isRunning") { ReadAloudService.isRunning }

    /** Queues one utterance; its progress comes back as `onSpeech` events carrying the id. */
    Function("speak") { id: String, text: String, language: String? ->
      val context = appContext.reactContext ?: return@Function false
      ReadAloudSpeech.speak(context, id, text, language)
      true
    }

    /** The phone's guess at each text's language, so a sentence can be read in its own voice. */
    Function("detectLanguages") { texts: List<String> ->
      val context = appContext.reactContext ?: return@Function texts.map { null }
      ReadAloudLanguage.detect(context, texts)
    }

    /** Queues the chime before an auto-read message, reported by id like an utterance. */
    Function("chime") { id: String ->
      val context = appContext.reactContext ?: return@Function false
      ReadAloudSpeech.chime(context, id)
      true
    }

    /** How far the utterance got: where the word being read starts, so a pause can go on from it. */
    Function("spokenOffset") { id: String -> ReadAloudSpeech.spokenOffset(id) }

    Function("stopSpeech") {
      ReadAloudSpeech.stop()
    }

    /** `rate` 1 = normal; null rate or voice = the phone's text-to-speech setting. */
    Function("getSpeechOptions") {
      val context = appContext.reactContext ?: return@Function null
      val (rate, voice) = ReadAloudSpeech.options(context)
      mapOf(
        "rate" to rate?.toDouble(),
        "voice" to voice,
        "phoneRate" to ReadAloudSpeech.systemRate(context).toDouble(),
        "language" to ReadAloudSpeech.language(context),
        "recordable" to ReadAloudSpeech.recordable(context)
      )
    }

    Function("setSpeechOptions") { rate: Double?, voice: String? ->
      val context = appContext.reactContext ?: return@Function false
      ReadAloudSpeech.setOptions(context, rate?.toFloat(), voice)
      true
    }

    /** Speech as media audio, so a screen recording captures it; navigation audio otherwise. */
    Function("setRecordable") { on: Boolean ->
      val context = appContext.reactContext ?: return@Function false
      ReadAloudSpeech.setRecordable(context, on)
      true
    }

    // JS timers stop off screen; the router's wait for its answer runs on this instead.
    AsyncFunction("sleep") { ms: Double, promise: Promise ->
      sleeper.postDelayed({ promise.resolve(null) }, ms.toLong())
    }

    /** Null when the engine did not start. */
    AsyncFunction("getVoices") { promise: Promise ->
      val context = appContext.reactContext ?: return@AsyncFunction promise.resolve(null)
      ReadAloudSpeech.withEngine(context) { engine ->
        promise.resolve(ReadAloudSpeech.describeVoices(engine))
      }
    }

    /** The phone's text-to-speech settings: engine, more voices to download. */
    Function("openTtsSettings") {
      val context = appContext.reactContext ?: return@Function false
      listOf("com.android.settings.TTS_SETTINGS", Settings.ACTION_ACCESSIBILITY_SETTINGS).any { action ->
        try {
          context.startActivity(Intent(action).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
          true
        } catch (_: Exception) {
          false
        }
      }
    }

    /** Downloads a build, reported by `onUpdateDownload` events; false if one is running. */
    Function("installUpdate") { url: String ->
      val context = appContext.reactContext ?: return@Function false
      UpdateInstaller.start(context, url)
    }

    Function("openUpdateInstaller") {
      val context = appContext.reactContext ?: return@Function false
      UpdateInstaller.openInstaller(context)
    }

    Function("downloadedUpdateUrl") {
      val context = appContext.reactContext ?: return@Function null
      UpdateInstaller.downloadedUrl(context)
    }

    Function("canInstallUpdates") {
      val context = appContext.reactContext ?: return@Function false
      UpdateInstaller.canInstall(context)
    }

    Function("openInstallPermission") {
      val context = appContext.reactContext ?: return@Function false
      UpdateInstaller.openInstallPermission(context)
    }

    /** What the notification's auto-read button shows; the pause itself lives in JS. */
    Function("setAutoReadPaused") { paused: Boolean ->
      ReadAloudService.showAutoReadPaused(paused)
      SessionHub.autoReadChanged()
    }

    /** The reader's state ("idle", "reading", "paused", "stopped") for the notification and the headset. */
    Function("setReaderState") { state: String, title: String?, status: String?, canRepeat: Boolean,
      canPrevious: Boolean, canNext: Boolean, outsideQueue: Boolean, waiting: Int ->
      ReadAloudService.showReader(state, status, canRepeat, canPrevious, canNext, outsideQueue)
      SessionHub.setReader(state, status, canPrevious, canNext, waiting)
      appContext.reactContext?.let {
        // Also here, in case there was no context yet when the module was created.
        ReadAloudOutput.watch(it)
        ReadAloudMediaSession.update(it, state, title, canPrevious, canNext)
      }
    }

    /** Whether sound goes to headphones, a car or the like rather than the phone's speaker. */
    Function("isPrivateOutput") {
      val context = appContext.reactContext ?: return@Function true
      ReadAloudOutput.isPrivate(context)
    }

    OnDestroy {
      ReadAloudTicker.listener = null
      ReadAloudSpeech.listener = null
      ReadAloudControls.listener = null
      UpdateInstaller.listener = null
      SessionHub.listener = null
      // Why: with no JS left to drive them, speech and the service's wake lock would only linger.
      ReadAloudSpeech.stop()
      appContext.reactContext?.let { ReadAloudService.stop(it) }
      ReadAloudOutput.unwatch()
      ReadAloudMediaSession.end()
    }
  }
}
