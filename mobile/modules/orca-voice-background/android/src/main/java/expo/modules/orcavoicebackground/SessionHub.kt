package expo.modules.orcavoicebackground

import android.os.Handler
import android.os.Looper
import androidx.car.app.Screen
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import org.json.JSONArray
import org.json.JSONObject

/**
 * Orca Voice fork: the computer's sessions as JS sends them, which every remote and the car's
 * screens read, and their requests back to JS: a reply, a message to read, a new session. Named
 * CarData until step 4 of the remotes refactor (voice/ARCHITECTURE.md, 2026-11-29).
 */
object SessionHub {
  data class Host(val id: String, val name: String, val connected: Boolean)

  /** A project on a host, sessions or not, most recently active first. */
  data class Project(val hostId: String, val name: String)

  data class Session(
    val paneKey: String,
    val hostId: String,
    val project: String,
    val title: String,
    val state: String,
    val snippet: String?,
    val canReply: Boolean,
    /** The router chat: JS picks the session a reply goes to and says how it went. */
    val router: Boolean = false,
    /** The agent's model ("Opus 5.5") and effort ("high"), when the host reports them. */
    val model: String? = null,
    val effort: String? = null,
    /** An Orca chat's session id, which finds a chat started from the car under its own key. */
    val chatId: String? = null
  )

  data class Recent(val id: String, val paneKey: String, val project: String, val at: Long, val snippet: String)

  /** One message of a session's chat, newest first in [history]. */
  data class Message(val id: String, val fromUser: Boolean, val at: Long, val snippet: String)

  private data class Snapshot(
    val hosts: List<Host>,
    val projects: List<Project>,
    val sessions: List<Session>,
    val recent: List<Recent>,
    val live: String?
  )

  @Volatile private var snapshot = Snapshot(emptyList(), emptyList(), emptyList(), emptyList(), null)
  val hosts get() = snapshot.hosts
  val projects get() = snapshot.projects
  val sessions get() = snapshot.sessions
  val recent get() = snapshot.recent
  val live get() = snapshot.live

  /** When JS last sent data; 0 = never, which an empty screen says. */
  @Volatile var updatedAt = 0L
    private set
  @Volatile var readerState = "idle"
    private set
  @Volatile var sessionActive = false
    private set
  // Each session's messages, asked of JS when a car view of the session opens.
  @Volatile private var histories: Map<String, List<Message>> = emptyMap()

  /** JS: `onRemoteRead`, `onRemoteReply`, `onCarLive`, `onCarHistory` and `onCarSession`, with their payloads. */
  @Volatile var listener: ((event: String, payload: Map<String, Any?>) -> Unit)? = null

  // A chat started from the car, until the computer lists it (car-sessions.ts, startedChatKey).
  private const val STARTED_PREFIX = "new:"
  private const val TICK_MS = 8_000L
  private const val TOUCH_MS = 10 * 60_000L
  private const val REPLY_TIMEOUT_MS = 30_000L
  // The router's own turn comes before the reply is sent.
  private const val ROUTER_REPLY_TIMEOUT_MS = 150_000L
  private val main = Handler(Looper.getMainLooper())
  // Main thread only.
  private val screens = mutableSetOf<Screen>()
  private val replies = mutableMapOf<String, (Boolean, String) -> Unit>()
  private val newSessions = mutableMapOf<String, (Boolean, String) -> Unit>()
  private val closes = mutableMapOf<String, (Boolean, String) -> Unit>()
  private var nextReply = 0
  // The car screens poll through the background reader's tick, which JS hears even off screen.
  private val tick = object : Runnable {
    override fun run() {
      ReadAloudTicker.tick()
      main.postDelayed(this, TICK_MS)
    }
  }

  fun set(json: String) {
    val root = JSONObject(json)
    val next = Snapshot(
      objects(root.optJSONArray("hosts")).map {
        Host(it.getString("id"), it.optString("name").ifEmpty { "Orca" }, it.optBoolean("connected"))
      },
      objects(root.optJSONArray("projects")).map { Project(it.getString("hostId"), it.getString("name")) },
      objects(root.optJSONArray("sessions")).map {
        Session(
          it.getString("paneKey"),
          it.optString("hostId"),
          it.optString("project").ifEmpty { "Orca" },
          it.optString("title").ifEmpty { "Agent" },
          it.optString("state"),
          text(it, "snippet"),
          it.optBoolean("canReply"),
          it.optBoolean("router"),
          text(it, "model")?.takeIf { it.isNotEmpty() },
          text(it, "effort")?.takeIf { it.isNotEmpty() },
          text(it, "chatId")?.takeIf { it.isNotEmpty() }
        )
      },
      objects(root.optJSONArray("recent")).map {
        Recent(it.getString("id"), it.optString("paneKey"), it.optString("project"), it.optLong("at"), it.optString("snippet"))
      },
      text(root, "live")
    )
    for (session in next.sessions) listedBefore[session.paneKey] = session
    val first = updatedAt == 0L
    updatedAt = System.currentTimeMillis()
    if (first || next != snapshot) {
      val newest = next.recent.firstOrNull()?.id
      val replied = !first && newest != null && newest != snapshot.recent.firstOrNull()?.id
      snapshot = next
      redraw()
      // The remotes listen (RemoteHub.subscribe): the watch's list, the car's player, the Puck's LED.
      RemoteHub.publish(RemoteEvent.SessionsChanged)
      if (replied) RemoteHub.publish(RemoteEvent.AgentReplied)
    }
  }

  private fun objects(array: JSONArray?): List<JSONObject> =
    if (array == null) emptyList() else (0 until array.length()).mapNotNull { array.optJSONObject(it) }

  private fun text(json: JSONObject, key: String): String? = if (json.isNull(key)) null else json.optString(key)

  /** What the reader says in the phone's notification ("Reading · title · 2 waiting"), or null. */
  @Volatile var readerStatus: String? = null
    private set
  @Volatile var canPrevious = false
    private set
  @Volatile var canNext = false
    private set
  /** Messages waiting to be read, also when the reader is idle. */
  @Volatile var readerWaiting = 0
    private set

  /**
   * The car's dictation is listening: anything that starts reading now is paused at once, as the
   * template code only noticed it when the car asked for a new screen (owner, 2026-12-03: "you read
   * while I was recording").
   */
  @Volatile var dictating = false

  /** The auto-read pause changed: the Reading tab's tile shows it. */
  fun autoReadChanged() = redraw()

  fun setReader(state: String, status: String?, previous: Boolean, next: Boolean, waiting: Int) {
    if (dictating && state == "reading") ReadAloudControls.send(ReadAloudControls.PAUSE, CarRemote.name)
    if (state != readerState || status != readerStatus || previous != canPrevious || next != canNext || waiting != readerWaiting) {
      readerState = state
      readerStatus = status
      canPrevious = previous
      canNext = next
      readerWaiting = waiting
      redraw()
    }
  }

  /**
   * A session by its pane key. A chat started from the car has a temporary key ("new:<session id>")
   * until the computer lists it under its own; a screen opened before that still finds it.
   */
  fun session(paneKey: String): Session? {
    val listed = sessions
    return listed.firstOrNull { it.paneKey == paneKey }
      ?: startedChatId(paneKey)?.let { id -> listed.firstOrNull { it.chatId == id } }
  }

  // Every session listed since Orca started, as last listed: a computer whose connection drops leaves
  // the list with all its sessions, which are still there (RemoteHub.current, 2026-12-18).
  private val listedBefore = java.util.concurrent.ConcurrentHashMap<String, Session>()

  /** A session as it was last listed, also while its computer is off the list. */
  fun lastListed(paneKey: String): Session? = listedBefore[paneKey]

  private fun startedChatId(paneKey: String): String? =
    paneKey.takeIf { it.startsWith(STARTED_PREFIX) }?.removePrefix(STARTED_PREFIX)

  // Sessions replied to from the car, and when: the phone's order takes a while to show it.
  private val touched = mutableMapOf<String, Long>()

  /** The sessions, most recently active first; one just replied to from the car is on top. */
  fun byActivity(): List<Session> {
    val now = System.currentTimeMillis()
    // A chat started from the car was replied to under its temporary key.
    val at = { session: Session -> touched[session.paneKey] ?: session.chatId?.let { touched[STARTED_PREFIX + it] } }
    return sessions.sortedByDescending { session -> at(session)?.takeIf { now - it < TOUCH_MS } ?: 0L }
  }

  /** Reads a session's last message, or the message `messageId` (of its history or the recent list). */
  fun read(paneKey: String?, messageId: String? = null) {
    listener?.invoke("onRemoteRead", mapOf("paneKey" to paneKey, "messageId" to messageId))
  }

  /** Null until JS has sent it; asked for the first time a view of the session opens. */
  fun history(paneKey: String): List<Message>? {
    val messages = histories[paneKey]
    if (messages == null) listener?.invoke("onCarHistory", mapOf("paneKey" to paneKey))
    return messages
  }

  fun setHistory(paneKey: String, json: String) {
    val array = JSONArray(json)
    val messages = objects(array).map {
      Message(it.getString("id"), it.optBoolean("fromUser"), it.optLong("at"), it.optString("snippet"))
    }
    if (histories[paneKey] != messages) {
      histories = histories + (paneKey to messages)
      redraw()
      CarMediaBrowser.refresh()
    }
  }

  /** `announce`: the reader says so, for the media list, which has no toast. */
  fun setLive(paneKey: String?, announce: Boolean = false) {
    listener?.invoke("onCarLive", mapOf("paneKey" to paneKey, "announce" to announce))
  }

  /**
   * Main thread. `onResult` runs once: with JS's answer, or a failure when JS is gone or silent.
   * [byWord]: headset words, which JS sends to the router when they start with "Orka".
   */
  fun reply(paneKey: String, text: String, byWord: Boolean = false, onResult: (Boolean, String) -> Unit) {
    val send = listener ?: return onResult(false, CarWords.phoneAppGone)
    touched[paneKey] = System.currentTimeMillis()
    val id = "reply-${nextReply++}"
    replies[id] = onResult
    val timeout = if (byWord || session(paneKey)?.router == true) ROUTER_REPLY_TIMEOUT_MS else REPLY_TIMEOUT_MS
    main.postDelayed({ replies.remove(id)?.invoke(false, CarWords.noAnswer) }, timeout)
    send("onRemoteReply", mapOf("requestId" to id, "paneKey" to paneKey, "text" to text, "byWord" to byWord))
  }

  fun replyResult(requestId: String, ok: Boolean, message: String) {
    main.post { replies.remove(requestId)?.invoke(ok, message) }
  }

  /**
   * Main thread. A new Claude chat in `project`; `onResult` gets its pane key for the reply screen,
   * or why it failed. `announce`: the reader says how it went, for the media list.
   */
  fun newSession(hostId: String, project: String, announce: Boolean, onResult: (Boolean, String) -> Unit) {
    val send = listener ?: return onResult(false, CarWords.phoneAppGone)
    val id = "new-${nextReply++}"
    newSessions[id] = onResult
    main.postDelayed({ newSessions.remove(id)?.invoke(false, CarWords.noAnswer) }, REPLY_TIMEOUT_MS)
    send("onRemoteNewSession", mapOf("requestId" to id, "hostId" to hostId, "project" to project, "announce" to announce))
  }

  fun newSessionResult(requestId: String, ok: Boolean, value: String) {
    main.post { newSessions.remove(requestId)?.invoke(ok, value) }
  }

  /** Main thread. Closes an Orca chat; `onResult` runs once, with what JS says it did. */
  fun close(paneKey: String, onResult: (Boolean, String) -> Unit) {
    val send = listener ?: return onResult(false, CarWords.phoneAppGone)
    val id = "close-${nextReply++}"
    closes[id] = onResult
    main.postDelayed({ closes.remove(id)?.invoke(false, CarWords.noAnswer) }, REPLY_TIMEOUT_MS)
    send("onRemoteClose", mapOf("requestId" to id, "paneKey" to paneKey))
  }

  fun closeResult(requestId: String, ok: Boolean, message: String) {
    main.post { closes.remove(requestId)?.invoke(ok, message) }
  }

  fun sessionStarted() {
    sessionActive = true
    listener?.invoke("onCarSession", mapOf("active" to true))
    main.removeCallbacks(tick)
    main.post(tick)
  }

  fun sessionEnded() {
    sessionActive = false
    main.removeCallbacks(tick)
    listener?.invoke("onCarSession", mapOf("active" to false))
  }

  fun attach(screen: Screen) {
    main.post { screens.add(screen) }
    screen.lifecycle.addObserver(object : DefaultLifecycleObserver {
      override fun onDestroy(owner: LifecycleOwner) {
        screens.remove(screen)
      }
    })
  }

  private fun redraw() {
    main.post { screens.toList().forEach { it.invalidate() } }
  }
}
