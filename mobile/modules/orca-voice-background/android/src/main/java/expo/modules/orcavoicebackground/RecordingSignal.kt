package expo.modules.orcavoicebackground

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import kotlin.math.PI
import kotlin.math.sin

/**
 * Orca Voice fork: the recording signal, repeated until the owner lets the button go (owner,
 * 2026-12-18). The single start tone was often not heard: the headset's call channel opens a moment
 * after Orca thinks it is ready, and a tone played into it before then is lost. A beat repeats in the
 * call channel instead, so at least some of it is heard, until [stop]. [VoiceReply] decides when.
 *
 * The notes are soft, as the start tone was (owner, 2026-11-28): a low level, a softer second
 * harmonic and 30 ms fades. A stop fades the note that plays, so there is no click.
 */
internal object RecordingSignal {
  private const val RATE = 16_000
  // Written 20 ms at a time, so a stop comes within about one chunk and the device's buffer.
  private const val CHUNK = RATE / 50
  private const val FADE = RATE * 30 / 1000
  private const val GAP_MS = 80

  /** The start tone (G5), shorter, then a rest: one beat. */
  val START: List<Pair<Int, Int>> = listOf(784 to 300)

  /** Three quick rising notes (C5, E5, G5): the words go to the router. */
  val ROUTER: List<Pair<Int, Int>> = listOf(523 to 80, 659 to 80, 784 to 160)

  // The rest after each beat.
  private const val REST_MS = 350

  @Volatile private var player: Thread? = null
  @Volatile private var beat: ShortArray = beatOf(START)
  @Volatile private var beatsPlayed = 0

  /** How many whole beats were written since [start]. */
  val beats: Int get() = beatsPlayed

  /** Whether the signal repeats. */
  val playing: Boolean get() = player != null

  /** Repeats [notes] and a rest until [stop]. */
  fun start(notes: List<Pair<Int, Int>>) {
    stop()
    beat = beatOf(notes)
    beatsPlayed = 0
    val thread = Thread { play() }
    player = thread
    thread.start()
  }

  /** The next beats play [notes] (the router's), if the signal still repeats. */
  fun change(notes: List<Pair<Int, Int>>) {
    beat = beatOf(notes)
  }

  /** Stops it; the note that plays fades out. Safe at any time. */
  fun stop() {
    player = null
  }

  private fun play() {
    val me = Thread.currentThread()
    val track = runCatching {
      AudioTrack.Builder()
        .setAudioAttributes(
          AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build()
        )
        .setAudioFormat(
          AudioFormat.Builder()
            .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
            .setSampleRate(RATE)
            .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
            .build()
        )
        .setBufferSizeInBytes(
          maxOf(
            AudioTrack.getMinBufferSize(RATE, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT),
            CHUNK * 2 * 2
          )
        )
        .setTransferMode(AudioTrack.MODE_STREAM)
        .build()
    }.getOrNull()
    if (track == null) {
      if (player === me) player = null
      return
    }
    runCatching {
      track.play()
      var current = beat
      var at = 0
      while (player === me) {
        val end = minOf(at + CHUNK, current.size)
        track.write(current, at, end - at)
        at = end
        if (at >= current.size) {
          at = 0
          beatsPlayed++
          current = beat
        }
      }
      // The rest of the note, fading out; then what is written plays out before the track stops.
      val tail = ShortArray(FADE) { i ->
        val sample = if (at + i < current.size) current[at + i].toInt() else 0
        (sample * (FADE - i) / FADE).toShort()
      }
      track.write(tail, 0, tail.size)
      track.stop()
    }
    track.release()
  }

  // One beat: the notes with short gaps, then the rest.
  private fun beatOf(notes: List<Pair<Int, Int>>): ShortArray {
    val gap = RATE * GAP_MS / 1000
    val rest = RATE * REST_MS / 1000
    val total = notes.sumOf { it.second * RATE / 1000 } + gap * (notes.size - 1) + rest
    val pcm = ShortArray(total)
    var at = 0
    notes.forEachIndexed { index, (hz, ms) ->
      val n = ms * RATE / 1000
      for (i in 0 until n) {
        val fade = minOf(1.0, i.toDouble() / FADE, (n - i).toDouble() / FADE)
        val wave = sin(2 * PI * hz * i / RATE) + 0.25 * sin(4 * PI * hz * i / RATE)
        pcm[at + i] = (wave * 3200 * fade).toInt().toShort()
      }
      at += n + if (index < notes.size - 1) gap else 0
    }
    return pcm
  }
}
