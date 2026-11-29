package expo.modules.orcavoicebackground

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioDeviceInfo
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioTrack
import android.os.Handler
import android.os.Looper
import kotlin.random.Random

/**
 * Orca Voice fork: wakes a Bluetooth headset before Orca speaks (owner's request, 2026-11-29).
 * The owner's headset sleeps after a few silent seconds and cuts off the first second of what
 * plays next. So after a silence, and only on a Bluetooth headset (not in Android Auto), a second
 * of noise too quiet to hear plays first, and the speech follows it.
 */
object AudioWarmup {
  private const val WARM_MS = 1000L
  // Longer than this without Orca's audio, and the headset may be asleep.
  private const val IDLE_MS = 3000L
  private const val SAMPLE_RATE = 16_000
  // About -75 dB: never heard, but a stream that is not digital silence.
  private const val LEVEL = 6

  private val main = Handler(Looper.getMainLooper())
  @Volatile private var lastPlayedAt = 0L
  private var track: AudioTrack? = null

  private val samples: ShortArray by lazy {
    val random = Random(7)
    ShortArray((SAMPLE_RATE * WARM_MS / 1000).toInt()) { random.nextInt(-LEVEL, LEVEL + 1).toShort() }
  }

  /** Orca played or is playing audio; the headset is awake for a while. */
  fun played() {
    lastPlayedAt = System.currentTimeMillis()
  }

  /** Whether the next speech needs the headset woken first. */
  fun needed(context: Context): Boolean {
    if (System.currentTimeMillis() - lastPlayedAt < IDLE_MS) return false
    if (SessionHub.sessionActive) return false
    val audio = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return false
    // Music playing keeps the headset awake.
    if (audio.isMusicActive) return false
    return audio.getDevices(AudioManager.GET_DEVICES_OUTPUTS).any {
      it.type == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP || it.type == AudioDeviceInfo.TYPE_BLE_HEADSET
    }
  }

  /** Plays the quiet second with [attributes] (the speech's own), then runs [then] on the main thread. */
  fun play(attributes: AudioAttributes, then: () -> Unit) {
    main.post {
      stop()
      val pcm = samples
      val built = runCatching {
        AudioTrack.Builder()
          .setAudioAttributes(attributes)
          .setAudioFormat(
            AudioFormat.Builder()
              .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
              .setSampleRate(SAMPLE_RATE)
              .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
              .build()
          )
          .setTransferMode(AudioTrack.MODE_STATIC)
          .setBufferSizeInBytes(pcm.size * 2)
          .build()
      }.getOrNull()
      if (built == null || built.write(pcm, 0, pcm.size) != pcm.size || runCatching { built.play() }.isFailure) {
        built?.release()
        then()
        return@post
      }
      track = built
      played()
      main.postDelayed({
        if (track === built) stop()
        played()
        then()
      }, WARM_MS)
    }
  }

  /** Ends a warm-up early; its [then] still runs when its time is up. */
  fun stop() {
    track?.let {
      runCatching { it.stop() }
      it.release()
    }
    track = null
  }
}
