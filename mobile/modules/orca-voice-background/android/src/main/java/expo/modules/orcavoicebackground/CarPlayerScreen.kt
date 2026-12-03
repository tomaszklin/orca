package expo.modules.orcavoicebackground

import android.text.SpannableStringBuilder
import androidx.car.app.CarContext
import androidx.car.app.annotations.ExperimentalCarApi
import androidx.car.app.model.Action
import androidx.car.app.model.GridItem
import androidx.car.app.model.GridTemplate
import androidx.car.app.model.ItemList
import androidx.car.app.model.Template
import java.util.Locale

/**
 * Orca Voice fork: the reader's controls in the car, as in the phone's notification: previous,
 * play or pause, next, stop, and auto-read on or off (owner, 2026-11-30: "full control, so I never
 * need the phone"). Big round buttons, the main one in colour (owner, 2026-11-30: "my panel", not
 * text). The tile titles stay, so a change of state is a refresh.
 */
class PlayerScreen(carContext: CarContext) : OrcaScreen(carContext) {
  override fun onGetTemplate(): Template =
    playerGrid(carContext) { invalidate() }.setTitle(PlayerWords.title).setHeaderAction(Action.BACK).build()
}

/** The reader's buttons, for [PlayerScreen] and the home screen's Reading tab. */
@OptIn(ExperimentalCarApi::class)
internal fun playerGrid(carContext: CarContext, changed: () -> Unit): GridTemplate.Builder {
  val reading = SessionHub.readerState == "reading"
  val autoReadOn = !ReadAloudService.autoReadPaused
  // Previous and Next grey out when there is nothing before or after, as in the notification;
  // only the picture changes, so it stays a refresh (owner, 2026-12-01).
  fun tile(title: String, text: CharSequence?, drawable: Int, look: CarArt.Look, control: String, enabled: Boolean = true): GridItem {
    val item = GridItem.Builder().setTitle(title)
      .setImage(CarArt.round(carContext, drawable, if (enabled) look else CarArt.Look.OFF), GridItem.IMAGE_TYPE_LARGE)
      .setOnClickListener {
        if (!enabled) return@setOnClickListener
        RemoteHub.command(carContext, RemoteCommand.Reader(control), CarRemote.name)
        changed()
      }
    text?.let { item.setText(it) }
    return item.build()
  }
  val list = ItemList.Builder()
    .addItem(
      tile(PlayerWords.previous, null, R.drawable.orca_voice_previous, CarArt.Look.PLAIN, ReadAloudControls.PREVIOUS, SessionHub.canPrevious)
    )
    .addItem(
      tile(
        PlayerWords.playPause,
        // Reading or not, and how many messages wait, as the notification says (owner, 2026-12-01).
        readerLine(reading),
        if (reading) R.drawable.orca_voice_pause else R.drawable.orca_voice_play,
        CarArt.Look.MAIN,
        if (reading) ReadAloudControls.PAUSE else ReadAloudControls.PLAY
      )
    )
    .addItem(tile(PlayerWords.next, null, R.drawable.orca_voice_next, CarArt.Look.PLAIN, ReadAloudControls.NEXT, SessionHub.canNext || SessionHub.readerWaiting > 0))
    .addItem(tile(PlayerWords.stop, null, R.drawable.orca_voice_stop, CarArt.Look.STOP, ReadAloudControls.STOP_READING))
    .addItem(
      tile(
        PlayerWords.autoRead,
        if (autoReadOn) CarArt.colored(PlayerWords.on, CarArt.Tone.GOOD) else CarArt.colored(PlayerWords.paused, CarArt.Tone.WAIT),
        if (autoReadOn) R.drawable.orca_voice_auto_read_play else R.drawable.orca_voice_auto_read_pause,
        CarArt.Look.PLAIN,
        if (autoReadOn) ReadAloudControls.AUTO_READ_OFF else ReadAloudControls.AUTO_READ_ON
      )
    )
  return GridTemplate.Builder().setSingleList(list.build())
    .setItemSize(GridTemplate.ITEM_SIZE_LARGE).setItemImageShape(GridTemplate.ITEM_IMAGE_SHAPE_CIRCLE)
}

/**
 * "Czyta · w kolejce: 2". The phone's status ("Reading · title · 2 more waiting") is English and
 * too long for a tile, so only its count is kept.
 */
private fun readerLine(reading: Boolean): CharSequence {
  // Told by the phone also when nothing reads (owner, 2026-12-02: "how many messages wait").
  val waiting = SessionHub.readerWaiting
  val state = when (SessionHub.readerState) {
    "reading" -> PlayerWords.reading
    "paused" -> PlayerWords.pausedReading
    else -> PlayerWords.notReading
  }
  val line = SpannableStringBuilder(if (reading) CarArt.colored(state, CarArt.Tone.GOOD) else state)
  line.append(" · ").append(if (waiting > 0) CarArt.colored(PlayerWords.queue(waiting), CarArt.Tone.WAIT) else PlayerWords.noneWaiting)
  return line
}

/** Polish on a Polish phone, English elsewhere. */
internal object PlayerWords {
  private fun say(polish: String, english: String) = if (Locale.getDefault().language == "pl") polish else english
  val title get() = say("Czytanie", "Reading")
  val open get() = say("Czytanie", "Reading")
  val previous get() = say("Poprzednia", "Previous")
  val playPause get() = say("Odtwórz / pauza", "Play / pause")
  val next get() = say("Następna", "Next")
  val stop get() = say("Stop", "Stop")
  val autoRead get() = say("Auto-czytanie", "Auto-read")
  val reading get() = say("Czyta", "Reading")
  val notReading get() = say("Nie czyta", "Not reading")
  val pausedReading get() = say("Pauza", "Paused")
  fun queue(n: Int) = say("czeka: $n", "$n waiting")
  val noneWaiting get() = say("nic nie czeka", "none waiting")
  val on get() = say("Włączone", "On")
  val paused get() = say("Wstrzymane", "Paused")
}

/** The first screen's strip: the player, and play or pause at once. */
internal fun playerOpenAction(screen: OrcaScreen): Action =
  Action.Builder().setTitle(PlayerWords.open).setOnClickListener { screen.screenManager.push(PlayerScreen(screen.carContext)) }.build()
