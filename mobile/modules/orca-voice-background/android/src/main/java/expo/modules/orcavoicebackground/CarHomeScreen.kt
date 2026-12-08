package expo.modules.orcavoicebackground

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Typeface
import android.os.Handler
import android.os.Looper
import android.text.SpannableString
import android.text.SpannableStringBuilder
import android.text.Spanned
import androidx.car.app.CarContext
import androidx.car.app.CarToast
import androidx.car.app.annotations.ExperimentalCarApi
import androidx.car.app.model.Action
import androidx.car.app.model.CarColor
import androidx.car.app.model.CarIcon
import androidx.car.app.model.CarIconSpan
import androidx.car.app.model.ForegroundCarColorSpan
import androidx.car.app.model.GridItem
import androidx.car.app.model.GridSection
import androidx.car.app.model.GridTemplate
import androidx.car.app.model.SectionedItemTemplate
import androidx.car.app.model.ItemList
import androidx.car.app.model.ListTemplate
import androidx.car.app.model.Row
import androidx.car.app.model.Tab
import androidx.car.app.model.TabContents
import androidx.car.app.model.TabTemplate
import androidx.car.app.model.Template
import androidx.core.content.ContextCompat
import androidx.core.graphics.drawable.IconCompat
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import java.text.DateFormat
import java.util.Date
import java.util.Locale

/**
 * Orca Voice fork: the first screen on Android Auto hosts of car API 6 and up (owner, 2026-11-30:
 * "look at WhatsApp: icons, a sensible layout, a floating button; ours is grey, a wall of text").
 * Three tabs: Sessions (the router, then the sessions with the latest messages), Computers (tiles),
 * and Reading (the reader's buttons). The green floating microphone dictates to the session router,
 * the other one plays or pauses the reader. Each tab's rows are fixed when it is selected or the
 * screen comes back from another one (the host lets a screen change freely then), so data from the
 * phone in between is a refresh (owner, 2026-12-01: the session just replied to goes on top).
 */
class HomeScreen(carContext: CarContext) : OrcaScreen(carContext) {
  private val openedAt = System.currentTimeMillis()
  private val main = Handler(Looper.getMainLooper())
  private val level = carContext.carAppApiLevel
  private var tab = SESSIONS
  private var sessionRows: List<Pair<String, String>> = emptyList()
  private var hostTiles: List<Pair<String, String>> = emptyList()
  // The Projects tab: each computer and its project names, fixed with the other tabs' rows.
  private var projectSections: List<Triple<String, String, List<String>>> = emptyList()
  private var frozenWithData = false
  private var frozen = false
  private var away = false

  init {
    lifecycle.addObserver(object : DefaultLifecycleObserver {
      override fun onStop(owner: LifecycleOwner) {
        away = true
      }

      override fun onStart(owner: LifecycleOwner) {
        if (away) freeze()
        away = false
      }
    })
  }

  private fun freeze() {
    // Every session, most recently active first (owner, 2026-12-01: the recent messages alone
    // showed two sessions).
    sessionRows = currentSessions()
    hostTiles = SessionHub.hosts.map { it.id to it.name }
    projectSections = SessionHub.hosts.map { host ->
      Triple(host.id, host.name, SessionHub.projects.filter { it.hostId == host.id }.map { it.name })
    }
    frozen = true
    frozenWithData = SessionHub.updatedAt != 0L
  }

  override fun onGetTemplate(): Template {
    // Loading until the phone's first data, so its arrival is a refresh, not another step.
    if (SessionHub.updatedAt == 0L && System.currentTimeMillis() - openedAt < WAIT_MS) {
      main.postDelayed({ invalidate() }, WAIT_MS)
      return TabTemplate.Builder(object : TabTemplate.TabCallback {}).setLoading(true).build()
    }
    if (!frozen || (!frozenWithData && SessionHub.updatedAt != 0L)) freeze()
    val content = when (tab) {
      COMPUTERS -> computers()
      PROJECTS -> if (level >= 8) projects() else sessions()
      READING -> playerGrid(carContext) { invalidate() }.build()
      else -> sessions()
    }
    val tabs = TabTemplate.Builder(object : TabTemplate.TabCallback {
      override fun onTabSelected(tabContentId: String) {
        tab = tabContentId
        freeze()
        invalidate()
      }
    })
      .setHeaderAction(Action.APP_ICON)
      .addTab(tab(SESSIONS, HomeWords.sessions, R.drawable.orca_car_chat))
    // Car API 8: Projects, computers as headers and their projects as tiles, so a project is one
    // tap from the first screen; it replaced Computers (owner, 2026-12-02). The template is still
    // marked experimental by Google. Older hosts keep Computers.
    if (level >= 8) tabs.addTab(tab(PROJECTS, HomeWords.projects, R.drawable.orca_car_folder))
    else tabs.addTab(tab(COMPUTERS, CarWords.computers, R.drawable.orca_car_computer))
    tabs.addTab(tab(READING, PlayerWords.title, R.drawable.orca_car_reading))
    return tabs.setTabContents(tabContents(content)).setActiveTabContentId(tab).build()
  }

  @OptIn(ExperimentalCarApi::class)
  private fun tabContents(content: Template): TabContents =
    if (level >= 8) TabContents.Builder(content, true).build() else TabContents.Builder(content).build()

  @OptIn(ExperimentalCarApi::class)
  private fun projects(): Template {
    val template = SectionedItemTemplate.Builder()
    projectSections.forEach { (hostId, hostName, names) ->
      val connected = SessionHub.hosts.firstOrNull { it.id == hostId }?.connected == true
      val section = GridSection.Builder().setTitle(if (connected) hostName else "$hostName · ${CarWords.disconnected}")
        .setNoItemsMessage(CarWords.noProjects)
        // Medium: five in a row on the owner's screen; large gave three, and four is no size the
        // host offers. Five it is (owner, 2026-12-03).
        .setItemSize(GridSection.ITEM_SIZE_MEDIUM).setItemImageShape(GridSection.ITEM_IMAGE_SHAPE_CIRCLE)
      names.forEach { project ->
        val sessions = SessionHub.sessions.filter { it.hostId == hostId && it.project == project }
        val busy = sessions.count { it.state != "done" }
        val text = if (sessions.isEmpty()) CarWords.noSessions else CarArt.counts(sessions.size, busy)
        section.addItem(
          GridItem.Builder().setTitle(project).setText(text)
            .setImage(
              CarArt.round(carContext, R.drawable.orca_car_folder, if (busy > 0) CarArt.Look.MAIN else CarArt.Look.PLAIN),
              GridItem.IMAGE_TYPE_LARGE
            )
            .setOnClickListener { screenManager.push(SessionsScreen(carContext, hostId, project)) }.build()
        )
      }
      template.addSection(section.build())
    }
    return template.addAction(micFab(null)).addAction(readerFab()).build()
  }

  // No refresh by itself: the root screen cannot be popped and pushed again, and showing another
  // tab for a moment (build 149) left the car showing one tab while taps went to the other
  // (owner, 2026-12-01: a reader button opened a session).

  private fun currentSessions() =
    SessionHub.byActivity().filter { !it.router }.take(MAX_SESSIONS).map { it.paneKey to it.title }

  private fun tab(id: String, title: String, drawable: Int): Tab =
    Tab.Builder().setContentId(id).setTitle(title).setIcon(CarArt.icon(carContext, drawable)).build()

  private fun sessions(): Template {
    val list = ItemList.Builder()
    list.addItem(routerRow())
    sessionRows.forEach { (paneKey, title) -> list.addItem(sessionRow(paneKey, title, withProject = true)) }
    if (sessionRows.isEmpty()) list.addItem(Row.Builder().setTitle(CarWords.noRecent).addText(CarWords.updated()).build())
    return ListTemplate.Builder().setSingleList(list.build())
      .addAction(micFab(null))
      .addAction(readerFab())
      .build()
  }

  // The session router first: a command said there goes to the session it names (owner, 2026-11-29).
  private fun routerRow(): Row {
    val router = SessionHub.sessions.firstOrNull { it.router }
    val row = Row.Builder().setTitle(CarWords.router)
      .setImage(CarArt.round(carContext, R.drawable.orca_car_router, CarArt.Look.ROUTER), Row.IMAGE_TYPE_SMALL)
    if (router == null || !router.canReply) return row.addText(CarWords.noRouter).build()
    return row.addText(HomeWords.routerHint)
      .setOnClickListener { dictateToRouter() }
      .addAction(
        Action.Builder().setTitle(HomeWords.speak).setIcon(CarArt.icon(carContext, R.drawable.orca_car_mic))
          .setOnClickListener { dictateToRouter() }.build()
      ).build()
  }

  @OptIn(ExperimentalCarApi::class)
  private fun computers(): Template {
    val list = ItemList.Builder().setNoItemsMessage(CarWords.noHosts)
    hostTiles.forEach { (id, name) ->
      val host = SessionHub.hosts.firstOrNull { it.id == id }
      val sessions = SessionHub.sessions.filter { it.hostId == id }
      val busy = sessions.count { it.state != "done" }
      val text: CharSequence = if (host?.connected != true) CarArt.colored(CarWords.disconnected, CarArt.Tone.BAD)
      else SpannableStringBuilder(CarArt.colored(HomeWords.online, CarArt.Tone.GOOD)).append(" · ")
        .append(CarArt.counts(sessions.size, busy))
      list.addItem(
        GridItem.Builder().setTitle(name).setText(text)
          .setImage(
            CarArt.round(carContext, R.drawable.orca_car_computer, if (host?.connected == true) CarArt.Look.MAIN else CarArt.Look.PLAIN),
            GridItem.IMAGE_TYPE_LARGE
          )
          .setOnClickListener { screenManager.push(ProjectsScreen(carContext, id, name)) }.build()
      )
    }
    val grid = GridTemplate.Builder().setSingleList(list.build())
      .setItemSize(GridTemplate.ITEM_SIZE_MEDIUM).setItemImageShape(GridTemplate.ITEM_IMAGE_SHAPE_CIRCLE)
    if (level >= 7) grid.addAction(micFab(null)).addAction(readerFab())
    return grid.build()
  }

  private companion object {
    const val WAIT_MS = 6_000L
    const val MAX_SESSIONS = 20
    const val SESSIONS = "sessions"
    const val COMPUTERS = "computers"
    const val READING = "reading"
    const val PROJECTS = "projects"
  }
}

private val rowTime = DateFormat.getTimeInstance(DateFormat.SHORT, Locale.getDefault())

/**
 * A session's row: its initials in the colour of its state, the state in colour, where and when,
 * how its last message starts; it opens the session. From car API 6 a play button reads its newest
 * message, from 8 a reply button dictates to it.
 */
internal fun OrcaScreen.sessionRow(listedKey: String, title: String, withProject: Boolean): Row {
  val level = carContext.carAppApiLevel
  val session = SessionHub.session(listedKey)
  // A chat started from the car is listed by its own key once the computer lists it.
  val paneKey = session?.paneKey ?: listedKey
  val recent = SessionHub.recent.firstOrNull { it.paneKey == paneKey }
  val where = listOfNotNull(
    (recent?.project ?: session?.project)?.takeIf { withProject },
    recent?.at?.let { rowTime.format(Date(it)) }
  ).joinToString(" · ")
  val row = Row.Builder().setTitle(title)
    .setImage(CarArt.initials(title, CarArt.stateColor(session)), Row.IMAGE_TYPE_SMALL)
    .addText(CarArt.stateLine(session, where))
    .addText(firstLines(session?.snippet ?: recent?.snippet, 1, 160).firstOrNull() ?: CarWords.noMessage)
    .setOnClickListener { screenManager.push(SessionScreen(carContext, paneKey, session?.title ?: title)) }
  if (level >= 6) {
    row.addAction(
      Action.Builder().setIcon(CarArt.icon(carContext, R.drawable.orca_voice_play)).setOnClickListener {
        val newest = SessionHub.recent.firstOrNull { it.paneKey == paneKey }
        RemoteHub.command(carContext, RemoteCommand.ReadMessage(paneKey, newest?.id), CarRemote.name)
      }.build()
    )
  }
  if (level >= 8 && session?.canReply == true) {
    row.addAction(
      Action.Builder().setIcon(CarArt.icon(carContext, R.drawable.orca_car_reply))
        .setOnClickListener { screenManager.push(ReplyScreen(carContext, paneKey, session.title)) }.build()
    )
  }
  return row.build()
}

/** Colours and pictures for the car screens: round icons, initials, coloured state words. */
internal object CarArt {
  enum class Look(val background: Long, val foreground: Long) {
    MAIN(0xFF4FD1C5, 0xFF06302C),
    GO(0xFF3CCF6E, 0xFF06210F),
    PLAIN(0xFF3A3D44, 0xFFFFFFFF),
    OFF(0xFF2A2C31, 0xFF6B6F78),
    STOP(0xFF5A2A2E, 0xFFFFB4B4),
    ROUTER(0xFFB48CFF, 0xFF1B1030),
    YOU(0xFFC9CDD4, 0xFF1B1C1F),
  }

  /**
   * Light colours, also as the "light screen" variant: Android Auto draws its screens dark but
   * picked that variant in the day (Desktop Head Unit, 2026-12-01), so the darker ones looked dull
   * on black (owner, 2026-12-01).
   */
  enum class Tone(val color: CarColor) {
    GOOD(bright(0xFF8CF5A8)),
    WAIT(bright(0xFFFFD670)),
    BUSY(bright(0xFF9CC3FF)),
    BAD(bright(0xFFFF9C94)),
    MODEL(bright(0xFFD0BCFF)),
  }

  fun bright(color: Long): CarColor = CarColor.createCustom(color.toInt(), color.toInt())

  /** Send and the floating microphone: green; the reader's floating button: blue. */
  val sendColor: CarColor get() = bright(0xFF3CCF6E)
  val readerColor: CarColor get() = bright(0xFF6AA8FF)

  private const val SIZE = 160
  private val cache = object : LinkedHashMap<String, CarIcon>(64, 0.75f, true) {
    override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, CarIcon>?) = size > 64
  }

  fun icon(context: Context, drawable: Int): CarIcon =
    CarIcon.Builder(IconCompat.createWithResource(context, drawable)).build()

  fun colored(text: String, tone: Tone): CharSequence = SpannableString(text).apply {
    setSpan(ForegroundCarColorSpan.create(tone.color), 0, length, Spanned.SPAN_INCLUSIVE_EXCLUSIVE)
  }

  /**
   * A tile's sessions as "5 / 2": all of them, then the active ones in blue. "sesje: 5 · aktywne: 2"
   * was cut off on the project tiles (owner, 2026-12-08).
   */
  fun counts(sessions: Int, busy: Int): CharSequence =
    SpannableStringBuilder("$sessions / ").append(if (busy > 0) colored("$busy", Tone.BUSY) else "0")

  fun tone(state: String?): Tone? = when (state) {
    "working" -> Tone.BUSY
    "waiting", "blocked" -> Tone.WAIT
    "done" -> Tone.GOOD
    else -> null
  }

  fun stateColor(session: SessionHub.Session?): Long = when (tone(session?.state)) {
    Tone.BUSY -> 0xFF6AA8FF
    Tone.WAIT -> 0xFFF5B942
    Tone.GOOD -> 0xFF3CCF6E
    else -> 0xFF9AA0A6
  }

  /**
   * "● state · Opus 5.5 high · rest": the state in its colour, then the model and effort in
   * violet (owner, 2026-12-01: "beside done / working, the model and the effort").
   */
  fun stateLine(session: SessionHub.Session?, rest: String, withModel: Boolean = false): CharSequence {
    val state = if (session == null) CarWords.ended else CarWords.state(session.state)
    val tone = tone(session?.state)
    val line = SpannableStringBuilder(if (tone == null) "● $state" else colored("● $state", tone))
    // Only in the session itself, as "model | effort" (owner, 2026-12-01).
    val model = if (withModel) listOfNotNull(session?.model, session?.effort).joinToString(" | ") else ""
    if (model.isNotEmpty()) line.append(" · ").append(colored(model, Tone.MODEL))
    if (rest.isNotEmpty()) line.append(" · ").append(rest)
    return line
  }

  /** A drawable on a coloured circle, drawn here so the host does not tint it grey. */
  fun round(context: Context, drawable: Int, look: Look): CarIcon = cache.getOrPut("r$drawable/$look") {
    val bitmap = Bitmap.createBitmap(SIZE, SIZE, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    canvas.drawCircle(SIZE / 2f, SIZE / 2f, SIZE / 2f, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = look.background.toInt() })
    ContextCompat.getDrawable(context, drawable)?.mutate()?.let {
      it.setTint(look.foreground.toInt())
      val inset = SIZE / 4
      it.setBounds(inset, inset, SIZE - inset, SIZE - inset)
      it.draw(canvas)
    }
    CarIcon.Builder(IconCompat.createWithBitmap(bitmap)).build()
  }

  /** A row title that is only [drawable] on a circle: one character under an icon span. */
  fun iconTitle(context: Context, drawable: Int, look: Look): CharSequence = SpannableString("•").apply {
    setSpan(CarIconSpan.create(round(context, drawable, look), CarIconSpan.ALIGN_CENTER), 0, 1, Spanned.SPAN_INCLUSIVE_EXCLUSIVE)
  }

  /** One or two letters on a coloured circle, as a contact's picture. */
  fun initials(name: String, background: Long): CarIcon {
    val words = name.split(' ', '-', '_', '·', '/').filter { it.any(Char::isLetterOrDigit) }
    val letters = words.take(2).joinToString("") { word -> word.first { it.isLetterOrDigit() }.uppercase() }.ifEmpty { "?" }
    return cache.getOrPut("i$letters/$background") {
      val bitmap = Bitmap.createBitmap(SIZE, SIZE, Bitmap.Config.ARGB_8888)
      val canvas = Canvas(bitmap)
      val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = background.toInt() }
      canvas.drawCircle(SIZE / 2f, SIZE / 2f, SIZE / 2f, paint)
      paint.color = 0xFF111111.toInt()
      paint.textSize = SIZE * 0.4f
      paint.typeface = Typeface.DEFAULT_BOLD
      paint.textAlign = Paint.Align.CENTER
      canvas.drawText(letters, SIZE / 2f, SIZE / 2f - (paint.descent() + paint.ascent()) / 2, paint)
      CarIcon.Builder(IconCompat.createWithBitmap(bitmap)).build()
    }
  }
}

/** Polish on a Polish phone, English elsewhere. */
private object HomeWords {
  private fun say(polish: String, english: String) = if (Locale.getDefault().language == "pl") polish else english
  val sessions get() = say("Sesje", "Sessions")
  val routerHint get() = say("Powiedz, do której sesji mówisz.", "Say which session you are talking to.")
  val speak get() = say("Mów", "Speak")
  val online get() = say("online", "online")
  val projects get() = say("Projekty", "Projects")
}
