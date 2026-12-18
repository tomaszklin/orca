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
  private var pending: Triple<String, (() -> Unit)?, Boolean>? = null

  private val SPEECH_ATTRIBUTES: AudioAttributes = AudioAttributes.Builder()
    .setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE)
    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
    .build()

  // During a reply the headset is in Orca's call, where only the call channel is heard.
  private val CALL_ATTRIBUTES: AudioAttributes = AudioAttributes.Builder()
    .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
    .build()

  // A blank line in what is said: the session's name and the message ran together when only a colon
  // stood between them (owner, 2026-12-13).
  private const val PAUSE_MS = 600L
  private val PAUSE = Regex("\\n\\s*\\n")

  /** [sentence], ended, then the pause [say] makes before what follows. */
  fun pauseAfter(sentence: String): String =
    sentence.trimEnd(' ', '.', ',', ':', ';', '!', '?', '…').let { if (it.isEmpty()) "\n\n" else "$it.\n\n" }

  private val afterSpeech = mutableMapOf<String, () -> Unit>()
  private var utterances = 0

  /** Whether the voice is talking. */
  fun isSpeaking(): Boolean = speech?.isSpeaking == true

  /** Cuts the voice short; what was to follow it still runs (onStop). */
  fun stop() {
    speech?.stop()
  }

  /**
   * Says [text]; [then] runs on the main thread once it is said or cut short. [inCall]: in the call
   * channel, while a reply records in Orca's call (the session's name, [VoiceReply]).
   */
  fun say(context: Context, text: String, then: (() -> Unit)? = null, inCall: Boolean = false) {
    val engine = speech
    if (engine != null && speechReady) {
      val id = "remote-voice-${++utterances}"
      if (then != null) afterSpeech[id] = then
      if (inCall) {
        // The engine takes the attributes with each request, so the next one is back to normal.
        engine.setAudioAttributes(CALL_ATTRIBUTES)
        speakWithPauses(engine, text, id)
        engine.setAudioAttributes(SPEECH_ATTRIBUTES)
        return
      }
      // A sleeping headset would cut off the start (AudioWarmup).
      if (AudioWarmup.needed(context)) AudioWarmup.play(SPEECH_ATTRIBUTES) { speakWithPauses(engine, text, id) }
      else speakWithPauses(engine, text, id)
      return
    }
    pending = Triple(text, then, inCall)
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
        pending?.let { (waiting, after, inCall) -> say(context, waiting, after, inCall) }
        pending = null
      }
    }
  }

  // Each part after a blank line follows a short silence; [id], which [say]'s callback waits for, is
  // the last part's.
  private fun speakWithPauses(engine: TextToSpeech, text: String, id: String) {
    val parts = text.split(PAUSE).map { it.trim() }.filter { it.isNotEmpty() }.ifEmpty { listOf(text) }
    parts.forEachIndexed { index, part ->
      if (index > 0) engine.playSilentUtterance(PAUSE_MS, TextToSpeech.QUEUE_ADD, "$id-pause-$index")
      val queue = if (index == 0) TextToSpeech.QUEUE_FLUSH else TextToSpeech.QUEUE_ADD
      engine.speak(part, queue, null, if (index == parts.lastIndex) id else "$id-part-$index")
    }
  }
}
