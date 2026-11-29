package expo.modules.orcavoicebackground

import android.content.Context
import android.os.Handler
import android.os.Looper

/** What a remote asks of [RemoteHub]; a remote turns its own gestures into these. */
sealed interface RemoteCommand {
  /** Reads the selected session's last message. */
  data object ReadLast : RemoteCommand

  /** Stops the reader and Orca Remote's own voice ("Wysłałem do …", a session's name). */
  data object StopReading : RemoteCommand

  /** Moves the selection [by] sessions (-1: back), says its name, then shows it on the watch. */
  data class Select(val by: Int) : RemoteCommand

  /** Says which session is selected. */
  data object SaySelected : RemoteCommand

  /** Records a spoken reply for [to]; it goes out when [FinishReply] ends it. */
  data class RecordReply(val to: ReplyTarget) : RemoteCommand

  /** While a reply records, its words go to the router chat instead. */
  data object SendToRouter : RemoteCommand

  /** Ends the reply that records; the reply then goes out and is read back. */
  data object FinishReply : RemoteCommand

  /** The microphone test: hears for a few seconds and repeats it, sends nothing. */
  data object MicrophoneTest : RemoteCommand
}

/** Where a recorded reply goes. */
sealed interface ReplyTarget {
  /** The session the remotes act on ([RemoteSelection]). */
  data object Selected : ReplyTarget

  /** The router chat when there is one, else the selected session. */
  data object RouterOrSelected : ReplyTarget

  /** One session, such as the one the watch shows. */
  data class Session(val session: CarData.Session) : ReplyTarget
}

/**
 * Orca Voice fork: the one core every remote talks to (voice/ARCHITECTURE.md, "Po przebudowie",
 * step 1, 2026-11-29). A remote sends [RemoteCommand]s here and calls no other remote. For now the
 * core runs the same code the remotes called themselves, so they do what they did before. The
 * next steps move the selection, Orca Remote's voice, the log and the state into the core.
 */
object RemoteHub {
  private const val NO_SESSION = "Nie ma sesji, na którą mogę odpowiedzieć."
  private const val MICROPHONE_TEST_MS = 8_500L

  private val main = Handler(Looper.getMainLooper())

  /** True from a reply's start tone until it ends: the next press ends the recording. */
  val recording: Boolean get() = PhoneVoiceTest.isRecording

  /** True from a reply's start until it was sent and said back. */
  val busy: Boolean get() = PhoneVoiceTest.isBusy

  /** Whether the reader or Orca Remote's own voice is talking. */
  val talking: Boolean get() = CarData.readerState == "reading" || GarminRemote.isSpeaking()

  /**
   * Runs [command] for the remote named [from] (the log's "Puck", "Zegarek", "Słuchawki"). False
   * when it could not start: a reply without a session to go to, which is said aloud instead.
   */
  fun command(context: Context, command: RemoteCommand, from: String): Boolean {
    GarminRemote.note(context, "$from → ${describe(command)}")
    when (command) {
      RemoteCommand.ReadLast -> CarData.read(RemoteSelection.current()?.paneKey)
      RemoteCommand.StopReading -> {
        if (CarData.readerState == "reading") ReadAloudControls.send(ReadAloudControls.STOP_READING, from)
        if (GarminRemote.isSpeaking()) GarminRemote.stopSpeaking()
      }
      is RemoteCommand.Select -> {
        val next = RemoteSelection.step(command.by)
        // The name first, the watch after: restarting the watch's player held the speech up for
        // 5 to 9 seconds (log, 2026-11-29). A press that cuts the name short moves on, and only
        // the last name said moves the watch.
        GarminRemote.say(context, next?.let { "${it.title}, ${it.project}" } ?: "Nie ma sesji.") {
          GarminRemote.showSelected()
        }
      }
      RemoteCommand.SaySelected -> {
        val selected = RemoteSelection.current()
        GarminRemote.say(context, selected?.let { "Wybrana: ${it.title}, ${it.project}" } ?: "Nie ma sesji.")
      }
      is RemoteCommand.RecordReply -> {
        val target = when (val to = command.to) {
          ReplyTarget.Selected -> RemoteSelection.current()
          ReplyTarget.RouterOrSelected ->
            CarData.sessions.firstOrNull { it.router && it.canReply } ?: RemoteSelection.current()
          is ReplyTarget.Session -> to.session
        }
        if (target == null) {
          GarminRemote.say(context, NO_SESSION)
          return false
        }
        PhoneVoiceTest.listen(context, target)
      }
      RemoteCommand.SendToRouter ->
        CarData.sessions.firstOrNull { it.router }?.let { PhoneVoiceTest.toRouter(context, it) }
      RemoteCommand.FinishReply -> PhoneVoiceTest.stop()
      RemoteCommand.MicrophoneTest -> {
        PhoneVoiceTest.listen(context, null)
        main.postDelayed({ PhoneVoiceTest.stop() }, MICROPHONE_TEST_MS)
      }
    }
    return true
  }

  // Short, for the log on the Controls screen; a session by its pane key, not all its fields.
  private fun describe(command: RemoteCommand): String = when (command) {
    is RemoteCommand.Select -> "Select(${if (command.by > 0) "+" else ""}${command.by})"
    is RemoteCommand.RecordReply -> when (val to = command.to) {
      ReplyTarget.Selected -> "RecordReply(selected)"
      ReplyTarget.RouterOrSelected -> "RecordReply(router or selected)"
      is ReplyTarget.Session -> "RecordReply(${to.session.paneKey})"
    }
    else -> command.toString()
  }
}
