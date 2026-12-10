package expo.modules.orcavoicebackground

import android.Manifest
import android.content.pm.PackageManager
import androidx.car.app.CarContext
import androidx.core.content.ContextCompat
import androidx.car.app.CarToast
import androidx.car.app.constraints.ConstraintManager
import androidx.car.app.model.Action
import androidx.car.app.model.ActionStrip
import androidx.car.app.model.Pane
import androidx.car.app.model.PaneTemplate
import androidx.car.app.model.Row
import androidx.car.app.model.Template
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner

/**
 * Orca Voice fork: a reply said in the car. It listens as soon as the screen opens (owner,
 * 2026-12-01; on 2026-11-30 it waited for Start), through the car's microphone, across pauses and
 * stumbles, until Send ([CarVoiceInput]). Three buttons that never move: Send and Start/Continue
 * below, Start over above (owner, 2026-11-30).
 */
class ReplyScreen(carContext: CarContext, private val paneKey: String, private val title: String) :
  OrcaScreen(carContext) {
  private val input = CarVoiceInput(carContext)
  // What earlier rounds heard (Continue after a stop), and what the current one has heard so far.
  private var kept = ""
  private var live = ""
  private var listening = false
  // Send was pressed while listening: the last words are still on their way.
  private var finishing = false
  private var sending = false
  // "Orka zamknij sesję" was heard, and the phone is closing the session.
  private var closing = false
  private var problem: String? = null
  // Paused here for the microphone, so leaving the screen lets it go on.
  private var resumeReader = false
  // Auto-read paused here while the microphone is on, so a new message is not read into it
  // (owner, 2026-12-02: "you read to me while I was recording"); listening's end turns it back on.
  private var resumeAutoRead = false
  private val rows = paneRows()

  init {
    lifecycle.addObserver(object : DefaultLifecycleObserver {
      override fun onCreate(owner: LifecycleOwner) {
        android.os.Handler(android.os.Looper.getMainLooper()).post { listen() }
      }

      override fun onDestroy(owner: LifecycleOwner) {
        input.cancel()
        restoreAutoRead()
        if (resumeReader) RemoteHub.command(carContext, RemoteCommand.Reader(ReadAloudControls.PLAY), CarRemote.name)
      }
    })
  }

  private fun text() = joined(kept, live)

  /** No reading while the microphone is on: what reads now pauses, and auto-read waits. */
  private fun holdReader() {
    SessionHub.dictating = true
    if (SessionHub.readerState == "reading") {
      resumeReader = true
      RemoteHub.command(carContext, RemoteCommand.Reader(ReadAloudControls.PAUSE), CarRemote.name)
    }
    if (!ReadAloudService.autoReadPaused && !resumeAutoRead) {
      resumeAutoRead = true
      RemoteHub.command(carContext, RemoteCommand.Reader(ReadAloudControls.AUTO_READ_OFF), CarRemote.name)
    }
  }

  private fun restoreAutoRead() {
    SessionHub.dictating = false
    if (!resumeAutoRead) return
    resumeAutoRead = false
    RemoteHub.command(carContext, RemoteCommand.Reader(ReadAloudControls.AUTO_READ_ON), CarRemote.name)
  }

  private fun listen() {
    if (sending || finishing) return
    // A new phone has no microphone permission yet: Android Auto asks for it, on the phone
    // (owner, 2026-12-05: "error 9" on the Pixel 10 Pro; "the app should ask by itself").
    if (ContextCompat.checkSelfPermission(carContext, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
      problem = CarWords.askingMicrophone
      invalidate()
      carContext.requestPermissions(listOf(Manifest.permission.RECORD_AUDIO)) { granted, _ ->
        if (Manifest.permission.RECORD_AUDIO in granted) {
          problem = null
          listen()
        } else {
          problem = CarWords.noMicrophone
          invalidate()
        }
      }
      return
    }
    // The reader would talk over the user and into the microphone.
    holdReader()
    listening = true
    problem = null
    live = ""
    input.listen(
      onHeard = { heard ->
        live = heard
        invalidate()
      },
      onDone = { heard, error ->
        restoreAutoRead()
        live = ""
        if (heard != null) kept = joined(kept, heard)
        listening = false
        problem = error
        if (finishing) {
          finishing = false
          send()
        } else {
          invalidate()
        }
      },
      onCommand = { command, count ->
        when (command) {
          VoiceCommand.SEND -> send()
          VoiceCommand.UNDO -> {
            // Words of earlier rounds (before Continue), when this round had too few.
            val words = kept.split(Regex("\\s+")).filter { it.isNotEmpty() }
            kept = words.dropLast(count).joinToString(" ")
            invalidate()
          }
          VoiceCommand.CANCEL -> {
            input.cancel()
            listening = false
            kept = ""
            live = ""
            CarToast.makeText(carContext, CarWords.cancelled, CarToast.LENGTH_SHORT).show()
            if (screenManager.top === this) screenManager.pop()
          }
          VoiceCommand.CLOSE -> closeSession()
        }
      }
    )
    invalidate()
  }

  private fun startOver() {
    input.cancel()
    listening = false
    finishing = false
    kept = ""
    live = ""
    problem = null
    invalidate()
  }

  // Stops listening and keeps what was heard; Continue listens on.
  private fun pauseListening() {
    if (!listening || finishing || sending) return
    input.stop()
    invalidate()
  }

  /**
   * "Orka zamknij sesję" (owner, 2026-12-10): the words heard so far are dropped, the session is
   * closed, and the car goes back past the session's own screen, which has nothing left to show.
   */
  private fun closeSession() {
    input.cancel()
    restoreAutoRead()
    listening = false
    finishing = false
    live = ""
    if (SessionHub.session(paneKey)?.router == true) {
      // The router chat stays open (owner, 2026-12-03); it hears the words instead, and closes the
      // current session after a yes.
      kept = CarWords.closeSessionWords
      send()
      return
    }
    kept = ""
    // Sending as well, so Send and Continue wait for the answer.
    sending = true
    closing = true
    invalidate()
    RemoteHub.command(carContext, RemoteCommand.CloseSession(paneKey) { ok, message ->
      sending = false
      closing = false
      CarToast.makeText(carContext, message, CarToast.LENGTH_LONG).show()
      if (ok && screenManager.top === this) {
        screenManager.pop()
        (screenManager.top as? SessionScreen)?.takeIf { it.paneKey == paneKey }?.let { screenManager.pop() }
      } else {
        if (!ok) problem = message
        invalidate()
      }
    }, CarRemote.name)
  }

  private fun send() {
    if (sending || finishing) return
    if (listening) {
      finishing = true
      input.stop()
      invalidate()
      return
    }
    val text = text()
    if (text.isEmpty()) {
      CarToast.makeText(carContext, CarWords.sayFirst, CarToast.LENGTH_SHORT).show()
      invalidate()
      return
    }
    sending = true
    invalidate()
    RemoteHub.command(carContext, RemoteCommand.SendReply(paneKey, text) { ok, message ->
      sending = false
      CarToast.makeText(carContext, message, CarToast.LENGTH_LONG).show()
      if (ok) kept = "" else problem = message
      if (ok && screenManager.top === this) screenManager.pop() else invalidate()
    }, CarRemote.name)
  }

  override fun onGetTemplate(): Template {
    if (listening && SessionHub.readerState == "reading") holdReader()
    // The state in colour: red while the microphone is on, as a recording light.
    val status: CharSequence = when {
      closing -> CarArt.colored(CarWords.closing, CarArt.Tone.BUSY)
      sending -> CarArt.colored(CarWords.sending, CarArt.Tone.BUSY)
      finishing -> CarArt.colored(CarWords.finishing, CarArt.Tone.BUSY)
      listening -> CarArt.colored("● ${CarWords.listening}", CarArt.Tone.BAD)
      problem != null -> CarArt.colored(problem!!, CarArt.Tone.WAIT)
      text().isEmpty() -> CarWords.pressStart
      else -> CarWords.stopped
    }
    val pane = Pane.Builder()
    replyRows(status, text(), rows).forEach { pane.addRow(it) }
    // Three buttons, always in place (owner, 2026-11-30): a pane takes two, the strip the third.
    // The middle button pauses while it listens, and goes on after (owner, 2026-12-01: "how do I
    // stop it?"); its place stays.
    val more = when {
      listening -> CarWords.pause
      text().isEmpty() -> CarWords.start
      else -> CarWords.goOn
    }
    pane.addAction(
      Action.Builder().setTitle(CarWords.send).setFlags(Action.FLAG_PRIMARY).setBackgroundColor(CarArt.sendColor)
        .setOnClickListener { send() }.build()
    )
      .addAction(action(more) { if (listening) pauseListening() else listen() })
    return PaneTemplate.Builder(pane.build()).setTitle(title).setHeaderAction(Action.BACK)
      .setActionStrip(ActionStrip.Builder().addAction(action(CarWords.startOver) { startOver() }).build()).build()
  }

  // The rows a pane shows in this car; 4 where the car cannot say.
  private fun paneRows(): Int =
    if (carContext.carAppApiLevel < 2) MAX_ROWS
    else runCatching {
      carContext.getCarService(ConstraintManager::class.java).getContentLimit(ConstraintManager.CONTENT_LIMIT_TYPE_PANE)
    }.getOrDefault(MAX_ROWS).coerceIn(2, MAX_ROWS)

  private companion object {
    // Two: the fourth row fell below the screen, which does not scroll, and each row's empty title
    // leaves a gap between its lines and the next row's (owner, 2026-11-30).
    const val MAX_ROWS = 2
  }
}

private fun joined(vararg parts: String) = parts.filter { it.isNotBlank() }.joinToString(" ").trim()

// A pane row has a title and up to two text lines.
private const val TEXTS_PER_ROW = 2
// About what a pane row's text line holds; a longer line would be cut.
private const val LINE_CHARS = 56

/**
 * The status, then [text] a line at a time in the rows' text lines. The row titles and the
 * number of lines never change, so each update is a refresh. Build 124 put lines into the titles,
 * and the car took each change as a new step. While driving, it then refused the screen with
 * "Tego zadania nie można wykonać podczas jazdy" (owner, 2026-11-29). When the text does not fit,
 * the newest lines stay.
 */
internal fun replyRows(status: CharSequence, text: String, count: Int): List<Row> {
  val room = count * TEXTS_PER_ROW - 1
  val lines = wrapLines(text, LINE_CHARS).let { if (it.size > room) listOf("…") + it.takeLast(room - 1) else it }
  val cells = listOf<CharSequence>(status) + lines
  return (0 until count).map { index ->
    val row = Row.Builder().setTitle(if (index == 0) CarWords.yourReply else " ")
    repeat(TEXTS_PER_ROW) { line -> row.addText(cells.getOrNull(index * TEXTS_PER_ROW + line) ?: " ") }
    row.build()
  }
}

internal fun wrapLines(text: String, width: Int): List<String> {
  val lines = mutableListOf<String>()
  val line = StringBuilder()
  text.split(Regex("\\s+")).filter { it.isNotEmpty() }.forEach { word ->
    if (line.isNotEmpty() && line.length + 1 + word.length > width) {
      lines += line.toString()
      line.clear()
    }
    if (line.isNotEmpty()) line.append(' ')
    line.append(word)
  }
  if (line.isNotEmpty()) lines += line.toString()
  return lines
}
