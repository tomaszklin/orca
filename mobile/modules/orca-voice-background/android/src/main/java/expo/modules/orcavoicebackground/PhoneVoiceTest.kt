package expo.modules.orcavoicebackground

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.media.AudioDeviceInfo
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioRecord
import android.media.AudioTrack
import android.media.MediaRecorder
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.ParcelFileDescriptor
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import androidx.core.content.ContextCompat
import kotlin.math.PI
import kotlin.math.sin

/**
 * Orca Voice fork: a spoken reply recorded by the phone through the headset's microphone, with
 * the screen off, started by a Garmin watch or a Puck.js.
 *
 * Like an answering machine (owner's request, 2026-11-28): a long tone, then the recording, which
 * runs until the watch's play/pause is pressed again ([stop]) or the Puck is let go ([release]),
 * never ending on a pause in speech. Then a short double tone, and the reply is sent at once and
 * read back ("Wysłałem do …"). The watch menu's microphone test only repeats what it heard.
 *
 * Orca records the audio itself and pipes it to the recognizer (Android 13+), as [CarVoiceInput]
 * does with the car's microphone: a recognizer recording on its own would not get the microphone
 * from the background. A segmented session keeps the recognizer going across pauses until the
 * audio ends; its final result comes back empty with a piped source, so segments and the last
 * partial result make the text.
 */
object PhoneVoiceTest {
  private const val RATE = 16_000
  private const val MAX_MS = 180_000L
  // The headset's call mode needs a moment before a tone played into it is heard.
  private const val ROUTE_SETTLE_MS = 600L
  private const val START_TONE_MS = 800
  private const val END_TONE_MS = 120

  private val main = Handler(Looper.getMainLooper())
  private var busy = false
  private var busySince = 0L
  @Volatile private var pumping = false
  private var recognizer: SpeechRecognizer? = null
  private var record: AudioRecord? = null

  /** The session a reply goes to; null for the microphone test, which sends nothing. */
  private var target: CarData.Session? = null

  val isBusy get() = busy && System.currentTimeMillis() - busySince < MAX_MS + 60_000

  /** True from the start tone until [stop]: the next press ends the recording. */
  var isRecording = false
    private set

  /** [pushToTalk]: the Puck is held; letting it go ([release]) ends the reply, as [stop] does. */
  @Suppress("UNUSED_PARAMETER")
  fun listen(context: Context, to: CarData.Session?, pushToTalk: Boolean = false) {
    if (isBusy) return
    busy = true
    busySince = System.currentTimeMillis()
    target = to
    isRecording = true
    GarminRemote.note(context, "Voice: start for ${to?.paneKey ?: "test"} (mic type in service: ${ReadAloudService.hasMicrophone})")
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return finish(context, null, "Za stary Android")
    if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
      return finish(context, null, "Orka nie ma zgody na mikrofon")
    }
    if (!SpeechRecognizer.isRecognitionAvailable(context)) return finish(context, null, "Brak rozpoznawania mowy")
    val audio = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    val headset = audio.availableCommunicationDevices.firstOrNull {
      it.type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO || it.type == AudioDeviceInfo.TYPE_BLE_HEADSET
    }
    val routed = headset != null && audio.setCommunicationDevice(headset)
    GarminRemote.note(context, "Voice: microphone ${if (routed) headset?.productName else "of the phone"}")
    // The tone goes through the call channel, which the headset prefers over the watch's music.
    main.postDelayed({
      if (!isRecording) return@postDelayed
      tone(listOf(START_TONE_MS))
      main.postDelayed({ if (isRecording) record(context) }, START_TONE_MS + 100L)
    }, if (routed) ROUTE_SETTLE_MS else 0L)
  }

  /** The watch's second press: the recording ends and the reply goes out. */
  fun stop() {
    if (!isRecording) return
    isRecording = false
    pumping = false
    val speech = recognizer
    // The end of the audio closes the recognizer's session; this is in case it does not.
    main.postDelayed({ if (recognizer === speech) speech?.stopListening() }, 4_000)
  }

  /** The Puck was let go. */
  fun release() = stop()

  @SuppressLint("MissingPermission")
  private fun record(context: Context) {
    val size = maxOf(AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT), 4096)
    val recorder = try {
      AudioRecord(MediaRecorder.AudioSource.VOICE_COMMUNICATION, RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, size)
    } catch (e: Exception) {
      return finish(context, null, "Mikrofon niedostępny: ${e.message}")
    }
    if (recorder.state != AudioRecord.STATE_INITIALIZED) {
      recorder.release()
      return finish(context, null, "Mikrofon niedostępny")
    }
    record = recorder
    val (source, sink) = ParcelFileDescriptor.createPipe()
    recorder.startRecording()
    pumping = true
    Thread {
      val buffer = ByteArray(size)
      var loudest = 0
      val until = System.currentTimeMillis() + MAX_MS
      ParcelFileDescriptor.AutoCloseOutputStream(sink).use { out ->
        runCatching {
          while (pumping && System.currentTimeMillis() < until) {
            val read = recorder.read(buffer, 0, buffer.size)
            if (read < 0) break
            var i = 0
            while (i + 1 < read) {
              val sample = (buffer[i].toInt() and 0xff) or (buffer[i + 1].toInt() shl 8)
              loudest = maxOf(loudest, kotlin.math.abs(sample.toShort().toInt()))
              i += 2
            }
            if (read > 0) out.write(buffer, 0, read)
          }
        }
      }
      runCatching { recorder.stop() }
      // All zeros means Android silenced the microphone for an app in the background.
      GarminRemote.note(context, "Voice: recording ended, loudest sample $loudest")
      // Three minutes without a second press: the recording ends as if it had come.
      main.post { if (isRecording) stop() }
    }.start()

    val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
      .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
      .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "pl-PL")
      .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
      .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
      .putExtra(RecognizerIntent.EXTRA_SEGMENTED_SESSION, RecognizerIntent.EXTRA_AUDIO_SOURCE)
      .putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE, source)
      .putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_CHANNEL_COUNT, 1)
      .putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_ENCODING, AudioFormat.ENCODING_PCM_16BIT)
      .putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_SAMPLING_RATE, RATE)
    val speech = SpeechRecognizer.createSpeechRecognizer(context)
    recognizer = speech
    val segments = mutableListOf<String>()
    var lastPartial: String? = null
    fun textOf(bundle: Bundle?) = bundle?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
      ?.firstOrNull()?.trim()?.takeIf { it.isNotEmpty() }
    // The segments heard so far, then what is still only partial (it was not followed by a pause).
    fun heard(): String? {
      val parts = segments + listOfNotNull(lastPartial)
      return parts.joinToString(" ").trim().takeIf { it.isNotEmpty() }
    }
    speech.setRecognitionListener(object : RecognitionListener {
      override fun onSegmentResults(segmentResults: Bundle) {
        textOf(segmentResults)?.let { segments += it }
        lastPartial = null
      }

      override fun onEndOfSegmentedSession() {
        GarminRemote.note(context, "Voice: end of session, ${segments.size} segment(s), partial '${lastPartial ?: ""}'")
        finish(context, heard(), null)
      }

      override fun onResults(results: Bundle?) {
        textOf(results)?.let { segments += it }
        lastPartial = null
        GarminRemote.note(context, "Voice: results ${results?.keySet()}")
        finish(context, heard(), null)
      }

      override fun onPartialResults(partialResults: Bundle?) {
        textOf(partialResults)?.let { lastPartial = it }
      }

      override fun onError(error: Int) {
        GarminRemote.note(context, "Voice: recognizer error $error")
        val text = heard()
        val nothingHeard = error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT
        if (text != null) finish(context, text, null)
        else finish(context, null, if (nothingHeard) null else "Błąd rozpoznawania $error")
      }

      override fun onEndOfSpeech() = Unit
      override fun onReadyForSpeech(params: Bundle?) = Unit
      override fun onBeginningOfSpeech() = Unit
      override fun onRmsChanged(rmsdB: Float) = Unit
      override fun onBufferReceived(buffer: ByteArray?) = Unit
      override fun onEvent(eventType: Int, params: Bundle?) = Unit
    })
    speech.startListening(intent)
  }

  private fun finish(context: Context, text: String?, error: String?) {
    main.post {
      if (!busy) return@post
      val wasRecording = isRecording
      isRecording = false
      pumping = false
      runCatching { record?.stop() }
      record?.release()
      record = null
      recognizer?.destroy()
      recognizer = null
      GarminRemote.note(context, "Voice: ${text ?: error ?: "nothing heard"}")
      // The end tone, still in the call channel, then speech in the normal one.
      if (!wasRecording || text != null) tone(listOf(END_TONE_MS, END_TONE_MS))
      main.postDelayed({
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
          (context.getSystemService(Context.AUDIO_SERVICE) as AudioManager).clearCommunicationDevice()
        }
      }, 500)
      val to = target
      target = null
      // A moment for the headset to leave the call mode before speaking again.
      main.postDelayed({
        when {
          text != null && to != null -> CarData.reply(to.paneKey, text) { ok, message ->
            GarminRemote.note(context, "Reply to ${to.paneKey}: $ok $message")
            val said = if (ok) "Wysłałem do ${to.title}: $text" else "Nie wysłałem do ${to.title}. $message Treść: $text"
            GarminRemote.say(context, said) { busy = false }
          }
          text != null -> GarminRemote.say(context, "Usłyszałem: $text") { busy = false }
          else -> GarminRemote.say(context, error ?: "Nic nie usłyszałem") { busy = false }
        }
      }, 1_000)
    }
  }

  /** 1 kHz tones of the given lengths (ms) with short gaps, in the call channel. */
  private fun tone(lengths: List<Int>) {
    Thread {
      runCatching {
        val rate = 16_000
        val gap = rate / 10
        val total = lengths.sumOf { it * rate / 1000 } + gap * (lengths.size - 1)
        val pcm = ShortArray(total)
        var at = 0
        lengths.forEachIndexed { index, ms ->
          val n = ms * rate / 1000
          for (i in 0 until n) {
            // Short fades keep the tone from clicking.
            val fade = minOf(1.0, i / 160.0, (n - i) / 160.0)
            pcm[at + i] = (sin(2 * PI * 1000 * i / rate) * 9000 * fade).toInt().toShort()
          }
          at += n + if (index < lengths.size - 1) gap else 0
        }
        val track = AudioTrack.Builder()
          .setAudioAttributes(
            AudioAttributes.Builder()
              .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
              .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
              .build()
          )
          .setAudioFormat(
            AudioFormat.Builder()
              .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
              .setSampleRate(rate)
              .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
              .build()
          )
          .setBufferSizeInBytes(total * 2)
          .setTransferMode(AudioTrack.MODE_STATIC)
          .build()
        track.write(pcm, 0, total)
        track.play()
        Thread.sleep(total * 1000L / rate + 200)
        track.release()
      }
    }.start()
  }
}
