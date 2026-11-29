package expo.modules.orcavoicebackground

import android.content.ComponentName
import android.content.Context
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.media.MediaDescription
import android.media.browse.MediaBrowser
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.Process
import android.service.media.MediaBrowserService
import java.text.DateFormat
import java.util.Date
import java.util.Locale

/**
 * Orca Voice fork: Orca as an Android Auto media app, the one car screen a sideloaded app gets.
 * Folders go computer, project, session; a session's items read its last message, follow it live,
 * or post a message the driver answers by voice ([CarReplyNotification]).
 */
class CarMediaBrowser : MediaBrowserService() {
  // The player refreshes its folders when the sessions change, while Android Auto runs it.
  private var stopListening: (() -> Unit)? = null

  override fun onCreate() {
    super.onCreate()
    instance = this
    stopListening = RemoteHub.subscribe { if (it == RemoteEvent.SessionsChanged) refresh() }
    sessionToken = ReadAloudMediaSession.keep(this)
    ReadAloudSpeech.setForCar(true)
  }

  override fun onDestroy() {
    stopListening?.invoke()
    stopListening = null
    instance = null
    ReadAloudSpeech.setForCar(false)
    ReadAloudMediaSession.letGo()
    super.onDestroy()
  }

  // The folders carry agents' messages, so only Android Auto, system apps and Orca may browse them.
  override fun onGetRoot(clientPackageName: String, clientUid: Int, rootHints: Bundle?): BrowserRoot? =
    if (trusted(clientPackageName, clientUid)) BrowserRoot(ROOT, null) else null

  private fun trusted(packageName: String, uid: Int): Boolean =
    uid == Process.myUid() || packageName == ANDROID_AUTO || runCatching {
      (packageManager.getApplicationInfo(packageName, 0).flags and ApplicationInfo.FLAG_SYSTEM) != 0
    }.getOrDefault(false)

  override fun onLoadChildren(parentId: String, result: Result<MutableList<MediaBrowser.MediaItem>>) {
    main.post { shown.add(parentId) }
    val parts = parentId.split(SEPARATOR)
    result.sendResult(
      when (parts[0]) {
        // Cars take only browsable items at the root, shown as tabs.
        ROOT -> mutableListOf(folder(HOSTS, CarWords.computers, null), folder(RECENT, CarWords.recent, null))
        HOSTS -> hostItems()
        HOST -> projectItems(parts.getOrElse(1) { "" })
        PROJECT -> sessionItems(parts.getOrElse(1) { "" }, parts.getOrElse(2) { "" })
        SESSION -> actionItems(parentId.removePrefix(SESSION + SEPARATOR))
        RECENT -> recentItems()
        else -> mutableListOf()
      }
    )
  }

  private fun hostItems(): MutableList<MediaBrowser.MediaItem> {
    val hosts = SessionHub.hosts
    if (hosts.isEmpty()) return mutableListOf(note(CarWords.noHosts, CarWords.updated()))
    return hosts.map { host ->
      val sessions = SessionHub.sessions.filter { it.hostId == host.id }
      val text = if (!host.connected) CarWords.disconnected
      else CarWords.summary(sessions.map { it.project }.distinct().size, sessions.size, sessions.count { it.state != "done" })
      folder(id(HOST, host.id), host.name, text)
    }.toMutableList()
  }

  // Every project of the host, sessions or not, most recently active first.
  private fun projectItems(hostId: String): MutableList<MediaBrowser.MediaItem> {
    val projects = SessionHub.projects.filter { it.hostId == hostId }
    if (projects.isEmpty()) return mutableListOf(note(CarWords.noProjects, CarWords.updated()))
    return projects.map { project ->
      val inProject = SessionHub.sessions.filter { it.hostId == hostId && it.project == project.name }
      val text = if (inProject.isEmpty()) CarWords.noSessions
      else CarWords.summary(null, inProject.size, inProject.count { it.state != "done" })
      folder(id(PROJECT, hostId, project.name), project.name, text)
    }.toMutableList()
  }

  // New session first, then the project's sessions.
  private fun sessionItems(hostId: String, project: String): MutableList<MediaBrowser.MediaItem> {
    val sessions = SessionHub.sessions.filter { it.hostId == hostId && it.project == project }
    val items = mutableListOf(playable(id(NEW, hostId, project), CarWords.newSession, CarWords.newSessionHint))
    sessions.forEach { items.add(folder(id(SESSION, it.paneKey), it.title, listOfNotNull(status(it), firstLine(it.snippet)).joinToString(" · "))) }
    return items
  }

  // Reply first, then the session's messages newest first (owner, 2026-11-26), then Read new.
  private fun actionItems(paneKey: String): MutableList<MediaBrowser.MediaItem> {
    val session = SessionHub.session(paneKey) ?: return mutableListOf(note(CarWords.ended, null))
    val items = mutableListOf(
      if (session.canReply) playable(id(REPLY, paneKey), CarWords.reply, CarWords.replyHint)
      else note(CarWords.reply, CarWords.cannotReply)
    )
    val history = SessionHub.history(paneKey)
    val time = DateFormat.getTimeInstance(DateFormat.SHORT, Locale.getDefault())
    when {
      history == null -> items.add(note(CarWords.loading, null))
      history.isEmpty() -> items.add(note(CarWords.noMessage, null))
      else -> history.forEach {
        val who = if (it.fromUser) CarWords.you else CarWords.agent
        items.add(playable(id(MESSAGE, paneKey, it.id), firstLine(it.snippet) ?: CarWords.noMessage, "$who · ${time.format(Date(it.at))}"))
      }
    }
    val live = SessionHub.live == paneKey
    items.add(playable(id(LIVE, paneKey), "${CarWords.readNew}: ${if (live) CarWords.on else CarWords.off}", CarWords.readNewHint))
    return items
  }

  private fun recentItems(): MutableList<MediaBrowser.MediaItem> {
    val recent = SessionHub.recent
    if (recent.isEmpty()) return mutableListOf(note(CarWords.noRecent, null))
    val time = DateFormat.getTimeInstance(DateFormat.SHORT, Locale.getDefault())
    return recent.map {
      playable(id(RECENT_ITEM, it.id, it.paneKey), "${it.project} · ${time.format(Date(it.at))}", firstLine(it.snippet))
    }.toMutableList()
  }

  private fun status(session: SessionHub.Session): String =
    if (session.paneKey == SessionHub.live) "${CarWords.state(session.state)} · ${CarWords.liveOn}" else CarWords.state(session.state)

  private fun firstLine(text: String?): String? =
    text?.lineSequence()?.map { it.trim() }?.firstOrNull { it.isNotEmpty() }

  private fun item(mediaId: String, title: String, subtitle: String?, flags: Int) =
    MediaBrowser.MediaItem(MediaDescription.Builder().setMediaId(mediaId).setTitle(title).setSubtitle(subtitle).build(), flags)

  private fun folder(mediaId: String, title: String, subtitle: String?) =
    item(mediaId, title, subtitle, MediaBrowser.MediaItem.FLAG_BROWSABLE)

  private fun playable(mediaId: String, title: String, subtitle: String?) =
    item(mediaId, title, subtitle, MediaBrowser.MediaItem.FLAG_PLAYABLE)

  // Something to read where a list would be empty; playing it does nothing.
  private fun note(title: String, subtitle: String?) = playable(NOTE, title, subtitle)

  companion object {
    private const val ANDROID_AUTO = "com.google.android.projection.gearhead"
    private const val SEPARATOR = "\u001f"
    private const val ROOT = "orca-root"
    private const val HOSTS = "orca-hosts"
    private const val RECENT = "orca-recent"
    private const val HOST = "host"
    private const val PROJECT = "project"
    private const val SESSION = "session"
    private const val MESSAGE = "message"
    private const val NEW = "new"
    private const val LIVE = "live"
    private const val REPLY = "reply"
    private const val RECENT_ITEM = "recent"
    private const val NOTE = "orca-note"
    @Volatile private var instance: CarMediaBrowser? = null
    private val main = Handler(Looper.getMainLooper())
    // Main thread: the folders the car has opened, told when their content changes.
    private val shown = mutableSetOf<String>()

    private fun id(vararg parts: String) = parts.joinToString(SEPARATOR)

    // The owner's test (2026-11-28): Android Auto may show one Orca per app, the player before the
    // full screen. Off, the player is gone from the car; Android keeps the choice across updates.
    private fun component(context: Context) = ComponentName(context, CarMediaBrowser::class.java)

    fun isEnabled(context: Context): Boolean =
      context.packageManager.getComponentEnabledSetting(component(context)) !=
        PackageManager.COMPONENT_ENABLED_STATE_DISABLED

    fun setEnabled(context: Context, on: Boolean) {
      val state = if (on) PackageManager.COMPONENT_ENABLED_STATE_DEFAULT else PackageManager.COMPONENT_ENABLED_STATE_DISABLED
      context.packageManager.setComponentEnabledSetting(component(context), state, PackageManager.DONT_KILL_APP)
    }

    fun refresh() {
      main.post {
        val browser = instance ?: return@post
        // Not the root: its two tabs never change, and a changed root can reset the car's list to
        // the tab, which took the way back away while the owner went through projects (2026-11-29).
        shown.filter { it != ROOT }.forEach { browser.notifyChildrenChanged(it) }
      }
    }

    fun play(mediaId: String?) {
      val parts = mediaId?.split(SEPARATOR) ?: return
      val paneKey = parts.getOrNull(1) ?: return
      // Android Auto plays an item only from the browser it runs, so the browser is there.
      val context = instance ?: return
      val car = CarRemote.name
      when (parts[0]) {
        MESSAGE -> RemoteHub.command(context, RemoteCommand.ReadMessage(paneKey, parts.getOrNull(2)), car)
        RECENT_ITEM -> RemoteHub.command(context, RemoteCommand.ReadMessage(parts.getOrNull(2), paneKey), car)
        LIVE -> RemoteHub.command(
          context,
          RemoteCommand.FollowLive(if (SessionHub.live == paneKey) null else paneKey, announce = true),
          car
        )
        REPLY -> instance?.let { CarReplyNotification.post(it.applicationContext, paneKey) }
        // Here `paneKey` is the host: a new session's message comes once the chat exists.
        NEW -> {
          val project = parts.getOrNull(2) ?: return
          RemoteHub.command(context, RemoteCommand.NewSession(paneKey, project, true) { ok, value ->
            if (ok) instance?.let { CarReplyNotification.post(it.applicationContext, value, fresh = project) }
          }, car)
        }
      }
    }
  }
}
