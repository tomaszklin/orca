package expo.modules.orcavoicebackground

import android.content.Intent
import android.media.AudioFormat
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import androidx.annotation.RequiresApi
import androidx.car.app.CarContext
import androidx.car.app.media.CarAudioRecord
import java.util.Locale

/**
 * Orca Voice fork: one spoken reply in Android Auto. Android Auto owns the microphone while the
 * phone projects, so on car API 5+ and Android 13+ the car's microphone is piped into the phone's
 * recognizer as one segmented session, as [PhoneVoiceTest] does with the headset: a pause ends a
 * segment, not the reply. Build 121 started a new recognition after each pause, and the owner's
 * dictation broke off there (2026-11-29). The reply ends with [stop] (Send) or a minute without
 * words. Elsewhere the recognizer listens itself, until the first pause.
 */
class CarVoiceInput(private val carContext: CarContext) {
  private val main = Handler(Looper.getMainLooper())
  private var current: Listening? = null

  private inner class Listening(
    private val onHeard: (String) -> Unit,
    private val onDone: (String?, String?) -> Unit
  ) {
    var recognizer: SpeechRecognizer? = null
    var record: CarAudioRecord? = null
    @Volatile var pumping = false
    var finished = false
    var wordsAt = SystemClock.elapsedRealtime()
    private val segments = mutableListOf<String>()
    private var partial: String? = null

    // The segments so far, then what is still partial; each part as a sentence, for recognizers
    // (and partial results) that leave punctuation out.
    fun heard(): String? = (segments + listOfNotNull(partial)).map { part ->
      val text = part.trim().replaceFirstChar { it.titlecase(Locale.getDefault()) }
      if (text.isEmpty() || text.last() in ".?!…") text else "$text."
    }.filter { it.isNotEmpty() }.joinToString(" ").takeIf { it.isNotEmpty() }

    /** Words from the recognizer: a segment's last word on it ([final]), or a partial result. */
    fun words(text: String?, final: Boolean) {
      if (finished) return
      if (final) {
        text?.let { segments += it }
        partial = null
      } else if (text != null) {
        partial = text
      }
      if (text != null) wordsAt = SystemClock.elapsedRealtime()
      heard()?.let(onHeard)
    }

    fun finish(error: String?) {
      if (finished) return
      finished = true
      val text = heard()
      release()
      if (current === this) current = null
      onDone(text, if (text == null) error else null)
    }

    fun release() {
      pumping = false
      runCatching { record?.stopRecording() }
      record = null
      recognizer?.destroy()
      recognizer = null
    }
  }

  /**
   * `onHeard(text)`: everything heard so far, as it grows. `onDone(text, error)`: the whole reply,
   * or null and an error to show (null: nothing heard). Neither comes after [cancel].
   */
  fun listen(onHeard: (String) -> Unit, onDone: (String?, String?) -> Unit) {
    cancel()
    val listening = Listening(onHeard, onDone)
    current = listening
    if (!SpeechRecognizer.isRecognitionAvailable(carContext)) {
      listening.finish(CarWords.noRecognizer)
      return
    }
    val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
      .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
      .putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault().toLanguageTag())
      .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
      .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && carContext.carAppApiLevel >= 5) {
      // Without the car's microphone (no permission, an old host) the recognizer's own one may do.
      runCatching { pipeCarMicrophone(listening, intent) }.onFailure { listening.release() }
    }
    val speech = SpeechRecognizer.createSpeechRecognizer(carContext)
    listening.recognizer = speech
    speech.setRecognitionListener(object : RecognitionListener {
      override fun onSegmentResults(segmentResults: Bundle) = listening.words(textOf(segmentResults), final = true)

      override fun onEndOfSegmentedSession() = listening.finish(null)

      override fun onResults(results: Bundle?) {
        listening.words(textOf(results), final = true)
        listening.finish(null)
      }

      override fun onPartialResults(partialResults: Bundle?) = listening.words(textOf(partialResults), final = false)

      override fun onError(error: Int) {
        val nothingHeard = error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT
        listening.finish(if (nothingHeard) null else "${CarWords.recognizerFailed} ($error)")
      }

      override fun onReadyForSpeech(params: Bundle?) = Unit
      override fun onBeginningOfSpeech() = Unit
      override fun onEndOfSpeech() = Unit
      override fun onRmsChanged(rmsdB: Float) = Unit
      override fun onBufferReceived(buffer: ByteArray?) = Unit
      override fun onEvent(eventType: Int, params: Bundle?) = Unit
    })
    speech.startListening(intent)
    main.postDelayed(quietCheck(listening), CHECK_MS)
  }

  private fun textOf(bundle: Bundle?): String? =
    bundle?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()?.trim()?.takeIf { it.isNotEmpty() }

  @RequiresApi(Build.VERSION_CODES.TIRAMISU)
  private fun pipeCarMicrophone(listening: Listening, intent: Intent) {
    val record = CarAudioRecord.create(carContext)
    val (source, sink) = ParcelFileDescriptor.createPipe()
    listening.record = record
    record.startRecording()
    listening.pumping = true
    Thread {
      val buffer = ByteArray(CarAudioRecord.AUDIO_CONTENT_BUFFER_SIZE)
      val until = SystemClock.elapsedRealtime() + MAX_MS
      ParcelFileDescriptor.AutoCloseOutputStream(sink).use { out ->
        runCatching {
          while (listening.pumping && SystemClock.elapsedRealtime() < until) {
            val read = record.read(buffer, 0, buffer.size)
            if (read < 0) break
            if (read > 0) out.write(buffer, 0, read)
          }
        }
      }
      runCatching { record.stopRecording() }
      // The audio has ended, which closes the recognizer's session; this is in case it does not.
      main.post { closeAfterAudio(listening) }
    }.start()
    // The session lasts until the audio ends: pauses only close segments.
    intent.putExtra(RecognizerIntent.EXTRA_SEGMENTED_SESSION, RecognizerIntent.EXTRA_AUDIO_SOURCE)
      .putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE, source)
      .putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_CHANNEL_COUNT, 1)
      .putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_ENCODING, AudioFormat.ENCODING_PCM_16BIT)
      .putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_SAMPLING_RATE, CarAudioRecord.AUDIO_CONTENT_SAMPLING_RATE)
      // Punctuation and capitals, as in the headset's replies (owner, 2026-11-29).
      .putExtra(RecognizerIntent.EXTRA_ENABLE_FORMATTING, RecognizerIntent.FORMATTING_OPTIMIZE_QUALITY)
  }

  private fun closeAfterAudio(listening: Listening) {
    main.postDelayed({ if (!listening.finished) listening.recognizer?.stopListening() }, STOP_ASK_MS)
    main.postDelayed({ listening.finish(null) }, STOP_GIVE_UP_MS)
  }

  // A minute without words ends the reply, as with the headset.
  private fun quietCheck(listening: Listening): Runnable = object : Runnable {
    override fun run() {
      if (listening.finished) return
      if (SystemClock.elapsedRealtime() - listening.wordsAt >= QUIET_END_MS) stop()
      else main.postDelayed(this, CHECK_MS)
    }
  }

  /** Send: the microphone stops, and the recognizer hands over the last words before `onDone`. */
  fun stop() {
    val listening = current ?: return
    if (listening.record == null) {
      // The recognizer's own microphone: it stops there.
      listening.recognizer?.stopListening()
      closeAfterAudio(listening)
    }
    listening.pumping = false
  }

  /** Drops the reply being heard; neither callback comes. */
  fun cancel() {
    val listening = current ?: return
    current = null
    listening.finished = true
    listening.release()
  }

  private companion object {
    const val MAX_MS = 300_000L
    const val QUIET_END_MS = 60_000L
    const val CHECK_MS = 5_000L
    const val STOP_ASK_MS = 3_000L
    const val STOP_GIVE_UP_MS = 6_000L
  }
}
