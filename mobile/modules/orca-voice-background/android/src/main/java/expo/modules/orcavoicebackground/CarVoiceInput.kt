package expo.modules.orcavoicebackground

import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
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
 * recognizer as a segmented session, as [VoiceReply] does with the headset. It goes on until
 * [stop] (Send) and nothing else (owner, 2026-11-30): when the recognizer ends its session anyway,
 * after a stumble or a pause, a new one starts on the same microphone, and the words heard so far
 * stay. Elsewhere the recognizer listens itself, until the first pause.
 */
class CarVoiceInput(private val carContext: CarContext) {
  private val main = Handler(Looper.getMainLooper())
  private var current: Listening? = null

  private inner class Listening(
    private val onHeard: (String) -> Unit,
    private val onDone: (String?, String?) -> Unit,
    private val onCommand: (VoiceCommand, Int) -> Unit
  ) {
    var recognizer: SpeechRecognizer? = null
    var record: CarAudioRecord? = null
    @Volatile var pumping = false
    // Where the microphone's sound goes now; each recognizer session gets a new pipe.
    @Volatile var out: ParcelFileDescriptor.AutoCloseOutputStream? = null
    // Send was pressed: the next end of the recognizer's session is the end of the reply.
    var stopping = false
    var finished = false
    // Recognizer errors in a row without a word between them: one that keeps failing gives up.
    var failures = 0
    // Recognizer sessions in a row that heard nothing, and microphone reopenings: both give up
    // after many, so a dead microphone does not listen for ever.
    var emptyRuns = 0
    var heardInRun = false
    var microphoneRestarts = 0
    // Why listening ended without Send, for the reply screen and the log.
    var reason: String? = null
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
        val command = text?.let { VoiceCommand.at(it) }
        if (command != null) {
          // The words before the command stay; the command itself is not part of the reply.
          command.before.takeIf { it.isNotBlank() }?.let { segments += it }
          partial = null
          log("voice command: ${command.command} x${command.count}")
          if (command.command == VoiceCommand.UNDO) {
            // Words heard in this round go first; what is left is for the earlier rounds.
            val left = dropLastWords(command.count)
            onHeard(heard() ?: "")
            if (left > 0) main.post { onCommand(VoiceCommand.UNDO, left) }
          } else {
            main.post { onCommand(command.command, 1) }
          }
          return
        }
        text?.let { segments += it }
        partial = null
      } else if (text != null) {
        partial = text
      }
      if (text != null) {
        failures = 0
        emptyRuns = 0
        heardInRun = true
      }
      heard()?.let(onHeard)
    }

    /** Drops up to [count] words from the end of this round; returns how many it could not. */
    fun dropLastWords(count: Int): Int {
      var left = count
      while (left > 0 && segments.isNotEmpty()) {
        val words = segments.last().trim().split(Regex("\\s+")).filter { it.isNotEmpty() }
        val keep = (words.size - left).coerceAtLeast(0)
        left -= words.size - keep
        if (keep == 0) segments.removeAt(segments.lastIndex)
        else segments[segments.lastIndex] = words.take(keep).joinToString(" ")
      }
      return left
    }

    /** A session's partial words count once it ends, so a restart does not lose them. */
    fun keepPartial() {
      partial?.let { segments += it }
      partial = null
    }

    fun finish(error: String?) {
      if (finished) return
      finished = true
      keepPartial()
      val text = heard()
      release()
      if (current === this) current = null
      if (!stopping) log("listening ended without Send: ${reason ?: error ?: "?"}")
      onDone(text, if (text == null) error ?: reason else reason)
    }

    fun release() {
      releaseFocus()
      pumping = false
      runCatching { out?.close() }
      out = null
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
  fun listen(
    onHeard: (String) -> Unit,
    onDone: (String?, String?) -> Unit,
    onCommand: (VoiceCommand, Int) -> Unit = { _, _ -> }
  ) {
    cancel()
    val listening = Listening(onHeard, onDone, onCommand)
    current = listening
    holdFocus()
    if (!SpeechRecognizer.isRecognitionAvailable(carContext)) {
      listening.finish(CarWords.noRecognizer)
      return
    }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && carContext.carAppApiLevel >= 5) {
      // Without the car's microphone (no permission, an old host) the recognizer's own one may do.
      runCatching { openCarMicrophone(listening) }.onFailure {
        log("no car microphone: ${it.message}")
        listening.release()
      }
    }
    recognize(listening)
  }

  private fun baseIntent(): Intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
    .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
    .putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault().toLanguageTag())
    .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
    .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)

  /** One recognizer session; on the car's microphone a new one follows until Send. */
  private fun recognize(listening: Listening) {
    if (listening.finished) return
    val intent = baseIntent()
    val piped = listening.record != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
    if (piped && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) newPipe(listening, intent)
    listening.recognizer?.destroy()
    val speech = SpeechRecognizer.createSpeechRecognizer(carContext)
    listening.recognizer = speech
    var ended = false
    fun end(error: String?) {
      if (ended || listening.finished || listening.recognizer !== speech) return
      ended = true
      log("recognizer ended${error?.let { ": $it" } ?: ""}, microphone ${if (listening.pumping) "on" else "off"}")
      listening.keepPartial()
      if (!listening.heardInRun) listening.emptyRuns++
      listening.heardInRun = false
      // Silence and stumbles (no error) restart for as long as it takes; real errors only a few
      // times. The microphone may be reopening meanwhile, so it need not be on now.
      val goOn = piped && !listening.stopping &&
        (if (error == null) listening.emptyRuns <= MAX_EMPTY_RUNS else ++listening.failures <= MAX_FAILURES)
      if (goOn) {
        // Not Send: the recognizer stopped on its own, so listening goes on.
        main.post { recognize(listening) }
      } else {
        if (!listening.stopping) listening.reason = error ?: CarWords.longSilence
        listening.finish(error)
      }
    }
    speech.setRecognitionListener(object : RecognitionListener {
      override fun onSegmentResults(segmentResults: Bundle) = listening.words(textOf(segmentResults), final = true)

      override fun onEndOfSegmentedSession() = end(null)

      override fun onResults(results: Bundle?) {
        listening.words(textOf(results), final = true)
        end(null)
      }

      override fun onPartialResults(partialResults: Bundle?) = listening.words(textOf(partialResults), final = false)

      override fun onError(error: Int) {
        val nothingHeard = error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT
        end(
          when {
            nothingHeard -> null
            // Error 9: the recognizer has no microphone permission (owner, 2026-12-05).
            error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> CarWords.noMicrophone
            else -> "${CarWords.recognizerFailed} ($error)"
          }
        )
      }

      override fun onReadyForSpeech(params: Bundle?) = Unit
      override fun onBeginningOfSpeech() = Unit
      override fun onEndOfSpeech() = Unit
      override fun onRmsChanged(rmsdB: Float) = Unit
      override fun onBufferReceived(buffer: ByteArray?) = Unit
      override fun onEvent(eventType: Int, params: Bundle?) = Unit
    })
    speech.startListening(intent)
  }

  // Media (YouTube, music) pause while the car listens, as they do for a recording on the phone
  // (owner, 2026-12-03); CarAudioRecord's own guide asks for this focus.
  private var focus: AudioFocusRequest? = null

  private fun holdFocus() {
    if (focus != null || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val audio = carContext.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    val request = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_EXCLUSIVE)
      .setAudioAttributes(
        AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE)
          .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
          .build()
      )
      .setOnAudioFocusChangeListener { }
      .build()
    focus = request
    log("audio focus ${audio.requestAudioFocus(request)}")
  }

  private fun releaseFocus() {
    val request = focus ?: return
    focus = null
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      (carContext.getSystemService(Context.AUDIO_SERVICE) as AudioManager).abandonAudioFocusRequest(request)
    }
  }

  private fun log(text: String) = RemoteHub.log(carContext, "Car voice: $text")

  private fun textOf(bundle: Bundle?): String? =
    bundle?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()?.trim()?.takeIf { it.isNotEmpty() }

  /** The car's microphone, recording until Send; its sound goes to whichever pipe is current. */
  @RequiresApi(Build.VERSION_CODES.TIRAMISU)
  private fun openCarMicrophone(listening: Listening) {
    val record = CarAudioRecord.create(carContext)
    listening.record = record
    record.startRecording()
    listening.pumping = true
    log("microphone open")
    Thread {
      val buffer = ByteArray(CarAudioRecord.AUDIO_CONTENT_BUFFER_SIZE)
      val until = SystemClock.elapsedRealtime() + MAX_MS
      var closedByCar = false
      runCatching {
        while (listening.pumping && SystemClock.elapsedRealtime() < until) {
          val read = record.read(buffer, 0, buffer.size)
          if (read < 0) {
            closedByCar = true
            break
          }
          // A pipe whose recognizer has ended refuses the sound; the next pipe takes it.
          if (read > 0) runCatching { listening.out?.write(buffer, 0, read) }
        }
      }.onFailure { log("microphone failed: ${it.message}") }
      runCatching { record.stopRecording() }
      log("microphone stopped: ${if (listening.stopping) "Send" else if (closedByCar) "closed by the car" else "ended"}")
      main.post { microphoneEnded(listening, closedByCar) }
    }.start()
  }

  /**
   * The car's microphone ended before Send. Android Auto covers the screen while its microphone is
   * open, and a tap there closes it (read() gives -1): that is the driver's pause, so listening
   * ends with the words kept, and the buttons are reachable again (owner, 2026-12-01: "nothing
   * can be tapped, it is underneath"; build 151 reopened it at once). Other ends (an error, the
   * half-hour cap) open it again, from the main thread, into the recognizer's current pipe.
   */
  private fun microphoneEnded(listening: Listening, closedByCar: Boolean) {
    if (listening.finished) return
    if (closedByCar && !listening.stopping) {
      log("paused by a tap on the car's microphone")
      listening.stopping = true
    }
    if (listening.stopping) {
      runCatching { listening.out?.close() }
      closeAfterAudio(listening)
      return
    }
    if (++listening.microphoneRestarts <= MAX_REOPENS && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      val reopened = runCatching { openCarMicrophone(listening) }
      if (reopened.isSuccess) {
        log("microphone reopened (${listening.microphoneRestarts})")
        return
      }
      log("microphone could not reopen: ${reopened.exceptionOrNull()?.message}")
    }
    listening.reason = CarWords.microphoneClosed
    listening.pumping = false
    runCatching { listening.out?.close() }
    closeAfterAudio(listening)
  }

  @RequiresApi(Build.VERSION_CODES.TIRAMISU)
  private fun newPipe(listening: Listening, intent: Intent) {
    val (source, sink) = ParcelFileDescriptor.createPipe()
    val old = listening.out
    listening.out = ParcelFileDescriptor.AutoCloseOutputStream(sink)
    runCatching { old?.close() }
    // The session lasts until the sound ends: pauses only close segments.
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

  /** Send: the microphone stops, and the recognizer hands over the last words before `onDone`. */
  fun stop() {
    val listening = current ?: return
    listening.stopping = true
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
    // Half an hour at most; Send ends it long before.
    const val MAX_MS = 1_800_000L
    const val MAX_FAILURES = 5
    const val MAX_REOPENS = 200
    // About ten minutes of silence, a recognizer session lasting some seconds.
    const val MAX_EMPTY_RUNS = 60
    const val STOP_ASK_MS = 3_000L
    const val STOP_GIVE_UP_MS = 6_000L
  }
}

/**
 * Spoken commands at the very end of a segment, after which the recognizer heard a pause:
 * "Orka wyślij" sends, "Orka anuluj" drops the reply (owner, 2026-12-01: a second way beside
 * the buttons, unusual enough not to fire while dictating), "Orka cofnij" drops the last word,
 * once for each "cofnij", or as many as the number after it (owner, 2026-12-02: to fix a reply
 * word by word). "Orka skasuj" and "Orka usuń" do the same as "cofnij" (owner, 2026-12-08), and
 * "ostatnie" may come with the number ("Orka usuń ostatnie trzy słowa"). "Orka zamknij sesję"
 * closes the session the reply is for (owner, 2026-12-10).
 */
enum class VoiceCommand {
  SEND, CANCEL, UNDO, CLOSE;

  /** A command found at a segment's end: the words before it, and for UNDO how many words. */
  data class Found(val command: VoiceCommand, val before: String, val count: Int)

  companion object {
    // Between words: spaces and the punctuation the recognizer puts in.
    private const val GAP = """[\s,.;:!?-]*"""
    // Each of these drops one word, or as many as the number after them.
    private const val UNDO_WORDS = "cofnij|skasuj|usuń|usun"
    private const val NUMBER = """\d+|jeden|jedno|dwa|trzy|cztery|pięć|sześć|siedem|osiem|dziewięć|dziesięć"""
    private const val LAST = "ostatnich|ostatnie|ostatni"
    private const val WORDS = "słowa|słów|słowo|wyrazy|wyrazów|wyraz"
    // "zamknij sesję", "zamknij tę sesję", "zamknij czat"; recognizers may drop the Polish letters.
    private const val CLOSE_WORDS = "zamknij$GAP(?:(?:tę|tą|te|ta|ten)$GAP)?(?:sesję|sesje|sesja|czat|chat)"

    private val pattern = Regex(
      """(?i)^(.*?)$GAP\b(?:orka|orca|orko)\b$GAP(wyślij|wyslij|anuluj|$CLOSE_WORDS|(?:(?:$UNDO_WORDS)$GAP)+(?:(?:$LAST)$GAP)?(?:(?:$NUMBER)$GAP)?(?:(?:$LAST)$GAP)?(?:$WORDS)?)[\s.!?]*$"""
    )

    private val undoWord = Regex(UNDO_WORDS)
    private val numbers = listOf("jeden", "dwa", "trzy", "cztery", "pięć", "sześć", "siedem", "osiem", "dziewięć", "dziesięć")

    /**
     * How many words "cofnij", "skasuj" or "usuń" drops: a number after it ("cofnij trzy",
     * "usuń 5 słów"; owner, 2026-12-02), or one for each of these words.
     */
    private fun undoCount(word: String): Int {
      Regex("""\d+""").find(word)?.let { return it.value.toIntOrNull()?.coerceIn(1, 200) ?: 200 }
      numbers.forEachIndexed { index, name -> if (Regex("""\b$name\b""").containsMatchIn(word)) return index + 1 }
      if (Regex("""\bjedno\b""").containsMatchIn(word)) return 1
      return undoWord.findAll(word).count()
    }

    /** The command a segment ends with; null when it ends otherwise. */
    fun at(segment: String): Found? {
      val match = pattern.find(segment.trim()) ?: return null
      val word = match.groupValues[2].lowercase()
      val before = match.groupValues[1].trim()
      return when {
        word.startsWith("anul") -> Found(CANCEL, before, 1)
        word.startsWith("zamkn") -> Found(CLOSE, before, 1)
        undoWord.containsMatchIn(word) -> Found(UNDO, before, undoCount(word))
        else -> Found(SEND, before, 1)
      }
    }
  }
}
