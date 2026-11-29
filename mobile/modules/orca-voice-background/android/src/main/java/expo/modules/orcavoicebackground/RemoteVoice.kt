package expo.modules.orcavoicebackground

import android.content.Context
import android.media.AudioAttributes
import android.os.Handler
import android.os.Looper
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import java.util.Locale

/**
 * Orca Voice fork: Orca Remote's own voice, which every remote speaks through [RemoteHub.say]
 * ("Wysłałem do …", a session's name, "Nie ma sesji."). It has an engine of its own, apart from the
 * reader's ([ReadAloudSpeech]). Moved here from GarminRemote in step 2 of the remotes refactor
 * (voice/ARCHITECTURE.md, 2026-11-29).
 */
internal object RemoteVoice {
  private val main = Handler(Looper.getMainLooper())
  private var speech: TextToSpeech? = null
  private var speechReady = false
  private var pending: Pair<String, (() -> Unit)?>? = null

  private val SPEECH_ATTRIBUTES: AudioAttributes = AudioAttributes.Builder()
    .setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE)
    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
    .build()

  private val afterSpeech = mutableMapOf<String, () -> Unit>()
  private var utterances = 0

  /** Whether the voice is talking. */
  fun isSpeaking(): Boolean = speech?.isSpeaking == true

  /** Cuts the voice short; what was to follow it still runs (onStop). */
  fun stop() {
    speech?.stop()
  }

  /** Says [text]; [then] runs on the main thread once it is said or cut short. */
  fun say(context: Context, text: String, then: (() -> Unit)? = null) {
    val engine = speech
    if (engine != null && speechReady) {
      val id = "remote-voice-${++utterances}"
      if (then != null) afterSpeech[id] = then
      // A sleeping headset would cut off the start (AudioWarmup).
      if (AudioWarmup.needed(context)) AudioWarmup.play(SPEECH_ATTRIBUTES) { engine.speak(text, TextToSpeech.QUEUE_FLUSH, null, id) }
      else engine.speak(text, TextToSpeech.QUEUE_FLUSH, null, id)
      return
    }
    pending = text to then
    if (engine != null) return
    speech = TextToSpeech(context) { status ->
      main.post {
        val tts = speech ?: return@post
        if (status != TextToSpeech.SUCCESS) {
          RemoteHub.log(context, "No speech engine: $status")
          speech = null
          return@post
        }
        tts.language = Locale("pl", "PL")
        tts.setAudioAttributes(SPEECH_ATTRIBUTES)
        tts.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
          // With the log's milliseconds, how long a press waits for the voice.
          override fun onStart(utteranceId: String?) = RemoteHub.log(context, "Speech starts")

          // Cut short by a press or by the next utterance: what waited for it goes on.
          override fun onStop(utteranceId: String?, interrupted: Boolean) {
            main.post { afterSpeech.remove(utteranceId)?.invoke() }
          }

          override fun onDone(utteranceId: String?) {
            AudioWarmup.played()
            main.post { afterSpeech.remove(utteranceId)?.invoke() }
          }

          @Deprecated("Deprecated in Java")
          override fun onError(utteranceId: String?) {
            main.post { afterSpeech.remove(utteranceId)?.invoke() }
          }
        })
        speechReady = true
        pending?.let { (waiting, after) -> say(context, waiting, after) }
        pending = null
      }
    }
  }
}
