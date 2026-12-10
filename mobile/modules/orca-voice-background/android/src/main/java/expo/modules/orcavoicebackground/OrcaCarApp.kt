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
import androidx.car.app.model.Action
import androidx.car.app.model.ActionStrip
import androidx.car.app.model.CarColor
import androidx.car.app.model.CarIcon
import androidx.car.app.annotations.ExperimentalCarApi
import androidx.car.app.model.GridItem
import androidx.car.app.model.GridTemplate
import androidx.car.app.model.ItemList
import androidx.car.app.model.ListTemplate
import androidx.car.app.model.Row
import androidx.car.app.model.Template
import androidx.car.app.validation.HostValidator
import androidx.core.graphics.drawable.IconCompat
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.Lifecycle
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

  // Tabs, floating buttons and colours from car API 6 (owner, 2026-11-30); the plain list before.
  // The level is kept for the phone's Android Auto settings, which show it.
  override fun onCreateScreen(intent: Intent): Screen {
    val level = carContext.carAppApiLevel
    carContext.getSharedPreferences(CAR_PREFS, android.content.Context.MODE_PRIVATE).edit().putInt(CAR_API_LEVEL, level).apply()
    return if (level >= 6) HomeScreen(carContext) else HostsScreen(carContext)
  }
}

internal const val CAR_PREFS = "orca_car"
internal const val CAR_API_LEVEL = "apiLevel"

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

internal fun firstLines(text: String?, count: Int, max: Int): List<String> =
  text.orEmpty().lineSequence().map { it.trim() }.filter { it.isNotEmpty() }.take(count)
    .map { if (it.length > max) it.take(max - 1) + "…" else it }.toList()

abstract class OrcaScreen(carContext: CarContext) : Screen(carContext) {
  init {
    SessionHub.attach(this)
  }

  // No screen changes by itself: in build 150-162 a timer popped and pushed a stale list, and
  // while driving Android Auto blocked the screen right after ("after you updated the list";
  // owner, 2026-12-02). Rows now change only in place (same titles), or after a tap.

  /** A list's rows are fixed when it opens; this reopens it with the current ones. */
  protected fun reopen(next: () -> Screen) {
    if (screenManager.top !== this) return
    screenManager.pop()
    screenManager.push(next())
  }

  protected fun listStrip(next: () -> Screen): ActionStrip =
    ActionStrip.Builder().addAction(action(CarWords.refresh) { reopen(next) }).addAction(readerAction(carContext)).build()

  /** Dictates to the session router, the session that passes words on to the one they name. */
  internal fun dictateToRouter() {
    val router = SessionHub.sessions.firstOrNull { it.router }
    if (router == null || !router.canReply) {
      CarToast.makeText(carContext, CarWords.noRouter, CarToast.LENGTH_LONG).show()
      return
    }
    screenManager.push(ReplyScreen(carContext, router.paneKey, router.title))
  }

  private fun fab(drawable: Int, color: CarColor, onClick: () -> Unit): Action =
    Action.Builder().setIcon(CarArt.icon(carContext, drawable)).setBackgroundColor(color).setOnClickListener { onClick() }.build()

  /** The green floating microphone: [reply], or the session router when null. */
  internal fun micFab(reply: (() -> Unit)?): Action = fab(R.drawable.orca_car_mic, CarArt.sendColor) { (reply ?: ::dictateToRouter)() }

  /** The blue floating button: the reader's play, pause or stop. */
  internal fun readerFab(): Action {
    // While it reads: Next when more wait, Stop on the last one; no Pause here (owner, 2026-12-02).
    val (drawable, control) = when {
      SessionHub.readerState != "reading" -> R.drawable.orca_voice_play to ReadAloudControls.PLAY
      SessionHub.canNext || SessionHub.readerWaiting > 0 -> R.drawable.orca_voice_next to ReadAloudControls.NEXT
      else -> R.drawable.orca_voice_stop to ReadAloudControls.STOP_READING
    }
    return fab(drawable, CarArt.readerColor) { RemoteHub.command(carContext, RemoteCommand.Reader(control), CarRemote.name) }
  }

  /**
   * The first screen's floating buttons on every list (owner, 2026-12-01: "the menu on every
   * screen"; tabs cannot be there, as a tab screen has no Back). Refresh is no longer needed, as
   * lists refresh themselves. Hosts below car API 6 keep Refresh and the reader's icon.
   */
  protected fun ListTemplate.Builder.floating(reply: (() -> Unit)?, next: () -> Screen): ListTemplate.Builder =
    if (carContext.carAppApiLevel >= 6) addAction(micFab(reply)).addAction(readerFab()) else setActionStrip(listStrip(next))

  protected fun GridTemplate.Builder.floating(next: () -> Screen): GridTemplate.Builder =
    if (carContext.carAppApiLevel >= 7) addAction(micFab(null)).addAction(readerFab()) else setActionStrip(listStrip(next))

}

class HostsScreen(carContext: CarContext) : OrcaScreen(carContext) {
  private val openedAt = System.currentTimeMillis()
  private val main = Handler(Looper.getMainLooper())

  override fun onGetTemplate(): Template {
    // Loading until the phone's first data, so its arrival is a refresh, not another step.
    if (SessionHub.updatedAt == 0L && System.currentTimeMillis() - openedAt < WAIT_MS) {
      main.postDelayed({ invalidate() }, WAIT_MS)
      return ListTemplate.Builder().setTitle("Orca").setHeaderAction(Action.APP_ICON).setLoading(true).build()
    }
    val list = ItemList.Builder()
    list.addItem(routerRow(SessionHub.sessions.firstOrNull { it.router }))
    list.addItem(
      Row.Builder().setTitle(CarWords.recent).addText(CarWords.count(SessionHub.recent.distinctBy { it.paneKey }.size)).setBrowsable(true)
        .setOnClickListener { screenManager.push(RecentScreen(carContext)) }.build()
    )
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
      .setActionStrip(ActionStrip.Builder().addAction(playerOpenAction(this)).addAction(readerAction(carContext)).build()).build()
  }

  // The session router on top: a command said there goes to the session it names, so a reply
  // anywhere is the second step (owner, 2026-11-29). Its title stays, as its place does.
  private fun routerRow(router: SessionHub.Session?): Row {
    val row = Row.Builder().setTitle(CarWords.router)
    if (router == null || !router.canReply) return row.addText(CarWords.noRouter).build()
    return row.addText(router.title).setBrowsable(true)
      .setOnClickListener { screenManager.push(ReplyScreen(carContext, router.paneKey, router.title)) }.build()
  }

  private companion object {
    const val WAIT_MS = 6_000L
  }
}

/** A computer's projects as round tiles, with how many sessions each has and how many are busy. */
class ProjectsScreen(carContext: CarContext, private val hostId: String, private val hostName: String) :
  OrcaScreen(carContext) {
  private val projects = SessionHub.projects.filter { it.hostId == hostId }.map { it.name }


  @OptIn(ExperimentalCarApi::class)
  override fun onGetTemplate(): Template {
    val list = ItemList.Builder().setNoItemsMessage(CarWords.noProjects)
    projects.forEach { project ->
      val sessions = SessionHub.sessions.filter { it.hostId == hostId && it.project == project }
      val busy = sessions.count { it.state != "done" }
      val text = if (sessions.isEmpty()) CarWords.noSessions else CarArt.counts(sessions.size, busy)
      list.addItem(
        GridItem.Builder().setTitle(project).setText(text)
          .setImage(
            CarArt.round(carContext, R.drawable.orca_car_folder, if (busy > 0) CarArt.Look.MAIN else CarArt.Look.PLAIN),
            GridItem.IMAGE_TYPE_LARGE
          )
          .setOnClickListener { screenManager.push(SessionsScreen(carContext, hostId, project)) }.build()
      )
    }
    return GridTemplate.Builder().setTitle(hostName).setHeaderAction(Action.BACK).setSingleList(list.build())
      .setItemSize(GridTemplate.ITEM_SIZE_MEDIUM).setItemImageShape(GridTemplate.ITEM_IMAGE_SHAPE_CIRCLE)
      .floating { ProjectsScreen(carContext, hostId, hostName) }.build()
  }
}

/** A project's sessions, as on the first screen: New session, then the sessions by activity. */
class SessionsScreen(carContext: CarContext, private val hostId: String, private val project: String) :
  OrcaScreen(carContext) {
  // Fixed while it shows, so the phone's data is a refresh; read again when the screen comes back
  // from another one, where the host lets it change freely (owner, 2026-12-08: a session just
  // started here was missing after its first message, as the list was the one from before).
  private var opened = current()
  private var away = false

  init {
    lifecycle.addObserver(object : DefaultLifecycleObserver {
      override fun onStop(owner: LifecycleOwner) {
        away = true
      }

      override fun onStart(owner: LifecycleOwner) {
        if (away) opened = current()
        away = false
      }
    })
  }

  private fun current() = SessionHub.byActivity().filter { it.hostId == hostId && it.project == project }
    .map { it.paneKey to it.title }


  override fun onGetTemplate(): Template {
    val list = ItemList.Builder()
    list.addItem(
      Row.Builder().setTitle(CarWords.newSession).addText(CarWords.newSessionHint)
        .setImage(CarArt.round(carContext, R.drawable.orca_car_add, CarArt.Look.GO), Row.IMAGE_TYPE_SMALL)
        .setBrowsable(true).setOnClickListener { startSession() }.build()
    )
    opened.forEach { (paneKey, title) -> list.addItem(sessionRow(paneKey, title, withProject = false)) }
    return ListTemplate.Builder().setTitle(project).setHeaderAction(Action.BACK).setSingleList(list.build())
      .floating(null) { SessionsScreen(carContext, hostId, project) }.build()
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
 * Reply and Read new first, then the session's messages, newest first: who wrote each and when,
 * then how it starts (owner, 2026-11-30: no "Najnowsza/Poprzednia/Wcześniejsza" rows). The messages
 * are the ones there when the screen opened, so the row titles stay and an update is a refresh;
 * Refresh reopens it with the new ones. Until the phone sends them, it shows as loading.
 */
class SessionScreen(carContext: CarContext, internal val paneKey: String, private val title: String) :
  OrcaScreen(carContext) {
  // As many message rows as there were messages when it opened. A new message moves the others
  // down in place, the oldest drops off the end: titles and the row count stay, so the host takes
  // it as a refresh, not a new screen (owner, 2026-12-02).
  private var slots: Int? = SessionHub.history(paneKey)?.size?.coerceAtLeast(1)

  override fun onGetTemplate(): Template {
    val messages = SessionHub.history(paneKey)
      ?: return ListTemplate.Builder().setTitle(title).setHeaderAction(Action.BACK).setLoading(true).build()
    val count = slots ?: messages.size.coerceAtLeast(1).also { slots = it }
    val session = SessionHub.session(paneKey)
    val list = ItemList.Builder()
    val reply = Row.Builder().setTitle(CarWords.reply).addText(CarArt.stateLine(session, "", withModel = true))
      .setImage(CarArt.round(carContext, R.drawable.orca_car_mic, CarArt.Look.GO), Row.IMAGE_TYPE_SMALL)
    if (session?.canReply == true) {
      reply.setBrowsable(true).setOnClickListener { screenManager.push(ReplyScreen(carContext, paneKey, title)) }
    } else {
      reply.addText(CarWords.cannotReply)
    }
    list.addItem(reply.build())
    for (slot in 0 until count) list.addItem(messageRow(slot, messages.getOrNull(slot)))
    return ListTemplate.Builder().setTitle(title).setHeaderAction(Action.BACK).setSingleList(list.build())
      .floating(if (session?.canReply == true) ({ screenManager.push(ReplyScreen(carContext, paneKey, title)) }) else null) {
        SessionScreen(carContext, paneKey, title)
      }.build()
  }

  /**
   * One message's row. Its title is only an icon, a person for the owner or a robot for the
   * agent, on the same character, so the title stays the same whoever wrote; who and when, then
   * how it starts, are its text lines.
   */
  private fun messageRow(slot: Int, message: SessionHub.Message?): Row {
    val icon = if (message?.fromUser == true) R.drawable.orca_car_person else R.drawable.orca_car_robot
    val look = if (message?.fromUser == true) CarArt.Look.YOU else CarArt.Look.MAIN
    val row = Row.Builder().setTitle(CarArt.iconTitle(carContext, icon, look))
    if (message == null) return row.addText(CarWords.noMessage).build()
    row.addText(messageLabel(message))
    row.addText(firstLines(message.snippet, 1, 160).firstOrNull() ?: CarWords.noMessage)
    // The message now in this slot, when tapped.
    val read = {
      SessionHub.history(paneKey)?.getOrNull(slot)?.let {
        RemoteHub.command(carContext, RemoteCommand.ReadMessage(paneKey, it.id), CarRemote.name)
      }
      Unit
    }
    row.setOnClickListener { read() }
    if (carContext.carAppApiLevel >= 6) {
      row.addAction(Action.Builder().setIcon(CarArt.icon(carContext, R.drawable.orca_voice_play)).setOnClickListener { read() }.build())
    }
    return row.build()
  }
}

/**
 * The sessions with the latest messages, newest first, one row each (owner, 2026-11-30: the first
 * screen keeps no "latest session" rows; this list is where the latest sessions are). A row opens
 * its session, so a reply is the fourth step.
 */
class RecentScreen(carContext: CarContext) : OrcaScreen(carContext) {
  private val opened = SessionHub.recent.distinctBy { it.paneKey }

  private val time = DateFormat.getTimeInstance(DateFormat.SHORT, Locale.getDefault())

  override fun onGetTemplate(): Template {
    val list = ItemList.Builder().setNoItemsMessage(CarWords.noRecent)
    opened.forEach { recent ->
      val session = SessionHub.session(recent.paneKey)
      val row = Row.Builder().setTitle(session?.title ?: recent.project)
        .addText("${recent.project} · ${time.format(Date(recent.at))}")
        .addText(firstLines(recent.snippet, 1, 160).firstOrNull() ?: CarWords.noMessage)
      if (session != null) {
        row.setBrowsable(true).setOnClickListener { screenManager.push(SessionScreen(carContext, session.paneKey, session.title)) }
      } else {
        row.setOnClickListener { RemoteHub.command(carContext, RemoteCommand.ReadMessage(recent.paneKey, recent.id), CarRemote.name) }
      }
      list.addItem(row.build())
    }
    return ListTemplate.Builder().setTitle(CarWords.recent).setHeaderAction(Action.BACK).setSingleList(list.build())
      .floating(null) { RecentScreen(carContext) }.build()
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
  val startOver get() = say("Od nowa", "Start over")
  val goOn get() = say("Mów dalej", "Continue")
  val start get() = say("Zacznij", "Start")
  val pressStart get() = say("Naciśnij Zacznij i mów. Słucham do Wyślij.", "Press Start and speak. I listen until Send.")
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
  val cancelled get() = say("Anulowano, nic nie wysłano.", "Cancelled, nothing sent.")
  val play get() = say("Wznów", "Play")
  val stop get() = say("Stop", "Stop")
  val yourReply get() = say("Twoja odpowiedź", "Your reply")
  val listening get() = say("Słucham…", "Listening…")
  val send get() = say("Wyślij", "Send")
  val sending get() = say("Wysyłam…", "Sending…")
  val closing get() = say("Zamykam sesję…", "Closing the session…")
  val closeSessionWords get() = say("Zamknij sesję.", "Close the session.")
  val finishing get() = say("Kończę słuchanie…", "Finishing…")
  val router get() = say("Router sesji", "Session router")
  val noRouter get() = say("Brak czatu SessionRouter na komputerze.", "No SessionRouter chat on the computer.")
  val sayFirst get() = say("Najpierw powiedz odpowiedź.", "Say your reply first.")
  val noRecognizer get() = say("Telefon nie rozpoznaje mowy.", "The phone has no speech recognition.")
  // The media list (CarMediaBrowser) still offers it.
  val readNew get() = say("Czytaj nowe wiadomości tej sesji", "Read this session's new messages")
  val readNewHint get() = say("Na bieżąco, a innych sesji nie.", "As they come, and no other session's.")
  val askingMicrophone get() = say("Zezwól Orce na mikrofon na telefonie.", "Allow Orca the microphone on the phone.")
  val noMicrophone get() = say("Brak zgody na mikrofon. Telefon: Ustawienia, Aplikacje, Orca, Uprawnienia, Mikrofon.", "No microphone permission. Phone: Settings, Apps, Orca, Permissions, Microphone.")
  val microphoneClosed get() = say("Auto zamknęło mikrofon. Mów dalej, żeby wznowić.", "The car closed the microphone. Continue to resume.")
  val longSilence get() = say("Długa cisza. Mów dalej, żeby wznowić.", "A long silence. Continue to resume.")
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
