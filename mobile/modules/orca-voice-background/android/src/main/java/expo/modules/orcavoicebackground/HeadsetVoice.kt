package expo.modules.orcavoicebackground

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.os.Bundle

/**
 * Orca Voice fork: the headset's 2-second hold (owner's request, 2026-11-29). The Shokz then asks
 * the phone for its voice assistant, and Android's Bluetooth stack opens whichever app takes
 * `android.intent.action.VOICE_COMMAND`. Unlike play and skip, that reaches Orca whatever app last
 * played music. Orca records the owner's words, as the Puck's hold does, for the selected session;
 * words that start with "Orka" go to the router chat (SessionRouter), which picks the session
 * (owner, 2026-12-13; before, all of them went to the router). One click on the headset sends them
 * ([VoiceReply]).
 *
 * The first hold may make Android ask which app answers: Orca, then "Always". This screen shows
 * nothing and closes at once; the reply goes on in the background.
 */
class HeadsetVoiceActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    HeadsetRemote.hold(applicationContext, intent)
    finish()
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    HeadsetRemote.hold(applicationContext, intent)
    finish()
  }
}

/** The headset: its 2 s hold (here) and its keys while Orca reads ([ReadAloudMediaSession]). */
object HeadsetRemote : Remote {
  override val name = "Słuchawki"

  fun hold(context: Context, intent: Intent?) {
    RemoteHub.log(
      context,
      "Headset: hold (${intent?.action}), mic type in service: ${ReadAloudService.hasMicrophone}"
    )
    if (RemoteHub.onlyLogged(context, name, "trzymanie 2 s")) return
    // During a reply the headset is in a call, where Android does not pass the hold on.
    if (RemoteHub.recording) {
      RemoteHub.command(context, RemoteCommand.FinishReply, name)
      return
    }
    if (RemoteHub.busy) return
    // By default a reply for the router; the owner may set another command (RemoteGestures).
    RemoteGestures.command(context, "headset.hold")?.let { RemoteHub.command(context, it, name) }
  }
}
