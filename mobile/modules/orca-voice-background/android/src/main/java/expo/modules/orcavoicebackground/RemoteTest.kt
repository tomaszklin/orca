package expo.modules.orcavoicebackground

import android.content.Context
import android.os.SystemClock

/**
 * Orca Voice fork: the test mode of the Controls screen in Orca's settings (owner's request,
 * 2026-11-29). While it is on, a press on the Puck, the watch or the headset is only written to
 * the log as what Orca understood ("TEST Puck: dwa naciśnięcia"), and Orca does nothing else. It
 * is off after Orca restarts, so a forgotten test cannot leave the remotes dead on a run.
 */
object RemoteTest {
  @Volatile var on = false

  private var puckPressAt = 0L

  private val PUCK_GESTURES = mapOf(
    1 to "jedno naciśnięcie",
    2 to "dwa naciśnięcia",
    3 to "trzymanie (nagrywanie)",
    4 to "puszczenie",
    5 to "trzy naciśnięcia",
    6 to "krótko, potem długo",
    7 to "wciśnięcie"
  )

  /** The gesture as the log names it ("dwa naciśnięcia"). */
  fun puckName(gesture: Int): String = PUCK_GESTURES[gesture] ?: "gest $gesture"

  /** True when the Puck's gesture was only logged. */
  fun puck(context: Context, gesture: Int): Boolean {
    if (!on) return false
    val now = SystemClock.elapsedRealtime()
    val held = when (gesture) {
      7 -> {
        puckPressAt = now
        ""
      }
      3, 4 -> if (puckPressAt > 0) ", %.2f s od wciśnięcia".format(java.util.Locale.US, (now - puckPressAt) / 1000.0) else ""
      else -> ""
    }
    GarminRemote.note(context, "TEST Puck: ${puckName(gesture)}$held")
    return true
  }

  /** True when the watch's event was only logged. */
  fun watch(context: Context, event: String, session: String): Boolean {
    if (!on) return false
    GarminRemote.note(context, "TEST Zegarek: $event ($session)")
    return true
  }

  /** True when the headset's key or hold was only logged. */
  fun headset(context: Context, what: String): Boolean {
    if (!on) return false
    GarminRemote.note(context, "TEST Słuchawki: $what")
    return true
  }

  /** The log's last [lines], oldest first. */
  fun read(context: Context, lines: Int): List<String> =
    runCatching {
      java.io.File(context.getExternalFilesDir(null), GarminRemote.LOG_FILE).readLines().takeLast(lines)
    }.getOrDefault(emptyList())

  fun clear(context: Context) {
    runCatching { java.io.File(context.getExternalFilesDir(null), GarminRemote.LOG_FILE).delete() }
  }
}
