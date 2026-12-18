package expo.modules.orcavoicebackground

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import java.util.Locale
import org.json.JSONObject

/** What a remote asks of [RemoteHub]; a remote turns its own gestures into these. */
sealed interface RemoteCommand {
  /** Reads the current session's last message ([RemoteHub.current]). */
  data object ReadLast : RemoteCommand

  /** Stops the reader and Orca Remote's own voice ("Wysłałem do …", a session's name). */
  data object StopReading : RemoteCommand

  /** Moves the selection [by] sessions (-1: back), says its name, then shows it on the watch. */
  data class Select(val by: Int) : RemoteCommand

  /** Says which session is current ([RemoteHub.current]). */
  data object SaySelected : RemoteCommand

  /**
   * Records a spoken reply for [to]; it goes out when [FinishReply] ends it. [held]: the remote
   * reports when its button is let go ([ReleaseHold]), and the recording signal repeats until then.
   */
  data class RecordReply(val to: ReplyTarget, val held: Boolean = false) : RemoteCommand

  /** While a reply records, its words go to the router chat instead. */
  data object SendToRouter : RemoteCommand

  /** Ends the reply that records; the reply then goes out and is read back. */
  data object FinishReply : RemoteCommand

  /** The hold that started a reply ended (the Puck was let go): the signal stops, the name is said. */
  data object ReleaseHold : RemoteCommand

  /** The microphone test: hears for a few seconds and repeats it, sends nothing. */
  data object MicrophoneTest : RemoteCommand

  /** A reader button as it is, one of [ReadAloudControls]' controls (the car's play, pause, stop). */
  data class Reader(val control: String) : RemoteCommand

  /** Reads one message ([messageId]) of a session, or its last one. */
  data class ReadMessage(val paneKey: String?, val messageId: String? = null) : RemoteCommand

  /** Follows a session's turn live, or stops (null); [announce]: the reader says so. */
  data class FollowLive(val paneKey: String?, val announce: Boolean = false) : RemoteCommand

  /** Sends a reply already in words (the car dictates its own); [done] hears how it went. */
  data class SendReply(val paneKey: String, val text: String, val done: (Boolean, String) -> Unit) : RemoteCommand

  /** Closes an Orca chat ("Orka zamknij sesję" in the car; owner, 2026-12-10); [done] hears how it went. */
  data class CloseSession(val paneKey: String, val done: (Boolean, String) -> Unit) : RemoteCommand

  /** A new Claude chat in [project] on [hostId]; [done] gets its pane key, or why it failed. */
  data class NewSession(
    val hostId: String,
    val project: String,
    val announce: Boolean,
    val done: (Boolean, String) -> Unit
  ) : RemoteCommand
}

/** What changed among the things the remotes show; [RemoteHub.subscribe] passes it on. */
sealed interface RemoteEvent {
  /** The computer's sessions changed: a new list, a new state or a new reply. */
  data object SessionsChanged : RemoteEvent

  /** An agent replied: a new message tops the list of recent ones. */
  data object AgentReplied : RemoteEvent

  /**
   * The remote named [from] moved the selection; the other remotes show the new one. [quiet]: it
   * followed a sent or read message ([RemoteHub.follow]), so the watch takes it without restarting
   * its player, which would hold up the reading.
   */
  data class SelectionMoved(val from: String, val quiet: Boolean = false) : RemoteEvent
}

/** Where a recorded reply goes. */
sealed interface ReplyTarget {
  /** The session the owner heard last ([RemoteHub.current]). */
  data object Selected : ReplyTarget

  /**
   * The selected session, or the router chat for words that start with "Orka" (owner, 2026-12-13;
   * before, always the router when there was one). JS decides once the words are known.
   */
  data object RouterOrSelected : ReplyTarget

  /** One session, such as the one the watch shows. */
  data class Session(val session: SessionHub.Session) : ReplyTarget
}

/**
 * Orca Voice fork: the one core every remote talks to (voice/ARCHITECTURE.md, "Po przebudowie").
 * A remote sends [RemoteCommand]s here and calls no other remote. Step 1 (build 131) brought the
 * commands; step 2 (2026-11-29) moved here what the remotes share: the selected session, the log,
 * Orca Remote's own voice ([RemoteVoice]) and the test mode of the Controls screen. Step 3 made the
 * remotes listen ([subscribe]) instead of being called by name when the sessions or the selection
 * change. The commands still run the code the remotes called before, so the remotes do what they did.
 */
object RemoteHub {
  private const val TAG = "OrcaGarmin"
  private const val NO_SESSION = "Nie ma sesji, na którą mogę odpowiedzieć."
  private const val MICROPHONE_TEST_MS = 8_500L

  /** How many sessions the remotes offer (owner, 2026-11-29: 8 left out active sessions). */
  const val MAX_SESSIONS = 20

  /** Every remote's log (Puck, watch, headset, voice), on the Controls screen; adb reads it too. */
  const val LOG_FILE = "garmin-remote.log"
  private const val OLDER_LOG_FILE = "garmin-remote.old.log"

  private val main = Handler(Looper.getMainLooper())
  private val listeners = java.util.concurrent.CopyOnWriteArrayList<(RemoteEvent) -> Unit>()

  // ---- Events the remotes listen to

  /** [listener] hears every [RemoteEvent] from now on, on the sender's thread; the result stops it. */
  fun subscribe(listener: (RemoteEvent) -> Unit): () -> Unit {
    listeners.add(listener)
    return { listeners.remove(listener) }
  }

  /** Tells every listening remote that [event] happened; one that fails does not stop the others. */
  fun publish(event: RemoteEvent) {
    for (listener in listeners) {
      try {
        listener(event)
      } catch (e: Exception) {
        Log.w(TAG, "A remote failed on $event", e)
      }
    }
  }

  // ---- State the remotes read

  /** True from a reply's start tone until it ends: the next press ends the recording. */
  val recording: Boolean get() = VoiceReply.isRecording

  /** True from a reply's start until it was sent and said back. */
  val busy: Boolean get() = VoiceReply.isBusy

  /** Whether the reader or Orca Remote's own voice is talking. */
  val talking: Boolean get() = SessionHub.readerState == "reading" || RemoteVoice.isSpeaking()

  /** The pane key the watch or the Puck chose last, if any. */
  @Volatile var selectedKey: String? = null
    private set

  /** The reader making a session current ([follow]'s from). */
  const val FROM_READER = "Czytnik"

  // A reply is sent a moment after the owner spoke it, or up to the router's 150 s later.
  private const val SPOKEN_SEND_MS = 150_000L

  // When the reader last started a message, and when the owner last finished speaking a reply.
  private var readAt = 0L
  @Volatile var spokeAt = 0L

  /**
   * The session the owner last heard or spoke to: the reader's last message, the session a spoken
   * reply went to ("Wysłałem do …"), or one chosen on a remote. The Puck and the headset reply there
   * ([current]). Kept whole (key, computer, name, chat) and across restarts.
   *
   * Owner, 2026-12-18: headset words went to BlendSpace 3D, not to the session just heard. The
   * session heard was on the other computer, which had left the list for a moment, as the list holds
   * only what the computers answered on the last check (the phone's Wi-Fi changed every few seconds);
   * the selection then fell back to the session that replied last. Signals the owner never heard
   * moved it too: every watch signal carries the session the watch shows, and a computer that
   * connected again looked like new messages in all its sessions. Those still move the watch
   * ([selectedKey]), but no longer the replies, and the phone never puts another session in its
   * place on its own: only when its computer lists its sessions without it is it gone.
   */
  @Volatile private var heardSession: SessionHub.Session? = null

  /** The pane key of the session the owner heard last ([current]). */
  val heardKey: String? get() = heardSession?.paneKey

  private const val PREFS = "orca-remote-hub"
  private const val HEARD = "heard-session"
  @Volatile private var appContext: Context? = null

  /** Reads the session heard last before Orca restarted. */
  fun restore(context: Context) {
    appContext = context.applicationContext
    if (heardSession != null) return
    heardSession = runCatching {
      val json = JSONObject(prefs(context).getString(HEARD, null) ?: return)
      SessionHub.Session(
        json.getString("paneKey"),
        json.getString("hostId"),
        json.getString("project"),
        json.getString("title"),
        "",
        null,
        canReply = true,
        chatId = json.optString("chatId").takeIf { it.isNotEmpty() }
      )
    }.getOrNull()
  }

  private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  // Keeps [session] as the one heard, in memory and for the next start.
  private fun keepHeard(session: SessionHub.Session) {
    val before = heardSession
    heardSession = session
    if (before != null && before.paneKey == session.paneKey && before.title == session.title && before.hostId == session.hostId) return
    val json = JSONObject()
      .put("paneKey", session.paneKey)
      .put("hostId", session.hostId)
      .put("project", session.project)
      .put("title", session.title)
      .put("chatId", session.chatId ?: "")
    appContext?.let { prefs(it).edit().putString(HEARD, json.toString()).apply() }
  }

  private fun markHeard(context: Context, session: SessionHub.Session, from: String) {
    if (session.router) return
    appContext = context.applicationContext
    val moved = session.paneKey != heardKey
    keepHeard(session)
    if (moved) log(context, "$from → replies go to: ${session.title}")
  }

  /** The session the watch shows; the watch's own reply goes there. Not what the owner heard. */
  fun select(paneKey: String) {
    selectedKey = paneKey
  }

  /** The owner chose [paneKey] on the remote [from] (the watch's next, previous or menu). */
  fun choose(context: Context, paneKey: String, from: String) {
    selectedKey = paneKey
    choices().firstOrNull { it.paneKey == paneKey }?.let { markHeard(context, it, from) }
  }

  /**
   * The selection follows what the owner just did (owner, 2026-11-30): a message sent to a session,
   * or one read aloud from it, makes that session the current one, so the next reply from the Puck,
   * the watch or the headset goes there. A router stays out: it picks its own target, whose answer
   * then moves the selection when it is read. [quiet]: the watch takes it without restarting its
   * player (its title then stays), as a restart would hold up speech; a sent message shows it.
   * [heard]: the owner heard it (a message read, "Wysłałem do …"), so replies go there too; a message
   * the phone only saw (a new prompt on a computer) moves the watch alone.
   *
   * A message the reader started after the owner spoke wins over the sending of those words, which
   * comes a moment later (owner, 2026-12-13: "Tak, wrzuć" went to the session the words before it
   * were sent to, not to the one just read).
   */
  fun follow(context: Context, paneKey: String, from: String, quiet: Boolean, heard: Boolean) {
    restore(context)
    val now = SystemClock.elapsedRealtime()
    if (from == FROM_READER) {
      readAt = now
    } else if (paneKey != heardKey && spokeAt > 0 && spokeAt < readAt && now - spokeAt < SPOKEN_SEND_MS) {
      log(context, "$from → stays on the session read after the owner spoke")
      return
    }
    // A chat just started goes by a temporary key, which SessionHub finds once the computer lists it;
    // a session whose computer is off the list for a moment, as it was last listed.
    val session = (SessionHub.session(paneKey) ?: SessionHub.lastListed(paneKey))?.takeIf { it.canReply }
      ?: return
    if (session.router) return
    if (heard) markHeard(context, session, from)
    if (paneKey == selectedKey) return
    selectedKey = paneKey
    log(context, "$from → watch shows: ${session.title}")
    publish(RemoteEvent.SelectionMoved(from, quiet = quiet || talking))
  }

  private fun choices() = SessionHub.sessions.filter { it.canReply }.take(MAX_SESSIONS)

  /** The session the watch shows: its or the Puck's choice, else the one that replied last. */
  fun selected(): SessionHub.Session? {
    val sessions = choices()
    return sessions.firstOrNull { it.paneKey == selectedKey }
      // A chat started from a remote, chosen under its temporary key, keeps its place once listed.
      ?: selectedKey?.let { SessionHub.session(it) }?.takeIf { it in sessions }
      ?: SessionHub.recent.firstNotNullOfOrNull { recent -> sessions.firstOrNull { it.paneKey == recent.paneKey } }
      ?: sessions.firstOrNull()
  }

  /**
   * The session the Puck and the headset reply to: the one the owner heard last ([heardKey]). While
   * its computer is off the list (its connection dropped, a check failed, Orca just started), it stays
   * that session: a reply then waits for the computer or says it was not sent. Only a session its
   * computer no longer lists (closed, or its project hidden) gives way to [selected], whose name the
   * owner hears before speaking. With nothing heard yet, [selected].
   */
  fun current(): SessionHub.Session? {
    val known = heardSession ?: return selected()
    SessionHub.session(known.paneKey)?.takeIf { it.canReply && !it.router }?.let {
      keepHeard(it)
      return it
    }
    if (SessionHub.sessions.none { it.hostId == known.hostId }) return known
    appContext?.let { log(it, "${known.title} is gone from its computer's list") }
    return selected()
  }

  // Moves [by] sessions on from the current one (-1: back); its name is said, so it is heard.
  private fun step(context: Context, by: Int, from: String): SessionHub.Session? {
    val sessions = choices()
    if (sessions.isEmpty()) return null
    val at = sessions.indexOf(current()).coerceAtLeast(0)
    val next = sessions[((at + by) % sessions.size + sessions.size) % sessions.size]
    selectedKey = next.paneKey
    markHeard(context, next, from)
    return next
  }

  // ---- Services

  /** Writes [text] to the remotes' log; logcat rotates fast in this app, so a file keeps it. */
  fun log(context: Context, text: String) {
    Log.i(TAG, text)
    try {
      val file = java.io.File(context.getExternalFilesDir(null), LOG_FILE)
      // The older part stays beside it: deleting it lost the lines before an incident (2026-12-18).
      if (file.length() > 64_000) {
        val older = java.io.File(context.getExternalFilesDir(null), OLDER_LOG_FILE)
        older.delete()
        if (!file.renameTo(older)) file.delete()
      }
      val time = java.text.SimpleDateFormat("MM-dd HH:mm:ss.SSS", Locale.US).format(java.util.Date())
      file.appendText("$time $text\n")
    } catch (_: Exception) {
    }
  }

  /** The log's last [lines], oldest first. */
  fun readLog(context: Context, lines: Int): List<String> =
    runCatching { java.io.File(context.getExternalFilesDir(null), LOG_FILE).readLines().takeLast(lines) }
      .getOrDefault(emptyList())

  fun clearLog(context: Context) {
    runCatching { java.io.File(context.getExternalFilesDir(null), LOG_FILE).delete() }
  }

  /**
   * The Controls screen's test mode (owner's request, 2026-11-29): a press is only written to the log
   * as what Orca understood ("TEST Puck: dwa naciśnięcia"), and Orca does nothing else. Off after
   * Orca restarts, so a forgotten test cannot leave the remotes dead on a run.
   */
  @Volatile var testMode = false

  /** True when the test mode is on; then [what] from the remote [from] was only logged. */
  fun onlyLogged(context: Context, from: String, what: String): Boolean {
    if (!testMode) return false
    log(context, "TEST $from: $what")
    return true
  }

  /** Says [text] on Orca Remote's own voice; [then] runs on the main thread once it is said. */
  fun say(context: Context, text: String, then: (() -> Unit)? = null) = RemoteVoice.say(context, text, then)

  // ---- Commands

  /**
   * Runs [command] for the remote named [from] (the log's "Puck", "Zegarek", "Słuchawki"). False
   * when it could not start: a reply without a session to go to, which is said aloud instead.
   */
  fun command(context: Context, command: RemoteCommand, from: String): Boolean {
    // A headset hold may start Orca without its screen, before anything else restored it.
    restore(context)
    log(context, "$from → ${describe(command)}")
    when (command) {
      RemoteCommand.ReadLast -> SessionHub.read(current()?.paneKey)
      RemoteCommand.StopReading -> {
        if (SessionHub.readerState == "reading") ReadAloudControls.send(ReadAloudControls.STOP_READING, from)
        if (RemoteVoice.isSpeaking()) RemoteVoice.stop()
      }
      is RemoteCommand.Select -> {
        val next = step(context, command.by, from)
        // The name first, the watch after: restarting the watch's player held the speech up for
        // 5 to 9 seconds (log, 2026-11-29). A press that cuts the name short moves on, and only
        // the last name said moves the watch.
        say(context, next?.let { "${it.title}, ${it.project}" } ?: "Nie ma sesji.") {
          publish(RemoteEvent.SelectionMoved(from))
        }
      }
      RemoteCommand.SaySelected -> {
        val current = current()
        say(context, current?.let { "Wybrana: ${it.title}, ${it.project}" } ?: "Nie ma sesji.")
      }
      is RemoteCommand.RecordReply -> {
        val target = when (val to = command.to) {
          ReplyTarget.Selected -> current()
          ReplyTarget.RouterOrSelected -> current() ?: SessionHub.sessions.firstOrNull { it.router && it.canReply }
          is ReplyTarget.Session -> to.session
        }
        if (target == null) {
          say(context, NO_SESSION)
          return false
        }
        log(context, "$from → records for ${target.title}")
        VoiceReply.listen(context, target, held = command.held, byWord = command.to == ReplyTarget.RouterOrSelected)
      }
      RemoteCommand.SendToRouter ->
        SessionHub.sessions.firstOrNull { it.router }?.let { VoiceReply.toRouter(context, it) }
      RemoteCommand.FinishReply -> VoiceReply.stop()
      RemoteCommand.ReleaseHold -> VoiceReply.release()
      RemoteCommand.MicrophoneTest -> {
        VoiceReply.listen(context, null)
        main.postDelayed({ VoiceReply.stop() }, MICROPHONE_TEST_MS)
      }
      is RemoteCommand.Reader -> ReadAloudControls.send(command.control, from)
      is RemoteCommand.ReadMessage -> SessionHub.read(command.paneKey, command.messageId)
      is RemoteCommand.FollowLive -> SessionHub.setLive(command.paneKey, command.announce)
      is RemoteCommand.SendReply -> SessionHub.reply(command.paneKey, command.text) { ok, message ->
        if (ok) follow(context, command.paneKey, from, quiet = true, heard = true)
        // The router's answer is what it did, its question or a reply it read: said aloud, as on the
        // watch, since a toast in the car is easy to miss (owner, 2026-12-03).
        if (SessionHub.session(command.paneKey)?.router == true) say(context, message)
        command.done(ok, message)
      }
      is RemoteCommand.NewSession ->
        SessionHub.newSession(command.hostId, command.project, command.announce, command.done)
      // Said aloud too, as a toast in the car is easy to miss.
      is RemoteCommand.CloseSession -> SessionHub.close(command.paneKey) { ok, message ->
        say(context, message)
        command.done(ok, message)
      }
    }
    return true
  }

  // Short, for the log on the Controls screen; a session by its pane key, not all its fields.
  private fun describe(command: RemoteCommand): String = when (command) {
    is RemoteCommand.Select -> "Select(${if (command.by > 0) "+" else ""}${command.by})"
    is RemoteCommand.RecordReply -> {
      val to = when (val target = command.to) {
        ReplyTarget.Selected -> "heard last"
        ReplyTarget.RouterOrSelected -> "heard last, or router after Orka"
        is ReplyTarget.Session -> target.session.paneKey
      }
      "RecordReply($to${if (command.held) ", held" else ""})"
    }
    // Without the words or the callback: the log is for what was asked, not what was said.
    is RemoteCommand.ReadMessage -> "ReadMessage(${command.paneKey})"
    is RemoteCommand.FollowLive -> "FollowLive(${command.paneKey ?: "off"})"
    is RemoteCommand.SendReply -> "SendReply(${command.paneKey})"
    is RemoteCommand.NewSession -> "NewSession(${command.project})"
    is RemoteCommand.CloseSession -> "CloseSession(${command.paneKey})"
    else -> command.toString()
  }
}
