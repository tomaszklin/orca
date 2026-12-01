package expo.modules.orcavoicebackground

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
        // What the notification says, with how many messages wait (owner, 2026-12-01).
        SessionHub.readerStatus?.let { if (reading) CarArt.colored(it, CarArt.Tone.GOOD) else it } ?: PlayerWords.notReading,
        if (reading) R.drawable.orca_voice_pause else R.drawable.orca_voice_play,
        CarArt.Look.MAIN,
        if (reading) ReadAloudControls.PAUSE else ReadAloudControls.PLAY
      )
    )
    .addItem(tile(PlayerWords.next, null, R.drawable.orca_voice_next, CarArt.Look.PLAIN, ReadAloudControls.NEXT, SessionHub.canNext))
    .addItem(tile(PlayerWords.stop, null, R.drawable.orca_voice_stop, CarArt.Look.STOP, ReadAloudControls.STOP_READING))
    .addItem(
      tile(
        PlayerWords.autoRead,
        if (autoReadOn) CarArt.colored(PlayerWords.on, CarArt.Tone.GOOD) else CarArt.colored(PlayerWords.paused, CarArt.Tone.WAIT),
        if (autoReadOn) R.drawable.orca_voice_auto_read_play else R.drawable.orca_voice_auto_read_pause,
        CarArt.Look.PLAIN,
        ReadAloudControls.TOGGLE_AUTO_READ
      )
    )
  return GridTemplate.Builder().setSingleList(list.build())
    .setItemSize(GridTemplate.ITEM_SIZE_LARGE).setItemImageShape(GridTemplate.ITEM_IMAGE_SHAPE_CIRCLE)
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
  val on get() = say("Włączone", "On")
  val paused get() = say("Wstrzymane", "Paused")
}

/** The first screen's strip: the player, and play or pause at once. */
internal fun playerOpenAction(screen: OrcaScreen): Action =
  Action.Builder().setTitle(PlayerWords.open).setOnClickListener { screen.screenManager.push(PlayerScreen(screen.carContext)) }.build()
