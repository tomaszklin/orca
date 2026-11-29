package expo.modules.orcavoicebackground

import android.app.Activity
import android.content.Context

/**
 * Orca Voice fork: a remote, one device or screen that turns its own gestures into [RemoteCommand]s
 * for [RemoteHub] and, if it shows anything, listens to [RemoteHub.subscribe]. It calls no other
 * remote (step 5 of the remotes refactor, voice/ARCHITECTURE.md, 2026-11-29).
 */
interface Remote {
  /** The remote's name in the log and in the test mode ("Puck", "Zegarek"). */
  val name: String

  /** Starts listening to the device; [activity], when Orca is on screen, may ask for a permission. */
  fun start(context: Context, activity: Activity?) {}
}

/** Every remote Orca knows. A new remote is one file and one more entry here. */
object Remotes {
  val all: List<Remote> = listOf(GarminRemote, PuckRemote, HeadsetRemote, CarRemote)

  fun start(context: Context, activity: Activity?) {
    for (remote in all) remote.start(context, activity)
  }
}

/** The car's screens and media player (OrcaCarApp, CarMediaBrowser, CarReplyScreen): Android Auto starts them. */
object CarRemote : Remote {
  override val name = "Auto"
}
