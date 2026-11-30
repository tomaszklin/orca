package expo.modules.orcavoicebackground

import androidx.car.app.CarContext
import androidx.car.app.model.Action
import androidx.car.app.model.CarIcon
import androidx.car.app.model.GridItem
import androidx.car.app.model.GridTemplate
import androidx.car.app.model.ItemList
import androidx.car.app.model.Template
import androidx.core.graphics.drawable.IconCompat
import java.util.Locale

/**
 * Orca Voice fork: the reader's controls in the car, as in the phone's notification: previous,
 * play or pause, next, stop, and auto-read on or off (owner, 2026-11-30: "full control, so I never
 * need the phone"). The tile titles stay, so a change of state is a refresh.
 */
class PlayerScreen(carContext: CarContext) : OrcaScreen(carContext) {
  override fun onGetTemplate(): Template {
    val reading = SessionHub.readerState == "reading"
    val autoReadOn = !ReadAloudService.autoReadPaused
    val list = ItemList.Builder()
      .addItem(tile(PlayerWords.previous, null, R.drawable.orca_voice_previous, ReadAloudControls.PREVIOUS))
      .addItem(
        tile(
          PlayerWords.playPause, if (reading) PlayerWords.reading else PlayerWords.notReading,
          if (reading) R.drawable.orca_voice_pause else R.drawable.orca_voice_play,
          if (reading) ReadAloudControls.PAUSE else ReadAloudControls.PLAY
        )
      )
      .addItem(tile(PlayerWords.next, null, R.drawable.orca_voice_next, ReadAloudControls.NEXT))
      .addItem(tile(PlayerWords.stop, null, R.drawable.orca_voice_stop, ReadAloudControls.STOP_READING))
      .addItem(
        tile(
          PlayerWords.autoRead, if (autoReadOn) PlayerWords.on else PlayerWords.paused,
          if (autoReadOn) R.drawable.orca_voice_auto_read_play else R.drawable.orca_voice_auto_read_pause,
          ReadAloudControls.TOGGLE_AUTO_READ
        )
      )
    return GridTemplate.Builder().setTitle(PlayerWords.title).setHeaderAction(Action.BACK)
      .setSingleList(list.build()).build()
  }

  private fun tile(title: String, text: String?, drawable: Int, control: String): GridItem {
    val item = GridItem.Builder().setTitle(title)
      .setImage(CarIcon.Builder(IconCompat.createWithResource(carContext, drawable)).build(), GridItem.IMAGE_TYPE_ICON)
      .setOnClickListener {
        RemoteHub.command(carContext, RemoteCommand.Reader(control), CarRemote.name)
        invalidate()
      }
    text?.let { item.setText(it) }
    return item.build()
  }
}

/** Polish on a Polish phone, English elsewhere. */
private object PlayerWords {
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
