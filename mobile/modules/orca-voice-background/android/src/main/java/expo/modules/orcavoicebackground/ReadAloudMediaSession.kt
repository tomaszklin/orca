package expo.modules.orcavoicebackground

import android.content.Context
import android.content.Intent
import android.media.MediaMetadata
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.KeyEvent

/**
 * Orca Voice fork: the headset and steering-wheel buttons while something is read (owner's
 * request, 2026-10-28): play/pause, next message, previous message, all handed to JS through
 * [ReadAloudControls] like the notification's buttons.
 *
 * Android gives those buttons to the session of the app that last started playing audio. The
 * speech itself plays in the TTS engine's own process, so when reading starts a tenth of a second
 * of silence is played here, which makes this session the one that gets them over a music app.
 * The session lives only while there is something to read, and goes 10 minutes into a pause, so
 * afterwards the buttons belong to the music again.
 */
internal object ReadAloudMediaSession {
  private const val RELEASE_PAUSED_AFTER_MS = 10 * 60_000L
  private const val ACTIONS = PlaybackState.ACTION_PLAY or PlaybackState.ACTION_PAUSE or
    PlaybackState.ACTION_PLAY_PAUSE or PlaybackState.ACTION_STOP or
    PlaybackState.ACTION_PLAY_FROM_MEDIA_ID

  private val handler = Handler(Looper.getMainLooper())
  private var session: MediaSession? = null
  private var lastState: String? = null
  // Kept while Android Auto browses Orca (CarMediaBrowser); with nothing read it shows paused there.
  private var kept = false
  private var pauseHoldPending = false
  private val releasePaused = Runnable {
    pauseHoldPending = false
    if (!kept) release()
  }

  // The controller's app (Android Auto, the system for a headset), so the log says who pressed it.
  private fun caller(): String? = if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) null
  else runCatching { session?.currentControllerInfo?.packageName }.getOrNull()

  private var appContext: Context? = null

  private fun keyOf(intent: Intent): KeyEvent? =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      intent.getParcelableExtra(Intent.EXTRA_KEY_EVENT, KeyEvent::class.java)
    } else {
      @Suppress("DEPRECATION")
      intent.getParcelableExtra(Intent.EXTRA_KEY_EVENT)
    }

  private val callback = object : MediaSession.Callback() {
    /**
     * Each key goes to the phone's log, which shows what the headset sends. A double click on the
     * Shokz is Next, and while Orca reads it always moves on (owner, 2026-11-29): with no message
     * waiting the reading ends, and the next new one is read as it comes. The session offers Next
     * only with a message waiting, so a car keeps its button dimmed, and Android would drop the key.
     */
    override fun onMediaButtonEvent(mediaButtonIntent: Intent): Boolean {
      val key = keyOf(mediaButtonIntent)
      if (key != null && key.action == KeyEvent.ACTION_DOWN) {
        val tested = appContext?.let {
          RemoteHub.log(it, "Headset key: ${KeyEvent.keyCodeToString(key.keyCode)} from ${caller()}, $lastState")
          RemoteHub.onlyLogged(it, HeadsetRemote.name, KeyEvent.keyCodeToString(key.keyCode).removePrefix("KEYCODE_"))
        } == true
        if (tested) return true
        val offered = session?.controller?.playbackState?.actions ?: 0L
        if (
          key.keyCode == KeyEvent.KEYCODE_MEDIA_NEXT && lastState == "reading" &&
          (offered and PlaybackState.ACTION_SKIP_TO_NEXT) == 0L
        ) {
          onSkipToNext()
          return true
        }
      }
      // Test mode takes the key's release too, so nothing acts on it.
      if (key != null && RemoteHub.testMode) return true
      return super.onMediaButtonEvent(mediaButtonIntent)
    }

    override fun onPlay() = ReadAloudControls.send(ReadAloudControls.PLAY, caller())
    override fun onPause() = ReadAloudControls.send(ReadAloudControls.PAUSE, caller())
    override fun onSkipToNext() = ReadAloudControls.send(ReadAloudControls.NEXT, caller())
    override fun onSkipToPrevious() = ReadAloudControls.send(ReadAloudControls.PREVIOUS, caller())
    override fun onStop() = ReadAloudControls.send(ReadAloudControls.STOP_READING, caller())
    override fun onPlayFromMediaId(mediaId: String?, extras: Bundle?) = CarMediaBrowser.play(mediaId)
  }

  /** `state`: "idle", "reading", "paused" or "stopped"; `title` is what a car's display shows. */
  fun update(context: Context, state: String, title: String?, previous: Boolean, next: Boolean) {
    val app = context.applicationContext
    // Skips offered only when there is somewhere to skip to, so a car greys them out otherwise.
    val actions = ACTIONS or
      (if (previous) PlaybackState.ACTION_SKIP_TO_PREVIOUS else 0L) or
      (if (next) PlaybackState.ACTION_SKIP_TO_NEXT else 0L)
    // Stopped, messages wait for Play: the headset keeps it for as long as it keeps a pause.
    val session = if (state == "stopped") "paused" else state
    handler.post { apply(app, session, title, actions) }
  }

  /** Gives the buttons back, e.g. when the app's JS goes away. */
  fun end() {
    handler.post {
      lastState = null
      release()
    }
  }

  /** Main thread: the session for [CarMediaBrowser]. */
  fun keep(context: Context): MediaSession.Token {
    kept = true
    return (session ?: create(context.applicationContext).also { idle(it) }).sessionToken
  }

  /** Main thread: the car is gone; a pause still inside its 10 minutes is left to its timer. */
  fun letGo() {
    kept = false
    if (lastState != "reading" && !(lastState == "paused" && pauseHoldPending)) release()
  }

  private fun create(context: Context): MediaSession =
    MediaSession(context, "OrcaVoiceReadAloud").also {
      appContext = context
      // Before Android 8 a session without these flags gets no headset buttons.
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
        @Suppress("DEPRECATION")
        it.setFlags(
          MediaSession.FLAG_HANDLES_MEDIA_BUTTONS or MediaSession.FLAG_HANDLES_TRANSPORT_CONTROLS
        )
      }
      it.setCallback(callback, handler)
      session = it
    }

  /** Kept for the car with nothing read: paused, so the car still shows Orca. */
  private fun idle(media: MediaSession) {
    media.setPlaybackState(
      PlaybackState.Builder()
        .setActions(ACTIONS)
        .setState(PlaybackState.STATE_PAUSED, PlaybackState.PLAYBACK_POSITION_UNKNOWN, 1f)
        .build()
    )
    media.setMetadata(
      MediaMetadata.Builder()
        .putString(MediaMetadata.METADATA_KEY_TITLE, "Orca")
        .putString(MediaMetadata.METADATA_KEY_ARTIST, "Orca")
        .build()
    )
    if (!media.isActive) media.isActive = true
  }

  private fun release() {
    handler.removeCallbacks(releasePaused)
    pauseHoldPending = false
    if (kept) {
      session?.let { idle(it) }
      return
    }
    session?.let {
      it.isActive = false
      it.release()
    }
    session = null
  }

  private fun apply(context: Context, state: String, title: String?, actions: Long) {
    val previous = lastState
    lastState = state
    if (state != "reading" && state != "paused") {
      release()
      return
    }
    // Released after a long pause: only reading again takes the buttons back from the music app.
    if (state == "paused" && previous == "paused" && session == null) return
    // A paused status that only changed (a new message waiting) keeps the release timer running.
    val stillPaused = state == "paused" && previous == "paused"
    if (!stillPaused) {
      handler.removeCallbacks(releasePaused)
      pauseHoldPending = false
    }
    val existing = session
    val media = existing ?: create(context)
    val wasPlaying = existing?.controller?.playbackState?.state == PlaybackState.STATE_PLAYING
    val playing = state == "reading"
    media.setPlaybackState(
      PlaybackState.Builder()
        .setActions(actions)
        .setState(
          if (playing) PlaybackState.STATE_PLAYING else PlaybackState.STATE_PAUSED,
          PlaybackState.PLAYBACK_POSITION_UNKNOWN,
          1f
        )
        .build()
    )
    media.setMetadata(
      MediaMetadata.Builder()
        .putString(MediaMetadata.METADATA_KEY_TITLE, title ?: "Orca")
        .putString(MediaMetadata.METADATA_KEY_ARTIST, "Orca")
        .build()
    )
    if (!media.isActive) media.isActive = true
    if (playing && !wasPlaying) claimButtons()
    if (!playing && !stillPaused) {
      handler.postDelayed(releasePaused, RELEASE_PAUSED_AFTER_MS)
      pauseHoldPending = true
    }
  }

  private fun claimButtons() {
    val track = ReadAloudChime.silence(ReadAloudSpeech.attributes) ?: return
    if (runCatching { track.play() }.isFailure) {
      track.release()
      return
    }
    handler.postDelayed({
      runCatching { track.stop() }
      track.release()
    }, 400)
  }
}
