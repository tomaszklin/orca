package expo.modules.orcavoicebackground

import android.content.Intent
import android.content.pm.ApplicationInfo
import android.os.Handler
import android.os.Looper
import androidx.car.app.CarAppService
import androidx.car.app.CarContext
import androidx.car.app.CarToast
import androidx.car.app.Screen
import androidx.car.app.Session
import androidx.car.app.constraints.ConstraintManager
import androidx.car.app.model.Action
import androidx.car.app.model.ActionStrip
import androidx.car.app.model.CarIcon
import androidx.car.app.model.ItemList
import androidx.car.app.model.ListTemplate
import androidx.car.app.model.Row
import androidx.car.app.model.Template
import androidx.car.app.model.Toggle
import androidx.car.app.validation.HostValidator
import androidx.core.graphics.drawable.IconCompat
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import java.text.DateFormat
import java.util.Date
import java.util.Locale

/**
 * Orca Voice fork: Orca's own screens in Android Auto: computer, project, session, then listen,
 * follow the turn live, or reply by voice. Row titles stay fixed while a screen is open, so the
 * host takes every update as a refresh; Refresh reopens a list with what changed.
 */
class OrcaCarAppService : CarAppService() {
  override fun createHostValidator(): HostValidator =
    if ((applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0) HostValidator.ALLOW_ALL_HOSTS_VALIDATOR
    else HostValidator.Builder(applicationContext).addAllowedHosts(androidx.car.app.R.array.hosts_allowlist_sample).build()

  @Deprecated("Kept for hosts below car API 6")
  override fun onCreateSession(): Session = OrcaCarSession()
}

class OrcaCarSession : Session() {
  init {
    lifecycle.addObserver(object : DefaultLifecycleObserver {
      override fun onCreate(owner: LifecycleOwner) = SessionHub.sessionStarted()
      override fun onDestroy(owner: LifecycleOwner) = SessionHub.sessionEnded()
    })
  }

  override fun onCreateScreen(intent: Intent): Screen = HostsScreen(carContext)
}

internal fun action(title: String, onClick: () -> Unit): Action =
  Action.Builder().setTitle(title).setOnClickListener { onClick() }.build()

// A strip may hold one action with a title (Car App Library) and Refresh has it, so the reader's is
// an icon: two titles made every list with Refresh fail in the owner's car (2026-11-29).
private fun readerAction(carContext: CarContext): Action {
  val (drawable, control) = when (SessionHub.readerState) {
    "reading" -> R.drawable.orca_voice_pause to ReadAloudControls.PAUSE
    "paused", "stopped" -> R.drawable.orca_voice_play to ReadAloudControls.PLAY
    else -> R.drawable.orca_voice_stop to ReadAloudControls.STOP_READING
  }
  return Action.Builder().setIcon(CarIcon.Builder(IconCompat.createWithResource(carContext, drawable)).build())
    .setOnClickListener { RemoteHub.command(carContext, RemoteCommand.Reader(control), CarRemote.name) }.build()
}

private fun firstLines(text: String?, count: Int, max: Int): List<String> =
  text.orEmpty().lineSequence().map { it.trim() }.filter { it.isNotEmpty() }.take(count)
    .map { if (it.length > max) it.take(max - 1) + "…" else it }.toList()

private fun sessionStatus(session: SessionHub.Session?): String = when {
  session == null -> CarWords.ended
  session.paneKey == SessionHub.live -> "${CarWords.state(session.state)} · ${CarWords.liveOn}"
  else -> CarWords.state(session.state)
}

abstract class OrcaScreen(carContext: CarContext) : Screen(carContext) {
  init {
    SessionHub.attach(this)
  }

  /** A list's rows are fixed when it opens; this reopens it with the current ones. */
  protected fun reopen(next: () -> Screen) {
    screenManager.pop()
    screenManager.push(next())
  }

  protected fun listStrip(next: () -> Screen): ActionStrip =
    ActionStrip.Builder().addAction(action(CarWords.refresh) { reopen(next) }).addAction(readerAction(carContext)).build()
}

class HostsScreen(carContext: CarContext) : OrcaScreen(carContext) {
  private val openedAt = System.currentTimeMillis()
  private val main = Handler(Looper.getMainLooper())
  // The latest sessions lead the list, so a reply is the third step, not the fifth (owner,
  // 2026-11-29). Their rows are named by place, so a new session is a refresh, not another step;
  // how many is fixed once the data comes.
  private var latestCount: Int? = null

  override fun onGetTemplate(): Template {
    // Loading until the phone's first data, so its arrival is a refresh, not another step.
    if (SessionHub.updatedAt == 0L && System.currentTimeMillis() - openedAt < WAIT_MS) {
      main.postDelayed({ invalidate() }, WAIT_MS)
      return ListTemplate.Builder().setTitle("Orca").setHeaderAction(Action.APP_ICON).setLoading(true).build()
    }
    val list = ItemList.Builder()
    list.addItem(routerRow(SessionHub.sessions.firstOrNull { it.router }))
    list.addItem(
      Row.Builder().setTitle(CarWords.recent).addText(CarWords.count(SessionHub.recent.size)).setBrowsable(true)
        .setOnClickListener { screenManager.push(RecentScreen(carContext)) }.build()
    )
    val latest = latestCount ?: latestRows().also { latestCount = it }
    val others = SessionHub.sessions.filter { !it.router }
    LATEST.take(latest).forEachIndexed { index, place ->
      val session = others.getOrNull(index)
      val row = Row.Builder().setTitle(place())
      if (session == null) {
        row.addText(CarWords.noSessions)
      } else {
        row.addText("${session.title} · ${session.project}")
        row.addText(listOfNotNull(sessionStatus(session), firstLines(session.snippet, 1, 120).firstOrNull()).joinToString(" · "))
        row.setBrowsable(true).setOnClickListener { screenManager.push(SessionScreen(carContext, session.paneKey, session.title)) }
      }
      list.addItem(row.build())
    }
    SessionHub.hosts.forEach { host ->
      val sessions = SessionHub.sessions.filter { it.hostId == host.id }
      val text = if (!host.connected) CarWords.disconnected
      else CarWords.summary(SessionHub.projects.count { it.hostId == host.id }, sessions.size, sessions.count { it.state != "done" })
      list.addItem(
        Row.Builder().setTitle(host.name).addText(text).setBrowsable(true)
          .setOnClickListener { screenManager.push(ProjectsScreen(carContext, host.id, host.name)) }.build()
      )
    }
    if (SessionHub.hosts.isEmpty()) {
      list.addItem(Row.Builder().setTitle(CarWords.noHosts).addText(CarWords.updated()).build())
    }
    return ListTemplate.Builder().setTitle("Orca").setHeaderAction(Action.APP_ICON).setSingleList(list.build())
      .setActionStrip(ActionStrip.Builder().addAction(readerAction(carContext)).build()).build()
  }

  // The session router on top: a command said there goes to the session it names, so a reply
  // anywhere is the second step (owner, 2026-11-29). Its title stays, as its place does.
  private fun routerRow(router: SessionHub.Session?): Row {
    val row = Row.Builder().setTitle(CarWords.router)
    if (router == null || !router.canReply) return row.addText(CarWords.noRouter).build()
    return row.addText(router.title).setBrowsable(true)
      .setOnClickListener { screenManager.push(ReplyScreen(carContext, router.paneKey, router.title)) }.build()
  }

  // As many latest sessions as fit beside the router, Recent and the computers in the car's list:
  // 1 to 3.
  private fun latestRows(): Int {
    val limit = if (carContext.carAppApiLevel < 2) LIST_LIMIT else runCatching {
      carContext.getCarService(ConstraintManager::class.java).getContentLimit(ConstraintManager.CONTENT_LIMIT_TYPE_LIST)
    }.getOrDefault(LIST_LIMIT)
    return (limit - 2 - SessionHub.hosts.size.coerceAtLeast(1)).coerceIn(1, LATEST.size)
  }

  private companion object {
    const val WAIT_MS = 6_000L
    const val LIST_LIMIT = 6
    val LATEST = listOf({ CarWords.latestSession }, { CarWords.previousSession }, { CarWords.earlierSession })
  }
}

class ProjectsScreen(carContext: CarContext, private val hostId: String, private val hostName: String) :
  OrcaScreen(carContext) {
  private val projects = SessionHub.projects.filter { it.hostId == hostId }.map { it.name }

  override fun onGetTemplate(): Template {
    val list = ItemList.Builder().setNoItemsMessage(CarWords.noProjects)
    projects.forEach { project ->
      val sessions = SessionHub.sessions.filter { it.hostId == hostId && it.project == project }
      val text = if (sessions.isEmpty()) CarWords.noSessions
      else CarWords.summary(null, sessions.size, sessions.count { it.state != "done" })
      list.addItem(
        Row.Builder().setTitle(project).addText(text)
          .setBrowsable(true).setOnClickListener { screenManager.push(SessionsScreen(carContext, hostId, project)) }.build()
      )
    }
    return ListTemplate.Builder().setTitle(hostName).setHeaderAction(Action.BACK).setSingleList(list.build())
      .setActionStrip(listStrip { ProjectsScreen(carContext, hostId, hostName) }).build()
  }
}

class SessionsScreen(carContext: CarContext, private val hostId: String, private val project: String) :
  OrcaScreen(carContext) {
  private val opened = SessionHub.sessions.filter { it.hostId == hostId && it.project == project }
    .map { it.paneKey to it.title }

  override fun onGetTemplate(): Template {
    val list = ItemList.Builder()
    list.addItem(
      Row.Builder().setTitle(CarWords.newSession).addText(CarWords.newSessionHint).setBrowsable(true)
        .setOnClickListener { startSession() }.build()
    )
    opened.forEach { (paneKey, title) ->
      val session = SessionHub.session(paneKey)
      val row = Row.Builder().setTitle(title).addText(sessionStatus(session))
      firstLines(session?.snippet, 1, 120).firstOrNull()?.let { row.addText(it) }
      list.addItem(
        row.setBrowsable(true).setOnClickListener { screenManager.push(SessionScreen(carContext, paneKey, title)) }.build()
      )
    }
    return ListTemplate.Builder().setTitle(project).setHeaderAction(Action.BACK).setSingleList(list.build())
      .setActionStrip(listStrip { SessionsScreen(carContext, hostId, project) }).build()
  }

  // A Claude chat in this project; its first message is dictated like any reply.
  private fun startSession() {
    CarToast.makeText(carContext, CarWords.creating, CarToast.LENGTH_SHORT).show()
    RemoteHub.command(carContext, RemoteCommand.NewSession(hostId, project, false) { ok, value ->
      if (ok) screenManager.push(ReplyScreen(carContext, value, CarWords.newSession))
      else CarToast.makeText(carContext, value, CarToast.LENGTH_LONG).show()
    }, CarRemote.name)
  }
}

/** Who wrote a message and when, for its row. */
private fun messageLabel(message: SessionHub.Message): String {
  val time = DateFormat.getTimeInstance(DateFormat.SHORT, Locale.getDefault()).format(Date(message.at))
  return "${if (message.fromUser) CarWords.you else CarWords.agent} · $time"
}

/**
 * Reply first, then the newest messages (owner, 2026-11-26). Rows are named by place, newest first,
 * so a new message is a refresh, not another step; all of them are one row further on.
 */
class SessionScreen(carContext: CarContext, private val paneKey: String, private val title: String) :
  OrcaScreen(carContext) {
  override fun onGetTemplate(): Template {
    val session = SessionHub.session(paneKey)
    val history = SessionHub.history(paneKey)
    val list = ItemList.Builder()
    val reply = Row.Builder().setTitle(CarWords.reply).addText(sessionStatus(session))
    if (session?.canReply == true) {
      reply.setBrowsable(true).setOnClickListener { screenManager.push(ReplyScreen(carContext, paneKey, title)) }
    } else {
      reply.addText(CarWords.cannotReply)
    }
    list.addItem(reply.build())
    PLACES.forEachIndexed { index, place ->
      val message = history?.getOrNull(index)
      val row = Row.Builder().setTitle(place())
      when {
        history == null -> row.addText(CarWords.loading)
        message == null -> row.addText(CarWords.noMessage)
        else -> {
          row.addText(messageLabel(message))
          firstLines(message.snippet, 1, 160).firstOrNull()?.let { row.addText(it) }
          row.setOnClickListener { RemoteHub.command(carContext, RemoteCommand.ReadMessage(paneKey, message.id), CarRemote.name) }
        }
      }
      list.addItem(row.build())
    }
    list.addItem(
      Row.Builder().setTitle(CarWords.allMessages).setBrowsable(true)
        .setOnClickListener { screenManager.push(HistoryScreen(carContext, paneKey, title)) }.build()
    )
    val live = paneKey == SessionHub.live
    list.addItem(
      Row.Builder().setTitle(CarWords.readNew).addText(CarWords.readNewHint)
        .setToggle(Toggle.Builder { on ->
          RemoteHub.command(carContext, RemoteCommand.FollowLive(if (on) paneKey else null), CarRemote.name)
        }.setChecked(live).build()).build()
    )
    return ListTemplate.Builder().setTitle(title).setHeaderAction(Action.BACK).setSingleList(list.build())
      .setActionStrip(ActionStrip.Builder().addAction(readerAction(carContext)).build()).build()
  }

  private companion object {
    val PLACES = listOf({ CarWords.newest }, { CarWords.previous }, { CarWords.earlier })
  }
}

/** All of a session's messages as they were when it opened, newest first; Refresh reopens it. */
class HistoryScreen(carContext: CarContext, private val paneKey: String, private val title: String) :
  OrcaScreen(carContext) {
  private val opened = SessionHub.history(paneKey).orEmpty()

  override fun onGetTemplate(): Template {
    val list = ItemList.Builder().setNoItemsMessage(CarWords.noMessage)
    opened.forEach { message ->
      list.addItem(
        Row.Builder().setTitle(firstLines(message.snippet, 1, 120).firstOrNull() ?: CarWords.noMessage)
          .addText(messageLabel(message)).setOnClickListener { RemoteHub.command(carContext, RemoteCommand.ReadMessage(paneKey, message.id), CarRemote.name) }.build()
      )
    }
    return ListTemplate.Builder().setTitle(title).setHeaderAction(Action.BACK).setSingleList(list.build())
      .setActionStrip(listStrip { HistoryScreen(carContext, paneKey, title) }).build()
  }
}

class RecentScreen(carContext: CarContext) : OrcaScreen(carContext) {
  private val opened = SessionHub.recent
  private val time = DateFormat.getTimeInstance(DateFormat.SHORT, Locale.getDefault())

  override fun onGetTemplate(): Template {
    val list = ItemList.Builder().setNoItemsMessage(CarWords.noRecent)
    opened.forEach { recent ->
      // Which session it is from (owner, 2026-11-29); the project and the time below.
      val session = SessionHub.session(recent.paneKey)
      list.addItem(
        Row.Builder().setTitle(session?.title ?: recent.project)
          .addText("${recent.project} · ${time.format(Date(recent.at))}")
          .addText(firstLines(recent.snippet, 1, 160).firstOrNull() ?: CarWords.noMessage)
          .setOnClickListener { RemoteHub.command(carContext, RemoteCommand.ReadMessage(recent.paneKey, recent.id), CarRemote.name) }.build()
      )
    }
    return ListTemplate.Builder().setTitle(CarWords.recent).setHeaderAction(Action.BACK).setSingleList(list.build())
      .setActionStrip(listStrip { RecentScreen(carContext) }).build()
  }
}

/** Polish on a Polish phone, English elsewhere. */
internal object CarWords {
  private val pl get() = Locale.getDefault().language == "pl"
  private fun say(polish: String, english: String) = if (pl) polish else english

  val agents get() = say("Agenci", "Agents")
  val agent get() = say("Agent", "Agent")
  val noProjects get() = say("Brak projektów.", "No projects.")
  val newSession get() = say("Nowa sesja", "New session")
  val newSessionHint get() = say("Czat Claude w tym projekcie. Pierwszą wiadomość podyktujesz.", "A Claude chat in this project. You dictate its first message.")
  val creating get() = say("Tworzę nową sesję…", "Creating a new session…")
  val firstMessagePrompt get() = say("Podyktuj pierwszą wiadomość.", "Say the first message.")
  val newest get() = say("Najnowsza", "Newest")
  val previous get() = say("Poprzednia", "Previous")
  val earlier get() = say("Wcześniejsza", "Earlier")
  val allMessages get() = say("Wszystkie wiadomości", "All messages")
  val loading get() = say("Wczytuję…", "Loading…")
  val readNew get() = say("Czytaj nowe wiadomości tej sesji", "Read this session's new messages")
  val readNewHint get() = say("Na bieżąco, a innych sesji nie.", "As they come, and no other session's.")
  val startOver get() = say("Od nowa", "Start over")
  val goOn get() = say("Mów dalej", "Continue")
  val stopped get() = say("Przerwa. Wyślij albo mów dalej.", "Paused. Send or continue.")
  val sayNow get() = say("Mów. Pauzy nie przerywają.", "Speak. Pauses don't stop it.")
  val computers get() = say("Komputery", "Computers")
  val on get() = say("włączone", "on")
  val off get() = say("wyłączone", "off")
  val replyHint get() = say("Przyjdzie wiadomość. Odpowiedz na nią głosem.", "A message comes. Answer it by voice.")
  val replyPrompt get() = say("Podyktuj odpowiedź.", "Say your reply.")
  val replyChannel get() = say("Odpowiedzi z auta", "Replies from the car")
  val you get() = say("Ty", "You")
  val done get() = say("Przeczytane", "Read")
  val recent get() = say("Ostatnie wiadomości", "Recent messages")
  val noRecent get() = say("Brak wiadomości.", "No messages yet.")
  val noHosts get() = say("Brak komputerów. Otwórz Orkę na telefonie.", "No computers. Open Orca on the phone.")
  val noAgents get() = say("Brak agentów. Otwórz Orkę na telefonie.", "No agents. Open Orca on the phone.")
  val noSessions get() = say("Brak sesji.", "No sessions.")
  val noMessage get() = say("Brak wiadomości.", "No message yet.")
  val disconnected get() = say("Rozłączony", "Disconnected")
  val ended get() = say("Sesja zakończona", "Session ended")
  val reply get() = say("Odpowiedz", "Reply")
  val cannotReply get() = say("Ta sesja nie przyjmuje odpowiedzi z auta.", "This session can't take replies from the car.")
  val liveOn get() = say("czytam na bieżąco", "reading as it comes")
  val refresh get() = say("Odśwież", "Refresh")
  val pause get() = say("Pauza", "Pause")
  val play get() = say("Wznów", "Play")
  val stop get() = say("Stop", "Stop")
  val yourReply get() = say("Twoja odpowiedź", "Your reply")
  val listening get() = say("Słucham…", "Listening…")
  val send get() = say("Wyślij", "Send")
  val sending get() = say("Wysyłam…", "Sending…")
  val finishing get() = say("Kończę słuchanie…", "Finishing…")
  val latestSession get() = say("Ostatnia sesja", "Latest session")
  val previousSession get() = say("Poprzednia sesja", "Previous session")
  val earlierSession get() = say("Wcześniejsza sesja", "Earlier session")
  val router get() = say("Router sesji", "Session router")
  val noRouter get() = say("Brak czatu SessionRouter na komputerze.", "No SessionRouter chat on the computer.")
  val sayFirst get() = say("Najpierw powiedz odpowiedź.", "Say your reply first.")
  val noRecognizer get() = say("Telefon nie rozpoznaje mowy.", "The phone has no speech recognition.")
  val recognizerFailed get() = say("Rozpoznawanie mowy nie zadziałało.", "Speech recognition failed.")
  val phoneAppGone get() = say("Orka na telefonie nie działa.", "Orca isn't running on the phone.")
  val noAnswer get() = say("Telefon nie odpowiedział. Sprawdź, czy wysłano.", "No answer from the phone. Check whether it was sent.")
  val neverUpdated get() = say("Orka na telefonie jeszcze nic nie przysłała.", "Orca on the phone has sent nothing yet.")

  fun updated(): String {
    val at = SessionHub.updatedAt
    if (at == 0L) return neverUpdated
    val seconds = (System.currentTimeMillis() - at) / 1000
    return say("Dane z telefonu sprzed $seconds s.", "Data from the phone, $seconds s ago.")
  }

  fun count(n: Int) = if (n == 0) noRecent else say("$n wiadomości", "$n messages")

  fun summary(projects: Int?, sessions: Int, busy: Int): String {
    val parts = mutableListOf<String>()
    if (projects != null) parts.add(say("projekty: $projects", "projects: $projects"))
    parts.add(say("sesje: $sessions", "sessions: $sessions"))
    if (busy > 0) parts.add(say("aktywne: $busy", "active: $busy"))
    return parts.joinToString(" · ")
  }

  fun state(state: String): String = when (state) {
    "working" -> say("pracuje", "working")
    "done" -> say("skończył", "done")
    "waiting", "blocked" -> say("czeka na ciebie", "waiting for you")
    else -> state
  }
}
