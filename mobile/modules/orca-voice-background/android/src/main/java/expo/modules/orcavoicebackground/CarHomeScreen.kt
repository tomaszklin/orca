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
import androidx.car.app.model.ForegroundCarColorSpan
import androidx.car.app.model.GridItem
import androidx.car.app.model.GridTemplate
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
  private var frozenWithData = false
  private var frozen = false
  private var away = false
  // A tab to show for one template, so the next one may bring new rows (see refresh).
  private var bounce: String? = null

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
    val shown = bounce ?: tab
    if (bounce != null) {
      bounce = null
      freeze()
      main.postDelayed({ invalidate() }, BOUNCE_MS)
    }
    val content = when (shown) {
      COMPUTERS -> computers()
      READING -> playerGrid(carContext) { invalidate() }.build()
      else -> sessions()
    }
    return TabTemplate.Builder(object : TabTemplate.TabCallback {
      override fun onTabSelected(tabContentId: String) {
        tab = tabContentId
        freeze()
        invalidate()
      }
    })
      .setHeaderAction(Action.APP_ICON)
      .addTab(tab(SESSIONS, HomeWords.sessions, R.drawable.orca_car_chat))
      .addTab(tab(COMPUTERS, CarWords.computers, R.drawable.orca_car_computer))
      .addTab(tab(READING, PlayerWords.title, R.drawable.orca_car_reading))
      .setTabContents(TabContents.Builder(content).build())
      .setActiveTabContentId(shown)
      .build()
  }

  override fun stale(): Boolean = when (tab) {
    SESSIONS -> sessionRows != currentSessions()
    COMPUTERS -> hostTiles != SessionHub.hosts.map { it.id to it.name }
    else -> false
  }

  /**
   * The root screen cannot be popped. A template showing another tab is a refresh (TabTemplate),
   * and so is the next one, back on this tab with new rows: for a moment the other tab shows.
   */
  override fun refresh() {
    bounce = if (tab == SESSIONS) READING else SESSIONS
    invalidate()
  }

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
      .addAction(fab(R.drawable.orca_car_mic, CarColor.GREEN) { dictateToRouter() })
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
        .append(CarWords.summary(null, sessions.size, busy))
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
    if (level >= 7) grid.addAction(fab(R.drawable.orca_car_mic, CarColor.GREEN) { dictateToRouter() })
    return grid.build()
  }

  private fun dictateToRouter() {
    val router = SessionHub.sessions.firstOrNull { it.router }
    if (router == null || !router.canReply) {
      CarToast.makeText(carContext, CarWords.noRouter, CarToast.LENGTH_LONG).show()
      return
    }
    screenManager.push(ReplyScreen(carContext, router.paneKey, router.title))
  }

  private fun fab(drawable: Int, color: CarColor, onClick: () -> Unit): Action =
    Action.Builder().setIcon(CarArt.icon(carContext, drawable)).setBackgroundColor(color).setOnClickListener { onClick() }.build()

  private fun readerFab(): Action {
    val (drawable, control) = when (SessionHub.readerState) {
      "reading" -> R.drawable.orca_voice_pause to ReadAloudControls.PAUSE
      "paused", "stopped" -> R.drawable.orca_voice_play to ReadAloudControls.PLAY
      else -> R.drawable.orca_voice_stop to ReadAloudControls.STOP_READING
    }
    return fab(drawable, CarColor.BLUE) { RemoteHub.command(carContext, RemoteCommand.Reader(control), CarRemote.name) }
  }

  private companion object {
    const val WAIT_MS = 6_000L
    const val MAX_SESSIONS = 20
    const val BOUNCE_MS = 300L
    const val SESSIONS = "sessions"
    const val COMPUTERS = "computers"
    const val READING = "reading"
  }
}

private val rowTime = DateFormat.getTimeInstance(DateFormat.SHORT, Locale.getDefault())

/**
 * A session's row: its initials in the colour of its state, the state in colour, where and when,
 * how its last message starts; it opens the session. From car API 6 a play button reads its newest
 * message, from 8 a reply button dictates to it.
 */
internal fun OrcaScreen.sessionRow(paneKey: String, title: String, withProject: Boolean): Row {
  val level = carContext.carAppApiLevel
  val session = SessionHub.session(paneKey)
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
    STOP(0xFF5A2A2E, 0xFFFFB4B4),
    ROUTER(0xFFB48CFF, 0xFF1B1030),
  }

  /**
   * Light colours on the car's dark screen, darker ones on a light screen (owner, 2026-12-01: the
   * standard green and red were too dark on black).
   */
  enum class Tone(val color: CarColor) {
    GOOD(CarColor.createCustom(0xFF1B7F3B.toInt(), 0xFF8CF5A8.toInt())),
    WAIT(CarColor.createCustom(0xFF8A5A00.toInt(), 0xFFFFD670.toInt())),
    BUSY(CarColor.createCustom(0xFF1A5FB4.toInt(), 0xFF9CC3FF.toInt())),
    BAD(CarColor.createCustom(0xFFB3261E.toInt(), 0xFFFF9C94.toInt())),
  }

  /** Send: green, as the floating microphone. */
  val sendColor: CarColor = CarColor.createCustom(0xFF1B7F3B.toInt(), 0xFF3CCF6E.toInt())

  private const val SIZE = 160
  private val cache = object : LinkedHashMap<String, CarIcon>(64, 0.75f, true) {
    override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, CarIcon>?) = size > 64
  }

  fun icon(context: Context, drawable: Int): CarIcon =
    CarIcon.Builder(IconCompat.createWithResource(context, drawable)).build()

  fun colored(text: String, tone: Tone): CharSequence = SpannableString(text).apply {
    setSpan(ForegroundCarColorSpan.create(tone.color), 0, length, Spanned.SPAN_INCLUSIVE_EXCLUSIVE)
  }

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

  /** "● state · rest", the state in its colour. */
  fun stateLine(session: SessionHub.Session?, rest: String): CharSequence {
    val state = if (session == null) CarWords.ended else CarWords.state(session.state)
    val tone = tone(session?.state)
    val line = SpannableStringBuilder(if (tone == null) "● $state" else colored("● $state", tone))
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
}
