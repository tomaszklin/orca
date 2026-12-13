package expo.modules.orcavoicebackground

import android.Manifest
import android.annotation.SuppressLint
import android.bluetooth.BluetoothHeadset
import android.bluetooth.BluetoothProfile
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.media.AudioDeviceInfo
import android.media.AudioFocusRequest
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
import android.os.SystemClock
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
 * runs until the watch's play/pause is pressed again ([stop]), the Puck is let go ([release]) or
 * the headset's click hangs up Orca's call ([ReplyCall]). A pause in speech does not end it; a
 * minute without words does (2026-11-29). Then a short double tone, and the reply is sent at once
 * and read back ("Wysłałem do …"). The watch menu's microphone test only repeats what it heard.
 *
 * Orca records the audio itself and pipes it to the recognizer (Android 13+), as [CarVoiceInput]
 * does with the car's microphone: a recognizer recording on its own would not get the microphone
 * from the background. A segmented session keeps the recognizer going across pauses until the
 * audio ends; its final result comes back empty with a piped source, so segments and the last
 * partial result make the text.
 */
object VoiceReply {
  private const val RATE = 16_000
  private const val MAX_MS = 180_000L
  // The headset's call mode needs a moment before a tone played into it is heard.
  private const val ROUTE_SETTLE_MS = 600L
  // The start: one soft note (G5); the end: two falling notes (E5, C5).
  private val START_TONE = listOf(784 to 700)
  private val END_TONE = listOf(659 to 150, 523 to 220)
  // Three quick rising notes (C5, E5, G5), unlike the start and the end: the words go to the router.
  private val ROUTER_TONE = listOf(523 to 80, 659 to 80, 784 to 160)
  private const val START_TONE_MS = 700

  private val main = Handler(Looper.getMainLooper())
  private var busy = false
  private var busySince = 0L
  @Volatile private var pumping = false
  private var recognizer: SpeechRecognizer? = null
  private var record: AudioRecord? = null
  private var focus: AudioFocusRequest? = null
  private var listenContext: Context? = null

  // The recording reached its 3 minutes: said instead of "nothing heard".
  private var timedOut = false

  /** The session a reply goes to; null for the microphone test, which sends nothing. */
  private var target: SessionHub.Session? = null

  /** The headset's words: JS sends them to the router when they start with "Orka" (owner, 2026-12-13). */
  private var byWord = false

  val isBusy get() = busy && System.currentTimeMillis() - busySince < MAX_MS + 60_000

  /** True from the start tone until [stop]: the next press ends the recording. */
  var isRecording = false
    private set

  /**
   * [pushToTalk]: the Puck is held; letting it go ([release]) ends the reply, as [stop] does.
   * [byWord]: words that start with "Orka" go to the router instead of [to].
   */
  @Suppress("UNUSED_PARAMETER")
  fun listen(context: Context, to: SessionHub.Session?, pushToTalk: Boolean = false, byWord: Boolean = false) {
    listenContext = context.applicationContext
    if (isBusy) return
    busy = true
    busySince = System.currentTimeMillis()
    target = to
    this.byWord = byWord
    isRecording = true
    timedOut = false
    holdFocus(context)
    RemoteHub.log(context, "Voice: start for ${to?.paneKey ?: "test"} (mic type in service: ${ReadAloudService.hasMicrophone})")
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return finish(context, null, "Za stary Android")
    if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
      return finish(context, null, "Orka nie ma zgody na mikrofon")
    }
    if (!SpeechRecognizer.isRecognitionAvailable(context)) return finish(context, null, "Brak rozpoznawania mowy")
    val audio = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    val headset = audio.availableCommunicationDevices.firstOrNull {
      it.type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO || it.type == AudioDeviceInfo.TYPE_BLE_HEADSET
    }
    watchCallChannel(context.applicationContext)
    // A Bluetooth headset gets a call of Orca's own, so that its click ("end call") ends the
    // reply (owner's request, 2026-11-29). Without the call, Orca routes the microphone itself.
    if (headset != null && headset.type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO && ReplyCall.usable()) {
      ReplyCall.start(
        context,
        onReady = { throughHeadset ->
          if (isRecording) {
            val routed = throughHeadset || audio.setCommunicationDevice(headset)
            RemoteHub.log(context, "Voice: microphone ${if (routed) headset.productName else "of the phone"}")
            startTone(context, ROUTE_SETTLE_MS)
          }
        },
        onHangUp = {
          RemoteHub.log(context, "Voice: the headset hung up, so the reply ends")
          stop()
        }
      )
      return
    }
    val routed = headset != null && audio.setCommunicationDevice(headset)
    RemoteHub.log(context, "Voice: microphone ${if (routed) headset?.productName else "of the phone"}")
    startTone(context, if (routed) ROUTE_SETTLE_MS else 0L)
  }

  /** The tone goes through the call channel, which the headset prefers over the watch's music. */
  private fun startTone(context: Context, afterMs: Long) {
    main.postDelayed({
      if (!isRecording) return@postDelayed
      RemoteHub.log(context, "Voice: start tone")
      tone(START_TONE)
      main.postDelayed({ if (isRecording) record(context) }, START_TONE_MS + 100L)
    }, afterMs)
  }

  // A minute without words ends the reply as a second press would (owner's request, 2026-11-29);
  // before, only the 3-minute limit did. Words are what the recognizer makes of the sound.
  private const val QUIET_END_MS = 60_000L
  private var wordsAt = 0L
  private val quietCheck = object : Runnable {
    override fun run() {
      if (!isRecording) return
      if (SystemClock.elapsedRealtime() - wordsAt < QUIET_END_MS) {
        main.postDelayed(this, 5_000)
        return
      }
      listenContext?.let { RemoteHub.log(it, "Voice: a minute without words, so the reply ends") }
      stop()
    }
  }

  private fun heardWords() {
    wordsAt = SystemClock.elapsedRealtime()
  }

  /** The watch's second press: the recording ends and the reply goes out. */
  fun stop() {
    if (!isRecording) return
    isRecording = false
    pumping = false
    val speech = recognizer
    // Ended before the tone, while nothing records yet: nothing to send. Build 104 waited here
    // for a recognizer that never started and ignored every press for 4 minutes.
    if (speech == null && record == null) {
      listenContext?.let { finish(it, null, "Anulowano") }
      return
    }
    // The end of the audio closes the recognizer's session; this is in case it does not.
    main.postDelayed({ if (recognizer === speech) speech?.stopListening() }, 4_000)
  }

  /** The Puck was let go. */
  fun release() = stop()

  /** The Puck held 3 s: the words go to [to], the router, whichever session is selected. */
  fun toRouter(context: Context, to: SessionHub.Session) {
    if (!isRecording) return
    target = to
    byWord = false
    RemoteHub.log(context, "Voice: words go to the router ${to.paneKey}")
    tone(ROUTER_TONE)
  }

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
      RemoteHub.log(context, "Voice: recording ended, loudest sample $loudest")
      // Three minutes without a second press: the recording ends as if it had come.
      main.post {
        if (isRecording) {
          timedOut = true
          stop()
        }
      }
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
      // Punctuation and capitals, as the keyboard's dictation gives (owner, 2026-11-29).
      .putExtra(RecognizerIntent.EXTRA_ENABLE_FORMATTING, RecognizerIntent.FORMATTING_OPTIMIZE_QUALITY)
    val speech = SpeechRecognizer.createSpeechRecognizer(context)
    recognizer = speech
    val segments = mutableListOf<String>()
    var lastPartial: String? = null
    fun textOf(bundle: Bundle?) = bundle?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
      ?.firstOrNull()?.trim()?.takeIf { it.isNotEmpty() }
    // The segments heard so far, then what is still only partial (it was not followed by a pause).
    // Each part as a sentence, for recognizers (and partial results) that leave formatting out.
    fun heard(): String? {
      val parts = (segments + listOfNotNull(lastPartial)).map { part ->
        val text = part.trim().replaceFirstChar { it.titlecase() }
        if (text.isEmpty() || text.last() in ".?!…") text else "$text."
      }
      return parts.joinToString(" ").trim().takeIf { it.isNotEmpty() }
    }
    speech.setRecognitionListener(object : RecognitionListener {
      override fun onSegmentResults(segmentResults: Bundle) {
        textOf(segmentResults)?.let {
          segments += it
          heardWords()
        }
        lastPartial = null
      }

      override fun onEndOfSegmentedSession() {
        RemoteHub.log(context, "Voice: end of session, ${segments.size} segment(s), partial '${lastPartial ?: ""}'")
        finish(context, heard(), null)
      }

      override fun onResults(results: Bundle?) {
        textOf(results)?.let { segments += it }
        lastPartial = null
        RemoteHub.log(context, "Voice: results ${results?.keySet()}")
        finish(context, heard(), null)
      }

      override fun onPartialResults(partialResults: Bundle?) {
        textOf(partialResults)?.let {
          if (it != lastPartial) heardWords()
          lastPartial = it
        }
      }

      override fun onError(error: Int) {
        RemoteHub.log(context, "Voice: recognizer error $error")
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
    heardWords()
    main.removeCallbacks(quietCheck)
    main.postDelayed(quietCheck, 5_000)
  }

  /**
   * The headset's own button ends the reply (owner's request, 2026-11-29). The reply records in a
   * virtual call, where one click on the Shokz means "end call": Android then closes the call
   * channel (`HeadsetSystemInterface.hangupCall`), and that counts as the second press. A channel
   * lost otherwise, such as the headset going out of range, ends the reply the same way.
   */
  private var callChannel: BroadcastReceiver? = null
  private var callChannelOpen = false

  private fun watchCallChannel(context: Context) {
    if (callChannel != null) return
    callChannelOpen = false
    val receiver = object : BroadcastReceiver() {
      override fun onReceive(receiverContext: Context, intent: Intent) {
        if (isInitialStickyBroadcast) return
        val open = when (intent.action) {
          BluetoothHeadset.ACTION_AUDIO_STATE_CHANGED ->
            when (intent.getIntExtra(BluetoothProfile.EXTRA_STATE, -1)) {
              BluetoothHeadset.STATE_AUDIO_CONNECTED -> true
              BluetoothHeadset.STATE_AUDIO_DISCONNECTED -> false
              else -> null
            }
          AudioManager.ACTION_SCO_AUDIO_STATE_UPDATED ->
            when (intent.getIntExtra(AudioManager.EXTRA_SCO_AUDIO_STATE, -1)) {
              AudioManager.SCO_AUDIO_STATE_CONNECTED -> true
              AudioManager.SCO_AUDIO_STATE_DISCONNECTED -> false
              else -> null
            }
          else -> null
        } ?: return
        RemoteHub.log(
          context,
          "Voice: call channel ${if (open) "open" else "closed"} (${intent.action?.substringAfterLast('.')})"
        )
        if (open) {
          callChannelOpen = true
        } else if (callChannelOpen && isRecording) {
          RemoteHub.log(context, "Voice: the headset ended the call, so the reply ends")
          stop()
        }
      }
    }
    val filter = IntentFilter().apply {
      addAction(BluetoothHeadset.ACTION_AUDIO_STATE_CHANGED)
      addAction(AudioManager.ACTION_SCO_AUDIO_STATE_UPDATED)
    }
    // Both are system broadcasts; the Bluetooth one comes from another process, which a receiver
    // that is not exported would not hear.
    ContextCompat.registerReceiver(context, receiver, filter, ContextCompat.RECEIVER_EXPORTED)
    callChannel = receiver
  }

  private fun unwatchCallChannel(context: Context) {
    val receiver = callChannel ?: return
    callChannel = null
    runCatching { context.applicationContext.unregisterReceiver(receiver) }
  }

  private fun finish(context: Context, text: String?, error: String?) {
    main.post {
      if (!busy) return@post
      unwatchCallChannel(context)
      main.removeCallbacks(quietCheck)
      val wasRecording = isRecording
      isRecording = false
      pumping = false
      runCatching { record?.stop() }
      record?.release()
      record = null
      recognizer?.destroy()
      recognizer = null
      RemoteHub.log(context, "Voice: ${text ?: error ?: "nothing heard"}")
      if (text != null) RemoteHub.spokeAt = SystemClock.elapsedRealtime()
      // The end tone, still in the call channel, then speech in the normal one.
      if (!wasRecording || text != null) tone(END_TONE)
      main.postDelayed({
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
          (context.getSystemService(Context.AUDIO_SERVICE) as AudioManager).clearCommunicationDevice()
        }
        ReplyCall.end()
      }, 500)
      val to = target
      val routedByWord = byWord
      target = null
      byWord = false
      // A moment for the headset to leave the call mode before speaking again.
      main.postDelayed({
        when {
          text != null && to != null -> SessionHub.reply(to.paneKey, text, routedByWord) { ok, message ->
            RemoteHub.log(context, "Reply to ${to.paneKey}${if (routedByWord) " (Orka decides)" else ""}: $ok $message")
            // The session just written to becomes the current one (owner, 2026-11-30).
            // Quiet: what was sent is said back now, and a restart of the watch's player holds it up.
            // Words for the router may have gone elsewhere: the new message there moves the selection.
            if (ok && !routedByWord) RemoteHub.follow(context, to.paneKey, "Odpowiedź", quiet = true)
            val said = when {
              // JS says where the words went and what was sent.
              to.router || routedByWord -> message
              ok -> "${RemoteVoice.pauseAfter("Wysłałem do ${to.title}")}$text"
              else -> "Nie wysłałem do ${to.title}. ${RemoteVoice.pauseAfter(message)}Treść: $text"
            }
            RemoteHub.say(context, said) { done(context) }
          }
          text != null -> RemoteHub.say(context, "Usłyszałem: $text") { done(context) }
          else -> RemoteHub.say(
            context,
            error ?: if (timedOut) "Nagrywanie przerwane po 3 minutach, nic nie wysłałem" else "Nic nie usłyszałem"
          ) { done(context) }
        }
      }, 1_000)
    }
  }

  private fun done(context: Context) {
    busy = false
    releaseFocus(context)
  }

  /**
   * Holds the sound for the whole reply, as a call does: YouTube, music and Orca's own reading
   * pause (owner's request, 2026-11-28) and come back once the reply has been read back.
   */
  private fun holdFocus(context: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val audio = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    val request = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_EXCLUSIVE)
      .setAudioAttributes(
        AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
          .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
          .build()
      )
      .setOnAudioFocusChangeListener { }
      .build()
    focus = request
    RemoteHub.log(context, "Voice: focus ${audio.requestAudioFocus(request)}")
  }

  private fun releaseFocus(context: Context) {
    val request = focus ?: return
    focus = null
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      (context.getSystemService(Context.AUDIO_SERVICE) as AudioManager).abandonAudioFocusRequest(request)
    }
  }

  /**
   * Soft tones of the given pitches (Hz) and lengths (ms) with short gaps, in the call channel.
   * Build 100's loud 1 kHz beep was unpleasant (owner, 2026-11-28): lower, quieter, slow fades.
   */
  private fun tone(notes: List<Pair<Int, Int>>) {
    Thread {
      runCatching {
        val rate = 16_000
        val gap = rate / 12
        val total = notes.sumOf { it.second * rate / 1000 } + gap * (notes.size - 1)
        val pcm = ShortArray(total)
        var at = 0
        notes.forEachIndexed { index, (hz, ms) ->
          val n = ms * rate / 1000
          val edge = rate * 40 / 1000
          for (i in 0 until n) {
            // 40 ms fades in and out, and a softer second harmonic, for a round tone.
            val fade = minOf(1.0, i.toDouble() / edge, (n - i).toDouble() / edge)
            val wave = sin(2 * PI * hz * i / rate) + 0.25 * sin(4 * PI * hz * i / rate)
            pcm[at + i] = (wave * 3200 * fade).toInt().toShort()
          }
          at += n + if (index < notes.size - 1) gap else 0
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
