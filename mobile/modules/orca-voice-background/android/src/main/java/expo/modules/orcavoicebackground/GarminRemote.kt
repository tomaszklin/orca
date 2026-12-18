package expo.modules.orcavoicebackground

import android.app.Activity
import android.content.Context
import android.os.Handler
import android.os.Looper
import android.util.Log
import com.garmin.android.connectiq.ConnectIQ
import com.garmin.android.connectiq.IQApp
import com.garmin.android.connectiq.IQDevice

/**
 * Orca Voice fork: Orca Remote, a Garmin watch app (voice/garmin/orca-remote) on the watch's
 * music controls. The watch shows the sessions this sends it; next and previous select one, and
 * pause, resume or thumbs up record a spoken reply to it ([VoiceReply]), which is sent at once
 * and read back.
 */
object GarminRemote : Remote {
  private const val TAG = "OrcaGarmin"
  override val name = "Zegarek"

  // The watch app's id from its manifest (the SDK strips dashes, so one form is enough).
  // The sideloaded build, and the private beta from the Connect IQ store (manifest-beta.xml),
  // which the watch installs and updates without a cable.
  // 3e4df8…: the first store upload, public by mistake (2026-12-01); 94b8c60c0b7647f5a13fce9258351b43: the private beta.
  private val APP_IDS = listOf(
    "95cae03779794fb2a2083a15b2848da5", "3e4df82c1b0041fbbf44481f2c209d37", "94b8c60c0b7647f5a13fce9258351b43"
  )

  // The one found installed on the watch; the first until Garmin Connect says.
  @Volatile private var installedAppId = APP_IDS[0]

  private val main = Handler(Looper.getMainLooper())
  private var connectIQ: ConnectIQ? = null
  private var appContext: Context? = null

  @Volatile private var listening = false

  override fun start(context: Context, activity: Activity?) {
    val app = context.applicationContext
    appContext = app
    if (!listening) {
      listening = true
      RemoteHub.subscribe { event ->
        when (event) {
          RemoteEvent.SessionsChanged -> sessionsChanged()
          // The Puck chose: the watch shows it too. The watch's own choice comes from the watch.
          // A selection that followed a sent or read message moves the watch without a restart.
          is RemoteEvent.SelectionMoved -> when {
            event.from == name -> Unit
            event.quiet -> followSelected()
            else -> showSelected()
          }
          RemoteEvent.AgentReplied -> Unit
        }
      }
    }
    main.post {
      if (connectIQ != null) return@post
      val ciq = ConnectIQ.getInstance(app, ConnectIQ.IQConnectType.WIRELESS)
      connectIQ = ciq
      try {
        ciq.initialize(app, false, object : ConnectIQ.ConnectIQListener {
          override fun onSdkReady() = listen(app, ciq)

          override fun onInitializeError(status: ConnectIQ.IQSdkErrorStatus) {
            RemoteHub.log(app, "Connect IQ not available: $status")
            connectIQ = null
          }

          override fun onSdkShutDown() {
            connectIQ = null
          }
        })
      } catch (e: Exception) {
        Log.w(TAG, "Connect IQ failed to start", e)
        connectIQ = null
      }
    }
  }

  private fun listen(context: Context, ciq: ConnectIQ) {
    val onMessage = ConnectIQ.IQApplicationEventListener { device, app, messages, status ->
      RemoteHub.log(context, "From ${device.friendlyName}: $status $messages")
      if (status == ConnectIQ.IQMessageStatus.SUCCESS) messages.forEach { handle(context, ciq, device, app, it) }
    }
    // Garmin Connect broadcasts messages to the per-device listeners below (build 86-87 got them
    // that way). Build 88 asked it to bind to IQGarminBindingService instead, after which nothing
    // arrived; build 89 withdrew that request (the withdrawal also shuts the SDK down, so it is
    // not repeated). The app-wide listener stays in case Garmin Connect binds anyway.
    try {
      ciq.registerForAppEvents(onMessage)
    } catch (e: Exception) {
      RemoteHub.log(context, "App-wide listener failed: $e")
    }
    val devices = try {
      ciq.knownDevices.orEmpty()
    } catch (e: Exception) {
      Log.w(TAG, "No Garmin devices", e)
      return
    }
    RemoteHub.log(context, "Listening on ${devices.size} Garmin device(s)")
    for (device in devices) {
      RemoteHub.log(context, "${device.friendlyName}: ${runCatching { ciq.getDeviceStatus(device) }.getOrNull()}")
      register(ciq, device, onMessage)
      for (id in APP_IDS) {
        try {
          ciq.getApplicationInfo(id, device, object : ConnectIQ.IQApplicationInfoListener {
            override fun onApplicationInfoReceived(app: IQApp) {
              RemoteHub.log(context, "Watch app $id ${app.status} v${app.version()} on ${device.friendlyName}")
              if (app.status == IQApp.IQAppStatus.INSTALLED) installedAppId = id
            }

            override fun onApplicationNotInstalled(applicationId: String) =
              RemoteHub.log(context, "Watch app $id not installed on ${device.friendlyName}")
          })
        } catch (e: Exception) {
          RemoteHub.log(context, "App info failed: $e")
        }
      }
      try {
        ciq.registerForDeviceEvents(device) { changed, status ->
          RemoteHub.log(context, "${changed.friendlyName}: $status")
          if (status == IQDevice.IQDeviceStatus.CONNECTED) register(ciq, changed, onMessage)
        }
      } catch (e: Exception) {
        Log.w(TAG, "No device events for ${device.friendlyName}", e)
      }
    }
  }

  private fun register(ciq: ConnectIQ, device: IQDevice, onMessage: ConnectIQ.IQApplicationEventListener) {
    for (id in APP_IDS) {
      try {
        ciq.registerForAppEvents(device, IQApp(id), onMessage)
      } catch (e: Exception) {
        Log.w(TAG, "Could not listen for $id on ${device.friendlyName}", e)
      }
    }
  }

  // The watch's signals that mean the owner chose a session there.
  private val CHOICES = setOf("nastepna", "poprzednia", "wybor")

  private var lastMessage: String? = null
  private var lastMessageAt = 0L

  // The watch that last spoke, for sending it the session list, and when.
  private var watch: Pair<IQDevice, IQApp>? = null
  private var watchSeenAt = 0L
  private var sentList: List<List<String>>? = null
  private var sentProjects: List<List<String>>? = null

  private fun handle(context: Context, ciq: ConnectIQ, device: IQDevice, app: IQApp, message: Any?) {
    val map = message as? Map<*, *> ?: return
    val event = map["event"] as? String ?: return
    val session = map["session"] as? String ?: ""
    val paneKey = (map["key"] as? String)?.takeIf { it.isNotEmpty() }
    // Both delivery paths may carry the same message; act on it once.
    val key = "$event/$session"
    val now = System.currentTimeMillis()
    if (key == lastMessage && now - lastMessageAt < 1500) return
    lastMessage = key
    lastMessageAt = now
    watch = device to app
    watchSeenAt = now
    // Every signal carries the session the watch shows. Only the owner's choice on the watch (next,
    // previous, the menu) is where the Puck and the headset then reply; a "hello" or a pause only
    // tells the phone what the watch shows (owner, 2026-12-18: they moved the replies unheard).
    if (paneKey != null) {
      if (event in CHOICES) RemoteHub.choose(context, paneKey, name) else RemoteHub.select(paneKey)
    }
    // Tells the watch's log that the phone got it, whatever happens next.
    send(context, mapOf("ack" to event))
    // The Controls screen's test mode: only logged ("hello" still brings the session list).
    if (event != "hello" && RemoteHub.onlyLogged(context, name, "$event ($session)")) return
    when (event) {
      "hello" -> sendSessions(context, select = true)
      // Play starts a reply to the selected session (a long tone, then the recording); pause
      // ends it and sends it. A play during a recording ends it too, in case the watch's button
      // got out of step.
      "pauza" -> main.post {
        if (RemoteHub.recording) RemoteHub.command(context, RemoteCommand.FinishReply, name)
      }
      "wznow", "kciuk-gora" -> main.post {
        if (RemoteHub.recording) {
          RemoteHub.command(context, RemoteCommand.FinishReply, name)
          return@post
        }
        if (RemoteHub.busy) return@post
        val target = paneKey?.let { key -> SessionHub.session(key) ?: newSession?.takeIf { it.paneKey == key } }
        if (target == null) RemoteHub.say(context, "Nie wiem, do której sesji. Przełącz sesję na zegarku.")
        else RemoteHub.command(context, RemoteCommand.RecordReply(ReplyTarget.Session(target)), name)
      }
      // The microphone test from the watch's menu: hears for 7 s and repeats, sends nothing.
      "test" -> main.post { RemoteHub.command(context, RemoteCommand.MicrophoneTest, name) }
      // The watch shows the session's name; saying it too was noise (owner, 2026-11-28).
      "nastepna", "poprzednia" -> Unit
      // "+ Nowa sesja" in a project's folder: a new Claude chat there, as the car's "Nowa sesja"
      // makes, selected on the watch for its first message (owner, 2026-11-29).
      "nowa" -> main.post {
        // A project without sessions has no session to name its computer: the watch sends the
        // computer's name ("host"), and with one computer that one is meant.
        // The watch has names cut to 30 characters (watchProjects).
        val hostName = map["host"] as? String
        val known = paneKey?.let { SessionHub.session(it) }
        val listed = SessionHub.projects.firstOrNull { project ->
          project.name.take(30) == session &&
            (hostName == null || SessionHub.hosts.any { it.id == project.hostId && it.name.take(30) == hostName })
        }
        val hostId = known?.hostId ?: listed?.hostId
        val project = known?.project ?: listed?.name ?: session
        if (hostId == null) {
          RemoteHub.say(context, "Nie wiem, na którym komputerze. Otwórz Orkę na telefonie.")
          return@post
        }
        RemoteHub.command(context, RemoteCommand.NewSession(hostId, project, false) { ok, value ->
          RemoteHub.log(context, "New session in $project: $ok $value")
          if (!ok) {
            RemoteHub.say(context, "Nie udało się utworzyć sesji. $value")
            return@NewSession
          }
          val made = SessionHub.Session(value, hostId, project, "Nowa sesja", "", null, true)
          newSession = made
          RemoteHub.select(value)
          sendSessions(context, select = true)
          // The first message at once: the long tone, then the recording; the watch's pause
          // sends it (owner, 2026-11-29: choosing "+ Nowa sesja" should start recording).
          if (!RemoteHub.busy) {
            RemoteHub.command(context, RemoteCommand.RecordReply(ReplyTarget.Session(made)), name)
          }
        }, name)
      }
      else -> RemoteHub.log(context, "Unhandled watch event $event")
    }
  }

  private fun send(context: Context, payload: Map<String, Any?>) {
    val ciq = connectIQ ?: return
    val (device, app) = watch ?: return
    try {
      ciq.sendMessage(device, app, payload) { _, _, status ->
        if (status != ConnectIQ.IQMessageStatus.SUCCESS) RemoteHub.log(context, "Send to watch: $status")
      }
    } catch (e: Exception) {
      RemoteHub.log(context, "Send to watch failed: $e")
    }
  }

  /**
   * Sends the watch the sessions it can reply to, most recently active first. [select] also
   * moves the watch to the chosen session ([RemoteHub.selected]: the watch's or the Puck's last
   * choice, else the session whose reply came last).
   */
  // A chat made from the watch, under its temporary key until the computer lists it.
  private var newSession: SessionHub.Session? = null

  fun sendSessions(context: Context, select: Boolean) {
    val listed = SessionHub.sessions.filter { it.canReply }
    // Gone once the phone lists the chat, under its temporary key or, later, the computer's own.
    val fresh = newSession?.takeIf { made -> SessionHub.session(made.paneKey) == null }
    val sessions = (listOfNotNull(fresh) + listed).take(RemoteHub.MAX_SESSIONS)
    val list = sessions.map { watchEntry(it) }
    val projects = watchProjects()
    if (!select && list == sentList && projects == sentProjects) return
    sentList = list
    sentProjects = projects
    // The session already chosen (on the watch or the Puck) wins over the last reply: build 93
    // sent the last reply's session on every hello, and each restart of the watch's player by a
    // Puck choice jumped back to it (watch log 2026-11-28 19:30).
    val chosen = RemoteHub.selectedKey?.takeIf { key -> sessions.any { it.paneKey == key } }
      ?: RemoteHub.selected()?.paneKey
    val payload = mutableMapOf<String, Any?>("sessions" to list, "projects" to projects)
    if (select) payload["current"] = sessions.indexOfFirst { it.paneKey == chosen }.coerceAtLeast(0)
    RemoteHub.log(context, "Sessions to watch: ${list.size}${if (select) ", current ${payload["current"]}" else ""}")
    send(context, payload)
  }

  /**
   * The Puck moved to another session ([RemoteHub.selected]): the watch moves too. `show` makes the
   * watch restart its player, whose title does not follow the phone otherwise. Since a fresh start
   * of Orca no watch has spoken yet, so the first connected one gets it.
   */
  private fun showSelected() {
    val context = appContext ?: return
    main.post {
      if (watch == null) {
        val ciq = connectIQ ?: return@post
        val device = runCatching { ciq.connectedDevices.orEmpty().firstOrNull() }.getOrNull() ?: return@post
        watch = device to IQApp(installedAppId)
      }
      val sessions = SessionHub.sessions.filter { it.canReply }.take(RemoteHub.MAX_SESSIONS)
      val index = sessions.indexOfFirst { it.paneKey == RemoteHub.selectedKey }
      if (index < 0) return@post
      sentList = sessions.map { watchEntry(it) }
      RemoteHub.log(context, "Puck selection to watch: $index")
      send(context, mapOf("sessions" to sentList, "current" to index, "show" to 1))
    }
  }

  /** The current session followed a message: the watch selects it, its player left as it is. */
  private fun followSelected() {
    val context = appContext ?: return
    main.post {
      // A watch not heard from since Orca started is found as showSelected finds it.
      if (watch == null) {
        val ciq = connectIQ ?: return@post
        val device = runCatching { ciq.connectedDevices.orEmpty().firstOrNull() }.getOrNull() ?: return@post
        watch = device to IQApp(installedAppId)
      }
      sendSessions(context, select = true)
    }
  }

  /**
   * One session for the watch: key, title, project and computer. The watch's Projekty lists the
   * computers first when there are several (owner, 2026-12-01).
   */
  private fun watchEntry(session: SessionHub.Session): List<String> {
    val host = SessionHub.hosts.firstOrNull { it.id == session.hostId }?.name ?: "Orca"
    return listOf(session.paneKey, session.title.take(40), session.project.take(30), host.take(30))
  }

  /**
   * Every shown project as [name, computer], sessions or not, so the watch's Projekty lists the
   * empty ones too and "+ Nowa sesja" works there (owner, 2026-12-02).
   */
  private fun watchProjects(): List<List<String>> =
    SessionHub.projects.take(MAX_PROJECTS).map { project ->
      val host = SessionHub.hosts.firstOrNull { it.id == project.hostId }?.name ?: "Orca"
      listOf(project.name.take(30), host.take(30))
    }

  private const val MAX_PROJECTS = 40

  /** The sessions changed: a watch heard from in the last hours gets the new list. */
  private fun sessionsChanged() {
    val context = appContext ?: return
    main.post {
      if (watch != null && System.currentTimeMillis() - watchSeenAt < WATCH_ACTIVE_MS) {
        sendSessions(context, select = false)
      }
    }
  }

  private const val WATCH_ACTIVE_MS = 3 * 60 * 60 * 1000L
}
