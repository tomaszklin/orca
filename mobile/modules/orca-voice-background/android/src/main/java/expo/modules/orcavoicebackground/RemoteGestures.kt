package expo.modules.orcavoicebackground

import android.content.Context

/**
 * Orca Voice fork: which command each remote gesture runs, set on the Remote controls screen (step 6
 * of the remotes refactor, voice/ARCHITECTURE.md, 2026-11-29). Until the owner changes one, a gesture
 * does what it always did. Two rules stay for every gesture: while a reply records, any press ends
 * it, and while Orca talks, a short press only stops it.
 */
object RemoteGestures {
  private const val PREFS = "orca-remote-gestures"

  /** The commands a gesture may run, by the id the settings screen saves; "nothing" runs none. */
  private val COMMANDS: Map<String, RemoteCommand?> = mapOf(
    "read-last" to RemoteCommand.ReadLast,
    "stop" to RemoteCommand.StopReading,
    "next-session" to RemoteCommand.Select(1),
    "previous-session" to RemoteCommand.Select(-1),
    "say-selected" to RemoteCommand.SaySelected,
    "reply-selected" to RemoteCommand.RecordReply(ReplyTarget.Selected),
    "reply-router" to RemoteCommand.RecordReply(ReplyTarget.RouterOrSelected),
    "nothing" to null
  )

  /** Each gesture that can be set, with the command it runs until the owner changes it. */
  val DEFAULTS: Map<String, String> = linkedMapOf(
    "puck.click" to "read-last",
    "puck.double" to "next-session",
    "puck.triple" to "previous-session",
    "puck.which" to "say-selected",
    "puck.hold" to "reply-selected",
    "headset.hold" to "reply-router"
  )

  private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  /** Every gesture's command id: the owner's choice, or the default. */
  fun all(context: Context): Map<String, String> {
    val saved = prefs(context)
    return DEFAULTS.mapValues { (gesture, default) ->
      saved.getString(gesture, null)?.takeIf { it in COMMANDS } ?: default
    }
  }

  /** Saves [command] for [gesture]; false for a gesture or a command this build does not know. */
  fun set(context: Context, gesture: String, command: String): Boolean {
    if (gesture !in DEFAULTS || command !in COMMANDS) return false
    prefs(context).edit().putString(gesture, command).apply()
    return true
  }

  /** The command [gesture] runs now; null when it is set to nothing. */
  fun command(context: Context, gesture: String): RemoteCommand? = COMMANDS[all(context)[gesture]]
}
